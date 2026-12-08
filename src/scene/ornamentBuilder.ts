import * as THREE from 'three';
import type { OrnamentColorHex, OrnamentFinish, OrnamentShape, OrnamentType } from '../shared/types';

export interface OrnamentBuildConfig {
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  isSoftwareGl?: boolean;
}

export interface BuiltOrnament3D {
  group: THREE.Group;
  update: (dt: number, elapsed: number, reduceMotion: boolean) => void;
  dispose: () => void;
}

function createGlitterTextures(baseHex: string): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#cfcfcf'; // ~0.81 roughness base
  rCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const baseColor = new THREE.Color(baseHex);
  const brightTone = baseColor.clone().lerp(new THREE.Color('#F6D98A'), 0.65);
  const deepTone = baseColor.clone().multiplyScalar(0.72);

  // Semilla determinista para purpurina metálica irregular sin ruido estridente
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 1900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.75 + rand() * 1.65;
    const roll = rand();

    if (roll > 0.42) {
      cCtx.fillStyle = roll > 0.78 ? `#${brightTone.getHexString()}` : '#EFE6D2';
      cCtx.globalAlpha = 0.48 + rand() * 0.42;
      cCtx.beginPath();
      cCtx.arc(x, y, r, 0, Math.PI * 2);
      cCtx.fill();

      rCtx.fillStyle = '#141414'; // escamas especulares brillantes
      rCtx.beginPath();
      rCtx.arc(x, y, r, 0, Math.PI * 2);
      rCtx.fill();

      bCtx.fillStyle = roll > 0.65 ? '#e4e4e4' : '#b8b8b8';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    } else {
      cCtx.fillStyle = `#${deepTone.getHexString()}`;
      cCtx.globalAlpha = 0.35;
      cCtx.beginPath();
      cCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      cCtx.fill();
    }
  }
  cCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

function createCandyStripeTexture(stripeHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const isCream = stripeHex.toUpperCase() === '#EFE6D2';
  const primary = isCream ? '#D4A94F' : stripeHex;
  const secondary = '#EFE6D2';

  ctx.fillStyle = secondary;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = primary;
  ctx.lineWidth = 28;
  for (let offset = -size; offset < size * 2; offset += 64) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + size, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createSnowDotTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPaintedMaterial(
  colorHex: string,
  finish: OrnamentFinish,
  disposables: Array<{ dispose: () => void }>
): THREE.MeshPhysicalMaterial {
  if (finish === 'glitter') {
    const tex = createGlitterTextures(colorHex);
    disposables.push(tex.map, tex.roughnessMap, tex.bumpMap);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.72,
      metalness: 0.42,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });
    disposables.push(mat);
    return mat;
  }

  if (finish === 'matte') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.88,
      metalness: 0.03,
      clearcoat: 0.0,
    });
    disposables.push(mat);
    return mat;
  }

  // Shiny
  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.12,
    metalness: 0.24,
    clearcoat: 0.94,
    clearcoatRoughness: 0.07,
  });
  disposables.push(mat);
  return mat;
}

function addCapAndRibbon(
  parent: THREE.Group,
  topY: number,
  ribbonColorHex: string,
  disposables: Array<{ dispose: () => void }>
) {
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a94f,
    metalness: 0.92,
    roughness: 0.18,
    clearcoat: 0.35,
  });
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: ribbonColorHex,
    roughness: 0.45,
    metalness: ribbonColorHex.toUpperCase() === '#D4A94F' ? 0.65 : 0.12,
    clearcoat: 0.22,
  });
  disposables.push(goldMat, ribbonMat);

  // Casquillo dorado
  const capGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.05, 16);
  const capMesh = new THREE.Mesh(capGeo, goldMat);
  capMesh.position.y = topY + 0.018;
  parent.add(capMesh);

  const capRingGeo = new THREE.TorusGeometry(0.04, 0.008, 8, 18);
  const capRing = new THREE.Mesh(capRingGeo, goldMat);
  capRing.rotation.x = Math.PI / 2;
  capRing.position.y = topY - 0.004;
  parent.add(capRing);

  const eyeGeo = new THREE.TorusGeometry(0.018, 0.005, 8, 16);
  const eyeMesh = new THREE.Mesh(eyeGeo, goldMat);
  eyeMesh.position.y = topY + 0.052;
  parent.add(eyeMesh);

  // Lazo superior pequeño + moño
  const loopGeo = new THREE.TorusGeometry(0.042, 0.007, 8, 20);
  const hangLoop = new THREE.Mesh(loopGeo, ribbonMat);
  hangLoop.position.y = topY + 0.092;
  hangLoop.scale.set(0.7, 1.15, 1);
  parent.add(hangLoop);

  const bowLoopGeo = new THREE.TorusGeometry(0.032, 0.0085, 8, 16);
  const bowL = new THREE.Mesh(bowLoopGeo, ribbonMat);
  bowL.position.set(-0.032, topY + 0.054, 0.014);
  bowL.rotation.set(0.2, 0.25, 0.45);
  parent.add(bowL);

  const bowR = new THREE.Mesh(bowLoopGeo, ribbonMat);
  bowR.position.set(0.032, topY + 0.054, 0.014);
  bowR.rotation.set(0.2, -0.25, -0.45);
  parent.add(bowR);

  const knotGeo = new THREE.SphereGeometry(0.014, 10, 10);
  const knot = new THREE.Mesh(knotGeo, ribbonMat);
  knot.position.set(0, topY + 0.052, 0.016);
  parent.add(knot);

  const tailGeo = new THREE.BoxGeometry(0.012, 0.048, 0.005);
  const tailL = new THREE.Mesh(tailGeo, ribbonMat);
  tailL.position.set(-0.016, topY + 0.025, 0.02);
  tailL.rotation.z = -0.35;
  parent.add(tailL);

  const tailR = new THREE.Mesh(tailGeo, ribbonMat);
  tailR.position.set(0.016, topY + 0.025, 0.02);
  tailR.rotation.z = 0.35;
  parent.add(tailR);

  disposables.push(capGeo, capRingGeo, eyeGeo, loopGeo, bowLoopGeo, knotGeo, tailGeo);
}

export function buildCustomOrnament3D(config: OrnamentBuildConfig): BuiltOrnament3D {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  let snowGeo: THREE.BufferGeometry | null = null;
  let snowSeeds: Float32Array | null = null;
  const globeRadius = 0.135;

  if (config.type === 'bauble') {
    const mat = createPaintedMaterial(config.color, config.finish, disposables);
    const sphereGeo = new THREE.SphereGeometry(0.145, 28, 24);
    const sphere = new THREE.Mesh(sphereGeo, mat);
    sphere.castShadow = true;
    root.add(sphere);
    disposables.push(sphereGeo);

    addCapAndRibbon(root, 0.142, config.ribbonColor, disposables);
  } else if (config.type === 'snow_globe') {
    // Base pintada en el color elegido con filo dorado
    const baseMat = new THREE.MeshPhysicalMaterial({
      color: config.color,
      roughness: 0.34,
      metalness: 0.18,
      clearcoat: 0.45,
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4a94f,
      metalness: 0.9,
      roughness: 0.2,
    });
    const baseGeo = new THREE.CylinderGeometry(0.095, 0.118, 0.072, 24);
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.118;
    baseMesh.castShadow = true;
    root.add(baseMesh);

    const rimGeo = new THREE.TorusGeometry(0.097, 0.008, 8, 24);
    const rimMesh = new THREE.Mesh(rimGeo, goldMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = -0.084;
    root.add(rimMesh);

    // Interior: suelo nevado, mini abeto y estrella dorada
    const snowFloorGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.024, 20);
    const snowFloorMat = new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.85 });
    const snowFloor = new THREE.Mesh(snowFloorGeo, snowFloorMat);
    snowFloor.position.y = -0.072;
    root.add(snowFloor);

    const miniTreeMat = new THREE.MeshStandardMaterial({ color: 0x1f5b3f, roughness: 0.85 });
    const miniCluster1Geo = new THREE.IcosahedronGeometry(0.048, 1);
    const miniCluster1 = new THREE.Mesh(miniCluster1Geo, miniTreeMat);
    miniCluster1.scale.set(1, 0.95, 1);
    miniCluster1.position.y = -0.025;
    root.add(miniCluster1);

    const miniCluster2Geo = new THREE.IcosahedronGeometry(0.036, 1);
    const miniCluster2 = new THREE.Mesh(miniCluster2Geo, miniTreeMat);
    miniCluster2.position.y = 0.015;
    root.add(miniCluster2);

    const miniStarGeo = new THREE.OctahedronGeometry(0.016, 0);
    const miniStar = new THREE.Mesh(miniStarGeo, goldMat);
    miniStar.position.y = 0.056;
    root.add(miniStar);

    // Nieve cayendo dentro de la esfera
    const flakeCount = 46;
    const positions = new Float32Array(flakeCount * 3);
    snowSeeds = new Float32Array(flakeCount);
    for (let i = 0; i < flakeCount; i++) {
      const r = Math.random() * (globeRadius * 0.68);
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.35) * globeRadius * 1.1;
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(theta) * r;
      snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const snowTex = createSnowDotTexture();
    const snowPtsMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: snowTex,
      size: 0.019,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const snowPts = new THREE.Points(snowGeo, snowPtsMat);
    snowPts.position.y = 0.008;
    root.add(snowPts);

    // Esfera de cristal
    const glassGeo = new THREE.SphereGeometry(globeRadius, 28, 24);
    const glassMat = config.isSoftwareGl
      ? new THREE.MeshPhysicalMaterial({
          color: 0xdff0ff,
          transparent: true,
          opacity: 0.34,
          roughness: 0.08,
          metalness: 0.08,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transmission: 0.9,
          transparent: true,
          opacity: 1,
          roughness: 0.06,
          ior: 1.48,
          thickness: 0.24,
          depthWrite: false,
        });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.position.y = 0.01;
    root.add(glassMesh);

    addCapAndRibbon(root, globeRadius + 0.008, config.ribbonColor, disposables);
    disposables.push(
      baseMat,
      goldMat,
      baseGeo,
      rimGeo,
      snowFloorGeo,
      snowFloorMat,
      miniTreeMat,
      miniCluster1Geo,
      miniCluster2Geo,
      miniStarGeo,
      snowGeo,
      snowTex,
      snowPtsMat,
      glassGeo,
      glassMat
    );
  } else {
    // Formas: estrella, bastón de caramelo o corazón
    let topAttachY = 0.14;
    if (config.shape === 'star') {
      const starShape = new THREE.Shape();
      const outer = 0.155;
      const inner = 0.068;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / 5 + Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) starShape.moveTo(x, y);
        else starShape.lineTo(x, y);
      }
      starShape.closePath();

      const starGeo = new THREE.ExtrudeGeometry(starShape, {
        depth: 0.042,
        bevelEnabled: true,
        bevelThickness: 0.016,
        bevelSize: 0.014,
        bevelSegments: 2,
      });
      starGeo.center();
      const mat = createPaintedMaterial(config.color, 'shiny', disposables);
      const starMesh = new THREE.Mesh(starGeo, mat);
      starMesh.castShadow = true;
      root.add(starMesh);
      disposables.push(starGeo);
      topAttachY = 0.138;
    } else if (config.shape === 'heart') {
      const h = new THREE.Shape();
      h.moveTo(0, 0.055);
      h.bezierCurveTo(0, 0.055, -0.025, 0.125, -0.088, 0.125);
      h.bezierCurveTo(-0.158, 0.125, -0.158, 0.032, -0.158, 0.032);
      h.bezierCurveTo(-0.158, -0.035, -0.095, -0.098, 0, -0.155);
      h.bezierCurveTo(0.095, -0.098, 0.158, -0.035, 0.158, 0.032);
      h.bezierCurveTo(0.158, 0.032, 0.158, 0.125, 0.088, 0.125);
      h.bezierCurveTo(0.025, 0.125, 0, 0.055, 0, 0.055);

      const heartGeo = new THREE.ExtrudeGeometry(h, {
        depth: 0.048,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 3,
      });
      heartGeo.center();
      const mat = createPaintedMaterial(config.color, 'shiny', disposables);
      const heartMesh = new THREE.Mesh(heartGeo, mat);
      heartMesh.castShadow = true;
      root.add(heartMesh);
      disposables.push(heartGeo);
      topAttachY = 0.095;
    } else {
      // Bastón de caramelo (candy_cane)
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.025, -0.145, 0),
        new THREE.Vector3(-0.025, 0.055, 0),
        new THREE.Vector3(-0.006, 0.125, 0),
        new THREE.Vector3(0.048, 0.135, 0),
        new THREE.Vector3(0.085, 0.088, 0),
        new THREE.Vector3(0.082, 0.038, 0),
      ]);
      const caneGeo = new THREE.TubeGeometry(curve, 36, 0.026, 14, false);
      const stripeTex = createCandyStripeTexture(config.color);
      const caneMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: stripeTex,
        roughness: 0.18,
        metalness: 0.08,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
      });
      const caneMesh = new THREE.Mesh(caneGeo, caneMat);
      caneMesh.castShadow = true;
      root.add(caneMesh);

      // Tapa redondeada en extremos del bastón
      const endGeo = new THREE.SphereGeometry(0.026, 12, 12);
      const end1 = new THREE.Mesh(endGeo, caneMat);
      end1.position.set(-0.025, -0.145, 0);
      root.add(end1);
      const end2 = new THREE.Mesh(endGeo, caneMat);
      end2.position.set(0.082, 0.038, 0);
      root.add(end2);

      disposables.push(caneGeo, stripeTex, caneMat, endGeo);
      topAttachY = 0.148;
    }

    addCapAndRibbon(root, topAttachY, config.ribbonColor, disposables);
  }

  return {
    group: root,
    update: (dt: number, elapsed: number, reduceMotion: boolean) => {
      if (snowGeo && snowSeeds && !reduceMotion) {
        const pos = snowGeo.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const count = snowSeeds.length;
        for (let i = 0; i < count; i++) {
          const idx = i * 3;
          arr[idx + 1] -= dt * 0.055;
          arr[idx] += Math.sin(elapsed * 2.4 + snowSeeds[i]) * dt * 0.015;
          if (arr[idx + 1] < -0.055) {
            const r = Math.random() * (globeRadius * 0.65);
            const a = Math.random() * Math.PI * 2;
            arr[idx] = Math.cos(a) * r;
            arr[idx + 1] = globeRadius * 0.72;
            arr[idx + 2] = Math.sin(a) * r;
          }
        }
        pos.needsUpdate = true;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
