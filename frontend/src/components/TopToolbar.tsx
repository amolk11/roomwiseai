import { useState } from 'react';
import {
  Activity,
  Bot,
  Box,
  Check,
  Compass,
  Eye,
  Footprints,
  Glasses,
  Layers,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer,
  Move,
  PanelTop,
  PlayCircle,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scan,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { DEMO_SCENARIOS } from '../domain/demoScenarios';
import { QUALITY_PROFILES } from '../scene/qualityConfig';
import { useStudioStore } from '../state/useStudioStore';
import type { EditMode, QualityProfile, ViewMode } from '../types/room';

const VIEW_MODES: { id: ViewMode; label: string; icon: typeof Box }[] = [
  { id: 'dollhouse', label: 'Dollhouse', icon: Box },
  { id: 'top-down', label: 'Top-Down', icon: Layers },
  { id: 'room', label: 'Room View', icon: Eye },
  { id: 'walkthrough', label: 'Walkthrough', icon: Footprints },
];

const EDIT_MODES: { id: EditMode; label: string; shortcut: string; icon: typeof MousePointer }[] = [
  { id: 'select', label: 'Select', shortcut: 'Q', icon: MousePointer },
  { id: 'move', label: 'Move', shortcut: 'W', icon: Move },
  { id: 'rotate', label: 'Rotate', shortcut: 'E', icon: RotateCw },
];

export function TopToolbar() {
  const project = useStudioStore((s) => s.project);
  const viewMode = useStudioStore((s) => s.viewMode);
  const editMode = useStudioStore((s) => s.editMode);
  const snapEnabled = useStudioStore((s) => s.snapEnabled);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const selectedOpeningId = useStudioStore((s) => s.selectedOpeningId);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const showDimensionsOverlay = useStudioStore((s) => s.showDimensionsOverlay);
  const analysisOverlaysActive = useStudioStore((s) => s.analysisOverlaysActive);
  const leftSidebarTab = useStudioStore((s) => s.leftSidebarTab);
  const spatialReport = useStudioStore((s) => s.spatialReport);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const webxrStatus = useStudioStore((s) => s.webxrStatus);
  const saveStatus = useStudioStore((s) => s.saveStatus);
  const saveMessage = useStudioStore((s) => s.saveMessage);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const undoLabel = useStudioStore((s) => s.undoLabel);
  const redoLabel = useStudioStore((s) => s.redoLabel);

  const setViewMode = useStudioStore((s) => s.setViewMode);
  const setEditMode = useStudioStore((s) => s.setEditMode);
  const setSnapEnabled = useStudioStore((s) => s.setSnapEnabled);
  const setQualityProfile = useStudioStore((s) => s.setQualityProfile);
  const fitRoom = useStudioStore((s) => s.fitRoom);
  const resetView = useStudioStore((s) => s.resetView);
  const toggleCeilingVisibility = useStudioStore((s) => s.toggleCeilingVisibility);
  const setShowDimensionsOverlay = useStudioStore((s) => s.setShowDimensionsOverlay);
  const toggleAnalyzeMode = useStudioStore((s) => s.toggleAnalyzeMode);
  const openOptimizeWorkspace = useStudioStore((s) => s.openOptimizeWorkspace);
  const openAssistantWorkspace = useStudioStore((s) => s.openAssistantWorkspace);
  const vrSessionActive = useStudioStore((s) => s.vrSessionActive);
  const enterVR = useStudioStore((s) => s.enterVR);
  const exitVR = useStudioStore((s) => s.exitVR);
  const enterWalkthrough = useStudioStore((s) => s.enterWalkthrough);
  const loadDemoScenario = useStudioStore((s) => s.loadDemoScenario);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const enterPresentationMode = useStudioStore((s) => s.enterPresentationMode);

  const [xrOpen, setXrOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);

  const selectedItem = project.furniture.find((f) => f.id === selectedItemId);
  const selectedCat = selectedItem ? getCatalogItem(selectedItem.catalogId) : undefined;
  const canTransformSelected = Boolean(
    selectedCat && selectedCat.placementType === 'floor',
  );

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

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving locally…'
      : saveStatus === 'saved'
        ? 'Saved locally'
        : saveStatus === 'restored'
          ? 'Restored local project'
          : saveStatus === 'error'
            ? 'Save failed'
            : 'Local session';

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white/95 px-3 backdrop-blur-xs">
      {/* Left: Brand, Save Status & History */}
      <div className="flex shrink-0 items-center gap-1.5 2xl:gap-2">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-stone-900 text-amber-300">
            <Compass className="h-4 w-4" />
          </div>
          <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-stone-900">
            RoomWise AI
          </span>
        </div>

        <span
          title={saveMessage ?? saveLabel}
          aria-label={saveLabel}
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium 2xl:px-2 ${
            saveStatus === 'error'
              ? 'bg-red-50 text-red-700'
              : saveStatus === 'saving'
                ? 'bg-amber-50 text-amber-800'
                : 'bg-stone-100 text-stone-600'
          }`}
        >
          {(saveStatus === 'saved' || saveStatus === 'restored') && (
            <Check className="h-3 w-3 shrink-0 text-emerald-600" />
          )}
          <span className="hidden 2xl:inline">{saveLabel}</span>
        </span>

        <span className="h-4 w-px bg-stone-200" />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => undo()}
            disabled={!canUndo}
            title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
            aria-label="Undo"
            className="rounded-md p-1.5 text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => redo()}
            disabled={!canRedo}
            title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
            aria-label="Redo"
            className="rounded-md p-1.5 text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center: Edit Tools, Snap, View Modes & Camera Framing */}
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto 2xl:gap-1.5">
        <div
          role="group"
          aria-label="Editing Tool Mode"
          className="flex items-center rounded-lg border border-stone-200 bg-stone-100/80 p-0.5"
        >
          {EDIT_MODES.map(({ id, label, shortcut, icon: Icon }) => {
            const active = editMode === id;
            const disabled =
              id !== 'select' &&
              (Boolean(selectedOpeningId) || (Boolean(selectedItem) && !canTransformSelected));
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setEditMode(id)}
                title={
                  disabled
                    ? `${label} disabled for non-floor items`
                    : `${label} mode (${shortcut})`
                }
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-amber-700 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-40'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label={snapEnabled ? 'Snap On' : 'Snap Off'}
          aria-pressed={snapEnabled}
          onClick={() => setSnapEnabled(!snapEnabled)}
          title="Toggle grid & angle snapping (0.10 m / 15°)"
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
            snapEnabled
              ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
              : 'border-stone-200 bg-white text-stone-600 hover:text-stone-900'
          }`}
        >
          <Magnet className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">{snapEnabled ? 'Snap On' : 'Snap Off'}</span>
        </button>

        <span className="h-4 w-px bg-stone-200" />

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
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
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
            aria-label="Fit Room"
            title="Fit room in viewport"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900"
          >
            <Scan className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Fit Room</span>
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset"
            title="Reset camera view"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Reset</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Toggle ceiling"
            aria-pressed={wallVisibility.ceiling}
            onClick={toggleCeilingVisibility}
            title={wallVisibility.ceiling ? 'Hide ceiling slab' : 'Show ceiling slab'}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              wallVisibility.ceiling
                ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <PanelTop className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Ceiling</span>
          </button>

          <button
            type="button"
            aria-label="Toggle dimensions overlay"
            aria-pressed={showDimensionsOverlay}
            onClick={() => setShowDimensionsOverlay(!showDimensionsOverlay)}
            title="Toggle room and opening dimension measurements"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              showDimensionsOverlay
                ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Measure</span>
          </button>

          <button
            type="button"
            aria-label="Toggle spatial analysis"
            aria-pressed={analysisOverlaysActive}
            onClick={toggleAnalyzeMode}
            title={`Spatial collision, clearance & circulation analysis (${spatialReport.physicallyFeasible ? 'Feasible' : 'Conflict'}${spatialReport.ergonomics.overallScore !== null ? ` · ${spatialReport.ergonomics.overallScore}/100` : ''})`}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              analysisOverlaysActive
                ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
                : !spatialReport.physicallyFeasible
                  ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Analyze</span>
            {spatialReport.ergonomics.overallScore !== null && (
              <span
                className={`rounded-sm px-1 text-[10px] font-semibold tabular-nums ${
                  !spatialReport.physicallyFeasible
                    ? 'bg-red-100 text-red-800'
                    : spatialReport.summary.warningCount > 0
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {spatialReport.ergonomics.overallScore}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Open layout optimization"
            aria-pressed={leftSidebarTab === 'optimize'}
            onClick={openOptimizeWorkspace}
            title="Open intelligent layout optimization workspace"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              leftSidebarTab === 'optimize'
                ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Optimize</span>
          </button>

          <button
            type="button"
            aria-label="Open AI design assistant"
            aria-pressed={leftSidebarTab === 'assistant'}
            onClick={openAssistantWorkspace}
            title="Open conversational AI interior design assistant"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              leftSidebarTab === 'assistant'
                ? 'border-amber-700/40 bg-amber-700/10 text-amber-900'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Assistant</span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="Open demo scenarios"
              aria-expanded={demoOpen}
              onClick={() => setDemoOpen((v) => !v)}
              title="Load guided academic demonstration scenario"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900"
            >
              <PlayCircle className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden 2xl:inline">Demo</span>
            </button>

            {demoOpen && (
              <div
                role="menu"
                aria-label="Demo Scenarios Menu"
                className="absolute left-0 top-9 z-40 w-72 rounded-xl border border-stone-200 bg-white p-2 shadow-lg"
              >
                <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-stone-400">
                  Demo Scenarios
                </div>
                {DEMO_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      loadDemoScenario(sc.id);
                      setDemoOpen(false);
                    }}
                    className="block w-full rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-amber-50/70"
                  >
                    <div className="text-xs font-semibold text-stone-900">{sc.title}</div>
                    <div className="text-[10.5px] text-stone-500">{sc.subtitle}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Quality Profile, WebXR Probe, Presentation Mode */}
      <div className="flex shrink-0 items-center gap-1.5">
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

        <div className="relative">
          <button
            type="button"
            onClick={() => setXrOpen((v) => !v)}
            aria-expanded={xrOpen}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
            title="WebXR browser capability smoke check (VR session planned for v0.7.0)"
          >
            <Glasses className="h-3.5 w-3.5 text-stone-600" />
            <span className="hidden min-[2200px]:inline">{webxrStatus.summary}</span>
            <span className="min-[2200px]:hidden">WebXR</span>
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
                  <dt className="text-stone-500">Locomotion</dt>
                  <dd className="font-medium text-stone-800">Teleport & Snap Turn</dd>
                </div>
              </dl>

              <div className="mt-3 flex flex-col gap-1.5 border-t border-stone-100 pt-2.5">
                {vrSessionActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      void exitVR();
                      setXrOpen(false);
                    }}
                    className="w-full rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Exit VR Session
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!webxrStatus.immersiveVrSupported}
                    onClick={() => {
                      void enterVR();
                      setXrOpen(false);
                    }}
                    className="w-full rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {webxrStatus.immersiveVrSupported
                      ? 'Enter VR (immersive-vr)'
                      : 'Enter VR (Requires Headset)'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    enterWalkthrough();
                    setXrOpen(false);
                  }}
                  className="w-full rounded-lg border border-stone-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-950 hover:bg-amber-100"
                >
                  Desktop Walkthrough (Fallback)
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handlePresent}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-stone-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-stone-800"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Present</span>
        </button>
      </div>
    </header>
  );
}
