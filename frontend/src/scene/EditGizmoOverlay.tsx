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
  const dragPreviewSpatial = useStudioStore((s) => s.dragPreviewSpatial);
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

  const hasCollision = Boolean(isTransforming && dragPreviewSpatial?.blocking);
  const hasDoorWarn = Boolean(
    isTransforming && !hasCollision && (dragPreviewSpatial?.doorConflictIds.length ?? 0) > 0,
  );
  const padColor = hasCollision ? '#dc2626' : hasDoorWarn ? '#f59e0b' : '#d97706';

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
              color={padColor}
              transparent
              opacity={hasCollision ? 0.3 : isTransforming ? 0.24 : 0.14}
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
          <div className="flex flex-col items-center gap-1">
            <div
              className={`whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-medium text-white shadow-md tabular-nums ${
                hasCollision
                  ? 'border-red-300/40 bg-red-800/95'
                  : 'border-stone-700/40 bg-stone-900/90'
              }`}
            >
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
            {dragPreviewSpatial?.message && (
              <div
                className={`whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium text-white shadow-sm ${
                  hasCollision
                    ? 'bg-red-700/95'
                    : hasDoorWarn
                      ? 'bg-amber-700/95'
                      : 'bg-emerald-700/95'
                }`}
              >
                {dragPreviewSpatial.message}
              </div>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
