import {
  buildRoomContextSnapshot,
} from '../assistant/contextBuilder';
import { runBrowserOfflineAssistant } from '../assistant/offlineDemo';
import { validateProposalIdentity } from '../assistant/proposalValidator';
import {
  simulateAssistantProposal,
  type SimulatedProposalResult,
} from '../assistant/toolExecutor';
import {
  ASSISTANT_CONTRACT_VERSION,
  type AssistantExecutionMode,
  type AssistantOptimizationStatus,
  type AssistantProposal,
  type AssistantUsage,
  type AssistantWarning,
  type BackendHealthResponse,
  type MetricReference,
  type ProposalLifecycleStatus,
  type StructuredError,
} from '../assistant/types';
import { UpdateAppearanceCommand } from '../commands/appearanceCommands';
import { ApplyAssistantBatchCommand } from '../commands/assistantCommands';
import { resolveRoomAppearance } from '../domain/appearancePresets';
import {
  DEMO_SCENARIOS,
  createNewEmptyProject,
  type DemoScenarioSpec,
} from '../domain/demoScenarios';
import { findWalkthroughSpawnPose } from '../spatial/walkthroughCollision';
import {
  AssistantClientError,
  fetchAssistantHealth,
  sendAssistantChat,
} from '../services/assistantClient';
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
  RoomAppearance,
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

export type LeftSidebarTab = 'inventory' | 'catalog' | 'analysis' | 'optimize' | 'assistant';

export interface AssistantProposalEntry {
  proposal: AssistantProposal;
  status: ProposalLifecycleStatus;
  simulation: SimulatedProposalResult;
}

export interface AssistantThreadMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modeUsed?: AssistantExecutionMode;
  baseRevisionKey: string;
  citedMetrics?: MetricReference[];
  proposals?: AssistantProposalEntry[];
  warnings?: AssistantWarning[];
  usage?: AssistantUsage | null;
}

export interface AssistantPreviewState {
  proposalId: string;
  title: string;
  previewProject: ProjectDocument;
  previewReport: SpatialAnalysisReport;
}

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

export type RightInspectorTab = 'room' | 'design' | 'project';

export interface VrSessionHandler {
  startVR: () => Promise<void>;
  endVR: () => Promise<void>;
}

export interface StudioState {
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
  optimizationActiveRunSig: string | null;
  optimizationProgress: OptimizationProgress | null;
  optimizationResult: OptimizationResult | null;
  optimizationPreview: OptimizationPreviewState | null;
  assistantMode: AssistantExecutionMode;
  assistantPrivacyAcknowledged: boolean;
  assistantHealth: BackendHealthResponse | null;
  assistantStatus: 'idle' | 'loading' | 'error';
  assistantActiveRequestId: string | null;
  assistantError: StructuredError | null;
  assistantMessages: AssistantThreadMessage[];
  assistantPreview: AssistantPreviewState | null;
  assistantOptimizationStatus: AssistantOptimizationStatus | null;
  assistantLastPrompt: string | null;
  rightInspectorTab: RightInspectorTab;
  preWalkthroughState: {
    viewMode: Exclude<ViewMode, 'walkthrough'>;
    leftSidebarOpen: boolean;
    rightSidebarOpen: boolean;
    ceilingOverride: boolean | null;
  } | null;
  walkthroughResetNonce: number;
  vrSessionActive: boolean;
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
  setRightInspectorTab: (tab: RightInspectorTab) => void;
  enterWalkthrough: () => boolean;
  exitWalkthrough: () => void;
  resetWalkthroughViewpoint: () => void;
  registerVrSessionHandler: (handler: VrSessionHandler | null) => void;
  setVrSessionActive: (active: boolean) => void;
  enterVR: () => Promise<void>;
  exitVR: () => Promise<void>;
  updateAppearance: (patch: Partial<RoomAppearance>, label?: string) => boolean;
  resetAppearance: () => boolean;
  renameProject: (name: string) => void;
  createNewProject: () => void;
  loadDemoScenario: (scenarioId: DemoScenarioSpec['id']) => void;
  loadImportedProject: (project: ProjectDocument, message?: string) => void;
  saveProjectNow: () => void;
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
  openAssistantWorkspace: () => void;
  checkAssistantHealth: () => Promise<void>;
  setAssistantMode: (mode: AssistantExecutionMode) => void;
  acknowledgeAssistantPrivacy: () => void;
  sendAssistantMessage: (message: string) => Promise<void>;
  cancelAssistantRequest: () => void;
  retryLastAssistantMessage: () => Promise<void>;
  previewAssistantProposal: (proposalId: string) => void;
  cancelAssistantPreview: () => void;
  applyAssistantProposal: (proposalId: string) => boolean;
  rejectAssistantProposal: (proposalId: string) => void;
  authorizeAssistantOptimization: (proposalId: string) => void;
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
  startOptimization: (options?: {
    seed?: number;
    maxEvaluations?: number;
    overridePreferences?: OptimizationPreferences;
    requestScopedLockIds?: string[];
    mode?: 'deterministic-budget' | 'interactive-time-budget';
  }) => void;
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
let assistantAbortController: AbortController | null = null;
let assistantRequestCounter = 1;
const appliedProposalIds = new Set<string>();
let vrSessionHandler: VrSessionHandler | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveProject: ProjectDocument | null = null;

function buildConfigSignature(
  prefs: OptimizationPreferences,
  locks: readonly string[],
): string {
  return `${JSON.stringify(prefs)}#${[...locks].sort().join(',')}`;
}

export const selectDisplayedProject = (state: StudioState): ProjectDocument =>
  state.assistantPreview
    ? state.assistantPreview.previewProject
    : state.optimizationPreview
      ? state.optimizationPreview.previewProject
      : state.project;

export const selectDisplayedSpatialReport = (state: StudioState): SpatialAnalysisReport =>
  state.assistantPreview
    ? state.assistantPreview.previewReport
    : state.optimizationPreview
      ? state.optimizationPreview.previewReport
      : state.spatialReport;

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
    optimizationActiveRunSig: null,
    optimizationProgress: null,
    optimizationResult: null,
    optimizationPreview: null,
    assistantMode: 'offline-demo',
    assistantPrivacyAcknowledged: false,
    assistantHealth: null,
    assistantStatus: 'idle',
    assistantActiveRequestId: null,
    assistantError: null,
    assistantMessages: [],
    assistantPreview: null,
    assistantOptimizationStatus: null,
    assistantLastPrompt: null,
    rightInspectorTab: 'room',
    preWalkthroughState: null,
    walkthroughResetNonce: 1,
    vrSessionActive: false,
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

    setRightInspectorTab: (rightInspectorTab) =>
      set({
        rightInspectorTab,
        rightSidebarOpen: true,
      }),

    setViewMode: (mode) => {
      if (mode === 'walkthrough') {
        get().enterWalkthrough();
        return;
      }
      set((state) => {
        const wasWalkthrough = state.viewMode === 'walkthrough';
        const prevSaved = state.preWalkthroughState;
        return {
          viewMode: mode,
          preWalkthroughState: null,
          leftSidebarOpen:
            wasWalkthrough && prevSaved && !state.isPresentationMode
              ? prevSaved.leftSidebarOpen
              : state.leftSidebarOpen,
          rightSidebarOpen:
            wasWalkthrough && prevSaved && !state.isPresentationMode
              ? prevSaved.rightSidebarOpen
              : state.rightSidebarOpen,
          ceilingOverride: null,
          wallVisibility: {
            ...state.wallVisibility,
            ceiling: mode === 'room',
          },
          isTransforming: false,
          transientTransform: null,
          cameraAction: { type: 'preset', viewMode: mode, nonce: nextNonce() },
        };
      });
    },

    enterWalkthrough: () => {
      const state = get();
      const targetProject = selectDisplayedProject(state);
      const spawn = findWalkthroughSpawnPose(targetProject);
      if (!spawn.ok) {
        set({
          editorFeedback: {
            kind: 'warning',
            message: spawn.reason ?? 'No walkable floor space available for Walkthrough.',
          },
        });
        return false;
      }
      const prevMode =
        state.viewMode === 'walkthrough'
          ? (state.preWalkthroughState?.viewMode ?? 'dollhouse')
          : state.viewMode;
      const saved = state.preWalkthroughState ?? {
        viewMode: prevMode,
        leftSidebarOpen: state.leftSidebarOpen,
        rightSidebarOpen: state.rightSidebarOpen,
        ceilingOverride: state.ceilingOverride,
      };
      set({
        viewMode: 'walkthrough',
        preWalkthroughState: saved,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        selectedItemId: null,
        selectedOpeningId: null,
        analysisOverlaysActive: false,
        showDimensionsOverlay: false,
        leftSidebarOpen: false,
        rightSidebarOpen: false,
        ceilingOverride: true,
        wallVisibility: {
          west: true,
          east: true,
          south: true,
          north: true,
          ceiling: true,
        },
        walkthroughResetNonce: nextNonce(),
      });
      return true;
    },

    exitWalkthrough: () =>
      set((state) => {
        if (state.viewMode !== 'walkthrough') return state;
        const saved = state.preWalkthroughState ?? {
          viewMode: 'dollhouse' as const,
          leftSidebarOpen: true,
          rightSidebarOpen: true,
          ceilingOverride: null,
        };
        return {
          viewMode: saved.viewMode,
          preWalkthroughState: null,
          leftSidebarOpen: state.isPresentationMode ? false : saved.leftSidebarOpen,
          rightSidebarOpen: state.isPresentationMode ? false : saved.rightSidebarOpen,
          ceilingOverride: saved.ceilingOverride,
          wallVisibility: {
            ...state.wallVisibility,
            ceiling:
              saved.ceilingOverride !== null
                ? saved.ceilingOverride
                : saved.viewMode === 'room',
          },
          cameraAction: { type: 'preset', viewMode: saved.viewMode, nonce: nextNonce() },
        };
      }),

    resetWalkthroughViewpoint: () =>
      set((state) => {
        if (state.viewMode !== 'walkthrough') return state;
        return { walkthroughResetNonce: nextNonce() };
      }),

    registerVrSessionHandler: (handler) => {
      vrSessionHandler = handler;
    },

    setVrSessionActive: (active) =>
      set((state) => ({
        vrSessionActive: active,
        ...(active
          ? {
              wallVisibility: {
                west: true,
                east: true,
                south: true,
                north: true,
                ceiling: true,
              },
              analysisOverlaysActive: false,
              showDimensionsOverlay: false,
              isTransforming: false,
              editMode: 'select' as const,
            }
          : {
              cameraAction: {
                type: 'preset' as const,
                viewMode: state.viewMode === 'walkthrough' ? 'dollhouse' : state.viewMode,
                nonce: nextNonce(),
              },
            }),
      })),

    enterVR: async () => {
      if (!vrSessionHandler) {
        set({
          editorFeedback: {
            kind: 'warning',
            message: 'WebXR renderer is still initializing. Use Desktop Walkthrough anytime.',
          },
        });
        return;
      }
      await vrSessionHandler.startVR();
    },

    exitVR: async () => {
      if (vrSessionHandler) {
        await vrSessionHandler.endVR();
      }
      set({ vrSessionActive: false });
    },

    updateAppearance: (patch, label) => {
      const state = get();
      const current = resolveRoomAppearance(state.project.appearance);
      const cmd = new UpdateAppearanceCommand(patch, current, label);
      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) return false;
      if (res.noOp) return true;
      set((prev) => ({
        project: res.nextProject,
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    resetAppearance: () => {
      const state = get();
      const current = resolveRoomAppearance(state.project.appearance);
      const cmd = new UpdateAppearanceCommand(null, current, 'Reset Interior Appearance');
      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok || res.noOp) return true;
      set((prev) => ({
        project: res.nextProject,
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        editorFeedback: { kind: 'info', message: 'Reset interior materials and lighting.' },
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    renameProject: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set((prev) => {
        const nextProject = { ...prev.project, name: trimmed.slice(0, 120) };
        scheduleSave(nextProject);
        return { project: nextProject };
      });
    },

    createNewProject: () => {
      const next = createNewEmptyProject();
      commandHistory.clear();
      appliedProposalIds.clear();
      set((prev) => ({
        project: next,
        spatialReport: analyzeRoomSpatial(next),
        optimizationPreview: null,
        optimizationResult: null,
        assistantPreview: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        editorFeedback: { kind: 'info', message: 'Created new empty studio room.' },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        cameraAction: { type: 'preset', viewMode: 'dollhouse', nonce: nextNonce() },
        ...syncHistoryFlags(),
      }));
      scheduleSave(next);
    },

    loadDemoScenario: (scenarioId) => {
      const spec = DEMO_SCENARIOS.find((d) => d.id === scenarioId);
      if (!spec) return;
      const next = spec.createProject();
      commandHistory.clear();
      appliedProposalIds.clear();
      set((prev) => ({
        project: next,
        spatialReport: analyzeRoomSpatial(next),
        optimizationPreview: null,
        optimizationResult: null,
        optimizationLocks: [],
        assistantPreview: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        viewMode: prev.viewMode === 'walkthrough' ? 'dollhouse' : prev.viewMode,
        preWalkthroughState: null,
        editorFeedback: { kind: 'info', message: `Loaded ${spec.title}.` },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        cameraAction: { type: 'preset', viewMode: 'dollhouse', nonce: nextNonce() },
        ...syncHistoryFlags(),
      }));
      scheduleSave(next);
    },

    loadImportedProject: (imported, message) => {
      const cloned = cloneProjectDocument(imported);
      commandHistory.clear();
      appliedProposalIds.clear();
      set((prev) => ({
        project: cloned,
        spatialReport: analyzeRoomSpatial(cloned),
        optimizationPreview: null,
        optimizationResult: null,
        optimizationLocks: [],
        assistantPreview: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        autosaveProtected: false,
        viewMode: prev.viewMode === 'walkthrough' ? 'dollhouse' : prev.viewMode,
        preWalkthroughState: null,
        editorFeedback: {
          kind: 'info',
          message: message ?? `Imported "${cloned.name}".`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        cameraAction: { type: 'preset', viewMode: 'dollhouse', nonce: nextNonce() },
        ...syncHistoryFlags(),
      }));
      scheduleSave(cloned);
    },

    saveProjectNow: () => {
      const state = get();
      const res = saveLocalProject(state.project);
      set({
        saveStatus: res.ok ? 'saved' : 'error',
        saveMessage: res.ok ? 'Saved project locally.' : (res.error ?? 'Save failed.'),
        editorFeedback: {
          kind: res.ok ? 'info' : 'error',
          message: res.ok ? 'Project saved to browser storage.' : (res.error ?? 'Save failed.'),
        },
      });
    },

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
        assistantPreview: null,
        editorFeedback: state.optimizationPreview ? state.editorFeedback : null,
      })),

    openAssistantWorkspace: () =>
      set({
        leftSidebarOpen: true,
        leftSidebarTab: 'assistant',
        isPresentationMode: false,
        optimizationPreview: null,
        selectedViolationId: null,
      }),

    checkAssistantHealth: async () => {
      const health = await fetchAssistantHealth();
      set({ assistantHealth: health });
    },

    setAssistantMode: (mode) =>
      set({
        assistantMode: mode,
        assistantError: null,
      }),

    acknowledgeAssistantPrivacy: () => set({ assistantPrivacyAcknowledged: true }),

    cancelAssistantRequest: () => {
      if (assistantAbortController) {
        assistantAbortController.abort();
        assistantAbortController = null;
      }
      set({
        assistantStatus: 'idle',
        assistantActiveRequestId: null,
        editorFeedback: { kind: 'info', message: 'Assistant request cancelled.' },
      });
    },

    retryLastAssistantMessage: async () => {
      const last = get().assistantLastPrompt;
      if (!last) return;
      await get().sendAssistantMessage(last);
    },

    sendAssistantMessage: async (rawMessage) => {
      const trimmed = rawMessage.trim();
      if (!trimmed) return;

      const state = get();
      if (state.assistantMode === 'online' && !state.assistantPrivacyAcknowledged) {
        set({
          assistantError: {
            code: 'PRIVACY_NOTICE_REQUIRED',
            message:
              'Please acknowledge the Online AI privacy notice before sending room metadata to OpenRouter.',
            retryable: false,
            suggestOfflineDemo: true,
          },
        });
        return;
      }

      if (assistantAbortController) {
        assistantAbortController.abort();
      }
      const controller = new AbortController();
      assistantAbortController = controller;

      const requestId = `asst-req-${Date.now()}-${assistantRequestCounter++}`;
      const baseRevisionKey = buildSpatialRevisionKey(state.project, DEFAULT_SPATIAL_CONFIG);

      const userMsg: AssistantThreadMessage = {
        id: `msg-u-${Date.now()}-${assistantRequestCounter++}`,
        role: 'user',
        content: trimmed,
        baseRevisionKey,
      };

      const history = state.assistantMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 2000),
        baseRevisionKey: m.baseRevisionKey,
      }));

      const roomContext = buildRoomContextSnapshot({
        project: state.project,
        spatialReport: state.spatialReport,
        preferences: state.optimizationPreferences,
        lockedFurnitureIds: state.optimizationLocks,
        candidates: state.optimizationResult?.recommendations ?? [],
      });

      set((prev) => ({
        assistantStatus: 'loading',
        assistantActiveRequestId: requestId,
        assistantError: null,
        assistantLastPrompt: trimmed,
        assistantMessages: [...prev.assistantMessages, userMsg],
      }));

      try {
        const requestPayload = {
          requestId,
          contractVersion: ASSISTANT_CONTRACT_VERSION,
          message: trimmed,
          mode: state.assistantMode,
          history,
          roomContext,
        };

        const response =
          state.assistantMode === 'offline-demo'
            ? runBrowserOfflineAssistant(requestPayload)
            : await sendAssistantChat(requestPayload, controller.signal);

        const cur = get();
        if (cur.assistantActiveRequestId !== requestId) {
          return;
        }
        if (assistantAbortController === controller) {
          assistantAbortController = null;
        }

        const proposalEntries: AssistantProposalEntry[] = response.proposals.map((proposal) => {
          const simulation = simulateAssistantProposal({
            proposal,
            project: cur.project,
            beforeReport: cur.spatialReport,
            preferences: cur.optimizationPreferences,
            lockedFurnitureIds: cur.optimizationLocks,
            appliedProposalIds,
          });
          return {
            proposal,
            status: simulation.stale
              ? 'stale'
              : simulation.valid
                ? 'validated'
                : 'validation_failed',
            simulation,
          };
        });

        const assistantMsg: AssistantThreadMessage = {
          id: `msg-a-${Date.now()}-${assistantRequestCounter++}`,
          role: 'assistant',
          content: response.assistantMessage,
          modeUsed: response.modeUsed,
          baseRevisionKey: response.baseRevisionKey,
          citedMetrics: response.citedMetrics,
          proposals: proposalEntries,
          warnings: response.warnings,
          usage: response.usage,
        };

        set((prev) => ({
          assistantStatus: 'idle',
          assistantActiveRequestId: null,
          assistantMessages: [...prev.assistantMessages, assistantMsg],
        }));
      } catch (err) {
        const cur = get();
        if (cur.assistantActiveRequestId !== requestId) return;
        if (assistantAbortController === controller) {
          assistantAbortController = null;
        }
        const structured: StructuredError =
          err instanceof AssistantClientError
            ? err.structured
            : {
                code: 'ASSISTANT_ERROR',
                message: err instanceof Error ? err.message : 'Assistant request failed.',
                retryable: true,
                suggestOfflineDemo: true,
              };
        if (structured.code === 'REQUEST_CANCELLED') {
          set({ assistantStatus: 'idle', assistantActiveRequestId: null });
          return;
        }
        set({
          assistantStatus: 'error',
          assistantActiveRequestId: null,
          assistantError: structured,
        });
      }
    },

    previewAssistantProposal: (proposalId) => {
      const state = get();
      const entry = state.assistantMessages
        .flatMap((m) => m.proposals ?? [])
        .find((p) => p.proposal.proposalId === proposalId);
      if (!entry) return;

      const recheck = simulateAssistantProposal({
        proposal: entry.proposal,
        project: state.project,
        beforeReport: state.spatialReport,
        preferences: state.optimizationPreferences,
        lockedFurnitureIds: state.optimizationLocks,
        appliedProposalIds,
      });

      if (!recheck.valid || !recheck.hasProjectMutations) {
        set((prev) => ({
          assistantPreview: null,
          assistantMessages: prev.assistantMessages.map((m) => ({
            ...m,
            proposals: m.proposals?.map((p) =>
              p.proposal.proposalId === proposalId
                ? {
                    ...p,
                    status: recheck.stale ? 'stale' : 'validation_failed',
                    simulation: recheck,
                  }
                : p,
            ),
          })),
          editorFeedback: {
            kind: 'warning',
            message: recheck.error ?? 'Proposal cannot be previewed.',
          },
        }));
        return;
      }

      set((prev) => ({
        optimizationPreview: null,
        assistantPreview: {
          proposalId,
          title: entry.proposal.title,
          previewProject: recheck.candidateProject,
          previewReport: recheck.afterReport,
        },
        assistantMessages: prev.assistantMessages.map((m) => ({
          ...m,
          proposals: m.proposals?.map((p) =>
            p.proposal.proposalId === proposalId
              ? { ...p, status: 'previewing', simulation: recheck }
              : p.status === 'previewing'
                ? { ...p, status: 'validated' }
                : p,
          ),
        })),
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
      }));
    },

    cancelAssistantPreview: () =>
      set((prev) => {
        if (!prev.assistantPreview) return prev;
        const previewId = prev.assistantPreview.proposalId;
        return {
          assistantPreview: null,
          shadowRefreshNonce: prev.shadowRefreshNonce + 1,
          assistantMessages: prev.assistantMessages.map((m) => ({
            ...m,
            proposals: m.proposals?.map((p) =>
              p.proposal.proposalId === previewId && p.status === 'previewing'
                ? { ...p, status: 'validated' }
                : p,
            ),
          })),
          editorFeedback: { kind: 'info', message: 'Exited AI proposal preview.' },
        };
      }),

    applyAssistantProposal: (proposalId) => {
      const state = get();
      const entry = state.assistantMessages
        .flatMap((m) => m.proposals ?? [])
        .find((p) => p.proposal.proposalId === proposalId);
      if (!entry) return false;

      const identity = validateProposalIdentity({
        proposal: entry.proposal,
        project: state.project,
        preferences: state.optimizationPreferences,
        lockedFurnitureIds: state.optimizationLocks,
        appliedProposalIds,
      });

      if (!identity.valid) {
        set((prev) => ({
          assistantPreview: null,
          assistantMessages: prev.assistantMessages.map((m) => ({
            ...m,
            proposals: m.proposals?.map((p) =>
              p.proposal.proposalId === proposalId
                ? {
                    ...p,
                    status: identity.stale ? 'stale' : 'validation_failed',
                  }
                : p,
            ),
          })),
          editorFeedback: {
            kind: 'warning',
            message: identity.reason ?? 'Proposal is no longer valid.',
          },
        }));
        return false;
      }

      const cmd = new ApplyAssistantBatchCommand({
        proposal: entry.proposal,
        beforeReport: state.spatialReport,
        preferences: state.optimizationPreferences,
        lockedFurnitureIds: state.optimizationLocks,
        appliedProposalIds,
      });

      const res = commandHistory.execute(cmd, state.project);
      if (!res.ok) {
        set((prev) => ({
          assistantPreview: null,
          assistantMessages: prev.assistantMessages.map((m) => ({
            ...m,
            proposals: m.proposals?.map((p) =>
              p.proposal.proposalId === proposalId
                ? { ...p, status: 'validation_failed' }
                : p,
            ),
          })),
          editorFeedback: {
            kind: 'error',
            message: res.error ?? 'Failed to apply AI proposal.',
          },
        }));
        return false;
      }

      appliedProposalIds.add(proposalId);
      set((prev) => ({
        project: res.nextProject,
        spatialReport: analyzeRoomSpatial(res.nextProject),
        assistantPreview: null,
        optimizationPreview: null,
        selectedItemId: null,
        selectedOpeningId: null,
        selectedViolationId: null,
        editMode: 'select',
        isTransforming: false,
        transientTransform: null,
        dragPreviewSpatial: null,
        assistantMessages: prev.assistantMessages.map((m) => ({
          ...m,
          proposals: m.proposals?.map((p) =>
            p.proposal.proposalId === proposalId ? { ...p, status: 'applied' } : p,
          ),
        })),
        editorFeedback: {
          kind: 'info',
          message: `Applied "${entry.proposal.title}". Press Ctrl+Z to undo.`,
        },
        shadowRefreshNonce: prev.shadowRefreshNonce + 1,
        ...syncHistoryFlags(),
      }));
      scheduleSave(res.nextProject);
      return true;
    },

    rejectAssistantProposal: (proposalId) =>
      set((prev) => ({
        assistantPreview:
          prev.assistantPreview?.proposalId === proposalId ? null : prev.assistantPreview,
        assistantMessages: prev.assistantMessages.map((m) => ({
          ...m,
          proposals: m.proposals?.map((p) =>
            p.proposal.proposalId === proposalId ? { ...p, status: 'rejected' } : p,
          ),
        })),
      })),

    authorizeAssistantOptimization: (proposalId) => {
      const state = get();
      const entry = state.assistantMessages
        .flatMap((m) => m.proposals ?? [])
        .find((p) => p.proposal.proposalId === proposalId);
      if (!entry) return;

      const recheck = simulateAssistantProposal({
        proposal: entry.proposal,
        project: state.project,
        beforeReport: state.spatialReport,
        preferences: state.optimizationPreferences,
        lockedFurnitureIds: state.optimizationLocks,
        appliedProposalIds,
      });

      if (!recheck.valid || !recheck.optimizationIntent) {
        set({
          editorFeedback: {
            kind: 'warning',
            message: recheck.error ?? 'Optimization proposal is no longer valid.',
          },
        });
        return;
      }

      const intent = recheck.optimizationIntent;
      const basePrefs = intent.preferencesPatch.presetId
        ? createPreferencesFromPreset(
            intent.preferencesPatch.presetId,
            intent.preferencesPatch.requireAllDoorsAccessible ??
              state.optimizationPreferences.requireAllDoorsAccessible,
          )
        : {
            ...state.optimizationPreferences,
            weights: { ...state.optimizationPreferences.weights },
          };

      const mergedPrefs: OptimizationPreferences = {
        ...basePrefs,
        ...intent.preferencesPatch,
        weights: basePrefs.weights,
      };

      const mergedLocks = Array.from(
        new Set([...state.optimizationLocks, ...intent.requestLockIds]),
      );

      appliedProposalIds.add(proposalId);
      set((prev) => ({
        assistantOptimizationStatus: 'running',
        assistantMessages: prev.assistantMessages.map((m) => ({
          ...m,
          proposals: m.proposals?.map((p) =>
            p.proposal.proposalId === proposalId ? { ...p, status: 'confirmed' } : p,
          ),
        })),
      }));

      get().startOptimization({
        overridePreferences: mergedPrefs,
        requestScopedLockIds: mergedLocks,
        mode: intent.mode,
      });
    },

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
          optimizationActiveRunSig: null,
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
          optimizationActiveRunSig: null,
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
          optimizationActiveRunSig: null,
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
          optimizationActiveRunSig: null,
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
          optimizationActiveRunSig: null,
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
      const effectivePrefs = options?.overridePreferences ?? state.optimizationPreferences;
      const sourceLocks = options?.requestScopedLockIds ?? state.optimizationLocks;
      const validLocks = sourceLocks.filter((id) =>
        snapshot.furniture.some((f) => f.id === id),
      );
      const requestSig = buildConfigSignature(effectivePrefs, validLocks);
      const optConfig = {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          ...(options?.mode ? { mode: options.mode } : {}),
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
        optimizationActiveRunSig: requestSig,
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
            ...effectivePrefs,
            weights: { ...effectivePrefs.weights },
          },
          lockedFurnitureIds: validLocks,
        },
        {
          onProgress: (progress) => {
            const cur = get();
            if (cur.optimizationRequestId !== progress.requestId) return;
            const liveRev = buildSpatialRevisionKey(cur.project, DEFAULT_SPATIAL_CONFIG);
            if (liveRev !== progress.baseRevisionKey || cur.optimizationActiveRunSig !== requestSig) {
              optimizationWorkerClient.cancel(progress.requestId);
              return;
            }
            set({ optimizationProgress: progress });
          },
          onCompleted: (result) => {
            const cur = get();
            if (cur.optimizationRequestId !== result.requestId) return;
            const liveRev = buildSpatialRevisionKey(cur.project, DEFAULT_SPATIAL_CONFIG);
            if (liveRev !== result.baseRevisionKey || cur.optimizationActiveRunSig !== requestSig) return;
            set({
              optimizationRunning: false,
              optimizationActiveRunSig: null,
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
      assistantAbortController?.abort();
      assistantAbortController = null;
      appliedProposalIds.clear();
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
        assistantMode: 'offline-demo',
        assistantPrivacyAcknowledged: false,
        assistantHealth: null,
        assistantStatus: 'idle',
        assistantActiveRequestId: null,
        assistantError: null,
        assistantMessages: [],
        assistantPreview: null,
        assistantOptimizationStatus: null,
        assistantLastPrompt: null,
        rightInspectorTab: 'room',
        preWalkthroughState: null,
        walkthroughResetNonce: 1,
        vrSessionActive: false,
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
    const hasStaleProposals = state.assistantMessages.some((m) =>
      m.proposals?.some(
        (p) =>
          p.proposal.baseRevisionKey !== newRev &&
          (p.status === 'validated' || p.status === 'previewing' || p.status === 'proposed'),
      ),
    );
    if (
      state.optimizationPreview ||
      state.optimizationResult ||
      state.optimizationRunning ||
      state.assistantPreview ||
      hasStaleProposals ||
      prunedLocks.length !== state.optimizationLocks.length
    ) {
      useStudioStore.setState({
        optimizationPreview: null,
        optimizationResult: null,
        optimizationRunning: false,
        optimizationRequestId: null,
        optimizationProgress: null,
        assistantPreview: null,
        optimizationLocks: prunedLocks,
        assistantMessages: hasStaleProposals
          ? state.assistantMessages.map((m) => ({
              ...m,
              proposals: m.proposals?.map((p) =>
                p.proposal.baseRevisionKey !== newRev &&
                (p.status === 'validated' || p.status === 'previewing' || p.status === 'proposed')
                  ? { ...p, status: 'stale' }
                  : p,
              ),
            }))
          : state.assistantMessages,
      });
    }
  }
});
