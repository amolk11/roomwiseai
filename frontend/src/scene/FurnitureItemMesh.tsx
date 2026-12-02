import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { normalizeAngleRad } from '../geometry/bounds';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureInstance } from '../types/room';
import { EditGizmoOverlay } from './EditGizmoOverlay';
import { tuneModelMaterials } from './modelMaterials';
import { useFurnitureDrag } from './useFurnitureDrag';

interface Props {
  instance: FurnitureInstance;
}

export function FurnitureItemMesh({ instance }: Props) {
  const catalogItem = getCatalogItem(instance.catalogId);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const editMode = useStudioStore((s) => s.editMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const selectItem = useStudioStore((s) => s.selectItem);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const transientTransform = useStudioStore((s) => s.transientTransform);
  const allFurniture = useStudioStore((s) => s.project.furniture);

  const { startDrag } = useFurnitureDrag(instance);

  const modelPath = catalogItem?.modelPath ?? '/assets/models/bedside_table.glb';
  const { scene } = useGLTF(modelPath);

  const clonedScene = useMemo(() => {
    const clone = scene.clone(true);
    tuneModelMaterials(
      instance.catalogId,
      clone,
      catalogItem?.castShadow ?? true,
    );
    return clone;
  }, [scene, instance.catalogId, catalogItem?.castShadow]);

  const isHiddenByCutaway =
    (instance.attachedWall && !wallVisibility[instance.attachedWall]) ||
    (instance.ceilingMounted && !wallVisibility.ceiling);

  if (!catalogItem || isHiddenByCutaway) {
    return null;
  }

  let displayPos = instance.position;
  let displayRotY = instance.rotationY;

  if (transientTransform && transientTransform.itemId === instance.id) {
    displayPos = transientTransform.position;
    displayRotY = transientTransform.rotationY;
  } else if (transientTransform && instance.supportId === transientTransform.itemId) {
    const parent = allFurniture.find((f) => f.id === instance.supportId);
    if (parent) {
      const dYaw = transientTransform.rotationY - parent.rotationY;
      const cos = Math.cos(dYaw);
      const sin = Math.sin(dYaw);
      const relX = instance.position[0] - parent.position[0];
      const relZ = instance.position[2] - parent.position[2];
      displayPos = [
        transientTransform.position[0] + relX * cos + relZ * sin,
        instance.position[1],
        transientTransform.position[2] - relX * sin + relZ * cos,
      ];
      displayRotY = normalizeAngleRad(instance.rotationY + dYaw);
    }
  }

  const isSelected = selectedItemId === instance.id;
  const ringWidth = catalogItem.dimensions.width * instance.scale[0] + 0.12;
  const ringDepth = catalogItem.dimensions.depth * instance.scale[2] + 0.12;
  const immersiveOrLockedView = viewMode === 'walkthrough' || vrSessionActive;
  const showSelectionRing =
    isSelected && editMode === 'select' && !isPresentationMode && !immersiveOrLockedView;

  return (
    <>
      <group
        name={`furniture-${instance.id}`}
        position={displayPos}
        rotation={[0, displayRotY, 0]}
        onPointerDown={(e) => {
          if (
            isSelected &&
            !isPresentationMode &&
            editMode !== 'select' &&
            catalogItem.placementType === 'floor'
          ) {
            startDrag(editMode, displayPos, displayRotY, e);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          selectItem(instance.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor =
            isSelected && editMode === 'move'
              ? 'grab'
              : isSelected && editMode === 'rotate'
                ? 'ew-resize'
                : 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <primitive object={clonedScene} scale={instance.scale} />

        {showSelectionRing && (
          <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry
              args={[
                Math.max(ringWidth, ringDepth) * 0.48,
                Math.max(ringWidth, ringDepth) * 0.51,
                48,
              ]}
            />
            <meshBasicMaterial color="#b45309" transparent opacity={0.85} />
          </mesh>
        )}
      </group>

      {isSelected && (
        <EditGizmoOverlay
          instance={instance}
          displayPos={displayPos}
          displayRotY={displayRotY}
          onStartDrag={(mode, e) => startDrag(mode, displayPos, displayRotY, e)}
        />
      )}
    </>
  );
}
