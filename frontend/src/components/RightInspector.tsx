import { useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  DoorOpen,
  ExternalLink,
  Info,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { radToYawDeg, yawDegToRad } from '../geometry/bounds';
import { QUALITY_PROFILES } from '../scene/qualityConfig';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureInstance } from '../types/room';
import { RestoreRoomDialog } from './RestoreRoomDialog';

function SelectedObjectInspector({ item }: { item: FurnitureInstance }) {
  const catalogItem = getCatalogItem(item.catalogId);
  const project = useStudioStore((s) => s.project);
  const snapEnabled = useStudioStore((s) => s.snapEnabled);
  const editorFeedback = useStudioStore((s) => s.editorFeedback);
  const selectItem = useStudioStore((s) => s.selectItem);
  const focusItem = useStudioStore((s) => s.focusItem);
  const duplicateSelectedFurniture = useStudioStore((s) => s.duplicateSelectedFurniture);
  const removeSelectedFurniture = useStudioStore((s) => s.removeSelectedFurniture);
  const commitTransform = useStudioStore((s) => s.commitTransform);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);

  const committedX = item.position[0].toFixed(2);
  const committedZ = item.position[2].toFixed(2);
  const committedYaw = String(Math.round(radToYawDeg(item.rotationY)));

  const [xInput, setXInput] = useState(committedX);
  const [zInput, setZInput] = useState(committedZ);
  const [yawInput, setYawInput] = useState(committedYaw);
  const [localError, setLocalError] = useState<string | null>(null);
  const skipNextBlurRef = useRef(false);

  if (!catalogItem) return null;

  const isFloorEditable = catalogItem.placementType === 'floor';
  const supportParent = item.supportId
    ? project.furniture.find((f) => f.id === item.supportId)
    : undefined;

  const resetDrafts = () => {
    setXInput(committedX);
    setZInput(committedZ);
    setYawInput(committedYaw);
    setLocalError(null);
    setEditorFeedback(null);
  };

  const tryCommitNumeric = () => {
    if (!isFloorEditable) return;
    const xStr = xInput.trim();
    const zStr = zInput.trim();
    const yStr = yawInput.trim();

    if (!xStr || !zStr || !yStr) {
      setLocalError('Position and rotation fields cannot be empty.');
      resetDrafts();
      return;
    }

    const parsedX = Number(xStr);
    const parsedZ = Number(zStr);
    const parsedYaw = Number(yStr);

    if (
      !Number.isFinite(parsedX) ||
      !Number.isFinite(parsedZ) ||
      !Number.isFinite(parsedYaw)
    ) {
      setLocalError('Please enter finite numbers only.');
      return;
    }

    const ok = commitTransform({
      itemId: item.id,
      beforePos: item.position,
      beforeRotY: item.rotationY,
      afterPos: [parsedX, item.position[1], parsedZ],
      afterRotY: yawDegToRad(parsedYaw),
      policy: 'reject',
      applySnap: snapEnabled,
    });

    if (!ok) {
      const latestErr = useStudioStore.getState().editorFeedback?.message;
      setLocalError(latestErr ?? 'Transform violates room boundaries.');
    } else {
      setLocalError(null);
    }
  };

  const handleBlur = () => {
    if (skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    tryCommitNumeric();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      skipNextBlurRef.current = true;
      e.currentTarget.blur();
      tryCommitNumeric();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      skipNextBlurRef.current = true;
      resetDrafts();
      e.currentTarget.blur();
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Selected Object Header & Quick Actions */}
      <div className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="inline-block rounded-sm bg-amber-700/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase">
                {catalogItem.category}
              </span>
              <span className="inline-block rounded-sm bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium capitalize text-stone-700">
                {catalogItem.placementType}
              </span>
            </div>
            <h3 className="mt-1 text-sm font-semibold text-stone-900">{item.label}</h3>
            <p className="text-[11px] text-stone-500">{catalogItem.name}</p>
          </div>
          <button
            type="button"
            onClick={() => selectItem(null)}
            aria-label="Clear selection"
            className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => focusItem(item.id)}
            title="Focus camera on selected object (F)"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
          >
            <Crosshair className="h-3 w-3" />
            Focus
          </button>
          <button
            type="button"
            disabled={!catalogItem.allowedTransformations.duplicate}
            onClick={() => duplicateSelectedFurniture()}
            title={
              catalogItem.allowedTransformations.duplicate
                ? 'Duplicate furniture (Ctrl+D)'
                : 'Duplicate unavailable for non-floor items'
            }
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-medium text-stone-800 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy className="h-3 w-3" />
            Duplicate
          </button>
          <button
            type="button"
            disabled={!catalogItem.allowedTransformations.remove}
            onClick={() => removeSelectedFurniture()}
            title={
              catalogItem.allowedTransformations.remove
                ? 'Delete furniture (Del)'
                : 'Delete unavailable for non-floor items'
            }
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2 py-1.5 text-[11px] font-medium text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      </div>

      {/* Placement Restriction Notice for non-floor items */}
      {!isFloorEditable && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-950"
        >
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              {catalogItem.placementType.toUpperCase()}-Mounted Restriction
            </p>
            <p className="mt-0.5 text-amber-900">
              {supportParent
                ? `Anchored to ${supportParent.label}; moves automatically when its parent moves.`
                : `Independent editing for ${catalogItem.placementType}-mounted objects is deferred beyond v0.2.0.`}
            </p>
          </div>
        </div>
      )}

      {/* Editable Spatial Transform */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Transform &amp; Placement
          </h4>
          {isFloorEditable && (
            <span className="text-[10px] text-stone-400">
              {snapEnabled ? 'Snap: 0.10m / 15°' : 'Free input'}
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <label className="block">
            <span className="block text-[10px] font-medium text-stone-500">X (m)</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Position X (m)"
              disabled={!isFloorEditable}
              value={xInput}
              onChange={(e) => setXInput(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>

          <label className="block">
            <span className="block text-[10px] font-medium text-stone-500">Z (m)</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Position Z (m)"
              disabled={!isFloorEditable}
              value={zInput}
              onChange={(e) => setZInput(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>

          <label className="block">
            <span className="block text-[10px] font-medium text-stone-500">Yaw (°)</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Yaw Rotation (deg)"
              disabled={!isFloorEditable}
              value={yawInput}
              onChange={(e) => setYawInput(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="mt-1 w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-900 tabular-nums focus:border-amber-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
          </label>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-stone-500">
          <span>Elevation Y (Read-only)</span>
          <span className="font-medium text-stone-700 tabular-nums">
            {item.position[1].toFixed(2)} m
          </span>
        </div>

        {(localError || editorFeedback?.kind === 'error') && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-800"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
            <span>{localError ?? editorFeedback?.message}</span>
          </div>
        )}
      </section>

      {/* Read-Only Physical Dimensions */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          Dimensions (m · Read-Only)
        </h4>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <dt className="text-[10px] text-stone-500">Width</dt>
            <dd className="text-xs font-semibold text-stone-900 tabular-nums">
              {(catalogItem.dimensions.width * item.scale[0]).toFixed(2)}
            </dd>
          </div>
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <dt className="text-[10px] text-stone-500">Depth</dt>
            <dd className="text-xs font-semibold text-stone-900 tabular-nums">
              {(catalogItem.dimensions.depth * item.scale[2]).toFixed(2)}
            </dd>
          </div>
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <dt className="text-[10px] text-stone-500">Height</dt>
            <dd className="text-xs font-semibold text-stone-900 tabular-nums">
              {(catalogItem.dimensions.height * item.scale[1]).toFixed(2)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Materials & Attribution */}
      <section className="rounded-xl border border-stone-200 bg-white p-3">
        <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          Materials &amp; Attribution
        </h4>
        <p className="mt-1.5 text-xs leading-relaxed text-stone-700">
          {catalogItem.materialSummary}
        </p>
        <dl className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-[11px]">
          <div>
            <dt className="text-stone-400">Author</dt>
            <dd className="font-medium text-stone-800">{catalogItem.author}</dd>
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <span className="text-stone-400">License</span>
            <span className="rounded-sm bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700">
              {catalogItem.license}
            </span>
          </div>
        </dl>
        <a
          href={catalogItem.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 hover:underline"
        >
          Asset Source
          <ExternalLink className="h-3 w-3" />
        </a>
      </section>
    </div>
  );
}

export function RightInspector() {
  const project = useStudioStore((s) => s.project);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const rightSidebarOpen = useStudioStore((s) => s.rightSidebarOpen);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const toggleRightSidebar = useStudioStore((s) => s.toggleRightSidebar);
  const restoreDefaultRoom = useStudioStore((s) => s.restoreDefaultRoom);

  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

  const selectedItem = project.furniture.find((f) => f.id === selectedItemId);

  if (!rightSidebarOpen) {
    return (
      <div className="z-20 flex h-full w-10 shrink-0 flex-col items-center border-l border-stone-200 bg-[#faf8f5] py-3">
        <button
          type="button"
          onClick={toggleRightSidebar}
          aria-label="Expand inspector panel"
          title="Expand Inspector"
          className="rounded-md p-1.5 text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const area = (project.dimensions.width * project.dimensions.length).toFixed(2);
  const volume = (
    project.dimensions.width *
    project.dimensions.length *
    project.dimensions.height
  ).toFixed(1);

  return (
    <>
      <aside
        aria-label="Object and Room Inspector"
        className="z-20 flex h-full w-76 shrink-0 flex-col border-l border-stone-200 bg-[#faf8f5]"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-stone-600" />
            <h2 className="text-xs font-semibold tracking-wide text-stone-800 uppercase">
              {selectedItem ? 'Object Inspector' : 'Room Properties'}
            </h2>
          </div>
          <button
            type="button"
            onClick={toggleRightSidebar}
            aria-label="Collapse inspector panel"
            className="rounded-md p-1 text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5">
          {selectedItem ? (
            <SelectedObjectInspector
              key={`${selectedItem.id}-${selectedItem.position[0].toFixed(3)}-${selectedItem.position[2].toFixed(3)}-${Math.round(radToYawDeg(selectedItem.rotationY))}`}
              item={selectedItem}
            />
          ) : (
            <div className="space-y-4">
              <section className="rounded-xl border border-stone-200 bg-white p-3">
                <h3 className="text-xs font-semibold text-stone-900">{project.name}</h3>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Warm contemporary oak &amp; plaster bedroom
                </p>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-stone-50 p-2">
                    <dt className="text-[10px] text-stone-500">Floor Area</dt>
                    <dd className="font-semibold text-stone-900 tabular-nums">{area} m²</dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2">
                    <dt className="text-[10px] text-stone-500">Room Volume</dt>
                    <dd className="font-semibold text-stone-900 tabular-nums">{volume} m³</dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2">
                    <dt className="text-[10px] text-stone-500">Width × Length</dt>
                    <dd className="font-semibold text-stone-900 tabular-nums">
                      {project.dimensions.width.toFixed(1)} ×{' '}
                      {project.dimensions.length.toFixed(1)} m
                    </dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2">
                    <dt className="text-[10px] text-stone-500">Ceiling Height</dt>
                    <dd className="font-semibold text-stone-900 tabular-nums">
                      {project.dimensions.height.toFixed(1)} m
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-xl border border-stone-200 bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                  <DoorOpen className="h-3.5 w-3.5" />
                  <span>Architectural Openings</span>
                </div>
                <ul className="mt-2 space-y-2">
                  {project.openings.map((op) => (
                    <li
                      key={op.id}
                      className="rounded-lg border border-stone-100 bg-stone-50/70 px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-stone-800">{op.label}</span>
                        <span className="rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-medium text-stone-600 uppercase ring-1 ring-stone-200">
                          {op.wall}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                        {op.width.toFixed(2)} × {op.height.toFixed(2)} m · Sill{' '}
                        {op.sillHeight.toFixed(2)} m
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-xl border border-stone-200 bg-white p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                  <Info className="h-3.5 w-3.5" />
                  <span>Editor &amp; Persistence</span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-stone-900">
                  {QUALITY_PROFILES[qualityProfile].label} Profile
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Edits autosave locally in browser storage. Undo/Redo history is kept for
                  the active session.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmRestoreOpen(true)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Default Bedroom
                </button>
              </section>
            </div>
          )}
        </div>
      </aside>

      <RestoreRoomDialog
        open={confirmRestoreOpen}
        onCancel={() => setConfirmRestoreOpen(false)}
        onConfirm={() => {
          setConfirmRestoreOpen(false);
          restoreDefaultRoom();
        }}
      />
    </>
  );
}
