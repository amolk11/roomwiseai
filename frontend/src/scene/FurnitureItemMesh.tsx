import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureInstance } from '../types/room';

interface Props {
  instance: FurnitureInstance;
}

function tuneModelMaterials(catalogId: string, root: THREE.Object3D, castShadow: boolean) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = true;

    const srcMat = obj.material;
    if (!(srcMat instanceof THREE.MeshStandardMaterial)) return;
    const mat = srcMat.clone();
    const name = mat.name.toLowerCase();

    if (catalogId === 'queen_bed') {
      mat.metalness = 0;
      mat.envMapIntensity = 0.28;
      if (name.includes('bed')) {
        mat.color.set('#e2dbd0'); // Warm oatmeal upholstered frame & headboard
        mat.roughness = 0.92;
      } else if (name.includes('couch')) {
        mat.color.set('#8f998a'); // Muted sage-linen duvet blanket
        mat.roughness = 0.94;
      } else if (name.includes('sheet')) {
        mat.color.set('#f7f4ee'); // Crisp warm ivory sheet
        mat.roughness = 0.88;
      } else if (name.includes('pillow') || name.includes('bianco')) {
        mat.color.set('#f1ece2'); // Soft cream pillows
        mat.roughness = 0.9;
      } else if (name.includes('mattress')) {
        mat.color.set('#eee9df');
        mat.roughness = 0.92;
      }
    } else if (catalogId === 'wardrobe') {
      if (name.includes('board')) {
        mat.color.set('#edeae3'); // Warm matte alabaster lacquer
        mat.roughness = 0.68;
        mat.metalness = 0.0;
      } else if (name.includes('metal')) {
        mat.color.set('#c4bfb5');
        mat.metalness = 0.82;
        mat.roughness = 0.28;
      } else if (name.includes('mirror')) {
        mat.color.set('#dfe5ec'); // Soft frosted architectural glass panel
        mat.metalness = 0.18;
        mat.roughness = 0.32;
      }
    } else if (catalogId === 'wall_frame') {
      if (name.includes('glass')) {
        mat.color.set('#ffffff');
        mat.transparent = true;
        mat.opacity = 0.12;
        mat.roughness = 0.08;
        mat.metalness = 0.05;
        mat.depthWrite = false;
      } else if (name.includes('artwork')) {
        mat.metalness = 0.0;
        mat.roughness = 0.65;
      } else {
        mat.metalness = 0.05;
        mat.roughness = 0.55;
      }
    } else if (catalogId === 'table_lamp') {
      if (name.includes('shade')) {
        mat.color.set('#f5efe2');
        mat.emissive.set('#ffd9a0');
        mat.emissiveIntensity = 0.42;
        mat.roughness = 0.9;
      } else if (name.includes('none')) {
        mat.color.set('#c6a46c');
        mat.metalness = 0.78;
        mat.roughness = 0.28;
      }
    } else if (catalogId === 'ceiling_lamp') {
      if (name.includes('globe')) {
        mat.emissive.set('#ffe4bc');
        mat.emissiveIntensity = 0.55;
      }
    } else if (catalogId === 'curtains') {
      mat.color.set('#f5f1ea');
      mat.transparent = true;
      mat.opacity = 0.74;
      mat.roughness = 0.95;
      mat.depthWrite = false;
      mat.side = THREE.DoubleSide;
    } else if (catalogId === 'study_desk') {
      if (name.includes('bluewood')) {
        mat.color.set('#ece7de');
        mat.roughness = 0.75;
      } else if (name.includes('plastic')) {
        mat.color.set('#2c2a27');
        mat.roughness = 0.48;
      }
    }

    obj.material = mat;
  });
}

export function FurnitureItemMesh({ instance }: Props) {
  const catalogItem = getCatalogItem(instance.catalogId);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const selectItem = useStudioStore((s) => s.selectItem);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);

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

  const isSelected = selectedItemId === instance.id;
  const ringWidth = catalogItem.dimensions.width * instance.scale[0] + 0.12;
  const ringDepth = catalogItem.dimensions.depth * instance.scale[2] + 0.12;

  return (
    <group
      name={`furniture-${instance.id}`}
      position={instance.position}
      rotation={[0, instance.rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        selectItem(instance.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <primitive object={clonedScene} scale={instance.scale} />

      {isSelected && (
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
  );
}
