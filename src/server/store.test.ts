import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RoomStore } from './store.ts';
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
  } finally {
    process.chdir(prevCwd);
    if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
