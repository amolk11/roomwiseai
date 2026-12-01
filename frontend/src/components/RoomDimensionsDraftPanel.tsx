import { useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Plus, RotateCcw, X } from 'lucide-react';
import { ROOM_LIMITS } from '../geometry/openings';
import { getWallLabel } from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';
import type { RoomDimensions, WallSide } from '../types/room';

function RoomDraftFields({ dimensions }: { dimensions: RoomDimensions }) {
  const project = useStudioStore((s) => s.project);
  const resizeRoom = useStudioStore((s) => s.resizeRoom);

  const [widthStr, setWidthStr] = useState(dimensions.width.toFixed(2));
  const [lengthStr, setLengthStr] = useState(dimensions.length.toFixed(2));
  const [heightStr, setHeightStr] = useState(dimensions.height.toFixed(2));
  const [wallThickStr, setWallThickStr] = useState(dimensions.wallThickness.toFixed(2));
  const [draftError, setDraftError] = useState<string | null>(null);

  const isDirty =
    Math.abs(Number(widthStr) - dimensions.width) > 1e-4 ||
    Math.abs(Number(lengthStr) - dimensions.length) > 1e-4 ||
    Math.abs(Number(heightStr) - dimensions.height) > 1e-4 ||
    Math.abs(Number(wallThickStr) - dimensions.wallThickness) > 1e-4;

  const handleCancel = () => {
    setWidthStr(dimensions.width.toFixed(2));
    setLengthStr(dimensions.length.toFixed(2));
    setHeightStr(dimensions.height.toFixed(2));
    setWallThickStr(dimensions.wallThickness.toFixed(2));
    setDraftError(null);
  };

  const handleApply = (e: FormEvent) => {
    e.preventDefault();
    const w = Number(widthStr.trim());
    const l = Number(lengthStr.trim());
    const h = Number(heightStr.trim());
    const wt = Number(wallThickStr.trim());

    if (![w, l, h, wt].every((n) => Number.isFinite(n))) {
      setDraftError('All room dimensions must be valid finite numbers.');
      return;
    }

    const res = resizeRoom({
      width: Math.round(w * 100) / 100,
      length: Math.round(l * 100) / 100,
      height: Math.round(h * 100) / 100,
      wallThickness: Math.round(wt * 100) / 100,
      floorThickness: dimensions.floorThickness,
    });

    if (!res.ok) {
      setDraftError(res.error ?? 'Room dimensions rejected by layout constraints.');
    } else {
      setDraftError(null);
    }
  };

  const area = (dimensions.width * dimensions.length).toFixed(2);
  const volume = (dimensions.width * dimensions.length * dimensions.height).toFixed(1);
  const doorCount = project.openings.filter((o) => o.kind === 'door').length;
  const windowCount = project.openings.filter((o) => o.kind === 'window').length;

  return (
    <form onSubmit={handleApply} className="rounded-xl border border-stone-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-stone-900">{project.name}</h3>
          <p className="mt-0.5 text-[11px] text-stone-500">
            Parametric Interior Architecture
          </p>
        </div>
        {isDirty && (
          <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
            Draft
          </span>
        )}
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
        <div className="rounded-lg bg-stone-50 p-2">
          <dt className="text-[10px] text-stone-500">Floor Area</dt>
          <dd className="font-semibold text-stone-900 tabular-nums">{area} m²</dd>
        </div>
        <div className="rounded-lg bg-stone-50 p-2">
          <dt className="text-[10px] text-stone-500">Room Volume</dt>
          <dd className="font-semibold text-stone-900 tabular-nums">{volume} m³</dd>
        </div>
        <div className="rounded-lg bg-stone-50 p-2">
          <dt className="text-[10px] text-stone-500">Doors</dt>
          <dd className="font-semibold text-stone-900 tabular-nums">{doorCount}</dd>
        </div>
        <div className="rounded-lg bg-stone-50 p-2">
          <dt className="text-[10px] text-stone-500">Windows</dt>
          <dd className="font-semibold text-stone-900 tabular-nums">{windowCount}</dd>
        </div>
      </dl>

      {(doorCount === 0 || windowCount === 0) && (
        <div
          role="note"
          className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            Incomplete room enclosure:{' '}
            {doorCount === 0 && windowCount === 0
              ? 'no doors or windows defined.'
              : doorCount === 0
                ? 'no entry door defined.'
                : 'no daylight windows defined.'}
          </span>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="block text-[10px] font-medium text-stone-500">
            Width ({ROOM_LIMITS.width.min}–{ROOM_LIMITS.width.max} m)
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Room Width (m)"
            value={widthStr}
            onChange={(e) => setWidthStr(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-[10px] font-medium text-stone-500">
            Length ({ROOM_LIMITS.length.min}–{ROOM_LIMITS.length.max} m)
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Room Length (m)"
            value={lengthStr}
            onChange={(e) => setLengthStr(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-[10px] font-medium text-stone-500">
            Height ({ROOM_LIMITS.height.min}–{ROOM_LIMITS.height.max} m)
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Room Height (m)"
            value={heightStr}
            onChange={(e) => setHeightStr(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-[10px] font-medium text-stone-500">
            Wall Thick ({ROOM_LIMITS.wallThickness.min}–{ROOM_LIMITS.wallThickness.max} m)
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Wall Thickness (m)"
            value={wallThickStr}
            onChange={(e) => setWallThickStr(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none"
          />
        </label>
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
          disabled={!isDirty}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Check className="h-3.5 w-3.5" />
          Apply Changes
        </button>
        <button
          type="button"
          disabled={!isDirty && !draftError}
          onClick={handleCancel}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </button>
      </div>
    </form>
  );
}

export function RoomDimensionsDraftPanel({
  onRequestRestore,
}: {
  onRequestRestore: () => void;
}) {
  const project = useStudioStore((s) => s.project);
  const focusOpening = useStudioStore((s) => s.focusOpening);
  const addOpening = useStudioStore((s) => s.addOpening);
  const [targetWall, setTargetWall] = useState<WallSide>('east');

  return (
    <div className="space-y-3.5">
      <RoomDraftFields
        key={`${project.dimensions.width}-${project.dimensions.length}-${project.dimensions.height}-${project.dimensions.wallThickness}`}
        dimensions={project.dimensions}
      />

      {/* Architectural Openings Management */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Openings ({project.openings.length})
          </h4>
          <select
            aria-label="New opening wall"
            value={targetWall}
            onChange={(e) => setTargetWall(e.target.value as WallSide)}
            className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[11px] font-medium text-stone-700"
          >
            {(['north', 'south', 'east', 'west'] as WallSide[]).map((w) => (
              <option key={w} value={w}>
                {getWallLabel(w)}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => addOpening('door', targetWall)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
          >
            <Plus className="h-3 w-3" />
            Add Door
          </button>
          <button
            type="button"
            onClick={() => addOpening('window', targetWall)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
          >
            <Plus className="h-3 w-3" />
            Add Window
          </button>
        </div>

        {project.openings.length > 0 && (
          <ul className="mt-2.5 space-y-1.5">
            {project.openings.map((op) => (
              <li key={op.id}>
                <button
                  type="button"
                  onClick={() => focusOpening(op.id)}
                  className="w-full rounded-lg border border-stone-100 bg-stone-50/70 px-2.5 py-2 text-left text-xs transition-colors hover:border-amber-700/40 hover:bg-amber-50/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-stone-800">{op.label}</span>
                    <span className="rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-medium text-stone-600 uppercase ring-1 ring-stone-200">
                      {op.wall}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                    {op.width.toFixed(2)} × {op.height.toFixed(2)} m · Sill{' '}
                    {op.sillHeight.toFixed(2)} m
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <button
          type="button"
          onClick={onRequestRestore}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restore Default Bedroom
        </button>
      </section>
    </div>
  );
}
