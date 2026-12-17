import type {
  CableLink,
  FloorPlan,
  NetworkNode,
  RoomCategory,
  WallElement,
  WallMaterialSpec,
  WifiBand,
} from '../types/floorplan';
import { DEVICE_CATALOG, WALL_MATERIALS } from '../types/floorplan';
import { getRuijieModel } from '../data/ruijieCatalog';

export const CLIENT_HEIGHT_METERS = 1.2;

export function snapValue(val: number, grid: number, enabled: boolean): number {
  if (!enabled || grid <= 0) return Number(val.toFixed(2));
  return Number((Math.round(val / grid) * grid).toFixed(2));
}

export function distanceBetween(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function getWallMaterialSpec(wall: Partial<WallElement>): WallMaterialSpec {
  if (wall.material && WALL_MATERIALS[wall.material]) {
    return WALL_MATERIALS[wall.material];
  }
  return WALL_MATERIALS.brick;
}

export function calculateCableLengthMeters(
  link: CableLink,
  nodes: NetworkNode[]
): { horizontalMeters: number; totalMeters: number } {
  const from = nodes.find((n) => n.id === link.fromNodeId);
  const to = nodes.find((n) => n.id === link.toNodeId);
  if (!from || !to) return { horizontalMeters: 0, totalMeters: 0 };

  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const horizontal =
    link.routeMode === 'orthogonal' ? dx + dy : Math.hypot(dx, dy);
  const heightDiff = Math.abs((from.mountHeightMeters ?? 2.5) - (to.mountHeightMeters ?? 2.5));
  const total = horizontal + (link.verticalDropMeters || 0) + heightDiff;
  return {
    horizontalMeters: Number(horizontal.toFixed(1)),
    totalMeters: Number(total.toFixed(1)),
  };
}

export function snapOrthoPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number } {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx >= dy) {
    return { x: x2, y: y1 };
  }
  return { x: x1, y: y2 };
}

export function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

/**
 * Computes effective 2D horizontal coverage radius on the floor plane (client at 1.2m)
 * for a target RSSI threshold (default -65 dBm for enterprise indoor Wi-Fi)
 * using 3D slant path loss + AP mounting height + TX power + antenna gain.
 */
export function computeEffectiveApRadiusMeters(
  node: NetworkNode,
  band: WifiBand = '5GHz',
  targetRssiDbm = -65
): number {
  if (node.manualRadiusOverride && node.coverageRadius > 0) {
    return node.coverageRadius;
  }

  const model = getRuijieModel(node.modelId);
  if (model.category !== 'ap') return 0;

  const txPower = node.txPowerDbm ?? (band === '5GHz' ? model.txPower5Dbm : model.txPower24Dbm);
  const gain = node.antennaGainDbi ?? (band === '5GHz' ? model.gain5Dbi : model.gain24Dbi);
  const eirp = txPower + gain;

  const fspl1m = band === '5GHz' ? 46.77 : 40.05;
  const pathLossExp = band === '5GHz' ? 3.1 : 2.85;
  const budget = eirp - fspl1m - targetRssiDbm;

  const maxSlantDist = Math.pow(10, budget / (10 * pathLossExp));
  const mountHeight = node.mountHeightMeters ?? model.defaultMountHeight;
  const deltaZ = Math.max(0, mountHeight - CLIENT_HEIGHT_METERS);

  if (maxSlantDist <= deltaZ) return 1.5;
  const horizRadius = Math.sqrt(maxSlantDist * maxSlantDist - deltaZ * deltaZ);
  return Number(Math.max(2, Math.min(35, horizRadius)).toFixed(1));
}

/**
 * Estimates RSSI (dBm) at floor point (px, py) (client height 1.2m) from all APs,
 * accounting for 3D slant distance from AP mounting height, band FSPL, and
 * material-specific wall attenuation.
 */
export function estimateSignalAtPoint(
  px: number,
  py: number,
  nodes: NetworkNode[],
  walls: WallElement[],
  band: WifiBand = '5GHz'
): number {
  const fspl1m = band === '5GHz' ? 46.77 : 40.05;
  const pathLossExp = band === '5GHz' ? 3.1 : 2.85;

  let bestRssi = -95;
  for (const ap of nodes) {
    const model = getRuijieModel(ap.modelId);
    if (model.category !== 'ap') {
      continue;
    }

    const txPower = ap.txPowerDbm ?? (band === '5GHz' ? model.txPower5Dbm : model.txPower24Dbm);
    const gain = ap.antennaGainDbi ?? (band === '5GHz' ? model.gain5Dbi : model.gain24Dbi);
    const eirp = txPower + gain;
    const mountHeight = ap.mountHeightMeters ?? model.defaultMountHeight;
    const deltaZ = Math.max(0, mountHeight - CLIENT_HEIGHT_METERS);

    const dist2D = Math.hypot(px - ap.x, py - ap.y);
    const dist3D = Math.max(1.0, Math.hypot(dist2D, deltaZ));
    const pathLoss = fspl1m + 10 * pathLossExp * Math.log10(dist3D);

    let wallLoss = 0;
    for (const w of walls) {
      if (segmentsIntersect(ap.x, ap.y, px, py, w.x1, w.y1, w.x2, w.y2)) {
        const mat = getWallMaterialSpec(w);
        wallLoss +=
          band === '5GHz'
            ? w.attenuation5Db ?? mat.attenuation5Db
            : w.attenuationDb ?? mat.attenuation24Db;
      }
    }

    // Mild elevation cone penalty if mounted very high (> 5m) and client is far off-axis
    const rssi = eirp - pathLoss - wallLoss;
    if (rssi > bestRssi) bestRssi = rssi;
  }

  return Math.max(-95, Math.min(-25, bestRssi));
}

export function getBuildingBounds(floor: FloorPlan): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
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
  for (const r of floor.rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }

  if (!Number.isFinite(minX)) {
    return { minX: 2, minY: 2, maxX: floor.widthMeters - 2, maxY: floor.heightMeters - 2 };
  }
  return {
    minX: Math.max(0, minX - 1.5),
    minY: Math.max(0, minY - 1.5),
    maxX: Math.min(floor.widthMeters, maxX + 1.5),
    maxY: Math.min(floor.heightMeters, maxY + 1.5),
  };
}

export function getRoomStyle(category: RoomCategory): {
  fill: string;
  stroke: string;
  textColor: string;
  label: string;
} {
  switch (category) {
    case 'kamar':
      return { fill: '#FFFFFF', stroke: '#CBD5E1', textColor: '#0F172A', label: 'Kamar' };
    case 'aula':
      return { fill: '#F8FAFC', stroke: '#CBD5E1', textColor: '#0F172A', label: 'Aula' };
    case 'office':
      return { fill: '#EFF6FF', stroke: '#BFDBFE', textColor: '#1E3A8A', label: 'Office' };
    case 'server':
      return { fill: '#EEF2FF', stroke: '#C7D2FE', textColor: '#312E81', label: 'Server' };
    case 'resepsionis':
      return { fill: '#FEFCE8', stroke: '#FDE68A', textColor: '#713F12', label: 'Resepsionis' };
    case 'lift':
      return { fill: '#F1F5F9', stroke: '#94A3B8', textColor: '#334155', label: 'Lift' };
    case 'utility':
      return { fill: '#F8FAFC', stroke: '#CBD5E1', textColor: '#334155', label: 'Utilitas' };
    case 'corridor':
      return { fill: '#FFFFFF', stroke: '#E2E8F0', textColor: '#64748B', label: 'Koridor' };
    default:
      return { fill: '#FFFFFF', stroke: '#CBD5E1', textColor: '#0F172A', label: 'Ruang' };
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCleanFloorplanSvg(
  floor: FloorPlan,
  options: {
    includeCables: boolean;
    includeCoverage: boolean;
    includeHeatmap?: boolean;
    includeGrid: boolean;
    band?: WifiBand;
  }
): string {
  const pxPerMeter = 22;
  const padPx = 40;
  const widthPx = floor.widthMeters * pxPerMeter + padPx * 2;
  const heightPx = floor.heightMeters * pxPerMeter + padPx * 2 + (options.includeHeatmap ? 74 : 52);
  const band = options.band || '5GHz';

  const toX = (m: number) => padPx + m * pxPerMeter;
  const toY = (m: number) => padPx + 36 + m * pxPerMeter;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">`
  );
  parts.push(`<rect width="100%" height="100%" fill="#ffffff" />`);

  // Header
  parts.push(
    `<text x="${padPx}" y="38" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="20" font-weight="700" fill="#0F172A">${escapeXml(
      floor.name
    )}</text>`
  );
  parts.push(
    `<text x="${widthPx - padPx}" y="38" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="12" fill="#475569">${floor.widthMeters}m × ${floor.heightMeters}m · ${floor.nodes.length} Perangkat Ruijie</text>`
  );

  if (options.includeGrid) {
    parts.push(`<g stroke="#F1F5F9" stroke-width="1">`);
    for (let x = 0; x <= floor.widthMeters; x += 2) {
      parts.push(
        `<line x1="${toX(x)}" y1="${toY(0)}" x2="${toX(x)}" y2="${toY(floor.heightMeters)}" />`
      );
    }
    for (let y = 0; y <= floor.heightMeters; y += 2) {
      parts.push(
        `<line x1="${toX(0)}" y1="${toY(y)}" x2="${toX(floor.widthMeters)}" y2="${toY(y)}" />`
      );
    }
    parts.push(`</g>`);
  }

  // Rooms
  for (const r of floor.rooms) {
    const style = getRoomStyle(r.category);
    const rx = toX(r.x);
    const ry = toY(r.y);
    const rw = r.width * pxPerMeter;
    const rh = r.height * pxPerMeter;
    parts.push(
      `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1" />`
    );
    if (r.category !== 'corridor' && r.label.trim()) {
      const cx = rx + rw / 2;
      const cy = ry + rh / 2;
      const isVertical = rh > rw * 1.8 && r.label.length > 5;
      const transform = isVertical ? ` transform="rotate(-90 ${cx} ${cy})"` : '';
      parts.push(
        `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" font-family="DM Sans, Arial, sans-serif" font-size="13" font-weight="500" fill="${style.textColor}"${transform}>${escapeXml(
          r.label
        )}</text>`
      );
    }
  }

  // RSSI Signal Heatmap (3D slant + wall attenuation)
  if (options.includeHeatmap) {
    const bounds = getBuildingBounds(floor);
    const step = 1.0;
    const cellW = step * pxPerMeter + 0.4;
    const cellH = step * pxPerMeter + 0.4;
    parts.push(`<g>`);
    for (let y = bounds.minY; y < bounds.maxY; y += step) {
      for (let x = bounds.minX; x < bounds.maxX; x += step) {
        const rssi = estimateSignalAtPoint(
          x + step / 2,
          y + step / 2,
          floor.nodes,
          floor.walls,
          band
        );
        let color = 'rgba(220,38,38,0.18)';
        if (rssi >= -58) color = 'rgba(22,163,74,0.30)';
        else if (rssi >= -68) color = 'rgba(132,204,22,0.25)';
        else if (rssi >= -76) color = 'rgba(245,158,11,0.22)';
        parts.push(
          `<rect x="${toX(x)}" y="${toY(y)}" width="${cellW}" height="${cellH}" fill="${color}" />`
        );
      }
    }
    parts.push(`</g>`);
  }

  // Coverage rings
  if (options.includeCoverage) {
    for (const n of floor.nodes) {
      const effR = computeEffectiveApRadiusMeters(n, band);
      if (effR > 0) {
        const cx = toX(n.x);
        const cy = toY(n.y);
        const rad = effR * pxPerMeter;
        const fill = n.type === 'RAP2260' ? 'rgba(234,88,12,0.08)' : 'rgba(220,38,38,0.07)';
        const stroke = n.type === 'RAP2260' ? 'rgba(234,88,12,0.4)' : 'rgba(220,38,38,0.35)';
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${fill}" stroke="${stroke}" stroke-dasharray="5 4" stroke-width="1.2" />`
        );
      }
    }
  }

  // Walls by material
  parts.push(`<g stroke-linecap="round">`);
  for (const w of floor.walls) {
    const mat = getWallMaterialSpec(w);
    const sw = Math.max(2.5, w.thickness * pxPerMeter);
    const dash = mat.dashArray ? ` stroke-dasharray="${mat.dashArray}"` : '';
    parts.push(
      `<line x1="${toX(w.x1)}" y1="${toY(w.y1)}" x2="${toX(w.x2)}" y2="${toY(
        w.y2
      )}" stroke="${mat.strokeColor}" stroke-width="${sw}"${dash} />`
    );
  }
  parts.push(`</g>`);

  // Cables
  if (options.includeCables) {
    for (const c of floor.cables) {
      const from = floor.nodes.find((n) => n.id === c.fromNodeId);
      const to = floor.nodes.find((n) => n.id === c.toNodeId);
      if (!from || !to) continue;
      const stroke = c.cableType === 'fiber' ? '#7C3AED' : '#2563EB';
      const dash = c.cableType === 'fiber' ? '' : 'stroke-dasharray="5 3"';
      if (c.routeMode === 'orthogonal') {
        const d = `M ${toX(from.x)} ${toY(from.y)} L ${toX(to.x)} ${toY(from.y)} L ${toX(to.x)} ${toY(to.y)}`;
        parts.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.8" ${dash} opacity="0.82" />`
        );
      } else {
        parts.push(
          `<line x1="${toX(from.x)}" y1="${toY(from.y)}" x2="${toX(to.x)}" y2="${toY(to.y)}" stroke="${stroke}" stroke-width="1.8" ${dash} opacity="0.82" />`
        );
      }
    }
  }

  // Dimensions
  for (const d of floor.dimensions) {
    const x1 = toX(d.x1);
    const y1 = toY(d.y1);
    const x2 = toX(d.x2);
    const y2 = toY(d.y2);
    const len = distanceBetween(d.x1, d.y1, d.x2, d.y2).toFixed(1).replace(/\.0$/, '');
    const label = d.label || `${len}m`;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    parts.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0F172A" stroke-width="4" stroke-linecap="round" />`
    );
    parts.push(
      `<rect x="${mx - 18}" y="${my - 10}" width="36" height="20" rx="3" fill="#ffffff" />`
    );
    parts.push(
      `<text x="${mx}" y="${my + 4}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="#0F172A">${escapeXml(
        label
      )}</text>`
    );
  }

  // Architectural & Infrastructure Support Elements
  for (const sup of floor.supportElements || []) {
    const cx = toX(sup.x);
    const cy = toY(sup.y);
    const w = Math.max(8, sup.width * pxPerMeter);
    const h = Math.max(6, sup.height * pxPerMeter);
    const hw = w / 2;
    const hh = h / 2;
    parts.push(`<g transform="translate(${cx}, ${cy}) rotate(${sup.rotation || 0})">`);
    if (sup.type === 'door') {
      parts.push(`<line x1="${-hw}" y1="${hh}" x2="${-hw}" y2="${-hh}" stroke="#0F172A" stroke-width="2.4" stroke-linecap="round" />`);
      parts.push(`<path d="M ${-hw} ${-hh} A ${w} ${h} 0 0 1 ${hw} ${hh}" fill="none" stroke="#0F172A" stroke-width="1.2" stroke-dasharray="3 2" />`);
    } else if (sup.type === 'window') {
      parts.push(`<rect x="${-hw}" y="${-hh}" width="${w}" height="${h}" fill="#E0F2FE" stroke="#0F172A" stroke-width="1.5" />`);
      parts.push(`<line x1="${-hw}" y1="0" x2="${hw}" y2="0" stroke="#0284C7" stroke-width="1.3" />`);
    } else if (sup.type === 'stairs') {
      parts.push(`<rect x="${-hw}" y="${-hh}" width="${w}" height="${h}" fill="#F8FAFC" stroke="#0F172A" stroke-width="1.5" />`);
      for (let idx = 0; idx < 7; idx++) {
        const ty = -hh + ((idx + 1) * h) / 8;
        parts.push(`<line x1="${-hw}" y1="${ty}" x2="${hw}" y2="${ty}" stroke="#64748B" stroke-width="1.1" />`);
      }
    } else if (sup.type === 'lift') {
      parts.push(`<rect x="${-hw}" y="${-hh}" width="${w}" height="${h}" fill="#F1F5F9" stroke="#0F172A" stroke-width="1.5" />`);
      parts.push(`<line x1="${-hw}" y1="${-hh}" x2="${hw}" y2="${hh}" stroke="#64748B" stroke-width="1.1" />`);
      parts.push(`<line x1="${hw}" y1="${-hh}" x2="${-hw}" y2="${hh}" stroke="#64748B" stroke-width="1.1" />`);
    } else if (sup.type === 'rack') {
      parts.push(`<rect x="${-hw}" y="${-hh}" width="${w}" height="${h}" rx="2" fill="#1E293B" stroke="#0F172A" stroke-width="1.4" />`);
    } else if (sup.type === 'cctv') {
      parts.push(`<circle cx="0" cy="0" r="${Math.min(hw, hh) * 0.72}" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5" />`);
    } else if (sup.type === 'power') {
      parts.push(`<rect x="${-hw * 0.75}" y="${-hh * 0.75}" width="${w * 0.75}" height="${h * 0.75}" rx="2" fill="#FEF2F2" stroke="#DC2626" stroke-width="1.4" />`);
    } else if (sup.type === 'desk') {
      parts.push(`<rect x="${-hw}" y="${-hh}" width="${w}" height="${h}" rx="3" fill="#FEFCE8" stroke="#CA8A04" stroke-width="1.4" />`);
    }
    if (sup.label && sup.label.trim()) {
      parts.push(`<text x="0" y="${hh + 11}" text-anchor="middle" font-family="DM Sans, Arial, sans-serif" font-size="10" font-weight="500" fill="#475569">${escapeXml(sup.label)}</text>`);
    }
    parts.push(`</g>`);
  }

  // Labels
  for (const lbl of floor.labels) {
    parts.push(
      `<text x="${toX(lbl.x)}" y="${toY(lbl.y)}" font-family="DM Sans, Arial, sans-serif" font-size="${
        13 * (lbl.fontSize || 1)
      }" font-weight="500" fill="#334155">${escapeXml(lbl.text)}</text>`
    );
  }

  // Network Nodes
  for (const n of floor.nodes) {
    const cx = toX(n.x);
    const cy = toY(n.y);
    const model = getRuijieModel(n.modelId);
    const specColor = model ? model.color : DEVICE_CATALOG[n.type].color;
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="8" fill="${specColor}" stroke="#ffffff" stroke-width="2" />`
    );
    parts.push(
      `<text x="${cx}" y="${cy - 13}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="#0F172A">${escapeXml(
        n.label
      )}</text>`
    );
  }

  // Footer Legend
  const ly = options.includeHeatmap ? heightPx - 38 : heightPx - 20;
  parts.push(
    `<g font-family="DM Sans, Arial, sans-serif" font-size="11" fill="#475569">
      <circle cx="${padPx + 6}" cy="${ly - 4}" r="5" fill="#DC2626" />
      <text x="${padPx + 16}" y="${ly}">Indoor AP</text>
      <circle cx="${padPx + 86}" cy="${ly - 4}" r="5" fill="#EA580C" />
      <text x="${padPx + 96}" y="${ly}">Ceiling / Outdoor AP</text>
      <circle cx="${padPx + 226}" cy="${ly - 4}" r="5" fill="#D97706" />
      <text x="${padPx + 236}" y="${ly}">Bridge PtP</text>
      <circle cx="${padPx + 312}" cy="${ly - 4}" r="5" fill="#2563EB" />
      <text x="${padPx + 322}" y="${ly}">PoE Switch</text>
      <circle cx="${padPx + 402}" cy="${ly - 4}" r="5" fill="#0F172A" />
      <text x="${padPx + 412}" y="${ly}">Gateway / Firewall</text>
    </g>`
  );

  if (options.includeHeatmap) {
    const rly = heightPx - 16;
    parts.push(
      `<g font-family="DM Sans, Arial, sans-serif" font-size="10.5" fill="#475569">
        <text x="${padPx}" y="${rly}" font-weight="600" fill="#0F172A">RSSI (${escapeXml(band)}):</text>
        <rect x="${padPx + 82}" y="${rly - 9}" width="10" height="10" fill="rgba(22,163,74,0.45)" stroke="#16A34A" stroke-width="0.6" />
        <text x="${padPx + 96}" y="${rly}">Kuat (≥ -58 dBm)</text>
        <rect x="${padPx + 206}" y="${rly - 9}" width="10" height="10" fill="rgba(132,204,22,0.4)" stroke="#65A30D" stroke-width="0.6" />
        <text x="${padPx + 220}" y="${rly}">Baik (-59..-68 dBm)</text>
        <rect x="${padPx + 340}" y="${rly - 9}" width="10" height="10" fill="rgba(245,158,11,0.4)" stroke="#D97706" stroke-width="0.6" />
        <text x="${padPx + 354}" y="${rly}">Lemah (-69..-76 dBm)</text>
        <rect x="${padPx + 482}" y="${rly - 9}" width="10" height="10" fill="rgba(220,38,38,0.35)" stroke="#DC2626" stroke-width="0.6" />
        <text x="${padPx + 496}" y="${rly}">Blank (&lt; -76 dBm)</text>
      </g>`
    );
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportSvgAsPng(filename: string, svgMarkup: string) {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal merender SVG ke PNG.'));
      img.src = url;
    });

    const scale = 2;
    const w = img.naturalWidth || img.width || 1004;
    const h = img.naturalHeight || img.height || 1340;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);

    await new Promise<void>((resolve) => {
      canvas.toBlob((pngBlob) => {
        if (pngBlob) {
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(pngUrl);
        }
        resolve();
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
