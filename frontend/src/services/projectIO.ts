import { resolveRoomAppearance } from '../domain/appearancePresets';
import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  cloneProjectDocument,
  migrateProjectDocument,
} from '../domain/projectSchema';
import type { ProjectDocument } from '../types/room';

export interface ImportProjectResult {
  ok: boolean;
  project?: ProjectDocument;
  migrated?: boolean;
  message?: string;
  error?: string;
}

export function getProjectExportFilename(project: ProjectDocument): string {
  const slug = project.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'roomwise-project'}-v${CURRENT_PROJECT_SCHEMA_VERSION}.json`;
}

/**
 * Serializes solely canonical ProjectDocument data (dimensions, openings, furniture, appearance).
 * Never exports API keys, backend secrets, previews, worker state, or assistant history.
 */
export function serializeProjectForExport(project: ProjectDocument): string {
  const cloned = cloneProjectDocument(project);
  const cleanDoc: ProjectDocument = {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: cloned.id,
    name: cloned.name,
    roomType: cloned.roomType,
    dimensions: cloned.dimensions,
    openings: cloned.openings,
    furniture: cloned.furniture,
    appearance: resolveRoomAppearance(cloned.appearance),
  };
  return JSON.stringify(cleanDoc, null, 2);
}

export function parseImportedProjectJson(rawText: string): ImportProjectResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'Selected JSON file is empty.' };
  }
  if (rawText.length > 2_000_000) {
    return { ok: false, error: 'Project file exceeds 2 MB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in imported file.' };
  }

  const migrated = migrateProjectDocument(parsed);
  if (migrated.status === 'ok' && migrated.project) {
    return {
      ok: true,
      project: migrated.project,
      migrated: migrated.migrated,
      message: migrated.message ?? `Imported "${migrated.project.name}" cleanly.`,
    };
  }

  return {
    ok: false,
    error: migrated.message ?? 'Imported JSON failed RoomWise ProjectDocument schema validation.',
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function captureViewportScreenshot(projectName: string): { ok: boolean; error?: string } {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="room-viewport"] canvas');
  if (!canvas) {
    return { ok: false, error: '3D WebGL viewport canvas is unavailable.' };
  }
  try {
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    const slug = projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    link.href = dataUrl;
    link.download = `${slug || 'roomwise'}-view.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Browser blocked WebGL screenshot export; use standard browser screenshot as fallback.',
    };
  }
}
