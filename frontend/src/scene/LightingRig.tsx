import { useMemo } from 'react';
import { ContactShadows, Environment } from '@react-three/drei';
import * as THREE from 'three';
import { useStudioStore } from '../state/useStudioStore';
import { QUALITY_PROFILES } from './qualityConfig';

export function LightingRig() {
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const viewMode = useStudioStore((s) => s.viewMode);
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const furniture = useStudioStore((s) => s.project.furniture);
  const shadowRefreshNonce = useStudioStore((s) => s.shadowRefreshNonce);
  const quality = QUALITY_PROFILES[qualityProfile];

  const cx = dimensions.width * 0.5;
  const cz = dimensions.length * 0.5;
  const lampFixtures = useMemo(
    () => furniture.filter((item) => item.catalogId === 'table_lamp'),
    [furniture],
  );

  const sunTarget = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.set(cx, 0.35, cz);
    return obj;
  }, [cx, cz]);

  // In Dollhouse/Top-Down, illuminate from the open South-East sky so perimeter walls never cast
  // a dark exterior shadow across the oak floor. In Room View, stream sun through the North window.
  const sunPosition: [number, number, number] =
    viewMode === 'room' ? [4.6, 4.4, 7.6] : [7.2, 7.8, -3.6];

  return (
    <>
      <primitive object={sunTarget} />

      <Environment
        files="/assets/hdri/blinds_1k.hdr"
        resolution={quality.envResolution}
        environmentIntensity={0.46}
      />

      <hemisphereLight args={['#f6f8fc', '#d8c7b2', 0.68]} />

      <directionalLight
        position={sunPosition}
        intensity={1.68}
        color="#fff4e3"
        target={sunTarget}
        castShadow
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={22}
        shadow-camera-left={-4.8}
        shadow-camera-right={4.8}
        shadow-camera-top={4.8}
        shadow-camera-bottom={-4.8}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
      />

      <directionalLight
        position={[-4.0, 4.2, 4.0]}
        intensity={0.48}
        color="#edf2fc"
      />

      {/* Gentle warm practical glow following each table lamp (non-shadow-casting for 60fps) */}
      {lampFixtures.map((lamp) => (
        <pointLight
          key={lamp.id}
          position={[lamp.position[0], lamp.position[1] + 0.33, lamp.position[2]]}
          intensity={0.42}
          distance={2.1}
          decay={2}
          color="#ffd7a3"
        />
      ))}

      {quality.contactShadows && (
        <ContactShadows
          key={`contact-shadows-${qualityProfile}-${shadowRefreshNonce}`}
          position={[cx, 0.0015, cz]}
          opacity={0.3}
          scale={7.2}
          blur={1.85}
          far={1.1}
          frames={2}
          resolution={quality.contactShadowResolution}
          color="#29221b"
        />
      )}
    </>
  );
}
