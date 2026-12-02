import { create } from 'zustand';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  AddOpeningCommand,
  RemoveOpeningCommand,
  ResizeRoomCommand,
  UpdateOpeningCommand,
} from '../commands/architecturalCommands';
import { CommandHistory } from '../commands/commandHistory';
import {
  AddFurnitureCommand,
  DuplicateFurnitureCommand,
  RemoveFurnitureCommand,
  RestoreDefaultRoomCommand,
  TransformFurnitureCommand,
  createStableInstanceId,
} from '../commands/furnitureCommands';
import { ApplyOptimizedLayoutCommand } from '../commands/optimizationCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../domain/defaultBedroom';
import { cloneProjectDocument } from '../domain/projectSchema';
import type { WallVisibilityState } from '../geometry/roomCutaway';
import { createDefaultOpeningSpec } from '../geometry/openings';
import {
  DEFAULT_OPTIMIZATION_CONFIG,
  DEFAULT_OPTIMIZATION_PREFERENCES,
  createPreferencesFromPreset,
} from '../optimization/config';
import {
  applyTransformsToProject,
  expandEffectiveLockedIds,
} from '../optimization/constraints';
import type {
  OptimizationCandidate,
  OptimizationPreferences,
  OptimizationPresetId,
  OptimizationProgress,
  OptimizationResult,
  OptimizationWeights,
} from '../optimization/types';
import { OptimizationWorkerClient } from '../services/optimizationWorkerClient';
import {
  loadLocalProject,
  saveLocalProject,
} from '../services/localPersistence';
import { analyzeRoomSpatial, buildSpatialRevisionKey } from '../spatial/analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from '../spatial/config';
import { findSpatialInitialPlacementPosition } from '../spatial/placementSearch';
import type {
  DragPreviewSpatialResult,
  SpatialAnalysisReport,
} from '../spatial/types';
import type {
  EditMode,
  OpeningKind,
  ProjectDocument,
  QualityProfile,
  RoomDimensions,
  RoomOpening,
  SaveStatus,
  SceneMetrics,
  ViewMode,
  WallSide,
  WebXRCapabilityStatus,
} from '../types/room';

export type CameraAction =
  | { type: 'preset'; viewMode: ViewMode; nonce: number }
  | { type: 'fit'; nonce: number }
  | { type: 'reset'; nonce: number }
  | { type: 'focus'; itemId: string; nonce: number }
  | { type: 'focus-opening'; openingId: string; nonce: number };

export interface TransientTransformPreview {
  itemId: string;
  position: [number, number, number];
  rotationY: number;
  wasClamped: boolean;
}

export type LeftSidebarTab = 'inventory' | 'catalog' | 'analysis' | 'optimize';

export interface OptimizationPreviewState {
  candidate: OptimizationCandidate;
  previewProject: ProjectDocument;
  previewReport: SpatialAnalysisReport;
}

export interface SpatialOverlayLayersState {
  footprints: boolean;
  clearances: boolean;
  doorwayZones: boolean;
  windowZones: boolean;
  walkableGrid: boolean;
  reachableRegions: boolean;
  unreachableRegions: boolean;
  circulationPaths: boolean;
}

export type SpatialOverlayLayerKey = keyof SpatialOverlayLayersState;

const INITIAL_SPATIAL_LAYERS: SpatialOverlayLayersState = {
  footprints: true,
  clearances: false,
  doorwayZones: false,
  windowZones: false,
  walkableGrid: false,
  reachableRegions: false,
  unreachableRegions: false,
  circulationPaths: false,
};

const INITIAL_SPATIAL_REPORT = analyzeRoomSpatial(DEFAULT_BEDROOM_PROJECT);

interface StudioState {
  project: ProjectDocument;
  spatialReport: SpatialAnalysisReport;
  dragPreviewSpatial: DragPreviewSpatialResult | null;
  analysisOverlaysActive: boolean;
  spatialLayers: SpatialOverlayLayersState;
  selectedViolationId: string | null;
  leftSidebarTab: LeftSidebarTab;
  optimizationLocks: string[];
  optimizationPreferences: OptimizationPreferences;
  optimizationRunning: boolean;
  optimizationRequestId: string | null;
  optimizationProgress: OptimizationProgress | null;
  optimizationResult: OptimizationResult | null;
  optimizationPreview: OptimizationPreviewState | null;
  viewMode: ViewMode;
  editMode: EditMode;
  snapEnabled: boolean;
  isTransforming: boolean;
  transientTransform: TransientTransformPreview | null;
  qualityProfile: QualityProfile;
  selectedItemId: string | null;
  selectedOpeningId: string | null;
  ceilingOverride: boolean | null;
  showDimensionsOverlay: boolean;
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
  setLeftSidebarTab: (tab: LeftSidebarTab) => void;
  toggleAnalyzeMode: () => void;
  setAnalysisOverlaysActive: (active: boolean) => void;
  toggleSpatialLayer: (layer: SpatialOverlayLayerKey) => void;
  selectViolation: (violationId: string | null) => void;
  focusViolation: (violationId: string) => void;
  setDragPreviewSpatial: (preview: DragPreviewSpatialResult | null) => void;
  openOptimizeWorkspace: () => void;
  toggleFurnitureLock: (itemId: string) => void;
  lockSelectedFurniture: () => void;
  clearOptimizationLocks: () => void;
  setOptimizationPreset: (presetId: OptimizationPresetId) => void;
  setOptimizationWeights: (weights: OptimizationWeights) => void;
  setOptimizationOptions: (
    patch: Partial<
      Pick<
        OptimizationPreferences,
        'prioritizeWindowWorkspace' | 'displacementToleranceMeters' | 'requireAllDoorsAccessible'
      >
    >,
  ) => void;
  startOptimization: (options?: { seed?: number; maxEvaluations?: number }) => void;
  cancelOptimization: () => void;
  previewOptimizationCandidate: (candidateId: string) => void;
  cancelOptimizationPreview: () => void;
  applyOptimizationCandidate: (candidateId: string) => boolean;
  selectItem: (id: string | null) => void;
  focusItem: (id: string) => void;
  selectOpening: (id: string | null) => void;
  focusOpening: (id: string) => void;
  toggleCeilingVisibility: () => void;
  setShowDimensionsOverlay: (show: boolean) => void;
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
  resizeRoom: (dimensions: RoomDimensions) => { ok: boolean; error?: string };
  addOpening: (kind: OpeningKind, wall: WallSide) => { ok: boolean; error?: string; openingId?: string };
  updateOpening: (
    openingId: string,
    patch: Partial<Omit<RoomOpening, 'id' | 'kind'>>,
  ) => { ok: boolean; error?: string };
  removeOpening: (openingId: string) => { ok: boolean; error?: string };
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
const optimizationWorkerClient = new OptimizationWorkerClient();
let optRequestCounter = 1;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveProject: ProjectDocument | null = null;

function buildConfigSignature(
  prefs: OptimizationPreferences,
  locks: readonly string[],
): string {
  return `${JSON.stringify(prefs)}#${[...locks].sort().join(',')}`;
}

export const selectDisplayedProject = (state: StudioState): ProjectDocument =>
  state.optimizationPreview ? state.optimizationPreview.previewProject : state.project;

export const selectDisplayedSpatialReport = (state: StudioState): SpatialAnalysisReport =>
  state.optimizationPreview ? state.optimizationPreview.previewReport : state.spatialReport;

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
    spatialReport: INITIAL_SPATIAL_REPORT,
    dragPreviewSpatial: null,
    analysisOverlaysActive: false,
    spatialLayers: { ...INITIAL_SPATIAL_LAYERS },
    selectedViolationId: null,
    leftSidebarTab: 'inventory',
    optimizationLocks: [],
    optimizationPreferences: {
      ...DEFAULT_OPTIMIZATION_PREFERENCES,
      weights: { ...DEFAULT_OPTIMIZATION_PREFERENCES.weights },
    },
    optimizationRunning: false,
    optimizationRequestId: null,
    optimizationProgress: null,
    optimizationResult: null,
    optimizationPreview: null,
    viewMode: 'dollhouse',
    editMode: 'select',
    snapEnabled: true,
    isTransforming: false,
    transientTransform: null,
    qualityProfile: 'balanced',
    selectedItemId: null,
    selectedOpeningId: null,
    ceilingOverride: null,
    showDimensionsOverlay: false,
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
      set((state) => ({
        viewMode: mode,
        ceilingOverride: null,
        wallVisibility: {
          ...state.wallVisibility,
          ceiling: mode === 'room',
        },
        isTransforming: false,
        transientTransform: null,
        cameraAction: { type: 'preset', viewMode: mode, nonce: nextNonce() },
      })),

    toggleCeilingVisibility: () =>
      set((state) => {
        const currentEffective =
          state.ceilingOverride !== null ? state.ceilingOverride : state.viewMode === 'room';
        const nextCeiling = !currentEffective;
        return {
          ceilingOverride: nextCeiling,
          wallVisibility: { ...state.wallVisibility, ceiling: nextCeiling },
        };
      }),

    setShowDimensionsOverlay: (showDimensionsOverlay) => set({ showDimensionsOverlay }),

    setEditMode: (editMode) =>
      set((state) => {
        if (editMode !== 'select' && state.optimizationPreview) {
          return {
            editMode: 'select',
            editorFeedback: {
              kind: 'info',
              message: 'Apply or exit candidate preview before manual editing.',
            },
          };
        }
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

    setLeftSidebarTab: (leftSidebarTab) =>
      set((state) => ({
        leftSidebarTab,
        leftSidebarOpen: true,
        analysisOverlaysActive:
          leftSidebarTab === 'analysis' ? true : state.analysisOverlaysActive,
      })),

    toggleAnalyzeMode: () =>
      set((state) => {
        const nextActive = !state.analysisOverlaysActive;
        return {
          analysisOverlaysActive: nextActive,
          leftSidebarOpen: nextActive ? true : state.leftSidebarOpen,
          leftSidebarTab: nextActive
            ? 'analysis'
            : state.leftSidebarTab === 'analysis'
              ? 'inventory'
              : state.leftSidebarTab,
          selectedViolationId: nextActive ? state.selectedViolationId : null,
        };
      }),

    setAnalysisOverlaysActive: (analysisOverlaysActive) =>
      set((state) => ({
        analysisOverlaysActive,
        selectedViolationId: analysisOverlaysActive ? state.selectedViolationId : null,
      })),

    toggleSpatialLayer: (layer) =>
      set((state) => {
        const nextVal = !state.spatialLayers[layer];
        const nextLayers = { ...state.spatialLayers, [layer]: nextVal };
        if (layer === 'walkableGrid' && nextVal) {
          nextLayers.reachableRegions = true;
          nextLayers.unreachableRegions = true;
        } else if (layer === 'walkableGrid' && !nextVal) {
          nextLayers.reachableRegions = false;
          nextLayers.unreachableRegions = false;
        }
        return {
          analysisOverlaysActive: true,
          spatialLayers: nextLayers,
        };
      }),

    selectViolation: (selectedViolationId) => set({ selectedViolationId }),

    focusViolation: (violationId) =>
      set((state) => {
        const viol = state.spatialReport.violations.find((v) => v.id === violationId);
        if (!viol) return { selectedViolationId: violationId };
        const firstFurnId = viol.furnitureIds[0] ?? null;
        const firstOpenId = !firstFurnId ? (viol.openingIds[0] ?? null) : null;
        return {
          selectedViolationId: violationId,
          analysisOverlaysActive: true,
          selectedItemId: firstFurnId ?? state.selectedItemId,
          selectedOpeningId: firstOpenId ?? (firstFurnId ? null : state.selectedOpeningId),
          isTransforming: false,
          transientTransform: null,
          dragPreviewSpatial: null,
          rightSidebarOpen: state.isPresentationMode ? false : Boolean(firstFurnId || firstOpenId || state.rightSidebarOpen),
          cameraAction: firstFurnId
            ? { type: 'focus', itemId: firstFurnId, nonce: nextNonce() }
            : firstOpenId
              ? { type: 'focus-opening', openingId: firstOpenId, nonce: nextNonce() }
              : state.cameraAction,
        };
      }),

    setDragPreviewSpatial: (dragPreviewSpatial) => set({ dragPreviewSpatial }),

    openOptimizeWorkspace: () =>
      set((state) => ({
        leftSidebarOpen: true,
        leftSidebarTab: 'optimize',
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        editorFeedback: state.optimizationPreview ? state.editorFeedback : null,
      })),

    toggleFurnitureLock: (itemId) =>
      set((state) => {
        const exists = state.optimizationLocks.includes(itemId);
        const nextLocks = exists
          ? state.optimizationLocks.filter((id) => id !== itemId)
          : [...state.optimizationLocks, itemId];
        optimizationWorkerClient.cancel();
        return {
          optimizationLocks: nextLocks,
          optimizationRunning: false,
          optimizationRequestId: null,
          optimizationProgress: null,
          optimizationResult: null,
          optimizationPreview: null,
        };
      }),

    lockSelectedFurniture: () =>
      set((state) => {
        if (!state.selectedItemId) return state;
        if (state.optimizationLocks.includes(state.selectedItemId)) return state;
        optimizationWorkerClient.cancel();
        return {
          optimizationLocks: [...state.optimizationLocks, state.selectedItemId],
          optimizationRunning: false,
          optimizationRequestId: null,
          optimizationProgress: null,
          optimizationResult: null,
          optimizationPreview: null,
        };
      }),

    clearOptimizationLocks: () => {
      optimizationWorkerClient.cancel();
      set({
        optimizationLocks: [],
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        optimizationResult: null,
        optimizationPreview: null,
      });
    },

    setOptimizationPreset: (presetId) =>
      set((state) => {
        optimizationWorkerClient.cancel();
        return {
          optimizationPreferences: createPreferencesFromPreset(
            presetId,
            state.optimizationPreferences.requireAllDoorsAccessible,
          ),
          optimizationRunning: false,
          optimizationRequestId: null,
          optimizationProgress: null,
          optimizationResult: null,
          optimizationPreview: null,
        };
      }),

    setOptimizationWeights: (weights) =>
      set((state) => {
        optimizationWorkerClient.cancel();
        return {
          optimizationPreferences: {
            ...state.optimizationPreferences,
            weights: { ...weights },
          },
          optimizationRunning: false,
          optimizationRequestId: null,
          optimizationProgress: null,
          optimizationResult: null,
          optimizationPreview: null,
        };
      }),

    setOptimizationOptions: (patch) =>
      set((state) => {
        optimizationWorkerClient.cancel();
        return {
          optimizationPreferences: {
            ...state.optimizationPreferences,
            ...patch,
          },
          optimizationRunning: false,
          optimizationRequestId: null,
          optimizationProgress: null,
          optimizationResult: null,
          optimizationPreview: null,
        };
      }),

    startOptimization: (options) => {
      const state = get();
      const requestId = `opt-req-${Date.now()}-${optRequestCounter++}`;
      const baseRevisionKey = buildSpatialRevisionKey(state.project, DEFAULT_SPATIAL_CONFIG);
      const snapshot = cloneProjectDocument(state.project);
      const validLocks = state.optimizationLocks.filter((id) =>
        snapshot.furniture.some((f) => f.id === id),
      );
      const requestSig = buildConfigSignature(state.optimizationPreferences, validLocks);
      const optConfig = {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          ...(options?.seed !== undefined ? { seed: options.seed } : {}),
          ...(options?.maxEvaluations !== undefined
            ? {
                mode: 'deterministic-budget' as const,
                maxEvaluations: options.maxEvaluations,
              }
            : {}),
        },
        annealing: {
          ...DEFAULT_OPTIMIZATION_CONFIG.annealing,
          moveProbabilities: { ...DEFAULT_OPTIMIZATION_CONFIG.annealing.moveProbabilities },
        },
      };

      set({
        optimizationRunning: true,
        optimizationRequestId: requestId,
        optimizationProgress: {
          requestId,
          baseRevisionKey,
          evaluatedCount: 0,
          maxEvaluations: optConfig.budget.maxEvaluations,
          feasibleFound: 0,
          bestUtilitySoFar: null,
          elapsedMs: 0,
          phase: 'preflight',
        },
        optimizationResult: null,
        optimizationPreview: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
      });

      optimizationWorkerClient.start(
        {
          requestId,
          baseRevisionKey,
          projectSnapshot: snapshot,
          spatialConfig: DEFAULT_SPATIAL_CONFIG,
          optimizationConfig: optConfig,
          preferences: {
            ...state.optimizationPreferences,
            weights: { ...state.optimizationPreferences.weights },
          },
          lockedFurnitureIds: validLocks,
        },
        {
          onProgress: (progress) => {
            const cur = get();
            if (cur.optimizationRequestId !== progress.requestId) return;
            const liveRev = buildSpatialRevisionKey(cur.project, DEFAULT_SPATIAL_CONFIG);
            const liveSig = buildConfigSignature(cur.optimizationPreferences, cur.optimizationLocks);
            if (liveRev !== progress.baseRevisionKey || liveSig !== requestSig) {
              optimizationWorkerClient.cancel(progress.requestId);
              return;
            }
            set({ optimizationProgress: progress });
          },
          onCompleted: (result) => {
            const cur = get();
            if (cur.optimizationRequestId !== result.requestId) return;
            const liveRev = buildSpatialRevisionKey(cur.project, DEFAULT_SPATIAL_CONFIG);
            const liveSig = buildConfigSignature(cur.optimizationPreferences, cur.optimizationLocks);
            if (liveRev !== result.baseRevisionKey || liveSig !== requestSig) return;
            set({
              optimizationRunning: false,
              optimizationResult: result,
              optimizationProgress: null,
            });
          },
          onCancelled: (cancelledId) => {
            const cur = get();
            if (cur.optimizationRequestId !== cancelledId) return;
            set({
              optimizationRunning: false,
              optimizationRequestId: null,
              optimizationProgress: null,
              editorFeedback: { kind: 'info', message: 'Layout optimization cancelled.' },
            });
          },
          onError: (errReqId, errMsg) => {
            const cur = get();
            if (cur.optimizationRequestId !== errReqId) return;
            set({
              optimizationRunning: false,
              optimizationRequestId: null,
              optimizationProgress: null,
              editorFeedback: { kind: 'error', message: errMsg },
            });
          },
        },
      );
    },

    cancelOptimization: () => {
      const state = get();
      if (!state.optimizationRunning || !state.optimizationRequestId) return;
      optimizationWorkerClient.cancel(state.optimizationRequestId);
      set({
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        editorFeedback: { kind: 'info', message: 'Layout optimization cancelled.' },
      });
    },

    previewOptimizationCandidate: (candidateId) => {
      const state = get();
      const result = state.optimizationResult;
      if (!result) return;
      const cand = result.recommendations.find((c) => c.id === candidateId);
      if (!cand) return;

      const currentRev = buildSpatialRevisionKey(state.project, DEFAULT_SPATIAL_CONFIG);
      if (cand.baseRevisionKey !== currentRev) {
        set({
          optimizationPreview: null,
          optimizationResult: null,
          editorFeedback: {
            kind: 'warning',
            message: 'Room changed since optimization ran. Please optimize again.',
          },
        });
        return;
      }

      const effectiveLocks = expandEffectiveLockedIds(state.project, state.optimizationLocks);
      const previewProject = applyTransformsToProject(
        state.project,
        cand.transforms,
        effectiveLocks,
      );
      const previewReport = analyzeRoomSpatial(previewProject, DEFAULT_SPATIAL_CONFIG, {
        computePaths: true,
      });

      set((prev) => ({
        optimizationPreview: {
          candidate: cand,
          previewProject,
          previewReport,
        },
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        selectedViolationId: null,
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
      }));
    },

    cancelOptimizationPreview: () =>
      set((prev) => {
        if (!prev.optimizationPreview) return prev;
        return {
          optimizationPreview: null,
          selectedViolationId: null,
          shadowRefreshNonce: prev.shadowRefreshNonce + 1,
          editorFeedback: { kind: 'info', message: 'Exited candidate preview.' },
        };
      }),

    applyOptimizationCandidate: (candidateId) => {
      const state = get();
      const result = state.optimizationResult;
      const cand =
        result?.recommendations.find((c) => c.id === candidateId) ??
        (state.optimizationPreview?.candidate.id === candidateId
          ? state.optimizationPreview.candidate
          : undefined);
      if (!cand) return false;

      const currentRev = buildSpatialRevisionKey(state.project, DEFAULT_SPATIAL_CONFIG);
      const cmd = new ApplyOptimizedLayoutCommand({
        candidate: cand,
        expectedRevisionKey: currentRev,
        lockedFurnitureIds: state.optimizationLocks,
        spatialConfig: DEFAULT_SPATIAL_CONFIG,
        requireAllDoorsAccessible: state.optimizationPreferences.requireAllDoorsAccessible,
      });

      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set({
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Failed to apply layout optimization.',
          },
        });
        return false;
      }
      if (res.noOp) {
        set({
          optimizationPreview: null,
          editorFeedback: { kind: 'info', message: 'Selected layout matches current positions.' },
        });
        return true;
      }

      optimizationWorkerClient.cancel();
      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        optimizationPreview: null,
        optimizationResult: null,
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        editorFeedback: {
          kind: 'info',
          message: `Applied Optimization Option #${cand.rank}. Press Undo (Ctrl+Z) to revert.`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    selectItem: (selectedItemId) =>
      set((state) => {
        const isSameSelection = selectedItemId !== null && state.selectedItemId === selectedItemId;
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
          selectedOpeningId: selectedItemId ? null : state.selectedOpeningId,
          editMode: nextEditMode,
          isTransforming: false,
          transientTransform: null,
          dragPreviewSpatial: null,
          editorFeedback: isSameSelection ? state.editorFeedback : null,
          rightSidebarOpen: selectedItemId ? true : state.rightSidebarOpen,
        };
      }),

    focusItem: (itemId) =>
      set((state) => ({
        selectedItemId: itemId,
        selectedOpeningId: null,
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        rightSidebarOpen: state.isPresentationMode ? false : true,
        cameraAction: { type: 'focus', itemId, nonce: nextNonce() },
      })),

    selectOpening: (selectedOpeningId) =>
      set((state) => ({
        selectedOpeningId,
        selectedItemId: selectedOpeningId ? null : state.selectedItemId,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        rightSidebarOpen: selectedOpeningId ? true : state.rightSidebarOpen,
      })),

    focusOpening: (openingId) =>
      set((state) => ({
        selectedOpeningId: openingId,
        selectedItemId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        editorFeedback: null,
        rightSidebarOpen: state.isPresentationMode ? false : true,
        cameraAction: { type: 'focus-opening', openingId, nonce: nextNonce() },
      })),

    fitRoom: () =>
      set({
        cameraAction: { type: 'fit', nonce: nextNonce() },
      }),

    resetView: () =>
      set({
        viewMode: 'dollhouse',
        ceilingOverride: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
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
        dragPreviewSpatial: null,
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

      const placement = findSpatialInitialPlacementPosition(
        state.project,
        cat,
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        dragPreviewSpatial: null,
        selectedItemId: res.nextSelectionId ?? newId,
        selectedOpeningId: null,
        rightSidebarOpen: true,
        editorFeedback: { kind: 'info', message: `Added ${label} to room.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    resizeRoom: (dimensions) => {
      const state = get();
      // Cancel any active pointer drag before committing architectural geometry changes
      if (state.isTransforming || state.transientTransform || state.dragPreviewSpatial) {
        set({ isTransforming: false, transientTransform: null, dragPreviewSpatial: null });
      }
      const cmd = new ResizeRoomCommand(dimensions);
      const res = commandHistory.execute(cmd, get().project);
      if (!res.ok) {
        set({
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Room resize rejected by constraints.',
          },
        });
        return { ok: false, error: res.error };
      }
      if (res.noOp) {
        set({
          editorFeedback: { kind: 'info', message: 'Room dimensions unchanged.' },
        });
        return { ok: true };
      }

      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        editorFeedback: {
          kind: 'info',
          message: `Resized room to ${dimensions.width.toFixed(2)} × ${dimensions.length.toFixed(2)} × ${dimensions.height.toFixed(2)} m.`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return { ok: true };
    },

    addOpening: (kind, wall) => {
      const state = get();
      if (state.isTransforming || state.transientTransform || state.dragPreviewSpatial) {
        set({ isTransforming: false, transientTransform: null, dragPreviewSpatial: null });
      }
      const spec = createDefaultOpeningSpec(
        kind,
        wall,
        state.project.dimensions,
        state.project.openings,
        state.project.furniture,
      );
      if (!spec.ok) {
        set({
          editorFeedback: { kind: 'error', message: spec.error },
        });
        return { ok: false, error: spec.error };
      }

      const cmd = new AddOpeningCommand(spec.opening);
      const res = commandHistory.execute(cmd, get().project);
      if (!res.ok) {
        set({
          editorFeedback: { kind: 'error', message: res.error ?? 'Could not add opening.' },
        });
        return { ok: false, error: res.error };
      }

      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId: null,
        selectedOpeningId: spec.opening.id,
        editMode: 'select',
        rightSidebarOpen: true,
        editorFeedback: { kind: 'info', message: `Added ${spec.opening.label}.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return { ok: true, openingId: spec.opening.id };
    },

    updateOpening: (openingId, patch) => {
      const state = get();
      if (state.isTransforming || state.transientTransform || state.dragPreviewSpatial) {
        set({ isTransforming: false, transientTransform: null, dragPreviewSpatial: null });
      }
      const existing = state.project.openings.find((o) => o.id === openingId);
      const cmd = new UpdateOpeningCommand(openingId, patch, existing?.label ?? 'Opening');
      const res = commandHistory.execute(cmd, get().project);
      if (!res.ok) {
        set({
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Opening update rejected.',
          },
        });
        return { ok: false, error: res.error };
      }
      if (res.noOp) {
        return { ok: true };
      }

      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId: null,
        selectedOpeningId: openingId,
        editorFeedback: {
          kind: 'info',
          message: `Updated ${patch.label ?? existing?.label ?? 'opening'}.`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return { ok: true };
    },

    removeOpening: (openingId) => {
      const state = get();
      if (state.isTransforming || state.transientTransform || state.dragPreviewSpatial) {
        set({ isTransforming: false, transientTransform: null, dragPreviewSpatial: null });
      }
      const existing = state.project.openings.find((o) => o.id === openingId);
      const cmd = new RemoveOpeningCommand(openingId, existing?.label ?? 'Opening');
      const res = commandHistory.execute(cmd, get().project);
      if (!res.ok) {
        set({
          editorFeedback: { kind: 'error', message: res.error ?? 'Failed to remove opening.' },
        });
        return { ok: false, error: res.error };
      }

      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedOpeningId: null,
        editorFeedback: {
          kind: 'info',
          message: `Removed ${existing?.label ?? 'opening'}.`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return { ok: true };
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        dragPreviewSpatial: null,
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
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
          dragPreviewSpatial: null,
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Placement rejected by room constraints.',
          },
        });
        return false;
      }

      if (res.noOp) {
        set({
          isTransforming: false,
          transientTransform: null,
          dragPreviewSpatial: null,
        });
        return true;
      }

      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId:
          res.nextSelectionId !== undefined ? res.nextSelectionId : prev.selectedItemId,
        selectedOpeningId:
          res.nextOpeningSelectionId !== undefined
            ? res.nextOpeningSelectionId
            : res.nextSelectionId
              ? null
              : prev.selectedOpeningId,
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId:
          res.nextSelectionId !== undefined ? res.nextSelectionId : prev.selectedItemId,
        selectedOpeningId:
          res.nextOpeningSelectionId !== undefined
            ? res.nextOpeningSelectionId
            : res.nextSelectionId
              ? null
              : prev.selectedOpeningId,
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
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
        state.selectedOpeningId,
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
        spatialReport: analyzeRoomSpatial(res.nextProject),
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        autosaveProtected: false,
        editorFeedback: { kind: 'info', message: 'Restored default bedroom.' },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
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
        const restoredProject = loaded.project;
        commandHistory.clear();
        set((prev) => ({
          project: restoredProject,
          spatialReport: analyzeRoomSpatial(restoredProject),
          selectedItemId: null,
          selectedOpeningId: null,
          selectedViolationId: null,
          saveStatus: 'restored',
          saveMessage: loaded.message ?? 'Restored local project.',
          autosaveProtected: false,
          editorFeedback: loaded.migrated && loaded.message
            ? { kind: 'info', message: loaded.message }
            : prev.editorFeedback,
          shadowRefreshNonce: prev.shadowRefreshNonce + 1,
          ...syncHistoryFlags(),
        }));
        if (loaded.migrated) {
          scheduleSave(loaded.project);
        }
      } else if (
        loaded.status === 'unsupported-version' ||
        loaded.status === 'incompatible-legacy'
      ) {
        commandHistory.clear();
        pendingSaveProject = null;
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
        }
        const fallbackProject = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
        set({
          project: fallbackProject,
          spatialReport: INITIAL_SPATIAL_REPORT,
          selectedItemId: null,
          selectedOpeningId: null,
          selectedViolationId: null,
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
        const fallbackProject = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
        set({
          project: fallbackProject,
          spatialReport: INITIAL_SPATIAL_REPORT,
          selectedItemId: null,
          selectedOpeningId: null,
          selectedViolationId: null,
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
        spatialReport: INITIAL_SPATIAL_REPORT,
        dragPreviewSpatial: null,
        analysisOverlaysActive: false,
        spatialLayers: { ...INITIAL_SPATIAL_LAYERS },
        selectedViolationId: null,
        leftSidebarTab: 'inventory',
        optimizationLocks: [],
        optimizationPreferences: {
          ...DEFAULT_OPTIMIZATION_PREFERENCES,
          weights: { ...DEFAULT_OPTIMIZATION_PREFERENCES.weights },
        },
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        optimizationResult: null,
        optimizationPreview: null,
        ceilingOverride: null,
        showDimensionsOverlay: false,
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
      optimizationWorkerClient.cancel();
    },
  };
});

useStudioStore.subscribe((state, prev) => {
  if (state.project !== prev.project) {
    const newRev = buildSpatialRevisionKey(state.project, DEFAULT_SPATIAL_CONFIG);
    optimizationWorkerClient.invalidateRevision(newRev);
    const validIds = new Set(state.project.furniture.map((f) => f.id));
    const prunedLocks = state.optimizationLocks.filter((id) => validIds.has(id));
    if (
      state.optimizationPreview ||
      state.optimizationResult ||
      state.optimizationRunning ||
      prunedLocks.length !== state.optimizationLocks.length
    ) {
      useStudioStore.setState({
        optimizationPreview: null,
        optimizationResult: null,
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        optimizationLocks: prunedLocks,
      });
    }
  }
});
