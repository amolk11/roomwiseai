import { useCallback, useEffect, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  getCatalogFootprint,
  normalizeAngleRad,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { analyzeQuickDragPreview } from '../spatial/analyzeRoom';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureInstance } from '../types/room';

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export function useFurnitureDrag(instance: FurnitureInstance) {
  const { camera, gl } = useThree();
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const isTransforming = useStudioStore((s) => s.isTransforming);
  const setTransforming = useStudioStore((s) => s.setTransforming);
  const setTransientTransform = useStudioStore((s) => s.setTransientTransform);
  const setDragPreviewSpatial = useStudioStore((s) => s.setDragPreviewSpatial);
  const commitTransform = useStudioStore((s) => s.commitTransform);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);

  const catalogItem = getCatalogItem(instance.catalogId);
  const dragRef = useRef<{
    active: boolean;
    mode: 'move' | 'rotate';
    beforePos: [number, number, number];
    beforeRotY: number;
    startHit: THREE.Vector3;
    startAngle: number;
    latestPos: [number, number, number];
    latestRotY: number;
  } | null>(null);

  const raycastFloor = useCallback(
    (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      return raycaster.ray.intersectPlane(FLOOR_PLANE, hit) ? hit : null;
    },
    [camera, gl],
  );

  const cancelDrag = useCallback(() => {
    if (!dragRef.current?.active) return;
    dragRef.current = null;
    setTransforming(false);
    setTransientTransform(null);
    setDragPreviewSpatial(null);
    document.body.style.cursor = 'auto';
  }, [setTransforming, setTransientTransform, setDragPreviewSpatial]);

  useEffect(() => {
    if (!isTransforming && dragRef.current?.active) {
      cancelDrag();
    }
  }, [isTransforming, cancelDrag]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag?.active || !catalogItem) return;

      const hit = raycastFloor(e.clientX, e.clientY);
      if (!hit) return;

      const footprint = getCatalogFootprint(catalogItem, instance.scale);
      const snap = useStudioStore.getState().snapEnabled;

      if (drag.mode === 'move') {
        const dx = hit.x - drag.startHit.x;
        const dz = hit.z - drag.startHit.z;
        const res = validateAndResolvePlacement({
          dimensions,
          footprint,
          proposedX: drag.beforePos[0] + dx,
          proposedZ: drag.beforePos[2] + dz,
          proposedRotationY: drag.beforeRotY,
          snapEnabled: snap,
          policy: 'clamp',
        });
        if (!res.valid) return;
        drag.latestPos = [res.x, drag.beforePos[1], res.z];
        drag.latestRotY = res.rotationY;
        setTransientTransform({
          itemId: instance.id,
          position: drag.latestPos,
          rotationY: drag.latestRotY,
          wasClamped: res.wasClamped,
        });
        setDragPreviewSpatial(
          analyzeQuickDragPreview({
            project: useStudioStore.getState().project,
            itemId: instance.id,
            candidatePos: drag.latestPos,
            candidateRotY: drag.latestRotY,
          }),
        );
      } else {
        const currentAngle = Math.atan2(
          hit.x - drag.beforePos[0],
          hit.z - drag.beforePos[2],
        );
        const deltaAngle = currentAngle - drag.startAngle;
        const res = validateAndResolvePlacement({
          dimensions,
          footprint,
          proposedX: drag.beforePos[0],
          proposedZ: drag.beforePos[2],
          proposedRotationY: normalizeAngleRad(drag.beforeRotY + deltaAngle),
          snapEnabled: snap,
          policy: 'clamp',
        });
        if (!res.valid) return;
        drag.latestPos = [res.x, drag.beforePos[1], res.z];
        drag.latestRotY = res.rotationY;
        setTransientTransform({
          itemId: instance.id,
          position: drag.latestPos,
          rotationY: drag.latestRotY,
          wasClamped: res.wasClamped,
        });
        setDragPreviewSpatial(
          analyzeQuickDragPreview({
            project: useStudioStore.getState().project,
            itemId: instance.id,
            candidatePos: drag.latestPos,
            candidateRotY: drag.latestRotY,
          }),
        );
      }
    };

    const finishDrag = () => {
      const drag = dragRef.current;
      if (!drag?.active) return;
      dragRef.current = null;
      document.body.style.cursor = 'auto';
      commitTransform({
        itemId: instance.id,
        beforePos: drag.beforePos,
        beforeRotY: drag.beforeRotY,
        afterPos: drag.latestPos,
        afterRotY: drag.latestRotY,
        policy: 'clamp',
        applySnap: false,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.active) {
        e.stopPropagation();
        cancelDrag();
        setEditorFeedback({ kind: 'info', message: 'Cancelled active transform.' });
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
      if (dragRef.current?.active) {
        dragRef.current = null;
        setTransforming(false);
        setTransientTransform(null);
        setDragPreviewSpatial(null);
        document.body.style.cursor = 'auto';
      }
    };
  }, [
    catalogItem,
    instance.id,
    instance.scale,
    dimensions,
    raycastFloor,
    commitTransform,
    cancelDrag,
    setTransforming,
    setTransientTransform,
    setDragPreviewSpatial,
    setEditorFeedback,
  ]);

  const startDrag = useCallback(
    (
      mode: 'move' | 'rotate',
      displayPos: [number, number, number],
      displayRotY: number,
      e: ThreeEvent<PointerEvent>,
    ) => {
      if (!catalogItem || catalogItem.placementType !== 'floor') return;
      e.stopPropagation();
      const hit = raycastFloor(e.nativeEvent.clientX, e.nativeEvent.clientY);
      if (!hit) return;

      const startAngle = Math.atan2(hit.x - displayPos[0], hit.z - displayPos[2]);
      dragRef.current = {
        active: true,
        mode,
        beforePos: [...instance.position],
        beforeRotY: instance.rotationY,
        startHit: hit,
        startAngle,
        latestPos: [...displayPos],
        latestRotY: displayRotY,
      };
      setTransforming(true);
      document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
    },
    [catalogItem, instance.position, instance.rotationY, raycastFloor, setTransforming],
  );

  return { startDrag, dragRef };
}
