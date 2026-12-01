import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { radToYawDeg } from '../geometry/bounds';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureInstance } from '../types/room';

interface GizmoProps {
  instance: FurnitureInstance;
  displayPos: [number, number, number];
  displayRotY: number;
  onStartDrag: (mode: 'move' | 'rotate', e: ThreeEvent<PointerEvent>) => void;
}

export function EditGizmoOverlay({
  instance,
  displayPos,
  displayRotY,
  onStartDrag,
}: GizmoProps) {
  const editMode = useStudioStore((s) => s.editMode);
  const snapEnabled = useStudioStore((s) => s.snapEnabled);
  const isTransforming = useStudioStore((s) => s.isTransforming);
  const transientTransform = useStudioStore((s) => s.transientTransform);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);

  const catalogItem = getCatalogItem(instance.catalogId);
  if (
    isPresentationMode ||
    editMode === 'select' ||
    !catalogItem ||
    catalogItem.placementType !== 'floor'
  ) {
    return null;
  }

  const w = catalogItem.dimensions.width * instance.scale[0];
  const d = catalogItem.dimensions.depth * instance.scale[2];
  const radius = Math.max(w, d) * 0.56 + 0.14;
  const arrowDist = Math.max(w, d) * 0.5 + 0.22;

  return (
    <group position={[displayPos[0], 0.028, displayPos[2]]} rotation={[0, displayRotY, 0]}>
      {editMode === 'move' && (
        <group name="gizmo-move">
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerDown={(e) => onStartDrag('move', e)}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'grab';
            }}
            onPointerOut={() => {
              if (!isTransforming) document.body.style.cursor = 'auto';
            }}
          >
            <planeGeometry args={[w + 0.16, d + 0.16]} />
            <meshBasicMaterial
              color="#d97706"
              transparent
              opacity={isTransforming ? 0.24 : 0.14}
              depthWrite={false}
            />
          </mesh>

          {(
            [
              { pos: [arrowDist, 0.01, 0], rot: [0, 0, -Math.PI / 2], color: '#dc2626' },
              { pos: [-arrowDist, 0.01, 0], rot: [0, 0, Math.PI / 2], color: '#dc2626' },
              { pos: [0, 0.01, arrowDist], rot: [Math.PI / 2, 0, 0], color: '#2563eb' },
              { pos: [0, 0.01, -arrowDist], rot: [-Math.PI / 2, 0, 0], color: '#2563eb' },
            ] as { pos: [number, number, number]; rot: [number, number, number]; color: string }[]
          ).map((arrow, idx) => (
            <mesh
              key={idx}
              position={arrow.pos}
              rotation={arrow.rot}
              onPointerDown={(e) => onStartDrag('move', e)}
            >
              <coneGeometry args={[0.075, 0.22, 14]} />
              <meshBasicMaterial color={arrow.color} />
            </mesh>
          ))}
        </group>
      )}

      {editMode === 'rotate' && (
        <group name="gizmo-rotate">
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerDown={(e) => onStartDrag('rotate', e)}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'ew-resize';
            }}
            onPointerOut={() => {
              if (!isTransforming) document.body.style.cursor = 'auto';
            }}
          >
            <ringGeometry args={[radius - 0.16, radius + 0.18, 64]} />
            <meshBasicMaterial color="#b45309" transparent opacity={0.12} depthWrite={false} />
          </mesh>

          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radius - 0.02, radius + 0.02, 64]} />
            <meshBasicMaterial color="#b45309" />
          </mesh>

          <mesh
            position={[0, 0.025, radius]}
            onPointerDown={(e) => onStartDrag('rotate', e)}
          >
            <sphereGeometry args={[0.08, 16, 16]} />
            <meshBasicMaterial color="#b45309" />
          </mesh>
        </group>
      )}

      {isTransforming && (
        <Html position={[0, 0.95, 0]} center style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded-md border border-stone-700/40 bg-stone-900/90 px-2 py-1 text-[11px] font-medium text-white shadow-md tabular-nums">
            {editMode === 'move' ? (
              <>
                {displayPos[0].toFixed(2)} m, {displayPos[2].toFixed(2)} m
                {snapEnabled ? ' · Snap' : ''}
                {transientTransform?.wasClamped ? ' · Wall Limit' : ''}
              </>
            ) : (
              <>
                {Math.round(radToYawDeg(displayRotY))}°
                {snapEnabled ? ' · 15° Snap' : ''}
                {transientTransform?.wasClamped ? ' · Clamped' : ''}
              </>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
