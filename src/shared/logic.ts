import {
  ORNAMENT_PALETTE,
  type OrnamentColorHex,
  type OrnamentFinish,
  type OrnamentShape,
  type OrnamentSlot,
  type OrnamentType,
  type WishItem,
  type WishLetter,
  type WishMode,
} from './types.ts';

const PARTICIPANT_PALETTE = [
  '#C92A37', // Carmesí
  '#1D6F42', // Pino
  '#E5B84B', // Dorado
  '#2F6DA8', // Zafiro invernal
  '#B84A62', // Frambuesa
  '#2A8C7A', // Turquesa abeto
  '#D97B38', // Ámbar cálido
  '#7D4E9D', // Ciruela festiva
  '#4B8F5F', // Muérdago
  '#D45B5B', // Coral navideño
];

/**
 * Extrae el código de sala a partir de un código directo o una URL completa pegada por el usuario.
 */
export function extractRoomCode(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Intentar interpretar como URL completa (con o sin protocolo si parece dominio/ruta)
  if (trimmed.includes('://') || trimmed.includes('?') || trimmed.includes('/')) {
    try {
      const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
      const url = new URL(candidate);
      const querySala = url.searchParams.get('sala') || url.searchParams.get('code') || url.searchParams.get('room');
      if (querySala) {
        return sanitizeCode(querySala);
      }
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1];
      if (last && last.toLowerCase() !== 'sala') {
        return sanitizeCode(last);
      }
    } catch {
      // Continuar con extracción directa
    }
  }

  return sanitizeCode(trimmed);
}

/**
 * Extrae código de sala y posible llave personal (#llave= o #token=) de un enlace pegado.
 */
export function extractRecoveryFromInput(rawInput: string): { code: string | null; key: string | null } {
  const trimmed = rawInput.trim();
  const code = extractRoomCode(trimmed);
  let key: string | null = null;

  if (trimmed.includes('#')) {
    try {
      const candidate = trimmed.includes('://') ? trimmed : `https://ejemplo.local/${trimmed.replace(/^\/+/, '')}`;
      const url = new URL(candidate);
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
      const foundKey = (hashParams.get('llave') || hashParams.get('token') || '').trim();
      if (foundKey) key = foundKey;
    } catch {
      const match = /#(?:llave|token)=([^&\s]+)/i.exec(trimmed);
      if (match?.[1]) key = decodeURIComponent(match[1].trim());
    }
  }

  return { code, key };
}

export function isPrivatePreviewOrigin(currentOrigin: string): boolean {
  try {
    return new URL(currentOrigin).hostname.startsWith('ais-dev-');
  } catch {
    return false;
  }
}

/**
 * Convierte orígenes privados de desarrollo de AI Studio (`ais-dev-...`) al origen compartible (`ais-pre-...`)
 * manteniendo intactos dominios publicados propios (Cloud Run o personalizados).
 */
export function getShareableBaseOrigin(currentOrigin: string): string {
  const trimmed = (currentOrigin || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
    }
    return parsed.origin;
  } catch {
    return trimmed;
  }
}

function sanitizeCode(value: string): string | null {
  const cleaned = value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 24) {
    return null;
  }
  return cleaned;
}

/**
 * Normaliza un nombre ignorando mayúsculas, espacios extra y acentos/diacríticos.
 */
export function normalizeParticipantName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Genera sugerencias alternativas cuando un nombre ya existe en la sala.
 */
export function suggestNameAlternatives(desiredName: string, existingNames: string[]): string[] {
  const base = desiredName.trim().replace(/\s+/g, ' ') || 'Participante';
  const taken = new Set(existingNames.map(normalizeParticipantName));
  const suggestions: string[] = [];

  const festiveSuffixes = ['2', '3', 'Estrella', 'Norte', 'Dorado', 'Invitado'];
  for (const suffix of festiveSuffixes) {
    const candidate = `${base} ${suffix}`;
    if (!taken.has(normalizeParticipantName(candidate)) && !suggestions.includes(candidate)) {
      suggestions.push(candidate);
      if (suggestions.length >= 3) break;
    }
  }

  let counter = 4;
  while (suggestions.length < 3 && counter < 30) {
    const candidate = `${base} (${counter})`;
    if (!taken.has(normalizeParticipantName(candidate))) {
      suggestions.push(candidate);
    }
    counter++;
  }

  return suggestions;
}

/**
 * Deriva un color coherente entre sesiones a partir del nombre del participante.
 */
export function deriveParticipantColor(name: string): string {
  const norm = normalizeParticipantName(name) || 'invitado';
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = Math.abs(hash) % PARTICIPANT_PALETTE.length;
  return PARTICIPANT_PALETTE[index];
}

const CONTROL_AND_BIDI_RE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
const CONTROL_AND_BIDI_GLOBAL_RE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
const MAX_EXTERNAL_URL_CHARS = 1000;

/**
 * Limpia caracteres de control y direccionalidad (bidi) conservando texto normal y acentos.
 */
export function sanitizePlainText(raw: string, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(CONTROL_AND_BIDI_GLOBAL_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function isDisallowedIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isDisallowedHostname(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host || host.length < 3) return true;

  // Bloquear literales IPv6 privados/locales o mapeados a IPv4
  if (host.startsWith('[') && host.endsWith(']')) {
    const inner = host.slice(1, -1).toLowerCase();
    if (
      inner === '::' ||
      inner === '::1' ||
      inner.startsWith('fe80:') ||
      inner.startsWith('fc') ||
      inner.startsWith('fd') ||
      inner.startsWith('ff') ||
      inner.includes('::ffff:')
    ) {
      return true;
    }
    return false;
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    host.endsWith('.corp') ||
    host.endsWith('.arpa')
  ) {
    return true;
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return isDisallowedIpv4(host);
  }

  const labels = host.split('.').filter(Boolean);
  if (labels.length < 2) return true;
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,24}|xn--[a-z0-9]{2,59})$/i.test(tld)) {
    return true;
  }

  return false;
}

/**
 * Valida que un enlace sea únicamente http:// o https:// hacia un dominio público seguro,
 * bloqueando credenciales incrustadas (usuario@dominio), redes locales/privadas, puertos no estándar
 * y caracteres de control, conservando ruta, parámetros de consulta y fragmentos exactos.
 */
export function validateHttpUrl(input: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (CONTROL_AND_BIDI_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'El enlace contiene caracteres ocultos o de control no permitidos.',
    };
  }

  if (trimmed.length > MAX_EXTERNAL_URL_CHARS) {
    return {
      valid: false,
      normalized: trimmed,
      error: `El enlace es demasiado largo (máximo ${MAX_EXTERNAL_URL_CHARS} caracteres).`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Ingresa una URL completa válida que comience con https:// o http://.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Solo se permiten enlaces con protocolo https:// o http://.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Por seguridad no se permiten enlaces con usuario o contraseña incrustados (usuario@sitio).',
    };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Solo se permiten enlaces web en puertos estándar.',
    };
  }

  if (isDisallowedHostname(parsed.hostname)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'El enlace debe apuntar a un dominio público válido (no se permiten direcciones locales ni privadas).',
    };
  }

  // Conservamos el enlace exacto ingresado (sin recortar rutas, query ni #fragmento)
  return { valid: true, normalized: trimmed };
}

export interface SafeExternalLinkInfo {
  href: string;
  hostname: string;
  isHttpOnly: boolean;
  hasPunycode: boolean;
}

/**
 * Verificación en tiempo de renderizado para mostrar enlaces externos de forma segura.
 */
export function getSafeExternalLinkInfo(rawUrl: string): SafeExternalLinkInfo | null {
  const check = validateHttpUrl(rawUrl);
  if (!check.valid || !check.normalized) return null;
  try {
    const parsed = new URL(check.normalized);
    const hostname = parsed.hostname.toLowerCase();
    return {
      href: check.normalized,
      hostname,
      isHttpOnly: parsed.protocol === 'http:',
      hasPunycode: hostname.split('.').some((label) => label.startsWith('xn--')),
    };
  } catch {
    return null;
  }
}

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_DATA_IMAGE_CHARS = 650_000;

/**
 * Valida una imagen de referencia: URL http(s) o Data URL segura de mapa de bits.
 */
export function validateImageRef(input: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (trimmed.toLowerCase().startsWith('data:')) {
    if (!DATA_IMAGE_RE.test(trimmed)) {
      return {
        valid: false,
        normalized: '',
        error: 'Formato de imagen no compatible. Usa PNG, JPG, WEBP o GIF.',
      };
    }
    if (trimmed.length > MAX_DATA_IMAGE_CHARS) {
      return {
        valid: false,
        normalized: '',
        error: 'La imagen es demasiado pesada. Elige una imagen más ligera.',
      };
    }
    return { valid: true, normalized: trimmed };
  }

  return validateHttpUrl(trimmed);
}

/**
 * Verificación en tiempo de renderizado para src de imágenes de deseos.
 */
export function getSafeImageSrc(rawSrc: string): string | null {
  const check = validateImageRef(rawSrc);
  return check.valid && check.normalized ? check.normalized : null;
}

export interface LetterValidationResult {
  valid: boolean;
  sanitized?: WishLetter;
  errors: Record<string, string>;
}

/**
 * Valida la carta de deseos completa (modo lista de 1 a 3 deseos o modo sorpresa).
 */
export function validateWishLetter(
  wishMode: WishMode,
  wishes: WishItem[],
  surpriseNote: string
): LetterValidationResult {
  const errors: Record<string, string> = {};

  if (wishMode === 'surprise') {
    const cleanNote = sanitizePlainText(surpriseNote || '', 400);
    return {
      valid: true,
      sanitized: {
        wishMode: 'surprise',
        wishes: [],
        surpriseNote: cleanNote,
      },
      errors,
    };
  }

  if (!Array.isArray(wishes) || wishes.length === 0 || wishes.length > 3) {
    errors.general = 'Debes incluir entre 1 y 3 ideas de regalo.';
    return { valid: false, errors };
  }

  const sanitizedWishes: WishItem[] = [];
  wishes.forEach((item, index) => {
    const title = sanitizePlainText(item.title || '', 200);
    if (!title) {
      errors[`wish_${index}_title`] = 'Escribe el nombre o descripción del regalo.';
    } else if (title.length > 140) {
      errors[`wish_${index}_title`] = 'Máximo 140 caracteres para el nombre del regalo.';
    }

    const linkCheck = validateHttpUrl(item.link || '');
    if (!linkCheck.valid) {
      errors[`wish_${index}_link`] = linkCheck.error || 'Enlace inválido.';
    }

    const imageCheck = validateImageRef(item.imageUrl || '');
    if (!imageCheck.valid) {
      errors[`wish_${index}_imageUrl`] = imageCheck.error || 'Imagen inválida.';
    }

    const note = sanitizePlainText(item.note || '', 220);

    sanitizedWishes.push({
      id: item.id || `wish-${index + 1}`,
      title,
      link: linkCheck.normalized,
      imageUrl: imageCheck.normalized,
      note,
    });
  });

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    sanitized: {
      wishMode: 'list',
      wishes: sanitizedWishes,
      surpriseNote: '',
    },
    errors,
  };
}

/**
 * Calcula el sorteo en servidor:
 * - Si no hay exclusiones, genera un ciclo hamiltoniano único aleatorio.
 * - Si hay exclusiones bidireccionales, busca primero un ciclo hamiltoniano válido
 *   mediante backtracking con heurística MRV y, si no existe ciclo único posible,
 *   busca un derangement válido completo respetando todas las exclusiones.
 */
export function computeSecretSantaDraw(
  participantIds: string[],
  exclusions: Array<{ participantAId: string; participantBId: string }>,
  rng: () => number = Math.random
): Record<string, string> | null {
  const uniqueIds = Array.from(new Set(participantIds));
  const n = uniqueIds.length;
  if (n < 2) return null;

  const blocked = new Map<string, Set<string>>();
  for (const id of uniqueIds) {
    blocked.set(id, new Set([id]));
  }
  for (const ex of exclusions) {
    if (blocked.has(ex.participantAId) && blocked.has(ex.participantBId)) {
      blocked.get(ex.participantAId)!.add(ex.participantBId);
      blocked.get(ex.participantBId)!.add(ex.participantAId);
    }
  }

  // Verificar rápidamente que todos tengan al menos un destinatario posible y alguien que pueda regalarles
  const candidates = new Map<string, string[]>();
  for (const id of uniqueIds) {
    const valid = uniqueIds.filter((other) => !blocked.get(id)!.has(other));
    if (valid.length === 0) return null;
    candidates.set(id, shuffleCopy(valid, rng));
  }

  // Caso sin exclusiones: ciclo hamiltoniano directo O(n)
  if (exclusions.length === 0) {
    const order = shuffleCopy(uniqueIds, rng);
    const result: Record<string, string> = {};
    for (let i = 0; i < n; i++) {
      result[order[i]] = order[(i + 1) % n];
    }
    return result;
  }

  // 1) Intentar ciclo hamiltoniano único con backtracking
  const startId = uniqueIds[0];
  const visited = new Set<string>([startId]);
  const path: string[] = [startId];

  function searchHamiltonian(current: string): boolean {
    if (path.length === n) {
      // Cerrar el ciclo hacia startId
      return !blocked.get(current)!.has(startId);
    }
    const nextOptions = (candidates.get(current) || []).filter((id) => !visited.has(id));
    // Heurística Warnsdorff / MRV: priorizar nodos con menos salidas libres
    nextOptions.sort((a, b) => {
      const degA = (candidates.get(a) || []).filter((x) => !visited.has(x) && x !== startId).length;
      const degB = (candidates.get(b) || []).filter((x) => !visited.has(x) && x !== startId).length;
      return degA - degB;
    });

    for (const next of nextOptions) {
      visited.add(next);
      path.push(next);
      if (searchHamiltonian(next)) return true;
      path.pop();
      visited.delete(next);
    }
    return false;
  }

  if (searchHamiltonian(startId)) {
    const result: Record<string, string> = {};
    for (let i = 0; i < n; i++) {
      result[path[i]] = path[(i + 1) % n];
    }
    return result;
  }

  // 2) Respaldo: cualquier derangement completo (p. ej. si las exclusiones dividen el grafo en subciclos válidos)
  const giversOrdered = [...uniqueIds].sort(
    (a, b) => (candidates.get(a)?.length || 0) - (candidates.get(b)?.length || 0)
  );
  const usedRecipients = new Set<string>();
  const assignment: Record<string, string> = {};

  function searchDerangement(idx: number): boolean {
    if (idx === giversOrdered.length) return true;
    const giver = giversOrdered[idx];
    const options = candidates.get(giver) || [];
    for (const recipient of options) {
      if (usedRecipients.has(recipient)) continue;
      usedRecipients.add(recipient);
      assignment[giver] = recipient;
      if (searchDerangement(idx + 1)) return true;
      delete assignment[giver];
      usedRecipients.delete(recipient);
    }
    return false;
  }

  if (searchDerangement(0)) {
    return assignment;
  }

  return null;
}

function shuffleCopy<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const MAX_ORNAMENTS_PER_PARTICIPANT = 6;

const VALID_ORNAMENT_TYPES: readonly OrnamentType[] = ['bauble', 'snow_globe', 'shape'];
const VALID_ORNAMENT_FINISHES: readonly OrnamentFinish[] = ['shiny', 'matte', 'glitter'];
const VALID_ORNAMENT_SHAPES: readonly OrnamentShape[] = ['star', 'candy_cane', 'heart'];
const VALID_ORNAMENT_COLORS = new Set<string>(ORNAMENT_PALETTE.map((c) => c.hex));

function buildOrnamentSlots(): OrnamentSlot[] {
  const slots: OrnamentSlot[] = [];
  const rings = [
    { y: 1.15, r: 1.6, count: 10, labelPrefix: 'Rama baja' },
    { y: 1.94, r: 1.37, count: 9, labelPrefix: 'Rama media-baja' },
    { y: 2.74, r: 1.11, count: 8, labelPrefix: 'Rama central' },
    { y: 3.52, r: 0.85, count: 6, labelPrefix: 'Rama alta' },
    { y: 4.26, r: 0.6, count: 4, labelPrefix: 'Copa' },
  ];

  const dirLabels = ['frontal', 'derecha', 'fondo-der', 'trasera', 'fondo-izq', 'izquierda'];
  let idx = 1;
  rings.forEach((ring, ringIdx) => {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + ringIdx * 0.48 + 0.25;
      const x = Number((Math.sin(angle) * ring.r).toFixed(3));
      const z = Number((Math.cos(angle) * ring.r).toFixed(3));
      const y = Number((ring.y + (i % 2 === 0 ? 0.04 : -0.04)).toFixed(3));
      const dir = dirLabels[Math.floor((i / ring.count) * dirLabels.length) % dirLabels.length];
      slots.push({
        id: `slot-${idx}`,
        label: `${ring.labelPrefix} ${dir} #${idx}`,
        position: { x, y, z },
      });
      idx++;
    }
  });
  return slots;
}

export const TREE_ORNAMENT_SLOTS: readonly OrnamentSlot[] = buildOrnamentSlots();

export function sanitizeOrnamentText(raw: string, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(CONTROL_AND_BIDI_GLOBAL_RE, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export interface OrnamentInputPayload {
  type?: unknown;
  color?: unknown;
  finish?: unknown;
  ribbonColor?: unknown;
  shape?: unknown;
  slotId?: unknown;
  fromName?: unknown;
  note?: unknown;
  ornamentId?: unknown;
}

export interface SanitizedOrnamentInput {
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  slot: OrnamentSlot;
  fromName: string;
  note: string;
  ornamentId?: string;
}

export function validateOrnamentInput(input: OrnamentInputPayload): {
  valid: boolean;
  sanitized?: SanitizedOrnamentInput;
  error?: string;
} {
  const type = typeof input.type === 'string' ? (input.type as OrnamentType) : 'bauble';
  if (!VALID_ORNAMENT_TYPES.includes(type)) {
    return { valid: false, error: 'Tipo de adorno no válido.' };
  }

  const rawColor = typeof input.color === 'string' ? input.color.trim().toUpperCase() : '';
  if (!VALID_ORNAMENT_COLORS.has(rawColor)) {
    return { valid: false, error: 'Selecciona un color de la paleta permitida.' };
  }
  const color = rawColor as OrnamentColorHex;

  const finish = typeof input.finish === 'string' ? (input.finish as OrnamentFinish) : 'shiny';
  if (!VALID_ORNAMENT_FINISHES.includes(finish)) {
    return { valid: false, error: 'Acabado de adorno no válido.' };
  }

  const rawRibbon =
    typeof input.ribbonColor === 'string' && input.ribbonColor.trim()
      ? input.ribbonColor.trim().toUpperCase()
      : '#D4A94F';
  if (!VALID_ORNAMENT_COLORS.has(rawRibbon)) {
    return { valid: false, error: 'Selecciona un color de lazo de la paleta permitida.' };
  }
  const ribbonColor = rawRibbon as OrnamentColorHex;

  const shape = typeof input.shape === 'string' ? (input.shape as OrnamentShape) : 'star';
  if (!VALID_ORNAMENT_SHAPES.includes(shape)) {
    return { valid: false, error: 'Forma de adorno no válida.' };
  }

  const slotId = typeof input.slotId === 'string' ? input.slotId.trim() : '';
  const slot = TREE_ORNAMENT_SLOTS.find((s) => s.id === slotId);
  if (!slot) {
    return { valid: false, error: 'Elige un punto válido en las ramas del árbol para colgar tu adorno.' };
  }

  const fromName = sanitizeOrnamentText(typeof input.fromName === 'string' ? input.fromName : '', 40);
  const note = sanitizeOrnamentText(typeof input.note === 'string' ? input.note : '', 180);
  const ornamentId = typeof input.ornamentId === 'string' && input.ornamentId.trim() ? input.ornamentId.trim() : undefined;

  return {
    valid: true,
    sanitized: {
      type,
      color,
      finish,
      ribbonColor,
      shape,
      slot,
      fromName,
      note,
      ornamentId,
    },
  };
}

/**
 * Calcula el instante UTC en que cierra la sala:
 * el día siguiente a `eventDate` (YYYY-MM-DD) a las 08:00 UTC (medianoche PST / madrugada en América y mañana en Europa),
 * evitando cierres prematuros la noche del intercambio por diferencia horaria.
 */
export function getRoomClosureTimestamp(eventDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((eventDate || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, month - 1, day + 1, 8, 0, 0, 0);
}

export function hasRoomClosureDateArrived(eventDate: string, now: Date = new Date()): boolean {
  const closureTs = getRoomClosureTimestamp(eventDate);
  if (closureTs === null) return false;
  return now.getTime() >= closureTs;
}

export function formatClosureDateLabel(eventDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((eventDate || '').trim());
  if (!match) return eventDate;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1, 12, 0, 0));
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
