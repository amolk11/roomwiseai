import {
  ProjectDocumentSchema,
  migrateProjectDocument,
} from '../domain/projectSchema';
import type { ProjectDocument } from '../types/room';

export const LOCAL_PROJECT_STORAGE_KEY = 'roomwise-ai:project:v1';

export interface LoadProjectResult {
  status:
    | 'empty'
    | 'restored'
    | 'corrupt'
    | 'unsupported-version'
    | 'incompatible-legacy'
    | 'unavailable';
  project?: ProjectDocument;
  migrated?: boolean;
  message?: string;
}

export interface SaveProjectResult {
  ok: boolean;
  error?: string;
}

function getSafeStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Loads, migrates (`1.0.0 -> 1.1.0`), and validates a saved ProjectDocument from localStorage.
 * Never throws on corrupt JSON or unsupported/incompatible payloads, and never overwrites stored data on failure.
 */
export function loadLocalProject(storageOverride?: Storage): LoadProjectResult {
  const storage = getSafeStorage(storageOverride);
  if (!storage) {
    return {
      status: 'unavailable',
      message: 'Browser local storage is unavailable; edits will remain in memory for this session.',
    };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(LOCAL_PROJECT_STORAGE_KEY);
  } catch {
    return {
      status: 'unavailable',
      message: 'Unable to read from browser local storage.',
    };
  }

  if (!raw) {
    return { status: 'empty' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return {
      status: 'corrupt',
      message: 'Saved local project was corrupted and could not be parsed. Using default bedroom.',
    };
  }

  const migrated = migrateProjectDocument(parsedJson);
  if (migrated.status === 'ok') {
    return {
      status: 'restored',
      project: migrated.project,
      migrated: migrated.migrated,
      message: migrated.message ?? 'Restored saved room from local storage.',
    };
  }
  if (migrated.status === 'unsupported-version') {
    return {
      status: 'unsupported-version',
      message: migrated.message,
    };
  }
  if (migrated.status === 'incompatible-legacy') {
    return {
      status: 'incompatible-legacy',
      message: migrated.message,
    };
  }

  return {
    status: 'corrupt',
    message: migrated.message,
  };
}

/**
 * Saves a validated ProjectDocument (`schemaVersion: "1.1.0"`) to localStorage.
 */
export function saveLocalProject(
  project: ProjectDocument,
  storageOverride?: Storage,
): SaveProjectResult {
  const validated = ProjectDocumentSchema.safeParse(project);
  if (!validated.success) {
    return { ok: false, error: 'Refused to save invalid project document.' };
  }

  const storage = getSafeStorage(storageOverride);
  if (!storage) {
    return { ok: false, error: 'Browser local storage is unavailable.' };
  }

  try {
    storage.setItem(LOCAL_PROJECT_STORAGE_KEY, JSON.stringify(validated.data));
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Storage quota or permission error';
    return { ok: false, error: `Could not save locally: ${detail}` };
  }
}
