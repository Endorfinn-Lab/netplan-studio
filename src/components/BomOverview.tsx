import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { getRuijieModel, RUIJIE_MODELS } from '../data/ruijieCatalog';
import type { NetworkProject } from '../types/floorplan';
import { calculateCableLengthMeters, downloadTextFile } from '../utils/geometry';

interface BomOverviewProps {
  project: NetworkProject;
  onJumpToFloor: (floorId: string) => void;
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const BomOverview: React.FC<BomOverviewProps> = ({ project, onJumpToFloor }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<
    'all' | 'ap' | 'bridge' | 'switch' | 'gateway'
  >('all');

  const floorSummaries = useMemo(() => {
    return project.floors.map((floor) => {
      let aps = 0;
      let bridges = 0;
      let switches = 0;
      let gateways = 0;
      let hardwareCost = 0;
      let poeDrawWatts = 0;

      for (const n of floor.nodes) {
        const model = getRuijieModel(n.modelId);
        hardwareCost += model.estimatedPriceIdr;
        if (model.category === 'ap') {
          aps += 1;
          poeDrawWatts += n.poeDrawWatts ?? model.poeDrawWatts;
        } else if (model.category === 'bridge') {
          bridges += 1;
          poeDrawWatts += n.poeDrawWatts ?? model.poeDrawWatts;
        } else if (model.category === 'switch') {
          switches += 1;
        } else {
          gateways += 1;
        }
      }

      let cat6Meters = 0;
      let fiberMeters = 0;
      for (const link of floor.cables) {
        const { totalMeters } = calculateCableLengthMeters(link, floor.nodes);
        if (link.cableType === 'fiber') fiberMeters += totalMeters;
        else cat6Meters += totalMeters;
      }

      return {
        floorId: floor.id,
        floorName: floor.name,
        aps,
        bridges,
        switches,
        gateways,
        totalDevices: aps + bridges + switches + gateways,
        poeDrawWatts: Number(poeDrawWatts.toFixed(1)),
        cat6Meters: Number(cat6Meters.toFixed(1)),
        fiberMeters: Number(fiberMeters.toFixed(1)),
        hardwareCost,
      };
    });
  }, [project.floors]);

  const modelBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const floor of project.floors) {
      for (const node of floor.nodes) {
        const model = getRuijieModel(node.modelId);
        counts.set(model.id, (counts.get(model.id) || 0) + 1);
      }
    }

    return Array.from(counts.entries())
      .map(([modelId, qty]) => {
        const spec = getRuijieModel(modelId);
        return {
          spec,
          qty,
          subtotal: spec.estimatedPriceIdr * qty,
        };
      })
      .sort((a, b) => a.spec.category.localeCompare(b.spec.category));
  }, [project.floors]);

  const filteredSummaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return floorSummaries;
    return floorSummaries.filter((s) => s.floorName.toLowerCase().includes(q));
  }, [floorSummaries, searchTerm]);

  const totals = useMemo(() => {
    return floorSummaries.reduce(
      (acc, cur) => ({
        aps: acc.aps + cur.aps,
        bridges: acc.bridges + cur.bridges,
        switches: acc.switches + cur.switches,
        gateways: acc.gateways + cur.gateways,
        totalDevices: acc.totalDevices + cur.totalDevices,
        poeDrawWatts: Number((acc.poeDrawWatts + cur.poeDrawWatts).toFixed(1)),
        cat6Meters: Number((acc.cat6Meters + cur.cat6Meters).toFixed(1)),
        fiberMeters: Number((acc.fiberMeters + cur.fiberMeters).toFixed(1)),
        hardwareCost: acc.hardwareCost + cur.hardwareCost,
      }),
      {
        aps: 0,
        bridges: 0,
        switches: 0,
        gateways: 0,
        totalDevices: 0,
        poeDrawWatts: 0,
        cat6Meters: 0,
        fiberMeters: 0,
        hardwareCost: 0,
      }
    );
  }, [floorSummaries]);

  const handleExportCsv = () => {
    const headers = [
      'Model Ruijie',
      'Seri',
      'Kategori',
      'Spesifikasi Uplink / Wi-Fi',
      'Jumlah Unit',
      'Harga Satuan (IDR)',
      'Subtotal (IDR)',
    ];
    const rows = modelBreakdown.map((item) => [
      item.spec.id,
      item.spec.series,
      item.spec.category.toUpperCase(),
      `"${item.spec.wifiStandard || item.spec.uplinkSpec}"`,
      item.qty,
      item.spec.estimatedPriceIdr,
      item.subtotal,
    ]);
    rows.push(['TOTAL PERANGKAT', '', '', '', totals.totalDevices, '', totals.hardwareCost]);
    rows.push(['Kabel UTP Cat6 (m)', '', '', '', totals.cat6Meters, '', '']);
    rows.push(['Kabel Fiber Optic (m)', '', '', '', totals.fiberMeters, '', '']);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadTextFile(`${project.buildingCode || 'netplan'}-bom.csv`, csv, 'text/csv;charset=utf-8');
  };

  const utpBoxesNeeded = Math.max(
    totals.cat6Meters > 0 ? 1 : 0,
    Math.ceil(totals.cat6Meters / 305)
  );

  const filteredCatalog = RUIJIE_MODELS.filter((m) => {
    if (catalogCategory === 'all') return true;
    if (catalogCategory === 'gateway') {
      return m.category === 'gateway' || m.category === 'firewall';
    }
    return m.category === catalogCategory;
  });

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Rekap Perangkat Ruijie &amp; Estimasi Kabel (BoM)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {project.name} · {project.floors.length} Lantai terkonfigurasi
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh CSV BoM
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Access Point &amp; Bridge</div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {totals.aps + totals.bridges} unit
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {totals.aps} AP · {totals.bridges} Bridge · {totals.poeDrawWatts} W
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Switch, Gateway &amp; Firewall</div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {totals.switches + totals.gateways} unit
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {totals.switches} Switch · {totals.gateways} Gateway/FW
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Kebutuhan Kabel UTP Cat6</div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {totals.cat6Meters} m
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              ± {utpBoxesNeeded} roll (305m/box) · {totals.fiberMeters}m Fiber
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Estimasi Anggaran Perangkat</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {formatIdr(totals.hardwareCost)}
            </div>
            <div className="text-xs text-slate-500 mt-1">Estimasi harga unit Ruijie</div>
          </div>
        </div>

        {/* Rincian Model Ruijie Terpasang */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Rekap Tipe Perangkat Ruijie pada Proyek Ini
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Model SKU</th>
                  <th className="py-2.5 px-4">Seri</th>
                  <th className="py-2.5 px-4">Spesifikasi</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4 text-right">Harga Satuan</th>
                  <th className="py-2.5 px-4 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {modelBreakdown.map(({ spec, qty, subtotal }) => (
                  <tr key={spec.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {spec.id}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{spec.series}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {spec.wifiStandard ? `${spec.wifiStandard} · ` : ''}
                      {spec.uplinkSpec}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {qty}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatIdr(spec.estimatedPriceIdr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatIdr(subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Filter & Floor Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">Rincian Per Lantai</h3>
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari lantai..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Lantai</th>
                  <th className="py-2.5 px-4 text-right">AP</th>
                  <th className="py-2.5 px-4 text-right">Switch</th>
                  <th className="py-2.5 px-4 text-right">Gateway</th>
                  <th className="py-2.5 px-4 text-right">Beban PoE</th>
                  <th className="py-2.5 px-4 text-right">UTP Cat6</th>
                  <th className="py-2.5 px-4 text-right">Fiber</th>
                  <th className="py-2.5 px-4 text-right">Estimasi Biaya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredSummaries.map((row) => (
                  <tr key={row.floorId} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => onJumpToFloor(row.floorId)}
                        className="hover:text-blue-600 hover:underline text-left"
                      >
                        {row.floorName}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.aps}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.switches}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.gateways}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.poeDrawWatts} W
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.cat6Meters} m
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.fiberMeters} m
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {formatIdr(row.hardwareCost)}
                    </td>
                  </tr>
                ))}
                {filteredSummaries.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                      Tidak ada lantai yang sesuai dengan pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Referensi Lengkap Katalog Ruijie */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Referensi Katalog Perangkat Ruijie (Enterprise &amp; Reyee)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Daftar spesifikasi perangkat Ruijie yang tersedia di kanvas perencanaan
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'ap', label: 'Access Point' },
                  { id: 'bridge', label: 'Bridge PtP' },
                  { id: 'switch', label: 'Switch' },
                  { id: 'gateway', label: 'Gateway & Firewall' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCatalogCategory(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    catalogCategory === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">Seri</th>
                  <th className="py-2.5 px-4">Standar / Uplink</th>
                  <th className="py-2.5 px-4 text-right">TX Max (5G)</th>
                  <th className="py-2.5 px-4 text-right">Gain (5G)</th>
                  <th className="py-2.5 px-4 text-right">Tinggi Ideal / PoE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCatalog.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{m.id}</div>
                      <div className="text-[11px] text-slate-500">{m.notes}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{m.series}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {m.wifiStandard ? `${m.wifiStandard} · ` : ''}
                      {m.uplinkSpec}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.txPower5Dbm > 0 ? `${m.txPower5Dbm} dBm` : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.gain5Dbi > 0 ? `${m.gain5Dbi} dBi` : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {m.category === 'ap' || m.category === 'bridge'
                        ? `${m.defaultMountHeight}m · ${m.poeDrawWatts}W`
                        : `${m.ports}P · ${m.poeBudgetWatts}W`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
