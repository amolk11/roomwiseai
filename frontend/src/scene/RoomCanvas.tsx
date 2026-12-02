import { Suspense, useCallback, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import * as THREE from 'three';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';
import { BedroomArchitecture } from './BedroomArchitecture';
import { CameraController } from './CameraController';
import { FurnitureItemMesh } from './FurnitureItemMesh';
import { LightingRig } from './LightingRig';
import { QUALITY_PROFILES } from './qualityConfig';
import { RoomDimensionsOverlay } from './RoomDimensionsOverlay';
import { SpatialAnalysisOverlay } from './SpatialAnalysisOverlay';
import { WalkthroughController } from './WalkthroughController';
import { WebXRSessionManager } from '../xr/WebXRSessionManager';

function SceneLoadingOverlay() {
  const { active, progress, errors } = useProgress();
  const setSceneError = useStudioStore((s) => s.setSceneError);

  useEffect(() => {
    if (errors.length > 0) {
      setSceneError(`Failed to load 3D asset: ${errors[0]}`);
    }
  }, [errors, setSceneError]);

  if (!active) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#f4f1ec]/80 backdrop-blur-xs"
    >
      <div className="w-72 rounded-xl border border-stone-200 bg-white/95 p-4 shadow-lg">
        <div className="mb-2 flex items-center justify-between text-xs font-medium text-stone-700">
          <span>Loading 3D Studio Assets</span>
          <span>{Math.round(progress)}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className="h-full rounded-full bg-amber-700 transition-all duration-200"
            style={{ width: `${Math.min(100, Math.round(progress))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function RoomCanvas() {
  const furniture = useStudioStore((s) => selectDisplayedProject(s).furniture);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const selectItem = useStudioStore((s) => s.selectItem);
  const selectOpening = useStudioStore((s) => s.selectOpening);
  const setSceneError = useStudioStore((s) => s.setSceneError);
  const [contextLost, setContextLost] = useState(false);

  const quality = QUALITY_PROFILES[qualityProfile];

  const handleCreated = useCallback(
    ({ gl }: { gl: THREE.WebGLRenderer }) => {
      gl.xr.enabled = true;
      const dom = gl.domElement;
      const onLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
        setSceneError('WebGL rendering context was lost. Please reload or reset the viewport.');
      };
      const onRestored = () => {
        setContextLost(false);
        setSceneError(null);
      };
      dom.addEventListener('webglcontextlost', onLost, false);
      dom.addEventListener('webglcontextrestored', onRestored, false);
    },
    [setSceneError],
  );

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#eae5dc] p-6">
        <div className="max-w-md rounded-xl border border-stone-300 bg-white p-6 text-center shadow-sm">
          <h2 className="text-sm font-semibold text-stone-900">
            3D Viewport Context Interrupted
          </h2>
          <p className="mt-1.5 text-xs text-stone-600">
            The browser suspended the WebGL context. Reload the page to restore hardware rendering.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
          >
            Reload Studio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full select-none" data-testid="room-viewport">
      <Canvas
        shadows="soft"
        dpr={quality.dpr}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
          outputColorSpace: THREE.SRGBColorSpace,
          preserveDrawingBuffer: true,
        }}
        onCreated={handleCreated}
        onPointerMissed={() => {
          selectItem(null);
          selectOpening(null);
        }}
      >
        <color attach="background" args={['#eae5dc']} />
        <fog attach="fog" args={['#eae5dc', 28, 72]} />

        <CameraController />
        <WalkthroughController />
        <WebXRSessionManager />

        <Suspense fallback={null}>
          <LightingRig />
          <BedroomArchitecture />
          <SpatialAnalysisOverlay />
          <RoomDimensionsOverlay />
          <group name="bedroom-furniture">
            {furniture.map((item) => (
              <FurnitureItemMesh key={item.id} instance={item} />
            ))}
          </group>
        </Suspense>
      </Canvas>

      <SceneLoadingOverlay />
    </div>
  );
}
