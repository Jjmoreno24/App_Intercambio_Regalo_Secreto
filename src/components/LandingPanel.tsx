import { useEffect, useState, type FormEvent } from 'react';
import { Gift, KeyRound, LockKeyhole, RotateCcw, Sparkles, UserPlus } from 'lucide-react';
import { extractRecoveryFromInput, extractRoomCode } from '../shared/logic';
import { ApiClientError, createRoom, joinRoom, recoverRoomSession } from '../services/api';
import type { PublicRoom } from '../shared/types';
import { christmasAudio } from '../audio/christmasAudio';
import { WiltedSnowflakeError } from './FestiveStatusArt';

interface LandingPanelProps {
  initialRoomInput?: string;
  onSuccess: (room: PublicRoom, token: string, participantId: string, isNewRoom: boolean) => void;
}

export default function LandingPanel({ initialRoomInput = '', onSuccess }: LandingPanelProps) {
  const [tab, setTab] = useState<'create' | 'join' | 'recover'>(initialRoomInput ? 'join' : 'create');

  // Campos de crear sala
  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState(() => {
    const now = new Date();
    const dec24 = new Date(now.getFullYear(), 11, 24);
    const target = now > dec24 ? new Date(now.getFullYear() + 1, 11, 24) : dec24;
    return target.toISOString().slice(0, 10);
  });
  const [budget, setBudget] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminParticipates, setAdminParticipates] = useState(true);
  const [createPin, setCreatePin] = useState('');

  // Campos de unirse a sala
  const [roomInput, setRoomInput] = useState(initialRoomInput);
  const [joinName, setJoinName] = useState('');
  const [joinPin, setJoinPin] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);

  // Campos de recuperar sesión existente
  const [recoverMode, setRecoverMode] = useState<'pin' | 'key'>('pin');
  const [recoverRoomInput, setRecoverRoomInput] = useState(initialRoomInput);
  const [recoverName, setRecoverName] = useState('');
  const [recoverPin, setRecoverPin] = useState('');
  const [recoverKey, setRecoverKey] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  useEffect(() => {
    if (initialRoomInput) {
      setRoomInput(initialRoomInput);
      setRecoverRoomInput(initialRoomInput);
      setTab('join');
    }
  }, [initialRoomInput]);

  const triggerError = (msg: string, nameSuggestions: string[] = []) => {
    setErrorMsg(msg);
    setSuggestions(nameSuggestions);
    setShakeKey((k) => k + 1);
    christmasAudio.playValidationBump();
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    christmasAudio.unlockAndStart();
    setErrorMsg('');
    setSuggestions([]);

    if (eventName.trim().length < 2) {
      triggerError('Escribe el nombre del intercambio (por ejemplo, "Navidad en familia").');
      return;
    }
    if (!eventDate) {
      triggerError('Selecciona la fecha del intercambio.');
      return;
    }
    if (adminName.trim().length < 2) {
      triggerError('Escribe tu nombre para identificarte en la sala.');
      return;
    }
    if (createPin.trim() && createPin.trim().length < 4) {
      triggerError('Si eliges un PIN de recuperación, usa al menos 4 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createRoom({
        name: eventName.trim(),
        eventDate,
        budget: budget.trim(),
        adminName: adminName.trim(),
        adminParticipates,
        ...(createPin.trim() ? { pin: createPin.trim() } : {}),
      });
      christmasAudio.playJoinChime();
      onSuccess(res.room, res.token, res.participantId, true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        triggerError(err.message);
      } else {
        triggerError('No pudimos crear la sala. Inténtalo de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    christmasAudio.unlockAndStart();
    setErrorMsg('');
    setSuggestions([]);

    // Si pegaron un enlace personal con #llave=, recuperamos la sesión automáticamente
    const extracted = extractRecoveryFromInput(roomInput);
    if (extracted.code && extracted.key) {
      setSubmitting(true);
      try {
        const res = await recoverRoomSession(extracted.code, { key: extracted.key });
        christmasAudio.playJoinChime();
        onSuccess(res.room, res.token, res.participantId, false);
        return;
      } catch (err) {
        triggerError(err instanceof ApiClientError ? err.message : 'No pudimos restaurar tu enlace de acceso.');
        setSubmitting(false);
        return;
      }
    }

    const parsedCode = extracted.code;
    if (!parsedCode) {
      triggerError('Pega el enlace completo o escribe un código de sala válido (ej. NOEL-4K8P).');
      return;
    }
    if (joinName.trim().length < 2) {
      triggerError('Escribe tu nombre para unirte al intercambio.');
      return;
    }
    if (joinPin.trim() && joinPin.trim().length < 4) {
      triggerError('Si eliges un PIN de recuperación, usa al menos 4 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await joinRoom(parsedCode, joinName.trim(), joinPin.trim() || undefined);
      christmasAudio.playJoinChime();
      onSuccess(res.room, res.token, res.participantId, false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        triggerError(err.message, err.suggestions || []);
      } else {
        triggerError('No pudimos conectarnos a esa sala.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    christmasAudio.unlockAndStart();
    setErrorMsg('');
    setSuggestions([]);

    const extracted = extractRecoveryFromInput(recoverRoomInput);
    const keyFromField = recoverKey.trim();
    const extractedFromKeyField = !extracted.code && keyFromField ? extractRecoveryFromInput(keyFromField) : null;
    const targetCode = extracted.code || extractedFromKeyField?.code || extractRoomCode(recoverRoomInput);
    const resolvedKey = extracted.key || extractedFromKeyField?.key || keyFromField;

    if (!targetCode) {
      triggerError('Pega tu enlace de acceso o escribe el código de la sala (ej. NOEL-4K8P).');
      return;
    }

    if (recoverMode === 'key' && !resolvedKey) {
      triggerError('Pega tu enlace personal (#llave=...) o escribe tu llave de acceso.');
      return;
    }

    if (recoverMode === 'pin') {
      if (recoverName.trim().length < 2) {
        triggerError('Escribe el nombre exacto con el que entraste a esa sala.');
        return;
      }
      if (!recoverPin.trim()) {
        triggerError('Escribe el PIN de recuperación que registraste al entrar.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await recoverRoomSession(
        targetCode,
        recoverMode === 'key'
          ? { key: resolvedKey }
          : { name: recoverName.trim(), pin: recoverPin.trim() }
      );
      christmasAudio.playJoinChime();
      onSuccess(res.room, res.token, res.participantId, false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        triggerError(err.message);
      } else {
        triggerError('No pudimos recuperar tu sesión en esa sala.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Inicio de Regalo Secreto"
      className="glass-panel glass-noise w-full max-w-md max-h-[82vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 text-[#F8F5EE] transition-transform duration-300"
    >
      <div className="mb-4 space-y-1.5">
        <p className="text-xs font-medium tracking-wider text-[#F6D98A]">
          Intercambio de amigo secreto
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold leading-tight text-[#F8F5EE] [text-wrap:balance]">
          Organiza un sorteo mágico y 100% secreto
        </h1>
        <p className="text-sm text-[#F8F5EE]/75">
          Crea una sala, entra con un código o recupera tu acceso si cambiaste de dispositivo.
        </p>
      </div>

      {/* Selector de modo */}
      <div
        role="tablist"
        aria-label="Elegir acción"
        className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-[#E5B84B]/20 bg-[#060B18]/65 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'create'}
          onClick={() => {
            setTab('create');
            setErrorMsg('');
            setSuggestions([]);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap ${
            tab === 'create'
              ? 'bg-[#E5B84B] text-[#091124] shadow-sm'
              : 'text-[#F8F5EE]/80 hover:text-[#F8F5EE]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Crear sala</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'join'}
          onClick={() => {
            setTab('join');
            setErrorMsg('');
            setSuggestions([]);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap ${
            tab === 'join'
              ? 'bg-[#E5B84B] text-[#091124] shadow-sm'
              : 'text-[#F8F5EE]/80 hover:text-[#F8F5EE]'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Unirme</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'recover'}
          onClick={() => {
            setTab('recover');
            setErrorMsg('');
            setSuggestions([]);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-medium transition-all duration-200 whitespace-nowrap ${
            tab === 'recover'
              ? 'bg-[#E5B84B] text-[#091124] shadow-sm'
              : 'text-[#F8F5EE]/80 hover:text-[#F8F5EE]'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Recuperar</span>
        </button>
      </div>

      {errorMsg && (
        <div key={shakeKey} className="mb-4 animate-shake">
          <WiltedSnowflakeError message={errorMsg} />
          {suggestions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#F8F5EE]/75">Sugerencias disponibles:</span>
              {suggestions.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  onClick={() => {
                    setJoinName(alt);
                    setErrorMsg('');
                    setSuggestions([]);
                  }}
                  className="rounded-lg border border-[#E5B84B]/50 bg-[#E5B84B]/15 px-2.5 py-1 text-xs font-medium text-[#F6D98A] transition-transform hover:bg-[#E5B84B]/25 active:scale-95"
                >
                  Usar "{alt}"
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'create' ? (
        <form onSubmit={handleCreateSubmit} className="space-y-3" noValidate>
          <div>
            <label htmlFor="event-name" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
              Nombre del evento
            </label>
            <input
              id="event-name"
              type="text"
              required
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder="Ej. Navidad Familia López"
              className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="event-date" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                Fecha del intercambio
              </label>
              <input
                id="event-date"
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] focus:border-[#E5B84B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="event-budget" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                Presupuesto (opcional)
              </label>
              <input
                id="event-budget"
                type="text"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="Ej. $400 MXN"
                className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="admin-name" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                Tu nombre (administrador)
              </label>
              <input
                id="admin-name"
                type="text"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Ej. Sofía"
                className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="create-pin-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                PIN personal (opcional)
              </label>
              <input
                id="create-pin-input"
                type="password"
                autoComplete="new-password"
                value={createPin}
                onChange={(e) => setCreatePin(e.target.value)}
                placeholder="Ej. 2026 (para recuperar)"
                className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#F8F5EE]/12 bg-[#060B18]/45 px-3.5 py-2.5 text-sm text-[#F8F5EE]/90">
            <input
              type="checkbox"
              checked={adminParticipates}
              onChange={(e) => setAdminParticipates(e.target.checked)}
              className="h-4 w-4 rounded accent-[#E5B84B]"
            />
            <span>También participo en el intercambio</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A37] px-5 py-3 text-sm font-semibold text-[#F8F5EE] shadow-lg transition-all duration-150 hover:bg-[#D93644] active:scale-[0.98] disabled:opacity-60"
          >
            <Gift className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitting ? 'Creando sala…' : 'Crear sala navideña'}</span>
          </button>
        </form>
      ) : tab === 'join' ? (
        <form onSubmit={handleJoinSubmit} className="space-y-3" noValidate>
          <div>
            <label htmlFor="room-code-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
              Código o enlace de la sala
            </label>
            <input
              id="room-code-input"
              type="text"
              required
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Pega el enlace o código (ej. NOEL-4K8P)"
              className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="join-name-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
              Tu nombre
            </label>
            <input
              id="join-name-input"
              type="text"
              required
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              placeholder="Ej. Mateo"
              className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="join-pin-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
              PIN personal de recuperación (opcional)
            </label>
            <input
              id="join-pin-input"
              type="password"
              autoComplete="new-password"
              value={joinPin}
              onChange={(e) => setJoinPin(e.target.value)}
              placeholder="Mín. 4 caracteres para volver desde otro celular"
              className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1D6F42] px-5 py-3 text-sm font-semibold text-[#F8F5EE] shadow-lg transition-all duration-150 hover:bg-[#23824E] active:scale-[0.98] disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitting ? 'Entrando…' : 'Entrar a la sala'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleRecoverSubmit} className="space-y-3" noValidate>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/55 p-1">
            <button
              type="button"
              onClick={() => {
                setRecoverMode('pin');
                setErrorMsg('');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                recoverMode === 'pin'
                  ? 'bg-[#E5B84B]/20 text-[#F6D98A]'
                  : 'text-[#F8F5EE]/70 hover:text-[#F8F5EE]'
              }`}
            >
              Con nombre y PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoverMode('key');
                setErrorMsg('');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                recoverMode === 'key'
                  ? 'bg-[#E5B84B]/20 text-[#F6D98A]'
                  : 'text-[#F8F5EE]/70 hover:text-[#F8F5EE]'
              }`}
            >
              Con llave o enlace
            </button>
          </div>

          <div>
            <label htmlFor="recover-room-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
              {recoverMode === 'key' ? 'Enlace personal o código de sala' : 'Código o enlace de la sala'}
            </label>
            <input
              id="recover-room-input"
              type="text"
              required
              value={recoverRoomInput}
              onChange={(e) => setRecoverRoomInput(e.target.value)}
              placeholder={
                recoverMode === 'key'
                  ? 'Pega tu enlace con #llave=... o el código (NOEL-4K8P)'
                  : 'Ej. NOEL-4K8P'
              }
              className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
            />
          </div>

          {recoverMode === 'pin' ? (
            <>
              <div>
                <label htmlFor="recover-name-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                  Tu nombre en la sala
                </label>
                <input
                  id="recover-name-input"
                  type="text"
                  required
                  value={recoverName}
                  onChange={(e) => setRecoverName(e.target.value)}
                  placeholder="Ej. Sofía"
                  className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="recover-pin-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                  Tu PIN personal
                </label>
                <input
                  id="recover-pin-input"
                  type="password"
                  required
                  value={recoverPin}
                  onChange={(e) => setRecoverPin(e.target.value)}
                  placeholder="El PIN que elegiste al entrar"
                  className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
                />
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="recover-key-input" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                Llave personal (si no venía en el enlace)
              </label>
              <input
                id="recover-key-input"
                type="text"
                value={recoverKey}
                onChange={(e) => setRecoverKey(e.target.value)}
                placeholder="Pega la llave compartida por el organizador"
                className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#060B18]/75 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E5B84B] px-5 py-3 text-sm font-semibold text-[#091124] shadow-lg transition-all duration-150 hover:bg-[#F6D98A] active:scale-[0.98] disabled:opacity-60"
          >
            <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitting ? 'Recuperando…' : 'Volver a entrar a mi sala'}</span>
          </button>
        </form>
      )}
    </section>
  );
}
