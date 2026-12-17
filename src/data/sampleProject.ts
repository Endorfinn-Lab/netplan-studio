import type {
  CableLink,
  DeviceType,
  DimensionBar,
  FloorPlan,
  NetworkNode,
  NetworkProject,
  RoomElement,
  TextLabel,
  WallElement,
  WallMaterial,
} from '../types/floorplan';
import { DEVICE_CATALOG, WALL_MATERIALS } from '../types/floorplan';
import { getRuijieModel } from './ruijieCatalog';

export const EXAMPLE_SKETCH_ASSETS = [
  {
    id: 'sketch-lt12',
    label: 'Sketsa Kasar Lantai 1 & 2 (Kertas)',
    url: '/assets/aistudio/image_be300107.png',
    defaultRotation: -90,
  },
  {
    id: 'sketch-lt34',
    label: 'Sketsa Kasar Lantai 3 & 4 (Kertas)',
    url: '/assets/aistudio/image_62098c59.png',
    defaultRotation: -90,
  },
  {
    id: 'ref-lt1',
    label: 'Denah Referensi Lantai 1',
    url: '/assets/aistudio/image_fcef9bd8.png',
    defaultRotation: 180,
  },
  {
    id: 'ref-lt2',
    label: 'Denah Referensi Lantai 2',
    url: '/assets/aistudio/image_e869db45.png',
    defaultRotation: 180,
  },
  {
    id: 'ref-lt3',
    label: 'Denah Referensi Lantai 3',
    url: '/assets/aistudio/image_cbee0440.png',
    defaultRotation: 180,
  },
  {
    id: 'ref-lt4',
    label: 'Denah Referensi Lantai 4',
    url: '/assets/aistudio/image_7ef15200.png',
    defaultRotation: 180,
  },
] as const;

function makeWall(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  material: WallMaterial
): WallElement {
  const spec = WALL_MATERIALS[material];
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    material,
    thickness: spec.defaultThickness,
    attenuationDb: spec.attenuation24Db,
    attenuation5Db: spec.attenuation5Db,
  };
}

export function createRuijieNode(
  id: string,
  modelId: string,
  x: number,
  y: number,
  customLabel?: string,
  notes?: string
): NetworkNode {
  const model = getRuijieModel(modelId);
  return {
    id,
    type: model.deviceType,
    modelId: model.id,
    label: customLabel ?? model.shortLabel,
    x,
    y,
    mountHeightMeters: model.defaultMountHeight,
    txPowerDbm: model.txPower5Dbm,
    antennaGainDbi: model.gain5Dbi,
    coverageRadius: model.deviceType === 'RAP2260' ? 16 : 11,
    ports: model.ports,
    poeDrawWatts: model.poeDrawWatts,
    poeBudgetWatts: model.poeBudgetWatts,
    notes,
  };
}

function buildBaseWalls(prefix: string): WallElement[] {
  return [
    // Outer structural brick walls
    makeWall(`${prefix}-w1`, 4, 4, 15, 4, 'brick'),
    makeWall(`${prefix}-w2`, 4, 4, 4, 50, 'brick'),
    makeWall(`${prefix}-w3`, 4, 50, 15, 50, 'brick'),

    makeWall(`${prefix}-w4`, 27, 4, 38, 4, 'brick'),
    makeWall(`${prefix}-w5`, 38, 4, 38, 50, 'brick'),
    makeWall(`${prefix}-w6`, 27, 50, 38, 50, 'brick'),

    makeWall(`${prefix}-w7`, 15, 4, 15, 24, 'brick'),
    makeWall(`${prefix}-w8`, 15, 24, 27, 24, 'brick'),
    makeWall(`${prefix}-w9`, 27, 4, 27, 24, 'brick'),

    makeWall(`${prefix}-w10`, 15, 30, 15, 50, 'brick'),
    makeWall(`${prefix}-w11`, 15, 30, 27, 30, 'brick'),
    makeWall(`${prefix}-w12`, 27, 30, 27, 50, 'brick'),

    // Corridor room partitions (gypsum / drywall)
    makeWall(`${prefix}-w13`, 7.5, 4, 7.5, 24, 'drywall'),
    makeWall(`${prefix}-w14`, 11.5, 4, 11.5, 24, 'drywall'),
    makeWall(`${prefix}-w15`, 7.5, 30, 7.5, 50, 'drywall'),
    makeWall(`${prefix}-w16`, 11.5, 30, 11.5, 50, 'drywall'),
    makeWall(`${prefix}-w17`, 30.5, 4, 30.5, 24, 'drywall'),
    makeWall(`${prefix}-w18`, 34.5, 4, 34.5, 24, 'drywall'),
    makeWall(`${prefix}-w19`, 30.5, 30, 30.5, 50, 'drywall'),
    makeWall(`${prefix}-w20`, 34.5, 30, 34.5, 50, 'drywall'),

    // Lift & Panel concrete core
    makeWall(`${prefix}-w21`, 18, 30, 18, 33.5, 'concrete'),
    makeWall(`${prefix}-w22`, 20, 30, 20, 33.5, 'concrete'),
    makeWall(`${prefix}-w23`, 22, 30, 22, 33.5, 'concrete'),
    makeWall(`${prefix}-w24`, 24, 30, 24, 33.5, 'concrete'),
    makeWall(`${prefix}-w25`, 18, 33.5, 24, 33.5, 'concrete'),
  ];
}

function buildBaseDimensions(prefix: string): DimensionBar[] {
  return [
    { id: `${prefix}-dim-top`, x1: 4, y1: 2.2, x2: 15, y2: 2.2, label: '10m' },
    { id: `${prefix}-dim-span`, x1: 11, y1: 52.2, x2: 31, y2: 52.2, label: '20m' },
    { id: `${prefix}-dim-side`, x1: 2.2, y1: 4, x2: 2.2, y2: 24, label: '20m' },
  ];
}

function buildUpperFloorRooms(prefix: string): RoomElement[] {
  return [
    { id: `${prefix}-r1`, x: 4, y: 4, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r2`, x: 7.5, y: 4, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: `${prefix}-r3`, x: 11.5, y: 4, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r4`, x: 4, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r5`, x: 7.5, y: 30, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: `${prefix}-r6`, x: 11.5, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r7`, x: 27, y: 4, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r8`, x: 30.5, y: 4, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: `${prefix}-r9`, x: 34.5, y: 4, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r10`, x: 27, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r11`, x: 30.5, y: 30, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: `${prefix}-r12`, x: 34.5, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: `${prefix}-r13`, x: 4, y: 24, width: 34, height: 6, label: 'Koridor Utama', category: 'corridor' },
    { id: `${prefix}-r14`, x: 18, y: 30, width: 6, height: 3.5, label: 'Lift', category: 'lift' },
  ];
}

function buildUpperFloorNodes(prefix: string, includeSwitch: boolean): NetworkNode[] {
  const nodes: NetworkNode[] = [
    createRuijieNode(`${prefix}-ap1`, 'RG-AP810-L', 9.5, 8.5, 'AP810'),
    createRuijieNode(`${prefix}-ap2`, 'RG-AP810-L', 9.5, 18.5, 'AP810'),
    createRuijieNode(`${prefix}-ap3`, 'RG-AP810-L', 9.5, 35.5, 'AP810'),
    createRuijieNode(`${prefix}-ap4`, 'RG-AP810-L', 9.5, 45.5, 'AP810'),
    createRuijieNode(`${prefix}-ap5`, 'RG-AP810-L', 32.5, 8.5, 'AP810'),
    createRuijieNode(`${prefix}-ap6`, 'RG-AP810-L', 32.5, 18.5, 'AP810'),
    createRuijieNode(`${prefix}-ap7`, 'RG-AP810-L', 32.5, 35.5, 'AP810'),
    createRuijieNode(`${prefix}-ap8`, 'RG-AP810-L', 32.5, 45.5, 'AP810'),
    createRuijieNode(`${prefix}-rap1`, 'RG-RAP2260', 9.5, 27, 'RAP2260'),
    createRuijieNode(`${prefix}-rap2`, 'RG-RAP2260', 32.5, 27, 'RAP2260'),
  ];

  if (includeSwitch) {
    nodes.push(
      createRuijieNode(
        `${prefix}-sw1`,
        'RG-ES226GC-P',
        23,
        31.8,
        'Switch',
        'Switch PoE+ Distribusi Lantai 3 (menyuplai Lt 2, Lt 3, Lt 4)'
      )
    );
  }

  return nodes;
}

function buildSwitchCables(prefix: string, switchId: string, nodeIds: string[]): CableLink[] {
  return nodeIds.map((nid, idx) => ({
    id: `${prefix}-cab-${idx + 1}`,
    fromNodeId: switchId,
    toNodeId: nid,
    cableType: 'cat6',
    routeMode: 'orthogonal',
    verticalDropMeters: 3,
  }));
}

function createFloor1(): FloorPlan {
  const prefix = 'lt1';
  const baseWalls = buildBaseWalls(prefix);
  const extraWalls: WallElement[] = [
    makeWall('lt1-w-srv1', 11.5, 18, 15, 18, 'brick'),
    makeWall('lt1-w-rec1', 18.5, 21.5, 21.5, 21.5, 'glass'),
    makeWall('lt1-w-rec2', 18.5, 21.5, 18.5, 24, 'glass'),
    makeWall('lt1-w-rec3', 21.5, 21.5, 21.5, 24, 'glass'),
  ];

  const rooms: RoomElement[] = [
    { id: 'lt1-r1', x: 4, y: 4, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: 'lt1-r2', x: 7.5, y: 4, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: 'lt1-r3', x: 11.5, y: 4, width: 3.5, height: 14, label: 'Office', category: 'office' },
    { id: 'lt1-r4', x: 11.5, y: 18, width: 3.5, height: 6, label: 'Server', category: 'server' },
    { id: 'lt1-r5', x: 4, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: 'lt1-r6', x: 7.5, y: 30, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: 'lt1-r7', x: 11.5, y: 30, width: 3.5, height: 20, label: 'Kamar', category: 'kamar' },
    { id: 'lt1-r8', x: 27, y: 4, width: 3.5, height: 20, label: 'Aula', category: 'aula' },
    { id: 'lt1-r9', x: 30.5, y: 4, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    { id: 'lt1-r10', x: 34.5, y: 4, width: 3.5, height: 20, label: 'Aula', category: 'aula' },
    { id: 'lt1-r11', x: 27, y: 30, width: 3.5, height: 20, label: 'Aula', category: 'aula' },
    { id: 'lt1-r12', x: 30.5, y: 30, width: 4, height: 20, label: 'Koridor', category: 'corridor' },
    {
      id: 'lt1-r13',
      x: 34.5,
      y: 30,
      width: 3.5,
      height: 20,
      label: 'Pantry / Gudang Alat / Toilet',
      category: 'utility',
    },
    { id: 'lt1-r14', x: 4, y: 24, width: 34, height: 6, label: 'Koridor Utama', category: 'corridor' },
    { id: 'lt1-r15', x: 18.5, y: 21.5, width: 3, height: 2.5, label: 'Resepsionis', category: 'resepsionis' },
    { id: 'lt1-r16', x: 18, y: 30, width: 6, height: 3.5, label: 'Lift', category: 'lift' },
  ];

  const nodes: NetworkNode[] = [
    createRuijieNode('lt1-ap1', 'RG-AP810-L', 9.5, 8.5, 'AP810'),
    createRuijieNode('lt1-ap2', 'RG-AP810-L', 9.5, 18.5, 'AP810'),
    createRuijieNode('lt1-ap3', 'RG-AP810-L', 9.5, 35.5, 'AP810'),
    createRuijieNode('lt1-ap4', 'RG-AP810-L', 9.5, 45.5, 'AP810'),
    createRuijieNode('lt1-rap1', 'RG-RAP2260', 9.5, 27, 'RAP2260'),
    createRuijieNode('lt1-rap2', 'RG-RAP2260', 28.75, 8.5, 'RAP2260'),
    createRuijieNode('lt1-rap3', 'RG-RAP2260', 28.75, 18.5, 'RAP2260'),
    createRuijieNode('lt1-rap4', 'RG-RAP2260', 36.25, 8.5, 'RAP2260'),
    createRuijieNode('lt1-rap5', 'RG-RAP2260', 36.25, 18.5, 'RAP2260'),
    createRuijieNode('lt1-rap6', 'RG-RAP2260', 28.75, 35.5, 'RAP2260'),
    createRuijieNode('lt1-rap7', 'RG-RAP2260', 28.75, 45.5, 'RAP2260'),
    createRuijieNode(
      'lt1-sw1',
      'RG-ES226GC-P',
      23,
      31.8,
      'Switch',
      'Switch PoE+ Distribusi Lantai 1'
    ),
    createRuijieNode(
      'lt1-srv1',
      'RG-EG3230',
      13.25,
      21,
      'Core EG3230',
      'Main Gateway, Auth & Core Fiber Uplink'
    ),
  ];

  const cables: CableLink[] = [
    {
      id: 'lt1-cab-uplink',
      fromNodeId: 'lt1-srv1',
      toNodeId: 'lt1-sw1',
      cableType: 'fiber',
      routeMode: 'orthogonal',
      verticalDropMeters: 4,
    },
    ...buildSwitchCables('lt1', 'lt1-sw1', [
      'lt1-ap1',
      'lt1-ap2',
      'lt1-ap3',
      'lt1-ap4',
      'lt1-rap1',
      'lt1-rap2',
      'lt1-rap3',
      'lt1-rap4',
      'lt1-rap5',
      'lt1-rap6',
      'lt1-rap7',
    ]),
  ];

  const labels: TextLabel[] = [
    { id: 'lt1-txt-1', x: 23.2, y: 21.8, text: 'Pintu Masuk', fontSize: 0.9 },
  ];

  return {
    id: 'floor-1',
    name: 'Lantai 1',
    levelOrder: 1,
    widthMeters: 42,
    heightMeters: 54,
    gridSizeMeters: 0.5,
    walls: [...baseWalls, ...extraWalls],
    rooms,
    nodes,
    cables,
    dimensions: buildBaseDimensions(prefix),
    labels,
    underlay: {
      imageUrl: '/assets/aistudio/image_fcef9bd8.png',
      imageName: 'Denah Referensi Lantai 1',
      visible: false,
      opacity: 0.35,
      rotation: 180,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      highContrast: false,
    },
  };
}

function createUpperFloor(level: 2 | 3 | 4): FloorPlan {
  const prefix = `lt${level}`;
  const includeSwitch = level === 3;
  const nodes = buildUpperFloorNodes(prefix, includeSwitch);
  const apIds = nodes.filter((n) => n.type !== 'Switch').map((n) => n.id);
  const cables = includeSwitch ? buildSwitchCables(prefix, `${prefix}-sw1`, apIds) : [];

  const defaultRef =
    level === 2
      ? '/assets/aistudio/image_e869db45.png'
      : level === 3
        ? '/assets/aistudio/image_cbee0440.png'
        : '/assets/aistudio/image_7ef15200.png';

  return {
    id: `floor-${level}`,
    name: `Lantai ${level}`,
    levelOrder: level,
    widthMeters: 42,
    heightMeters: 54,
    gridSizeMeters: 0.5,
    walls: buildBaseWalls(prefix),
    rooms: buildUpperFloorRooms(prefix),
    nodes,
    cables,
    dimensions: buildBaseDimensions(prefix),
    labels: [],
    underlay: {
      imageUrl: defaultRef,
      imageName: `Denah Referensi Lantai ${level}`,
      visible: false,
      opacity: 0.35,
      rotation: 180,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      highContrast: false,
    },
  };
}

export function createSketchDemoFloor(): FloorPlan {
  return {
    id: `floor-sketch-${Date.now()}`,
    name: 'Kanvas Sketsa Kasar',
    levelOrder: 5,
    widthMeters: 42,
    heightMeters: 54,
    gridSizeMeters: 0.5,
    walls: [],
    rooms: [],
    nodes: [],
    cables: [],
    dimensions: [],
    labels: [],
    underlay: {
      imageUrl: '/assets/aistudio/image_be300107.png',
      imageName: 'Sketsa Kasar Lantai 1 & 2 (Kertas)',
      visible: true,
      opacity: 0.82,
      rotation: -90,
      scale: 1.0,
      offsetX: 2,
      offsetY: 2,
      highContrast: true,
    },
  };
}

export function createDefaultProject(): NetworkProject {
  const f1 = createFloor1();
  const f2 = createUpperFloor(2);
  const f3 = createUpperFloor(3);
  const f4 = createUpperFloor(4);

  return {
    id: 'proj-gedung-utama',
    name: 'Gedung Asrama & Kantor (4 Lantai)',
    buildingCode: 'NET-2026-01',
    updatedAt: new Date().toISOString(),
    activeFloorId: f1.id,
    floors: [f1, f2, f3, f4],
  };
}

/**
 * Safely upgrades any older saved project JSON or localStorage state to include
 * wall material types, Ruijie modelId, AP height, TX power, and antenna gain.
 */
export function normalizeProject(proj: NetworkProject): NetworkProject {
  return {
    ...proj,
    floors: (proj.floors || []).map((floor) => ({
      ...floor,
      walls: (floor.walls || []).map((w) => {
        const material: WallMaterial =
          w.material && WALL_MATERIALS[w.material]
            ? w.material
            : (w.attenuationDb ?? 6) >= 10
              ? 'concrete'
              : (w.attenuationDb ?? 6) <= 4
                ? 'drywall'
                : 'brick';
        const matSpec = WALL_MATERIALS[material];
        return {
          ...w,
          material,
          thickness: w.thickness || matSpec.defaultThickness,
          attenuationDb: w.attenuationDb ?? matSpec.attenuation24Db,
          attenuation5Db: w.attenuation5Db ?? matSpec.attenuation5Db,
        };
      }),
      nodes: (floor.nodes || []).map((n) => {
        const fallbackType: DeviceType = n.type || 'AP810';
        const defaultModelId =
          n.modelId || DEVICE_CATALOG[fallbackType]?.defaultModelId || 'RG-AP810-L';
        const model = getRuijieModel(defaultModelId);
        return {
          ...n,
          type: model.deviceType,
          modelId: model.id,
          mountHeightMeters: n.mountHeightMeters ?? model.defaultMountHeight,
          txPowerDbm: n.txPowerDbm ?? model.txPower5Dbm,
          antennaGainDbi: n.antennaGainDbi ?? model.gain5Dbi,
          ports: n.ports ?? model.ports,
          poeDrawWatts: n.poeDrawWatts ?? model.poeDrawWatts,
          poeBudgetWatts: n.poeBudgetWatts ?? model.poeBudgetWatts,
        };
      }),
    })),
  };
}
