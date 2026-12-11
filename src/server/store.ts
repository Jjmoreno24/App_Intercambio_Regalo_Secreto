import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  MAX_ORNAMENTS_PER_PARTICIPANT,
  computeSecretSantaDraw,
  deriveParticipantColor,
  getRoomClosureTimestamp,
  hasRoomClosureDateArrived,
  normalizeParticipantName,
  sanitizePlainText,
  suggestNameAlternatives,
  validateOrnamentInput,
  validateWishLetter,
} from '../shared/logic.ts';
import type {
  AssignmentReveal,
  ExclusionPair,
  MePayload,
  OrnamentColorHex,
  OrnamentFinish,
  OrnamentPosition,
  OrnamentShape,
  OrnamentType,
  PublicParticipant,
  PublicRoom,
  RoomStatus,
  TreeOrnament,
  WishItem,
  WishMode,
} from '../shared/types.ts';

export interface StoredParticipant {
  id: string;
  name: string;
  normalizedName: string;
  color: string;
  isAdmin: boolean;
  isParticipating: boolean;
  isReady: boolean;
  wishMode: WishMode;
  wishes: WishItem[];
  surpriseNote: string;
  tokenHash: string;
  pinHash?: string | null;
  joinedAt: string;
}

export interface StoredRoom {
  code: string;
  name: string;
  eventDate: string;
  budget: string;
  adminParticipates: boolean;
  status: RoomStatus;
  version: number;
  drawnAt: string | null;
  closedAt: string | null;
  createdAt: string;
  participants: StoredParticipant[];
  exclusions: ExclusionPair[];
  assignments: Record<string, string>;
  ornaments: TreeOrnament[];
}

export class AppError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const PIN_SCRYPT_PREFIX = 'scrypt:';

export function hashRoomPin(roomCode: string, pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(`${roomCode.toUpperCase()}:${pin.trim()}`, salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `${PIN_SCRYPT_PREFIX}${salt}:${derived.toString('hex')}`;
}

export function verifyRoomPin(
  roomCode: string,
  pin: string,
  storedHash: string
): { valid: boolean; needsUpgrade: boolean } {
  const cleanStored = (storedHash || '').trim();
  if (!cleanStored) return { valid: false, needsUpgrade: false };
  const input = `${roomCode.toUpperCase()}:${pin.trim()}`;

  if (cleanStored.startsWith(PIN_SCRYPT_PREFIX)) {
    const parts = cleanStored.slice(PIN_SCRYPT_PREFIX.length).split(':');
    if (parts.length !== 2) return { valid: false, needsUpgrade: false };
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) return { valid: false, needsUpgrade: false };
    try {
      const derivedHex = crypto.scryptSync(input, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
      return { valid: constantTimeMatch(expectedHex, derivedHex), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Compatibilidad con hashes SHA-256 existentes y actualización automática a scrypt al recuperar
  const legacyHash = crypto.createHash('sha256').update(input).digest('hex');
  const ok = constantTimeMatch(cleanStored, legacyHash);
  return { valid: ok, needsUpgrade: ok };
}

export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function constantTimeMatch(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, 'hex');
  const bufB = Buffer.from(hashB, 'hex');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateRoomCode(): string {
  const prefixes = ['NOEL', 'PINO', 'LUZ', 'COPO', 'ESTRELLA'];
  const prefix = prefixes[crypto.randomInt(prefixes.length)];
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[crypto.randomInt(alphabet.length)];
  }
  return `${prefix}-${suffix}`;
}

export function toPublicParticipant(p: StoredParticipant): PublicParticipant {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    isAdmin: p.isAdmin,
    isParticipating: p.isParticipating,
    isReady: p.isReady,
    joinedAt: p.joinedAt,
  };
}

export function toPublicRoom(room: StoredRoom): PublicRoom {
  return {
    code: room.code,
    name: room.name,
    eventDate: room.eventDate,
    budget: room.budget,
    adminParticipates: room.adminParticipates,
    status: room.status,
    version: room.version,
    drawnAt: room.drawnAt,
    closedAt: room.closedAt || null,
    participants: room.participants.map(toPublicParticipant),
    ornaments: room.ornaments || [],
  };
}

interface PersistenceAdapter {
  getRoom(code: string): Promise<StoredRoom | null>;
  createRoom(room: StoredRoom): Promise<void>;
  saveRoomWithOptimisticLock(room: StoredRoom, expectedVersion: number): Promise<StoredRoom>;
  deleteRoom(code: string): Promise<void>;
}

class LocalJsonAdapter implements PersistenceAdapter {
  private readonly filePath: string;
  private rooms = new Map<string, StoredRoom>();

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'rooms.json');
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, StoredRoom>;
        for (const [code, room] of Object.entries(parsed)) {
          this.rooms.set(code, {
            ...room,
            closedAt: room.closedAt || null,
            ornaments: Array.isArray(room.ornaments) ? room.ornaments : [],
          });
        }
      }
    } catch {
      this.rooms = new Map();
    }
  }

  private flushToDisk() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      const obj = Object.fromEntries(this.rooms.entries());
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { encoding: 'utf-8', mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch {
      // En caso de error de disco, mantenemos estado en memoria
    }
  }

  async getRoom(code: string): Promise<StoredRoom | null> {
    const found = this.rooms.get(code.toUpperCase());
    return found ? structuredClone(found) : null;
  }

  async createRoom(room: StoredRoom): Promise<void> {
    if (this.rooms.has(room.code)) {
      throw new AppError(409, 'La sala ya existe.');
    }
    this.rooms.set(room.code, structuredClone(room));
    this.flushToDisk();
  }

  async saveRoomWithOptimisticLock(room: StoredRoom, expectedVersion: number): Promise<StoredRoom> {
    const current = this.rooms.get(room.code);
    if (!current) {
      throw new AppError(404, 'No encontramos esa sala.');
    }
    if (current.version !== expectedVersion) {
      throw new AppError(409, 'La sala se actualizó hace un instante. Intenta nuevamente.');
    }
    const updated: StoredRoom = {
      ...structuredClone(room),
      version: expectedVersion + 1,
    };
    this.rooms.set(room.code, updated);
    this.flushToDisk();
    return structuredClone(updated);
  }

  async deleteRoom(code: string): Promise<void> {
    const upper = code.toUpperCase();
    if (!this.rooms.has(upper)) {
      throw new AppError(404, 'No encontramos esa sala.');
    }
    this.rooms.delete(upper);
    this.flushToDisk();
  }
}

function stripQuotes(val?: string): string {
  const t = (val || '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function mapSupabaseError(
  err: { code?: string; message?: string; details?: string; hint?: string } | null | undefined,
  fallbackMessage: string
): AppError {
  if (!err) return new AppError(500, fallbackMessage);
  console.error('[Supabase Error]', { code: err.code, message: err.message, details: err.details, hint: err.hint });

  const msg = (err.message || '').toLowerCase();
  const code = err.code || '';

  if (code === 'PGRST205' || code === '42P01' || msg.includes('could not find the table') || msg.includes('does not exist')) {
    return new AppError(
      500,
      'Las tablas de Regalo Secreto aún no existen en tu proyecto Supabase. Ejecuta el archivo supabase_schema.sql en el SQL Editor de Supabase.'
    );
  }
  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    if (msg.includes('permission denied for table')) {
      return new AppError(
        500,
        'Permiso denegado en la tabla de Supabase (42501). Ejecuta los GRANT de supabase_schema.sql para service_role y confirma que SUPABASE_SERVICE_ROLE_KEY sea la clave secreta.'
      );
    }
    return new AppError(
      500,
      'Permiso denegado por RLS: verifica que SUPABASE_SERVICE_ROLE_KEY sea la clave "service_role" (secret) y no la clave "anon".'
    );
  }
  if (msg.includes('invalid api key') || msg.includes('jwt') || code === 'PGRST301') {
    return new AppError(
      500,
      'La clave SUPABASE_SERVICE_ROLE_KEY es inválida. Verifica el secreto en Settings → Secrets.'
    );
  }
  if (code === 'PGRST125' || msg.includes('invalid path specified in request url')) {
    return new AppError(
      500,
      'SUPABASE_URL incluye una ruta extra (por ejemplo /rest/v1 o un enlace del dashboard). Usa solo la URL base del proyecto: https://tu-proyecto.supabase.co'
    );
  }
  if (msg.includes('fetch failed') || msg.includes('enotfound') || msg.includes('invalid url')) {
    return new AppError(
      500,
      'No se pudo conectar con SUPABASE_URL. Verifica que sea la URL HTTPS del proyecto (ej. https://tu-proyecto.supabase.co).'
    );
  }

  return new AppError(500, `${fallbackMessage} (${code || 'error'}: ${err.message || 'desconocido'})`);
}

function normalizeSupabaseUrl(raw?: string): { url: string; warning?: string } {
  const cleaned = stripQuotes(raw);
  if (!cleaned) return { url: '' };
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: cleaned, warning: 'SUPABASE_URL debe comenzar con https://' };
    }
    if (parsed.hostname === 'supabase.com') {
      const m = parsed.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (m) {
        return { url: `https://${m[1]}.supabase.co` };
      }
      return {
        url: cleaned,
        warning: 'Pegaste la URL del panel de Supabase. Usa la Project URL (https://<ref>.supabase.co) de Settings → API.',
      };
    }
    // Eliminar rutas extra como /rest/v1 o barras finales que provocan PGRST125
    return { url: parsed.origin };
  } catch {
    return { url: cleaned };
  }
}

class SupabaseAdapter implements PersistenceAdapter {
  private client: SupabaseClient;
  private readonly ornamentFallbackPath = path.resolve(process.cwd(), '.data/ornaments_fallback.json');
  private readonly pinsFallbackPath = path.resolve(process.cwd(), '.data/pins_fallback.json');
  private warnedMissingOrnamentsTable = false;
  lastOrnamentsTableMissing = false;

  private readFallbackPins(code: string): Record<string, string> {
    try {
      if (!fs.existsSync(this.pinsFallbackPath)) return {};
      const raw = JSON.parse(fs.readFileSync(this.pinsFallbackPath, 'utf-8')) as Record<string, Record<string, string>>;
      return raw[code] && typeof raw[code] === 'object' ? raw[code] : {};
    } catch {
      return {};
    }
  }

  private writeFallbackPins(code: string, participants: StoredParticipant[]) {
    try {
      const dir = path.dirname(this.pinsFallbackPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const current = fs.existsSync(this.pinsFallbackPath)
        ? (JSON.parse(fs.readFileSync(this.pinsFallbackPath, 'utf-8')) as Record<string, Record<string, string>>)
        : {};
      const map: Record<string, string> = {};
      for (const p of participants) {
        if (p.pinHash) map[p.id] = p.pinHash;
      }
      if (Object.keys(map).length > 0) {
        current[code] = map;
      } else {
        delete current[code];
      }
      fs.writeFileSync(this.pinsFallbackPath, JSON.stringify(current, null, 2), { encoding: 'utf-8', mode: 0o600 });
    } catch {
      // Ignorar fallo de disco en respaldo de PIN
    }
  }

  private isMissingOrnamentsTable(err: { code?: string; message?: string } | null | undefined): boolean {
    if (!err) return false;
    const code = err.code || '';
    const msg = (err.message || '').toLowerCase();
    return code === 'PGRST205' || code === '42P01' || msg.includes('tree_ornaments');
  }

  private readFallbackOrnaments(code: string): TreeOrnament[] {
    try {
      if (!fs.existsSync(this.ornamentFallbackPath)) return [];
      const raw = JSON.parse(fs.readFileSync(this.ornamentFallbackPath, 'utf-8')) as Record<string, TreeOrnament[]>;
      return Array.isArray(raw[code]) ? raw[code] : [];
    } catch {
      return [];
    }
  }

  private writeFallbackOrnaments(code: string, ornaments: TreeOrnament[]) {
    try {
      const dir = path.dirname(this.ornamentFallbackPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const current = fs.existsSync(this.ornamentFallbackPath)
        ? (JSON.parse(fs.readFileSync(this.ornamentFallbackPath, 'utf-8')) as Record<string, TreeOrnament[]>)
        : {};
      current[code] = ornaments;
      fs.writeFileSync(this.ornamentFallbackPath, JSON.stringify(current, null, 2), { encoding: 'utf-8', mode: 0o600 });
    } catch {
      // Ignorar fallo de disco en respaldo de adornos
    }
  }

  constructor(url: string, serviceRoleKey: string) {
    if (!/^https?:\/\//i.test(url)) {
      throw new AppError(
        500,
        'SUPABASE_URL debe ser la URL HTTPS de tu proyecto (https://xxxx.supabase.co), no una cadena postgresql://.'
      );
    }
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async checkConnection(): Promise<{ ok: boolean; detail?: string }> {
    const { error } = await this.client.from('rooms').select('code').limit(1);
    if (error) {
      return { ok: false, detail: `${error.code || 'ERR'}: ${error.message}` };
    }
    return { ok: true };
  }

  async getRoom(code: string): Promise<StoredRoom | null> {
    const upper = code.toUpperCase();
    const { data: roomRow, error: roomErr } = await this.client
      .from('rooms')
      .select('*')
      .eq('code', upper)
      .maybeSingle();

    if (roomErr) throw mapSupabaseError(roomErr, 'No se pudo consultar la sala en la base de datos.');
    if (!roomRow) return null;

    const [
      { data: partRows, error: partErr },
      { data: exRows, error: exErr },
      { data: assignRows, error: assignErr },
      { data: ornamentRows, error: ornamentErr },
    ] = await Promise.all([
      this.client.from('participants').select('*').eq('room_code', upper).order('joined_at', { ascending: true }),
      this.client.from('exclusions').select('*').eq('room_code', upper),
      this.client.from('assignments').select('*').eq('room_code', upper),
      this.client.from('tree_ornaments').select('*').eq('room_code', upper).order('created_at', { ascending: true }),
    ]);

    if (partErr || exErr || assignErr) {
      throw mapSupabaseError(partErr || exErr || assignErr, 'No se pudieron cargar los datos de la sala.');
    }

    let useFallbackOrnaments = false;
    if (ornamentErr) {
      if (this.isMissingOrnamentsTable(ornamentErr)) {
        useFallbackOrnaments = true;
        if (!this.warnedMissingOrnamentsTable) {
          this.warnedMissingOrnamentsTable = true;
          console.warn('[Supabase] Tabla tree_ornaments aún no creada; usando respaldo local temporal para adornos. Ejecuta supabase_schema.sql para persistir adornos en Supabase.');
        }
      } else {
        throw mapSupabaseError(ornamentErr, 'No se pudieron cargar los adornos de la sala.');
      }
    }

    const assignments: Record<string, string> = {};
    for (const row of assignRows || []) {
      assignments[row.giver_id] = row.recipient_id;
    }

    const fallbackPins = this.readFallbackPins(upper);

    return {
      code: roomRow.code,
      name: roomRow.name,
      eventDate: roomRow.event_date,
      budget: roomRow.budget || '',
      adminParticipates: Boolean(roomRow.admin_participates),
      status: roomRow.status as RoomStatus,
      version: Number(roomRow.version || 1),
      drawnAt: roomRow.drawn_at || null,
      closedAt: roomRow.closed_at || null,
      createdAt: roomRow.created_at,
      participants: (partRows || []).map((p) => ({
        id: p.id,
        name: p.name,
        normalizedName: p.normalized_name,
        color: p.color,
        isAdmin: Boolean(p.is_admin),
        isParticipating: Boolean(p.is_participating),
        isReady: Boolean(p.is_ready),
        wishMode: (p.wish_mode || 'list') as WishMode,
        wishes: Array.isArray(p.wishes) ? p.wishes : [],
        surpriseNote: p.surprise_note || '',
        tokenHash: p.token_hash,
        pinHash: p.pin_hash || fallbackPins[p.id] || null,
        joinedAt: p.joined_at,
      })),
      exclusions: (exRows || []).map((e) => ({
        id: e.id,
        participantAId: e.participant_a_id,
        participantBId: e.participant_b_id,
      })),
      assignments,
      ornaments: useFallbackOrnaments
        ? this.readFallbackOrnaments(upper)
        : (ornamentRows || []).map((o) => ({
            id: o.id,
            roomId: o.room_code,
            participantId: o.participant_id,
            type: (o.type || 'bauble') as OrnamentType,
            color: (o.color || '#A61C24') as OrnamentColorHex,
            finish: (o.finish || 'shiny') as OrnamentFinish,
            ribbonColor: (o.ribbon_color || '#D4A94F') as OrnamentColorHex,
            shape: (o.shape || 'star') as OrnamentShape,
            slotId: o.slot_id,
            position: (o.position || { x: 0, y: 1.5, z: 1.4 }) as OrnamentPosition,
            fromName: o.from_name || '',
            note: o.note || '',
            createdAt: o.created_at,
            updatedAt: o.updated_at,
          })),
    };
  }

  async createRoom(room: StoredRoom): Promise<void> {
    const { error: roomErr } = await this.client.from('rooms').insert({
      code: room.code,
      name: room.name,
      event_date: room.eventDate,
      budget: room.budget,
      admin_participates: room.adminParticipates,
      status: room.status,
      version: room.version,
      drawn_at: room.drawnAt,
      created_at: room.createdAt,
    });
    if (roomErr) throw mapSupabaseError(roomErr, 'No se pudo crear la sala en Supabase.');

    if (room.participants.length > 0) {
      const admin = room.participants[0];
      const insertRow: Record<string, unknown> = {
        id: admin.id,
        room_code: room.code,
        name: admin.name,
        normalized_name: admin.normalizedName,
        color: admin.color,
        is_admin: admin.isAdmin,
        is_participating: admin.isParticipating,
        is_ready: admin.isReady,
        wish_mode: admin.wishMode,
        wishes: admin.wishes,
        surprise_note: admin.surpriseNote,
        token_hash: admin.tokenHash,
        joined_at: admin.joinedAt,
      };
      if (admin.pinHash) {
        insertRow.pin_hash = admin.pinHash;
      }
      let { error: partErr } = await this.client.from('participants').insert(insertRow);
      if (partErr && (partErr.code === '42703' || partErr.code === 'PGRST204') && 'pin_hash' in insertRow) {
        this.writeFallbackPins(room.code, room.participants);
        delete insertRow.pin_hash;
        const retry = await this.client.from('participants').insert(insertRow);
        partErr = retry.error;
      }
      if (partErr) throw mapSupabaseError(partErr, 'No se pudo registrar al administrador.');
    }
  }

  async saveRoomWithOptimisticLock(room: StoredRoom, expectedVersion: number): Promise<StoredRoom> {
    const nextVersion = expectedVersion + 1;
    const updatePayload: Record<string, unknown> = {
      status: room.status,
      version: nextVersion,
      drawn_at: room.drawnAt,
    };
    if (room.closedAt) {
      updatePayload.closed_at = room.closedAt;
    }

    let { data: updatedRows, error: lockErr } = await this.client
      .from('rooms')
      .update(updatePayload)
      .eq('code', room.code)
      .eq('version', expectedVersion)
      .select('code');

    // Respaldo compatible si la base de datos Supabase aún no ejecutó el ALTER TABLE para 'closed' / 'closed_at'
    if (lockErr && (lockErr.code === '23514' || lockErr.code === '42703' || lockErr.code === 'PGRST204')) {
      const compatStatus: RoomStatus = room.drawnAt ? 'drawn' : 'waiting';
      const retry = await this.client
        .from('rooms')
        .update({
          status: room.status === 'closed' ? compatStatus : room.status,
          version: nextVersion,
          drawn_at: room.drawnAt,
        })
        .eq('code', room.code)
        .eq('version', expectedVersion)
        .select('code');
      updatedRows = retry.data;
      lockErr = retry.error;
    }

    if (lockErr) {
      throw mapSupabaseError(lockErr, 'Error al actualizar la sala.');
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new AppError(409, 'La sala cambió al mismo tiempo. Inténtalo de nuevo.');
    }

    // Sincronizar participantes
    const { data: existingPartRows } = await this.client
      .from('participants')
      .select('id')
      .eq('room_code', room.code);
    const keepIds = new Set(room.participants.map((p) => p.id));
    const toDelete = (existingPartRows || []).map((r) => r.id).filter((id) => !keepIds.has(id));
    if (toDelete.length > 0) {
      await this.client.from('participants').delete().in('id', toDelete);
    }

    if (room.participants.length > 0) {
      const buildRows = (includePin: boolean) =>
        room.participants.map((p) => ({
          id: p.id,
          room_code: room.code,
          name: p.name,
          normalized_name: p.normalizedName,
          color: p.color,
          is_admin: p.isAdmin,
          is_participating: p.isParticipating,
          is_ready: p.isReady,
          wish_mode: p.wishMode,
          wishes: p.wishes,
          surprise_note: p.surpriseNote,
          token_hash: p.tokenHash,
          ...(includePin && p.pinHash ? { pin_hash: p.pinHash } : {}),
          joined_at: p.joinedAt,
        }));
      let { error: upErr } = await this.client.from('participants').upsert(buildRows(true));
      if (upErr && (upErr.code === '42703' || upErr.code === 'PGRST204')) {
        this.writeFallbackPins(room.code, room.participants);
        const retry = await this.client.from('participants').upsert(buildRows(false));
        upErr = retry.error;
      }
      if (upErr) throw mapSupabaseError(upErr, 'No se pudieron guardar los participantes.');
    }

    // Sincronizar exclusiones
    await this.client.from('exclusions').delete().eq('room_code', room.code);
    if (room.exclusions.length > 0) {
      await this.client.from('exclusions').insert(
        room.exclusions.map((e) => ({
          id: e.id,
          room_code: room.code,
          participant_a_id: e.participantAId,
          participant_b_id: e.participantBId,
        }))
      );
    }

    // Guardar asignaciones si ya hubo sorteo
    const assignmentEntries = Object.entries(room.assignments);
    if (assignmentEntries.length > 0) {
      await this.client.from('assignments').upsert(
        assignmentEntries.map(([giverId, recipientId]) => ({
          room_code: room.code,
          giver_id: giverId,
          recipient_id: recipientId,
        }))
      );
    }

    // Sincronizar adornos del árbol (con respaldo si la tabla tree_ornaments aún no se creó en Supabase)
    const { error: delOrnErr } = await this.client.from('tree_ornaments').delete().eq('room_code', room.code);
    if (delOrnErr) {
      if (this.isMissingOrnamentsTable(delOrnErr)) {
        this.lastOrnamentsTableMissing = true;
        this.writeFallbackOrnaments(room.code, room.ornaments || []);
      } else {
        throw mapSupabaseError(delOrnErr, 'No se pudieron actualizar los adornos del árbol.');
      }
    } else {
      this.lastOrnamentsTableMissing = false;
      if (room.ornaments && room.ornaments.length > 0) {
        const { error: insOrnErr } = await this.client.from('tree_ornaments').insert(
          room.ornaments.map((o) => ({
            id: o.id,
            room_code: room.code,
            participant_id: o.participantId,
            type: o.type,
            color: o.color,
            finish: o.finish,
            ribbon_color: o.ribbonColor,
            shape: o.shape,
            slot_id: o.slotId,
            position: o.position,
            from_name: o.fromName,
            note: o.note,
            created_at: o.createdAt,
            updated_at: o.updatedAt,
          }))
        );
        if (insOrnErr) {
          if (this.isMissingOrnamentsTable(insOrnErr)) {
            this.lastOrnamentsTableMissing = true;
            this.writeFallbackOrnaments(room.code, room.ornaments || []);
          } else if (insOrnErr.code === '23505' && (insOrnErr.message || '').includes('participant_id')) {
            throw new AppError(
              409,
              'Tu base de datos Supabase aún tiene el límite anterior de 1 adorno por persona. Ejecuta el SQL actualizado de supabase_schema.sql para permitir hasta 6 adornos.'
            );
          } else {
            throw mapSupabaseError(insOrnErr, 'No se pudieron guardar los adornos del árbol.');
          }
        }
      }
    }

    return {
      ...structuredClone(room),
      version: nextVersion,
    };
  }

  async deleteRoom(code: string): Promise<void> {
    const upper = code.toUpperCase();
    const { data, error } = await this.client
      .from('rooms')
      .delete()
      .eq('code', upper)
      .select('code');

    if (error) {
      throw mapSupabaseError(error, 'No se pudo eliminar la sala de la base de datos.');
    }
    if (!data || data.length === 0) {
      throw new AppError(404, 'No encontramos esa sala.');
    }

    try {
      if (fs.existsSync(this.ornamentFallbackPath)) {
        const current = JSON.parse(fs.readFileSync(this.ornamentFallbackPath, 'utf-8')) as Record<string, TreeOrnament[]>;
        if (upper in current) {
          delete current[upper];
          fs.writeFileSync(this.ornamentFallbackPath, JSON.stringify(current, null, 2), 'utf-8');
        }
      }
      if (fs.existsSync(this.pinsFallbackPath)) {
        const current = JSON.parse(fs.readFileSync(this.pinsFallbackPath, 'utf-8')) as Record<string, Record<string, string>>;
        if (upper in current) {
          delete current[upper];
          fs.writeFileSync(this.pinsFallbackPath, JSON.stringify(current, null, 2), 'utf-8');
        }
      }
    } catch {
      // Ignorar limpieza de respaldo local
    }
  }
}

export class RoomStore {
  private adapter: PersistenceAdapter;
  readonly persistenceMode: 'supabase' | 'local';
  private supabaseAdapter: SupabaseAdapter | null = null;

  constructor() {
    const { url: supabaseUrl, warning } = normalizeSupabaseUrl(process.env.SUPABASE_URL);
    const serviceRole = stripQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (warning) {
      console.warn('[Supabase]', warning);
    }
    if (supabaseUrl && serviceRole && /^https?:\/\//i.test(supabaseUrl) && !warning) {
      this.supabaseAdapter = new SupabaseAdapter(supabaseUrl, serviceRole);
      this.adapter = this.supabaseAdapter;
      this.persistenceMode = 'supabase';
    } else {
      if (supabaseUrl && !/^https?:\/\//i.test(supabaseUrl)) {
        console.warn('[Supabase] SUPABASE_URL no tiene formato https://...; usando respaldo local temporal.');
      }
      this.adapter = new LocalJsonAdapter(path.resolve(process.cwd(), '.data'));
      this.persistenceMode = 'local';
    }
  }

  async checkHealth(): Promise<{ ok: boolean; persistence: 'supabase' | 'local'; dbStatus?: string }> {
    if (!this.supabaseAdapter) {
      return { ok: true, persistence: this.persistenceMode };
    }
    const res = await this.supabaseAdapter.checkConnection();
    return {
      ok: res.ok,
      persistence: this.persistenceMode,
      ...(res.detail ? { dbStatus: res.detail } : {}),
    };
  }

  private async mutateRoom(
    code: string,
    mutator: (room: StoredRoom) => StoredRoom | Promise<StoredRoom>
  ): Promise<StoredRoom> {
    const maxAttempts = 3;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const room = await this.adapter.getRoom(code);
      if (!room) {
        throw new AppError(404, 'No encontramos ninguna sala con ese código.');
      }
      const next = await mutator(room);
      try {
        return await this.adapter.saveRoomWithOptimisticLock(next, room.version);
      } catch (err) {
        if (err instanceof AppError && err.status === 409 && attempt < maxAttempts - 1) {
          continue;
        }
        throw err;
      }
    }
    throw new AppError(409, 'Conflicto de concurrencia al actualizar la sala.');
  }

  private authenticate(room: StoredRoom, bearerToken?: string | null): StoredParticipant {
    if (!bearerToken) {
      throw new AppError(401, 'Sesión no autorizada. Vuelve a entrar a la sala con tu nombre.');
    }
    const candidateHash = hashToken(bearerToken);
    const matched = room.participants.find((p) => constantTimeMatch(p.tokenHash, candidateHash));
    if (!matched) {
      throw new AppError(401, 'Tu sesión ya no es válida en esta sala.');
    }
    return matched;
  }

  private async ensureClosedIfDue(room: StoredRoom): Promise<StoredRoom> {
    if (room.status === 'closed' || !hasRoomClosureDateArrived(room.eventDate)) {
      return room;
    }
    const closedRoom: StoredRoom = {
      ...room,
      status: 'closed',
      closedAt: room.closedAt || new Date().toISOString(),
    };
    try {
      return await this.adapter.saveRoomWithOptimisticLock(closedRoom, room.version);
    } catch {
      return closedRoom;
    }
  }

  async getPublicRoom(code: string): Promise<PublicRoom> {
    const room = await this.adapter.getRoom(code);
    if (!room) {
      throw new AppError(404, 'No encontramos ninguna sala con ese código.');
    }
    const resolved = await this.ensureClosedIfDue(room);
    return toPublicRoom(resolved);
  }

  private sanitizeOptionalPin(rawPin?: string): string | null {
    const clean = (rawPin || '').trim();
    if (!clean) return null;
    if (clean.length < 4 || clean.length > 24) {
      throw new AppError(400, 'El PIN de recuperación debe tener entre 4 y 24 caracteres.');
    }
    return clean;
  }

  async createRoom(input: {
    name: string;
    eventDate: string;
    budget?: string;
    adminName: string;
    adminParticipates: boolean;
    pin?: string;
  }): Promise<{ room: PublicRoom; token: string; participantId: string }> {
    const name = sanitizePlainText(input.name || '', 80);
    const eventDate = (input.eventDate || '').trim();
    const budget = sanitizePlainText(input.budget || '', 60);
    const adminName = sanitizePlainText(input.adminName || '', 40);
    const adminParticipates = Boolean(input.adminParticipates);
    const cleanPin = this.sanitizeOptionalPin(input.pin);

    if (name.length < 2 || name.length > 80) {
      throw new AppError(400, 'Escribe un nombre de evento entre 2 y 80 caracteres.');
    }
    if (!eventDate || getRoomClosureTimestamp(eventDate) === null) {
      throw new AppError(400, 'Selecciona una fecha válida para el intercambio.');
    }
    if (adminName.length < 2 || adminName.length > 40) {
      throw new AppError(400, 'Escribe tu nombre (entre 2 y 40 caracteres).');
    }

    let code = generateRoomCode();
    for (let i = 0; i < 6; i++) {
      const existing = await this.adapter.getRoom(code);
      if (!existing) break;
      code = generateRoomCode();
    }

    const token = generateToken();
    const adminId = crypto.randomUUID();
    const now = new Date().toISOString();

    const stored: StoredRoom = {
      code,
      name,
      eventDate,
      budget,
      adminParticipates,
      status: 'waiting',
      version: 1,
      drawnAt: null,
      closedAt: null,
      createdAt: now,
      participants: [
        {
          id: adminId,
          name: adminName,
          normalizedName: normalizeParticipantName(adminName),
          color: deriveParticipantColor(adminName),
          isAdmin: true,
          isParticipating: adminParticipates,
          isReady: !adminParticipates,
          wishMode: 'list',
          wishes: [],
          surpriseNote: '',
          tokenHash: hashToken(token),
          pinHash: cleanPin ? hashRoomPin(code, cleanPin) : null,
          joinedAt: now,
        },
      ],
      exclusions: [],
      assignments: {},
      ornaments: [],
    };

    await this.adapter.createRoom(stored);
    return {
      room: toPublicRoom(stored),
      token,
      participantId: adminId,
    };
  }

  async joinRoom(
    code: string,
    participantName: string,
    pin?: string
  ): Promise<{ room: PublicRoom; participant: PublicParticipant; token: string }> {
    const cleanName = sanitizePlainText(participantName || '', 40);
    if (cleanName.length < 2 || cleanName.length > 40) {
      throw new AppError(400, 'Escribe tu nombre (entre 2 y 40 caracteres).');
    }
    const cleanPin = this.sanitizeOptionalPin(pin);
    const normalized = normalizeParticipantName(cleanName);
    const token = generateToken();
    let createdParticipant!: StoredParticipant;

    const updated = await this.mutateRoom(code, (room) => {
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró y quedó guardada como recuerdo navideño.');
      }
      if (room.status === 'drawn') {
        throw new AppError(403, 'El sorteo ya se realizó y la sala está cerrada para nuevos participantes.');
      }

      const duplicate = room.participants.find((p) => p.normalizedName === normalized);
      if (duplicate) {
        const suggestions = suggestNameAlternatives(
          cleanName,
          room.participants.map((p) => p.name)
        );
        throw new AppError(
          409,
          `Ya hay alguien llamado "${duplicate.name}" en esta sala. Si ya habías entrado antes, usa la pestaña "Recuperar"; si eres otra persona, elige una sugerencia.`,
          'DUPLICATE_NAME',
          { suggestions }
        );
      }

      createdParticipant = {
        id: crypto.randomUUID(),
        name: cleanName,
        normalizedName: normalized,
        color: deriveParticipantColor(cleanName),
        isAdmin: false,
        isParticipating: true,
        isReady: false,
        wishMode: 'list',
        wishes: [],
        surpriseNote: '',
        tokenHash: hashToken(token),
        pinHash: cleanPin ? hashRoomPin(room.code, cleanPin) : null,
        joinedAt: new Date().toISOString(),
      };
      room.participants.push(createdParticipant);
      return room;
    });

    return {
      room: toPublicRoom(updated),
      participant: toPublicParticipant(createdParticipant),
      token,
    };
  }

  async recoverSession(
    code: string,
    payload: { key?: string; name?: string; pin?: string }
  ): Promise<{ room: PublicRoom; participantId: string; token: string }> {
    const cleanKey = (payload.key || '').trim();
    const cleanName = (payload.name || '').trim();
    const cleanPin = (payload.pin || '').trim();

    if (cleanKey) {
      const rawRoom = await this.adapter.getRoom(code);
      if (!rawRoom) {
        throw new AppError(404, 'No encontramos ninguna sala con ese código.');
      }
      const room = await this.ensureClosedIfDue(rawRoom);
      const keyHash = hashToken(cleanKey);
      const matched = room.participants.find((p) => constantTimeMatch(p.tokenHash, keyHash));
      if (!matched) {
        throw new AppError(
          401,
          'Esa llave de acceso no coincide con ningún participante de esta sala. Pídele un enlace nuevo al administrador.'
        );
      }
      return {
        room: toPublicRoom(room),
        participantId: matched.id,
        token: cleanKey,
      };
    }

    if (!cleanName || !cleanPin) {
      throw new AppError(400, 'Ingresa tu llave personal, o escribe tu nombre junto con tu PIN de recuperación.');
    }

    const normalized = normalizeParticipantName(cleanName);
    let recoveredParticipantId = '';
    const freshToken = generateToken();

    const updated = await this.mutateRoom(code, (room) => {
      const target = room.participants.find((p) => p.normalizedName === normalized);
      if (!target) {
        throw new AppError(404, `No encontramos a "${cleanName}" en la sala ${room.code}.`);
      }
      if (!target.pinHash) {
        throw new AppError(
          403,
          `El participante "${target.name}" no configuró PIN al entrar. Pídele al administrador que genere tu enlace de acceso personal.`
        );
      }
      const pinCheck = verifyRoomPin(room.code, cleanPin, target.pinHash);
      if (!pinCheck.valid) {
        throw new AppError(401, 'El PIN de recuperación no es correcto.');
      }
      if (pinCheck.needsUpgrade) {
        target.pinHash = hashRoomPin(room.code, cleanPin);
      }
      target.tokenHash = hashToken(freshToken);
      recoveredParticipantId = target.id;
      return room;
    });

    const resolved = await this.ensureClosedIfDue(updated);
    return {
      room: toPublicRoom(resolved),
      participantId: recoveredParticipantId,
      token: freshToken,
    };
  }

  async issueRecoveryToken(
    code: string,
    bearerToken: string | null | undefined,
    participantId: string
  ): Promise<{ participantId: string; participantName: string; token: string }> {
    const newToken = crypto.randomBytes(16).toString('hex');
    let targetName = '';

    await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (!actor.isAdmin) {
        throw new AppError(403, 'Solo el administrador puede generar enlaces de recuperación.');
      }
      const target = room.participants.find((p) => p.id === participantId);
      if (!target) {
        throw new AppError(404, 'Participante no encontrado en esta sala.');
      }
      target.tokenHash = hashToken(newToken);
      targetName = target.name;
      return room;
    });

    return {
      participantId,
      participantName: targetName,
      token: newToken,
    };
  }

  async getMe(code: string, bearerToken?: string | null): Promise<{ room: PublicRoom; me: MePayload }> {
    const rawRoom = await this.adapter.getRoom(code);
    if (!rawRoom) {
      throw new AppError(404, 'No encontramos ninguna sala con ese código.');
    }
    const room = await this.ensureClosedIfDue(rawRoom);
    const actor = this.authenticate(room, bearerToken);

    let assignment: AssignmentReveal | null = null;
    if ((room.status === 'drawn' || room.status === 'closed') && actor.isParticipating) {
      const recipientId = room.assignments[actor.id];
      const recipient = room.participants.find((p) => p.id === recipientId);
      if (recipient) {
        assignment = {
          recipientId: recipient.id,
          recipientName: recipient.name,
          recipientColor: recipient.color,
          wishMode: recipient.wishMode,
          wishes: recipient.wishMode === 'list' ? recipient.wishes : [],
          surpriseNote: recipient.wishMode === 'surprise' ? recipient.surpriseNote : '',
        };
      }
    }

    const me: MePayload = {
      participant: toPublicParticipant(actor),
      letter: {
        wishMode: actor.wishMode,
        wishes: actor.wishes,
        surpriseNote: actor.surpriseNote,
      },
      ...(actor.isAdmin ? { exclusions: room.exclusions } : {}),
      ...(room.status === 'drawn' || room.status === 'closed' ? { assignment } : {}),
    };

    return {
      room: toPublicRoom(room),
      me,
    };
  }

  async saveLetter(
    code: string,
    bearerToken: string | null | undefined,
    payload: { wishMode: WishMode; wishes: WishItem[]; surpriseNote: string }
  ): Promise<{ room: PublicRoom; me: MePayload; actorName: string; actorId: string }> {
    const validation = validateWishLetter(payload.wishMode, payload.wishes, payload.surpriseNote);
    if (!validation.valid || !validation.sanitized) {
      const firstErr = Object.values(validation.errors)[0] || 'Revisa los datos de tu carta de deseos.';
      throw new AppError(400, firstErr, 'VALIDATION_ERROR', { fields: validation.errors });
    }

    let actorId = '';
    let actorName = '';

    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró; las cartas ya no se pueden modificar.');
      }
      if (room.status === 'drawn') {
        throw new AppError(403, 'El sorteo ya se realizó; las cartas ya no se pueden modificar.');
      }
      if (!actor.isParticipating) {
        throw new AppError(403, 'Participas solo como organizador y no necesitas registrar carta.');
      }

      actor.wishMode = validation.sanitized!.wishMode;
      actor.wishes = validation.sanitized!.wishes;
      actor.surpriseNote = validation.sanitized!.surpriseNote;
      actor.isReady = true;
      actorId = actor.id;
      actorName = actor.name;
      return room;
    });

    const result = await this.getMe(updated.code, bearerToken);
    return {
      ...result,
      actorId,
      actorName,
    };
  }

  async addExclusion(
    code: string,
    bearerToken: string | null | undefined,
    participantAId: string,
    participantBId: string
  ): Promise<{ room: PublicRoom; exclusions: ExclusionPair[] }> {
    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (!actor.isAdmin) {
        throw new AppError(403, 'Solo el administrador puede configurar exclusiones.');
      }
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró.');
      }
      if (room.status === 'drawn') {
        throw new AppError(403, 'El sorteo ya fue realizado.');
      }
      if (!participantAId || !participantBId || participantAId === participantBId) {
        throw new AppError(400, 'Selecciona dos participantes distintos para crear una exclusión.');
      }

      const pA = room.participants.find((p) => p.id === participantAId && p.isParticipating);
      const pB = room.participants.find((p) => p.id === participantBId && p.isParticipating);
      if (!pA || !pB) {
        throw new AppError(400, 'Ambos participantes deben formar parte activa del intercambio.');
      }

      const exists = room.exclusions.some(
        (e) =>
          (e.participantAId === participantAId && e.participantBId === participantBId) ||
          (e.participantAId === participantBId && e.participantBId === participantAId)
      );
      if (exists) {
        throw new AppError(409, 'Esa exclusión ya está registrada.');
      }

      room.exclusions.push({
        id: crypto.randomUUID(),
        participantAId,
        participantBId,
      });
      return room;
    });

    return {
      room: toPublicRoom(updated),
      exclusions: updated.exclusions,
    };
  }

  async removeExclusion(
    code: string,
    bearerToken: string | null | undefined,
    exclusionId: string
  ): Promise<{ room: PublicRoom; exclusions: ExclusionPair[] }> {
    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (!actor.isAdmin) {
        throw new AppError(403, 'Solo el administrador puede modificar exclusiones.');
      }
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró.');
      }
      if (room.status === 'drawn') {
        throw new AppError(403, 'El sorteo ya fue realizado.');
      }
      room.exclusions = room.exclusions.filter((e) => e.id !== exclusionId);
      return room;
    });

    return {
      room: toPublicRoom(updated),
      exclusions: updated.exclusions,
    };
  }

  async removeParticipant(
    code: string,
    bearerToken: string | null | undefined,
    participantId: string
  ): Promise<{ room: PublicRoom; exclusions: ExclusionPair[] }> {
    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (!actor.isAdmin) {
        throw new AppError(403, 'Solo el administrador puede retirar participantes.');
      }
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró.');
      }
      if (room.status === 'drawn') {
        throw new AppError(403, 'No se pueden retirar participantes después del sorteo.');
      }
      const target = room.participants.find((p) => p.id === participantId);
      if (!target) {
        throw new AppError(404, 'Participante no encontrado.');
      }
      if (target.isAdmin) {
        throw new AppError(400, 'No puedes retirar al administrador de la sala.');
      }
      room.participants = room.participants.filter((p) => p.id !== participantId);
      room.exclusions = room.exclusions.filter(
        (e) => e.participantAId !== participantId && e.participantBId !== participantId
      );
      room.ornaments = (room.ornaments || []).filter((o) => o.participantId !== participantId);
      return room;
    });

    return {
      room: toPublicRoom(updated),
      exclusions: updated.exclusions,
    };
  }

  async startDraw(code: string, bearerToken: string | null | undefined): Promise<{ room: PublicRoom }> {
    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (!actor.isAdmin) {
        throw new AppError(403, 'Solo el administrador puede iniciar el sorteo.');
      }
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró.');
      }
      if (room.status === 'drawn') {
        throw new AppError(409, 'El sorteo ya se realizó anteriormente y está bloqueado.');
      }

      const activeIds = room.participants.filter((p) => p.isParticipating).map((p) => p.id);
      if (activeIds.length < 2) {
        throw new AppError(400, 'Se necesitan al menos 2 participantes para iniciar el sorteo.');
      }

      const drawMap = computeSecretSantaDraw(activeIds, room.exclusions);
      if (!drawMap) {
        throw new AppError(
          400,
          'Las exclusiones configuradas impiden completar un sorteo válido sin repeticiones. Ajusta las exclusiones o agrega más participantes.'
        );
      }

      room.assignments = drawMap;
      room.status = 'drawn';
      room.drawnAt = new Date().toISOString();
      return room;
    });

    return { room: toPublicRoom(updated) };
  }

  async upsertOrnament(
    code: string,
    bearerToken: string | null | undefined,
    payload: Record<string, unknown>
  ): Promise<{ room: PublicRoom; ornament: TreeOrnament; persistenceWarning?: string }> {
    const validation = validateOrnamentInput(payload || {});
    if (!validation.valid || !validation.sanitized) {
      throw new AppError(400, validation.error || 'Revisa los datos de tu adorno.');
    }
    const clean = validation.sanitized;
    let savedOrnament!: TreeOrnament;

    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró; el árbol quedó congelado como recuerdo navideño.');
      }
      const ornaments = Array.isArray(room.ornaments) ? [...room.ornaments] : [];

      let targetIndex = -1;
      if (clean.ornamentId) {
        targetIndex = ornaments.findIndex((o) => o.id === clean.ornamentId);
        if (targetIndex === -1) {
          throw new AppError(404, 'No encontramos ese adorno en el árbol.');
        }
        const target = ornaments[targetIndex];
        if (target.participantId !== actor.id && !actor.isAdmin) {
          throw new AppError(403, 'Solo quien colgó el adorno o el organizador puede editarlo.');
        }
      } else {
        const actorOrnamentsCount = ornaments.filter((o) => o.participantId === actor.id).length;
        if (actorOrnamentsCount >= MAX_ORNAMENTS_PER_PARTICIPANT) {
          throw new AppError(
            409,
            `Ya alcanzaste el máximo de ${MAX_ORNAMENTS_PER_PARTICIPANT} adornos por persona. Edita o retira uno existente si deseas cambiarlo.`
          );
        }
      }

      const existingId = targetIndex >= 0 ? ornaments[targetIndex].id : null;
      const slotTaken = ornaments.some((o) => o.slotId === clean.slot.id && o.id !== existingId);
      if (slotTaken) {
        throw new AppError(409, 'Ese lugar en las ramas ya tiene un adorno. Elige otra rama libre.');
      }

      const now = new Date().toISOString();
      if (targetIndex >= 0) {
        const prev = ornaments[targetIndex];
        savedOrnament = {
          ...prev,
          type: clean.type,
          color: clean.color,
          finish: clean.finish,
          ribbonColor: clean.ribbonColor,
          shape: clean.shape,
          slotId: clean.slot.id,
          position: clean.slot.position,
          fromName: clean.fromName,
          note: clean.note,
          updatedAt: now,
        };
        ornaments[targetIndex] = savedOrnament;
      } else {
        savedOrnament = {
          id: crypto.randomUUID(),
          roomId: room.code,
          participantId: actor.id,
          type: clean.type,
          color: clean.color,
          finish: clean.finish,
          ribbonColor: clean.ribbonColor,
          shape: clean.shape,
          slotId: clean.slot.id,
          position: clean.slot.position,
          fromName: clean.fromName,
          note: clean.note,
          createdAt: now,
          updatedAt: now,
        };
        ornaments.push(savedOrnament);
      }

      room.ornaments = ornaments;
      return room;
    });

    return {
      room: toPublicRoom(updated),
      ornament: savedOrnament,
      ...(this.supabaseAdapter?.lastOrnamentsTableMissing
        ? {
            persistenceWarning:
              'Adorno guardado temporalmente. Crea la tabla tree_ornaments en Supabase (supabase_schema.sql) para que no se pierdan al republicar.',
          }
        : {}),
    };
  }

  async deleteOrnament(
    code: string,
    bearerToken: string | null | undefined,
    ornamentId: string
  ): Promise<{ room: PublicRoom; ornamentId: string }> {
    const updated = await this.mutateRoom(code, (room) => {
      const actor = this.authenticate(room, bearerToken);
      if (room.status === 'closed' || hasRoomClosureDateArrived(room.eventDate)) {
        throw new AppError(403, 'Esta sala ya cerró; los adornos ya no se pueden retirar.');
      }
      const ornaments = Array.isArray(room.ornaments) ? [...room.ornaments] : [];
      const target = ornaments.find((o) => o.id === ornamentId);
      if (!target) {
        throw new AppError(404, 'Ese adorno ya no está en el árbol.');
      }
      if (target.participantId !== actor.id && !actor.isAdmin) {
        throw new AppError(403, 'Solo el autor del adorno o el organizador puede retirarlo.');
      }
      room.ornaments = ornaments.filter((o) => o.id !== ornamentId);
      return room;
    });

    return {
      room: toPublicRoom(updated),
      ornamentId,
    };
  }

  async deleteRoom(code: string, bearerToken: string | null | undefined): Promise<{ code: string }> {
    const room = await this.adapter.getRoom(code);
    if (!room) {
      throw new AppError(404, 'No encontramos ninguna sala con ese código.');
    }
    const actor = this.authenticate(room, bearerToken);
    if (!actor.isAdmin) {
      throw new AppError(403, 'Solo el administrador puede eliminar la sala.');
    }
    await this.adapter.deleteRoom(room.code);
    return { code: room.code };
  }
}
