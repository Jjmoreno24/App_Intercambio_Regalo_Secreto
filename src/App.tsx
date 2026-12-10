import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  EyeOff,
  FileEdit,
  Gift,
  KeyRound,
  LogOut,
  Sparkles,
  TreePine,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChristmasStageHandle } from './scene/ChristmasStage';
import {
  MAX_ORNAMENTS_PER_PARTICIPANT,
  TREE_ORNAMENT_SLOTS,
  extractRoomCode,
  formatClosureDateLabel,
  getShareableBaseOrigin,
} from './shared/logic';
import type {
  ExclusionPair,
  MePayload,
  OrnamentSlot,
  PublicRoom,
  TreeOrnament,
  WishLetter,
  WsEvent,
} from './shared/types';
import {
  ApiClientError,
  addExclusion,
  clearRoomSession,
  deleteOrnament,
  deleteRoom,
  getLastRoomCode,
  getMe,
  getPublicRoom,
  issueParticipantRecoveryLink,
  loadRoomSession,
  removeExclusion,
  removeParticipant,
  saveLetter,
  saveOrnament,
  saveRoomSession,
  startDraw,
} from './services/api';
import { christmasAudio } from './audio/christmasAudio';
import { generateKeepsakeMockupDataUrl } from './utils/keepsakeMockup';
import LandingPanel from './components/LandingPanel';
import WishLetterModal from './components/WishLetterModal';
import AdminControlsPanel from './components/AdminControlsPanel';
import RevealCardOverlay from './components/RevealCardOverlay';
import DecorateTreePanel, { type OrnamentDraft } from './components/DecorateTreePanel';
import OrnamentDetailPopover from './components/OrnamentDetailPopover';
import KeepsakeMockupModal from './components/KeepsakeMockupModal';
import { GrowingTreeLoader, ToastSparkIcon, WiltedSnowflakeError } from './components/FestiveStatusArt';

const LazyChristmasStage = lazy(() => import('./scene/ChristmasStage'));

interface ToastItem {
  id: number;
  message: string;
  kind: 'snowflake' | 'spark' | 'error';
}

export default function App() {
  const stageRef = useRef<ChristmasStageHandle | null>(null);
  const revealTriggeredRef = useRef(false);

  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState<string>('');
  const [loadingSession, setLoadingSession] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');

  // Preferencias de accesibilidad y audio
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem('regalo_secreto_reduce_motion');
    if (saved !== null) return saved === '1';
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  });
  const [hasManualMotionPref, setHasManualMotionPref] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('regalo_secreto_reduce_motion') !== null;
  });
  const [treeFocusMode, setTreeFocusMode] = useState(false);

  const [audioMuted, setAudioMuted] = useState(() => christmasAudio.getPrefs().muted);
  const [audioVolume, setAudioVolume] = useState(() => christmasAudio.getPrefs().volume);

  const [wishModalOpen, setWishModalOpen] = useState(false);
  const [savingLetter, setSavingLetter] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Estado de decoración del árbol y recuerdo navideño
  const [decoratePanelOpen, setDecoratePanelOpen] = useState(false);
  const [editingOrnament, setEditingOrnament] = useState<TreeOrnament | null>(null);
  const [pendingDraft, setPendingDraft] = useState<OrnamentDraft | null>(null);
  const [savingOrnament, setSavingOrnament] = useState(false);
  const [selectedOrnament, setSelectedOrnament] = useState<TreeOrnament | null>(null);
  const [showSlotDropdown, setShowSlotDropdown] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [keepsakeModalOpen, setKeepsakeModalOpen] = useState(false);
  const [keepsakeUrl, setKeepsakeUrl] = useState<string | null>(null);
  const [generatingKeepsake, setGeneratingKeepsake] = useState(false);
  const keepsakeAutoKeyRef = useRef<string>('');

  const pushToast = useCallback((message: string, kind: ToastItem['kind'] = 'spark') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Sincronizar clase .reduce-motion y respetar cambios del sistema prefers-reduced-motion
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      if (!hasManualMotionPref) {
        setReduceMotion(e.matches);
      }
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [hasManualMotionPref]);

  const handleToggleReduceMotion = () => {
    setReduceMotion((prev) => {
      const next = !prev;
      setHasManualMotionPref(true);
      localStorage.setItem('regalo_secreto_reduce_motion', next ? '1' : '0');
      return next;
    });
  };

  // Restaurar sesión desde URL (?sala=...#llave=...) o localStorage al iniciar y ante cambios de #llave=
  useEffect(() => {
    let active = true;

    const readUrlAuth = () => {
      const params = new URLSearchParams(window.location.search);
      const urlRoomParam = params.get('sala') || params.get('code') || '';
      const pathMatch = window.location.pathname.match(/\/sala\/([A-Za-z0-9-]+)/i);
      const urlCode = extractRoomCode(urlRoomParam || (pathMatch ? pathMatch[1] : ''));
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashToken = (hashParams.get('llave') || hashParams.get('token') || '').trim();
      return { urlCode, hashToken };
    };

    const authenticateFromHash = async (urlCode: string, hashToken: string): Promise<boolean> => {
      try {
        const data = await getMe(urlCode, hashToken);
        if (!active) return true;
        saveRoomSession({
          roomCode: data.room.code,
          token: hashToken,
          participantId: data.me.participant.id,
        });
        setRoom(data.room);
        setMe(data.me);
        setToken(hashToken);
        setSessionNotice('');
        const cleanUrl = new URL(window.location.href);
        cleanUrl.hash = '';
        window.history.replaceState({}, '', cleanUrl.toString());
        return true;
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 404)) {
          if (active) {
            setSessionNotice(
              'Tu enlace personal expiró o ya fue reemplazado. Si tienes un PIN usa "Recuperar", o pide un nuevo enlace al organizador.'
            );
          }
        } else if (active) {
          setSessionNotice('No pudimos conectar con el servidor ahora mismo. Intenta recargar en un momento.');
        }
        return false;
      }
    };

    async function restore() {
      const { urlCode, hashToken } = readUrlAuth();
      const targetCode = urlCode || getLastRoomCode();

      if (urlCode) {
        setInitialRoomCode(urlCode);
      }

      if (!targetCode) {
        if (active) setLoadingSession(false);
        return;
      }

      // 1) Si viene con enlace personal (?sala=CODE#llave=TOKEN), autentica directo y limpia el hash de la barra
      if (urlCode && hashToken) {
        const ok = await authenticateFromHash(urlCode, hashToken);
        if (ok) {
          if (active) setLoadingSession(false);
          return;
        }
      }

      // 2) Restaurar desde localStorage sin borrar la sesión ante fallos temporales de red o reinicios
      const saved = loadRoomSession(targetCode);
      if (saved) {
        try {
          const data = await getMe(saved.roomCode, saved.token);
          if (!active) return;
          setRoom(data.room);
          setMe(data.me);
          setToken(saved.token);
          setLoadingSession(false);
          return;
        } catch (err) {
          if (err instanceof ApiClientError && (err.status === 401 || err.status === 404)) {
            clearRoomSession(targetCode);
          } else if (active) {
            setSessionNotice('Hubo un problema temporal al conectar con tu sala. Recarga para reintentar.');
          }
        }
      }

      if (urlCode) {
        try {
          await getPublicRoom(urlCode);
        } catch {
          if (active) setSessionNotice('El enlace de sala ya no existe o expiró.');
        }
      }
      if (active) setLoadingSession(false);
    }

    const onHashChange = () => {
      const { urlCode, hashToken } = readUrlAuth();
      if (urlCode && hashToken) {
        void authenticateFromHash(urlCode, hashToken);
      }
    };

    void restore();
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Conexión WebSocket en tiempo real para la sala activa
  useEffect(() => {
    if (!room?.code || !token) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByUser = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'subscribe', roomCode: room.code }));
      };
      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsEvent;
          if (msg.type === 'room:state') {
            setRoom(msg.room);
          } else if (msg.type === 'participant:joined') {
            setRoom(msg.room);
            if (msg.participant.id !== me?.participant.id) {
              christmasAudio.playJoinChime();
              pushToast(`${msg.participant.name} se unió a la sala`, 'snowflake');
            }
          } else if (msg.type === 'participant:ready') {
            setRoom(msg.room);
            if (msg.participantId !== me?.participant.id) {
              pushToast(`${msg.participantName} selló su carta de deseos`, 'spark');
            }
          } else if (msg.type === 'participant:removed') {
            setRoom(msg.room);
            if (msg.participantId === me?.participant.id) {
              clearRoomSession(room.code);
              setRoom(null);
              setMe(null);
              setToken(null);
              setSessionNotice('El administrador te retiró de la sala antes del sorteo.');
            }
          } else if (msg.type === 'ornament:updated') {
            setRoom(msg.room);
            setSelectedOrnament((curr) => (curr && curr.id === msg.ornament.id ? msg.ornament : curr));
            if (msg.ornament.participantId !== me?.participant.id) {
              const authorLabel = msg.ornament.fromName || 'Un participante';
              pushToast(`${authorLabel} decoró el árbol`, 'spark');
            }
          } else if (msg.type === 'ornament:deleted') {
            setRoom(msg.room);
            setSelectedOrnament((curr) => (curr && curr.id === msg.ornamentId ? null : curr));
          } else if (msg.type === 'room:closed') {
            setRoom(msg.room);
          } else if (msg.type === 'room:deleted') {
            if (msg.roomCode === room.code) {
              clearRoomSession(room.code);
              setRoom(null);
              setMe(null);
              setToken(null);
              setRevealOpen(false);
              setWishModalOpen(false);
              setDecoratePanelOpen(false);
              setKeepsakeModalOpen(false);
              setKeepsakeUrl(null);
              setPendingDraft(null);
              setSelectedOrnament(null);
              const url = new URL(window.location.href);
              url.searchParams.delete('sala');
              window.history.replaceState({}, '', url.toString());
              setSessionNotice('El administrador eliminó esta sala.');
            }
          } else if (msg.type === 'room:drawn') {
            setRoom(msg.room);
            try {
              const refreshed = await getMe(room.code, token);
              setRoom(refreshed.room);
              setMe(refreshed.me);
              if (refreshed.me.assignment && !revealTriggeredRef.current) {
                revealTriggeredRef.current = true;
                christmasAudio.playRevealFanfare();
                if (stageRef.current) {
                  stageRef.current.playRevealChoreography(() => setRevealOpen(true));
                } else {
                  setRevealOpen(true);
                }
              }
            } catch {
              // Ignorar
            }
          }
        } catch {
          // Ignorar mensajes inválidos
        }
      };
      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [room?.code, token, me?.participant.id, pushToast]);

  const handleAuthSuccess = async (
    nextRoom: PublicRoom,
    nextToken: string,
    participantId: string,
    isNewRoom: boolean
  ) => {
    saveRoomSession({ roomCode: nextRoom.code, token: nextToken, participantId });
    setToken(nextToken);
    setRoom(nextRoom);
    setSessionNotice('');

    const url = new URL(window.location.href);
    url.searchParams.set('sala', nextRoom.code);
    window.history.replaceState({}, '', url.toString());

    const meRes = await getMe(nextRoom.code, nextToken);
    setRoom(meRes.room);
    setMe(meRes.me);
    pushToast(
      isNewRoom ? `Sala ${nextRoom.code} creada con éxito` : `Bienvenido a ${nextRoom.name}`,
      'spark'
    );
  };

  const handleSaveLetter = async (payload: WishLetter) => {
    if (!room || !token || !me) return;
    setSavingLetter(true);
    try {
      const res = await saveLetter(room.code, token, payload);
      setRoom(res.room);
      setMe(res.me);
      setWishModalOpen(false);
      christmasAudio.playEnvelopeWhoosh();

      if (stageRef.current) {
        stageRef.current.playEnvelopeChoreography(me.participant.id, () => {
          christmasAudio.playGiftFlashChime();
          pushToast('Tu carta quedó sellada en tu regalo', 'spark');
        });
      } else {
        christmasAudio.playGiftFlashChime();
        pushToast('Tu carta quedó sellada en tu regalo', 'spark');
      }
    } finally {
      setSavingLetter(false);
    }
  };

  const handleAddExclusion = async (aId: string, bId: string) => {
    if (!room || !token) return;
    const res = await addExclusion(room.code, token, aId, bId);
    setRoom(res.room);
    setMe((prev) => (prev ? { ...prev, exclusions: res.exclusions } : prev));
    pushToast('Exclusión agregada', 'snowflake');
  };

  const handleRemoveExclusion = async (exclusionId: string) => {
    if (!room || !token) return;
    const res = await removeExclusion(room.code, token, exclusionId);
    setRoom(res.room);
    setMe((prev) => (prev ? { ...prev, exclusions: res.exclusions } : prev));
  };

  const handleRemoveParticipant = async (participantId: string) => {
    if (!room || !token) return;
    const res = await removeParticipant(room.code, token, participantId);
    setRoom(res.room);
    setMe((prev) => (prev ? { ...prev, exclusions: res.exclusions } : prev));
    pushToast('Participante retirado de la sala', 'snowflake');
  };

  const handleIssueRecoveryLink = async (participantId: string) => {
    if (!room || !token) {
      throw new Error('Sesión no disponible.');
    }
    const res = await issueParticipantRecoveryLink(room.code, token, participantId);
    pushToast(`Enlace personal generado para ${res.participantName}`, 'spark');
    return { participantName: res.participantName, token: res.token };
  };

  const handleCopyPersonalAccessLink = async () => {
    if (!room || !token) return;
    const base = getShareableBaseOrigin(window.location.origin);
    const personalUrl = `${base}/?sala=${encodeURIComponent(room.code)}#llave=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(personalUrl);
      pushToast('Enlace personal copiado: guárdalo para no perder tu acceso', 'spark');
    } catch {
      pushToast('No pudimos copiar automáticamente tu enlace personal.', 'error');
    }
  };

  const handleStartDraw = async () => {
    if (!room || !token) return;
    const res = await startDraw(room.code, token);
    setRoom(res.room);
    setMe(res.me);
    if (res.me.assignment && !revealTriggeredRef.current) {
      revealTriggeredRef.current = true;
      christmasAudio.playRevealFanfare();
      if (stageRef.current) {
        stageRef.current.playRevealChoreography(() => setRevealOpen(true));
      } else {
        setRevealOpen(true);
      }
    } else if (!res.me.assignment) {
      pushToast('¡El sorteo ha concluido con éxito!', 'spark');
    }
  };

  const myOrnaments = useMemo(() => {
    if (!room || !me) return [];
    return (room.ornaments || []).filter((o) => o.participantId === me.participant.id);
  }, [room, me]);

  const availableSlots = useMemo(() => {
    if (!room) return [];
    const editId = pendingDraft?.ornamentId;
    const occupied = new Set(
      (room.ornaments || []).filter((o) => o.id !== editId).map((o) => o.slotId)
    );
    return TREE_ORNAMENT_SLOTS.filter((s) => !occupied.has(s.id));
  }, [room, pendingDraft?.ornamentId]);

  const openDecoratePanel = (targetOrnament?: TreeOrnament | null) => {
    christmasAudio.unlockAndStart();
    setSelectedOrnament(null);
    setPendingDraft(null);
    if (targetOrnament !== undefined) {
      setEditingOrnament(targetOrnament);
    } else if (myOrnaments.length >= MAX_ORNAMENTS_PER_PARTICIPANT) {
      setEditingOrnament(myOrnaments[0] || null);
    } else {
      setEditingOrnament(null);
    }
    setDecoratePanelOpen(true);
  };

  const handleStartPlacement = (draft: OrnamentDraft) => {
    setPendingDraft(draft);
    setDecoratePanelOpen(false);
    setShowSlotDropdown(false);
    stageRef.current?.focusFrontForDecoration();
  };

  const commitOrnamentToSlot = async (draft: OrnamentDraft, slotId: string) => {
    if (!room || !token) return;
    setSavingOrnament(true);
    try {
      const res = await saveOrnament(room.code, token, {
        type: draft.type,
        color: draft.color,
        finish: draft.finish,
        ribbonColor: draft.ribbonColor,
        shape: draft.shape,
        slotId,
        fromName: draft.fromName,
        note: draft.note,
        ornamentId: draft.ornamentId,
      });
      setRoom(res.room);
      setPendingDraft(null);
      setDecoratePanelOpen(false);
      setEditingOrnament(null);
      setShowSlotDropdown(false);
      christmasAudio.playGiftFlashChime();
      if (res.persistenceWarning) {
        pushToast(res.persistenceWarning, 'error');
      } else {
        pushToast('¡Tu adorno ya brilla en el árbol!', 'spark');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'No se pudo colgar el adorno.', 'error');
    } finally {
      setSavingOrnament(false);
    }
  };

  const handleSelectSlotOnTree = (slot: OrnamentSlot) => {
    if (!pendingDraft || savingOrnament) return;
    void commitOrnamentToSlot(pendingDraft, slot.id);
  };

  const handleDeleteOrnament = async (ornamentId: string) => {
    if (!room || !token) return;
    setSavingOrnament(true);
    try {
      const res = await deleteOrnament(room.code, token, ornamentId);
      setRoom(res.room);
      setSelectedOrnament(null);
      setDecoratePanelOpen(false);
      setEditingOrnament(null);
      pushToast('Adorno retirado del árbol', 'snowflake');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'No se pudo retirar el adorno.', 'error');
    } finally {
      setSavingOrnament(false);
    }
  };

  const generateKeepsake = useCallback(
    async (targetRoom: PublicRoom) => {
      setGeneratingKeepsake(true);
      try {
        const treeSnap = await stageRef.current?.captureTreeSnapshot();
        const url = await generateKeepsakeMockupDataUrl(targetRoom, treeSnap || null);
        setKeepsakeUrl(url);
      } finally {
        setGeneratingKeepsake(false);
      }
    },
    []
  );

  // Al entrar en una sala cerrada con escena lista, genera automáticamente la captura y postal navideña
  useEffect(() => {
    if (!room || room.status !== 'closed' || !sceneReady) return;
    const key = `${room.code}:${room.version}`;
    if (keepsakeAutoKeyRef.current === key) return;
    keepsakeAutoKeyRef.current = key;
    const timer = window.setTimeout(() => {
      void generateKeepsake(room);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [room, sceneReady, generateKeepsake]);

  const handleLeaveLocalView = () => {
    if (room) clearRoomSession(room.code);
    setRoom(null);
    setMe(null);
    setToken(null);
    setInitialRoomCode('');
    setSessionNotice('');
    setRevealOpen(false);
    setWishModalOpen(false);
    setDecoratePanelOpen(false);
    setKeepsakeModalOpen(false);
    setKeepsakeUrl(null);
    keepsakeAutoKeyRef.current = '';
    setPendingDraft(null);
    setSelectedOrnament(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('sala');
    window.history.replaceState({}, '', url.toString());
  };

  const handleDeleteRoom = async () => {
    if (!room || !token) return;
    const codeToClear = room.code;
    await deleteRoom(codeToClear, token);
    clearRoomSession(codeToClear);
    setRoom(null);
    setMe(null);
    setToken(null);
    setInitialRoomCode('');
    setSessionNotice('');
    setRevealOpen(false);
    setWishModalOpen(false);
    setDecoratePanelOpen(false);
    setKeepsakeModalOpen(false);
    setKeepsakeUrl(null);
    keepsakeAutoKeyRef.current = '';
    setPendingDraft(null);
    setSelectedOrnament(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('sala');
    window.history.replaceState({}, '', url.toString());
    pushToast(`Sala ${codeToClear} eliminada permanentemente`, 'snowflake');
  };

  const toggleMute = () => {
    christmasAudio.unlockAndStart();
    const next = !audioMuted;
    setAudioMuted(next);
    christmasAudio.setMuted(next);
  };

  const handleVolumeChange = (val: number) => {
    christmasAudio.unlockAndStart();
    setAudioVolume(val);
    setAudioMuted(val <= 0.01);
    christmasAudio.setVolume(val);
  };

  const exclusions: ExclusionPair[] = me?.exclusions || [];
  const participatingCount = room ? room.participants.filter((p) => p.isParticipating).length : 0;
  const readyCount = room ? room.participants.filter((p) => p.isParticipating && p.isReady).length : 0;
  const placementMode = pendingDraft !== null;

  return (
    <div
      data-app-state={room ? `room-${room.status}` : 'landing'}
      className="relative h-screen w-screen overflow-hidden bg-[radial-gradient(ellipse_at_center,#0F1B35_0%,#091124_52%,#060B18_100%)] text-[#F8F5EE]"
    >
      {/* Escena 3D a calidad completa */}
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#0F1B35_0%,#060B18_100%)]">
            <GrowingTreeLoader label="Encendiendo el árbol navideño…" />
          </div>
        }
      >
        <LazyChristmasStage
          ref={stageRef}
          participants={room?.participants || []}
          ornaments={room?.ornaments || []}
          reduceMotion={reduceMotion}
          placementMode={placementMode}
          editingOrnamentId={pendingDraft?.ornamentId}
          onSceneReady={() => setSceneReady(true)}
          onSelectSlot={handleSelectSlotOnTree}
          onSelectOrnament={(ornament) => {
            setPendingDraft(null);
            setDecoratePanelOpen(false);
            setSelectedOrnament(ornament);
          }}
        />
      </Suspense>

      {/* HUD superior minimalista en esquinas */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3 sm:p-5">
        <div className="pointer-events-auto flex flex-col gap-0.5 rounded-2xl border border-[#E5B84B]/25 bg-[#091124]/88 px-3.5 py-2 shadow-lg">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#F6D98A] whitespace-nowrap">
              Regalo Secreto
            </span>
          </div>
          {room && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#F8F5EE]/75 tabular-nums">
              <span className="font-medium text-[#F8F5EE]">{room.name}</span>
              <span aria-hidden="true">·</span>
              <span>{room.eventDate}</span>
              {room.budget && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{room.budget}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Controles HUD persistentes */}
        <nav aria-label="Controles de escena y accesibilidad" className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#E5B84B]/25 bg-[#091124]/88 px-2.5 py-1.5 shadow-lg">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={audioMuted ? 'Activar música y efectos' : 'Silenciar audio'}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F6D98A] transition-colors hover:bg-[#E5B84B]/15"
            >
              {audioMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
            </button>
            <input
              type="range"
              aria-label="Volumen maestro"
              min={0}
              max={1}
              step={0.05}
              value={audioMuted ? 0 : audioVolume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              className="hidden w-16 accent-[#E5B84B] sm:block"
            />
          </div>

          {room && me && room.status !== 'closed' && (
            <button
              type="button"
              onClick={() => openDecoratePanel()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4A94F]/45 bg-[#091124]/88 px-2.5 py-2 text-xs font-medium text-[#F6D98A] shadow-lg transition-colors hover:border-[#D4A94F] hover:bg-[#D4A94F]/15 whitespace-nowrap"
            >
              <TreePine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {myOrnaments.length > 0
                  ? `Decorar (${myOrnaments.length}/${MAX_ORNAMENTS_PER_PARTICIPANT})`
                  : 'Decorar árbol'}
              </span>
            </button>
          )}

          {room && me && room.status === 'closed' && (
            <button
              type="button"
              onClick={() => {
                setKeepsakeModalOpen(true);
                if (!keepsakeUrl && !generatingKeepsake) {
                  void generateKeepsake(room);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4A94F]/45 bg-[#091124]/88 px-2.5 py-2 text-xs font-medium text-[#F6D98A] shadow-lg transition-colors hover:border-[#D4A94F] hover:bg-[#D4A94F]/15 whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Guardar recuerdo</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleReduceMotion}
            aria-pressed={reduceMotion}
            aria-label="Reducir animaciones"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium shadow-lg transition-colors whitespace-nowrap ${
              reduceMotion
                ? 'border-[#E5B84B] bg-[#E5B84B] text-[#091124]'
                : 'border-[#E5B84B]/25 bg-[#091124]/88 text-[#F8F5EE] hover:border-[#E5B84B]/60'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Reducir animaciones</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTreeFocusMode((v) => {
                const next = !v;
                if (next) stageRef.current?.focusTreeOverview();
                return next;
              });
            }}
            aria-pressed={treeFocusMode}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition-colors whitespace-nowrap ${
              treeFocusMode
                ? 'border-[#E5B84B] bg-[#E5B84B] text-[#091124]'
                : 'border-[#E5B84B]/25 bg-[#091124]/88 text-[#F8F5EE] hover:border-[#E5B84B]/60'
            }`}
          >
            {treeFocusMode ? <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{treeFocusMode ? 'Mostrar panel' : 'Ver árbol 3D'}</span>
          </button>
        </nav>
      </header>

      {/* Banner interactivo durante colocación de adorno */}
      {placementMode && pendingDraft && (
        <div
          role="region"
          aria-label="Seleccionar rama del árbol"
          className="pointer-events-auto fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 sm:bottom-6"
        >
          <div className="glass-panel glass-noise animate-wish-reveal rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-base font-semibold text-[#F6D98A]">
                  Elige dónde colgarlo
                </p>
                <p className="text-xs text-[#F8F5EE]/80">
                  Gira el árbol si lo deseas y toca uno de los puntos dorados entre las ramas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingDraft(null);
                  setShowSlotDropdown(false);
                }}
                aria-label="Cancelar colocación"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#F8F5EE]/15 text-[#F8F5EE]/75 hover:text-[#F8F5EE]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {showSlotDropdown && availableSlots.length > 0 && (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-[#D4A94F]/25 bg-[#060B18]/80 p-2">
                {availableSlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={savingOrnament}
                    onClick={() => void commitOrnamentToSlot(pendingDraft, slot.id)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#F8F5EE] hover:bg-[#D4A94F]/20"
                  >
                    <span>{slot.label}</span>
                    <span className="text-[#F6D98A]">Colgar aquí</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowSlotDropdown((v) => !v)}
                className="rounded-xl border border-[#D4A94F]/40 px-3 py-1.5 text-xs font-medium text-[#F6D98A] hover:bg-[#D4A94F]/15"
              >
                {showSlotDropdown ? 'Ocultar lista' : `Elegir de lista (${availableSlots.length})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingDraft(null);
                  setDecoratePanelOpen(true);
                }}
                className="rounded-xl border border-[#F8F5EE]/20 px-3 py-1.5 text-xs text-[#F8F5EE]/80 hover:border-[#F8F5EE]/45"
              >
                Volver al diseño
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notificaciones toast con copo o chispa dorada */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-wish-reveal flex items-center gap-2 rounded-full border border-[#E5B84B]/45 bg-[#091124]/92 px-4 py-2 text-xs font-medium text-[#F8F5EE] shadow-xl"
          >
            <ToastSparkIcon kind={t.kind} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* Contenido principal flotante (oculto cuando se activa "Ver árbol 3D" o durante colocación) */}
      {!treeFocusMode && !placementMode && (
        <main className="pointer-events-none relative z-20 flex h-full w-full items-end justify-center pt-20 sm:items-center sm:justify-start sm:p-8">
          {loadingSession ? (
            <div className="pointer-events-auto glass-panel glass-noise w-full max-w-sm rounded-t-3xl sm:rounded-2xl p-6">
              <GrowingTreeLoader />
            </div>
          ) : !room || !me ? (
            <div className="pointer-events-auto flex w-full max-w-md flex-col gap-3">
              {sessionNotice && <WiltedSnowflakeError message={sessionNotice} />}
              <LandingPanel initialRoomInput={initialRoomCode} onSuccess={handleAuthSuccess} />
            </div>
          ) : (
            <section
              aria-label="Panel de la sala"
              className="pointer-events-auto glass-panel glass-noise max-h-[78vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-5"
            >
              {/* Encabezado de sesión en sala */}
              <div className="flex items-start justify-between gap-3 border-b border-[#F8F5EE]/12 pb-3.5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 rounded-full border border-[#F8F5EE]/70"
                      style={{ backgroundColor: me.participant.color }}
                      aria-hidden="true"
                    />
                    <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F5EE]">
                      Hola, {me.participant.name}
                    </h1>
                  </div>
                  <p className="text-xs text-[#F8F5EE]/70 tabular-nums">
                    Sala <span className="font-mono-code text-[#F6D98A]">{room.code}</span> · {readyCount}/{participatingCount} listos · {(room.ornaments || []).length} {(room.ornaments || []).length === 1 ? 'adorno' : 'adornos'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyPersonalAccessLink()}
                    aria-label="Copiar mi enlace personal de acceso"
                    title="Guarda este enlace privado para volver a entrar desde cualquier navegador"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E5B84B]/30 bg-[#E5B84B]/10 px-2.5 py-1.5 text-xs text-[#F6D98A] hover:border-[#E5B84B]/60 hover:bg-[#E5B84B]/20"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mi acceso</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLeaveLocalView}
                    aria-label="Salir de esta sala en este dispositivo"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#F8F5EE]/15 px-2.5 py-1.5 text-xs text-[#F8F5EE]/70 hover:border-[#C92A37]/50 hover:text-[#F8F5EE]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cambiar</span>
                  </button>
                </div>
              </div>

              {/* Acción principal del participante: Tu carta de deseos, Sorteo o Recuerdo de sala cerrada */}
              {room.status === 'waiting' ? (
                me.participant.isParticipating ? (
                  <div className="rounded-xl border border-[#E5B84B]/30 bg-[#060B18]/55 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#F8F5EE]">Tu carta de deseos</p>
                        <p className="text-xs text-[#F8F5EE]/70">
                          {me.participant.isReady
                            ? 'Tu carta ya está sellada. Puedes editarla antes del sorteo.'
                            : 'Elige entre escribir 1 a 3 ideas o pedir una sorpresa.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        christmasAudio.unlockAndStart();
                        setWishModalOpen(true);
                      }}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98] ${
                        me.participant.isReady
                          ? 'border border-[#E5B84B]/55 bg-[#E5B84B]/18 text-[#F6D98A] hover:bg-[#E5B84B]/28'
                          : 'bg-[#E5B84B] text-[#091124] shadow-lg hover:bg-[#F6D98A]'
                      }`}
                    >
                      <FileEdit className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{me.participant.isReady ? 'Editar mi carta de deseos' : 'Escribir mi carta de deseos'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/45 px-3.5 py-3 text-xs text-[#F8F5EE]/80">
                    Organizas este intercambio sin participar en el sorteo de regalos.
                  </div>
                )
              ) : room.status === 'drawn' ? (
                <div className="rounded-xl border border-[#E5B84B]/45 bg-[#E5B84B]/12 p-4 space-y-3">
                  <p className="font-display text-lg font-semibold text-[#F6D98A]">
                    ¡El sorteo ya se realizó!
                  </p>
                  {me.assignment ? (
                    <button
                      type="button"
                      onClick={() => {
                        christmasAudio.playRevealFanfare();
                        if (stageRef.current) {
                          stageRef.current.playRevealChoreography(() => setRevealOpen(true));
                        } else {
                          setRevealOpen(true);
                        }
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A37] px-4 py-3 text-sm font-semibold text-[#F8F5EE] shadow-lg transition-transform hover:bg-[#D93644] active:scale-[0.98]"
                    >
                      <Gift className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Descubrir a mi amigo secreto</span>
                    </button>
                  ) : (
                    <p className="text-xs text-[#F8F5EE]/80">
                      Todos los participantes ya recibieron su asignación secreta.
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[#E5B84B]/45 bg-[#E5B84B]/12 p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="font-display text-lg font-semibold text-[#F6D98A]">
                      Recuerdo navideño · Sala cerrada
                    </p>
                    <p className="text-xs text-[#F8F5EE]/80">
                      Cerrada el {formatClosureDateLabel(room.eventDate)}. Capturamos el árbol y los regalos en una postal navideña para que la guardes.
                    </p>
                  </div>

                  {keepsakeUrl ? (
                    <button
                      type="button"
                      onClick={() => setKeepsakeModalOpen(true)}
                      className="group relative block w-full overflow-hidden rounded-xl border border-[#E5B84B]/40 bg-[#060B18]/70 text-left focus:outline-none focus:ring-2 focus:ring-[#E5B84B]"
                      aria-label="Ampliar postal de recuerdo navideño"
                    >
                      <img
                        src={keepsakeUrl}
                        alt={`Vista previa del recuerdo navideño de ${room.name}`}
                        className="h-40 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </button>
                  ) : (
                    <div className="flex h-36 items-center justify-center rounded-xl border border-[#E5B84B]/25 bg-[#060B18]/60 p-3">
                      <GrowingTreeLoader label="Creando postal del recuerdo…" />
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {keepsakeUrl ? (
                      <a
                        href={keepsakeUrl}
                        download={`recuerdo-${room.code.toLowerCase()}.png`}
                        className="flex items-center justify-center gap-2 rounded-xl bg-[#E5B84B] px-3.5 py-2.5 text-xs font-semibold text-[#091124] shadow-lg transition-transform hover:bg-[#F6D98A] active:scale-[0.98]"
                      >
                        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Guardar PNG</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={generatingKeepsake}
                        onClick={() => void generateKeepsake(room)}
                        className="flex items-center justify-center gap-2 rounded-xl bg-[#E5B84B] px-3.5 py-2.5 text-xs font-semibold text-[#091124] shadow-lg disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{generatingKeepsake ? 'Capturando…' : 'Capturar recuerdo'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setKeepsakeModalOpen(true);
                        if (!keepsakeUrl && !generatingKeepsake) {
                          void generateKeepsake(room);
                        }
                      }}
                      className="flex items-center justify-center gap-2 rounded-xl border border-[#E5B84B]/45 bg-[#091124]/75 px-3.5 py-2.5 text-xs font-semibold text-[#F6D98A] hover:bg-[#E5B84B]/15"
                    >
                      <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Ver postal</span>
                    </button>
                  </div>

                  {me.assignment && (
                    <button
                      type="button"
                      onClick={() => setRevealOpen(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/55 px-3.5 py-2 text-xs font-medium text-[#F8F5EE]/90 hover:border-[#E5B84B]/45"
                    >
                      <Gift className="h-3.5 w-3.5 text-[#F6D98A]" aria-hidden="true" />
                      <span>Recordar mi amigo secreto</span>
                    </button>
                  )}
                </div>
              )}

              {/* Lista de participantes con revelado escalonado y privacidad total */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#F8F5EE]/75">
                  <span className="font-semibold text-[#F8F5EE]">Participantes</span>
                  <span className="tabular-nums">{room.participants.length} en sala</span>
                </div>

                <ul className="space-y-1.5">
                  {room.participants.map((p, idx) => (
                    <li
                      key={p.id}
                      style={{ animationDelay: `${idx * 45}ms` }}
                      className="animate-wish-reveal flex items-center justify-between gap-2 rounded-xl border border-[#F8F5EE]/10 bg-[#060B18]/50 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-[#F8F5EE]/60"
                          style={{ backgroundColor: p.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-medium text-[#F8F5EE]">
                          {p.name}
                          {p.isAdmin ? ' · Org.' : ''}
                        </span>
                      </div>

                      {!p.isParticipating ? (
                        <span className="text-xs text-[#F8F5EE]/60">Solo organiza</span>
                      ) : p.isReady ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#F6D98A]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Listo</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[#F8F5EE]/60">
                          <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Pendiente</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Controles de Administrador */}
              {me.participant.isAdmin && (
                <AdminControlsPanel
                  room={room}
                  exclusions={exclusions}
                  onAddExclusion={handleAddExclusion}
                  onRemoveExclusion={handleRemoveExclusion}
                  onRemoveParticipant={handleRemoveParticipant}
                  onIssueRecoveryLink={handleIssueRecoveryLink}
                  onStartDraw={handleStartDraw}
                  onDeleteRoom={handleDeleteRoom}
                  onCopySuccess={() => pushToast('Enlace copiado para compartir', 'spark')}
                />
              )}
            </section>
          )}
        </main>
      )}

      {/* Modal de Tu carta de deseos */}
      {wishModalOpen && me && (
        <WishLetterModal
          initialLetter={me.letter}
          isSaving={savingLetter}
          onSave={handleSaveLetter}
          onClose={() => setWishModalOpen(false)}
        />
      )}

      {/* Panel compacto Decorar árbol */}
      {decoratePanelOpen && me && room && room.status !== 'closed' && (
        <DecorateTreePanel
          key={editingOrnament?.id || 'new'}
          existingOrnament={editingOrnament}
          myOrnaments={myOrnaments}
          maxOrnaments={MAX_ORNAMENTS_PER_PARTICIPANT}
          defaultFromName={me.participant.name}
          reduceMotion={reduceMotion}
          isSaving={savingOrnament}
          onSelectExistingOrnament={(orn) => setEditingOrnament(orn)}
          onStartNewOrnament={() => setEditingOrnament(null)}
          onStartPlacement={handleStartPlacement}
          onQuickSaveExisting={
            editingOrnament
              ? (draft) => void commitOrnamentToSlot(draft, draft.slotId)
              : undefined
          }
          onDelete={
            editingOrnament
              ? (ornamentId) => void handleDeleteOrnament(ornamentId)
              : undefined
          }
          onClose={() => {
            setDecoratePanelOpen(false);
            setEditingOrnament(null);
          }}
        />
      )}

      {/* Popover de detalle al tocar un adorno en el árbol */}
      {selectedOrnament && room && me && !placementMode && !decoratePanelOpen && (
        <OrnamentDetailPopover
          ornament={selectedOrnament}
          participants={room.participants}
          currentUserId={me.participant.id}
          isAdmin={me.participant.isAdmin}
          isDeleting={savingOrnament}
          readOnly={room.status === 'closed'}
          onEdit={(orn) => openDecoratePanel(orn)}
          onDelete={(id) => void handleDeleteOrnament(id)}
          onClose={() => setSelectedOrnament(null)}
        />
      )}

      {/* Modal de recuerdo navideño ampliado y descarga PNG */}
      {keepsakeModalOpen && room && (
        <KeepsakeMockupModal
          room={room}
          mockupUrl={keepsakeUrl}
          generating={generatingKeepsake}
          onRegenerate={() => void generateKeepsake(room)}
          onClose={() => setKeepsakeModalOpen(false)}
        />
      )}

      {/* Overlay de revelación final */}
      {revealOpen && me?.assignment && (
        <RevealCardOverlay
          assignment={me.assignment}
          onClose={() => {
            setRevealOpen(false);
            stageRef.current?.focusTreeOverview();
          }}
        />
      )}
    </div>
  );
}
