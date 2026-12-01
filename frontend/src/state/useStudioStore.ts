import { create } from 'zustand';
import { DEFAULT_BEDROOM_PROJECT } from '../domain/defaultBedroom';
import type { WallVisibilityState } from '../geometry/roomCutaway';
import type {
  ProjectDocument,
  QualityProfile,
  SceneMetrics,
  ViewMode,
  WebXRCapabilityStatus,
} from '../types/room';

export type CameraAction =
  | { type: 'preset'; viewMode: ViewMode; nonce: number }
  | { type: 'fit'; nonce: number }
  | { type: 'reset'; nonce: number }
  | { type: 'focus'; itemId: string; nonce: number };

interface StudioState {
  project: ProjectDocument;
  viewMode: ViewMode;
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
  metrics: SceneMetrics | null;

  setViewMode: (mode: ViewMode) => void;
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
  setMetrics: (metrics: SceneMetrics) => void;
}

let actionNonce = 1;
const nextNonce = () => ++actionNonce;

export const useStudioStore = create<StudioState>((set, get) => ({
  project: DEFAULT_BEDROOM_PROJECT,
  viewMode: 'dollhouse',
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
  metrics: null,

  setViewMode: (mode) =>
    set({
      viewMode: mode,
      cameraAction: { type: 'preset', viewMode: mode, nonce: nextNonce() },
    }),

  setQualityProfile: (qualityProfile) => set({ qualityProfile }),

  selectItem: (selectedItemId) =>
    set((state) => ({
      selectedItemId,
      rightSidebarOpen: selectedItemId ? true : state.rightSidebarOpen,
    })),

  focusItem: (itemId) =>
    set((state) => ({
      selectedItemId: itemId,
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
  setMetrics: (metrics) => set({ metrics }),
}));
