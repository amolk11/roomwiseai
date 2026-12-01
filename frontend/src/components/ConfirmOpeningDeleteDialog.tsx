import { AlertTriangle } from 'lucide-react';
import type { FurnitureInstance, RoomOpening } from '../types/room';

interface Props {
  open: boolean;
  opening: RoomOpening | null;
  linkedFixtures: FurnitureInstance[];
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmOpeningDeleteDialog({
  open,
  opening,
  linkedFixtures,
  onConfirm,
  onCancel,
}: Props) {
  if (!open || !opening) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-opening-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2
              id="delete-opening-dialog-title"
              className="text-sm font-semibold text-stone-900"
            >
              Remove {opening.label}?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              Deleting this {opening.kind} will also atomically remove{' '}
              <span className="font-medium text-stone-800">
                {linkedFixtures.map((f) => f.label).join(', ')}
              </span>{' '}
              anchored to it so no curtains remain floating. You can restore both with Undo
              (`Ctrl+Z`).
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
          >
            Delete Opening &amp; Fixtures
          </button>
        </div>
      </div>
    </div>
  );
}
