import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import gsap from 'gsap';
import { TREE_ORNAMENT_SLOTS } from '../shared/logic';
import type { OrnamentSlot, PublicParticipant, TreeOrnament } from '../shared/types';
import {
  buildChristmasTree,
  buildEnvelopeGroup,
  buildHeroRevealRig,
  buildParticipantVisuals,
  createNameplateSprite,
  createRadialParticleTexture,
  createSoftShadowTexture,
  type GiftVisualHandle,
} from './christmasTreeBuilder';
import { buildCustomOrnament3D, type BuiltOrnament3D } from './ornamentBuilder';

export interface ChristmasStageHandle {
  playEnvelopeChoreography: (participantId: string, onFlashPeak?: () => void) => void;
  playRevealChoreography: (onOpened?: () => void) => void;
  focusTreeOverview: () => void;
  focusFrontForDecoration: () => void;
  captureTreeSnapshot: () => Promise<string | null>;
}

interface ChristmasStageProps {
  participants: PublicParticipant[];
  ornaments: TreeOrnament[];
  reduceMotion: boolean;
  placementMode: boolean;
  editingOrnamentId?: string | null;
  onSelectSlot?: (slot: OrnamentSlot) => void;
  onSelectOrnament?: (ornament: TreeOrnament) => void;
  onSceneReady?: () => void;
}

interface ConfettiPiece {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface PlacedOrnamentHandle {
  ornament: TreeOrnament;
  built: BuiltOrnament3D;
  root: THREE.Group;
  signature: string;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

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

const ChristmasStage = forwardRef<ChristmasStageHandle, ChristmasStageProps>(
  (
    {
      participants,
      ornaments,
      reduceMotion,
      placementMode,
      editingOrnamentId,
      onSelectSlot,
      onSelectOrnament,
      onSceneReady,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const participantsRef = useRef(participants);
    const ornamentsRef = useRef(ornaments);
    const reduceMotionRef = useRef(reduceMotion);
    const placementModeRef = useRef(placementMode);
    const editingOrnamentIdRef = useRef(editingOrnamentId);
    const onSelectSlotRef = useRef(onSelectSlot);
    const onSelectOrnamentRef = useRef(onSelectOrnament);
    const onSceneReadyRef = useRef(onSceneReady);

    participantsRef.current = participants;
    ornamentsRef.current = ornaments;
    reduceMotionRef.current = reduceMotion;
    placementModeRef.current = placementMode;
    editingOrnamentIdRef.current = editingOrnamentId;
    onSelectSlotRef.current = onSelectSlot;
    onSelectOrnamentRef.current = onSelectOrnament;
    onSceneReadyRef.current = onSceneReady;

    const actionsRef = useRef<ChristmasStageHandle | null>(null);
    const syncParticipantsRef = useRef<((list: PublicParticipant[]) => void) | null>(null);
    const syncOrnamentsRef = useRef<((list: TreeOrnament[], showSlots: boolean, editId?: string | null) => void) | null>(null);

    useImperativeHandle(ref, () => ({
      playEnvelopeChoreography: (participantId, onFlashPeak) => {
        actionsRef.current?.playEnvelopeChoreography(participantId, onFlashPeak);
      },
      playRevealChoreography: (onOpened) => {
        actionsRef.current?.playRevealChoreography(onOpened);
      },
      focusTreeOverview: () => {
        actionsRef.current?.focusTreeOverview();
      },
      focusFrontForDecoration: () => {
        actionsRef.current?.focusFrontForDecoration();
      },
      captureTreeSnapshot: async () => {
        if (!actionsRef.current) return null;
        return actionsRef.current.captureTreeSnapshot();
      },
    }));

    useEffect(() => {
      syncParticipantsRef.current?.(participants);
    }, [participants]);

    useEffect(() => {
      syncOrnamentsRef.current?.(ornaments, placementMode, editingOrnamentId);
    }, [ornaments, placementMode, editingOrnamentId]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x060b18);
      scene.fog = new THREE.FogExp2(0x060b18, 0.048);

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 80);
      camera.position.set(0, 3.35, 9.6);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
        preserveDrawingBuffer: isSoftwareGl,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

      // Entorno PBR para reflejos metálicos dorados y esferas brillantes
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envTexture;
      roomEnv.dispose();
      pmrem.dispose();

      // Iluminación de tres puntos + luz cálida interior sutil del abeto
      const keyLight = new THREE.DirectionalLight(0xffe4b5, 2.25);
      keyLight.position.set(5.5, 9.5, 6.5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -7;
      keyLight.shadow.camera.right = 7;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -7;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const fillLight = new THREE.HemisphereLight(0x5276b0, 0x0a1326, 0.98);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight(0x9ac2ff, 1.35);
      rimLight.position.set(-5, 6, -6.5);
      scene.add(rimLight);

      const treeWarmLight = new THREE.PointLight(0xffb84d, 2.1, 7.5, 1.8);
      treeWarmLight.position.set(0, 2.55, 0.25);
      scene.add(treeWarmLight);

      // Controles orbitales: arrastre para girar, rueda o pellizco en móvil con límites min/max
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 2.35, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.enableRotate = true;
      controls.enableZoom = true;
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_ROTATE,
      };
      controls.minDistance = 4.4;
      controls.maxDistance = 13.8;
      controls.minPolarAngle = 0.36;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.autoRotate = !isSoftwareGl && !reduceMotionRef.current;
      controls.autoRotateSpeed = 0.34;

      let cameraLockedByTween = false;
      const onControlStart = () => {
        cameraLockedByTween = false;
        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
      };
      controls.addEventListener('start', onControlStart);

      // Árbol esculpido + pedestal dorado + estrella + luces multicolores + nieve
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const shadowTex = createSoftShadowTexture();
      const treeBuild = buildChristmasTree(maxAniso, shadowTex);
      scene.add(treeBuild.group);

      const particleTex = createRadialParticleTexture();

      // Cúpula estrellada nocturna (calidad completa en GPU)
      const starFieldCount = isSoftwareGl ? 160 : 320;
      const starPositions = new Float32Array(starFieldCount * 3);
      for (let i = 0; i < starFieldCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.44;
        const dist = 24 + Math.random() * 14;
        starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * dist;
        starPositions[i * 3 + 1] = Math.cos(phi) * dist + 1.5;
        starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * dist;
      }
      const starFieldGeo = new THREE.BufferGeometry();
      starFieldGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      const starFieldMat = new THREE.PointsMaterial({
        color: 0xf6d98a,
        map: particleTex,
        size: 0.22,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const starField = new THREE.Points(starFieldGeo, starFieldMat);
      scene.add(starField);

      // Nieve cayendo con leve balanceo lateral (calidad completa en GPU)
      const snowCount = isSoftwareGl ? 240 : 680;
      const snowPositions = new Float32Array(snowCount * 3);
      const snowSeeds = new Float32Array(snowCount);
      for (let i = 0; i < snowCount; i++) {
        snowPositions[i * 3] = (Math.random() - 0.5) * 20;
        snowPositions[i * 3 + 1] = Math.random() * 11;
        snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 20;
        snowSeeds[i] = Math.random() * Math.PI * 2;
      }
      const snowGeo = new THREE.BufferGeometry();
      snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
      const snowMat = new THREE.PointsMaterial({
        color: 0xf8f5ee,
        map: particleTex,
        size: 0.16,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const snowPoints = new THREE.Points(snowGeo, snowMat);
      scene.add(snowPoints);

      // Grupos de regalos, adornos personalizados y marcadores de colocación
      const giftsRoot = new THREE.Group();
      const customOrnamentsRoot = new THREE.Group();
      const slotMarkersRoot = new THREE.Group();
      scene.add(giftsRoot);
      scene.add(customOrnamentsRoot);
      scene.add(slotMarkersRoot);

      const giftHandles = new Map<string, GiftVisualHandle>();
      const placedOrnaments = new Map<string, PlacedOrnamentHandle>();
      const slotMarkers: THREE.Group[] = [];

      const heroReveal = buildHeroRevealRig();
      scene.add(heroReveal.root);

      // Marcadores visuales para elegir dónde colgar el adorno
      const markerRingGeo = new THREE.TorusGeometry(0.095, 0.016, 10, 24);
      const markerCoreGeo = new THREE.SphereGeometry(0.052, 14, 12);
      const markerHitGeo = new THREE.SphereGeometry(0.24, 10, 10);
      const markerRingMat = new THREE.MeshStandardMaterial({
        color: 0xf6d98a,
        emissive: 0xd4a94f,
        emissiveIntensity: 1.1,
        roughness: 0.22,
      });
      const markerCoreMat = new THREE.MeshStandardMaterial({
        color: 0xefe6d2,
        emissive: 0xf6d98a,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.95,
      });
      const markerHitMat = new THREE.MeshBasicMaterial({ visible: false });

      TREE_ORNAMENT_SLOTS.forEach((slot) => {
        const markerGroup = new THREE.Group();
        markerGroup.position.set(slot.position.x, slot.position.y, slot.position.z);
        markerGroup.lookAt(slot.position.x * 2, slot.position.y, slot.position.z * 2);

        const ring = new THREE.Mesh(markerRingGeo, markerRingMat);
        markerGroup.add(ring);

        const core = new THREE.Mesh(markerCoreGeo, markerCoreMat);
        markerGroup.add(core);

        const hit = new THREE.Mesh(markerHitGeo, markerHitMat);
        hit.userData = { interactionKind: 'slot', slot };
        markerGroup.add(hit);

        markerGroup.userData = { slotId: slot.id };
        markerGroup.visible = false;
        slotMarkersRoot.add(markerGroup);
        slotMarkers.push(markerGroup);
      });

      // Estela dorada y confeti 3D
      const trailParticles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];
      const trailGeo = new THREE.SphereGeometry(0.036, 6, 6);
      const trailMat = new THREE.MeshBasicMaterial({
        color: 0xf6d98a,
        transparent: true,
        opacity: 0.9,
      });

      const confettiList: ConfettiPiece[] = [];
      const confettiGeo = new THREE.PlaneGeometry(0.11, 0.065);
      const confettiMats = [0xe5b84b, 0xc92a37, 0x1d6f42, 0xf8f5ee].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.35 })
      );

      // Post-procesado (bloom moderado para respetar detalle de agujas)
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      let bokehPass: BokehPass | null = null;

      if (!isSoftwareGl) {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.45, 0.84);
        composer.addPass(bloomPass);
        bokehPass = new BokehPass(scene, camera, {
          focus: 9.6,
          aperture: 0.00014,
          maxblur: 0.0028,
        });
        composer.addPass(bokehPass);
        renderer.compile(scene, camera);
      }

      // Sincronización de participantes -> regalos distribuidos 360° alrededor del árbol
      const syncParticipants = (list: PublicParticipant[]) => {
        const active = list.filter((p) => p.isParticipating);
        const activeIds = new Set(active.map((p) => p.id));

        for (const [id, handle] of giftHandles.entries()) {
          if (!activeIds.has(id)) {
            giftsRoot.remove(handle.giftGroup);
            giftHandles.delete(id);
          }
        }

        const total = Math.max(active.length, 1);
        active.forEach((p, idx) => {
          const angle = (idx / total) * Math.PI * 2 + 0.35;
          const ringRadius = total > 8 ? 3.15 + (idx % 2) * 0.85 : 3.25;
          const giftPos = new THREE.Vector3(Math.cos(angle) * ringRadius, 0, Math.sin(angle) * ringRadius);
          const giftRotY = Math.atan2(-giftPos.x, -giftPos.z) + Math.PI;

          const existing = giftHandles.get(p.id);
          if (!existing) {
            const handle = buildParticipantVisuals(
              p.id,
              p.name,
              p.color,
              p.isReady,
              giftPos,
              giftRotY,
              shadowTex
            );
            giftsRoot.add(handle.giftGroup);
            giftHandles.set(p.id, handle);
          } else {
            existing.basePosition.copy(giftPos);
            existing.baseRotationY = giftRotY;

            if (existing.isReady !== p.isReady) {
              existing.isReady = p.isReady;
              const baseCol = new THREE.Color(p.color);
              const targetCol = p.isReady ? baseCol : baseCol.lerp(new THREE.Color(0x475569), 0.45);
              existing.boxMaterial.color.copy(targetCol);
              existing.boxMaterial.roughness = p.isReady ? 0.34 : 0.78;
              existing.boxMaterial.metalness = p.isReady ? 0.18 : 0.05;
              existing.boxMaterial.clearcoat = p.isReady ? 0.4 : 0;
              existing.boxMaterial.emissive.setHex(p.isReady ? 0xe5b84b : 0x000000);
              existing.boxMaterial.emissiveIntensity = p.isReady ? 0.16 : 0;

              existing.ribbonMaterial.color.setHex(p.isReady ? 0xe5b84b : 0x9b8347);
              existing.ribbonMaterial.metalness = p.isReady ? 0.92 : 0.35;
              existing.ribbonMaterial.roughness = p.isReady ? 0.16 : 0.55;
              existing.ribbonMaterial.emissiveIntensity = p.isReady ? 0.22 : 0;

              const newSprite = createNameplateSprite(p.name, p.color, p.isReady);
              newSprite.position.copy(existing.nameSprite.position);
              existing.giftGroup.remove(existing.nameSprite);
              existing.nameSprite.material.map?.dispose();
              existing.nameSprite.material.dispose();
              existing.nameSprite = newSprite;
              existing.giftGroup.add(newSprite);

              existing.currentScale = 0.65;
            }
          }
        });
      };

      const ornamentHitGeo = new THREE.SphereGeometry(0.24, 10, 10);
      const ornamentHitMat = new THREE.MeshBasicMaterial({ visible: false });

      const syncOrnaments = (list: TreeOrnament[], showSlots: boolean, editId?: string | null) => {
        const nextIds = new Set(list.map((o) => o.id));
        for (const [id, handle] of placedOrnaments.entries()) {
          if (!nextIds.has(id)) {
            customOrnamentsRoot.remove(handle.root);
            handle.built.dispose();
            placedOrnaments.delete(id);
          }
        }

        const occupiedSlotIds = new Set<string>();
        list.forEach((o) => {
          if (o.id !== editId) {
            occupiedSlotIds.add(o.slotId);
          }
          const sig = `${o.type}|${o.color}|${o.finish}|${o.ribbonColor}|${o.shape}|${o.slotId}`;
          const existing = placedOrnaments.get(o.id);
          if (existing && existing.signature === sig) {
            existing.ornament = o;
            existing.root.userData.ornament = o;
            return;
          }
          if (existing) {
            customOrnamentsRoot.remove(existing.root);
            existing.built.dispose();
            placedOrnaments.delete(o.id);
          }

          const built = buildCustomOrnament3D({
            type: o.type,
            color: o.color,
            finish: o.finish,
            ribbonColor: o.ribbonColor,
            shape: o.shape,
            isSoftwareGl,
          });
          const slotPos = TREE_ORNAMENT_SLOTS.find((s) => s.id === o.slotId)?.position || o.position;
          const root = new THREE.Group();
          root.position.set(slotPos.x, slotPos.y, slotPos.z);
          // Orientar adorno ligeramente hacia afuera desde el tronco para que se asiente sobre las ramas
          root.lookAt(slotPos.x * 2, slotPos.y, slotPos.z * 2);
          built.group.scale.setScalar(1.18);
          root.add(built.group);

          const hitProxy = new THREE.Mesh(ornamentHitGeo, ornamentHitMat);
          hitProxy.userData = { interactionKind: 'ornament', ornamentId: o.id };
          root.add(hitProxy);
          root.userData = { ornament: o };

          customOrnamentsRoot.add(root);
          placedOrnaments.set(o.id, { ornament: o, built, root, signature: sig });
        });

        slotMarkers.forEach((marker) => {
          const slotId = marker.userData.slotId as string;
          marker.visible = showSlots && !occupiedSlotIds.has(slotId);
        });
      };

      syncParticipantsRef.current = syncParticipants;
      syncOrnamentsRef.current = syncOrnaments;
      syncParticipants(participantsRef.current);
      syncOrnaments(ornamentsRef.current, placementModeRef.current, editingOrnamentIdRef.current);

      // Raycasting para adornos y marcadores de colocación
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const collectInteractiveObjects = (): THREE.Object3D[] => {
        const targets: THREE.Object3D[] = [];
        if (placementModeRef.current) {
          slotMarkers.forEach((m) => {
            if (m.visible) targets.push(m);
          });
        } else {
          placedOrnaments.forEach((p) => targets.push(p.root));
        }
        return targets;
      };

      const updatePointerFromEvent = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const handlePointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };

      const handlePointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        updatePointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(collectInteractiveObjects(), true);
        renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      };

      const handlePointerUp = (e: PointerEvent) => {
        const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (moved > 9) return; // Fue arrastre orbital, no toque/clic

        updatePointerFromEvent(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(collectInteractiveObjects(), true);
        if (hits.length === 0) return;

        for (const hit of hits) {
          let curr: THREE.Object3D | null = hit.object;
          while (curr) {
            const kind = curr.userData?.interactionKind;
            if (kind === 'slot' && placementModeRef.current) {
              const slot = curr.userData.slot as OrnamentSlot;
              onSelectSlotRef.current?.(slot);
              return;
            }
            if (kind === 'ornament' && !placementModeRef.current) {
              const id = curr.userData.ornamentId as string;
              const match = placedOrnaments.get(id);
              if (match) {
                onSelectOrnamentRef.current?.(match.ornament);
                return;
              }
            }
            curr = curr.parent;
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      // Coreografías GSAP
      let activeEnvelope: THREE.Group | null = null;
      let flashIntensity = 0;

      const focusTreeOverview = () => {
        heroReveal.root.visible = false;
        cameraLockedByTween = true;
        const dur = reduceMotionRef.current ? 0.2 : 1.0;
        gsap.to(camera.position, {
          x: 0,
          y: 3.35,
          z: 9.6,
          duration: dur,
          ease: 'power3.out',
          onComplete: () => {
            cameraLockedByTween = false;
          },
        });
        gsap.to(controls.target, { x: 0, y: 2.35, z: 0, duration: dur, ease: 'power3.out' });
      };

      const focusFrontForDecoration = () => {
        heroReveal.root.visible = false;
        cameraLockedByTween = true;
        const dur = reduceMotionRef.current ? 0.15 : 0.85;
        gsap.to(camera.position, {
          x: 0.35,
          y: 3.05,
          z: 8.65,
          duration: dur,
          ease: 'power2.out',
          onComplete: () => {
            cameraLockedByTween = false;
          },
        });
        gsap.to(controls.target, { x: 0, y: 2.55, z: 0, duration: dur, ease: 'power2.out' });
      };

      const playEnvelopeChoreography = (participantId: string, onFlashPeak?: () => void) => {
        const handle = giftHandles.get(participantId);
        if (!handle) {
          onFlashPeak?.();
          return;
        }

        if (reduceMotionRef.current) {
          flashIntensity = 1.0;
          onFlashPeak?.();
          return;
        }

        if (activeEnvelope) {
          scene.remove(activeEnvelope);
          activeEnvelope = null;
        }

        const envelope = buildEnvelopeGroup();
        activeEnvelope = envelope;
        const startPos = camera.position.clone().add(new THREE.Vector3(0, -0.45, -2.1));
        const endPos = handle.basePosition.clone().add(new THREE.Vector3(0, 0.72, 0));
        const midPos = startPos.clone().lerp(endPos, 0.5).add(new THREE.Vector3(0.4, 1.55, 0.4));
        const curve = new THREE.QuadraticBezierCurve3(startPos, midPos, endPos);

        envelope.position.copy(startPos);
        envelope.scale.set(0.1, 0.1, 0.1);
        scene.add(envelope);

        cameraLockedByTween = true;
        const dirOut = handle.basePosition.clone().normalize();
        const camDest = handle.basePosition.clone().addScaledVector(dirOut, 3.0).add(new THREE.Vector3(0, 1.7, 0));
        gsap.to(camera.position, {
          x: camDest.x,
          y: camDest.y,
          z: camDest.z,
          duration: 1.55,
          ease: 'power2.inOut',
        });
        gsap.to(controls.target, {
          x: handle.basePosition.x,
          y: 0.75,
          z: handle.basePosition.z,
          duration: 1.4,
          ease: 'power2.inOut',
        });

        const progress = { t: 0 };
        const tl = gsap.timeline({
          onComplete: () => {
            if (activeEnvelope === envelope) {
              scene.remove(envelope);
              activeEnvelope = null;
            }
            window.setTimeout(() => {
              focusTreeOverview();
            }, 650);
          },
        });

        tl.to(envelope.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(1.7)' });
        tl.to(envelope.rotation, { x: -0.25, z: 0.14, duration: 0.25 }, '<');
        tl.to(progress, {
          t: 1,
          duration: 1.15,
          ease: 'power2.inOut',
          onUpdate: () => {
            const p = curve.getPoint(progress.t);
            envelope.position.copy(p);
            envelope.rotation.y += 0.08;
            envelope.rotation.z = Math.sin(progress.t * Math.PI * 3) * 0.22;
            const shrink = THREE.MathUtils.lerp(1, 0.42, Math.max(0, (progress.t - 0.55) / 0.45));
            envelope.scale.setScalar(shrink);

            if (Math.random() < 0.72 && trailParticles.length < 70) {
              const sparkle = new THREE.Mesh(trailGeo, trailMat);
              sparkle.position.copy(p).add(
                new THREE.Vector3((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.16)
              );
              scene.add(sparkle);
              trailParticles.push({
                mesh: sparkle,
                vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4),
                life: 0.75,
              });
            }
          },
        });

        tl.to(handle.lidGroup.rotation, { x: -1.15, duration: 0.32, ease: 'back.out(1.8)' }, '-=0.45');
        tl.to(handle.lidGroup.rotation, {
          x: 0,
          duration: 0.26,
          ease: 'power3.in',
          onStart: () => {
            envelope.visible = false;
          },
          onComplete: () => {
            flashIntensity = 1.0;
            onFlashPeak?.();
          },
        });
      };

      const spawnConfettiBurst = (origin: THREE.Vector3) => {
        const count = isSoftwareGl ? 40 : 90;
        for (let i = 0; i < count; i++) {
          const mat = confettiMats[i % confettiMats.length];
          const piece = new THREE.Mesh(confettiGeo, mat);
          piece.position.copy(origin);
          scene.add(piece);
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.6 + Math.random() * 3.4;
          confettiList.push({
            mesh: piece,
            vel: new THREE.Vector3(Math.cos(angle) * speed, 3.6 + Math.random() * 3.8, Math.sin(angle) * speed),
            rotVel: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
            life: 3.4 + Math.random() * 1.2,
          });
        }
      };

      const playRevealChoreography = (onOpened?: () => void) => {
        if (reduceMotionRef.current) {
          onOpened?.();
          return;
        }

        heroReveal.root.visible = true;
        heroReveal.root.position.set(0, 0, 4.4);
        heroReveal.lidGroup.rotation.set(0, 0, 0);
        heroReveal.letterMesh.position.set(0, 0.7, 0);
        heroReveal.letterMesh.scale.set(0.1, 0.1, 0.1);
        (heroReveal.beamMesh.material as THREE.MeshBasicMaterial).opacity = 0;

        cameraLockedByTween = true;
        gsap.to(camera.position, { x: 0, y: 2.35, z: 7.75, duration: 0.75, ease: 'power2.out' });
        gsap.to(controls.target, { x: 0, y: 1.15, z: 4.4, duration: 0.75, ease: 'power2.out' });

        const shake = { amp: 0 };
        const tl = gsap.timeline();
        tl.to(shake, {
          amp: 0.12,
          duration: 1.15,
          ease: 'power2.in',
          onUpdate: () => {
            heroReveal.boxGroup.position.x = Math.sin(performance.now() * 0.065) * shake.amp;
            heroReveal.boxGroup.rotation.z = Math.cos(performance.now() * 0.07) * shake.amp * 0.85;
          },
          onComplete: () => {
            heroReveal.boxGroup.position.x = 0;
            heroReveal.boxGroup.rotation.z = 0;
          },
        });

        tl.to(heroReveal.lidGroup.rotation, {
          x: -1.85,
          duration: 0.45,
          ease: 'back.out(1.9)',
          onStart: () => {
            flashIntensity = 1.2;
            spawnConfettiBurst(new THREE.Vector3(0, 1.15, 4.4));
          },
        });
        tl.to(
          heroReveal.beamMesh.material,
          { opacity: 0.36, duration: 0.4, ease: 'power2.out' },
          '<'
        );

        tl.to(heroReveal.letterMesh.position, { y: 2.1, duration: 0.85, ease: 'power3.out' }, '-=0.2');
        tl.to(heroReveal.letterMesh.scale, { x: 1.15, y: 1.15, z: 1, duration: 0.8, ease: 'back.out(1.4)' }, '<');
        tl.to(heroReveal.letterMesh.rotation, { y: Math.PI * 2, duration: 0.85, ease: 'power2.out' }, '<');
        tl.add(() => {
          onOpened?.();
        }, '-=0.15');
      };

      const captureTreeSnapshot = async (): Promise<string | null> => {
        if (disposed) return null;

        const prevCamPos = camera.position.clone();
        const prevTarget = controls.target.clone();
        const prevAutoRotate = controls.autoRotate;
        const prevHeroVisible = heroReveal.root.visible;
        const prevMarkerVis = slotMarkers.map((m) => m.visible);
        const prevGiftScales = Array.from(giftHandles.values()).map((h) => ({
          handle: h,
          scale: h.giftGroup.scale.x,
        }));

        try {
          heroReveal.root.visible = false;
          slotMarkers.forEach((m) => {
            m.visible = false;
          });
          prevGiftScales.forEach(({ handle }) => {
            handle.giftGroup.scale.setScalar(1);
          });
          controls.autoRotate = false;
          camera.position.set(0, 3.85, 12.2);
          controls.target.set(0, 2.05, 0);
          camera.lookAt(controls.target);
          camera.updateMatrixWorld();
          controls.update();

          if (bokehPass) {
            (bokehPass.uniforms as Record<string, { value: number }>)['focus'].value =
              camera.position.distanceTo(controls.target);
          }
          if (composer && !isSoftwareGl) {
            composer.render();
          } else {
            renderer.render(scene, camera);
          }

          return renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        } finally {
          camera.position.copy(prevCamPos);
          controls.target.copy(prevTarget);
          camera.lookAt(controls.target);
          camera.updateMatrixWorld();
          controls.autoRotate = prevAutoRotate;
          heroReveal.root.visible = prevHeroVisible;
          slotMarkers.forEach((m, i) => {
            m.visible = prevMarkerVis[i];
          });
          prevGiftScales.forEach(({ handle, scale }) => {
            handle.giftGroup.scale.setScalar(scale);
          });
          controls.update();

          if (bokehPass) {
            (bokehPass.uniforms as Record<string, { value: number }>)['focus'].value =
              camera.position.distanceTo(controls.target);
          }
          if (composer && !isSoftwareGl) {
            composer.render();
          } else {
            renderer.render(scene, camera);
          }
        }
      };

      actionsRef.current = {
        playEnvelopeChoreography,
        playRevealChoreography,
        focusTreeOverview,
        focusFrontForDecoration,
        captureTreeSnapshot,
      };

      // Loop principal respetando Software WebGL (afterDraw 80ms)
      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        const elapsed = now * 0.001;

        controls.autoRotate =
          !isSoftwareGl && !reduceMotionRef.current && !cameraLockedByTween && !placementModeRef.current;
        controls.update();

        // Estrella dorada y aro halo en la punta
        if (!reduceMotionRef.current) {
          treeBuild.starGroup.rotation.y = elapsed * 0.42;
          treeBuild.starGroup.position.y = 5.26 + Math.sin(elapsed * 1.4) * 0.03;
          treeBuild.haloMesh.rotation.x = Math.sin(elapsed * 0.8) * 0.16;
        }

        // Luces navideñas multicolores desincronizadas
        for (let i = 0; i < treeBuild.fairyLights.length; i++) {
          const fl = treeBuild.fairyLights[i];
          const mat = fl.mesh.material as THREE.MeshStandardMaterial;
          const wave = 0.65 + 0.35 * Math.sin(elapsed * fl.speed + fl.phaseOffset);
          mat.emissiveIntensity = reduceMotionRef.current ? 0.9 : fl.baseIntensity * wave;
        }

        treeWarmLight.intensity = reduceMotionRef.current ? 2.1 : 2.1 + Math.sin(elapsed * 1.8) * 0.25;

        // Nieve dentro de bolas de nieve y balanceo sutil de adornos colocados
        for (const placed of placedOrnaments.values()) {
          placed.built.update(dt, elapsed, reduceMotionRef.current);
          if (!reduceMotionRef.current) {
            placed.built.group.rotation.z = Math.sin(elapsed * 1.4 + placed.root.position.x) * 0.04;
          } else {
            placed.built.group.rotation.z = 0;
          }
        }

        // Pulso sutil de los marcadores de colocación
        if (placementModeRef.current) {
          const pulse = reduceMotionRef.current ? 1 : 0.92 + Math.sin(elapsed * 4.5) * 0.12;
          for (const m of slotMarkers) {
            if (m.visible) {
              m.scale.setScalar(pulse);
            }
          }
        }

        // Nieve cayendo
        if (!reduceMotionRef.current) {
          const posAttr = snowGeo.attributes.position as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          for (let i = 0; i < snowCount; i++) {
            const idx = i * 3;
            arr[idx + 1] -= dt * (0.72 + (i % 5) * 0.12);
            arr[idx] += Math.sin(elapsed * 0.9 + snowSeeds[i]) * dt * 0.25;
            if (arr[idx + 1] < 0.05) {
              arr[idx + 1] = 10.5;
              arr[idx] = (Math.random() - 0.5) * 20;
            }
          }
          posAttr.needsUpdate = true;
        }

        // Regalos: entrada elástica 0 -> 1 y balanceo suave en estado Listo
        for (const handle of giftHandles.values()) {
          if (handle.currentScale < 0.999) {
            const age = (now - handle.spawnTime) * 0.001;
            const spring = reduceMotionRef.current
              ? 1
              : THREE.MathUtils.clamp(1 - Math.exp(-age * 6.5) * Math.cos(age * 11), 0.01, 1.08);
            handle.currentScale = THREE.MathUtils.damp(handle.currentScale, handle.targetScale * spring, 10, dt);
            if (Math.abs(1 - handle.currentScale) < 0.008 && age > 0.4) {
              handle.currentScale = 1;
            }
            handle.giftGroup.scale.setScalar(handle.currentScale);
          }

          if (handle.isReady && !reduceMotionRef.current) {
            const phase = handle.basePosition.x * 0.9 + handle.basePosition.z * 0.7;
            handle.giftGroup.position.y = Math.sin(elapsed * 1.8 + phase) * 0.032;
            handle.giftGroup.rotation.y = handle.baseRotationY + Math.sin(elapsed * 1.1 + phase) * 0.04;
          } else {
            handle.giftGroup.position.y = 0;
            handle.giftGroup.rotation.y = handle.baseRotationY;
          }
        }

        for (let i = trailParticles.length - 1; i >= 0; i--) {
          const tp = trailParticles[i];
          tp.life -= dt;
          if (tp.life <= 0) {
            scene.remove(tp.mesh);
            trailParticles.splice(i, 1);
          } else {
            tp.mesh.position.addScaledVector(tp.vel, dt);
            tp.mesh.scale.setScalar(Math.max(0.05, tp.life * 1.2));
          }
        }

        for (let i = confettiList.length - 1; i >= 0; i--) {
          const cf = confettiList[i];
          cf.life -= dt;
          if (cf.life <= 0 || cf.mesh.position.y < 0.02) {
            scene.remove(cf.mesh);
            confettiList.splice(i, 1);
          } else {
            cf.vel.y -= 5.8 * dt;
            cf.vel.multiplyScalar(1 - 1.25 * dt);
            cf.mesh.position.addScaledVector(cf.vel, dt);
            cf.mesh.rotation.x += cf.rotVel.x * dt;
            cf.mesh.rotation.y += cf.rotVel.y * dt;
            cf.mesh.rotation.z += cf.rotVel.z * dt;
          }
        }

        if (flashIntensity > 0.001) {
          flashIntensity = THREE.MathUtils.damp(flashIntensity, 0, 4.5, dt);
          if (bloomPass) {
            bloomPass.strength = 0.28 + flashIntensity * 1.15;
          }
          treeWarmLight.intensity += flashIntensity * 3.5;
        } else if (bloomPass) {
          bloomPass.strength = 0.28;
        }

        if (bokehPass) {
          _vec3A.copy(camera.position);
          _vec3B.copy(controls.target);
          (bokehPass.uniforms as Record<string, { value: number }>)['focus'].value = _vec3A.distanceTo(_vec3B);
        }

        if (composer && !isSoftwareGl) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer?.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      onSceneReadyRef.current?.();
      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', handleResize);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
        treeBuild.disposables.forEach((d) => d.dispose());
        placedOrnaments.forEach((p) => p.built.dispose());
        markerRingGeo.dispose();
        markerCoreGeo.dispose();
        markerHitGeo.dispose();
        markerRingMat.dispose();
        markerCoreMat.dispose();
        markerHitMat.dispose();
        ornamentHitGeo.dispose();
        ornamentHitMat.dispose();
        particleTex.dispose();
        shadowTex.dispose();
        starFieldGeo.dispose();
        starFieldMat.dispose();
        snowGeo.dispose();
        snowMat.dispose();
        trailGeo.dispose();
        trailMat.dispose();
        confettiGeo.dispose();
        confettiMats.forEach((m) => m.dispose());
        envTexture.dispose();
        composer?.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div
        ref={mountRef}
        data-testid="christmas-3d-canvas"
        aria-label="Escena navideña interactiva en 3D con árbol de Navidad, regalos y adornos"
        className="absolute inset-0 h-full w-full"
      />
    );
  }
);

ChristmasStage.displayName = 'ChristmasStage';

export default ChristmasStage;
