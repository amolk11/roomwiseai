import { create } from 'zustand';
import { getCatalogItem, FURNITURE_CATALOG } from '../catalog/furnitureCatalog';
import { CommandHistory } from '../commands/commandHistory';
import {
  AddFurnitureCommand,
  DuplicateFurnitureCommand,
  RemoveFurnitureCommand,
  RestoreDefaultRoomCommand,
  TransformFurnitureCommand,
  createStableInstanceId,
} from '../commands/furnitureCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../domain/defaultBedroom';
import { cloneProjectDocument } from '../domain/projectSchema';
import { findInitialPlacementPosition } from '../geometry/bounds';
import type { WallVisibilityState } from '../geometry/roomCutaway';
import {
  loadLocalProject,
  saveLocalProject,
} from '../services/localPersistence';
import type {
  EditMode,
  ProjectDocument,
  QualityProfile,
  SaveStatus,
  SceneMetrics,
  ViewMode,
  WebXRCapabilityStatus,
} from '../types/room';

export type CameraAction =
  | { type: 'preset'; viewMode: ViewMode; nonce: number }
  | { type: 'fit'; nonce: number }
  | { type: 'reset'; nonce: number }
  | { type: 'focus'; itemId: string; nonce: number };

export interface TransientTransformPreview {
  itemId: string;
  position: [number, number, number];
  rotationY: number;
  wasClamped: boolean;
}

interface StudioState {
  project: ProjectDocument;
  viewMode: ViewMode;
  editMode: EditMode;
  snapEnabled: boolean;
  isTransforming: boolean;
  transientTransform: TransientTransformPreview | null;
  qualityProfile: QualityProfile;
  selectedItemId: string | null;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  isPresentationMode: boolean;
  savedPanelState: { left: boolean; right: boolean } | null;
  wallVisibility: WallVisibilityState;
  cameraAction: CameraAction;
  webxrStatus: WebXRCapabilityStatus;
  sceneError: string | null;
  editorFeedback: { kind: 'info' | 'warning' | 'error'; message: string } | null;
  saveStatus: SaveStatus;
  saveMessage: string | null;
  autosaveProtected: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  shadowRefreshNonce: number;
  metrics: SceneMetrics | null;

  setViewMode: (mode: ViewMode) => void;
  setEditMode: (mode: EditMode) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setTransforming: (active: boolean) => void;
  setTransientTransform: (preview: TransientTransformPreview | null) => void;
  setQualityProfile: (profile: QualityProfile) => void;
  selectItem: (id: string | null) => void;
  focusItem: (id: string) => void;
  fitRoom: () => void;
  resetView: () => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  enterPresentationMode: () => void;
  exitPresentationMode: () => void;
  setWallVisibility: (visibility: WallVisibilityState) => void;
  setWebxrStatus: (status: WebXRCapabilityStatus) => void;
  setSceneError: (error: string | null) => void;
  setEditorFeedback: (
    feedback: { kind: 'info' | 'warning' | 'error'; message: string } | null,
  ) => void;
  setMetrics: (metrics: SceneMetrics) => void;

  // Transactional editing operations (single shared CommandHistory)
  addFurnitureFromCatalog: (catalogId: string) => boolean;
  duplicateSelectedFurniture: () => boolean;
  removeSelectedFurniture: () => boolean;
  commitTransform: (params: {
    itemId: string;
    beforePos: [number, number, number];
    beforeRotY: number;
    afterPos: [number, number, number];
    afterRotY: number;
    policy: 'clamp' | 'reject';
    applySnap?: boolean;
  }) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  restoreDefaultRoom: () => boolean;
  hydrateFromPersistence: () => void;
  flushPendingSave: () => void;
  resetHistoryForTest: () => void;
}

let actionNonce = 1;
const nextNonce = () => ++actionNonce;

const commandHistory = new CommandHistory(100);
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveProject: ProjectDocument | null = null;

function syncHistoryFlags() {
  return {
    canUndo: commandHistory.canUndo,
    canRedo: commandHistory.canRedo,
    undoLabel: commandHistory.peekUndoLabel(),
    redoLabel: commandHistory.peekRedoLabel(),
  };
}

export const useStudioStore = create<StudioState>((set, get) => {
  const scheduleSave = (project: ProjectDocument) => {
    if (get().autosaveProtected) {
      pendingSaveProject = null;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      set({
        saveStatus: 'error',
        saveMessage:
          'Newer-schema project in localStorage is protected from overwrite. Use Restore Default Bedroom to save locally.',
      });
      return;
    }

    pendingSaveProject = project;
    set({ saveStatus: 'saving', saveMessage: null });

    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const toSave = pendingSaveProject;
      pendingSaveProject = null;
      if (!toSave || get().autosaveProtected) return;
      const res = saveLocalProject(toSave);
      if (res.ok) {
        set({ saveStatus: 'saved', saveMessage: null });
      } else {
        set({ saveStatus: 'error', saveMessage: res.error ?? 'Save failed' });
      }
    }, 280);
  };

  return {
    project: cloneProjectDocument(DEFAULT_BEDROOM_PROJECT),
    viewMode: 'dollhouse',
    editMode: 'select',
    snapEnabled: true,
    isTransforming: false,
    transientTransform: null,
    qualityProfile: 'balanced',
    selectedItemId: null,
    leftSidebarOpen: true,
    rightSidebarOpen: true,
    isPresentationMode: false,
    savedPanelState: null,
    wallVisibility: {
      west: true,
      east: false,
      south: false,
      north: true,
      ceiling: false,
    },
    cameraAction: { type: 'preset', viewMode: 'dollhouse', nonce: 1 },
    webxrStatus: {
      checked: false,
      apiAvailable: false,
      isSecureContext: false,
      immersiveVrSupported: null,
      summary: 'Checking WebXR…',
      detail: 'Inspecting browser WebXR Device API availability.',
    },
    sceneError: null,
    editorFeedback: null,
    saveStatus: 'idle',
    saveMessage: null,
    autosaveProtected: false,
    ...syncHistoryFlags(),
    shadowRefreshNonce: 1,
    metrics: null,

    setViewMode: (mode) =>
      set({
        viewMode: mode,
        isTransforming: false,
        transientTransform: null,
        cameraAction: { type: 'preset', viewMode: mode, nonce: nextNonce() },
      }),

    setEditMode: (editMode) =>
      set((state) => {
        if (editMode !== 'select' && state.selectedItemId) {
          const item = state.project.furniture.find((f) => f.id === state.selectedItemId);
          const cat = item ? getCatalogItem(item.catalogId) : undefined;
          if (cat && cat.placementType !== 'floor') {
            return {
              editMode: 'select',
              editorFeedback: {
                kind: 'warning',
                message: `${cat.name} is ${cat.placementType}-mounted and cannot be moved or rotated directly in v0.2.0.`,
              },
            };
          }
        }
        return {
          editMode,
          isTransforming: false,
          transientTransform: null,
          editorFeedback: null,
        };
      }),

    setSnapEnabled: (snapEnabled) => set({ snapEnabled }),

    setTransforming: (isTransforming) => set({ isTransforming }),

    setTransientTransform: (transientTransform) => set({ transientTransform }),

    setQualityProfile: (qualityProfile) => set({ qualityProfile }),

    selectItem: (selectedItemId) =>
      set((state) => {
        let nextEditMode = state.editMode;
        if (selectedItemId) {
          const item = state.project.furniture.find((f) => f.id === selectedItemId);
          const cat = item ? getCatalogItem(item.catalogId) : undefined;
          if (cat && cat.placementType !== 'floor' && state.editMode !== 'select') {
            nextEditMode = 'select';
          }
        } else {
          nextEditMode = 'select';
        }
        return {
          selectedItemId,
          editMode: nextEditMode,
          isTransforming: false,
          transientTransform: null,
          editorFeedback: null,
          rightSidebarOpen: selectedItemId ? true : state.rightSidebarOpen,
        };
      }),

    focusItem: (itemId) =>
      set((state) => ({
        selectedItemId: itemId,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        rightSidebarOpen: state.isPresentationMode ? false : true,
        cameraAction: { type: 'focus', itemId, nonce: nextNonce() },
      })),

    fitRoom: () =>
      set({
        cameraAction: { type: 'fit', nonce: nextNonce() },
      }),

    resetView: () =>
      set({
        viewMode: 'dollhouse',
        selectedItemId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        cameraAction: { type: 'reset', nonce: nextNonce() },
      }),

    toggleLeftSidebar: () =>
      set((state) => ({ leftSidebarOpen: !state.leftSidebarOpen })),

    toggleRightSidebar: () =>
      set((state) => ({ rightSidebarOpen: !state.rightSidebarOpen })),

    enterPresentationMode: () => {
      const { leftSidebarOpen, rightSidebarOpen, isPresentationMode } = get();
      if (isPresentationMode) return;
      set({
        isPresentationMode: true,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        savedPanelState: { left: leftSidebarOpen, right: rightSidebarOpen },
        leftSidebarOpen: false,
        rightSidebarOpen: false,
      });
    },

    exitPresentationMode: () => {
      const { savedPanelState, isPresentationMode } = get();
      if (!isPresentationMode) return;
      set({
        isPresentationMode: false,
        leftSidebarOpen: savedPanelState?.left ?? true,
        rightSidebarOpen: savedPanelState?.right ?? true,
        savedPanelState: null,
      });
    },

    setWallVisibility: (wallVisibility) =>
      set((state) => {
        const prev = state.wallVisibility;
        if (
          prev.west === wallVisibility.west &&
          prev.east === wallVisibility.east &&
          prev.south === wallVisibility.south &&
          prev.north === wallVisibility.north &&
          prev.ceiling === wallVisibility.ceiling
        ) {
          return state;
        }
        return { wallVisibility };
      }),

    setWebxrStatus: (webxrStatus) => set({ webxrStatus }),
    setSceneError: (sceneError) => set({ sceneError }),
    setEditorFeedback: (editorFeedback) => set({ editorFeedback }),
    setMetrics: (metrics) => set({ metrics }),

    addFurnitureFromCatalog: (catalogId) => {
      const state = get();
      const cat = getCatalogItem(catalogId);
      if (!cat) {
        set({
          editorFeedback: { kind: 'error', message: `Unknown catalog item "${catalogId}".` },
        });
        return false;
      }
      if (cat.placementType !== 'floor') {
        set({
          editorFeedback: {
            kind: 'warning',
            message: `${cat.name} is ${cat.placementType}-mounted; adding non-floor items is deferred beyond v0.2.0.`,
          },
        });
        return false;
      }

      const placement = findInitialPlacementPosition(
        state.project.dimensions,
        cat,
        state.project.furniture,
        FURNITURE_CATALOG,
      );

      if (!placement.valid) {
        set({
          editorFeedback: {
            kind: 'error',
            message: placement.reason ?? 'Item cannot fit inside current room bounds.',
          },
        });
        return false;
      }

      const newId = createStableInstanceId(cat.id, state.project.furniture);
      const countOfSame = state.project.furniture.filter(
        (f) => f.catalogId === cat.id,
      ).length;
      const shortTitle = cat.name.replace(/^Modern\s+/i, '');
      const label = countOfSame > 0 ? `${shortTitle} ${countOfSame + 1}` : shortTitle;

      const cmd = new AddFurnitureCommand({
        id: newId,
        catalogId: cat.id,
        label,
        position: [placement.x, 0, placement.z],
        rotationY: placement.rotationY,
        scale: [1, 1, 1],
      });

      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set({
          editorFeedback: { kind: 'error', message: res.error ?? 'Failed to add furniture.' },
        });
        return false;
      }

      set((prev) => ({
        project: res.nextProject,
        selectedItemId: res.nextSelectionId ?? newId,
        rightSidebarOpen: true,
        editorFeedback: { kind: 'info', message: `Added ${label} to room.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    duplicateSelectedFurniture: () => {
      const state = get();
      if (!state.selectedItemId) return false;
      const item = state.project.furniture.find((f) => f.id === state.selectedItemId);
      if (!item) return false;

      const cmd = new DuplicateFurnitureCommand(item.id, item.label);
      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set({
          editorFeedback: {
            kind: 'warning',
            message: res.error ?? 'Could not duplicate selected item.',
          },
        });
        return false;
      }

      set((prev) => ({
        project: res.nextProject,
        selectedItemId: res.nextSelectionId ?? state.selectedItemId,
        rightSidebarOpen: true,
        editorFeedback: { kind: 'info', message: `Duplicated ${item.label}.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    removeSelectedFurniture: () => {
      const state = get();
      if (!state.selectedItemId) return false;
      const item = state.project.furniture.find((f) => f.id === state.selectedItemId);
      if (!item) return false;

      const cmd = new RemoveFurnitureCommand(item.id, item.label);
      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set({
          editorFeedback: {
            kind: 'warning',
            message: res.error ?? 'Selected item cannot be deleted.',
          },
        });
        return false;
      }

      set((prev) => ({
        project: res.nextProject,
        selectedItemId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        editorFeedback: { kind: 'info', message: `Removed ${item.label}.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    commitTransform: ({
      itemId,
      beforePos,
      beforeRotY,
      afterPos,
      afterRotY,
      policy,
      applySnap,
    }) => {
      const state = get();
      const item = state.project.furniture.find((f) => f.id === itemId);
      if (!item) return false;

      const cmd = new TransformFurnitureCommand({
        targetId: itemId,
        label: item.label,
        beforePos,
        beforeRotY,
        afterPos,
        afterRotY,
        snapEnabled: applySnap ?? state.snapEnabled,
        policy,
      });

      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set({
          isTransforming: false,
          transientTransform: null,
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Placement rejected by room boundaries.',
          },
        });
        return false;
      }

      if (res.noOp) {
        set({
          isTransforming: false,
          transientTransform: null,
        });
        return true;
      }

      set((prev) => ({
        project: res.nextProject,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    undo: () => {
      const state = get();
      const res = commandHistory.undo(state.project);
      if (!res.ok) return false;

      set((prev) => ({
        project: res.nextProject,
        selectedItemId:
          res.nextSelectionId !== undefined ? res.nextSelectionId : prev.selectedItemId,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: { kind: 'info', message: 'Undid last edit.' },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    redo: () => {
      const state = get();
      const res = commandHistory.redo(state.project);
      if (!res.ok) return false;

      set((prev) => ({
        project: res.nextProject,
        selectedItemId:
          res.nextSelectionId !== undefined ? res.nextSelectionId : prev.selectedItemId,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: { kind: 'info', message: 'Redid edit.' },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    restoreDefaultRoom: () => {
      const state = get();
      const cmd = new RestoreDefaultRoomCommand(
        DEFAULT_BEDROOM_PROJECT,
        state.selectedItemId,
      );
      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) return false;
      if (res.noOp) {
        set({
          editorFeedback: { kind: 'info', message: 'Room already matches the default bedroom.' },
        });
        return true;
      }

      set((prev) => ({
        project: res.nextProject,
        selectedItemId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        autosaveProtected: false,
        editorFeedback: { kind: 'info', message: 'Restored default bedroom.' },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      // Explicit restore clears future-schema protection and saves immediately
      const immediate = saveLocalProject(res.nextProject);
      if (immediate.ok) {
        set({ saveStatus: 'saved', saveMessage: null });
      } else {
        scheduleSave(res.nextProject);
      }
      return true;
    },

    hydrateFromPersistence: () => {
      const loaded = loadLocalProject();
      if (loaded.status === 'restored' && loaded.project) {
        commandHistory.clear();
        set((prev) => ({
          project: loaded.project,
          selectedItemId: null,
          saveStatus: 'restored',
          saveMessage: loaded.message ?? 'Restored local project.',
          autosaveProtected: false,
          shadowRefreshNonce: prev.shadowRefreshNonce + 1,
          ...syncHistoryFlags(),
        }));
      } else if (loaded.status === 'unsupported-version') {
        commandHistory.clear();
        pendingSaveProject = null;
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
        }
        set({
          project: cloneProjectDocument(DEFAULT_BEDROOM_PROJECT),
          saveStatus: 'error',
          saveMessage: loaded.message ?? null,
          autosaveProtected: true,
          editorFeedback: loaded.message
            ? { kind: 'warning', message: loaded.message }
            : null,
          ...syncHistoryFlags(),
        });
      } else if (loaded.status === 'corrupt') {
        commandHistory.clear();
        set({
          project: cloneProjectDocument(DEFAULT_BEDROOM_PROJECT),
          saveStatus: 'error',
          saveMessage: loaded.message ?? null,
          autosaveProtected: false,
          editorFeedback: loaded.message
            ? { kind: 'warning', message: loaded.message }
            : null,
          ...syncHistoryFlags(),
        });
      } else if (loaded.status === 'unavailable') {
        set({
          saveStatus: 'error',
          saveMessage: loaded.message ?? null,
        });
      }
    },

    flushPendingSave: () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (get().autosaveProtected) {
        pendingSaveProject = null;
        return;
      }
      if (pendingSaveProject) {
        const toSave = pendingSaveProject;
        pendingSaveProject = null;
        const res = saveLocalProject(toSave);
        set({
          saveStatus: res.ok ? 'saved' : 'error',
          saveMessage: res.ok ? null : (res.error ?? 'Save failed'),
        });
      }
    },

    resetHistoryForTest: () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      pendingSaveProject = null;
      commandHistory.clear();
      set({
        project: cloneProjectDocument(DEFAULT_BEDROOM_PROJECT),
        selectedItemId: null,
        editMode: 'select',
        snapEnabled: true,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        saveStatus: 'idle',
        saveMessage: null,
        autosaveProtected: false,
        ...syncHistoryFlags(),
      });
    },
  };
});
