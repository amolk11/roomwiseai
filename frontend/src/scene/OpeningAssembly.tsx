import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { validateOpeningAgainstRoom } from '../geometry/openings';
import {
  computeValidNormalizedRange,
  getWallFrame,
  wallLocalToWorld,
  worldToWallLocal,
} from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';
import type { RoomOpening } from '../types/room';

interface Props {
  opening: RoomOpening;
  wallSpan: number;
  wallThickness: number;
  castDoorShadow: boolean;
  hostWallVisible: boolean;
}

/**
 * Modular parametric door and window assembly rendered inside host wall local space.
 * Avoids distorting frame profiles or handles across varying opening dimensions and wall thicknesses.
 */
export function OpeningAssembly({
  opening,
  wallSpan,
  wallThickness,
  castDoorShadow,
  hostWallVisible,
}: Props) {
  const { camera, gl } = useThree();
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const openings = useStudioStore((s) => s.project.openings);
  const isTransforming = useStudioStore((s) => s.isTransforming);
  const selectedOpeningId = useStudioStore((s) => s.selectedOpeningId);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const selectOpening = useStudioStore((s) => s.selectOpening);
  const setTransforming = useStudioStore((s) => s.setTransforming);
  const updateOpening = useStudioStore((s) => s.updateOpening);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);

  const isSelected = selectedOpeningId === opening.id && !isPresentationMode;
  const [dragState, setDragState] = useState<{
    normalizedPosition: number;
    uMeters: number;
    valid: boolean;
    error?: string;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startU: number;
    hitOffsetU: number;
    latestNorm: number;
    latestValid: boolean;
    latestError?: string;
    wallPlane: THREE.Plane;
  } | null>(null);

  const materials = useMemo(() => {
    const frameColor = opening.kind === 'door' ? '#e7e0d4' : '#33302c';
    const frameMat = new THREE.MeshStandardMaterial({
      color: frameColor,
      roughness: 0.52,
      metalness: opening.kind === 'window' ? 0.28 : 0.02,
    });
    const doorLeafMat = new THREE.MeshStandardMaterial({
      color: '#f2ece2',
      roughness: 0.62,
      metalness: 0.0,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#c2a67a',
      roughness: 0.26,
      metalness: 0.85,
    });
    const sillMat = new THREE.MeshStandardMaterial({
      color: '#d8cbb8',
      roughness: 0.5,
      metalness: 0.04,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#dbeafe',
      transparent: true,
      opacity: 0.24,
      roughness: 0.06,
      metalness: 0.04,
      reflectivity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const highlightMat = new THREE.MeshBasicMaterial({
      color: '#d97706',
      transparent: true,
      opacity: 0.85,
    });
    return { frameMat, doorLeafMat, brassMat, sillMat, glassMat, highlightMat };
  }, [opening.kind]);

  useEffect(() => {
    return () => {
      materials.frameMat.dispose();
      materials.doorLeafMat.dispose();
      materials.brassMat.dispose();
      materials.sillMat.dispose();
      materials.glassMat.dispose();
      materials.highlightMat.dispose();
    };
  }, [materials]);

  const raycastWallPlane = useCallback(
    (clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
    },
    [camera, gl],
  );

  const cancelDrag = useCallback(() => {
    if (!dragRef.current?.active) return;
    dragRef.current = null;
    setTransforming(false);
    setDragState(null);
    document.body.style.cursor = 'auto';
  }, [setTransforming]);

  useEffect(() => {
    if (!isTransforming && dragRef.current?.active) {
      cancelDrag();
    }
  }, [isTransforming, cancelDrag]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag?.active) return;
      const hit = raycastWallPlane(e.clientX, e.clientY, drag.wallPlane);
      if (!hit) return;

      const frame = getWallFrame(opening.wall, dimensions);
      const local = worldToWallLocal(frame, [hit.x, hit.y, hit.z]);
      const rawU = local.u - drag.hitOffsetU;
      const range = computeValidNormalizedRange(frame.span, opening.width, 0.15);
      const snappedU = Math.round(rawU * 20) / 20; // 0.05m increments for precision wall drag
      const clampedU = Math.min(range.maxCenter, Math.max(range.minCenter, snappedU));
      const candidateNorm = clampedU / frame.span;

      const candidate: RoomOpening = {
        ...opening,
        normalizedPosition: candidateNorm,
      };
      const others = openings.filter((o) => o.wall === opening.wall && o.id !== opening.id);
      const check = validateOpeningAgainstRoom(candidate, dimensions, others);

      drag.latestNorm = candidateNorm;
      drag.latestValid = check.valid;
      drag.latestError = check.errors[0];
      setDragState({
        normalizedPosition: candidateNorm,
        uMeters: clampedU,
        valid: check.valid,
        error: check.errors[0],
      });
    };

    const finishDrag = () => {
      const drag = dragRef.current;
      if (!drag?.active) return;
      const { latestNorm, latestValid, latestError } = drag;
      dragRef.current = null;
      setTransforming(false);
      setDragState(null);
      document.body.style.cursor = 'auto';

      if (!latestValid) {
        setEditorFeedback({
          kind: 'error',
          message: latestError ?? 'Opening cannot be moved to overlapping location.',
        });
        return;
      }
      updateOpening(opening.id, { normalizedPosition: latestNorm });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.active) {
        e.preventDefault();
        e.stopPropagation();
        cancelDrag();
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('blur', cancelDrag);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [
    cancelDrag,
    dimensions,
    opening,
    openings,
    raycastWallPlane,
    setEditorFeedback,
    setTransforming,
    updateOpening,
  ]);

  const startHandleDrag = (e: ThreeEvent<PointerEvent>) => {
    if (!isSelected || !hostWallVisible) return;
    e.stopPropagation();
    const frame = getWallFrame(opening.wall, dimensions);
    const normal = new THREE.Vector3(...frame.inwardNormal);
    const point = new THREE.Vector3(...wallLocalToWorld(frame, 0, 0, 0));
    const wallPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
    const hit = raycastWallPlane(e.nativeEvent.clientX, e.nativeEvent.clientY, wallPlane);
    if (!hit) return;

    const currentU = opening.normalizedPosition * wallSpan;
    const hitLocal = worldToWallLocal(frame, [hit.x, hit.y, hit.z]);
    dragRef.current = {
      active: true,
      startU: currentU,
      hitOffsetU: hitLocal.u - currentU,
      latestNorm: opening.normalizedPosition,
      latestValid: true,
      wallPlane,
    };
    setTransforming(true);
    setDragState({
      normalizedPosition: opening.normalizedPosition,
      uMeters: currentU,
      valid: true,
    });
    document.body.style.cursor = 'ew-resize';
  };

  const displayNorm = dragState ? dragState.normalizedPosition : opening.normalizedPosition;
  const xCenter = displayNorm * wallSpan;
  const w = opening.width;
  const h = opening.height;
  const yBase = opening.sillHeight;

  // Parametric structural casing dimensions (never stretched with opening size)
  const jamb = opening.kind === 'door' ? 0.055 : 0.048;
  const frameDepth = wallThickness + 0.014;
  const zCenter = -wallThickness * 0.5;
  const innerW = Math.max(0.1, w - jamb * 2);
  const innerH = opening.kind === 'door' ? Math.max(0.2, h - jamb) : Math.max(0.2, h - jamb * 2);

  return (
    <group
      name={`opening-${opening.id}`}
      position={[xCenter, yBase, zCenter]}
      onClick={(e) => {
        e.stopPropagation();
        selectOpening(opening.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (!dragRef.current?.active) document.body.style.cursor = 'auto';
      }}
    >
      {/* Left & Right vertical casing jambs */}
      <mesh
        position={[-w * 0.5 + jamb * 0.5, h * 0.5, 0]}
        material={materials.frameMat}
        castShadow={castDoorShadow}
        receiveShadow
      >
        <boxGeometry args={[jamb, h, frameDepth]} />
      </mesh>
      <mesh
        position={[w * 0.5 - jamb * 0.5, h * 0.5, 0]}
        material={materials.frameMat}
        castShadow={castDoorShadow}
        receiveShadow
      >
        <boxGeometry args={[jamb, h, frameDepth]} />
      </mesh>

      {/* Top header frame */}
      <mesh
        position={[0, h - jamb * 0.5, 0]}
        material={materials.frameMat}
        castShadow={castDoorShadow}
        receiveShadow
      >
        <boxGeometry args={[innerW, jamb, frameDepth]} />
      </mesh>

      {opening.kind === 'door' ? (
        <>
          {/* Flush floor threshold plate at Y = 0 */}
          <mesh
            position={[0, 0.008, 0]}
            material={materials.sillMat}
            receiveShadow
          >
            <boxGeometry args={[innerW, 0.016, wallThickness + 0.008]} />
          </mesh>

          {/* Door slab leaf */}
          <mesh
            position={[0, 0.016 + (innerH - 0.016) * 0.5, 0.01]}
            material={materials.doorLeafMat}
            castShadow={castDoorShadow}
            receiveShadow
          >
            <boxGeometry args={[innerW - 0.008, innerH - 0.016, 0.044]} />
          </mesh>

          {/* Subtle recessed panel molding lines on interior face */}
          <mesh
            position={[0, h * 0.5, 0.034]}
            material={materials.frameMat}
          >
            <boxGeometry args={[Math.max(0.16, innerW * 0.64), Math.max(0.4, innerH * 0.72), 0.004]} />
          </mesh>

          {/* Fixed-proportion brushed brass lever & backplate at 1.02m height */}
          <group position={[innerW * 0.5 - 0.075, Math.min(1.02, h - 0.35), 0.038]}>
            <mesh material={materials.brassMat}>
              <boxGeometry args={[0.034, 0.14, 0.008]} />
            </mesh>
            <mesh position={[-0.045, 0.015, 0.025]} material={materials.brassMat}>
              <boxGeometry args={[0.11, 0.018, 0.018]} />
            </mesh>
          </group>
        </>
      ) : (
        <>
          {/* Bottom frame rail & protruding interior window sill board */}
          <mesh
            position={[0, jamb * 0.5, 0]}
            material={materials.frameMat}
            receiveShadow
          >
            <boxGeometry args={[innerW, jamb, frameDepth]} />
          </mesh>
          <mesh
            position={[0, 0.012, 0.018]}
            material={materials.sillMat}
            receiveShadow
          >
            <boxGeometry args={[w + 0.06, 0.026, wallThickness + 0.055]} />
          </mesh>

          {/* Center mullion bar when window is wide enough for dual panes */}
          {w >= 0.95 && (
            <mesh position={[0, h * 0.5, 0]} material={materials.frameMat}>
              <boxGeometry args={[0.036, innerH, Math.min(0.06, wallThickness * 0.55)]} />
            </mesh>
          )}

          {/* Double-pane clear glass sheet aligned on centerline */}
          <mesh position={[0, h * 0.5, 0]} material={materials.glassMat}>
            <planeGeometry args={[innerW, innerH]} />
          </mesh>

          {/* Subtle window latch detail */}
          <mesh
            position={[w >= 0.95 ? 0 : innerW * 0.5 - 0.04, h * 0.45, 0.03]}
            material={materials.brassMat}
          >
            <boxGeometry args={[0.02, 0.075, 0.016]} />
          </mesh>
        </>
      )}

      {/* Selection frame highlight + wall-constrained horizontal reposition bar */}
      {isSelected && (
        <group position={[0, 0, wallThickness * 0.5 + 0.015]}>
          <mesh position={[-w * 0.5 - 0.018, h * 0.5, 0]} material={materials.highlightMat}>
            <boxGeometry args={[0.022, h + 0.04, 0.02]} />
          </mesh>
          <mesh position={[w * 0.5 + 0.018, h * 0.5, 0]} material={materials.highlightMat}>
            <boxGeometry args={[0.022, h + 0.04, 0.02]} />
          </mesh>
          <mesh position={[0, h + 0.022, 0]} material={materials.highlightMat}>
            <boxGeometry args={[w + 0.056, 0.022, 0.02]} />
          </mesh>

          {/* Wall-constrained horizontal slide grip */}
          <mesh
            name={`opening-drag-handle-${opening.id}`}
            position={[0, opening.kind === 'door' ? Math.min(1.1, h * 0.5) : h * 0.5, 0.035]}
            onPointerDown={startHandleDrag}
            onPointerOver={(ev) => {
              ev.stopPropagation();
              document.body.style.cursor = 'ew-resize';
            }}
            onPointerOut={() => {
              if (!dragRef.current?.active) document.body.style.cursor = 'auto';
            }}
          >
            <boxGeometry args={[Math.min(0.42, w * 0.6), 0.07, 0.03]} />
            <meshBasicMaterial color={dragState && !dragState.valid ? '#dc2626' : '#d97706'} />
          </mesh>

          {dragState && (
            <Html position={[0, h + 0.18, 0.05]} center>
              <div
                className={`pointer-events-none whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-white shadow-md ${
                  dragState.valid ? 'bg-stone-900/90' : 'bg-red-700/95'
                }`}
              >
                {dragState.valid
                  ? `Center: ${dragState.uMeters.toFixed(2)} m`
                  : dragState.error ?? 'Invalid placement'}
              </div>
            </Html>
          )}
        </group>
      )}
    </group>
  );
}
