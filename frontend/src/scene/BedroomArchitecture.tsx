import { useEffect, useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import {
  FLOOR_FINISH_OPTIONS,
  resolveRoomAppearance,
} from '../domain/appearancePresets';
import {
  decomposeWallWithOpenings,
  getBaseboardSegments,
  getExteriorCornerColumns,
} from '../geometry/roomCutaway';
import { WALL_SIDES, getWallFrame } from '../geometry/wallFrame';
import { selectDisplayedProject, useStudioStore } from '../state/useStudioStore';
import type { RoomDimensions, RoomOpening, WallSide } from '../types/room';
import { OpeningAssembly } from './OpeningAssembly';
import { QUALITY_PROFILES } from './qualityConfig';

const PLASTER_TILE_METERS = 1.6;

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

/**
 * Generates a BoxGeometry whose UV coordinates match continuous physical meters along
 * the wall plane (`u`, `v`), ensuring plaster normal/roughness maps never stretch or show seams
 * between narrow piers, sills, headers, or wider walls.
 */
function createWallPanelGeometry(
  panelWidth: number,
  panelHeight: number,
  wallThickness: number,
  uStart: number,
  vBottom: number,
): THREE.BoxGeometry {
  const geom = new THREE.BoxGeometry(panelWidth, panelHeight, wallThickness);
  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  const uvAttr = geom.getAttribute('uv');

  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const ly = posAttr.getY(i);
    const lz = posAttr.getZ(i);
    const nx = Math.abs(normAttr.getX(i));
    const ny = Math.abs(normAttr.getY(i));

    let worldU = uStart + panelWidth * 0.5 + lx;
    let worldV = vBottom + panelHeight * 0.5 + ly;
    if (nx > 0.5) {
      // Side jamb faces map depth (lz) x height (ly)
      worldU = lz + wallThickness * 0.5;
      worldV = vBottom + panelHeight * 0.5 + ly;
    } else if (ny > 0.5) {
      // Top/bottom cut edges map span x thickness
      worldU = uStart + panelWidth * 0.5 + lx;
      worldV = lz + wallThickness * 0.5;
    }

    uvAttr.setXY(i, worldU / PLASTER_TILE_METERS, worldV / PLASTER_TILE_METERS);
  }
  uvAttr.needsUpdate = true;
  return geom;
}

interface WallPanelMeshProps {
  centerAlongWall: number;
  centerY: number;
  width: number;
  height: number;
  wallThickness: number;
  materials: THREE.Material[];
  castShadow: boolean;
}

function WallPanelMesh({
  centerAlongWall,
  centerY,
  width,
  height,
  wallThickness,
  materials,
  castShadow,
}: WallPanelMeshProps) {
  const geometry = useMemo(
    () =>
      createWallPanelGeometry(
        width,
        height,
        wallThickness,
        centerAlongWall - width * 0.5,
        centerY - height * 0.5,
      ),
    [width, height, wallThickness, centerAlongWall, centerY],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh
      position={[centerAlongWall, centerY, -wallThickness * 0.5]}
      geometry={geometry}
      material={materials}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

interface WallAssemblyProps {
  wall: WallSide;
  visible: boolean;
  castWallShadow: boolean;
  openings: RoomOpening[];
  wallMaterial: THREE.Material;
  cutEdgeMaterial: THREE.Material;
  baseboardMaterial: THREE.Material;
  dimensions: RoomDimensions;
}

function WallAssembly({
  wall,
  visible,
  castWallShadow,
  openings,
  wallMaterial,
  cutEdgeMaterial,
  baseboardMaterial,
  dimensions,
}: WallAssemblyProps) {
  const frame = useMemo(() => getWallFrame(wall, dimensions), [wall, dimensions]);
  const wallOpenings = useMemo(
    () => openings.filter((o) => o.wall === wall),
    [openings, wall],
  );
  const panels = useMemo(
    () => decomposeWallWithOpenings(frame.span, frame.height, wallOpenings),
    [frame.span, frame.height, wallOpenings],
  );
  const baseboardSegments = useMemo(() => getBaseboardSegments(panels), [panels]);

  // Top dark architectural cut cap (+Y face index 2) gives crisp Dollhouse section edges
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
      position={frame.origin}
      rotation={[0, frame.rotationY, 0]}
      visible={visible}
    >
      {panels.map((panel, idx) => (
        <WallPanelMesh
          key={`${wall}-panel-${idx}`}
          centerAlongWall={panel.centerAlongWall}
          centerY={panel.centerY}
          width={panel.width}
          height={panel.height}
          wallThickness={frame.wallThickness}
          materials={materials}
          castShadow={visible && castWallShadow}
        />
      ))}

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

      {wallOpenings.map((opening) => (
        <OpeningAssembly
          key={opening.id}
          opening={opening}
          wallSpan={frame.span}
          wallThickness={frame.wallThickness}
          castDoorShadow={castWallShadow}
          hostWallVisible={visible}
        />
      ))}
    </group>
  );
}

function createNeutralTileTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ddd9d1';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#c4bfb6';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 128, 128);
  ctx.strokeRect(128, 0, 128, 128);
  ctx.strokeRect(0, 128, 128, 128);
  ctx.strokeRect(128, 128, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function BedroomArchitecture() {
  const displayedProject = useStudioStore(selectDisplayedProject);
  const { dimensions, openings } = displayedProject;
  const appearance = resolveRoomAppearance(displayedProject.appearance);
  const wallVisibility = useStudioStore((s) => s.wallVisibility);
  const viewMode = useStudioStore((s) => s.viewMode);
  const qualityProfile = useStudioStore((s) => s.qualityProfile);
  const selectItem = useStudioStore((s) => s.selectItem);
  const selectOpening = useStudioStore((s) => s.selectOpening);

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

  const tileTexture = useMemo(() => createNeutralTileTexture(), []);
  useEffect(() => {
    return () => {
      tileTexture?.dispose();
    };
  }, [tileTexture]);

  useEffect(() => {
    // Poly Haven plank_flooring_02 real-world physical tile is 1.98m x 1.98m
    const rx = width / 1.98;
    const ry = length / 1.98;
    configureRepeatTexture(floorMaps.map, rx, ry, true, anisotropy);
    configureRepeatTexture(floorMaps.normalMap, rx, ry, false, anisotropy);
    configureRepeatTexture(floorMaps.roughnessMap, rx, ry, false, anisotropy);

    if (tileTexture) {
      configureRepeatTexture(tileTexture, width / 1.2, length / 1.2, true, anisotropy);
    }

    configureRepeatTexture(wallMaps.normalMap, 1, 1, false, anisotropy);
    configureRepeatTexture(wallMaps.roughnessMap, 1, 1, false, anisotropy);
  }, [floorMaps, tileTexture, wallMaps, width, length, anisotropy]);

  const floorOpt =
    FLOOR_FINISH_OPTIONS.find((opt) => opt.id === appearance.floorFinish) ??
    FLOOR_FINISH_OPTIONS[0]!;

  const floorMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: floorOpt.usePlankTexture ? floorMaps.map : (tileTexture ?? floorMaps.map),
        normalMap: floorOpt.usePlankTexture ? floorMaps.normalMap : null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: floorOpt.usePlankTexture ? floorMaps.roughnessMap : null,
        roughness: floorOpt.roughness,
        metalness: 0.0,
        color: new THREE.Color(floorOpt.tintColor),
        envMapIntensity: 0.35,
      }),
    [floorMaps, tileTexture, floorOpt],
  );

  const wallMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        normalMap: wallMaps.normalMap,
        normalScale: new THREE.Vector2(0.08, 0.08),
        roughnessMap: wallMaps.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        color: new THREE.Color(appearance.wallColor),
        envMapIntensity: 0.22,
      }),
    [wallMaps, appearance.wallColor],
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
        color: new THREE.Color(appearance.ceilingColor),
        roughness: 0.95,
        metalness: 0.0,
      }),
    [appearance.ceilingColor],
  );

  const cornerMaterials = useMemo(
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

  const cornerColumns = useMemo(() => getExteriorCornerColumns(dimensions), [dimensions]);
  const outerWidth = width + wallThickness * 2;
  const outerLength = length + wallThickness * 2;

  const clearSelection = () => {
    selectItem(null);
    selectOpening(null);
  };

  return (
    <group name="bedroom-architecture">
      {/* Studio backdrop ground plane */}
      <mesh
        position={[width * 0.5, -floorThickness - 0.002, length * 0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          clearSelection();
        }}
      >
        <planeGeometry args={[64, 64]} />
        <meshStandardMaterial color="#eae5dc" roughness={0.98} metalness={0} />
      </mesh>

      {/* Architectural maquette plinth slab beneath interior floor */}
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
          clearSelection();
        }}
      >
        <planeGeometry args={[width, length]} />
      </mesh>

      {/* Four perimeter walls via canonical WallFrame transforms and cutaway visibility */}
      {WALL_SIDES.map((wall) => (
        <WallAssembly
          key={wall}
          wall={wall}
          visible={wallVisibility[wall]}
          castWallShadow={viewMode === 'room'}
          openings={openings}
          wallMaterial={wallMaterial}
          cutEdgeMaterial={cutEdgeMaterial}
          baseboardMaterial={baseboardMaterial}
          dimensions={dimensions}
        />
      ))}

      {/* Exterior corner columns closing orthogonal wall junctions cleanly */}
      {cornerColumns.map((col) => {
        const cornerVisible =
          wallVisibility[col.adjacentWalls[0]] && wallVisibility[col.adjacentWalls[1]];
        return (
          <mesh
            key={col.key}
            name={col.key}
            position={col.center}
            material={cornerMaterials}
            visible={cornerVisible}
            castShadow={cornerVisible && viewMode === 'room'}
            receiveShadow
          >
            <boxGeometry args={col.size} />
          </mesh>
        );
      })}

      {/* Ceiling slab (visible in Room View or when Ceiling override is enabled) */}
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
