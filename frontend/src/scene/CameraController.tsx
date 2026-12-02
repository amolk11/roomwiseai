import { useEffect, useRef } from 'react';
import {
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  computeCameraPresetPose,
  computeWallVisibility,
} from '../geometry/roomCutaway';
import {
  getOpeningInwardNormal,
  getOpeningWorldCenter,
  getWallInwardNormal,
} from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';

export function CameraController() {
  const size = useThree((s) => s.size);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const dimensions = useStudioStore((s) => s.project.dimensions);
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const ceilingOverride = useStudioStore((s) => s.ceilingOverride);
  const isTransforming = useStudioStore((s) => s.isTransforming);
  const cameraAction = useStudioStore((s) => s.cameraAction);
  const setWallVisibility = useStudioStore((s) => s.setWallVisibility);
  const setMetrics = useStudioStore((s) => s.setMetrics);

  const transitionRef = useRef<{
    active: boolean;
    snap: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
    targetOrthoZoom: number | null;
  }>({
    active: false,
    snap: false,
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
    targetOrthoZoom: null,
  });

  const frameStatsRef = useRef({
    frames: 0,
    elapsed: 0,
    lastEmit: 0,
  });

  useEffect(() => {
    const state = useStudioStore.getState();
    if (state.viewMode === 'walkthrough' || state.vrSessionActive) {
      transitionRef.current.active = false;
      return;
    }
    const dims = state.project.dimensions;
    const furnitureList = state.project.furniture;
    const openingList = state.project.openings;
    const currentViewMode = state.viewMode;
    const cx = dims.width * 0.5;
    const cz = dims.length * 0.5;

    if (cameraAction.type === 'focus') {
      const item = furnitureList.find((f) => f.id === cameraAction.itemId);
      const catalog = item ? getCatalogItem(item.catalogId) : undefined;
      if (item && catalog) {
        const focusY = item.position[1] + Math.min(catalog.dimensions.height * 0.5, 0.9);
        const lookAt = new THREE.Vector3(item.position[0], focusY, item.position[2]);
        if (currentViewMode === 'top-down') {
          const maxSpan = Math.max(dims.width, dims.length);
          transitionRef.current = {
            active: true,
            snap: true,
            targetPos: new THREE.Vector3(
              item.position[0],
              Math.max(9, maxSpan * 1.85),
              item.position[2] - 0.001,
            ),
            targetLook: new THREE.Vector3(item.position[0], 0, item.position[2]),
            targetOrthoZoom: null,
          };
          return;
        }
        if (item.attachedWall) {
          const normal = getWallInwardNormal(item.attachedWall);
          transitionRef.current = {
            active: true,
            snap: false,
            targetPos: new THREE.Vector3(
              item.position[0] + normal[0] * 2.5,
              Math.max(1.25, focusY + 0.35),
              item.position[2] + normal[2] * 2.5,
            ),
            targetLook: lookAt,
            targetOrthoZoom: null,
          };
          return;
        }
        const span = Math.max(catalog.dimensions.width, catalog.dimensions.depth, 1.0);
        const offsetDist = Math.max(2.1, span * 1.45);
        const dirX = item.position[0] < cx + 0.4 ? 1 : -1;
        const dirZ = item.position[2] < cz + 0.3 ? -1 : 1;
        transitionRef.current = {
          active: true,
          snap: false,
          targetPos: new THREE.Vector3(
            item.position[0] + dirX * offsetDist * 0.8,
            focusY + 1.25,
            item.position[2] + dirZ * offsetDist * 0.72,
          ),
          targetLook: lookAt,
          targetOrthoZoom: null,
        };
        return;
      }
    }

    if (cameraAction.type === 'focus-opening') {
      const op = openingList.find((o) => o.id === cameraAction.openingId);
      if (op) {
        const center = getOpeningWorldCenter(op, dims);
        if (currentViewMode === 'top-down') {
          const maxSpan = Math.max(dims.width, dims.length);
          transitionRef.current = {
            active: true,
            snap: true,
            targetPos: new THREE.Vector3(
              center[0],
              Math.max(9, maxSpan * 1.85),
              center[2] - 0.001,
            ),
            targetLook: new THREE.Vector3(center[0], 0, center[2]),
            targetOrthoZoom: null,
          };
          return;
        }
        const normal = getOpeningInwardNormal(op);
        const dist = Math.max(2.2, Math.max(op.width, op.height) * 1.4);
        transitionRef.current = {
          active: true,
          snap: false,
          targetPos: new THREE.Vector3(
            center[0] + normal[0] * dist,
            Math.max(1.2, center[1] + 0.4),
            center[2] + normal[2] * dist,
          ),
          targetLook: new THREE.Vector3(center[0], center[1], center[2]),
          targetOrthoZoom: null,
        };
        return;
      }
    }

    const modeForPose =
      cameraAction.type === 'reset'
        ? 'dollhouse'
        : cameraAction.type === 'preset'
          ? cameraAction.viewMode
          : currentViewMode;

    const pose = computeCameraPresetPose(dims, modeForPose);

    const fitZoom =
      modeForPose === 'top-down'
        ? Math.max(
            24,
            Math.min(
              (size.width * 0.74) / (dims.width + 0.8),
              (size.height * 0.74) / (dims.length + 0.8),
            ),
          )
        : null;

    transitionRef.current = {
      active: true,
      snap: modeForPose === 'top-down',
      targetPos: new THREE.Vector3(...pose.position),
      targetLook: new THREE.Vector3(...pose.target),
      targetOrthoZoom: fitZoom,
    };
  }, [cameraAction, size.width, size.height]);

  useFrame((state, delta) => {
    const cam = state.camera;
    const gl = state.gl;
    const dt = Math.min(delta, 0.1);
    const tr = transitionRef.current;

    if (
      tr.active &&
      controlsRef.current &&
      useStudioStore.getState().viewMode !== 'walkthrough' &&
      !useStudioStore.getState().vrSessionActive
    ) {
      if (tr.snap) {
        cam.position.copy(tr.targetPos);
        if (cam instanceof THREE.OrthographicCamera && tr.targetOrthoZoom) {
          cam.zoom = tr.targetOrthoZoom;
          cam.updateProjectionMatrix();
        }
        controlsRef.current.target.copy(tr.targetLook);
        controlsRef.current.update();
        tr.active = false;
        tr.snap = false;
      } else {
        const alpha = 1 - Math.exp(-8 * dt);
        cam.position.lerp(tr.targetPos, alpha);
        controlsRef.current.target.lerp(tr.targetLook, alpha);
        controlsRef.current.update();

        if (
          cam.position.distanceTo(tr.targetPos) < 0.02 &&
          controlsRef.current.target.distanceTo(tr.targetLook) < 0.02
        ) {
          cam.position.copy(tr.targetPos);
          controlsRef.current.target.copy(tr.targetLook);
          controlsRef.current.update();
          tr.active = false;
        }
      }
    }

    const visibility = computeWallVisibility(
      [cam.position.x, cam.position.y, cam.position.z],
      dimensions,
      viewMode,
      ceilingOverride,
    );
    setWallVisibility(visibility);

    const stats = frameStatsRef.current;
    stats.frames += 1;
    stats.elapsed += delta;
    const now = performance.now();
    if (now - stats.lastEmit >= 600 && stats.elapsed > 0) {
      const fps = Math.round(stats.frames / stats.elapsed);
      const glCtx = gl.getContext();
      const debugInfo = glCtx.getExtension('WEBGL_debug_renderer_info');
      const rendererName = debugInfo
        ? String(glCtx.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
        : String(glCtx.getParameter(glCtx.RENDERER));

      const metrics = {
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        rendererName,
        dpr: gl.getPixelRatio(),
        fps,
      };
      setMetrics(metrics);
      (window as unknown as Record<string, unknown>).__ROOMWISE_METRICS__ = metrics;

      stats.frames = 0;
      stats.elapsed = 0;
      stats.lastEmit = now;
    }
  });

  const isWalkthroughOrVr = viewMode === 'walkthrough' || vrSessionActive;
  const isTopDown = viewMode === 'top-down';
  const defaultPose = computeCameraPresetPose(dimensions, 'dollhouse');
  const maxSpan = Math.max(dimensions.width, dimensions.length);
  const maxCamDist = Math.max(14, maxSpan * 2.8);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cancelTransition = () => {
      transitionRef.current.active = false;
    };
    ctrl.addEventListener('start', cancelTransition);
    return () => {
      ctrl.removeEventListener('start', cancelTransition);
    };
  }, [isTopDown, isWalkthroughOrVr]);

  return (
    <>
      <PerspectiveCamera
        makeDefault={!isTopDown}
        fov={isWalkthroughOrVr ? 62 : 42}
        near={isWalkthroughOrVr ? 0.05 : 0.1}
        far={120}
        position={defaultPose.position}
      />
      <OrthographicCamera
        makeDefault={isTopDown}
        near={0.1}
        far={120}
        zoom={115}
        position={[dimensions.width * 0.5, Math.max(9, maxSpan * 1.85), dimensions.length * 0.5 - 0.001]}
      />
      {!isWalkthroughOrVr && (
        <OrbitControls
          ref={controlsRef}
          key={isTopDown ? 'ortho-controls' : 'persp-controls'}
          makeDefault
          enabled={!isTransforming}
          enableDamping
          dampingFactor={0.08}
          enableRotate={!isTopDown}
          enablePan
          enableZoom
          minDistance={isTopDown ? undefined : 1.35}
          maxDistance={isTopDown ? undefined : maxCamDist}
          minZoom={isTopDown ? 22 : undefined}
          maxZoom={isTopDown ? 260 : undefined}
          minPolarAngle={isTopDown ? 0 : 0.14}
          maxPolarAngle={
            isTopDown
              ? 0
              : viewMode === 'room'
                ? Math.PI * 0.53
                : Math.PI * 0.465
          }
          target={defaultPose.target}
        />
      )}
    </>
  );
}
