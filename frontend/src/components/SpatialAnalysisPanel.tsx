import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Eye,
  Info,
  ShieldAlert,
} from 'lucide-react';
import {
  selectDisplayedSpatialReport,
  useStudioStore,
  type SpatialOverlayLayerKey,
} from '../state/useStudioStore';

const LAYER_CONTROLS: { key: SpatialOverlayLayerKey; label: string; hint: string }[] = [
  { key: 'footprints', label: 'Collision Footprints', hint: 'Oriented furniture bounding boxes' },
  { key: 'clearances', label: 'Clearance Zones', hint: 'Bed, wardrobe, desk & chair access' },
  { key: 'doorwayZones', label: 'Door Access', hint: '0.90 m inward doorway approach zones' },
  { key: 'windowZones', label: 'Window Zones', hint: 'Sill obstruction & floor access check' },
  { key: 'walkableGrid', label: 'Walkable Floor Grid', hint: '0.10 m cells (0.44 m body envelope)' },
  { key: 'reachableRegions', label: 'Reachable Floor', hint: 'Cells reachable from doorway seeds' },
  { key: 'unreachableRegions', label: 'Unreachable Pockets', hint: 'Walkable but isolated floor areas' },
  { key: 'circulationPaths', label: 'Circulation Paths', hint: 'Min-step grid paths to zones' },
];

export function SpatialAnalysisPanel() {
  const report = useStudioStore(selectDisplayedSpatialReport);
  const optimizationPreview = useStudioStore((s) => s.optimizationPreview);
  const analysisOverlaysActive = useStudioStore((s) => s.analysisOverlaysActive);
  const spatialLayers = useStudioStore((s) => s.spatialLayers);
  const selectedViolationId = useStudioStore((s) => s.selectedViolationId);
  const setAnalysisOverlaysActive = useStudioStore((s) => s.setAnalysisOverlaysActive);
  const toggleSpatialLayer = useStudioStore((s) => s.toggleSpatialLayer);
  const focusViolation = useStudioStore((s) => s.focusViolation);
  const selectViolation = useStudioStore((s) => s.selectViolation);

  const { ergonomics, circulation, violations, summary } = report;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-3 text-xs">
      {/* Physical Feasibility & Heuristic Scorecard */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
              Spatial Assessment
            </span>
            {optimizationPreview && (
              <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-900">
                Option #{optimizationPreview.candidate.rank} Preview
              </span>
            )}
            <div className="mt-1 flex items-center gap-1.5">
              {report.physicallyFeasible ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-red-600" />
              )}
              <span
                className={`text-xs font-semibold ${
                  report.physicallyFeasible ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {report.physicallyFeasible ? 'Physically Feasible' : 'Physical Conflict Detected'}
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="block text-[10px] text-stone-400">
              {ergonomics.isPartialScore ? 'Partial Score' : 'Heuristic Score'}
            </span>
            <span className="text-lg font-bold text-stone-900 tabular-nums">
              {ergonomics.overallScore !== null ? `${ergonomics.overallScore}` : '—'}
              {ergonomics.overallScore !== null && (
                <span className="text-[11px] font-normal text-stone-400">/100</span>
              )}
            </span>
          </div>
        </div>

        {/* Legacy repair notice */}
        {summary.legacyOverlapPairKeys.length > 0 && (
          <div className="mt-2 rounded-lg border border-red-200 bg-red-50/80 px-2.5 py-2 text-[11px] text-red-900">
            <p className="font-semibold">Repair Guidance</p>
            <p className="mt-0.5 leading-snug">
              {summary.legacyOverlapPairKeys.length} physical overlap(s) detected. You can drag or
              adjust conflicting items apart to resolve them step by step.
            </p>
          </div>
        )}

        {/* Sub-score bars */}
        <dl className="mt-3 space-y-2 border-t border-stone-100 pt-2.5 text-[11px]">
          {[
            {
              label: 'Physical Clearance (35%)',
              val: ergonomics.subScores.physicalClearance,
            },
            {
              label: 'Functional Access (30%)',
              val: ergonomics.subScores.functionalAccess,
            },
            {
              label: 'Circulation Ratio (25%)',
              val: ergonomics.subScores.circulation,
            },
            {
              label: 'Daylight Proximity Heuristic (10%)',
              val: ergonomics.subScores.daylightProximityHeuristic,
            },
          ].map((row) => (
            <div key={row.label}>
              <div className="flex justify-between text-stone-600">
                <span>{row.label}</span>
                <span className="font-semibold text-stone-800 tabular-nums">
                  {row.val !== null ? `${Math.round(row.val * 100)}%` : 'N/A'}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className={`h-full rounded-full ${
                    row.val === null
                      ? 'bg-stone-300'
                      : row.val >= 0.8
                        ? 'bg-emerald-600'
                        : row.val >= 0.55
                          ? 'bg-amber-600'
                          : 'bg-red-600'
                  }`}
                  style={{ width: `${row.val !== null ? Math.round(row.val * 100) : 0}%` }}
                />
              </div>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[10px] leading-snug text-stone-400">
          Simplified OBB proxies &amp; design heuristics (not building codes or lux simulation).
        </p>
      </section>

      {/* Circulation & Floor Telemetry */}
      <section className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-600 uppercase">
            <Activity className="h-3.5 w-3.5 text-amber-700" />
            Floor &amp; Circulation ({circulation.cellSize.toFixed(2)} m grid)
          </h4>
          <span className="text-[10px] text-stone-400 tabular-nums">
            {circulation.cols}×{circulation.rows}
          </span>
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-lg bg-stone-50 p-2">
            <dt className="text-[10px] text-stone-500">Total / Occupied (Est.)</dt>
            <dd className="font-semibold text-stone-900 tabular-nums">
              {circulation.totalFloorAreaM2.toFixed(2)} / {circulation.occupiedFloorAreaEstimateM2.toFixed(2)} m²
            </dd>
          </div>
          <div className="rounded-lg bg-stone-50 p-2">
            <dt className="text-[10px] text-stone-500">Free / Walkable (Est.)</dt>
            <dd className="font-semibold text-stone-900 tabular-nums">
              {circulation.freeFloorAreaEstimateM2.toFixed(2)} / {circulation.walkableFloorAreaEstimateM2.toFixed(2)} m²
            </dd>
          </div>
          <div className="rounded-lg bg-stone-50 p-2">
            <dt className="text-[10px] text-stone-500">Accessible / Walkable</dt>
            <dd className="font-semibold text-stone-900 tabular-nums">
              {circulation.accessibleWalkableRatio !== null
                ? `${Math.round(circulation.accessibleWalkableRatio * 100)}% (${circulation.accessibleFloorAreaEstimateM2.toFixed(2)} m²)`
                : 'Unavailable'}
            </dd>
          </div>
          <div className="rounded-lg bg-stone-50 p-2">
            <dt className="text-[10px] text-stone-500">Reachable Targets</dt>
            <dd className="font-semibold text-stone-900 tabular-nums">
              {circulation.available
                ? `${circulation.reachableFurnitureZoneIds.length} / ${
                    circulation.reachableFurnitureZoneIds.length +
                    circulation.unreachableFurnitureZoneIds.length
                  }`
                : 'Unavailable'}
            </dd>
          </div>
        </dl>

        {report.doorways.length > 0 && (
          <div className="mt-2 space-y-1 border-t border-stone-100 pt-2 text-[11px]">
            {report.doorways.map((d) => (
              <div key={d.openingId} className="flex items-center justify-between gap-2">
                <span className="truncate text-stone-700">{d.label}</span>
                <span
                  className={`rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    d.status === 'clear'
                      ? 'bg-emerald-50 text-emerald-700'
                      : d.status === 'partial-obstruction'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-red-50 text-red-700'
                  }`}
                >
                  {d.status === 'clear'
                    ? 'Clear'
                    : d.status === 'partial-obstruction'
                      ? 'Partial'
                      : 'Blocked'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Independent Overlay Toggles */}
      <section className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-600 uppercase">
            <Eye className="h-3.5 w-3.5 text-stone-500" />
            Viewport Layers
          </h4>
          <button
            type="button"
            onClick={() => setAnalysisOverlaysActive(!analysisOverlaysActive)}
            className="text-[10px] font-medium text-amber-800 hover:underline"
          >
            {analysisOverlaysActive ? 'Hide All' : 'Show Layers'}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-1 gap-1.5">
          {LAYER_CONTROLS.map((ctrl) => {
            const active = analysisOverlaysActive && spatialLayers[ctrl.key];
            return (
              <label
                key={ctrl.key}
                title={ctrl.hint}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50/70 px-2.5 py-1.5 hover:bg-stone-100"
              >
                <span className="text-[11px] font-medium text-stone-700">{ctrl.label}</span>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleSpatialLayer(ctrl.key)}
                  aria-label={`Toggle ${ctrl.label}`}
                  className="h-3.5 w-3.5 accent-amber-700"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* Structured Violations List */}
      <section className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-semibold tracking-wide text-stone-600 uppercase">
            Findings ({violations.length})
          </h4>
          {selectedViolationId && (
            <button
              type="button"
              onClick={() => selectViolation(null)}
              className="text-[10px] font-medium text-stone-500 hover:text-stone-800"
            >
              Clear focus
            </button>
          )}
        </div>

        {violations.length === 0 ? (
          <p className="mt-2 text-[11px] text-emerald-700">
            No spatial conflicts, clearance shortfalls, or circulation issues detected.
          </p>
        ) : (
          <ul aria-label="Spatial findings list" className="mt-2 space-y-2">
            {violations.map((v) => {
              const selected = selectedViolationId === v.id;
              return (
                <li
                  key={v.id}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    selected
                      ? 'border-amber-700/50 bg-amber-50/60'
                      : v.severity === 'error'
                        ? 'border-red-200 bg-red-50/40'
                        : v.severity === 'warning'
                          ? 'border-amber-200 bg-amber-50/30'
                          : 'border-stone-200 bg-stone-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-start gap-1.5">
                      {v.severity === 'error' ? (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                      ) : v.severity === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      ) : (
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
                      )}
                      <div>
                        <p className="text-[11px] font-semibold text-stone-900">{v.title}</p>
                        <p className="mt-0.5 text-[10px] font-medium tracking-wide text-stone-500 uppercase">
                          {v.category} · {v.blocking ? 'Blocking' : 'Advisory'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => focusViolation(v.id)}
                      title="Highlight and focus violation in viewport"
                      aria-label={`Focus violation ${v.title}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-stone-700 hover:bg-stone-100"
                    >
                      <Crosshair className="h-3 w-3" />
                      Focus
                    </button>
                  </div>

                  <p className="mt-1.5 text-[11px] leading-snug text-stone-700">{v.explanation}</p>
                  <p className="mt-1 text-[10px] text-stone-500">
                    <strong className="font-medium text-stone-600">Fix:</strong> {v.suggestedAction}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
