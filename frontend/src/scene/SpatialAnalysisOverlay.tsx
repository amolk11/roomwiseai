import { useEffect, useMemo, useRef } from 'react';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { getFurnitureOBB } from '../spatial/obb';
import type { OBB2D } from '../spatial/types';
import {
  selectDisplayedProject,
  selectDisplayedSpatialReport,
  useStudioStore,
} from '../state/useStudioStore';

function OBBQuadOutline({
  obb,
  y,
  color,
  fillOpacity = 0.16,
  dashed = false,
  lineWidth = 2,
}: {
  obb: OBB2D;
  y: number;
  color: string;
  fillOpacity?: number;
  dashed?: boolean;
  lineWidth?: number;
}) {
  const points = useMemo<[number, number, number][]>(() => {
    const c = obb.corners;
    if (c.length < 4) return [];
    return [
      [c[0]![0], y, c[0]![1]],
      [c[1]![0], y, c[1]![1]],
      [c[2]![0], y, c[2]![1]],
      [c[3]![0], y, c[3]![1]],
      [c[0]![0], y, c[0]![1]],
    ];
  }, [obb.corners, y]);

  const yaw = Math.atan2(obb.axes[1][0], obb.axes[1][1]);

  return (
    <group>
      <Line
        points={points}
        color={color}
        lineWidth={lineWidth}
        dashed={dashed}
        dashSize={0.14}
        gapSize={0.08}
      />
      {fillOpacity > 0 && (
        <mesh
          position={[obb.center[0], y - 0.001, obb.center[1]]}
          rotation={[-Math.PI / 2, 0, -yaw]}
          raycast={() => null}
        >
          <planeGeometry args={[obb.halfExtents[0] * 2, obb.halfExtents[1] * 2]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={fillOpacity}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      )}
    </group>
  );
}

function CirculationGridInstanced({
  showWalkable,
  showReachable,
  showUnreachable,
}: {
  showWalkable: boolean;
  showReachable: boolean;
  showUnreachable: boolean;
}) {
  const circulation = useStudioStore((s) => selectDisplayedSpatialReport(s).circulation);
  const meshRef = useRef<THREE.InstancedMesh | null>(null);

  const visibleCells = useMemo(() => {
    const indices: number[] = [];
    const { cellStates } = circulation;
    for (let i = 0; i < cellStates.length; i++) {
      const st = cellStates[i]!;
      if (st === 2 || st === 3) {
        if (showReachable || showWalkable) indices.push(i);
      } else if (st === 1) {
        if (showUnreachable || showWalkable) indices.push(i);
      }
    }
    return indices;
  }, [circulation, showWalkable, showReachable, showUnreachable]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let k = 0; k < visibleCells.length; k++) {
      const idx = visibleCells[k]!;
      const st = circulation.cellStates[idx]!;
      dummy.position.set(
        circulation.cellCentersX[idx]!,
        0.007,
        circulation.cellCentersZ[idx]!,
      );
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);

      if (st === 3) {
        color.set('#059669'); // Doorway seed
      } else if (st === 2) {
        color.set('#10b981'); // Doorway-reachable walkable cell
      } else {
        color.set('#d97706'); // Walkable but unreachable cell
      }
      mesh.setColorAt(k, color);
    }

    mesh.count = visibleCells.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [circulation, visibleCells]);

  if (visibleCells.length === 0) return null;

  return (
    <instancedMesh
      key={`circ-grid-${circulation.rows}x${circulation.cols}`}
      ref={meshRef}
      args={[undefined, undefined, Math.max(1, circulation.rows * circulation.cols)]}
      raycast={() => null}
    >
      <planeGeometry args={[circulation.cellSize * 0.86, circulation.cellSize * 0.86]} />
      <meshBasicMaterial transparent opacity={0.34} depthWrite={false} />
    </instancedMesh>
  );
}

/**
 * 3D spatial analysis visualization layer integrated cleanly above the interior floor plane.
 * Never alters authoritative geometry, blocks raycasts, or renders in Presentation Mode.
 */
export function SpatialAnalysisOverlay() {
  const project = useStudioStore(selectDisplayedProject);
  const spatialReport = useStudioStore(selectDisplayedSpatialReport);
  const analysisOverlaysActive = useStudioStore((s) => s.analysisOverlaysActive);
  const spatialLayers = useStudioStore((s) => s.spatialLayers);
  const selectedViolationId = useStudioStore((s) => s.selectedViolationId);
  const dragPreviewSpatial = useStudioStore((s) => s.dragPreviewSpatial);
  const isTransforming = useStudioStore((s) => s.isTransforming);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);

  const collidingItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of spatialReport.collisions) {
      if (c.blocking) {
        ids.add(c.idA);
        ids.add(c.idB);
      }
    }
    return ids;
  }, [spatialReport.collisions]);

  const selectedViolation = useMemo(
    () => spatialReport.violations.find((v) => v.id === selectedViolationId) ?? null,
    [spatialReport.violations, selectedViolationId],
  );

  if (isPresentationMode || viewMode === 'walkthrough' || vrSessionActive) {
    return null;
  }

  const showDragPreview = Boolean(isTransforming && dragPreviewSpatial);
  const showAnyAnalysis = analysisOverlaysActive;

  if (!showDragPreview && !showAnyAnalysis) {
    return null;
  }

  const showGrid =
    showAnyAnalysis &&
    (spatialLayers.walkableGrid ||
      spatialLayers.reachableRegions ||
      spatialLayers.unreachableRegions);

  return (
    <group name="spatial-analysis-overlay">
      {/* Live interactive drag collision/doorway feedback (shown during active pointer drag) */}
      {showDragPreview && dragPreviewSpatial && (
        <group name="drag-spatial-preview">
          <OBBQuadOutline
            obb={dragPreviewSpatial.itemOBB}
            y={0.02}
            color={
              dragPreviewSpatial.blocking
                ? '#dc2626'
                : dragPreviewSpatial.doorConflictIds.length > 0
                  ? '#f59e0b'
                  : '#10b981'
            }
            fillOpacity={0.18}
            lineWidth={2.5}
          />
          {dragPreviewSpatial.collidingIds.map((cid) => {
            const item = project.furniture.find((f) => f.id === cid);
            const obb = item ? getFurnitureOBB(item) : null;
            if (!obb) return null;
            return (
              <OBBQuadOutline
                key={`drag-hit-${cid}`}
                obb={obb}
                y={0.021}
                color="#dc2626"
                fillOpacity={0.22}
                lineWidth={2.5}
              />
            );
          })}
        </group>
      )}

      {showAnyAnalysis && (
        <>
          {/* Walkable / Reachable / Unreachable 0.10 m occupancy grid (single InstancedMesh) */}
          {showGrid && (
            <CirculationGridInstanced
              showWalkable={spatialLayers.walkableGrid}
              showReachable={spatialLayers.reachableRegions}
              showUnreachable={spatialLayers.unreachableRegions}
            />
          )}

          {/* Furniture footprints */}
          {spatialLayers.footprints &&
            project.furniture.map((item) => {
              const obb = getFurnitureOBB(item);
              if (!obb) return null;
              const isColliding = collidingItemIds.has(item.id);
              return (
                <OBBQuadOutline
                  key={`fp-${item.id}`}
                  obb={obb}
                  y={0.012}
                  color={isColliding ? '#dc2626' : '#57534e'}
                  fillOpacity={isColliding ? 0.24 : 0.05}
                  lineWidth={isColliding ? 2.5 : 1.4}
                />
              );
            })}

          {/* Functional furniture clearance zones */}
          {spatialLayers.clearances &&
            spatialReport.clearanceZones
              .filter((z) => z.sourceKind === 'furniture')
              .map((zone) => (
                <OBBQuadOutline
                  key={zone.id}
                  obb={zone.obb}
                  y={0.014}
                  color={zone.satisfied ? '#16a34a' : '#d97706'}
                  fillOpacity={zone.satisfied ? 0.08 : 0.16}
                  dashed={!zone.satisfied}
                  lineWidth={1.6}
                />
              ))}

          {/* Doorway approach zones */}
          {spatialLayers.doorwayZones &&
            spatialReport.clearanceZones
              .filter((z) => z.zoneType === 'door-approach')
              .map((zone) => {
                const det = spatialReport.doorways.find((d) => d.openingId === zone.sourceId);
                const color =
                  det?.status === 'blocked'
                    ? '#dc2626'
                    : det?.status === 'partial-obstruction'
                      ? '#d97706'
                      : '#16a34a';
                return (
                  <OBBQuadOutline
                    key={zone.id}
                    obb={zone.obb}
                    y={0.015}
                    color={color}
                    fillOpacity={det?.status === 'clear' ? 0.1 : 0.22}
                    dashed={det?.status !== 'clear'}
                    lineWidth={2}
                  />
                );
              })}

          {/* Window glazing & floor approach zones */}
          {spatialLayers.windowZones &&
            spatialReport.clearanceZones
              .filter((z) => z.zoneType === 'window-access')
              .map((zone) => {
                const det = spatialReport.windows.find((w) => w.openingId === zone.sourceId);
                const color = det?.physicallyObstructed
                  ? '#dc2626'
                  : det?.floorAccessObstructed
                    ? '#0284c7'
                    : '#16a34a';
                return (
                  <OBBQuadOutline
                    key={zone.id}
                    obb={zone.obb}
                    y={0.014}
                    color={color}
                    fillOpacity={0.1}
                    dashed={Boolean(det?.physicallyObstructed || det?.floorAccessObstructed)}
                    lineWidth={1.6}
                  />
                );
              })}

          {/* Reconstructed grid minimum-step circulation paths */}
          {spatialLayers.circulationPaths &&
            spatialReport.circulation.sampledPaths.map((p) => {
              if (p.points.length < 2) return null;
              const pts: [number, number, number][] = p.points.map(([px, pz]) => [px, 0.022, pz]);
              return (
                <Line
                  key={`path-${p.targetZoneId}`}
                  points={pts}
                  color="#047857"
                  lineWidth={2.2}
                />
              );
            })}

          {/* Focused / selected violation highlight */}
          {selectedViolation &&
            selectedViolation.overlayZones.map((zoneOBB, i) => (
              <OBBQuadOutline
                key={`sel-viol-${selectedViolation.id}-${i}`}
                obb={zoneOBB}
                y={0.025}
                color={selectedViolation.severity === 'error' ? '#dc2626' : '#d97706'}
                fillOpacity={0.26}
                lineWidth={3}
              />
            ))}

          {selectedViolation && (
            <Html
              position={[
                selectedViolation.focusPoint[0],
                Math.max(0.65, selectedViolation.focusPoint[1] + 0.5),
                selectedViolation.focusPoint[2],
              ]}
              center
              style={{ pointerEvents: 'none' }}
            >
              <div
                className={`whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold text-white shadow-md ${
                  selectedViolation.severity === 'error'
                    ? 'border-red-300/40 bg-red-800/95'
                    : selectedViolation.severity === 'warning'
                      ? 'border-amber-300/40 bg-amber-800/95'
                      : 'border-sky-300/40 bg-sky-900/95'
                }`}
              >
                {selectedViolation.title}
                {selectedViolation.actualValue !== undefined &&
                  selectedViolation.requiredValue !== undefined && (
                    <span className="ml-1.5 font-normal opacity-90 tabular-nums">
                      ({selectedViolation.actualValue.toFixed(2)} /{' '}
                      {selectedViolation.requiredValue.toFixed(2)}{' '}
                      {selectedViolation.measurementUnit === 'm' ? 'm' : ''})
                    </span>
                  )}
              </div>
            </Html>
          )}
        </>
      )}
    </group>
  );
}
