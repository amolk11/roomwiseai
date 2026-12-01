import { AlertTriangle } from 'lucide-react';

interface Props {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function RestoreRoomDialog({ open, onConfirm, onCancel }: Props) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 id="restore-dialog-title" className="text-sm font-semibold text-stone-900">
              Restore Default Bedroom?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              This will replace your current furniture arrangement with the original Modern
              Oak Bedroom layout. You can still revert this action with Undo (`Ctrl+Z`).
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
            className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
          >
            Restore Default
          </button>
        </div>
      </div>
    </div>
  );
}
