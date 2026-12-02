import { useState } from 'react';
import {
  Activity,
  AppWindow,
  Archive,
  Armchair,
  BedDouble,
  Bot,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Lamp,
  LayoutGrid,
  List,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { getWallLabel, getWallShortLabel } from '../geometry/wallFrame';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureCategory, RoomOpening, WallOrientation, WallSide } from '../types/room';
import { AssistantPanel } from './AssistantPanel';
import { CatalogPanel } from './CatalogPanel';
import { ConfirmOpeningDeleteDialog } from './ConfirmOpeningDeleteDialog';
import { OptimizationPanel } from './OptimizationPanel';
import { RestoreRoomDialog } from './RestoreRoomDialog';
import { SpatialAnalysisPanel } from './SpatialAnalysisPanel';

const CATEGORY_ICON: Record<FurnitureCategory, typeof BedDouble> = {
  bed: BedDouble,
  storage: Archive,
  table: Table2,
  seating: Armchair,
  lighting: Lamp,
  decor: Sparkles,
};

const WALL_LABELS: { key: WallOrientation; short: string; name: string }[] = [
  { key: 'west', short: 'W', name: 'West Wall' },
  { key: 'south', short: 'S', name: 'South Wall' },
  { key: 'east', short: 'E', name: 'East Wall' },
  { key: 'north', short: 'N', name: 'North Wall' },
];

export function LeftSidebar() {
  const project = useStudioStore((s) => s.project);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const selectedOpeningId = useStudioStore((s) => s.selectedOpeningId);
  const leftSidebarOpen = useStudioStore((s) => s.leftSidebarOpen);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const focusItem = useStudioStore((s) => s.focusItem);
  const focusOpening = useStudioStore((s) => s.focusOpening);
  const addOpening = useStudioStore((s) => s.addOpening);
  const removeOpening = useStudioStore((s) => s.removeOpening);
  const toggleLeftSidebar = useStudioStore((s) => s.toggleLeftSidebar);
  const restoreDefaultRoom = useStudioStore((s) => s.restoreDefaultRoom);
  const activeTab = useStudioStore((s) => s.leftSidebarTab);
  const setActiveTab = useStudioStore((s) => s.setLeftSidebarTab);
  const spatialSummary = useStudioStore((s) => s.spatialReport.summary);
  const optimizationLocks = useStudioStore((s) => s.optimizationLocks);

  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const [targetWall, setTargetWall] = useState<WallSide>('east');
  const [pendingDeleteOpening, setPendingDeleteOpening] = useState<RoomOpening | null>(null);

  if (!leftSidebarOpen) {
    return (
      <div className="z-20 flex h-full w-10 shrink-0 flex-col items-center border-r border-stone-200 bg-[#faf8f5] py-3">
        <button
          type="button"
          onClick={toggleLeftSidebar}
          aria-label="Expand room inventory panel"
          title="Expand Room Inventory & Catalog"
          className="rounded-md p-1.5 text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <>
      <aside
        aria-label="Room Inventory and Catalog"
        className="z-20 flex h-full w-[384px] shrink-0 flex-col border-r border-stone-200 bg-[#faf8f5]"
      >
        {/* Tab Switcher & Collapse Header */}
        <div className="flex items-center justify-between gap-1.5 border-b border-stone-200 px-2.5 py-2">
          <div
            role="tablist"
            aria-label="Left panel mode"
            className="grid flex-1 grid-cols-5 rounded-lg bg-stone-200/70 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inventory'}
              onClick={() => setActiveTab('inventory')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
                activeTab === 'inventory'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" />
              <span>Inventory</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'catalog'}
              onClick={() => setActiveTab('catalog')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
                activeTab === 'catalog'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
              <span>Catalog</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'analysis'}
              onClick={() => setActiveTab('analysis')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
                activeTab === 'analysis'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Activity className="h-3.5 w-3.5 shrink-0" />
              <span>Analysis</span>
              {(spatialSummary.hardErrorCount > 0 || spatialSummary.warningCount > 0) && (
                <span
                  className={`rounded-full px-1 text-[9px] font-semibold tabular-nums ${
                    spatialSummary.hardErrorCount > 0
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {spatialSummary.hardErrorCount > 0
                    ? spatialSummary.hardErrorCount
                    : spatialSummary.warningCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'optimize'}
              onClick={() => setActiveTab('optimize')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-1 py-1 text-[10.5px] font-medium transition-colors ${
                activeTab === 'optimize'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>Optimize</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'assistant'}
              onClick={() => setActiveTab('assistant')}
              className={`inline-flex items-center justify-center gap-0.5 rounded-md px-1 py-1 text-[10px] font-medium transition-colors ${
                activeTab === 'assistant'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Bot className="h-3 w-3 shrink-0" />
              <span>AI</span>
            </button>
          </div>

          <button
            type="button"
            onClick={toggleLeftSidebar}
            aria-label="Collapse room inventory panel"
            className="rounded-md p-1 text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        {activeTab === 'catalog' ? (
          <CatalogPanel />
        ) : activeTab === 'analysis' ? (
          <SpatialAnalysisPanel />
        ) : activeTab === 'optimize' ? (
          <OptimizationPanel />
        ) : activeTab === 'assistant' ? (
          <AssistantPanel />
        ) : (
          <>
            {/* Live Camera-Aware Wall Cutaway Readout */}
            <div className="border-b border-stone-200 px-3.5 py-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-stone-600">
                <span>Active Wall Visibility</span>
                <span className="text-stone-400">Auto-Cutaway</span>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1">
                {WALL_LABELS.map((w) => {
                  const visible = wallVisibility[w.key];
                  return (
                    <div
                      key={w.key}
                      title={`${w.name}: ${visible ? 'Visible' : 'Cutaway (camera-facing)'}`}
                      className={`rounded-md border px-1.5 py-1 text-center text-[11px] font-medium transition-colors ${
                        visible
                          ? 'border-stone-300 bg-white text-stone-800'
                          : 'border-dashed border-stone-300 bg-stone-100/60 text-stone-400'
                      }`}
                    >
                      {w.short}
                    </div>
                  );
                })}
                <div
                  title={`Ceiling: ${wallVisibility.ceiling ? 'Visible' : 'Hidden'}`}
                  className={`rounded-md border px-1.5 py-1 text-center text-[11px] font-medium transition-colors ${
                    wallVisibility.ceiling
                      ? 'border-stone-300 bg-white text-stone-800'
                      : 'border-dashed border-stone-300 bg-stone-100/60 text-stone-400'
                  }`}
                >
                  Ceil
                </div>
              </div>
            </div>

            {/* Architectural Openings & Furniture List */}
            <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
              <div className="mb-3 rounded-xl border border-stone-200/80 bg-white/80 p-2">
                <div className="flex items-center justify-between gap-1 px-0.5">
                  <span className="text-[11px] font-medium text-stone-600">
                    Openings ({project.openings.length})
                  </span>
                  <select
                    aria-label="Target wall for new opening"
                    value={targetWall}
                    onChange={(e) => setTargetWall(e.target.value as WallSide)}
                    className="rounded-sm border border-stone-200 bg-stone-50 px-1 py-0.5 text-[10px] font-medium text-stone-700"
                  >
                    {(['north', 'south', 'east', 'west'] as WallSide[]).map((w) => (
                      <option key={w} value={w}>
                        {getWallLabel(w)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => addOpening('door', targetWall)}
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-1 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
                  >
                    <Plus className="h-3 w-3" />
                    Door
                  </button>
                  <button
                    type="button"
                    onClick={() => addOpening('window', targetWall)}
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-1 text-[11px] font-medium text-stone-800 hover:bg-stone-100"
                  >
                    <Plus className="h-3 w-3" />
                    Window
                  </button>
                </div>

                {project.openings.length === 0 ? (
                  <p className="mt-2 px-1 text-[11px] text-amber-800">
                    No doors or windows configured.
                  </p>
                ) : (
                  <ul aria-label="Architectural openings list" className="mt-2 space-y-1">
                    {project.openings.map((op) => {
                      const selected = selectedOpeningId === op.id;
                      const Icon = op.kind === 'door' ? DoorOpen : AppWindow;
                      const linked = project.furniture.filter(
                        (f) => f.openingAttachment?.openingId === op.id,
                      );
                      return (
                        <li key={op.id} className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => focusOpening(op.id)}
                            className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                              selected
                                ? 'bg-amber-700/12 text-amber-950 ring-1 ring-amber-700/35'
                                : 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-900'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                              {op.label}
                            </span>
                            <span className="rounded-sm bg-stone-100 px-1 py-0.5 text-[10px] font-medium text-stone-600">
                              {getWallShortLabel(op.wall)}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${op.label}`}
                            onClick={() => {
                              if (linked.length > 0) setPendingDeleteOpening(op);
                              else removeOpening(op.id);
                            }}
                            className="rounded-md p-1 text-stone-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-stone-500">
                <span>Furnishings &amp; Decor</span>
                <span className="tabular-nums">{project.furniture.length}</span>
              </div>

              <ul aria-label="Furniture list" className="space-y-1">
                {project.furniture.map((item) => {
                  const catalog = getCatalogItem(item.catalogId);
                  const Icon = catalog ? CATEGORY_ICON[catalog.category] : Sparkles;
                  const selected = selectedItemId === item.id;

                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => focusItem(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          selected
                            ? 'bg-amber-700/12 text-amber-950 ring-1 ring-amber-700/35'
                            : 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-900'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                            selected
                              ? 'bg-amber-700 text-white'
                              : 'bg-white text-stone-600 ring-1 ring-stone-200'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1 truncate text-xs font-medium">
                            <span className="truncate">{item.label}</span>
                            {optimizationLocks.includes(item.id) && (
                              <Lock
                                className="h-3 w-3 shrink-0 text-amber-700"
                                aria-label="Locked for optimization"
                              />
                            )}
                          </span>
                          {catalog && (
                            <span className="block truncate text-[11px] text-stone-500 tabular-nums">
                              {(catalog.dimensions.width * item.scale[0]).toFixed(2)} ×{' '}
                              {(catalog.dimensions.depth * item.scale[2]).toFixed(2)} m
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Restore Default Room Footer */}
            <div className="border-t border-stone-200 p-2.5">
              <button
                type="button"
                onClick={() => setConfirmRestoreOpen(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Default Room</span>
              </button>
            </div>
          </>
        )}
      </aside>

      <RestoreRoomDialog
        open={confirmRestoreOpen}
        onCancel={() => setConfirmRestoreOpen(false)}
        onConfirm={() => {
          setConfirmRestoreOpen(false);
          restoreDefaultRoom();
        }}
      />

      <ConfirmOpeningDeleteDialog
        open={pendingDeleteOpening !== null}
        opening={pendingDeleteOpening}
        linkedFixtures={
          pendingDeleteOpening
            ? project.furniture.filter(
                (f) => f.openingAttachment?.openingId === pendingDeleteOpening.id,
              )
            : []
        }
        onCancel={() => setPendingDeleteOpening(null)}
        onConfirm={() => {
          if (pendingDeleteOpening) removeOpening(pendingDeleteOpening.id);
          setPendingDeleteOpening(null);
        }}
      />
    </>
  );
}
