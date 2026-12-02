import { useEffect } from 'react';
import { AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { LeftSidebar } from '../components/LeftSidebar';
import { PresentationOverlay } from '../components/PresentationOverlay';
import { PreviewBanner } from '../components/PreviewBanner';
import { RightInspector } from '../components/RightInspector';
import { TopToolbar } from '../components/TopToolbar';
import { WalkthroughOverlay } from '../components/WalkthroughOverlay';
import { RoomCanvas } from '../scene/RoomCanvas';
import { useStudioStore } from '../state/useStudioStore';
import { probeWebXRCapability } from '../xr/webxrSmokeCheck';
import { AppErrorBoundary } from './AppErrorBoundary';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function StudioShell() {
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const editMode = useStudioStore((s) => s.editMode);
  const sceneError = useStudioStore((s) => s.sceneError);
  const editorFeedback = useStudioStore((s) => s.editorFeedback);
  const setWebxrStatus = useStudioStore((s) => s.setWebxrStatus);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);
  const hydrateFromPersistence = useStudioStore((s) => s.hydrateFromPersistence);
  const flushPendingSave = useStudioStore((s) => s.flushPendingSave);

  useEffect(() => {
    hydrateFromPersistence();
    let active = true;
    probeWebXRCapability().then((status) => {
      if (active) setWebxrStatus(status);
    });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };
    window.addEventListener('beforeunload', flushPendingSave);
    window.addEventListener('pagehide', flushPendingSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('beforeunload', flushPendingSave);
      window.removeEventListener('pagehide', flushPendingSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushPendingSave();
    };
  }, [hydrateFromPersistence, flushPendingSave, setWebxrStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      const store = useStudioStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
        return;
      }

      if ((mod && key === 'y') || (mod && e.shiftKey && key === 'z')) {
        e.preventDefault();
        store.redo();
        return;
      }

      if (mod && key === 'd') {
        if (store.selectedItemId) {
          e.preventDefault();
          store.duplicateSelectedFurniture();
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.selectedItemId && !store.isPresentationMode) {
          e.preventDefault();
          store.removeSelectedFurniture();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (!store.isPresentationMode && !store.isTransforming) {
          if (store.editMode !== 'select') {
            store.setEditMode('select');
          } else if (store.selectedItemId) {
            store.selectItem(null);
          } else if (store.selectedOpeningId) {
            store.selectOpening(null);
          }
        }
        return;
      }

      if (!mod && !e.altKey && !store.isPresentationMode && store.viewMode !== 'walkthrough') {
        if (key === 'q') store.setEditMode('select');
        else if (key === 'w') store.setEditMode('move');
        else if (key === 'e') store.setEditMode('rotate');
        else if (key === 'f' && store.selectedItemId) store.focusItem(store.selectedItemId);
        else if (key === 'f' && store.selectedOpeningId)
          store.focusOpening(store.selectedOpeningId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#eae5dc] text-stone-900">
      {!isPresentationMode && <TopToolbar />}

      <div className="relative flex min-h-0 flex-1">
        {!isPresentationMode && <LeftSidebar />}

        <main className="relative min-w-0 flex-1">
          <AppErrorBoundary>
            <RoomCanvas />
          </AppErrorBoundary>

          <PreviewBanner />

          {sceneError && (
            <div
              role="alert"
              className="absolute left-4 top-4 z-30 flex max-w-md items-center gap-2 rounded-lg border border-red-200 bg-red-50/95 px-3 py-2 text-xs text-red-900 shadow-sm"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{sceneError}</span>
            </div>
          )}

          {!isPresentationMode && editorFeedback && (
            <div
              role="status"
              aria-live="polite"
              className={`absolute right-4 top-4 z-30 flex max-w-sm items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-sm backdrop-blur-xs ${
                editorFeedback.kind === 'error'
                  ? 'border-red-200 bg-red-50/95 text-red-900'
                  : editorFeedback.kind === 'warning'
                    ? 'border-amber-200 bg-amber-50/95 text-amber-950'
                    : 'border-stone-200 bg-white/95 text-stone-800'
              }`}
            >
              {editorFeedback.kind === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              ) : editorFeedback.kind === 'warning' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-stone-500" />
              )}
              <span className="flex-1">{editorFeedback.message}</span>
              <button
                type="button"
                onClick={() => setEditorFeedback(null)}
                aria-label="Dismiss notification"
                className="rounded-sm p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!isPresentationMode && viewMode !== 'walkthrough' && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-stone-200/80 bg-white/85 px-3 py-1 text-[11px] font-medium text-stone-600 shadow-xs backdrop-blur-xs">
              {viewMode === 'top-down'
                ? 'Orthographic Floor Plan · Drag to pan · Scroll to zoom'
                : editMode === 'move'
                  ? 'Move Mode · Drag selected item on floor · Esc to cancel'
                  : editMode === 'rotate'
                    ? 'Rotate Mode · Drag compass ring around pivot · Esc to cancel'
                    : 'Drag to orbit · Right-drag to pan · Click furniture to select'}
            </div>
          )}
        </main>

        {!isPresentationMode && <RightInspector />}
      </div>

      <PresentationOverlay />
      <WalkthroughOverlay />
    </div>
  );
}
