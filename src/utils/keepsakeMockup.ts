import type { PublicRoom } from '../shared/types';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = dw / Math.max(1, dh);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBotanicalSprig(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  angleRad: number,
  length: number,
  strokeColor: string
) {
  ctx.save();
  ctx.translate(baseX, baseY);
  ctx.rotate(angleRad);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.08, -length * 0.5, 0, -length);
  ctx.stroke();

  const leafCount = 6;
  for (let i = 1; i <= leafCount; i++) {
    const t = i / (leafCount + 1);
    const ly = -length * t;
    const leafSpan = (1 - t * 0.4) * 18;
    const dir = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(0, ly);
    ctx.quadraticCurveTo(dir * leafSpan * 0.65, ly - 8, dir * leafSpan, ly - 18);
    ctx.stroke();
  }
  ctx.restore();
}

function formatReadableDate(rawDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((rawDate || '').trim());
  if (!match) return rawDate;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Compone una postal/mockup navideño de alta resolución (1504×1000) combinando
 * el fondo navideño plano de mesa con la captura real del árbol 3D y los regalos.
 * Nunca incluye parejas del sorteo para mantener la privacidad al 100%.
 */
export async function generateKeepsakeMockupDataUrl(
  room: PublicRoom,
  treeSnapshotDataUrl: string | null
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continuar con fuentes disponibles
    }
  }

  const width = 1504;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return treeSnapshotDataUrl || '';

  const [bgImg, treeImg] = await Promise.all([
    loadImage('/assets/aistudio/image_fe57146c.png'),
    treeSnapshotDataUrl ? loadImage(treeSnapshotDataUrl) : Promise.resolve(null),
  ]);

  // 1. Fondo flat-lay festivo (mesa de madera verde rodeada de corona, esferas, estrella y bolsas)
  if (bgImg) {
    drawCoverImage(ctx, bgImg, 0, 0, width, height);
  } else {
    const fallbackGrad = ctx.createLinearGradient(0, 0, width, height);
    fallbackGrad.addColorStop(0, '#4F6732');
    fallbackGrad.addColorStop(0.5, '#3D5226');
    fallbackGrad.addColorStop(1, '#2D3E1B');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Viñeta sutil para resaltar las dos tarjetas centrales sin ocultar los adornos de los bordes
  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.52, 260, width * 0.5, height * 0.52, 820);
  vignette.addColorStop(0, 'rgba(9, 17, 36, 0.16)');
  vignette.addColorStop(1, 'rgba(6, 11, 24, 0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // 2. Tarjeta izquierda (postal crema vertical con la captura 3D real del árbol y los regalos)
  ctx.save();
  ctx.translate(510, 505);
  ctx.rotate((-5.0 * Math.PI) / 180);

  const leftW = 480;
  const leftH = 585;
  const lx = -leftW / 2;
  const ly = -leftH / 2;

  ctx.shadowColor = 'rgba(4, 9, 20, 0.45)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 18;
  drawRoundedRectPath(ctx, lx, ly, leftW, leftH, 16);
  ctx.fillStyle = '#FAF6EC';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(212, 169, 79, 0.55)';
  ctx.stroke();

  // Encabezado crema
  ctx.fillStyle = '#8F6A20';
  ctx.textAlign = 'center';
  ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('RECUERDO NAVIDEÑO · REGALO SECRETO', 0, ly + 36);

  // Marco de la captura 3D del árbol + regalos (proporción equilibrada para incluir regalos laterales)
  const frameX = lx + 24;
  const frameY = ly + 52;
  const frameW = leftW - 48;
  const frameH = 415;

  ctx.save();
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 10);
  ctx.clip();

  if (treeImg) {
    drawCoverImage(ctx, treeImg, frameX, frameY, frameW, frameH);
  } else {
    const nightBg = ctx.createLinearGradient(frameX, frameY, frameX, frameY + frameH);
    nightBg.addColorStop(0, '#0F1B35');
    nightBg.addColorStop(1, '#060B18');
    ctx.fillStyle = nightBg;
    ctx.fillRect(frameX, frameY, frameW, frameH);
  }
  ctx.restore();

  // Filete dorado alrededor de la fotografía
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 10);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#D4A94F';
  ctx.stroke();

  // Título y detalle debajo de la foto
  ctx.fillStyle = '#0F1B35';
  ctx.font = '700 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(truncateText(ctx, room.name, frameW), 0, ly + 518);

  const ornamentCount = (room.ornaments || []).length;
  const activeCount = room.participants.filter((p) => p.isParticipating).length;
  ctx.fillStyle = '#574830';
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${ornamentCount} ${ornamentCount === 1 ? 'adorno' : 'adornos'} · ${activeCount} ${activeCount === 1 ? 'participante' : 'participantes'}`,
    0,
    ly + 548
  );
  ctx.restore();

  // 3. Tarjeta derecha (azul marino profundo cubriendo toda la tarjeta original del mockup)
  ctx.save();
  ctx.translate(955, 585);
  ctx.rotate((5.5 * Math.PI) / 180);

  const rightW = 500;
  const rightH = 445;
  const rx = -rightW / 2;
  const ry = -rightH / 2;

  ctx.shadowColor = 'rgba(4, 9, 20, 0.48)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = 12;
  ctx.shadowOffsetY = 18;
  drawRoundedRectPath(ctx, rx, ry, rightW, rightH, 16);
  ctx.fillStyle = '#101E44';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(229, 184, 75, 0.5)';
  ctx.stroke();

  // Ramitas botánicas decorativas en esquinas inferiores sin pisar el pie de texto
  drawBotanicalSprig(ctx, rx + 58, ry + rightH - 22, -0.26, 74, 'rgba(246, 217, 138, 0.28)');
  drawBotanicalSprig(ctx, rx + rightW - 58, ry + rightH - 22, 0.26, 76, 'rgba(246, 217, 138, 0.28)');
  drawBotanicalSprig(ctx, rx + 105, ry + rightH - 18, -0.1, 52, 'rgba(248, 245, 238, 0.2)');
  drawBotanicalSprig(ctx, rx + rightW - 105, ry + rightH - 18, 0.1, 54, 'rgba(248, 245, 238, 0.2)');

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F6D98A';
  ctx.font = '700 35px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('¡Gracias por compartir!', 0, ry + 58);

  ctx.fillStyle = '#E5DFD0';
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Intercambio del ${formatReadableDate(room.eventDate)}`, 0, ry + 88);

  if (room.budget) {
    ctx.fillStyle = 'rgba(246, 217, 138, 0.85)';
    ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Presupuesto sugerido: ${truncateText(ctx, room.budget, rightW - 70)}`, 0, ry + 114);
  }

  // Línea divisoria dorada
  ctx.beginPath();
  ctx.moveTo(rx + 60, ry + 134);
  ctx.lineTo(rx + rightW - 60, ry + 134);
  ctx.strokeStyle = 'rgba(229, 184, 75, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Nombres de quienes adornaron y compartieron (sin revelar parejas)
  ctx.fillStyle = 'rgba(248, 245, 238, 0.72)';
  ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('PARTICIPANTES DE LA SALA', 0, ry + 162);

  const visibleParticipants = room.participants.slice(0, 12);
  const cols = visibleParticipants.length > 5 ? 2 : 1;
  const startListY = ry + 194;
  const rowH = 29;

  visibleParticipants.forEach((p, idx) => {
    const col = cols === 2 ? idx % 2 : 0;
    const row = cols === 2 ? Math.floor(idx / 2) : idx;
    const cx = cols === 2 ? (col === 0 ? -105 : 105) : 0;
    const cy = startListY + row * rowH;

    ctx.textAlign = 'left';
    ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    const label = truncateText(ctx, p.name, cols === 2 ? 165 : 300);
    const labelW = ctx.measureText(label).width;
    const dotGap = 17;
    const totalItemW = labelW + dotGap;
    const startX = cx - totalItemW / 2;

    ctx.beginPath();
    ctx.arc(startX + 5, cy - 5, 5, 0, Math.PI * 2);
    ctx.fillStyle = p.color || '#E5B84B';
    ctx.fill();

    ctx.fillStyle = '#F8F5EE';
    ctx.fillText(label, startX + dotGap, cy);
  });

  if (room.participants.length > 12) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F6D98A';
    ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`y ${room.participants.length - 12} participantes más`, 0, startListY + 6 * rowH + 4);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246, 217, 138, 0.85)';
  ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Sala ${room.code} · Recuerdo navideño`, 0, ry + rightH - 26);

  ctx.restore();

  return canvas.toDataURL('image/png');
}
