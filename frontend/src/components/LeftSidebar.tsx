import { useState } from 'react';
import {
  Archive,
  Armchair,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Lamp,
  LayoutGrid,
  List,
  RotateCcw,
  Sparkles,
  Table2,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { useStudioStore } from '../state/useStudioStore';
import type { FurnitureCategory, WallOrientation } from '../types/room';
import { CatalogPanel } from './CatalogPanel';
import { RestoreRoomDialog } from './RestoreRoomDialog';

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
  const leftSidebarOpen = useStudioStore((s) => s.leftSidebarOpen);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const focusItem = useStudioStore((s) => s.focusItem);
  const toggleLeftSidebar = useStudioStore((s) => s.toggleLeftSidebar);
  const restoreDefaultRoom = useStudioStore((s) => s.restoreDefaultRoom);

  const [activeTab, setActiveTab] = useState<'inventory' | 'catalog'>('inventory');
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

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
        className="z-20 flex h-full w-72 shrink-0 flex-col border-r border-stone-200 bg-[#faf8f5]"
      >
        {/* Tab Switcher & Collapse Header */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-3 py-2">
          <div
            role="tablist"
            aria-label="Left panel mode"
            className="grid flex-1 grid-cols-2 rounded-lg bg-stone-200/70 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inventory'}
              onClick={() => setActiveTab('inventory')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                activeTab === 'inventory'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Inventory</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'catalog'}
              onClick={() => setActiveTab('catalog')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                activeTab === 'catalog'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Catalog</span>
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

            {/* Furniture & Decor List */}
            <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-stone-500">
                <span>Furnishings &amp; Decor</span>
                <span className="tabular-nums">{project.furniture.length}</span>
              </div>

              <ul className="space-y-1">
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
                          <span className="block truncate text-xs font-medium">
                            {item.label}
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
    </>
  );
}
