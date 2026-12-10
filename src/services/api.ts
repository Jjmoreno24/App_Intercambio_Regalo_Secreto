import type {
  ExclusionPair,
  MePayload,
  OrnamentColorHex,
  OrnamentFinish,
  OrnamentShape,
  OrnamentType,
  PublicRoom,
  TreeOrnament,
  WishItem,
  WishMode,
} from '../shared/types';

const SESSION_PREFIX = 'regalo_secreto_session_';
const LAST_ROOM_KEY = 'regalo_secreto_last_room';

export interface StoredSession {
  roomCode: string;
  token: string;
  participantId: string;
}

export function saveRoomSession(session: StoredSession) {
  try {
    const code = session.roomCode.toUpperCase();
    localStorage.setItem(`${SESSION_PREFIX}${code}`, JSON.stringify({ ...session, roomCode: code }));
    localStorage.setItem(LAST_ROOM_KEY, code);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function loadRoomSession(roomCode: string): StoredSession | null {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${roomCode.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed && parsed.token && parsed.roomCode) return parsed;
  } catch {
    // Ignorar
  }
  return null;
}

export function clearRoomSession(roomCode: string) {
  try {
    localStorage.removeItem(`${SESSION_PREFIX}${roomCode.toUpperCase()}`);
    if (localStorage.getItem(LAST_ROOM_KEY) === roomCode.toUpperCase()) {
      localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // Ignorar
  }
}

export function getLastRoomCode(): string | null {
  try {
    return localStorage.getItem(LAST_ROOM_KEY);
  } catch {
    return null;
  }
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  suggestions?: string[];
  fields?: Record<string, string>;

  constructor(
    status: number,
    message: string,
    code?: string,
    suggestions?: string[],
    fields?: Record<string, string>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.suggestions = suggestions;
    this.fields = fields;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  let data: {
    error?: string;
    code?: string;
    suggestions?: string[];
    fields?: Record<string, string>;
  } = {};

  if (rawText) {
    try {
      data = JSON.parse(rawText) as typeof data;
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    let fallbackMessage = `No se pudo completar la operación (HTTP ${res.status}).`;
    if (res.status === 404 && !contentType.includes('application/json')) {
      fallbackMessage =
        'Esta versión publicada aún no tiene la ruta de recuperación actualizada. Abre la vista previa reciente (Development URL) o vuelve a publicar la app.';
    } else if (res.status === 401 || res.status === 403) {
      fallbackMessage = 'Tu sesión con el navegador expiró o requiere recargar la página (HTTP ' + res.status + ').';
    } else if (res.status >= 500) {
      fallbackMessage = `El servidor está reiniciando o tuvo un fallo temporal (HTTP ${res.status}). Recarga en unos segundos.`;
    }
    throw new ApiClientError(
      res.status,
      data.error || fallbackMessage,
      data.code,
      data.suggestions,
      data.fields
    );
  }

  if (!contentType.includes('application/json') && !rawText.trim().startsWith('{')) {
    throw new ApiClientError(
      res.status || 502,
      'El servidor devolvió una respuesta inesperada. Recarga la página e intenta nuevamente.'
    );
  }

  return data as T;
}

export function createRoom(input: {
  name: string;
  eventDate: string;
  budget: string;
  adminName: string;
  adminParticipates: boolean;
  pin?: string;
}) {
  return apiFetch<{ room: PublicRoom; token: string; participantId: string }>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getPublicRoom(code: string) {
  return apiFetch<{ room: PublicRoom }>(`/api/rooms/${encodeURIComponent(code)}`);
}

export function joinRoom(code: string, name: string, pin?: string) {
  return apiFetch<{ room: PublicRoom; token: string; participantId: string }>(
    `/api/rooms/${encodeURIComponent(code)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({ name, ...(pin ? { pin } : {}) }),
    }
  );
}

export function recoverRoomSession(
  code: string,
  payload: { key?: string; name?: string; pin?: string }
) {
  return apiFetch<{ room: PublicRoom; token: string; participantId: string }>(
    `/api/rooms/${encodeURIComponent(code)}/recover`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function issueParticipantRecoveryLink(code: string, token: string, participantId: string) {
  return apiFetch<{ participantId: string; participantName: string; token: string }>(
    `/api/rooms/${encodeURIComponent(code)}/participants/${encodeURIComponent(participantId)}/recovery-link`,
    {
      method: 'POST',
    },
    token
  );
}

export function getMe(code: string, token: string) {
  return apiFetch<{ room: PublicRoom; me: MePayload }>(`/api/rooms/${encodeURIComponent(code)}/me`, {}, token);
}

export function saveLetter(
  code: string,
  token: string,
  payload: { wishMode: WishMode; wishes: WishItem[]; surpriseNote: string }
) {
  return apiFetch<{ room: PublicRoom; me: MePayload }>(
    `/api/rooms/${encodeURIComponent(code)}/letter`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function addExclusion(code: string, token: string, participantAId: string, participantBId: string) {
  return apiFetch<{ room: PublicRoom; exclusions: ExclusionPair[] }>(
    `/api/rooms/${encodeURIComponent(code)}/exclusions`,
    {
      method: 'POST',
      body: JSON.stringify({ participantAId, participantBId }),
    },
    token
  );
}

export function removeExclusion(code: string, token: string, exclusionId: string) {
  return apiFetch<{ room: PublicRoom; exclusions: ExclusionPair[] }>(
    `/api/rooms/${encodeURIComponent(code)}/exclusions/${encodeURIComponent(exclusionId)}`,
    {
      method: 'DELETE',
    },
    token
  );
}

export function removeParticipant(code: string, token: string, participantId: string) {
  return apiFetch<{ room: PublicRoom; exclusions: ExclusionPair[] }>(
    `/api/rooms/${encodeURIComponent(code)}/participants/${encodeURIComponent(participantId)}`,
    {
      method: 'DELETE',
    },
    token
  );
}

export function startDraw(code: string, token: string) {
  return apiFetch<{ room: PublicRoom; me: MePayload }>(
    `/api/rooms/${encodeURIComponent(code)}/draw`,
    {
      method: 'POST',
    },
    token
  );
}

export interface SaveOrnamentPayload {
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  slotId: string;
  fromName: string;
  note: string;
  ornamentId?: string;
}

export function saveOrnament(code: string, token: string, payload: SaveOrnamentPayload) {
  return apiFetch<{ room: PublicRoom; ornament: TreeOrnament; persistenceWarning?: string }>(
    `/api/rooms/${encodeURIComponent(code)}/ornaments`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function deleteOrnament(code: string, token: string, ornamentId: string) {
  return apiFetch<{ room: PublicRoom; ornamentId: string }>(
    `/api/rooms/${encodeURIComponent(code)}/ornaments/${encodeURIComponent(ornamentId)}`,
    {
      method: 'DELETE',
    },
    token
  );
}

export function deleteRoom(code: string, token: string) {
  return apiFetch<{ deleted: boolean; code: string }>(
    `/api/rooms/${encodeURIComponent(code)}`,
    {
      method: 'DELETE',
    },
    token
  );
}
