import { useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Crosshair, Trash2, X } from 'lucide-react';
import { OPENING_LIMITS } from '../geometry/openings';
import { computeValidNormalizedRange, getWallFrame, getWallLabel } from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';
import type { RoomOpening, WallSide } from '../types/room';
import { ConfirmOpeningDeleteDialog } from './ConfirmOpeningDeleteDialog';

export function SelectedOpeningInspector({ opening }: { opening: RoomOpening }) {
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const furniture = useStudioStore((s) => s.project.furniture);
  const selectOpening = useStudioStore((s) => s.selectOpening);
  const focusOpening = useStudioStore((s) => s.focusOpening);
  const updateOpening = useStudioStore((s) => s.updateOpening);
  const removeOpening = useStudioStore((s) => s.removeOpening);

  const hostFrame = getWallFrame(opening.wall, dimensions);
  const initialCenterM = opening.normalizedPosition * hostFrame.span;

  const [labelInput, setLabelInput] = useState(opening.label);
  const [wallInput, setWallInput] = useState<WallSide>(opening.wall);
  const [centerInput, setCenterInput] = useState(initialCenterM.toFixed(2));
  const [normInput, setNormInput] = useState(opening.normalizedPosition.toFixed(3));
  const [widthInput, setWidthInput] = useState(opening.width.toFixed(2));
  const [heightInput, setHeightInput] = useState(opening.height.toFixed(2));
  const [sillInput, setSillInput] = useState(opening.sillHeight.toFixed(2));
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const linkedFixtures = furniture.filter(
    (f) => f.openingAttachment?.openingId === opening.id,
  );

  const targetFrame = getWallFrame(wallInput, dimensions);
  const parsedDraftW = Number(widthInput.trim());
  const range = computeValidNormalizedRange(
    targetFrame.span,
    Number.isFinite(parsedDraftW) && parsedDraftW > 0 ? parsedDraftW : opening.width,
    OPENING_LIMITS.minCornerMargin,
  );

  const handleWallChange = (nextWall: WallSide) => {
    setWallInput(nextWall);
    const nextFrame = getWallFrame(nextWall, dimensions);
    const curNorm = Number(normInput);
    const norm = Number.isFinite(curNorm) ? Math.min(0.95, Math.max(0.05, curNorm)) : 0.5;
    setCenterInput((norm * nextFrame.span).toFixed(2));
  };

  const handleCenterChange = (val: string) => {
    setCenterInput(val);
    const num = Number(val.trim());
    if (Number.isFinite(num) && targetFrame.span > 0) {
      setNormInput((num / targetFrame.span).toFixed(3));
    }
  };

  const handleNormChange = (val: string) => {
    setNormInput(val);
    const num = Number(val.trim());
    if (Number.isFinite(num)) {
      setCenterInput((num * targetFrame.span).toFixed(2));
    }
  };

  const handleReset = () => {
    setLabelInput(opening.label);
    setWallInput(opening.wall);
    setCenterInput(initialCenterM.toFixed(2));
    setNormInput(opening.normalizedPosition.toFixed(3));
    setWidthInput(opening.width.toFixed(2));
    setHeightInput(opening.height.toFixed(2));
    setSillInput(opening.sillHeight.toFixed(2));
    setDraftError(null);
  };

  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    const w = Number(widthInput.trim());
    const h = Number(heightInput.trim());
    const c = Number(centerInput.trim());
    const sill = opening.kind === 'door' ? 0 : Number(sillInput.trim());

    if (!labelInput.trim()) {
      setDraftError('Opening label cannot be empty.');
      return;
    }
    if (![w, h, c, sill].every((n) => Number.isFinite(n))) {
      setDraftError('Position, width, height, and sill height must be finite numbers.');
      return;
    }

    const res = updateOpening(opening.id, {
      label: labelInput.trim(),
      wall: wallInput,
      normalizedPosition: c / targetFrame.span,
      width: Math.round(w * 100) / 100,
      height: Math.round(h * 100) / 100,
      sillHeight: opening.kind === 'door' ? 0 : Math.round(sill * 100) / 100,
    });

    if (!res.ok) {
      setDraftError(res.error ?? 'Opening update rejected by constraints.');
    } else {
      setDraftError(null);
    }
  };

  const handleDeleteRequest = () => {
    if (linkedFixtures.length > 0) {
      setConfirmDeleteOpen(true);
    } else {
      removeOpening(opening.id);
    }
  };

  return (
    <>
      <div className="space-y-3.5">
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="inline-block rounded-sm bg-amber-700/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase">
                  {opening.kind}
                </span>
                <span className="inline-block rounded-sm bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700">
                  {getWallLabel(opening.wall)} Wall
                </span>
              </div>
              <h3 className="mt-1 text-sm font-semibold text-stone-900">{opening.label}</h3>
              <p className="text-[11px] text-stone-500">Architectural Opening</p>
            </div>
            <button
              type="button"
              onClick={() => selectOpening(null)}
              aria-label="Clear opening selection"
              className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => focusOpening(opening.id)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
            >
              <Crosshair className="h-3 w-3" />
              Focus
            </button>
            <button
              type="button"
              onClick={handleDeleteRequest}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2 py-1.5 text-[11px] font-medium text-red-800 hover:bg-red-100"
            >
              <Trash2 className="h-3 w-3" />
              Delete Opening
            </button>
          </div>
        </div>

        <form onSubmit={handleApply} className="rounded-xl border border-stone-200 bg-white p-3">
          <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Geometry &amp; Placement
          </h4>

          <div className="mt-2.5 space-y-2.5">
            <label className="block">
              <span className="block text-[10px] font-medium text-stone-500">Label</span>
              <input
                type="text"
                aria-label="Opening Label"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 focus:border-amber-700 focus:bg-white focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="block text-[10px] font-medium text-stone-500">Host Wall</span>
              <select
                aria-label="Opening Wall"
                value={wallInput}
                onChange={(e) => handleWallChange(e.target.value as WallSide)}
                className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 focus:border-amber-700 focus:bg-white focus:outline-none"
              >
                {(['north', 'south', 'east', 'west'] as WallSide[]).map((w) => (
                  <option key={w} value={w}>
                    {getWallLabel(w)} ({w === 'north' || w === 'south' ? dimensions.width.toFixed(2) : dimensions.length.toFixed(2)} m)
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] font-medium text-stone-500">Center (m)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Opening Position (m)"
                  value={centerInput}
                  onChange={(e) => handleCenterChange(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] font-medium text-stone-500">
                  Normalized (0–1)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Opening Normalized Position"
                  value={normInput}
                  onChange={(e) => handleNormChange(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            {range.valid && (
              <p className="text-[10px] text-stone-500 tabular-nums">
                Valid center range: {range.minCenter.toFixed(2)}–{range.maxCenter.toFixed(2)} m
              </p>
            )}

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="block text-[10px] font-medium text-stone-500">Width (m)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Opening Width (m)"
                  value={widthInput}
                  onChange={(e) => setWidthInput(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] font-medium text-stone-500">Height (m)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Opening Height (m)"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] font-medium text-stone-500">Sill (m)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Opening Sill Height (m)"
                  disabled={opening.kind === 'door'}
                  value={opening.kind === 'door' ? '0.00' : sillInput}
                  onChange={(e) => setSillInput(e.target.value)}
                  className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {draftError && (
            <div
              role="alert"
              className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-800"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>{draftError}</span>
            </div>
          )}

          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Opening
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </form>

        {linkedFixtures.length > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950">
            <p className="font-semibold">Linked Fixtures ({linkedFixtures.length})</p>
            <p className="mt-0.5 text-amber-900">
              {linkedFixtures.map((f) => f.label).join(', ')} follow this opening automatically
              across moves, wall changes, and deletions.
            </p>
          </section>
        )}
      </div>

      <ConfirmOpeningDeleteDialog
        open={confirmDeleteOpen}
        opening={opening}
        linkedFixtures={linkedFixtures}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          removeOpening(opening.id);
        }}
      />
    </>
  );
}
