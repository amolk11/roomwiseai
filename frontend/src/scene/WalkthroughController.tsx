import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  WALKTHROUGH_EYE_HEIGHT_M,
  extractWalkthroughObstacles,
  findWalkthroughSpawnPose,
  resolveWalkthroughStep,
} from '../spatial/walkthroughCollision';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';

const BASE_SPEED_MPS = 2.0;
const SPRINT_SPEED_MPS = 3.4;
const EYE_PITCH_MIN = -Math.PI * 0.42;
const EYE_PITCH_MAX = Math.PI * 0.42;

export function WalkthroughController() {
  const gl = useThree((s) => s.gl);
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const walkthroughResetNonce = useStudioStore((s) => s.walkthroughResetNonce);
  const exitWalkthrough = useStudioStore((s) => s.exitWalkthrough);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);
  const displayedProject = useStudioStore(selectDisplayedProject);

  const isActive = viewMode === 'walkthrough' && !vrSessionActive;
  const obstacles = useMemo(
    () => extractWalkthroughObstacles(displayedProject),
    [displayedProject],
  );

  const yawRef = useRef(0);
  const pitchRef = useRef(-0.04);
  const posRef = useRef(new THREE.Vector3(2.4, WALKTHROUGH_EYE_HEIGHT_M, 1.2));
  const keysRef = useRef<Set<string>>(new Set());
  const dragLookRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Spawn or reset first-person viewpoint on entry or Reset Viewpoint
  useEffect(() => {
    if (!isActive) return;
    const spawn = findWalkthroughSpawnPose(displayedProject);
    if (!spawn.ok || !spawn.position) {
      setEditorFeedback({
        kind: 'warning',
        message: spawn.reason ?? 'No walkable floor space available for Walkthrough.',
      });
      exitWalkthrough();
      return;
    }
    posRef.current.set(spawn.position[0], spawn.position[1], spawn.position[2]);
    yawRef.current = spawn.yawRad ?? 0;
    pitchRef.current = -0.04;
    // Notify R3F ResizeObserver listeners after sidebar collapse settles
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }, [isActive, walkthroughResetNonce, displayedProject, exitWalkthrough, setEditorFeedback]);

  // Temporary keyboard & mouse-look listeners (Pointer Lock + fallback drag-look)
  useEffect(() => {
    if (!isActive) return;
    const dom = gl.domElement;
    const keys = keysRef.current;
    keys.clear();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        return;
      }
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keys.add(k);
      }
      if (e.key === 'Escape' && document.pointerLockElement === dom) {
        document.exitPointerLock?.();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keys.clear();
      dragLookRef.current.active = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === dom) {
        yawRef.current -= e.movementX * 0.0022;
        pitchRef.current = Math.max(
          EYE_PITCH_MIN,
          Math.min(EYE_PITCH_MAX, pitchRef.current - e.movementY * 0.0022),
        );
      } else if (dragLookRef.current.active) {
        const dx = e.clientX - dragLookRef.current.lastX;
        const dy = e.clientY - dragLookRef.current.lastY;
        dragLookRef.current.lastX = e.clientX;
        dragLookRef.current.lastY = e.clientY;
        yawRef.current -= dx * 0.0035;
        pitchRef.current = Math.max(
          EYE_PITCH_MIN,
          Math.min(EYE_PITCH_MAX, pitchRef.current - dy * 0.0035),
        );
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      dragLookRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      if (document.pointerLockElement !== dom) {
        try {
          dom.requestPointerLock?.();
        } catch {
          // Headless / sandboxed frames fallback seamlessly to drag look
        }
      }
    };

    const onMouseUp = () => {
      dragLookRef.current.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    dom.addEventListener('mousedown', onMouseDown);

    return () => {
      keys.clear();
      dragLookRef.current.active = false;
      if (document.pointerLockElement === dom) {
        document.exitPointerLock?.();
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      dom.removeEventListener('mousedown', onMouseDown);
    };
  }, [isActive, gl]);

  useFrame((state, rawDelta) => {
    if (!isActive) return;
    const cam = state.camera;
    const dt = Math.min(rawDelta, 0.05);
    const keys = keysRef.current;

    if (keys.has('arrowleft')) yawRef.current += 1.6 * dt;
    if (keys.has('arrowright')) yawRef.current -= 1.6 * dt;

    let forwardInput = 0;
    let strafeInput = 0;
    if (keys.has('w') || keys.has('arrowup')) forwardInput += 1;
    if (keys.has('s') || keys.has('arrowdown')) forwardInput -= 1;
    if (keys.has('d')) strafeInput += 1;
    if (keys.has('a')) strafeInput -= 1;

    if (forwardInput !== 0 || strafeInput !== 0) {
      const mag = Math.hypot(forwardInput, strafeInput);
      const nf = forwardInput / mag;
      const ns = strafeInput / mag;
      const speed = keys.has('shift') ? SPRINT_SPEED_MPS : BASE_SPEED_MPS;

      const sin = Math.sin(yawRef.current);
      const cos = Math.cos(yawRef.current);
      const moveX = (-sin * nf + cos * ns) * speed * dt;
      const moveZ = (-cos * nf - sin * ns) * speed * dt;

      const [nextX, nextZ] = resolveWalkthroughStep({
        fromX: posRef.current.x,
        fromZ: posRef.current.z,
        deltaX: moveX,
        deltaZ: moveZ,
        project: displayedProject,
        obstacles,
      });
      posRef.current.set(nextX, WALKTHROUGH_EYE_HEIGHT_M, nextZ);
    }

    cam.position.copy(posRef.current);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = yawRef.current;
    cam.rotation.x = pitchRef.current;
    cam.rotation.z = 0;
  });

  return null;
}
