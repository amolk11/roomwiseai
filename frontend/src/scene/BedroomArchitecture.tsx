import { useEffect, useMemo } from 'react';
import { useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { decomposeWallWithOpenings } from '../geometry/roomCutaway';
import { useStudioStore } from '../state/useStudioStore';
import type { RoomOpening, WallOrientation } from '../types/room';
import { QUALITY_PROFILES } from './qualityConfig';

function configureRepeatTexture(
  tex: THREE.Texture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
}

interface WallAssemblyProps {
  wall: WallOrientation;
  visible: boolean;
  castWallShadow: boolean;
  openings: RoomOpening[];
  wallMaterial: THREE.Material;
  cutEdgeMaterial: THREE.Material;
  baseboardMaterial: THREE.Material;
  width: number;
  length: number;
  height: number;
  wallThickness: number;
}

function OpeningFixture({
  opening,
  wallSpan,
  wallThickness,
  castDoorShadow,
}: {
  opening: RoomOpening;
  wallSpan: number;
  wallThickness: number;
  castDoorShadow: boolean;
}) {
  const { scene: doorScene } = useGLTF('/assets/models/bedroom_door.glb');
  const { scene: windowScene } = useGLTF('/assets/models/bedroom_window.glb');

  const model = useMemo(() => {
    const src = opening.kind === 'door' ? doorScene : windowScene;
    const cloned = src.clone(true);
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = opening.kind === 'door' && castDoorShadow;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const matName = obj.material.name.toLowerCase();
          if (matName.includes('glass')) {
            const glassMat = new THREE.MeshPhysicalMaterial({
              color: '#dbeafe',
              transparent: true,
              opacity: 0.2,
              roughness: 0.08,
              metalness: 0.05,
              reflectivity: 0.85,
              depthWrite: false,
            });
            obj.material = glassMat;
            obj.castShadow = false;
          } else if (matName.includes('handle') || matName.includes('lock')) {
            const metalMat = obj.material.clone();
            metalMat.color.set('#b4a796');
            metalMat.metalness = 0.85;
            metalMat.roughness = 0.28;
            obj.material = metalMat;
          } else if (matName.includes('frame') || matName.includes('white')) {
            const frameMat = obj.material.clone();
            frameMat.color.set(opening.kind === 'door' ? '#e8e2d7' : '#3a3733');
            frameMat.roughness = 0.55;
            frameMat.metalness = opening.kind === 'window' ? 0.25 : 0.0;
            obj.material = frameMat;
          }
        }
      }
    });
    return cloned;
  }, [doorScene, windowScene, opening.kind, castDoorShadow]);

  const xAlong = opening.normalizedPosition * wallSpan;
  const nativeW = opening.kind === 'door' ? 0.96 : 1.1;
  const nativeH = opening.kind === 'door' ? 2.1 : 1.3;
  const nativeD = opening.kind === 'door' ? 0.175 : 0.313;

  return (
    <primitive
      object={model}
      position={[xAlong, opening.sillHeight, -wallThickness * 0.5]}
      scale={[
        opening.width / nativeW,
        opening.height / nativeH,
        (wallThickness + 0.03) / nativeD,
      ]}
    />
  );
}

function WallAssembly({
  wall,
  visible,
  castWallShadow,
  openings,
  wallMaterial,
  cutEdgeMaterial,
  baseboardMaterial,
  width,
  length,
  height,
  wallThickness,
}: WallAssemblyProps) {
  const span = wall === 'south' || wall === 'north' ? width : length;
  const wallOpenings = useMemo(
    () => openings.filter((o) => o.wall === wall),
    [openings, wall],
  );
  const panels = useMemo(
    () => decomposeWallWithOpenings(span, height, wallOpenings),
    [span, height, wallOpenings],
  );

  // Transform maps local wall space (X: 0..span, Y: 0..height, Z: -wallThickness..0 outside)
  // onto the room perimeter with interior faces strictly at X=0, X=width, Z=0, Z=length.
  const transform = useMemo(() => {
    switch (wall) {
      case 'south':
        return {
          position: [0, 0, 0] as [number, number, number],
          rotation: [0, 0, 0] as [number, number, number],
        };
      case 'north':
        return {
          position: [width, 0, length] as [number, number, number],
          rotation: [0, Math.PI, 0] as [number, number, number],
        };
      case 'west':
        return {
          position: [0, 0, length] as [number, number, number],
          rotation: [0, -Math.PI / 2, 0] as [number, number, number],
        };
      case 'east':
        return {
          position: [width, 0, 0] as [number, number, number],
          rotation: [0, Math.PI / 2, 0] as [number, number, number],
        };
    }
  }, [wall, width, length]);

  // Baseboards along floor-touching segments (panels touching Y = 0)
  const baseboardSegments = useMemo(
    () =>
      panels.filter((p) => p.centerY - p.height / 2 < 0.01 && p.width > 0.02),
    [panels],
  );

  // Top dark architectural cut cap for clean dollhouse section lines
  const materials = useMemo(
    () => [
      wallMaterial,
      wallMaterial,
      cutEdgeMaterial,
      wallMaterial,
      wallMaterial,
      wallMaterial,
    ],
    [wallMaterial, cutEdgeMaterial],
  );

  return (
    <group
      name={`wall-${wall}`}
      position={transform.position}
      rotation={transform.rotation}
      visible={visible}
    >
      {panels.map((panel, idx) => (
        <mesh
          key={`${wall}-panel-${idx}`}
          position={[panel.centerAlongWall, panel.centerY, -wallThickness * 0.5]}
          material={materials}
          castShadow={visible && castWallShadow}
          receiveShadow
        >
          <boxGeometry args={[panel.width, panel.height, wallThickness]} />
        </mesh>
      ))}

      {/* Crisp oak baseboard along interior face */}
      {baseboardSegments.map((seg, idx) => (
        <mesh
          key={`${wall}-baseboard-${idx}`}
          position={[seg.centerAlongWall, 0.045, 0.006]}
          material={baseboardMaterial}
          receiveShadow
        >
          <boxGeometry args={[seg.width, 0.09, 0.012]} />
        </mesh>
      ))}

      {/* Doors and windows mounted inside wall openings */}
      {wallOpenings.map((opening) => (
        <OpeningFixture
          key={opening.id}
          opening={opening}
          wallSpan={span}
          wallThickness={wallThickness}
          castDoorShadow={castWallShadow}
        />
      ))}
    </group>
  );
}

export function BedroomArchitecture() {
  const dimensions = useStudioStore((s) => s.project.dimensions);
  const openings = useStudioStore((s) => s.project.openings);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const viewMode = useStudioStore((s) => s.viewMode);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const selectItem = useStudioStore((s) => s.selectItem);

  const { width, length, height, wallThickness, floorThickness } = dimensions;
  const anisotropy = QUALITY_PROFILES[qualityProfile].maxAnisotropy;

  const floorMaps = useTexture({
    map: '/assets/textures/plank_flooring_02/Diffuse.jpg',
    normalMap: '/assets/textures/plank_flooring_02/nor_gl.jpg',
    roughnessMap: '/assets/textures/plank_flooring_02/Rough.jpg',
  });

  const wallMaps = useTexture({
    normalMap: '/assets/textures/white_plaster_02/nor_gl.jpg',
    roughnessMap: '/assets/textures/white_plaster_02/Rough.jpg',
  });

  useEffect(() => {
    // Poly Haven plank_flooring_02 real-world physical span is 1.98m x 1.98m
    const rx = width / 1.98;
    const ry = length / 1.98;
    configureRepeatTexture(floorMaps.map, rx, ry, true, anisotropy);
    configureRepeatTexture(floorMaps.normalMap, rx, ry, false, anisotropy);
    configureRepeatTexture(floorMaps.roughnessMap, rx, ry, false, anisotropy);

    configureRepeatTexture(wallMaps.normalMap, 2.2, 1.4, false, anisotropy);
    configureRepeatTexture(wallMaps.roughnessMap, 2.2, 1.4, false, anisotropy);
  }, [floorMaps, wallMaps, width, length, anisotropy]);

  const floorMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: floorMaps.map,
        normalMap: floorMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: floorMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.0,
        color: new THREE.Color('#e6d7c3'),
        envMapIntensity: 0.35,
      }),
    [floorMaps],
  );

  const wallMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        normalMap: wallMaps.normalMap,
        normalScale: new THREE.Vector2(0.08, 0.08),
        roughnessMap: wallMaps.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        color: new THREE.Color('#f5f2eb'),
        envMapIntensity: 0.22,
      }),
    [wallMaps],
  );

  const cutEdgeMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#d8d1c5'),
        roughness: 0.95,
        metalness: 0.0,
      }),
    [],
  );

  const baseboardMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#c7ab88'),
        roughness: 0.65,
        metalness: 0.0,
      }),
    [],
  );

  const plinthMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#3b3732'),
        roughness: 0.88,
        metalness: 0.05,
      }),
    [],
  );

  const ceilingMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f6f3ee'),
        roughness: 0.95,
        metalness: 0.0,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      floorMaterial.dispose();
      wallMaterial.dispose();
      cutEdgeMaterial.dispose();
      baseboardMaterial.dispose();
      plinthMaterial.dispose();
      ceilingMaterial.dispose();
    };
  }, [
    floorMaterial,
    wallMaterial,
    cutEdgeMaterial,
    baseboardMaterial,
    plinthMaterial,
    ceilingMaterial,
  ]);

  const outerWidth = width + wallThickness * 2;
  const outerLength = length + wallThickness * 2;

  return (
    <group name="bedroom-architecture">
      {/* Studio backdrop floor plane under the architectural plinth */}
      <mesh
        position={[width * 0.5, -floorThickness - 0.002, length * 0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          selectItem(null);
        }}
      >
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#eae5dc" roughness={0.98} metalness={0} />
      </mesh>

      {/* Architectural maquette plinth slab beneath room floor (2mm clearance below Y=0 to prevent Z-fighting) */}
      <mesh
        position={[width * 0.5, -floorThickness * 0.5 - 0.002, length * 0.5]}
        material={plinthMaterial}
        receiveShadow
      >
        <boxGeometry args={[outerWidth, floorThickness, outerLength]} />
      </mesh>

      {/* Interior Oak Floor Surface strictly at Y = 0 */}
      <mesh
        name="room-floor"
        position={[width * 0.5, 0, length * 0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={floorMaterial}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          selectItem(null);
        }}
      >
        <planeGeometry args={[width, length]} />
      </mesh>

      {/* Four perimeter walls with physical cutouts and camera-aware cutaway */}
      {(['west', 'south', 'east', 'north'] as WallOrientation[]).map((wall) => (
        <WallAssembly
          key={wall}
          wall={wall}
          visible={wallVisibility[wall]}
          castWallShadow={viewMode === 'room'}
          openings={openings}
          wallMaterial={wallMaterial}
          cutEdgeMaterial={cutEdgeMaterial}
          baseboardMaterial={baseboardMaterial}
          width={width}
          length={length}
          height={height}
          wallThickness={wallThickness}
        />
      ))}

      {/* Ceiling slab (shown in Room View only) */}
      <mesh
        name="room-ceiling"
        position={[width * 0.5, height + 0.04, length * 0.5]}
        material={ceilingMaterial}
        visible={wallVisibility.ceiling}
        receiveShadow
      >
        <boxGeometry args={[outerWidth, 0.08, outerLength]} />
      </mesh>
    </group>
  );
}
