import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  ProjectDocumentSchema,
} from '../domain/projectSchema';
import type { ProjectDocument } from '../types/room';

export const LOCAL_PROJECT_STORAGE_KEY = 'roomwise-ai:project:v1';

export interface LoadProjectResult {
  status: 'empty' | 'restored' | 'corrupt' | 'unsupported-version' | 'unavailable';
  project?: ProjectDocument;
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
 * Loads and validates a saved ProjectDocument from localStorage.
 * Never throws on corrupt JSON or unsupported future schema versions.
 * Preserves incompatible future-schema payloads instead of silently overwriting them.
 */
export function loadLocalProject(storageOverride?: Storage): LoadProjectResult {
  const storage = getSafeStorage(storageOverride);
  if (!storage) {
    return {
      status: 'unavailable',
      message: 'Browser local storage is unavailable; edits will remain in memory for this session.',
    };
  }

  let raw: string | null = null;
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

  if (
    typeof parsedJson === 'object' &&
    parsedJson !== null &&
    'schemaVersion' in parsedJson &&
    (parsedJson as { schemaVersion?: unknown }).schemaVersion !== CURRENT_PROJECT_SCHEMA_VERSION
  ) {
    const foundVersion = String((parsedJson as { schemaVersion?: unknown }).schemaVersion);
    return {
      status: 'unsupported-version',
      message: `Saved project uses schema version "${foundVersion}" (expected "${CURRENT_PROJECT_SCHEMA_VERSION}"). Preserved stored payload and loaded default bedroom.`,
    };
  }

  const validated = ProjectDocumentSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      status: 'corrupt',
      message: 'Saved local project failed schema validation. Loaded default bedroom.',
    };
  }

  return {
    status: 'restored',
    project: validated.data,
    message: 'Restored saved room from local storage.',
  };
}

/**
 * Saves a validated ProjectDocument to localStorage.
 * Returns { ok: false, error } on quota/permission errors or invalid documents.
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
    return { ok: false, error: `Save failed: ${detail}` };
  }
}
