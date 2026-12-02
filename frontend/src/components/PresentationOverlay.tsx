import { useEffect } from 'react';
import { Box, Camera, Eye, Footprints, Layers, Minimize2, RotateCcw, Scan } from 'lucide-react';
import { captureViewportScreenshot } from '../services/projectIO';
import { useStudioStore } from '../state/useStudioStore';
import type { ViewMode } from '../types/room';

const PRESETS: { id: ViewMode; label: string; icon: typeof Box }[] = [
  { id: 'dollhouse', label: 'Dollhouse', icon: Box },
  { id: 'top-down', label: 'Top-Down', icon: Layers },
  { id: 'room', label: 'Room View', icon: Eye },
  { id: 'walkthrough', label: 'Walkthrough', icon: Footprints },
];

export function PresentationOverlay() {
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const projectName = useStudioStore((s) => s.project.name);
  const setViewMode = useStudioStore((s) => s.setViewMode);
  const fitRoom = useStudioStore((s) => s.fitRoom);
  const resetView = useStudioStore((s) => s.resetView);
  const exitPresentationMode = useStudioStore((s) => s.exitPresentationMode);

  useEffect(() => {
    if (!isPresentationMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitPresentationMode();
      }
    };
    const onFsChange = () => {
      if (!document.fullscreenElement && useStudioStore.getState().isPresentationMode) {
        // Keep presentation mode usable even if user exited browser fullscreen via Esc
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isPresentationMode, exitPresentationMode]);

  if (!isPresentationMode) return null;

  const handleExit = async () => {
    exitPresentationMode();
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit rejection
    }
  };

  return (
    <>
      <div className="pointer-events-none fixed left-4 top-4 z-40 rounded-full border border-stone-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-stone-800 shadow-sm backdrop-blur-xs">
        RoomWise AI · {projectName}
      </div>

      <div
        role="toolbar"
        aria-label="Presentation Controls"
        className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-stone-200 bg-white/95 p-1.5 shadow-lg backdrop-blur-xs"
      >
        {PRESETS.map(({ id, label, icon: Icon }) => {
          const active = viewMode === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setViewMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-700 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}

        <span className="h-4 w-px bg-stone-200" />

        <button
          type="button"
          onClick={fitRoom}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
          title="Fit Room"
        >
          <Scan className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Fit</span>
        </button>

        <button
          type="button"
          onClick={resetView}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
          title="Reset Camera"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        <span className="h-4 w-px bg-stone-200" />

        <button
          type="button"
          onClick={() => captureViewportScreenshot(projectName)}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
          title="Export PNG Screenshot"
        >
          <Camera className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Screenshot</span>
        </button>

        <button
          type="button"
          onClick={handleExit}
          className="inline-flex items-center gap-1.5 rounded-full bg-amber-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          <span>Exit Presentation</span>
        </button>
      </div>
    </>
  );
}
