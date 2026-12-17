export type RuijieCategory = 'ap' | 'bridge' | 'switch' | 'gateway' | 'firewall';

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
  defaultThickness: number;
  attenuation24Db: number;
  attenuation5Db: number;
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

export type SupportSymbolType =
  | 'door'
  | 'window'
  | 'stairs'
  | 'lift'
  | 'rack'
  | 'cctv'
  | 'power'
  | 'desk';

export interface SupportSymbolSpec {
  type: SupportSymbolType;
  label: string;
  defaultWidth: number;
  defaultHeight: number;
  defaultLabel: string;
  description: string;
}

export const SUPPORT_CATALOG: Record<SupportSymbolType, SupportSymbolSpec> = {
  door: {
    type: 'door',
    label: 'Pintu Ayun',
    defaultWidth: 1.2,
    defaultHeight: 1.2,
    defaultLabel: 'Pintu',
    description: 'Simbol pintu masuk / ruangan (dapat diputar)',
  },
  window: {
    type: 'window',
    label: 'Jendela',
    defaultWidth: 2.0,
    defaultHeight: 0.35,
    defaultLabel: 'Jendela',
    description: 'Bukaan jendela pada dinding luar',
  },
  stairs: {
    type: 'stairs',
    label: 'Tangga',
    defaultWidth: 3.0,
    defaultHeight: 4.0,
    defaultLabel: 'Tangga',
    description: 'Akses tangga antar lantai',
  },
  lift: {
    type: 'lift',
    label: 'Kabin Lift',
    defaultWidth: 2.0,
    defaultHeight: 2.2,
    defaultLabel: 'Lift',
    description: 'Unit lift / elevator bangunan',
  },
  rack: {
    type: 'rack',
    label: 'Rak Server / Panel',
    defaultWidth: 1.2,
    defaultHeight: 1.2,
    defaultLabel: 'Rack 42U',
    description: 'Kabinet rak server atau panel patch distribusi',
  },
  cctv: {
    type: 'cctv',
    label: 'Kamera CCTV',
    defaultWidth: 1.0,
    defaultHeight: 1.0,
    defaultLabel: 'CCTV',
    description: 'Titik kamera pengawas IP PoE',
  },
  power: {
    type: 'power',
    label: 'Titik Listrik / UPS',
    defaultWidth: 0.9,
    defaultHeight: 0.9,
    defaultLabel: 'Power / UPS',
    description: 'Sumber daya AC / stop kontak panel',
  },
  desk: {
    type: 'desk',
    label: 'Meja Resepsionis',
    defaultWidth: 2.6,
    defaultHeight: 1.2,
    defaultLabel: 'Resepsionis',
    description: 'Meja layanan depan atau workstation',
  },
};

export interface SupportElement {
  id: string;
  type: SupportSymbolType;
  x: number; // center x in meters
  y: number; // center y in meters
  width: number; // meters
  height: number; // meters
  rotation: number; // degrees
  label?: string;
}

export interface RuijieModelSpec {
  id: string;
  series: 'Ruijie Enterprise' | 'Ruijie Reyee';
  category: RuijieCategory;
  deviceType: DeviceType;
  name: string;
  shortLabel: string;
  wifiStandard?: string;
  mounting: 'Ceiling' | 'Wall-Plate' | 'Outdoor' | 'Pole / Outdoor' | 'Rack / Desktop';
  defaultMountHeight: number;
  txPower24Dbm: number;
  txPower5Dbm: number;
  gain24Dbi: number;
  gain5Dbi: number;
  ports: number;
  poeDrawWatts: number;
  poeBudgetWatts: number;
  uplinkSpec: string;
  color: string;
  estimatedPriceIdr: number;
  notes: string;
}

export type EditorTool =
  | 'select'
  | 'wall'
  | 'room'
  | 'support'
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
  attenuationDb: number;
  attenuation5Db: number;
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
  mountHeightMeters: number;
  txPowerDbm: number;
  antennaGainDbi: number;
  coverageRadius: number;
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
  supportElements: SupportElement[];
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
    title: 'Ceiling / Outdoor AP',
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
    title: 'Core Gateway / Firewall',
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
  kind: 'wall' | 'room' | 'support' | 'node' | 'cable' | 'dimension' | 'text';
  id: string;
}
