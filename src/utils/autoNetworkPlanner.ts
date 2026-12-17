import { createRuijieNode } from '../data/sampleProject';
import type {
  CableLink,
  DeviceType,
  FloorPlan,
  NetworkNode,
  RoomCategory,
  SupportElement,
  SupportSymbolType,
  WallElement,
  WallMaterial,
  WifiBand,
} from '../types/floorplan';
import { SUPPORT_CATALOG, WALL_MATERIALS } from '../types/floorplan';
import { getRuijieModel } from '../data/ruijieCatalog';
import { distanceBetween } from './geometry';

export interface AnalyzedSketchPayload {
  floorName?: string;
  notes?: string;
  walls?: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    thickness?: number;
    material?: WallMaterial;
  }>;
  rooms?: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
    category: RoomCategory;
  }>;
  supportElements?: Array<{
    type: SupportSymbolType;
    x: number;
    y: number;
    width?: number;
    height?: number;
    rotation?: number;
    label?: string;
  }>;
  nodes?: Array<{
    type: DeviceType;
    label: string;
    x: number;
    y: number;
  }>;
  dimensions?: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    label: string;
  }>;
}

/**
 * Automatically recommends and places Ruijie Access Points, PoE+ Switch,
 * Core Gateway, and Cat6/Fiber cables onto an existing floorplan geometry.
 */
export function autoPopulateNetworkFromGeometry(
  floor: FloorPlan,
  wifiBand: WifiBand = '5GHz'
): { nodes: NetworkNode[]; cables: CableLink[]; summary: string } {
  if (floor.rooms.length === 0 && floor.walls.length === 0) {
    return {
      nodes: floor.nodes,
      cables: floor.cables,
      summary: 'Belum ada dinding atau ruangan pada kanvas. Ekstrak sketsa atau gambar ruang terlebih dahulu.',
    };
  }

  const stamp = Date.now();
  const nextNodes: NetworkNode[] = [...floor.nodes];
  const nextCables: CableLink[] = [...floor.cables];

  const isApNode = (n: NetworkNode) => getRuijieModel(n.modelId).category === 'ap';
  const existingAps = () => nextNodes.filter(isApNode);

  // 1. Ensure Core Gateway in server room if building has server room & no gateway
  let gateway = nextNodes.find((n) => {
    const c = getRuijieModel(n.modelId).category;
    return c === 'gateway' || c === 'firewall';
  });

  const serverRoom = floor.rooms.find((r) => r.category === 'server');
  if (!gateway && serverRoom) {
    gateway = createRuijieNode(
      `auto-gw-${stamp}`,
      'RG-EG3230',
      Number((serverRoom.x + serverRoom.width / 2).toFixed(2)),
      Number((serverRoom.y + serverRoom.height / 2).toFixed(2)),
      'Core EG3230',
      'Gateway otomatis di ruang server'
    );
    nextNodes.push(gateway);
  }

  // 2. Ensure PoE+ Switch near lift / rack / server if not present
  let floorSwitch = nextNodes.find((n) => getRuijieModel(n.modelId).category === 'switch');
  if (!floorSwitch) {
    const rackSupport = floor.supportElements.find((s) => s.type === 'rack');
    const liftRoom = floor.rooms.find((r) => r.category === 'lift');
    const swX = rackSupport
      ? rackSupport.x
      : liftRoom
        ? liftRoom.x + liftRoom.width + 1
        : serverRoom
          ? serverRoom.x + serverRoom.width / 2
          : floor.widthMeters / 2;
    const swY = rackSupport
      ? rackSupport.y + 1.2
      : liftRoom
        ? liftRoom.y + liftRoom.height / 2
        : serverRoom
          ? serverRoom.y + serverRoom.height / 2
          : floor.heightMeters / 2;

    floorSwitch = createRuijieNode(
      `auto-sw-${stamp}`,
      'RG-ES226GC-P',
      Number(Math.min(floor.widthMeters - 2, Math.max(2, swX)).toFixed(2)),
      Number(Math.min(floor.heightMeters - 2, Math.max(2, swY)).toFixed(2)),
      'Switch PoE+',
      'Switch distribusi PoE+ otomatis'
    );
    nextNodes.push(floorSwitch);
  }

  // 3. Place high-density RAP2260 in Aula / Resepsionis / Main wide corridors
  let addedApCount = 0;
  for (const room of floor.rooms) {
    if (room.category === 'lift' || room.category === 'server' || room.category === 'utility') {
      continue;
    }

    const area = room.width * room.height;
    const cx = room.x + room.width / 2;
    const cy = room.y + room.height / 2;

    if (room.category === 'aula' || (room.category === 'office' && area >= 40)) {
      const longSide = Math.max(room.width, room.height);
      const count = Math.max(1, Math.min(3, Math.round(longSide / 11)));
      for (let i = 0; i < count; i++) {
        const px =
          room.width >= room.height
            ? room.x + ((i + 0.5) * room.width) / count
            : cx;
        const py =
          room.height > room.width
            ? room.y + ((i + 0.5) * room.height) / count
            : cy;

        const hasNear = existingAps().some((ap) => distanceBetween(ap.x, ap.y, px, py) < 7);
        if (!hasNear) {
          addedApCount += 1;
          const ap = createRuijieNode(
            `auto-rap-${stamp}-${addedApCount}`,
            'RG-RAP2260',
            Number(px.toFixed(2)),
            Number(py.toFixed(2)),
            'RAP2260'
          );
          const m = getRuijieModel('RG-RAP2260');
          ap.txPowerDbm = wifiBand === '5GHz' ? m.txPower5Dbm : m.txPower24Dbm;
          ap.antennaGainDbi = wifiBand === '5GHz' ? m.gain5Dbi : m.gain24Dbi;
          nextNodes.push(ap);
        }
      }
    } else if (room.category === 'corridor') {
      const longSide = Math.max(room.width, room.height);
      const count = Math.max(1, Math.min(4, Math.round(longSide / 12)));
      const modelId = Math.min(room.width, room.height) >= 5 ? 'RG-RAP2260' : 'RG-AP810-L';
      const spec = getRuijieModel(modelId);
      for (let i = 0; i < count; i++) {
        const px =
          room.width >= room.height
            ? room.x + ((i + 0.5) * room.width) / count
            : cx;
        const py =
          room.height > room.width
            ? room.y + ((i + 0.5) * room.height) / count
            : cy;

        const hasNear = existingAps().some((ap) => distanceBetween(ap.x, ap.y, px, py) < 8.5);
        if (!hasNear) {
          addedApCount += 1;
          const ap = createRuijieNode(
            `auto-cor-${stamp}-${addedApCount}`,
            modelId,
            Number(px.toFixed(2)),
            Number(py.toFixed(2)),
            spec.shortLabel
          );
          ap.txPowerDbm = wifiBand === '5GHz' ? spec.txPower5Dbm : spec.txPower24Dbm;
          ap.antennaGainDbi = wifiBand === '5GHz' ? spec.gain5Dbi : spec.gain24Dbi;
          nextNodes.push(ap);
        }
      }
    }
  }

  // Fallback if no rooms were marked (e.g. only walls): grid sweep across building bounds
  if (existingAps().length === 0 && floor.walls.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const w of floor.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
    const cols = Math.max(1, Math.round((maxX - minX) / 14));
    const rows = Math.max(1, Math.round((maxY - minY) / 14));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        addedApCount += 1;
        const px = minX + ((c + 0.5) * (maxX - minX)) / cols;
        const py = minY + ((r + 0.5) * (maxY - minY)) / rows;
        nextNodes.push(
          createRuijieNode(
            `auto-grid-${stamp}-${addedApCount}`,
            'RG-AP810-L',
            Number(px.toFixed(2)),
            Number(py.toFixed(2)),
            'AP810'
          )
        );
      }
    }
  }

  // 4. Connect Gateway -> Switch (Fiber) and Switch -> APs (Cat6) if not already linked
  const linkExists = (a: string, b: string) =>
    nextCables.some(
      (c) => (c.fromNodeId === a && c.toNodeId === b) || (c.fromNodeId === b && c.toNodeId === a)
    );

  let addedCables = 0;
  if (gateway && floorSwitch && gateway.id !== floorSwitch.id && !linkExists(gateway.id, floorSwitch.id)) {
    addedCables += 1;
    nextCables.push({
      id: `auto-cab-uplink-${stamp}`,
      fromNodeId: gateway.id,
      toNodeId: floorSwitch.id,
      cableType: 'fiber',
      routeMode: 'orthogonal',
      verticalDropMeters: 4,
    });
  }

  if (floorSwitch) {
    for (const n of nextNodes) {
      const cat = getRuijieModel(n.modelId).category;
      if ((cat === 'ap' || cat === 'bridge') && !linkExists(floorSwitch.id, n.id)) {
        addedCables += 1;
        nextCables.push({
          id: `auto-cab-${stamp}-${addedCables}`,
          fromNodeId: floorSwitch.id,
          toNodeId: n.id,
          cableType: 'cat6',
          routeMode: 'orthogonal',
          verticalDropMeters: 3,
        });
      }
    }
  }

  return {
    nodes: nextNodes,
    cables: nextCables,
    summary: `Otomasi jaringan menambahkan ${addedApCount} AP Ruijie dan ${addedCables} jalur kabel.`,
  };
}

/**
 * Converts AI sketch extraction JSON response into clean FloorPlan arrays.
 */
export function mapAnalyzedSketchToFloorElements(
  data: AnalyzedSketchPayload,
  wifiBand: WifiBand = '5GHz'
): {
  walls: WallElement[];
  rooms: FloorPlan['rooms'];
  supportElements: SupportElement[];
  nodes: NetworkNode[];
  dimensions: FloorPlan['dimensions'];
} {
  const stamp = Date.now();

  const walls: WallElement[] = (data.walls || []).map((w, i) => {
    const matKey: WallMaterial =
      w.material && WALL_MATERIALS[w.material] ? w.material : 'brick';
    const matSpec = WALL_MATERIALS[matKey];
    return {
      id: `ai-w-${stamp}-${i}`,
      x1: Number(w.x1) || 0,
      y1: Number(w.y1) || 0,
      x2: Number(w.x2) || 0,
      y2: Number(w.y2) || 0,
      material: matKey,
      thickness: Number(w.thickness) || matSpec.defaultThickness,
      attenuationDb: matSpec.attenuation24Db,
      attenuation5Db: matSpec.attenuation5Db,
    };
  });

  const rooms: FloorPlan['rooms'] = (data.rooms || []).map((r, i) => ({
    id: `ai-r-${stamp}-${i}`,
    x: Number(r.x) || 0,
    y: Number(r.y) || 0,
    width: Math.max(1, Number(r.width) || 2),
    height: Math.max(1, Number(r.height) || 2),
    label: r.label || 'Ruang',
    category: r.category || 'custom',
  }));

  const supportElements: SupportElement[] = (data.supportElements || []).map((s, i) => {
    const sType: SupportSymbolType =
      s.type && SUPPORT_CATALOG[s.type] ? s.type : 'door';
    const spec = SUPPORT_CATALOG[sType];
    return {
      id: `ai-s-${stamp}-${i}`,
      type: sType,
      x: Number(s.x) || 5,
      y: Number(s.y) || 5,
      width: Number(s.width) || spec.defaultWidth,
      height: Number(s.height) || spec.defaultHeight,
      rotation: Number(s.rotation) || 0,
      label: s.label ?? spec.defaultLabel,
    };
  });

  const modelIdMap: Record<DeviceType, string> = {
    AP810: 'RG-AP810-L',
    RAP2260: 'RG-RAP2260',
    Switch: 'RG-ES226GC-P',
    Server: 'RG-EG3230',
  };

  const nodes: NetworkNode[] = (data.nodes || []).map((n, i) => {
    const mId = modelIdMap[n.type] || 'RG-AP810-L';
    const node = createRuijieNode(
      `ai-n-${stamp}-${i}`,
      mId,
      Number(n.x) || 5,
      Number(n.y) || 5,
      n.label
    );
    const m = getRuijieModel(mId);
    if (m.category === 'ap') {
      node.txPowerDbm = wifiBand === '5GHz' ? m.txPower5Dbm : m.txPower24Dbm;
      node.antennaGainDbi = wifiBand === '5GHz' ? m.gain5Dbi : m.gain24Dbi;
    }
    return node;
  });

  const dimensions: FloorPlan['dimensions'] = (data.dimensions || []).map((d, i) => ({
    id: `ai-d-${stamp}-${i}`,
    x1: Number(d.x1) || 0,
    y1: Number(d.y1) || 0,
    x2: Number(d.x2) || 0,
    y2: Number(d.y2) || 0,
    label: d.label || '10m',
  }));

  return { walls, rooms, supportElements, nodes, dimensions };
}
