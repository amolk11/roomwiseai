import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  DoorOpen,
  ExternalLink,
  Info,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import { QUALITY_PROFILES } from '../scene/qualityConfig';
import { useStudioStore } from '../state/useStudioStore';

export function RightInspector() {
  const project = useStudioStore((s) => s.project);
  const selectedItemId = useStudioStore((s) => s.selectedItemId);
  const rightSidebarOpen = useStudioStore((s) => s.rightSidebarOpen);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const selectItem = useStudioStore((s) => s.selectItem);
  const focusItem = useStudioStore((s) => s.focusItem);
  const toggleRightSidebar = useStudioStore((s) => s.toggleRightSidebar);

  const selectedItem = project.furniture.find((f) => f.id === selectedItemId);
  const catalogItem = selectedItem
    ? getCatalogItem(selectedItem.catalogId)
    : undefined;

  if (!rightSidebarOpen) {
    return (
      <div className="z-20 flex h-full w-10 shrink-0 flex-col items-center border-l border-stone-200 bg-[#faf8f5] py-3">
        <button
          type="button"
          onClick={toggleRightSidebar}
          aria-label="Expand inspector panel"
          title="Expand Inspector"
          className="rounded-md p-1.5 text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const area = (project.dimensions.width * project.dimensions.length).toFixed(2);
  const volume = (
    project.dimensions.width *
    project.dimensions.length *
    project.dimensions.height
  ).toFixed(1);

  return (
    <aside
      aria-label="Object and Room Inspector"
      className="z-20 flex h-full w-72 shrink-0 flex-col border-l border-stone-200 bg-[#faf8f5]"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-stone-600" />
          <h2 className="text-xs font-semibold tracking-wide text-stone-800 uppercase">
            {selectedItem ? 'Object Inspector' : 'Room Properties'}
          </h2>
        </div>
        <button
          type="button"
          onClick={toggleRightSidebar}
          aria-label="Collapse inspector panel"
          className="rounded-md p-1 text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {selectedItem && catalogItem ? (
          <div className="space-y-4">
            {/* Selected Object Header */}
            <div className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-sm bg-amber-700/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase">
                    {catalogItem.category}
                  </span>
                  <h3 className="mt-1 text-sm font-semibold text-stone-900">
                    {selectedItem.label}
                  </h3>
                  <p className="text-[11px] text-stone-500">{catalogItem.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => selectItem(null)}
                  aria-label="Clear selection"
                  className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => focusItem(selectedItem.id)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Focus on Object
              </button>
            </div>

            {/* Physical Dimensions */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Dimensions (m)
              </h4>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <dt className="text-[10px] text-stone-500">Width</dt>
                  <dd className="text-xs font-semibold text-stone-900 tabular-nums">
                    {(catalogItem.dimensions.width * selectedItem.scale[0]).toFixed(2)}
                  </dd>
                </div>
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <dt className="text-[10px] text-stone-500">Depth</dt>
                  <dd className="text-xs font-semibold text-stone-900 tabular-nums">
                    {(catalogItem.dimensions.depth * selectedItem.scale[2]).toFixed(2)}
                  </dd>
                </div>
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <dt className="text-[10px] text-stone-500">Height</dt>
                  <dd className="text-xs font-semibold text-stone-900 tabular-nums">
                    {(catalogItem.dimensions.height * selectedItem.scale[1]).toFixed(2)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Canonical Transform */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Spatial Coordinates
              </h4>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-stone-500">Position X (West→East)</dt>
                  <dd className="font-medium text-stone-900 tabular-nums">
                    {selectedItem.position[0].toFixed(2)} m
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Elevation Y (Floor=0)</dt>
                  <dd className="font-medium text-stone-900 tabular-nums">
                    {selectedItem.position[1].toFixed(2)} m
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-500">Position Z (South→North)</dt>
                  <dd className="font-medium text-stone-900 tabular-nums">
                    {selectedItem.position[2].toFixed(2)} m
                  </dd>
                </div>
                <div className="flex justify-between border-t border-stone-100 pt-1.5">
                  <dt className="text-stone-500">Yaw Rotation</dt>
                  <dd className="font-medium text-stone-900 tabular-nums">
                    {Math.round((selectedItem.rotationY * 180) / Math.PI)}°
                  </dd>
                </div>
              </dl>
            </section>

            {/* Material & Provenance */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <h4 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Materials &amp; Attribution
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-700">
                {catalogItem.materialSummary}
              </p>
              <dl className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-[11px]">
                <div>
                  <dt className="text-stone-400">Author</dt>
                  <dd className="font-medium text-stone-800">{catalogItem.author}</dd>
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-stone-400">License</span>
                  <span className="rounded-sm bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700">
                    {catalogItem.license}
                  </span>
                </div>
              </dl>
              <a
                href={catalogItem.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 hover:underline"
              >
                Asset Source
                <ExternalLink className="h-3 w-3" />
              </a>
            </section>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Architectural Summary */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <h3 className="text-xs font-semibold text-stone-900">
                {project.name}
              </h3>
              <p className="mt-0.5 text-[11px] text-stone-500">
                Warm contemporary oak &amp; plaster bedroom
              </p>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-stone-50 p-2">
                  <dt className="text-[10px] text-stone-500">Floor Area</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">
                    {area} m²
                  </dd>
                </div>
                <div className="rounded-lg bg-stone-50 p-2">
                  <dt className="text-[10px] text-stone-500">Room Volume</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">
                    {volume} m³
                  </dd>
                </div>
                <div className="rounded-lg bg-stone-50 p-2">
                  <dt className="text-[10px] text-stone-500">Width × Length</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">
                    {project.dimensions.width.toFixed(1)} ×{' '}
                    {project.dimensions.length.toFixed(1)} m
                  </dd>
                </div>
                <div className="rounded-lg bg-stone-50 p-2">
                  <dt className="text-[10px] text-stone-500">Ceiling Height</dt>
                  <dd className="font-semibold text-stone-900 tabular-nums">
                    {project.dimensions.height.toFixed(1)} m
                  </dd>
                </div>
              </dl>
            </section>

            {/* Architectural Openings */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                <DoorOpen className="h-3.5 w-3.5" />
                <span>Architectural Openings</span>
              </div>
              <ul className="mt-2 space-y-2">
                {project.openings.map((op) => (
                  <li
                    key={op.id}
                    className="rounded-lg border border-stone-100 bg-stone-50/70 px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-stone-800">{op.label}</span>
                      <span className="rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-medium text-stone-600 uppercase ring-1 ring-stone-200">
                        {op.wall}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                      {op.width.toFixed(2)} × {op.height.toFixed(2)} m · Sill{' '}
                      {op.sillHeight.toFixed(2)} m
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            {/* Active Rendering Profile */}
            <section className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                <Info className="h-3.5 w-3.5" />
                <span>Rendering Profile</span>
              </div>
              <p className="mt-1.5 text-xs font-medium text-stone-900">
                {QUALITY_PROFILES[qualityProfile].label}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                {QUALITY_PROFILES[qualityProfile].description}
              </p>
              <p className="mt-2.5 border-t border-stone-100 pt-2 text-[11px] leading-relaxed text-stone-500">
                Click any furniture piece in the 3D scene or inventory list to inspect its
                dimensions, placement, and material provenance.
              </p>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}
