import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Play,
  Sliders,
  Sparkles,
  Square,
  Unlock,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { OPTIMIZATION_PRESETS } from '../optimization/config';
import type { OptimizationPresetId, OptimizationWeights } from '../optimization/types';
import { validateAndNormalizeWeights } from '../optimization/utility';
import { useStudioStore } from '../state/useStudioStore';

function pct(v: number | null): string {
  if (v === null) return 'N/A';
  return `${Math.round(v * 100)}%`;
}

function deltaStr(v: number | null, isPct = true): string {
  if (v === null) return '—';
  const scaled = isPct ? Math.round(v * 100) : Math.round(v);
  if (scaled === 0) return '0';
  return `${scaled > 0 ? '+' : ''}${scaled}${isPct ? '%' : ''}`;
}

export function OptimizationPanel() {
  const project = useStudioStore((s) => s.project);
  const spatialReport = useStudioStore((s) => s.spatialReport);
  const optimizationLocks = useStudioStore((s) => s.optimizationLocks);
  const optimizationPreferences = useStudioStore((s) => s.optimizationPreferences);
  const optimizationRunning = useStudioStore((s) => s.optimizationRunning);
  const optimizationProgress = useStudioStore((s) => s.optimizationProgress);
  const optimizationResult = useStudioStore((s) => s.optimizationResult);
  const optimizationPreview = useStudioStore((s) => s.optimizationPreview);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);

  const toggleFurnitureLock = useStudioStore((s) => s.toggleFurnitureLock);
  const lockSelectedFurniture = useStudioStore((s) => s.lockSelectedFurniture);
  const clearOptimizationLocks = useStudioStore((s) => s.clearOptimizationLocks);
  const setOptimizationPreset = useStudioStore((s) => s.setOptimizationPreset);
  const setOptimizationWeights = useStudioStore((s) => s.setOptimizationWeights);
  const setOptimizationOptions = useStudioStore((s) => s.setOptimizationOptions);
  const startOptimization = useStudioStore((s) => s.startOptimization);
  const cancelOptimization = useStudioStore((s) => s.cancelOptimization);
  const previewOptimizationCandidate = useStudioStore((s) => s.previewOptimizationCandidate);
  const cancelOptimizationPreview = useStudioStore((s) => s.cancelOptimizationPreview);
  const applyOptimizationCandidate = useStudioStore((s) => s.applyOptimizationCandidate);

  const [showAdvanced, setShowAdvanced] = useState(false);

  const lockableItems = project.furniture.filter((f) => {
    const cat = getCatalogItem(f.catalogId);
    return cat?.placementType === 'floor' && !f.supportId;
  });

  const hasDoors = project.openings.some((o) => o.kind === 'door');
  const hasWindows = project.openings.some((o) => o.kind === 'window');
  const normCheck = validateAndNormalizeWeights(optimizationPreferences.weights, {
    ergonomics: true,
    spaceUtilization: true,
    circulation: hasDoors,
    daylightProximity: hasWindows,
    userPreferences: true,
  });

  const handleWeightChange = (key: keyof OptimizationWeights, rawVal: number) => {
    setOptimizationWeights({
      ...optimizationPreferences.weights,
      [key]: Math.max(0, Math.min(1, rawVal)),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-3 text-xs">
      {/* Primary Action & Presets */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-700" />
            <span className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
              Layout Optimization
            </span>
          </div>
          <span className="rounded-sm bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
            Worker
          </span>
        </div>

        <label className="mt-2.5 block">
          <span className="text-[11px] font-medium text-stone-700">Preference Preset</span>
          <select
            aria-label="Optimization Preset"
            value={optimizationPreferences.presetId}
            disabled={optimizationRunning}
            onChange={(e) => setOptimizationPreset(e.target.value as OptimizationPresetId)}
            className="mt-1 w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-800 outline-none focus:border-amber-700 disabled:opacity-60"
          >
            {Object.values(OPTIMIZATION_PRESETS).map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-[10px] leading-relaxed text-stone-500">
          {OPTIMIZATION_PRESETS[optimizationPreferences.presetId].description}
        </p>

        {/* Advanced Weights Toggle */}
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="mt-2.5 flex w-full items-center justify-between rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sliders className="h-3 w-3" />
            Objective Weights &amp; Constraints
          </span>
          {showAdvanced ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showAdvanced && (
          <div className="mt-2.5 space-y-2 rounded-lg border border-stone-100 bg-stone-50 p-2.5">
            {(
              [
                ['ergonomics', 'Ergonomics (E)', true],
                ['spaceUtilization', 'Open Space (S)', true],
                ['circulation', 'Circulation (C)', hasDoors],
                ['daylightProximity', 'Daylight Heuristic (L)', hasWindows],
                ['userPreferences', 'Stability / Pref (P)', true],
              ] as [keyof OptimizationWeights, string, boolean][]
            ).map(([key, label, active]) => (
              <div key={key}>
                <div className="flex items-center justify-between text-[10px]">
                  <span className={active ? 'font-medium text-stone-700' : 'text-stone-400'}>
                    {label} {!active && '(Unavailable)'}
                  </span>
                  <span className="font-semibold tabular-nums text-stone-700">
                    Eff: {Math.round(normCheck.effective[key] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label={`Weight ${label}`}
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={optimizationRunning}
                  value={optimizationPreferences.weights[key]}
                  onChange={(e) => handleWeightChange(key, parseFloat(e.target.value))}
                  className="mt-0.5 h-1.5 w-full accent-amber-700"
                />
              </div>
            ))}

            {!normCheck.valid && (
              <p className="text-[10px] font-medium text-red-700">
                At least one active objective weight must be positive.
              </p>
            )}

            <label className="flex items-center gap-2 pt-1 text-[11px] text-stone-700">
              <input
                type="checkbox"
                checked={optimizationPreferences.prioritizeWindowWorkspace}
                disabled={optimizationRunning}
                onChange={(e) =>
                  setOptimizationOptions({ prioritizeWindowWorkspace: e.target.checked })
                }
                className="accent-amber-700"
              />
              Prioritize study desk near window
            </label>

            <label className="flex items-center gap-2 text-[11px] text-stone-700">
              <input
                type="checkbox"
                checked={optimizationPreferences.requireAllDoorsAccessible}
                disabled={optimizationRunning}
                onChange={(e) =>
                  setOptimizationOptions({ requireAllDoorsAccessible: e.target.checked })
                }
                className="accent-amber-700"
              />
              Require unobstructed doorway entry
            </label>
          </div>
        )}

        {/* Start / Cancel Optimization CTA */}
        <div className="mt-3 flex gap-2">
          {!optimizationRunning ? (
            <button
              type="button"
              disabled={!normCheck.valid}
              onClick={() => startOptimization()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Optimize Layout
            </button>
          ) : (
            <button
              type="button"
              onClick={cancelOptimization}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100"
            >
              <Square className="h-3.5 w-3.5" />
              Cancel Search
            </button>
          )}
        </div>

        {/* Live Worker Progress */}
        {optimizationRunning && optimizationProgress && (
          <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-2">
            <div className="flex items-center justify-between text-[10px] font-medium text-amber-900">
              <span className="capitalize">{optimizationProgress.phase}…</span>
              <span className="tabular-nums">
                {optimizationProgress.evaluatedCount}/{optimizationProgress.maxEvaluations} evals
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-amber-200">
              <div
                className="h-full bg-amber-700 transition-all duration-150"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (optimizationProgress.evaluatedCount /
                        Math.max(1, optimizationProgress.maxEvaluations)) *
                        100,
                    ),
                  )}%`,
                }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-amber-800">
              <span>Feasible archive: {optimizationProgress.feasibleFound}</span>
              <span className="tabular-nums">{optimizationProgress.elapsedMs} ms</span>
            </div>
          </div>
        )}
      </section>

      {/* Locked Furniture Selection */}
      <section className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
            Locked Items ({optimizationLocks.length})
          </span>
          <div className="flex items-center gap-2">
            {selectedItemId && (
              <button
                type="button"
                onClick={lockSelectedFurniture}
                className="text-[10px] font-medium text-amber-800 hover:underline"
              >
                Lock Selected
              </button>
            )}
            {optimizationLocks.length > 0 && (
              <button
                type="button"
                onClick={clearOptimizationLocks}
                className="text-[10px] font-medium text-stone-500 hover:underline"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-0.5">
          {lockableItems.map((item) => {
            const locked = optimizationLocks.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`Lock ${item.label}`}
                aria-pressed={locked}
                disabled={optimizationRunning}
                onClick={() => toggleFurnitureLock(item.id)}
                className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-left text-[11px] transition-colors ${
                  locked
                    ? 'border-amber-700/40 bg-amber-50 text-amber-950'
                    : 'border-stone-100 bg-stone-50/70 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <span className="truncate font-medium">{item.label}</span>
                {locked ? (
                  <Lock className="h-3 w-3 shrink-0 text-amber-700" />
                ) : (
                  <Unlock className="h-3 w-3 shrink-0 text-stone-400" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Results & Baseline Comparison */}
      {optimizationResult && (
        <section className="mt-3 space-y-2.5">
          {/* Status Banner */}
          <div
            className={`rounded-xl border p-2.5 text-[11px] ${
              optimizationResult.status === 'COMPLETED_WITH_IMPROVEMENTS' ||
              optimizationResult.status === 'COMPLETED_WITH_FEASIBLE_ALTERNATIVES'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : optimizationResult.status === 'NO_IMPROVEMENT_FOUND'
                  ? 'border-stone-200 bg-stone-100 text-stone-800'
                  : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {optimizationResult.status === 'COMPLETED_WITH_IMPROVEMENTS' ||
              optimizationResult.status === 'COMPLETED_WITH_FEASIBLE_ALTERNATIVES' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              ) : (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <div>
                <p className="font-semibold">{optimizationResult.message}</p>
                <p className="mt-0.5 text-[10px] opacity-80">
                  Evaluated {optimizationResult.diagnostics.totalGenerated} candidates ·{' '}
                  {optimizationResult.diagnostics.stage6FullAnalyses} full analyses ·{' '}
                  {optimizationResult.diagnostics.elapsedMs} ms
                </p>
              </div>
            </div>
            {optimizationResult.diagnostics.infeasibilityReasons.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px]">
                {optimizationResult.diagnostics.infeasibilityReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Current Layout Baseline */}
          {optimizationResult.baselineCandidate && (
            <div className="rounded-xl border border-stone-200 bg-white p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                  Current Baseline
                </span>
                <span className="text-[11px] font-bold tabular-nums text-stone-900">
                  U = {pct(optimizationResult.baselineCandidate.utility.compositeUtility)} · Score{' '}
                  {spatialReport.ergonomics.overallScore ?? 'N/A'}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-[10px] text-stone-600">
                <div className="rounded bg-stone-50 py-1">
                  <div>Erg</div>
                  <div className="font-semibold text-stone-800">
                    {pct(optimizationResult.baselineCandidate.utility.subScores.ergonomics)}
                  </div>
                </div>
                <div className="rounded bg-stone-50 py-1">
                  <div>Space</div>
                  <div className="font-semibold text-stone-800">
                    {pct(optimizationResult.baselineCandidate.utility.subScores.spaceUtilization)}
                  </div>
                </div>
                <div className="rounded bg-stone-50 py-1">
                  <div>Circ</div>
                  <div className="font-semibold text-stone-800">
                    {pct(optimizationResult.baselineCandidate.utility.subScores.circulation)}
                  </div>
                </div>
                <div className="rounded bg-stone-50 py-1">
                  <div>Light</div>
                  <div className="font-semibold text-stone-800">
                    {pct(optimizationResult.baselineCandidate.utility.subScores.daylightProximity)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Ranked Candidate Cards */}
          {optimizationResult.recommendations.map((cand) => {
            const isPreviewing = optimizationPreview?.candidate.id === cand.id;
            return (
              <div
                key={cand.id}
                className={`rounded-xl border p-2.5 transition-colors ${
                  isPreviewing
                    ? 'border-amber-600 bg-amber-50/60 shadow-xs'
                    : 'border-stone-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-stone-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Option #{cand.rank}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        cand.classification === 'feasilization-repair'
                          ? 'bg-emerald-100 text-emerald-800'
                          : cand.classification === 'improved'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {cand.classification === 'feasilization-repair'
                        ? 'Feasible Repair'
                        : cand.classification === 'improved'
                          ? 'Improved'
                          : 'Trade-off'}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold tabular-nums text-stone-900">
                    U = {pct(cand.utility.compositeUtility)}{' '}
                    <span
                      className={
                        cand.deltasFromBaseline.utilityDelta >= 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }
                    >
                      ({deltaStr(cand.deltasFromBaseline.utilityDelta * 100, false)} pp)
                    </span>
                  </span>
                </div>

                {/* Sub-Metric Deltas */}
                <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[10px]">
                  <div className="rounded bg-stone-50 px-1 py-1">
                    <div className="text-stone-500">Erg</div>
                    <div className="font-semibold text-stone-800">
                      {pct(cand.utility.subScores.ergonomics)}
                    </div>
                    <div className="text-[9px] text-stone-500">
                      {deltaStr(cand.deltasFromBaseline.ergonomicsDelta)}
                    </div>
                  </div>
                  <div className="rounded bg-stone-50 px-1 py-1">
                    <div className="text-stone-500">Space</div>
                    <div className="font-semibold text-stone-800">
                      {pct(cand.utility.subScores.spaceUtilization)}
                    </div>
                    <div className="text-[9px] text-stone-500">
                      {deltaStr(cand.deltasFromBaseline.spaceUtilizationDelta)}
                    </div>
                  </div>
                  <div className="rounded bg-stone-50 px-1 py-1">
                    <div className="text-stone-500">Circ</div>
                    <div className="font-semibold text-stone-800">
                      {pct(cand.utility.subScores.circulation)}
                    </div>
                    <div className="text-[9px] text-stone-500">
                      {deltaStr(cand.deltasFromBaseline.circulationDelta)}
                    </div>
                  </div>
                  <div className="rounded bg-stone-50 px-1 py-1">
                    <div className="text-stone-500">Score</div>
                    <div className="font-semibold text-stone-800">
                      {cand.spatialSummary.ergonomicScore ?? 'N/A'}
                    </div>
                    <div className="text-[9px] text-stone-500">
                      {deltaStr(cand.deltasFromBaseline.ergonomicScoreDelta, false)}
                    </div>
                  </div>
                </div>

                {/* Explanations */}
                <ul className="mt-2 space-y-0.5 text-[10px] leading-relaxed text-stone-600">
                  {cand.explanations.slice(0, 4).map((line) => (
                    <li key={line} className="flex items-start gap-1">
                      <ArrowRight className="mt-0.5 h-2.5 w-2.5 shrink-0 text-amber-700" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                {/* Preview / Apply Buttons */}
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      isPreviewing
                        ? cancelOptimizationPreview()
                        : previewOptimizationCandidate(cand.id)
                    }
                    className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      isPreviewing
                        ? 'border-amber-700 bg-amber-100 text-amber-950'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    {isPreviewing ? 'Exit Preview' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyOptimizationCandidate(cand.id)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-stone-900 px-2 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-stone-800"
                  >
                    Apply Layout
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
