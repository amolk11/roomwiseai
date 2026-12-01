import { describe, expect, it } from 'vitest';
import { FURNITURE_CATALOG } from '../../src/catalog/furnitureCatalog';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { validateProjectDocument } from '../../src/domain/projectSchema';

describe('DEFAULT_BEDROOM_PROJECT', () => {
  it('matches canonical 4.8m x 4.2m x 2.8m bedroom dimensions and schema', () => {
    const parsed = validateProjectDocument(DEFAULT_BEDROOM_PROJECT);
    expect(parsed.dimensions.width).toBe(4.8);
    expect(parsed.dimensions.length).toBe(4.2);
    expect(parsed.dimensions.height).toBe(2.8);
  });

  it('references valid catalog items with non-negative floor elevation', () => {
    for (const item of DEFAULT_BEDROOM_PROJECT.furniture) {
      expect(FURNITURE_CATALOG[item.catalogId]).toBeDefined();
      expect(item.position[1]).toBeGreaterThanOrEqual(0);
      expect(item.position[0]).toBeGreaterThanOrEqual(0);
      expect(item.position[0]).toBeLessThanOrEqual(DEFAULT_BEDROOM_PROJECT.dimensions.width);
      expect(item.position[2]).toBeGreaterThanOrEqual(0);
      expect(item.position[2]).toBeLessThanOrEqual(DEFAULT_BEDROOM_PROJECT.dimensions.length);
    }
  });

  it('rejects malformed project documents', () => {
    expect(() =>
      validateProjectDocument({
        schemaVersion: '1.0.0',
        id: '',
        name: 'Bad',
        roomType: 'bedroom',
      }),
    ).toThrow();
  });
});
