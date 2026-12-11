import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ORNAMENTS_PER_PARTICIPANT,
  TREE_ORNAMENT_SLOTS,
  computeSecretSantaDraw,
  deriveParticipantColor,
  extractRecoveryFromInput,
  extractRoomCode,
  formatClosureDateLabel,
  getRoomClosureTimestamp,
  getSafeExternalLinkInfo,
  getSafeImageSrc,
  getShareableBaseOrigin,
  hasRoomClosureDateArrived,
  isPrivatePreviewOrigin,
  normalizeParticipantName,
  sanitizeOrnamentText,
  sanitizePlainText,
  suggestNameAlternatives,
  validateHttpUrl,
  validateImageRef,
  validateOrnamentInput,
  validateWishLetter,
} from './logic';

test('extractRoomCode accepts bare codes and full URLs', () => {
  assert.equal(extractRoomCode('nav-4821'), 'NAV-4821');
  assert.equal(extractRoomCode('  https://regalosecreto.app/?sala=nav-4821&ref=wa  '), 'NAV-4821');
  assert.equal(extractRoomCode('https://regalosecreto.app/sala/FIESTA26#top'), 'FIESTA26');
  assert.equal(extractRoomCode(''), null);
  assert.equal(extractRoomCode('ab'), null);

  const rec = extractRecoveryFromInput('https://regalosecreto.app/?sala=nav-4821#llave=secreto123');
  assert.equal(rec.code, 'NAV-4821');
  assert.equal(rec.key, 'secreto123');
});

test('normalizeParticipantName and suggestNameAlternatives ignore case and accents', () => {
  assert.equal(normalizeParticipantName('  José   María '), 'jose maria');
  assert.equal(normalizeParticipantName('JOSE MARIA'), 'jose maria');

  const suggestions = suggestNameAlternatives('Sofía', ['sofia', 'Sofía 2']);
  assert.equal(suggestions.length, 3);
  assert.ok(!suggestions.some((s) => normalizeParticipantName(s) === 'sofia'));
  assert.ok(!suggestions.some((s) => normalizeParticipantName(s) === 'sofia 2'));
});

test('deriveParticipantColor is deterministic across sessions', () => {
  const c1 = deriveParticipantColor('Valentina');
  const c2 = deriveParticipantColor('  valentina ');
  assert.equal(c1, c2);
  assert.match(c1, /^#[0-9A-F]{6}$/i);
});

test('validateHttpUrl preserves exact URL including path, query, and hash', () => {
  const fullUrl = 'https://tienda.ejemplo.com/productos/bufanda-lana?color=carmesi&talla=M#detalles';
  const res = validateHttpUrl(`  ${fullUrl}  `);
  assert.equal(res.valid, true);
  assert.equal(res.normalized, fullUrl);

  const badJs = validateHttpUrl('javascript:alert(1)');
  assert.equal(badJs.valid, false);

  const badData = validateHttpUrl('data:text/html,<script>alert(1)</script>');
  assert.equal(badData.valid, false);

  const empty = validateHttpUrl('   ');
  assert.equal(empty.valid, true);
  assert.equal(empty.normalized, '');
});

test('validateHttpUrl blocks deceptive credentials, private/local networks, bad ports, and bidi characters', () => {
  assert.equal(validateHttpUrl('https://amazon.com@atacante.ejemplo/regalo').valid, false);
  assert.equal(validateHttpUrl('http://localhost:3000/admin').valid, false);
  assert.equal(validateHttpUrl('http://127.0.0.1/panel').valid, false);
  assert.equal(validateHttpUrl('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateHttpUrl('http://192.168.1.1/').valid, false);
  assert.equal(validateHttpUrl('http://[::1]/secreto').valid, false);
  assert.equal(validateHttpUrl('http://intranet.local/recurso').valid, false);
  assert.equal(validateHttpUrl('https://tienda.ejemplo.com:8443/producto').valid, false);
  assert.equal(validateHttpUrl('https://tienda.ejemplo.com/\u202Egpj.exe').valid, false);
  assert.equal(validateHttpUrl(`https://tienda.ejemplo.com/${'a'.repeat(1020)}`).valid, false);

  const info = getSafeExternalLinkInfo('https://Tienda.Ejemplo.com/item?id=5#top');
  assert.ok(info);
  assert.equal(info.hostname, 'tienda.ejemplo.com');
  assert.equal(info.isHttpOnly, false);
  assert.equal(info.hasPunycode, false);

  assert.equal(getSafeExternalLinkInfo('javascript:alert(1)'), null);
  assert.equal(getSafeExternalLinkInfo('https://amazon.com@evil.com'), null);
});

test('validateImageRef and getSafeImageSrc block SVG/private URLs and allow safe images', () => {
  assert.equal(validateImageRef('https://cdn.ejemplo.com/regalo.jpg?w=600').valid, true);
  assert.equal(validateImageRef('data:image/png;base64,iVBORw0KGgo=').valid, true);
  assert.equal(validateImageRef('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  assert.equal(getSafeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(getSafeImageSrc('http://169.254.169.254/img.png'), null);
  assert.equal(sanitizePlainText('Bufanda\u202E\u0007 roja', 40), 'Bufanda roja');
});

test('validateWishLetter enforces rules for list and surprise modes', () => {
  const emptyList = validateWishLetter('list', [{ id: '1', title: '', link: '', imageUrl: '', note: '' }], '');
  assert.equal(emptyList.valid, false);
  assert.ok(emptyList.errors.wish_0_title);

  const validSurprise = validateWishLetter('surprise', [], '');
  assert.equal(validSurprise.valid, true);
  assert.equal(validSurprise.sanitized?.wishMode, 'surprise');
});

test('computeSecretSantaDraw produces valid derangement without exclusions', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const draw = computeSecretSantaDraw(ids, []);
  assert.ok(draw);
  const recipients = new Set<string>();
  for (const giver of ids) {
    const recipient = draw[giver];
    assert.ok(recipient);
    assert.notEqual(recipient, giver);
    recipients.add(recipient);
  }
  assert.equal(recipients.size, ids.length);
});

test('computeSecretSantaDraw respects bidirectional exclusions and detects impossible graphs', () => {
  const ids = ['sofia', 'mateo', 'valentina', 'lucas'];
  const exclusions = [
    { participantAId: 'sofia', participantBId: 'mateo' },
    { participantAId: 'valentina', participantBId: 'lucas' },
  ];
  const draw = computeSecretSantaDraw(ids, exclusions);
  assert.ok(draw);
  assert.notEqual(draw.sofia, 'mateo');
  assert.notEqual(draw.mateo, 'sofia');
  assert.notEqual(draw.valentina, 'lucas');
  assert.notEqual(draw.lucas, 'valentina');

  // Grafo imposible: 2 participantes que se excluyen entre sí
  const impossible = computeSecretSantaDraw(['a', 'b'], [{ participantAId: 'a', participantBId: 'b' }]);
  assert.equal(impossible, null);
});

test('TREE_ORNAMENT_SLOTS support 6 ornaments per person with minimum 3D spacing', () => {
  assert.equal(MAX_ORNAMENTS_PER_PARTICIPANT, 6);
  assert.ok(TREE_ORNAMENT_SLOTS.length >= 36);
  for (let i = 0; i < TREE_ORNAMENT_SLOTS.length; i++) {
    for (let j = i + 1; j < TREE_ORNAMENT_SLOTS.length; j++) {
      const a = TREE_ORNAMENT_SLOTS[i].position;
      const b = TREE_ORNAMENT_SLOTS[j].position;
      const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      assert.ok(dist >= 0.52, `Slots ${TREE_ORNAMENT_SLOTS[i].id} and ${TREE_ORNAMENT_SLOTS[j].id} too close: ${dist}`);
    }
  }
});

test('sanitizeOrnamentText strips control characters, angle brackets, and limits length', () => {
  const dirty = '  <script>alert(1)</script>\n\tFeliz Navidad!   ';
  const clean = sanitizeOrnamentText(dirty, 20);
  assert.equal(clean, 'scriptalert(1)/scrip');
  assert.ok(!clean.includes('<'));
  assert.ok(!clean.includes('>'));
});

test('validateOrnamentInput enforces 5-color palette, types, finishes, shapes, and valid slotId', () => {
  const ok = validateOrnamentInput({
    type: 'snow_globe',
    color: '#a61c24',
    finish: 'glitter',
    ribbonColor: '#d4a94f',
    shape: 'heart',
    slotId: TREE_ORNAMENT_SLOTS[0].id,
    fromName: '<b>Sofía</b>',
    note: 'Con mucho cariño',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitized?.color, '#A61C24');
  assert.equal(ok.sanitized?.ribbonColor, '#D4A94F');
  assert.equal(ok.sanitized?.fromName, 'bSofía/b');

  const badColor = validateOrnamentInput({
    type: 'bauble',
    color: '#FF00FF',
    finish: 'shiny',
    slotId: TREE_ORNAMENT_SLOTS[0].id,
  });
  assert.equal(badColor.valid, false);

  const badSlot = validateOrnamentInput({
    type: 'bauble',
    color: '#1F5B3F',
    finish: 'matte',
    slotId: 'invalid-slot',
  });
  assert.equal(badSlot.valid, false);
});

test('hasRoomClosureDateArrived closes on the day after eventDate without premature UTC-midnight cutoff', () => {
  assert.equal(getRoomClosureTimestamp('2026-02-31'), null);
  assert.equal(hasRoomClosureDateArrived('2026-12-24', new Date('2026-12-24T23:59:59Z')), false);
  // Todavía noche del 24 de diciembre en América (05:00Z del 25 = 23:00 del 24 CST)
  assert.equal(hasRoomClosureDateArrived('2026-12-24', new Date('2026-12-25T05:00:00Z')), false);
  // Día siguiente (08:00Z del 25 de diciembre)
  assert.equal(hasRoomClosureDateArrived('2026-12-24', new Date('2026-12-25T08:00:00Z')), true);
  assert.match(formatClosureDateLabel('2026-12-24'), /25.*diciembre.*2026/i);

  assert.equal(isPrivatePreviewOrigin('https://ais-dev-abc123.us-east1.run.app'), true);
  assert.equal(isPrivatePreviewOrigin('https://regalo-secreto.run.app'), false);
  assert.equal(
    getShareableBaseOrigin('https://ais-dev-abc123.us-east1.run.app/'),
    'https://ais-pre-abc123.us-east1.run.app'
  );
  assert.equal(
    getShareableBaseOrigin('https://regalo-secreto-xyz.run.app/'),
    'https://regalo-secreto-xyz.run.app'
  );
});
