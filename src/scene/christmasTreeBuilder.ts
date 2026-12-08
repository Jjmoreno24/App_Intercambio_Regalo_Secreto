import * as THREE from 'three';

export interface TreeLightGroup {
  mesh: THREE.Mesh;
  baseIntensity: number;
  phaseOffset: number;
  speed: number;
}

export interface TreeBuildResult {
  group: THREE.Group;
  starGroup: THREE.Group;
  haloMesh: THREE.Mesh;
  fairyLights: TreeLightGroup[];
  disposables: Array<{ dispose: () => void }>;
}

export interface GiftVisualHandle {
  participantId: string;
  name: string;
  color: string;
  isReady: boolean;
  giftGroup: THREE.Group;
  lidGroup: THREE.Group;
  nameSprite: THREE.Sprite;
  boxMaterial: THREE.MeshPhysicalMaterial;
  ribbonMaterial: THREE.MeshPhysicalMaterial;
  targetScale: number;
  currentScale: number;
  basePosition: THREE.Vector3;
  baseRotationY: number;
  spawnTime: number;
}

export function createSnowSurfaceTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const grad = cCtx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(48, 70, 108, 1)');
  grad.addColorStop(0.28, 'rgba(24, 38, 68, 0.9)');
  grad.addColorStop(0.5, 'rgba(11, 20, 40, 0.42)');
  grad.addColorStop(0.68, 'rgba(6, 11, 24, 0)');
  grad.addColorStop(1, 'rgba(6, 11, 24, 0)');
  cCtx.clearRect(0, 0, size, size);
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 2.5;
    const v = 110 + Math.floor(Math.random() * 45);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createPineNeedleTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#0d3b22';
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  let seed = 8842;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const greens = ['#092e1a', '#0d3b22', '#124e2d', '#175e38', '#0f4427'];
  for (let i = 0; i < 2200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const angle = (rand() - 0.5) * 1.15 - Math.PI / 2;
    const len = 6 + rand() * 10;
    cCtx.strokeStyle = greens[Math.floor(rand() * greens.length)];
    cCtx.lineWidth = 1.4 + rand() * 0.8;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    cCtx.stroke();

    const bv = 105 + Math.floor(rand() * 120);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.lineWidth = 1.4;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    bCtx.stroke();
  }

  // Sutil escarcha invernal sobre las agujas del pino
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    cCtx.fillStyle = 'rgba(213, 227, 245, 0.16)';
    cCtx.beginPath();
    cCtx.arc(x, y, 0.7 + rand() * 1.1, 0, Math.PI * 2);
    cCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createBarkTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#3b2416';
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 220; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const h = 14 + Math.random() * 28;
    cCtx.fillStyle = i % 2 === 0 ? '#2b190f' : '#4d311f';
    cCtx.fillRect(x, y, 2 + Math.random() * 3, h);
    bCtx.fillStyle = i % 2 === 0 ? '#454545' : '#b2b2b2';
    bCtx.fillRect(x, y, 2 + Math.random() * 3, h);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function createWarmGroundHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(246, 217, 138, 0.30)');
  grad.addColorStop(0.45, 'rgba(229, 184, 75, 0.14)');
  grad.addColorStop(0.8, 'rgba(229, 184, 75, 0.03)');
  grad.addColorStop(1, 'rgba(229, 184, 75, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRadialParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(4, 8, 18, 0.78)');
  grad.addColorStop(0.55, 'rgba(4, 8, 18, 0.36)');
  grad.addColorStop(1, 'rgba(4, 8, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameplateSprite(name: string, colorHex: string, isReady: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const pillW = 340;
  const pillH = 62;
  const x = (canvas.width - pillW) / 2;
  const y = (canvas.height - pillH) / 2;
  const radius = 16;

  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, radius);
  ctx.fillStyle = isReady ? 'rgba(9, 17, 36, 0.88)' : 'rgba(9, 17, 36, 0.76)';
  ctx.fill();
  ctx.lineWidth = isReady ? 2.5 : 1.5;
  ctx.strokeStyle = isReady ? 'rgba(229, 184, 75, 0.85)' : 'rgba(248, 245, 238, 0.25)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + 32, y + pillH / 2, 10, 0, Math.PI * 2);
  ctx.fillStyle = colorHex;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(248, 245, 238, 0.75)';
  ctx.stroke();

  ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#F8F5EE';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  let label = name.trim();
  while (ctx.measureText(label).width > pillW - 72 && label.length > 3) {
    label = `${label.slice(0, -2)}…`;
  }
  ctx.fillText(label, x + 54, y + pillH / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.55, 0.39, 1);
  return sprite;
}

export function buildChristmasTree(maxAnisotropy: number, shadowTex: THREE.Texture): TreeBuildResult {
  const disposables: Array<{ dispose: () => void }> = [];
  const group = new THREE.Group();

  // Base de nieve con micro-relieve crepuscular
  const snowTex = createSnowSurfaceTextures(maxAnisotropy);
  disposables.push(snowTex.map, snowTex.bumpMap);

  const groundGeo = new THREE.CircleGeometry(22, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: snowTex.map,
    bumpMap: snowTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.02,
    transparent: true,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // Halo cálido sutil en el suelo y sombra de contacto bajo el pedestal
  const warmHaloTex = createWarmGroundHaloTexture();
  const warmHaloGeo = new THREE.CircleGeometry(3.8, 36);
  const warmHaloMat = new THREE.MeshBasicMaterial({
    map: warmHaloTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const warmHaloMesh = new THREE.Mesh(warmHaloGeo, warmHaloMat);
  warmHaloMesh.rotation.x = -Math.PI / 2;
  warmHaloMesh.position.y = 0.012;
  group.add(warmHaloMesh);
  disposables.push(warmHaloTex, warmHaloGeo, warmHaloMat);

  const treeShadowGeo = new THREE.CircleGeometry(2.45, 32);
  const treeShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
  });
  const treeShadow = new THREE.Mesh(treeShadowGeo, treeShadowMat);
  treeShadow.rotation.x = -Math.PI / 2;
  treeShadow.position.y = 0.016;
  group.add(treeShadow);
  disposables.push(treeShadowGeo, treeShadowMat);

  // Pedestal dorado torneado (LatheGeometry) apoyado al ras del suelo
  const standProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.76, 0.0),
    new THREE.Vector2(0.78, 0.06),
    new THREE.Vector2(0.64, 0.13),
    new THREE.Vector2(0.58, 0.22),
    new THREE.Vector2(0.36, 0.34),
    new THREE.Vector2(0.30, 0.48),
    new THREE.Vector2(0.42, 0.54),
    new THREE.Vector2(0.28, 0.58),
    new THREE.Vector2(0.0, 0.58),
  ];
  const standGeo = new THREE.LatheGeometry(standProfile, 32);
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xe5b84b,
    metalness: 0.9,
    roughness: 0.18,
    clearcoat: 0.35,
  });
  const standMesh = new THREE.Mesh(standGeo, goldMat);
  standMesh.castShadow = true;
  standMesh.receiveShadow = true;
  group.add(standMesh);
  disposables.push(standGeo, goldMat);

  // Tronco corto texturizado emergiendo del pedestal
  const barkTex = createBarkTextures();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.94,
    metalness: 0.01,
  });
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.85, 16);
  const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
  trunkMesh.position.y = 0.86;
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);
  disposables.push(barkTex.map, barkTex.bumpMap, trunkMat, trunkGeo);

  // 5 niveles superpuestos de pino escarchado
  const pineTex = createPineNeedleTextures(maxAnisotropy);
  const pineMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: pineTex.map,
    bumpMap: pineTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.84,
    metalness: 0.02,
    clearcoat: 0.24,
    clearcoatRoughness: 0.42,
  });
  const frostRimMat = new THREE.MeshStandardMaterial({
    color: 0xd5e3f5,
    roughness: 0.72,
    metalness: 0.04,
  });
  disposables.push(pineTex.map, pineTex.bumpMap, pineMat, frostRimMat);

  const tiers = [
    { radius: 2.05, height: 1.75, y: 1.55 },
    { radius: 1.7, height: 1.58, y: 2.32 },
    { radius: 1.35, height: 1.4, y: 3.08 },
    { radius: 1.0, height: 1.22, y: 3.82 },
    { radius: 0.65, height: 1.05, y: 4.55 },
  ];

  tiers.forEach((tier) => {
    const coneGeo = new THREE.ConeGeometry(tier.radius, tier.height, 36, 4);
    const coneMesh = new THREE.Mesh(coneGeo, pineMat);
    coneMesh.position.y = tier.y;
    coneMesh.castShadow = true;
    coneMesh.receiveShadow = true;
    group.add(coneMesh);

    const frostGeo = new THREE.TorusGeometry(tier.radius * 0.988, 0.028, 10, 48);
    const frostMesh = new THREE.Mesh(frostGeo, frostRimMat);
    frostMesh.rotation.x = Math.PI / 2;
    frostMesh.position.y = tier.y - tier.height / 2 + 0.02;
    frostMesh.receiveShadow = true;
    group.add(frostMesh);

    disposables.push(coneGeo, frostGeo);
  });

  const getTreeOuterRadius = (y: number): number => {
    let maxR = 0.16;
    for (const tier of tiers) {
      const yBase = tier.y - tier.height / 2;
      const yTop = tier.y + tier.height / 2;
      if (y >= yBase && y <= yTop) {
        const r = tier.radius * ((yTop - y) / tier.height);
        if (r > maxR) maxR = r;
      }
    }
    return maxR;
  };

  // Guirnalda dorada metálica en espiral alrededor del árbol
  const garlandPoints: THREE.Vector3[] = [];
  const garlandTurns = 4.2;
  const garlandSteps = 92;
  for (let i = 0; i <= garlandSteps; i++) {
    const t = i / garlandSteps;
    const y = THREE.MathUtils.lerp(0.88, 4.9, t);
    const theta = t * Math.PI * 2 * garlandTurns;
    const smoothMin = THREE.MathUtils.lerp(1.82, 0.22, t);
    const r = Math.max(getTreeOuterRadius(y) + 0.032, smoothMin);
    garlandPoints.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
  }
  const garlandCurve = new THREE.CatmullRomCurve3(garlandPoints);
  const garlandGeo = new THREE.TubeGeometry(garlandCurve, 140, 0.036, 10, false);
  const garlandMat = new THREE.MeshPhysicalMaterial({
    color: 0xe5b84b,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.45,
    emissive: new THREE.Color(0xd4a94f),
    emissiveIntensity: 0.12,
  });
  const garlandMesh = new THREE.Mesh(garlandGeo, garlandMat);
  garlandMesh.castShadow = true;
  group.add(garlandMesh);
  disposables.push(garlandGeo, garlandMat);

  // Luces navideñas multicolores desincronizadas
  const fairyLights: TreeLightGroup[] = [];
  const bulbGeo = new THREE.SphereGeometry(0.038, 10, 8);
  disposables.push(bulbGeo);
  const bulbColors = [0xf6d98a, 0xc92a37, 0xf8f5ee, 0xe5b84b];

  for (let i = 0; i < 44; i++) {
    const t = i / 43;
    const angle = i * 2.39996;
    const y = 0.88 + t * 3.88;
    const r = getTreeOuterRadius(y) + 0.034;
    const col = bulbColors[i % bulbColors.length];
    const bulbMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.2,
      roughness: 0.22,
    });
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    group.add(bulb);
    disposables.push(bulbMat);
    fairyLights.push({
      mesh: bulb,
      baseIntensity: 1.25,
      phaseOffset: (i % 7) * 1.15 + (i % 3) * 0.45,
      speed: 1.5 + (i % 5) * 0.48,
    });
  }

  // Estrella dorada giratoria en la punta + aro halo sutil
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 5.26, 0);

  const starShape = new THREE.Shape();
  const outerR = 0.32;
  const innerR = 0.135;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  starGeo.center();
  const starMat = new THREE.MeshPhysicalMaterial({
    color: 0xf6d98a,
    emissive: 0xd4a94f,
    emissiveIntensity: 0.65,
    metalness: 0.92,
    roughness: 0.14,
    clearcoat: 0.45,
  });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  starMesh.castShadow = true;
  starGroup.add(starMesh);

  const starStemGeo = new THREE.CylinderGeometry(0.02, 0.032, 0.24, 10);
  const starStem = new THREE.Mesh(starStemGeo, starMat);
  starStem.position.y = -0.26;
  starGroup.add(starStem);

  const haloGeo = new THREE.TorusGeometry(0.45, 0.015, 10, 36);
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xf6d98a,
    emissive: 0xf6d98a,
    emissiveIntensity: 0.65,
    metalness: 0.85,
    roughness: 0.2,
    transparent: true,
    opacity: 0.82,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  starGroup.add(haloMesh);

  group.add(starGroup);
  disposables.push(starGeo, starMat, starStemGeo, haloGeo, haloMat);

  // Haz volumétrico descendente desde la estrella (desvanecimiento suave por Fresnel de vista)
  const lightConeGeo = new THREE.ConeGeometry(2.65, 5.4, 32, 1, true);
  const lightConeMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xf6d98a) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float vertical = smoothstep(0.0, 0.82, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
        float facing = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float edgeFade = pow(facing, 1.85);
        float alpha = vertical * edgeFade * 0.105;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const lightConeMesh = new THREE.Mesh(lightConeGeo, lightConeMat);
  lightConeMesh.position.y = 2.68;
  group.add(lightConeMesh);
  disposables.push(lightConeGeo, lightConeMat);

  return {
    group,
    starGroup,
    haloMesh,
    fairyLights,
    disposables,
  };
}

export function buildParticipantVisuals(
  participantId: string,
  name: string,
  colorHex: string,
  isReady: boolean,
  giftPos: THREE.Vector3,
  giftRotY: number,
  shadowTex: THREE.Texture
): GiftVisualHandle {
  const color = new THREE.Color(colorHex);
  const mutedColor = color.clone().lerp(new THREE.Color(0x475569), isReady ? 0.0 : 0.45);

  const giftGroup = new THREE.Group();
  giftGroup.position.copy(giftPos);
  giftGroup.rotation.y = giftRotY;

  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.016;
  giftGroup.add(shadowMesh);

  const boxMaterial = new THREE.MeshPhysicalMaterial({
    color: mutedColor,
    roughness: isReady ? 0.34 : 0.78,
    metalness: isReady ? 0.18 : 0.05,
    clearcoat: isReady ? 0.4 : 0.0,
    emissive: isReady ? new THREE.Color(0xe5b84b) : new THREE.Color(0x000000),
    emissiveIntensity: isReady ? 0.16 : 0,
  });

  const ribbonMaterial = new THREE.MeshPhysicalMaterial({
    color: isReady ? 0xe5b84b : 0x9b8347,
    metalness: isReady ? 0.92 : 0.35,
    roughness: isReady ? 0.16 : 0.55,
    emissive: isReady ? new THREE.Color(0xe5b84b) : new THREE.Color(0x000000),
    emissiveIntensity: isReady ? 0.22 : 0,
  });

  const boxW = 0.66;
  const boxH = 0.52;
  const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(boxW, boxH, boxW), boxMaterial);
  boxMesh.position.y = boxH / 2 + 0.02;
  boxMesh.castShadow = true;
  boxMesh.receiveShadow = true;
  giftGroup.add(boxMesh);

  const bandGeo1 = new THREE.BoxGeometry(boxW + 0.02, boxH + 0.005, 0.11);
  const band1 = new THREE.Mesh(bandGeo1, ribbonMaterial);
  band1.position.y = boxH / 2 + 0.02;
  giftGroup.add(band1);

  const bandGeo2 = new THREE.BoxGeometry(0.11, boxH + 0.005, boxW + 0.02);
  const band2 = new THREE.Mesh(bandGeo2, ribbonMaterial);
  band2.position.y = boxH / 2 + 0.02;
  giftGroup.add(band2);

  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, boxH + 0.02, -boxW / 2);

  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.06, 0.11, boxW + 0.06), boxMaterial);
  lidMesh.position.set(0, 0.04, boxW / 2);
  lidMesh.castShadow = true;
  lidGroup.add(lidMesh);

  const lidRibbon1 = new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.075, 0.12, 0.11), ribbonMaterial);
  lidRibbon1.position.set(0, 0.045, boxW / 2);
  lidGroup.add(lidRibbon1);

  const lidRibbon2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, boxW + 0.075), ribbonMaterial);
  lidRibbon2.position.set(0, 0.045, boxW / 2);
  lidGroup.add(lidRibbon2);

  const bowLoopGeo = new THREE.TorusGeometry(0.085, 0.024, 10, 20);
  const bowLeft = new THREE.Mesh(bowLoopGeo, ribbonMaterial);
  bowLeft.position.set(-0.075, 0.14, boxW / 2);
  bowLeft.rotation.set(0.35, 0.25, 0.55);
  lidGroup.add(bowLeft);

  const bowRight = new THREE.Mesh(bowLoopGeo, ribbonMaterial);
  bowRight.position.set(0.075, 0.14, boxW / 2);
  bowRight.rotation.set(0.35, -0.25, -0.55);
  lidGroup.add(bowRight);

  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), ribbonMaterial);
  bowKnot.position.set(0, 0.13, boxW / 2);
  lidGroup.add(bowKnot);

  giftGroup.add(lidGroup);

  const nameSprite = createNameplateSprite(name, colorHex, isReady);
  nameSprite.position.set(0, 0.98, 0);
  giftGroup.add(nameSprite);

  return {
    participantId,
    name,
    color: colorHex,
    isReady,
    giftGroup,
    lidGroup,
    nameSprite,
    boxMaterial,
    ribbonMaterial,
    targetScale: 1,
    currentScale: 0.01,
    basePosition: giftPos.clone(),
    baseRotationY: giftRotY,
    spawnTime: performance.now(),
  };
}

export function buildEnvelopeGroup(): THREE.Group {
  const env = new THREE.Group();

  const paperMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8f5ee,
    roughness: 0.58,
    metalness: 0.04,
    clearcoat: 0.15,
  });
  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xe5b84b,
    metalness: 0.92,
    roughness: 0.16,
  });
  const waxMat = new THREE.MeshPhysicalMaterial({
    color: 0xc92a37,
    roughness: 0.28,
    metalness: 0.08,
    clearcoat: 0.65,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.05), paperMat);
  env.add(body);

  const border = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.03), goldTrimMat);
  border.position.z = -0.004;
  env.add(border);

  const flapShape = new THREE.Shape();
  flapShape.moveTo(-0.3, 0.2);
  flapShape.lineTo(0.3, 0.2);
  flapShape.lineTo(0, -0.04);
  flapShape.closePath();

  const flapGeo = new THREE.ExtrudeGeometry(flapShape, {
    depth: 0.015,
    bevelEnabled: false,
  });
  const flap = new THREE.Mesh(flapGeo, paperMat);
  flap.position.z = 0.026;
  env.add(flap);

  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.026, 20), waxMat);
  wax.rotation.x = Math.PI / 2;
  wax.position.set(0, -0.02, 0.045);
  env.add(wax);

  const waxRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 8, 24), goldTrimMat);
  waxRing.position.set(0, -0.02, 0.058);
  env.add(waxRing);

  return env;
}

export interface HeroRevealRig {
  root: THREE.Group;
  boxGroup: THREE.Group;
  lidGroup: THREE.Group;
  beamMesh: THREE.Mesh;
  letterMesh: THREE.Mesh;
}

export function buildHeroRevealRig(): HeroRevealRig {
  const root = new THREE.Group();
  root.visible = false;

  const boxGroup = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xc92a37,
    roughness: 0.3,
    metalness: 0.15,
    clearcoat: 0.55,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xe5b84b,
    metalness: 0.94,
    roughness: 0.14,
    emissive: 0xe5b84b,
    emissiveIntensity: 0.25,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 1.35), bodyMat);
  body.position.y = 0.525;
  body.castShadow = true;
  boxGroup.add(body);

  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.06, 0.22), goldMat);
  rib1.position.y = 0.525;
  boxGroup.add(rib1);

  const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.06, 1.38), goldMat);
  rib2.position.y = 0.525;
  boxGroup.add(rib2);

  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 1.05, -0.675);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 1.45), bodyMat);
  lid.position.set(0, 0.08, 0.675);
  lidGroup.add(lid);

  const lidRib1 = new THREE.Mesh(new THREE.BoxGeometry(1.47, 0.24, 0.22), goldMat);
  lidRib1.position.set(0, 0.08, 0.675);
  lidGroup.add(lidRib1);

  const lidRib2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 1.47), goldMat);
  lidRib2.position.set(0, 0.08, 0.675);
  lidGroup.add(lidRib2);

  const bowGeo = new THREE.TorusGeometry(0.18, 0.045, 10, 24);
  const bL = new THREE.Mesh(bowGeo, goldMat);
  bL.position.set(-0.15, 0.28, 0.675);
  bL.rotation.set(0.3, 0.25, 0.55);
  lidGroup.add(bL);
  const bR = new THREE.Mesh(bowGeo, goldMat);
  bR.position.set(0.15, 0.28, 0.675);
  bR.rotation.set(0.3, -0.25, -0.55);
  lidGroup.add(bR);

  boxGroup.add(lidGroup);
  root.add(boxGroup);

  const beamGeo = new THREE.CylinderGeometry(1.15, 0.35, 3.6, 24, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xf6d98a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = 2.3;
  root.add(beamMesh);

  const letterGeo = new THREE.PlaneGeometry(0.95, 1.2, 12, 12);
  const posAttr = letterGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    posAttr.setZ(i, Math.cos(x * 2.2) * 0.06 + Math.sin(y * 2.4) * 0.04);
  }
  letterGeo.computeVertexNormals();
  const letterMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8f5ee,
    roughness: 0.6,
    side: THREE.DoubleSide,
    emissive: 0xe5b84b,
    emissiveIntensity: 0.14,
  });
  const letterMesh = new THREE.Mesh(letterGeo, letterMat);
  letterMesh.position.set(0, 0.85, 0);
  letterMesh.scale.set(0.1, 0.1, 0.1);
  root.add(letterMesh);

  return { root, boxGroup, lidGroup, beamMesh, letterMesh };
}
