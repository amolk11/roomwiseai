import { useEffect } from 'react';
import { AlertCircle } from 'lucide-react';
import { LeftSidebar } from '../components/LeftSidebar';
import { PresentationOverlay } from '../components/PresentationOverlay';
import { RightInspector } from '../components/RightInspector';
import { TopToolbar } from '../components/TopToolbar';
import { RoomCanvas } from '../scene/RoomCanvas';
import { useStudioStore } from '../state/useStudioStore';
import { probeWebXRCapability } from '../xr/webxrSmokeCheck';
import { AppErrorBoundary } from './AppErrorBoundary';

export function StudioShell() {
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const sceneError = useStudioStore((s) => s.sceneError);
  const setWebxrStatus = useStudioStore((s) => s.setWebxrStatus);

  useEffect(() => {
    let active = true;
    probeWebXRCapability().then((status) => {
      if (active) setWebxrStatus(status);
    });
    return () => {
      active = false;
    };
  }, [setWebxrStatus]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#eae5dc] text-stone-900">
      {!isPresentationMode && <TopToolbar />}

      <div className="relative flex min-h-0 flex-1">
        {!isPresentationMode && <LeftSidebar />}

        <main className="relative min-w-0 flex-1">
          <AppErrorBoundary>
            <RoomCanvas />
          </AppErrorBoundary>

          {sceneError && (
            <div
              role="alert"
              className="absolute left-4 top-4 z-30 flex max-w-md items-center gap-2 rounded-lg border border-red-200 bg-red-50/95 px-3 py-2 text-xs text-red-900 shadow-sm"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{sceneError}</span>
            </div>
          )}

          {!isPresentationMode && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-stone-200/80 bg-white/85 px-3 py-1 text-[11px] font-medium text-stone-600 shadow-xs backdrop-blur-xs">
              {viewMode === 'top-down'
                ? 'Orthographic Floor Plan · Drag to pan · Scroll to zoom'
                : 'Drag to orbit · Right-drag to pan · Scroll to zoom · Click furniture to inspect'}
            </div>
          )}
        </main>

        {!isPresentationMode && <RightInspector />}
      </div>

      <PresentationOverlay />
    </div>
  );
}
