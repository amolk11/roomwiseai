import { useState } from 'react';
import {
  Box,
  Compass,
  Eye,
  Glasses,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scan,
} from 'lucide-react';
import { QUALITY_PROFILES } from '../scene/qualityConfig';
import { useStudioStore } from '../state/useStudioStore';
import type { QualityProfile, ViewMode } from '../types/room';

const VIEW_MODES: { id: ViewMode; label: string; icon: typeof Box }[] = [
  { id: 'dollhouse', label: 'Dollhouse', icon: Box },
  { id: 'top-down', label: 'Top-Down', icon: Layers },
  { id: 'room', label: 'Room View', icon: Eye },
];

export function TopToolbar() {
  const project = useStudioStore((s) => s.project);
  const viewMode = useStudioStore((s) => s.viewMode);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const webxrStatus = useStudioStore((s) => s.webxrStatus);
  const setViewMode = useStudioStore((s) => s.setViewMode);
  const setQualityProfile = useStudioStore((s) => s.setQualityProfile);
  const fitRoom = useStudioStore((s) => s.fitRoom);
  const resetView = useStudioStore((s) => s.resetView);
  const enterPresentationMode = useStudioStore((s) => s.enterPresentationMode);

  const [xrOpen, setXrOpen] = useState(false);

  const handlePresent = async () => {
    enterPresentationMode();
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen API may be restricted in embedded/headless contexts; presentation layout still activates.
    }
  };

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 backdrop-blur-xs">
      {/* Branding & Active Room */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-stone-900 text-amber-300">
            <Compass className="h-4 w-4" />
          </div>
          <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-stone-900">
            RoomWise AI
          </span>
        </div>

        <span className="hidden h-4 w-px bg-stone-200 xl:inline-block" />

        <div className="hidden min-w-0 items-center gap-2 xl:flex">
          <span className="truncate text-xs font-medium text-stone-700">
            {project.name}
          </span>
          <span className="whitespace-nowrap rounded-md bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 tabular-nums">
            {project.dimensions.width.toFixed(1)} × {project.dimensions.length.toFixed(1)} ×{' '}
            {project.dimensions.height.toFixed(1)} m
          </span>
        </div>
      </div>

      {/* Center View Mode Switcher & Camera Framing */}
      <div className="flex shrink-0 items-center gap-2">
        <nav
          aria-label="Viewport Camera Mode"
          className="flex items-center rounded-lg border border-stone-200 bg-stone-100/80 p-0.5"
        >
          {VIEW_MODES.map(({ id, label, icon: Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={fitRoom}
            title="Fit room in viewport"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900"
          >
            <Scan className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Fit Room</span>
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Reset to default dollhouse view"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Right Quality Profile, WebXR Probe, Presentation Mode */}
      <div className="flex shrink-0 items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-stone-600">
          <span className="hidden xl:inline">Quality</span>
          <select
            aria-label="Graphics Quality Profile"
            value={qualityProfile}
            onChange={(e) => setQualityProfile(e.target.value as QualityProfile)}
            className="rounded-md border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-800 outline-none focus:border-amber-700"
          >
            {(Object.keys(QUALITY_PROFILES) as QualityProfile[]).map((key) => (
              <option key={key} value={key}>
                {QUALITY_PROFILES[key].label}
              </option>
            ))}
          </select>
        </label>

        {/* Read-only WebXR capability smoke check popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setXrOpen((v) => !v)}
            aria-expanded={xrOpen}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
            title="WebXR browser capability smoke check (VR session planned for v0.7.0)"
          >
            <Glasses className="h-3.5 w-3.5 text-stone-600" />
            <span className="hidden 2xl:inline">{webxrStatus.summary}</span>
            <span className="2xl:hidden">WebXR</span>
          </button>

          {xrOpen && (
            <div
              role="dialog"
              aria-label="WebXR Capability Status"
              className="absolute right-0 top-9 z-40 w-72 rounded-xl border border-stone-200 bg-white p-3.5 shadow-lg"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-900">
                  WebXR Capability Check
                </span>
                <button
                  type="button"
                  onClick={() => setXrOpen(false)}
                  className="text-stone-400 hover:text-stone-700"
                  aria-label="Close WebXR status"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-xs font-medium text-amber-800">
                {webxrStatus.summary}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                {webxrStatus.detail}
              </p>
              <dl className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-stone-500">navigator.xr API</dt>
                  <dd className="font-medium text-stone-800">
                    {webxrStatus.apiAvailable ? 'Present' : 'Not present'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">immersive-vr query</dt>
                  <dd className="font-medium text-stone-800">
                    {webxrStatus.immersiveVrSupported ? 'Supported' : 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Headset validation</dt>
                  <dd className="font-medium text-stone-800">Deferred (v0.7.0)</dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handlePresent}
          className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-stone-800"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Present</span>
        </button>
      </div>
    </header>
  );
}
