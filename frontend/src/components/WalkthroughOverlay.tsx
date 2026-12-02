import { Footprints, LogOut, RotateCcw } from 'lucide-react';
import { useStudioStore } from '../state/useStudioStore';

export function WalkthroughOverlay() {
  const viewMode = useStudioStore((s) => s.viewMode);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const resetWalkthroughViewpoint = useStudioStore((s) => s.resetWalkthroughViewpoint);
  const exitWalkthrough = useStudioStore((s) => s.exitWalkthrough);

  if (viewMode !== 'walkthrough' || vrSessionActive) return null;

  return (
    <>
      <div
        role="region"
        aria-label="Walkthrough Controls"
        className="pointer-events-auto fixed top-15 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-stone-700/60 bg-stone-900/90 px-3.5 py-1.5 text-xs text-white shadow-lg backdrop-blur-sm"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
          <Footprints className="h-3.5 w-3.5" />
          First-Person Walkthrough (1.65 m Eye)
        </span>
        <span className="h-3.5 w-px bg-stone-700" />
        <button
          type="button"
          onClick={resetWalkthroughViewpoint}
          className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-stone-100 hover:bg-stone-700"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Viewpoint
        </button>
        <button
          type="button"
          onClick={exitWalkthrough}
          className="inline-flex items-center gap-1 rounded-full bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-600"
        >
          <LogOut className="h-3 w-3" />
          Exit Walkthrough
        </button>
      </div>

      <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full border border-stone-700/60 bg-stone-900/85 px-4 py-1.5 text-[11px] font-medium text-stone-200 shadow-md backdrop-blur-sm">
        W/A/S/D Move · Shift Faster · Click or Drag to Look Around · Esc Release Pointer
      </div>
    </>
  );
}
