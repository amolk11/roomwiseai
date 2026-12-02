import { Lamp, Palette, RotateCcw, Sun } from 'lucide-react';
import {
  CEILING_COLOR_PALETTE,
  FLOOR_FINISH_OPTIONS,
  LIGHTING_PRESET_CONFIGS,
  WALL_COLOR_PALETTE,
  resolveRoomAppearance,
} from '../domain/appearancePresets';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';
import type { LightingPresetId } from '../types/room';

export function DesignAppearancePanel() {
  const project = useStudioStore(selectDisplayedProject);
  const previewActive = useStudioStore((s) => Boolean(s.optimizationPreview || s.assistantPreview));
  const updateAppearance = useStudioStore((s) => s.updateAppearance);
  const resetAppearance = useStudioStore((s) => s.resetAppearance);
  const appearance = resolveRoomAppearance(project.appearance);

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-stone-900">
          <Palette className="h-3.5 w-3.5 text-amber-700" />
          <span>Materials & Lighting</span>
        </div>
        <button
          type="button"
          disabled={previewActive}
          onClick={() => resetAppearance()}
          className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[10.5px] font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Appearance
        </button>
      </div>

      {/* Floor Finishes */}
      <section aria-label="Floor Finish" className="space-y-1.5">
        <h3 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          Floor Finish
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {FLOOR_FINISH_OPTIONS.map((opt) => {
            const active = appearance.floorFinish === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={previewActive}
                onClick={() => updateAppearance({ floorFinish: opt.id }, `Floor: ${opt.label}`)}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-amber-700 bg-amber-50 text-amber-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-sm border border-stone-300"
                  style={{ backgroundColor: opt.swatchHex }}
                />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Wall Colors */}
      <section aria-label="Wall Color" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Wall Paint
          </h3>
          <label className="inline-flex items-center gap-1.5 text-[10.5px] text-stone-600">
            <span>Custom</span>
            <input
              type="color"
              aria-label="Custom wall color"
              disabled={previewActive}
              value={appearance.wallColor}
              onChange={(e) => updateAppearance({ wallColor: e.target.value }, 'Wall Color')}
              className="h-5 w-7 cursor-pointer rounded-sm border border-stone-300 bg-transparent p-0"
            />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {WALL_COLOR_PALETTE.map((swatch) => {
            const active = appearance.wallColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.id}
                type="button"
                disabled={previewActive}
                onClick={() => updateAppearance({ wallColor: swatch.hex }, `Wall: ${swatch.label}`)}
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[10.5px] font-medium transition-colors ${
                  active
                    ? 'border-amber-700 bg-amber-50 text-amber-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-stone-300"
                  style={{ backgroundColor: swatch.hex }}
                />
                <span className="truncate">{swatch.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Ceiling Color */}
      <section aria-label="Ceiling Color" className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Ceiling Color
          </h3>
          <input
            type="color"
            aria-label="Custom ceiling color"
            disabled={previewActive}
            value={appearance.ceilingColor}
            onChange={(e) => updateAppearance({ ceilingColor: e.target.value }, 'Ceiling Color')}
            className="h-5 w-7 cursor-pointer rounded-sm border border-stone-300 bg-transparent p-0"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {CEILING_COLOR_PALETTE.map((swatch) => {
            const active = appearance.ceilingColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.id}
                type="button"
                disabled={previewActive}
                onClick={() =>
                  updateAppearance({ ceilingColor: swatch.hex }, `Ceiling: ${swatch.label}`)
                }
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10.5px] font-medium ${
                  active
                    ? 'border-amber-700 bg-amber-50 text-amber-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-stone-300"
                  style={{ backgroundColor: swatch.hex }}
                />
                <span className="truncate">{swatch.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Artistic Lighting Presets */}
      <section aria-label="Lighting Customization" className="space-y-2 border-t border-stone-200 pt-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          <Sun className="h-3.5 w-3.5 text-amber-600" />
          <span>Scene Lighting (Visual)</span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(Object.keys(LIGHTING_PRESET_CONFIGS) as LightingPresetId[]).map((presetId) => {
            const cfg = LIGHTING_PRESET_CONFIGS[presetId];
            const active = appearance.lightingPreset === presetId;
            return (
              <button
                key={presetId}
                type="button"
                disabled={previewActive}
                onClick={() =>
                  updateAppearance({ lightingPreset: presetId }, `Lighting: ${cfg.label}`)
                }
                className={`rounded-md border px-2 py-1.5 text-[10.5px] font-medium transition-colors ${
                  active
                    ? 'border-amber-700 bg-amber-50 text-amber-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                {cfg.label}
              </button>
            );
          })}
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px] text-stone-700">
            <span>Light Intensity</span>
            <span className="font-semibold tabular-nums">
              {Math.round(appearance.lightIntensity * 100)}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Scene Light Intensity"
            min={0.3}
            max={2.0}
            step={0.05}
            disabled={previewActive}
            value={appearance.lightIntensity}
            onChange={(e) =>
              updateAppearance({ lightIntensity: Number(e.target.value) }, 'Light Intensity')
            }
            className="w-full accent-amber-700"
          />
        </label>

        <button
          type="button"
          disabled={previewActive}
          onClick={() =>
            updateAppearance(
              { practicalLampsOn: !appearance.practicalLampsOn },
              appearance.practicalLampsOn ? 'Turn Lamps Off' : 'Turn Lamps On',
            )
          }
          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
            appearance.practicalLampsOn
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-stone-200 bg-white text-stone-600'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Lamp className="h-3.5 w-3.5" />
            Practical Table & Ceiling Lamps
          </span>
          <span className="rounded-sm bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold">
            {appearance.practicalLampsOn ? 'ON' : 'OFF'}
          </span>
        </button>
      </section>
    </div>
  );
}
