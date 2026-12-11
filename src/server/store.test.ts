import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RoomStore, hashRoomPin, verifyRoomPin } from './store.ts';
import { SlidingWindowRateLimiter } from './rateLimit.ts';
import { MAX_ORNAMENTS_PER_PARTICIPANT, TREE_ORNAMENT_SLOTS } from '../shared/logic.ts';

test('RoomStore allows up to 6 distinct ornaments per participant without overwriting', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regalo-store-test-'));
  const prevCwd = process.cwd();
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmpDir);

  try {
    const store = new RoomStore();
    const created = await store.createRoom({
      name: 'Prueba Adornos',
      eventDate: '2026-12-24',
      adminName: 'Lucía',
      adminParticipates: true,
    });

    const placedIds: string[] = [];
    for (let i = 0; i < MAX_ORNAMENTS_PER_PARTICIPANT; i++) {
      const res = await store.upsertOrnament(created.room.code, created.token, {
        type: i % 2 === 0 ? 'bauble' : 'shape',
        color: '#A61C24',
        finish: 'shiny',
        ribbonColor: '#D4A94F',
        shape: 'star',
        slotId: TREE_ORNAMENT_SLOTS[i].id,
        fromName: 'Lucía',
        note: `Adorno ${i + 1}`,
      });
      placedIds.push(res.ornament.id);
      assert.equal(res.room.ornaments.length, i + 1);
    }

    assert.equal(new Set(placedIds).size, MAX_ORNAMENTS_PER_PARTICIPANT);

    // El 7.º adorno debe ser rechazado con 409
    await assert.rejects(
      () =>
        store.upsertOrnament(created.room.code, created.token, {
          type: 'bauble',
          color: '#D4A94F',
          finish: 'matte',
          ribbonColor: '#D4A94F',
          shape: 'heart',
          slotId: TREE_ORNAMENT_SLOTS[MAX_ORNAMENTS_PER_PARTICIPANT].id,
          fromName: 'Lucía',
          note: 'Séptimo',
        }),
      (err: { status?: number }) => err?.status === 409
    );

    // Editar el 2.º adorno preserva los demás
    const edited = await store.upsertOrnament(created.room.code, created.token, {
      ornamentId: placedIds[1],
      type: 'snow_globe',
      color: '#1F5B3F',
      finish: 'shiny',
      ribbonColor: '#A61C24',
      shape: 'star',
      slotId: TREE_ORNAMENT_SLOTS[1].id,
      fromName: 'Lucía',
      note: 'Actualizado',
    });
    assert.equal(edited.room.ornaments.length, MAX_ORNAMENTS_PER_PARTICIPANT);
    assert.equal(edited.ornament.id, placedIds[1]);
    assert.equal(edited.ornament.note, 'Actualizado');

    // Retirar 1 adorno deja 5
    const afterDel = await store.deleteOrnament(created.room.code, created.token, placedIds[0]);
    assert.equal(afterDel.room.ornaments.length, MAX_ORNAMENTS_PER_PARTICIPANT - 1);

    // Participante no admin no puede eliminar la sala
    const guest = await store.joinRoom(created.room.code, 'Mateo');
    await assert.rejects(
      () => store.deleteRoom(created.room.code, guest.token),
      (err: { status?: number }) => err?.status === 403
    );

    // Admin sí puede eliminar la sala permanentemente
    const deleted = await store.deleteRoom(created.room.code, created.token);
    assert.equal(deleted.code, created.room.code);
    await assert.rejects(
      () => store.getPublicRoom(created.room.code),
      (err: { status?: number }) => err?.status === 404
    );
  } finally {
    process.chdir(prevCwd);
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('RoomStore auto-closes rooms the day after eventDate while preserving assignments', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regalo-close-test-'));
  const prevCwd = process.cwd();
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmpDir);

  try {
    const store = new RoomStore();
    const created = await store.createRoom({
      name: 'Navidad Pasada',
      eventDate: '2026-12-24',
      adminName: 'Elena',
      adminParticipates: true,
    });
    const guest = await store.joinRoom(created.room.code, 'Carlos');
    await store.startDraw(created.room.code, created.token);

    // Simular que ya pasó la fecha del evento modificando eventDate en disco al día anterior
    const diskPath = path.join(tmpDir, '.data', 'rooms.json');
    const raw = JSON.parse(fs.readFileSync(diskPath, 'utf-8')) as Record<string, { eventDate: string }>;
    raw[created.room.code].eventDate = '2024-12-24';
    fs.writeFileSync(diskPath, JSON.stringify(raw, null, 2), 'utf-8');

    // Nuevo store lee desde disco y transiciona a 'closed' preservando asignación
    const freshStore = new RoomStore();
    const meRes = await freshStore.getMe(created.room.code, guest.token);
    assert.equal(meRes.room.status, 'closed');
    assert.ok(meRes.room.closedAt);
    assert.ok(meRes.me.assignment);
    assert.equal(meRes.me.assignment.recipientName, 'Elena');

    // Sala cerrada bloquea nuevos adornos y nuevos participantes
    await assert.rejects(
      () =>
        freshStore.upsertOrnament(created.room.code, guest.token, {
          type: 'bauble',
          color: '#A61C24',
          finish: 'shiny',
          ribbonColor: '#D4A94F',
          shape: 'star',
          slotId: TREE_ORNAMENT_SLOTS[0].id,
        }),
      (err: { status?: number }) => err?.status === 403
    );
    await assert.rejects(
      () => freshStore.joinRoom(created.room.code, 'Tardío'),
      (err: { status?: number }) => err?.status === 403
    );
  } finally {
    process.chdir(prevCwd);
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('RoomStore supports session recovery via PIN, recovery key, and admin-issued participant link', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regalo-recover-test-'));
  const prevCwd = process.cwd();
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmpDir);

  try {
    const store = new RoomStore();
    const created = await store.createRoom({
      name: 'Recuperación',
      eventDate: '2026-12-24',
      adminName: 'Sofía',
      adminParticipates: true,
      pin: '2026',
    });

    const guest = await store.joinRoom(created.room.code, 'Mateo');

    // Recuperar admin con nombre + PIN
    const pinRecovered = await store.recoverSession(created.room.code, {
      name: 'sofia',
      pin: '2026',
    });
    assert.equal(pinRecovered.participantId, created.participantId);
    const adminMe = await store.getMe(created.room.code, pinRecovered.token);
    assert.equal(adminMe.me.participant.isAdmin, true);

    // PIN incorrecto falla con 401
    await assert.rejects(
      () => store.recoverSession(created.room.code, { name: 'Sofía', pin: '9999' }),
      (err: { status?: number }) => err?.status === 401
    );

    // Admin genera enlace de recuperación para Mateo (sin PIN)
    const issued = await store.issueRecoveryToken(created.room.code, pinRecovered.token, guest.participant.id);
    assert.equal(issued.participantName, 'Mateo');
    const keyRecovered = await store.recoverSession(created.room.code, { key: issued.token });
    assert.equal(keyRecovered.participantId, guest.participant.id);
    const guestMe = await store.getMe(created.room.code, keyRecovered.token);
    assert.equal(guestMe.me.participant.name, 'Mateo');
  } finally {
    process.chdir(prevCwd);
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PIN hashing uses salted scrypt and transparently upgrades legacy SHA-256 PIN hashes', async () => {
  const hashA = hashRoomPin('NOEL-4K8P', '2026');
  const hashB = hashRoomPin('NOEL-4K8P', '2026');
  assert.ok(hashA.startsWith('scrypt:'));
  assert.notEqual(hashA, hashB); // Sal única por cada cálculo
  assert.deepEqual(verifyRoomPin('NOEL-4K8P', '2026', hashA), { valid: true, needsUpgrade: false });
  assert.deepEqual(verifyRoomPin('NOEL-4K8P', '0000', hashA), { valid: false, needsUpgrade: false });

  // Hash heredado SHA-256 sigue funcionando y solicita actualización automática
  const legacyHash = crypto.createHash('sha256').update('ESTRELLA-4Q9F:NALA2424').digest('hex');
  assert.deepEqual(verifyRoomPin('ESTRELLA-4Q9F', 'NALA2424', legacyHash), {
    valid: true,
    needsUpgrade: true,
  });

  // Validar actualización transparente al recuperar sesión desde RoomStore
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regalo-scrypt-upgrade-'));
  const prevCwd = process.cwd();
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmpDir);

  try {
    const store = new RoomStore();
    const created = await store.createRoom({
      name: 'Migración PIN',
      eventDate: '2026-12-24',
      adminName: 'Ana',
      adminParticipates: true,
      pin: '1234',
    });

    const diskPath = path.join(tmpDir, '.data', 'rooms.json');
    const roomsOnDisk = JSON.parse(fs.readFileSync(diskPath, 'utf-8')) as Record<
      string,
      { participants: Array<{ pinHash?: string | null }> }
    >;
    roomsOnDisk[created.room.code].participants[0].pinHash = crypto
      .createHash('sha256')
      .update(`${created.room.code}:1234`)
      .digest('hex');
    fs.writeFileSync(diskPath, JSON.stringify(roomsOnDisk, null, 2), 'utf-8');

    const freshStore = new RoomStore();
    const rec = await freshStore.recoverSession(created.room.code, { name: 'Ana', pin: '1234' });
    assert.equal(rec.participantId, created.participantId);

    const upgradedDisk = JSON.parse(fs.readFileSync(diskPath, 'utf-8')) as Record<
      string,
      { participants: Array<{ pinHash?: string | null }> }
    >;
    assert.ok(upgradedDisk[created.room.code].participants[0].pinHash?.startsWith('scrypt:'));
  } finally {
    process.chdir(prevCwd);
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SlidingWindowRateLimiter blocks excessive attempts and resets after success or window expiry', () => {
  const limiter = new SlidingWindowRateLimiter(3, 60_000);
  const key = '1.2.3.4:NOEL-1234';
  assert.equal(limiter.record(key, 1_000).allowed, true);
  assert.equal(limiter.record(key, 2_000).allowed, true);
  assert.equal(limiter.record(key, 3_000).allowed, true);
  const blocked = limiter.record(key, 4_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 57);

  // Al expirar la ventana permite nuevamente
  assert.equal(limiter.record(key, 65_000).allowed, true);

  // Reinicio manual tras recuperación exitosa
  limiter.reset(key);
  assert.equal(limiter.check(key, 65_500).remaining, 3);
});
