import { useMemo, useState } from 'react';
import { ImageOff, Lock, Plus, Search, X } from 'lucide-react';
import { CATALOG_ITEMS } from '../catalog/furnitureCatalog';
import { useStudioStore } from '../state/useStudioStore';
import type { CatalogItem, FurnitureCategory } from '../types/room';

const CATEGORIES: { id: 'all' | FurnitureCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'bed', label: 'Bed' },
  { id: 'storage', label: 'Storage' },
  { id: 'table', label: 'Tables' },
  { id: 'seating', label: 'Seating' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'decor', label: 'Decor' },
];

function CatalogThumbnail({ item }: { item: CatalogItem }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  return (
    <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg border border-stone-200/80 bg-[#f4f0e8]">
      {status === 'loading' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-stone-200/60"
        />
      )}
      {status === 'error' ? (
        <div className="flex flex-col items-center gap-1 text-stone-400">
          <ImageOff className="h-5 w-5" />
          <span className="text-[10px]">Preview unavailable</span>
        </div>
      ) : (
        <img
          src={item.thumbnailPath}
          alt={item.name}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          className={`h-full w-full object-contain transition-opacity duration-200 ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      <span className="absolute left-1.5 top-1.5 rounded-sm bg-white/90 px-1.5 py-0.5 text-[10px] font-medium capitalize text-stone-700 shadow-2xs">
        {item.placementType}
      </span>
    </div>
  );
}

export function CatalogPanel() {
  const addFurnitureFromCatalog = useStudioStore((s) => s.addFurnitureFromCatalog);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FurnitureCategory>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Search & Category Filters */}
      <div className="border-b border-stone-200 px-3 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search furniture or tags…"
            aria-label="Search furniture catalog"
            className="w-full rounded-lg border border-stone-200 bg-white py-1.5 pl-8 pr-7 text-xs text-stone-800 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear catalog search"
              className="absolute right-2 top-1.5 rounded-sm p-0.5 text-stone-400 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Catalog categories">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat.id)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-stone-900 text-white'
                    : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:text-stone-900'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Catalog Grid */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white/70 p-4 text-center">
            <p className="text-xs font-medium text-stone-700">No matching furniture</p>
            <p className="mt-1 text-[11px] text-stone-500">
              Try clearing the search query or switching category.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
              className="mt-2.5 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filtered.map((item) => {
              const isFloor = item.placementType === 'floor';
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-stone-200 bg-white p-2.5 transition-shadow hover:shadow-xs"
                >
                  <CatalogThumbnail item={item} />

                  <div className="mt-2">
                    <h3 className="text-xs font-semibold leading-snug text-stone-900">
                      {item.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                      {item.dimensions.width.toFixed(2)} × {item.dimensions.depth.toFixed(2)} ×{' '}
                      {item.dimensions.height.toFixed(2)} m
                    </p>
                  </div>

                  {isFloor ? (
                    <button
                      type="button"
                      onClick={() => addFurnitureFromCatalog(item.id)}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add to Room
                    </button>
                  ) : (
                    <div
                      title={`${item.placementType}-mounted placement editing is scheduled for a future release`}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1.5 text-[11px] font-medium text-stone-500"
                    >
                      <Lock className="h-3 w-3" />
                      <span>{item.placementType}-mounted (read-only)</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
