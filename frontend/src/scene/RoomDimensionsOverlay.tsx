import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { getOpeningWorldCenter, getWallFrame, getWallLabel } from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';

/**
 * Toggleable architectural dimension overlay deriving directly from canonical meters geometry.
 * Automatically hidden in Presentation Mode for uncluttered showcase views.
 */
export function RoomDimensionsOverlay() {
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const openings = useStudioStore((s) => s.project.openings);
  const selectedOpeningId = useStudioStore((s) => s.selectedOpeningId);
  const showDimensionsOverlay = useStudioStore((s) => s.showDimensionsOverlay);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);

  const selectedOpening = useMemo(
    () => openings.find((o) => o.id === selectedOpeningId),
    [openings, selectedOpeningId],
  );

  if (!showDimensionsOverlay || isPresentationMode || viewMode === 'walkthrough' || vrSessionActive) {
    return null;
  }

  const { width, length, height, wallThickness } = dimensions;
  const offset = wallThickness + 0.38;
  const y = 0.025;

  // Width span line positioned outside South wall; Length span line outside East wall
  const widthPoints: [number, number, number][] = [
    [0, y, -offset],
    [width, y, -offset],
  ];
  const lengthPoints: [number, number, number][] = [
    [width + offset, y, 0],
    [width + offset, y, length],
  ];

  const tickWStart: [number, number, number][] = [
    [0, y, -offset + 0.14],
    [0, y, -offset - 0.14],
  ];
  const tickWEnd: [number, number, number][] = [
    [width, y, -offset + 0.14],
    [width, y, -offset - 0.14],
  ];
  const tickLStart: [number, number, number][] = [
    [width + offset - 0.14, y, 0],
    [width + offset + 0.14, y, 0],
  ];
  const tickLEnd: [number, number, number][] = [
    [width + offset - 0.14, y, length],
    [width + offset + 0.14, y, length],
  ];

  const selectedCenter = selectedOpening
    ? getOpeningWorldCenter(selectedOpening, dimensions)
    : null;
  const selectedFrame = selectedOpening
    ? getWallFrame(selectedOpening.wall, dimensions)
    : null;

  return (
    <group name="room-dimensions-overlay">
      {/* Room Width Dimension */}
      <Line points={widthPoints} color="#92400e" lineWidth={1.75} />
      <Line points={tickWStart} color="#92400e" lineWidth={1.75} />
      <Line points={tickWEnd} color="#92400e" lineWidth={1.75} />
      <Html position={[width * 0.5, y + 0.05, -offset - 0.05]} center>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-amber-700/30 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-stone-900 shadow-xs tabular-nums">
          W: {width.toFixed(2)} m
        </div>
      </Html>

      {/* Room Length Dimension */}
      <Line points={lengthPoints} color="#92400e" lineWidth={1.75} />
      <Line points={tickLStart} color="#92400e" lineWidth={1.75} />
      <Line points={tickLEnd} color="#92400e" lineWidth={1.75} />
      <Html position={[width + offset + 0.05, y + 0.05, length * 0.5]} center>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-amber-700/30 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-stone-900 shadow-xs tabular-nums">
          L: {length.toFixed(2)} m
        </div>
      </Html>

      {/* Height Badge at South-West Foreground Corner */}
      <Line
        points={[
          [-offset * 0.75, 0, -offset * 0.75],
          [-offset * 0.75, height, -offset * 0.75],
        ]}
        color="#78716c"
        lineWidth={1.25}
        dashed
        dashSize={0.12}
        gapSize={0.08}
      />
      <Html position={[-offset * 0.75, height * 0.5, -offset * 0.75]} center>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-stone-300 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-stone-700 shadow-2xs tabular-nums">
          H: {height.toFixed(2)} m
        </div>
      </Html>

      {/* Selected Opening Measurements */}
      {selectedOpening && selectedCenter && selectedFrame && (
        <Html
          position={[
            selectedCenter[0] + selectedFrame.inwardNormal[0] * 0.25,
            selectedOpening.sillHeight + selectedOpening.height + 0.24,
            selectedCenter[2] + selectedFrame.inwardNormal[2] * 0.25,
          ]}
          center
        >
          <div className="pointer-events-none whitespace-nowrap rounded-md border border-amber-700/40 bg-amber-950/90 px-2 py-1 text-[10px] font-medium text-amber-50 shadow-sm tabular-nums">
            {getWallLabel(selectedOpening.wall)} · {selectedOpening.width.toFixed(2)} ×{' '}
            {selectedOpening.height.toFixed(2)} m
            {selectedOpening.kind === 'window'
              ? ` · Sill ${selectedOpening.sillHeight.toFixed(2)} m`
              : ' · Floor sill'}
          </div>
        </Html>
      )}
    </group>
  );
}
