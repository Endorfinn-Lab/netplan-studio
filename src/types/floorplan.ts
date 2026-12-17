export type RuijieCategory = 'ap' | 'switch' | 'gateway';

export type DeviceType = 'AP810' | 'RAP2260' | 'Switch' | 'Server';

export type WifiBand = '2.4GHz' | '5GHz';

export type WallMaterial =
  | 'brick'
  | 'concrete'
  | 'drywall'
  | 'glass'
  | 'wood'
  | 'metal';

export interface WallMaterialSpec {
  id: WallMaterial;
  label: string;
  description: string;
  defaultThickness: number; // meters
  attenuation24Db: number; // dB loss at 2.4 GHz
  attenuation5Db: number; // dB loss at 5 GHz
  strokeColor: string;
  dashArray?: string;
}

export const WALL_MATERIALS: Record<WallMaterial, WallMaterialSpec> = {
  drywall: {
    id: 'drywall',
    label: 'Partisi Gypsum / Kalsiboard',
    description: 'Sekat ruang kantor ringan',
    defaultThickness: 0.14,
    attenuation24Db: 3,
    attenuation5Db: 4,
    strokeColor: '#475569',
  },
  glass: {
    id: 'glass',
    label: 'Kaca / Partisi Aluminium',
    description: 'Dinding kaca tempered ruang meeting',
    defaultThickness: 0.1,
    attenuation24Db: 2,
    attenuation5Db: 4,
    strokeColor: '#0284C7',
    dashArray: '8 3',
  },
  wood: {
    id: 'wood',
    label: 'Pintu / Sekat Kayu',
    description: 'Panel kayu atau partisi kamar',
    defaultThickness: 0.16,
    attenuation24Db: 4,
    attenuation5Db: 6,
    strokeColor: '#92400E',
  },
  brick: {
    id: 'brick',
    label: 'Tembok Bata / Hebel',
    description: 'Dinding bata plester standar gedung',
    defaultThickness: 0.25,
    attenuation24Db: 6,
    attenuation5Db: 9,
    strokeColor: '#0F172A',
  },
  concrete: {
    id: 'concrete',
    label: 'Beton Bertulang / Core Lift',
    description: 'Struktur kolom, shear wall, atau shaft lift',
    defaultThickness: 0.36,
    attenuation24Db: 12,
    attenuation5Db: 18,
    strokeColor: '#020617',
  },
  metal: {
    id: 'metal',
    label: 'Dinding Metal / Ruang Panel',
    description: 'Pintu besi, ruang server berpelindung, lift',
    defaultThickness: 0.22,
    attenuation24Db: 18,
    attenuation5Db: 24,
    strokeColor: '#334155',
    dashArray: '3 2',
  },
};

export interface RuijieModelSpec {
  id: string;
  series: 'Ruijie Enterprise' | 'Ruijie Reyee';
  category: RuijieCategory;
  deviceType: DeviceType;
  name: string;
  shortLabel: string;
  wifiStandard?: string;
  mounting: 'Ceiling' | 'Wall-Plate' | 'Outdoor' | 'Rack / Desktop';
  defaultMountHeight: number; // meters
  txPower24Dbm: number;
  txPower5Dbm: number;
  gain24Dbi: number;
  gain5Dbi: number;
  ports: number;
  poeDrawWatts: number; // consumption for APs
  poeBudgetWatts: number; // budget provided by switch/PoE router
  uplinkSpec: string;
  color: string;
  estimatedPriceIdr: number;
  notes: string;
}

export type EditorTool =
  | 'select'
  | 'wall'
  | 'room'
  | 'ap810'
  | 'rap2260'
  | 'switch'
  | 'server'
  | 'cable'
  | 'dimension'
  | 'text'
  | 'calibrate'
  | 'pan_underlay'
  | 'erase';

export type WorkspaceTab = 'editor' | 'simulation' | 'bom';

export type RoomCategory =
  | 'kamar'
  | 'aula'
  | 'office'
  | 'server'
  | 'resepsionis'
  | 'lift'
  | 'utility'
  | 'corridor'
  | 'custom';

export interface WallElement {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  material: WallMaterial;
  thickness: number;
  attenuationDb: number; // legacy/2.4GHz loss
  attenuation5Db: number; // 5GHz loss
}

export interface RoomElement {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  category: RoomCategory;
}

export interface NetworkNode {
  id: string;
  type: DeviceType;
  modelId: string;
  label: string;
  x: number;
  y: number;
  mountHeightMeters: number; // Tinggi pemasangan AP (m)
  txPowerDbm: number;
  antennaGainDbi: number;
  coverageRadius: number; // effective or manual radius (m)
  manualRadiusOverride?: boolean;
  ports?: number;
  poeDrawWatts?: number;
  poeBudgetWatts?: number;
  notes?: string;
}

export type CableType = 'cat6' | 'fiber';

export interface CableLink {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  cableType: CableType;
  routeMode: 'orthogonal' | 'direct';
  verticalDropMeters: number;
}

export interface DimensionBar {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface TextLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  rotation?: number;
}

export interface UnderlayConfig {
  imageUrl: string | null;
  imageName?: string;
  visible: boolean;
  opacity: number;
  rotation: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  highContrast: boolean;
}

export interface FloorPlan {
  id: string;
  name: string;
  levelOrder: number;
  widthMeters: number;
  heightMeters: number;
  gridSizeMeters: number;
  walls: WallElement[];
  rooms: RoomElement[];
  nodes: NetworkNode[];
  cables: CableLink[];
  dimensions: DimensionBar[];
  labels: TextLabel[];
  underlay: UnderlayConfig;
}

export interface NetworkProject {
  id: string;
  name: string;
  buildingCode: string;
  updatedAt: string;
  activeFloorId: string;
  floors: FloorPlan[];
}

export interface DeviceCatalogSpec {
  type: DeviceType;
  title: string;
  subtitle: string;
  defaultModelId: string;
  defaultLabel: string;
  color: string;
  defaultCoverageRadius: number;
  defaultPorts?: number;
  estimatedPriceIdr: number;
}

export const DEVICE_CATALOG: Record<DeviceType, DeviceCatalogSpec> = {
  AP810: {
    type: 'AP810',
    title: 'Indoor / Wall-Plate AP',
    subtitle: 'Ruijie RG-AP810-L / RAP1260',
    defaultModelId: 'RG-AP810-L',
    defaultLabel: 'AP810',
    color: '#DC2626',
    defaultCoverageRadius: 11,
    estimatedPriceIdr: 1850000,
  },
  RAP2260: {
    type: 'RAP2260',
    title: 'Ceiling High-Density AP',
    subtitle: 'Ruijie Reyee RG-RAP2260 AX3000',
    defaultModelId: 'RG-RAP2260',
    defaultLabel: 'RAP2260',
    color: '#EA580C',
    defaultCoverageRadius: 15,
    estimatedPriceIdr: 2250000,
  },
  Switch: {
    type: 'Switch',
    title: 'PoE+ Distribution Switch',
    subtitle: 'Ruijie Reyee RG-ES226GC-P 24G PoE+',
    defaultModelId: 'RG-ES226GC-P',
    defaultLabel: 'Switch',
    color: '#2563EB',
    defaultCoverageRadius: 0,
    defaultPorts: 24,
    estimatedPriceIdr: 4250000,
  },
  Server: {
    type: 'Server',
    title: 'Core Gateway / Router',
    subtitle: 'Ruijie Reyee RG-EG3230 Enterprise',
    defaultModelId: 'RG-EG3230',
    defaultLabel: 'Core EG3230',
    color: '#0F172A',
    defaultCoverageRadius: 0,
    defaultPorts: 10,
    estimatedPriceIdr: 6800000,
  },
};

export interface SelectedItemRef {
  kind: 'wall' | 'room' | 'node' | 'cable' | 'dimension' | 'text';
  id: string;
}
