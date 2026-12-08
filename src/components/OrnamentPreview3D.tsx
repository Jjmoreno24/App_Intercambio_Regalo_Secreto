import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrnamentColorHex, OrnamentFinish, OrnamentShape, OrnamentType } from '../shared/types';
import { buildCustomOrnament3D, type BuiltOrnament3D } from '../scene/ornamentBuilder';

interface OrnamentPreview3DProps {
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  reduceMotion: boolean;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function OrnamentPreview3D({
  type,
  color,
  finish,
  ribbonColor,
  shape,
  reduceMotion,
}: OrnamentPreview3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;

  const builtRef = useRef<BuiltOrnament3D | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const isSoftwareRef = useRef<boolean>(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    isSoftwareRef.current = isSoftwareGl;
    const width = container.clientWidth || 280;
    const height = container.clientHeight || 168;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 20);
    camera.position.set(0, 0.04, 0.72);
    camera.lookAt(0, 0.01, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xffe6ba, 2.2);
    key.position.set(1.8, 2.2, 2.4);
    scene.add(key);

    const fill = new THREE.HemisphereLight(0x7ca2db, 0x0a1326, 0.9);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xf6d98a, 1.1);
    rim.position.set(-2.0, 1.2, -1.5);
    scene.add(rim);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      const elapsed = now * 0.001;

      if (builtRef.current) {
        builtRef.current.update(dt, elapsed, reduceMotionRef.current);
        if (!reduceMotionRef.current) {
          builtRef.current.group.rotation.y += dt * 0.85;
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 90);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 280;
      const h = container.clientHeight || 168;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      if (builtRef.current) {
        scene.remove(builtRef.current.group);
        builtRef.current.dispose();
        builtRef.current = null;
      }
      envTexture.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (builtRef.current) {
      scene.remove(builtRef.current.group);
      builtRef.current.dispose();
      builtRef.current = null;
    }
    const built = buildCustomOrnament3D({
      type,
      color,
      finish,
      ribbonColor,
      shape,
      isSoftwareGl: isSoftwareRef.current,
    });
    built.group.position.set(0, -0.02, 0);
    scene.add(built.group);
    builtRef.current = built;
  }, [type, color, finish, ribbonColor, shape]);

  return (
    <div
      ref={mountRef}
      data-testid="ornament-preview-3d"
      aria-label="Vista previa 3D giratoria del adorno"
      className="h-40 w-full rounded-xl border border-[#D4A94F]/30 bg-[radial-gradient(circle_at_center,#142347_0%,#080F20_100%)]"
    />
  );
}
