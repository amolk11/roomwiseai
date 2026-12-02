import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  extractWalkthroughObstacles,
  findWalkthroughSpawnPose,
  isWalkthroughPointValid,
  resolveWalkthroughStep,
} from '../spatial/walkthroughCollision';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';

const SNAP_TURN_RAD = Math.PI / 6; // 30 deg comfort snap turn

export function WebXRSessionManager() {
  const gl = useThree((s) => s.gl);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const registerVrSessionHandler = useStudioStore((s) => s.registerVrSessionHandler);
  const setVrSessionActive = useStudioStore((s) => s.setVrSessionActive);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);
  const displayedProject = useStudioStore(selectDisplayedProject);

  const obstacles = useMemo(
    () => extractWalkthroughObstacles(displayedProject),
    [displayedProject],
  );

  const rigRef = useRef<THREE.Group | null>(null);
  const sessionRef = useRef<XRSession | null>(null);
  const snapCooldownRef = useRef(0);
  const [reticlePos, setReticlePos] = useState<[number, number, number] | null>(null);
  const floorPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const tempMatrix = useMemo(() => new THREE.Matrix4(), []);
  const tempOrigin = useMemo(() => new THREE.Vector3(), []);
  const tempDir = useMemo(() => new THREE.Vector3(), []);
  const tempHit = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const startVR = async () => {
      const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
      if (!xr) {
        setEditorFeedback({
          kind: 'warning',
          message: 'WebXR is unavailable in this browser. Use Desktop Walkthrough as fallback.',
        });
        return;
      }
      try {
        const supported = await xr.isSessionSupported('immersive-vr');
        if (!supported) {
          setEditorFeedback({
            kind: 'warning',
            message: 'No compatible immersive-vr headset detected. Use Desktop Walkthrough instead.',
          });
          return;
        }
        const session = await xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        sessionRef.current = session;
        await gl.xr.setSession(session);

        const spawn = findWalkthroughSpawnPose(useStudioStore.getState().project);
        if (rigRef.current && spawn.ok && spawn.position) {
          rigRef.current.position.set(spawn.position[0], 0, spawn.position[2]);
          rigRef.current.rotation.set(0, spawn.yawRad ?? 0, 0);
        }

        const onEnd = () => {
          sessionRef.current = null;
          setReticlePos(null);
          setVrSessionActive(false);
          setEditorFeedback({ kind: 'info', message: 'Exited WebXR VR session cleanly.' });
        };
        session.addEventListener('end', onEnd, { once: true });
        setVrSessionActive(true);
      } catch (err) {
        setVrSessionActive(false);
        setEditorFeedback({
          kind: 'warning',
          message:
            err instanceof Error
              ? `Could not enter WebXR VR (${err.message}). Desktop Walkthrough remains available.`
              : 'Could not enter WebXR VR. Desktop Walkthrough remains available.',
        });
      }
    };

    const endVR = async () => {
      if (sessionRef.current) {
        await sessionRef.current.end().catch(() => undefined);
      }
    };

    registerVrSessionHandler({ startVR, endVR });
    return () => {
      registerVrSessionHandler(null);
    };
  }, [gl, registerVrSessionHandler, setVrSessionActive, setEditorFeedback]);

  // Controller trigger teleportation
  useEffect(() => {
    if (!vrSessionActive) return;
    const c0 = gl.xr.getController(0);
    const c1 = gl.xr.getController(1);

    const handleSelectEnd = (controller: THREE.Group) => {
      tempMatrix.identity().extractRotation(controller.matrixWorld);
      tempOrigin.setFromMatrixPosition(controller.matrixWorld);
      tempDir.set(0, 0, -1).applyMatrix4(tempMatrix).normalize();
      const ray = new THREE.Ray(tempOrigin, tempDir);
      if (ray.intersectPlane(floorPlane, tempHit) && rigRef.current) {
        if (
          isWalkthroughPointValid({
            x: tempHit.x,
            z: tempHit.z,
            project: displayedProject,
            obstacles,
          })
        ) {
          rigRef.current.position.x = tempHit.x;
          rigRef.current.position.z = tempHit.z;
        }
      }
    };

    const onSelect0 = () => handleSelectEnd(c0);
    const onSelect1 = () => handleSelectEnd(c1);
    c0.addEventListener('selectend', onSelect0);
    c1.addEventListener('selectend', onSelect1);
    return () => {
      c0.removeEventListener('selectend', onSelect0);
      c1.removeEventListener('selectend', onSelect1);
    };
  }, [vrSessionActive, gl, displayedProject, obstacles, floorPlane, tempDir, tempHit, tempMatrix, tempOrigin]);

  useFrame((state, delta) => {
    if (!vrSessionActive || !rigRef.current) return;
    snapCooldownRef.current = Math.max(0, snapCooldownRef.current - delta);

    const c0 = gl.xr.getController(0);
    tempMatrix.identity().extractRotation(c0.matrixWorld);
    tempOrigin.setFromMatrixPosition(c0.matrixWorld);
    tempDir.set(0, 0, -1).applyMatrix4(tempMatrix).normalize();
    const ray = new THREE.Ray(tempOrigin, tempDir);
    if (
      ray.intersectPlane(floorPlane, tempHit) &&
      isWalkthroughPointValid({ x: tempHit.x, z: tempHit.z, project: displayedProject, obstacles })
    ) {
      setReticlePos([tempHit.x, 0.02, tempHit.z]);
    } else if (reticlePos !== null) {
      setReticlePos(null);
    }

    const session = state.gl.xr.getSession();
    if (!session) return;
    for (const source of session.inputSources) {
      const gp = source.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      const sx = gp.axes[2] ?? 0;
      const sy = gp.axes[3] ?? 0;
      if (source.handedness === 'right' && Math.abs(sx) > 0.65 && snapCooldownRef.current <= 0) {
        rigRef.current.rotation.y += sx > 0 ? -SNAP_TURN_RAD : SNAP_TURN_RAD;
        snapCooldownRef.current = 0.28;
      } else if (source.handedness === 'left' && (Math.abs(sx) > 0.2 || Math.abs(sy) > 0.2)) {
        const dt = Math.min(delta, 0.05);
        const yaw = rigRef.current.rotation.y;
        const moveX = (-Math.sin(yaw) * -sy + Math.cos(yaw) * sx) * 1.6 * dt;
        const moveZ = (-Math.cos(yaw) * -sy - Math.sin(yaw) * sx) * 1.6 * dt;
        const [nx, nz] = resolveWalkthroughStep({
          fromX: rigRef.current.position.x,
          fromZ: rigRef.current.position.z,
          deltaX: moveX,
          deltaZ: moveZ,
          project: displayedProject,
          obstacles,
        });
        rigRef.current.position.x = nx;
        rigRef.current.position.z = nz;
      }
    }
  });

  if (!vrSessionActive) return null;

  return (
    <group ref={rigRef}>
      {reticlePos && (
        <mesh position={reticlePos} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.16, 0.22, 24]} />
          <meshBasicMaterial color="#10b981" />
        </mesh>
      )}
    </group>
  );
}
