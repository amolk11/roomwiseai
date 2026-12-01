import { describe, expect, it } from 'vitest';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import {
  LOCAL_PROJECT_STORAGE_KEY,
  loadLocalProject,
  saveLocalProject,
} from '../../src/services/localPersistence';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe('localPersistence', () => {
  it('saves and loads a valid project document round-trip', () => {
    const storage = createMemoryStorage();
    const saveRes = saveLocalProject(DEFAULT_BEDROOM_PROJECT, storage);
    expect(saveRes.ok).toBe(true);

    const loadRes = loadLocalProject(storage);
    expect(loadRes.status).toBe('restored');
    expect(loadRes.project?.id).toBe(DEFAULT_BEDROOM_PROJECT.id);
    expect(loadRes.project?.furniture).toHaveLength(
      DEFAULT_BEDROOM_PROJECT.furniture.length,
    );
  });

  it('migrates valid schema 1.0.0 projects to 1.1.0 with inferred attachments', () => {
    const legacyV10 = {
      schemaVersion: '1.0.0',
      id: 'legacy-bedroom',
      name: 'Legacy Edited Room',
      roomType: 'bedroom',
      dimensions: { ...DEFAULT_BEDROOM_PROJECT.dimensions },
      openings: DEFAULT_BEDROOM_PROJECT.openings.map((o) => ({ ...o })),
      furniture: DEFAULT_BEDROOM_PROJECT.furniture.map((f) => ({
        id: f.id,
        catalogId: f.catalogId,
        label: f.label,
        position: [...f.position],
        rotationY: f.rotationY,
        scale: [...f.scale],
        supportId: f.supportId,
        attachedWall: f.attachedWall,
        ceilingMounted: f.ceilingMounted,
      })),
    };
    const storage = createMemoryStorage({
      [LOCAL_PROJECT_STORAGE_KEY]: JSON.stringify(legacyV10),
    });
    const res = loadLocalProject(storage);
    expect(res.status).toBe('restored');
    expect(res.migrated).toBe(true);
    expect(res.project?.schemaVersion).toBe('1.1.0');
    const curtain = res.project?.furniture.find((f) => f.id === 'curtains-north-left');
    expect(curtain?.openingAttachment?.openingId).toBe('window-north-main');
    const art = res.project?.furniture.find((f) => f.id === 'frame-headboard-01');
    expect(art?.wallAnchor?.wall).toBe('west');
    const pendant = res.project?.furniture.find((f) => f.id === 'pendant-ceiling-01');
    expect(pendant?.ceilingAnchor?.normalizedX).toBeCloseTo(0.5, 4);
  });

  it('preserves incompatible legacy schema 1.0.0 data without overwriting storage', () => {
    const oversizedLegacy = JSON.stringify({
      ...DEFAULT_BEDROOM_PROJECT,
      schemaVersion: '1.0.0',
      dimensions: { ...DEFAULT_BEDROOM_PROJECT.dimensions, width: 16.0 },
    });
    const storage = createMemoryStorage({
      [LOCAL_PROJECT_STORAGE_KEY]: oversizedLegacy,
    });
    const res = loadLocalProject(storage);
    expect(res.status).toBe('incompatible-legacy');
    expect(storage.getItem(LOCAL_PROJECT_STORAGE_KEY)).toBe(oversizedLegacy);
  });

  it('handles corrupted JSON safely without throwing', () => {
    const storage = createMemoryStorage({
      [LOCAL_PROJECT_STORAGE_KEY]: '{corrupted-json',
    });
    const res = loadLocalProject(storage);
    expect(res.status).toBe('corrupt');
  });

  it('handles invalid schema documents safely', () => {
    const storage = createMemoryStorage({
      [LOCAL_PROJECT_STORAGE_KEY]: JSON.stringify({
        schemaVersion: '1.0.0',
        id: 'bad',
        dimensions: { width: -5 },
      }),
    });
    const res = loadLocalProject(storage);
    expect(res.status).toBe('corrupt');
  });

  it('preserves incompatible future-schema payloads and reports unsupported version', () => {
    const futurePayload = JSON.stringify({ schemaVersion: '9.0.0', id: 'future' });
    const storage = createMemoryStorage({
      [LOCAL_PROJECT_STORAGE_KEY]: futurePayload,
    });
    const res = loadLocalProject(storage);
    expect(res.status).toBe('unsupported-version');
    expect(storage.getItem(LOCAL_PROJECT_STORAGE_KEY)).toBe(futurePayload);
  });

  it('handles storage quota/permission errors gracefully', () => {
    const failingStorage: Storage = {
      ...createMemoryStorage(),
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };

    expect(loadLocalProject(failingStorage).status).toBe('unavailable');
    const saveRes = saveLocalProject(DEFAULT_BEDROOM_PROJECT, failingStorage);
    expect(saveRes.ok).toBe(false);
    expect(saveRes.error).toContain('QuotaExceededError');
  });
});
