import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Check, Copy, KeyRound, Lock, QrCode, Share2, ShieldAlert, Shuffle, Trash2, UserMinus, X } from 'lucide-react';
import { formatClosureDateLabel, getShareableBaseOrigin, isPrivatePreviewOrigin } from '../shared/logic';
import type { ExclusionPair, PublicRoom } from '../shared/types';
import { WiltedSnowflakeError } from './FestiveStatusArt';

interface AdminControlsPanelProps {
  room: PublicRoom;
  exclusions: ExclusionPair[];
  onAddExclusion: (aId: string, bId: string) => Promise<void>;
  onRemoveExclusion: (id: string) => Promise<void>;
  onRemoveParticipant: (participantId: string) => Promise<void>;
  onIssueRecoveryLink: (participantId: string) => Promise<{ participantName: string; token: string }>;
  onStartDraw: () => Promise<void>;
  onDeleteRoom: () => Promise<void>;
  onCopySuccess: () => void;
}

export default function AdminControlsPanel({
  room,
  exclusions,
  onAddExclusion,
  onRemoveExclusion,
  onRemoveParticipant,
  onIssueRecoveryLink,
  onStartDraw,
  onDeleteRoom,
  onCopySuccess,
}: AdminControlsPanelProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [personA, setPersonA] = useState('');
  const [personB, setPersonB] = useState('');
  const [adminErr, setAdminErr] = useState('');
  const [confirmDrawOpen, setConfirmDrawOpen] = useState(false);
  const [busyDraw, setBusyDraw] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [issuingForId, setIssuingForId] = useState<string | null>(null);
  const [recoveryPreview, setRecoveryPreview] = useState<{
    name: string;
    url: string;
    token: string;
    copied: boolean;
  } | null>(null);

  const participating = room.participants.filter((p) => p.isParticipating);
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareableOrigin = getShareableBaseOrigin(currentOrigin);
  const usingPrivatePreview = isPrivatePreviewOrigin(currentOrigin);
  const inviteUrl = shareableOrigin ? `${shareableOrigin}/?sala=${encodeURIComponent(room.code)}` : '';

  const whatsappText = encodeURIComponent(
    `¡Te invito a nuestro intercambio "${room.name}" en Regalo Secreto! 🎄🎁\n` +
      `Fecha: ${room.eventDate}${room.budget ? ` · Presupuesto sugerido: ${room.budget}` : ''}\n` +
      `Entra aquí con tu nombre y registra tus deseos: ${inviteUrl}`
  );
  const whatsappUrl = `https://wa.me/?text=${whatsappText}`;

  useEffect(() => {
    if (!showQr || !inviteUrl) return;
    QRCode.toDataURL(inviteUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#091124', light: '#F8F5EE' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [showQr, inviteUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      onCopySuccess();
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setAdminErr('No pudimos copiar automáticamente. Copia el código: ' + room.code);
    }
  };

  const handleCreateExclusion = async () => {
    setAdminErr('');
    if (!personA || !personB || personA === personB) {
      setAdminErr('Selecciona dos participantes distintos para excluirlos entre sí.');
      return;
    }
    try {
      await onAddExclusion(personA, personB);
      setPersonA('');
      setPersonB('');
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'No se pudo agregar la exclusión.');
    }
  };

  const handleConfirmDraw = async () => {
    setAdminErr('');
    setBusyDraw(true);
    try {
      await onStartDraw();
      setConfirmDrawOpen(false);
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'No se pudo iniciar el sorteo.');
      setConfirmDrawOpen(false);
    } finally {
      setBusyDraw(false);
    }
  };

  const handleConfirmDeleteRoom = async () => {
    setAdminErr('');
    setBusyDelete(true);
    try {
      await onDeleteRoom();
      setConfirmDeleteOpen(false);
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'No se pudo eliminar la sala.');
      setConfirmDeleteOpen(false);
    } finally {
      setBusyDelete(false);
    }
  };

  const handleGenerateParticipantLink = async (participantId: string) => {
    setAdminErr('');
    setIssuingForId(participantId);
    try {
      const res = await onIssueRecoveryLink(participantId);
      const base = getShareableBaseOrigin(window.location.origin);
      const url = `${base}/?sala=${encodeURIComponent(room.code)}#llave=${encodeURIComponent(res.token)}`;
      let copiedOk = false;
      try {
        await navigator.clipboard.writeText(url);
        copiedOk = true;
      } catch {
        copiedOk = false;
      }
      setRecoveryPreview({ name: res.participantName, url, token: res.token, copied: copiedOk });
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'No se pudo generar el enlace de acceso.');
    } finally {
      setIssuingForId(null);
    }
  };

  const nameById = (id: string) => room.participants.find((p) => p.id === id)?.name || 'Participante';

  return (
    <div className="space-y-4">
      {/* Compartir invitación (solo mientras no ha cerrado) */}
      {room.status !== 'closed' && (
      <div className="rounded-xl border border-[#E5B84B]/25 bg-[#060B18]/55 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#F6D98A]">Invitar participantes</span>
          <span className="font-mono-code text-xs text-[#F8F5EE]/80">{room.code}</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copiar enlace de invitación"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5B84B]/40 bg-[#E5B84B]/15 px-2.5 py-2 text-xs font-semibold text-[#F6D98A] transition-transform active:scale-95 whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D6F42] px-2.5 py-2 text-xs font-semibold text-[#F8F5EE] transition-transform hover:bg-[#23824E] active:scale-95 whitespace-nowrap"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => setShowQr((s) => !s)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F8F5EE]/20 bg-[#091124]/80 px-2.5 py-2 text-xs font-semibold text-[#F8F5EE] transition-colors hover:border-[#E5B84B]/50 whitespace-nowrap"
          >
            <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{showQr ? 'Ocultar QR' : 'QR'}</span>
          </button>
        </div>

        {showQr && qrDataUrl && (
          <div className="flex flex-col items-center gap-2 rounded-xl bg-[#F8F5EE] p-3 text-[#091124]">
            <img src={qrDataUrl} alt={`Código QR de la sala ${room.code}`} className="h-40 w-40 rounded-lg" />
            <p className="text-xs font-medium">Escanea para unirte a {room.name}</p>
          </div>
        )}
      </div>
      )}

      {adminErr && <WiltedSnowflakeError message={adminErr} />}

      {/* Exclusiones (solo antes del sorteo) */}
      {room.status === 'waiting' && (
        <div className="rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/55 p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-[#F8F5EE]/90">Exclusiones (parejas o personas que no deben tocarse)</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <select
              aria-label="Primer participante para exclusión"
              value={personA}
              onChange={(e) => setPersonA(e.target.value)}
              className="rounded-xl border border-[#F8F5EE]/20 bg-[#091124] px-2.5 py-2 text-xs text-[#F8F5EE] focus:border-[#E5B84B] focus:outline-none"
            >
              <option value="">Persona 1…</option>
              {participating.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Segundo participante para exclusión"
              value={personB}
              onChange={(e) => setPersonB(e.target.value)}
              className="rounded-xl border border-[#F8F5EE]/20 bg-[#091124] px-2.5 py-2 text-xs text-[#F8F5EE] focus:border-[#E5B84B] focus:outline-none"
            >
              <option value="">Persona 2…</option>
              {participating.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleCreateExclusion()}
              disabled={participating.length < 2}
              className="rounded-xl border border-[#E5B84B]/45 bg-[#E5B84B]/15 px-3 py-2 text-xs font-semibold text-[#F6D98A] hover:bg-[#E5B84B]/25 disabled:opacity-45"
            >
              Agregar
            </button>
          </div>

          {exclusions.length > 0 && (
            <ul className="space-y-1.5 pt-1">
              {exclusions.map((ex) => (
                <li
                  key={ex.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#F8F5EE]/10 bg-[#091124]/70 px-2.5 py-1.5 text-xs"
                >
                  <span className="text-[#F8F5EE]/85">
                    {nameById(ex.participantAId)} ↔ {nameById(ex.participantBId)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void onRemoveExclusion(ex.id)}
                    aria-label={`Eliminar exclusión entre ${nameById(ex.participantAId)} y ${nameById(ex.participantBId)}`}
                    className="rounded p-1 text-[#F8F5EE]/60 hover:bg-[#C92A37]/20 hover:text-[#F8F5EE]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Administración y enlaces de recuperación para participantes */}
      {room.participants.some((p) => !p.isAdmin) && (
        <div className="rounded-xl border border-[#F8F5EE]/12 bg-[#060B18]/45 p-3 space-y-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[#F8F5EE]/85">Recuperación y participantes</p>
            <p className="text-[11px] text-[#F8F5EE]/60">
              Si alguien perdió su sesión, envíale un enlace personal para que vuelva a entrar sin ver su amigo secreto.
            </p>
          </div>

          {usingPrivatePreview && (
            <p className="rounded-lg border border-[#E5B84B]/25 bg-[#E5B84B]/10 px-2.5 py-1.5 text-[11px] leading-snug text-[#F6D98A]/90">
              Estás en la vista previa de desarrollo; los enlaces usan automáticamente la URL compartida. Si desplegaste en Cloud Run con otro dominio, abre ese dominio para copiar enlaces propios.
            </p>
          )}

          {recoveryPreview && (
            <div className="rounded-xl border border-[#E5B84B]/45 bg-[#091124]/90 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#F6D98A]">
                  Enlace privado para {recoveryPreview.name}
                </span>
                <button
                  type="button"
                  onClick={() => setRecoveryPreview(null)}
                  aria-label="Cerrar enlace generado"
                  className="text-[#F8F5EE]/60 hover:text-[#F8F5EE]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <input
                type="text"
                readOnly
                value={recoveryPreview.url}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`Enlace personal de ${recoveryPreview.name}`}
                className="w-full rounded-lg border border-[#F8F5EE]/15 bg-[#060B18] px-2.5 py-1.5 font-mono-code text-[11px] text-[#F8F5EE]/90"
              />
              <p className="font-mono-code text-[10px] text-[#F8F5EE]/70 break-all">
                Alternativa manual → Sala: <span className="text-[#F6D98A]">{room.code}</span> · Llave:{' '}
                <span className="text-[#F6D98A]">{recoveryPreview.token}</span>
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#F8F5EE]/65">
                  {recoveryPreview.copied ? 'Copiado al portapapeles. Compártelo solo con esa persona.' : 'Copia y envíaselo solo a esa persona.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(recoveryPreview.url)
                      .then(() => setRecoveryPreview((prev) => (prev ? { ...prev, copied: true } : prev)))
                      .catch(() => {});
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E5B84B] px-2.5 py-1 text-[11px] font-semibold text-[#091124]"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span>Copiar</span>
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            {room.participants
              .filter((p) => !p.isAdmin)
              .map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F8F5EE]/10 bg-[#091124]/65 px-2.5 py-1.5"
                >
                  <span className="text-xs font-medium text-[#F8F5EE] truncate">{p.name}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={issuingForId === p.id}
                      onClick={() => void handleGenerateParticipantLink(p.id)}
                      aria-label={`Generar enlace de acceso para ${p.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5B84B]/40 bg-[#E5B84B]/12 px-2 py-1 text-[11px] font-medium text-[#F6D98A] transition-colors hover:bg-[#E5B84B]/25 disabled:opacity-50"
                    >
                      <KeyRound className="h-3 w-3" aria-hidden="true" />
                      <span>{issuingForId === p.id ? 'Generando…' : 'Enlace de acceso'}</span>
                    </button>

                    {room.status === 'waiting' && (
                      <button
                        type="button"
                        onClick={() => void onRemoveParticipant(p.id)}
                        aria-label={`Retirar a ${p.name} de la sala`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C92A37]/35 bg-[#C92A37]/12 px-2 py-1 text-[11px] text-[#F8F5EE]/85 transition-colors hover:bg-[#C92A37]/30"
                      >
                        <UserMinus className="h-3 w-3" aria-hidden="true" />
                        <span>Retirar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Botón de Iniciar sorteo / Estado */}
      {room.status === 'waiting' ? (
        <button
          type="button"
          onClick={() => {
            setAdminErr('');
            setConfirmDrawOpen(true);
          }}
          disabled={participating.length < 2}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A37] px-4 py-3 text-sm font-semibold text-[#F8F5EE] shadow-lg transition-transform hover:bg-[#D93644] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Shuffle className="h-4 w-4" aria-hidden="true" />
          <span>
            {participating.length < 2
              ? 'Faltan participantes para sortear (mín. 2)'
              : `Iniciar sorteo (${participating.length} participantes)`}
          </span>
        </button>
      ) : room.status === 'drawn' ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/10 px-3.5 py-2.5 text-xs text-[#F6D98A]">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>El sorteo ya se realizó. La sala cerrará el {formatClosureDateLabel(room.eventDate)}.</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-[#E5B84B]/35 bg-[#E5B84B]/10 px-3.5 py-2.5 text-xs text-[#F6D98A]">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sala cerrada el {formatClosureDateLabel(room.eventDate)} con recuerdo navideño guardado.</span>
        </div>
      )}

      {/* Zona de administración: Eliminar sala */}
      <div className="border-t border-[#F8F5EE]/12 pt-3">
        <button
          type="button"
          onClick={() => {
            setAdminErr('');
            setConfirmDeleteOpen(true);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#C92A37]/40 bg-[#C92A37]/10 px-3.5 py-2 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#C92A37]/25 hover:text-[#F8F5EE]"
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Eliminar sala permanentemente</span>
        </button>
      </div>

      {/* Diálogo de confirmación antes de iniciar el sorteo */}
      {confirmDrawOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-draw-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/80 p-4"
        >
          <div className="glass-panel glass-noise w-full max-w-md rounded-2xl p-6 text-[#F8F5EE]">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-[#E5B84B]" aria-hidden="true" />
                <h3 id="confirm-draw-title" className="font-display text-xl font-semibold">
                  ¿Iniciar el sorteo ahora?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDrawOpen(false)}
                aria-label="Cerrar confirmación"
                className="rounded-lg p-1 text-[#F8F5EE]/70 hover:text-[#F8F5EE]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#F8F5EE]/80">
              Participarán <strong className="text-[#F6D98A] tabular-nums">{participating.length}</strong> personas.
              Al confirmar, la sala quedará bloqueada para evitar cambios o repeticiones accidentales y cada quien
              descubrirá únicamente a su amigo secreto.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDrawOpen(false)}
                className="rounded-xl border border-[#F8F5EE]/20 px-4 py-2 text-sm font-medium text-[#F8F5EE]/85 hover:bg-[#F8F5EE]/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyDraw}
                onClick={() => void handleConfirmDraw()}
                className="rounded-xl bg-[#C92A37] px-4 py-2 text-sm font-semibold text-[#F8F5EE] hover:bg-[#D93644] disabled:opacity-60"
              >
                {busyDraw ? 'Sorteando…' : 'Confirmar sorteo'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Diálogo de confirmación antes de eliminar la sala */}
      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-room-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/80 p-4"
        >
          <div className="glass-panel glass-noise w-full max-w-md rounded-2xl p-6 text-[#F8F5EE]">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-[#C92A37]" aria-hidden="true" />
                <h3 id="confirm-delete-room-title" className="font-display text-xl font-semibold">
                  ¿Eliminar la sala {room.code}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label="Cerrar confirmación de eliminación"
                className="rounded-lg p-1 text-[#F8F5EE]/70 hover:text-[#F8F5EE]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#F8F5EE]/80">
              Se borrarán de forma permanente la sala <strong className="text-[#F6D98A]">{room.name}</strong>,
              los participantes, las cartas de deseos y todos los adornos del árbol. Esta acción no se puede deshacer.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-xl border border-[#F8F5EE]/20 px-4 py-2 text-sm font-medium text-[#F8F5EE]/85 hover:bg-[#F8F5EE]/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyDelete}
                onClick={() => void handleConfirmDeleteRoom()}
                className="rounded-xl bg-[#C92A37] px-4 py-2 text-sm font-semibold text-[#F8F5EE] hover:bg-[#D93644] disabled:opacity-60"
              >
                {busyDelete ? 'Eliminando…' : 'Sí, eliminar sala'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
