import { useMemo } from 'react';
import { ContactShadows, Environment } from '@react-three/drei';
import * as THREE from 'three';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';
import { QUALITY_PROFILES } from './qualityConfig';

export function LightingRig() {
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const viewMode = useStudioStore((s) => s.viewMode);
  const dimensions = useStudioStore((s) => selectDisplayedProject(s).dimensions);
  const furniture = useStudioStore((s) => selectDisplayedProject(s).furniture);
  const shadowRefreshNonce = useStudioStore((s) => s.shadowRefreshNonce);
  const quality = QUALITY_PROFILES[qualityProfile];

  const cx = dimensions.width * 0.5;
  const cz = dimensions.length * 0.5;
  const maxSpan = Math.max(dimensions.width, dimensions.length);
  const shadowHalf = maxSpan * 0.72 + 1.4;
  const shadowFar = Math.max(24, maxSpan * 3.5);
  const contactScale = maxSpan + 2.4;

  const lampFixtures = useMemo(
    () => furniture.filter((item) => item.catalogId === 'table_lamp'),
    [furniture],
  );
  const ceilingFixtures = useMemo(
    () => furniture.filter((item) => item.ceilingMounted || item.catalogId === 'ceiling_lamp'),
    [furniture],
  );

  const sunTarget = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.set(cx, 0.35, cz);
    return obj;
  }, [cx, cz]);

  const sunPosition: [number, number, number] =
    viewMode === 'room'
      ? [cx + dimensions.width * 0.45, dimensions.height + 1.6, cz + dimensions.length * 1.25]
      : [cx + maxSpan * 0.95, Math.max(dimensions.height * 2.3, maxSpan * 1.35), cz - maxSpan * 1.15];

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
        shadow-camera-far={shadowFar}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
        shadow-bias={-0.00035}
        shadow-normalBias={0.025}
      />

      <directionalLight
        position={[cx - maxSpan * 0.9, Math.max(4.2, dimensions.height * 1.4), cz + maxSpan * 0.45]}
        intensity={0.48}
        color="#edf2fc"
      />

      {/* Practical warm point lights synced with live table lamps */}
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

      {/* Subtle overhead pendant warm fill scaled cleanly to room dimensions */}
      {ceilingFixtures.map((fixture) => (
        <pointLight
          key={`ceil-${fixture.id}`}
          position={[fixture.position[0], Math.max(1.2, fixture.position[1] - 0.12), fixture.position[2]]}
          intensity={0.34}
          distance={Math.max(4.5, maxSpan * 0.9)}
          decay={2}
          color="#fff1dc"
        />
      ))}

      {quality.contactShadows && (
        <ContactShadows
          key={`contact-shadows-${qualityProfile}-${shadowRefreshNonce}`}
          position={[cx, 0.0015, cz]}
          opacity={0.3}
          scale={contactScale}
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
