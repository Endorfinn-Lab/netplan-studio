import React, { useMemo } from 'react';
import { getRuijieModel } from '../data/ruijieCatalog';
import type { FloorPlan, WifiBand } from '../types/floorplan';
import { calculateCableLengthMeters, estimateSignalAtPoint } from '../utils/geometry';

interface SimulationPanelProps {
  floor: FloorPlan;
  wifiBand: WifiBand;
  showHeatmap: boolean;
  showCoverage: boolean;
  onChangeBand: (band: WifiBand) => void;
  onToggleHeatmap: () => void;
  onToggleCoverage: () => void;
}

export const SimulationPanel: React.FC<SimulationPanelProps> = ({
  floor,
  wifiBand,
  showHeatmap,
  showCoverage,
  onChangeBand,
  onToggleHeatmap,
  onToggleCoverage,
}) => {
  const roomAudits = useMemo(() => {
    return floor.rooms
      .filter((r) => r.category !== 'corridor' && r.category !== 'lift')
      .map((room) => {
        const cx = room.x + room.width / 2;
        const cy = room.y + room.height / 2;
        const rssi = Math.round(
          estimateSignalAtPoint(cx, cy, floor.nodes, floor.walls, wifiBand)
        );
        let status: 'Kuat' | 'Baik' | 'Lemah' | 'Blank Spot' = 'Blank Spot';
        let colorClass = 'text-red-700';
        if (rssi >= -58) {
          status = 'Kuat';
          colorClass = 'text-emerald-700';
        } else if (rssi >= -68) {
          status = 'Baik';
          colorClass = 'text-lime-700';
        } else if (rssi >= -76) {
          status = 'Lemah';
          colorClass = 'text-amber-700';
        }
        return {
          id: room.id,
          label: room.label,
          area: (room.width * room.height).toFixed(1),
          rssi,
          status,
          colorClass,
        };
      });
  }, [floor.nodes, floor.rooms, floor.walls, wifiBand]);

  const switchAudits = useMemo(() => {
    const switches = floor.nodes.filter((n) => {
      const m = getRuijieModel(n.modelId);
      return m.category === 'switch' || m.category === 'gateway' || m.category === 'firewall';
    });

    return switches.map((sw) => {
      const swModel = getRuijieModel(sw.modelId);
      const connectedCables = floor.cables.filter(
        (c) => c.fromNodeId === sw.id || c.toNodeId === sw.id
      );
      const totalRun = connectedCables.reduce(
        (sum, cab) => sum + calculateCableLengthMeters(cab, floor.nodes).totalMeters,
        0
      );

      let poeDraw = 0;
      for (const cab of connectedCables) {
        const peerId = cab.fromNodeId === sw.id ? cab.toNodeId : cab.fromNodeId;
        const peer = floor.nodes.find((n) => n.id === peerId);
        if (peer) {
          const peerModel = getRuijieModel(peer.modelId);
          poeDraw += peer.poeDrawWatts ?? peerModel.poeDrawWatts;
        }
      }

      return {
        id: sw.id,
        label: sw.label,
        modelId: swModel.id,
        usedPorts: connectedCables.length,
        totalPorts: sw.ports || swModel.ports,
        poeDraw: Number(poeDraw.toFixed(1)),
        poeBudget: sw.poeBudgetWatts ?? swModel.poeBudgetWatts,
        totalRun: Number(totalRun.toFixed(1)),
      };
    });
  }, [floor.cables, floor.nodes]);

  return (
    <aside className="w-80 shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-y-auto p-4 space-y-5">
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-900">Frekuensi &amp; Visualisasi RF</h3>

        {/* 2.4 GHz vs 5 GHz Band Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeBand('5GHz')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              wifiBand === '5GHz'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            5 GHz (Kapasitas)
          </button>
          <button
            type="button"
            onClick={() => onChangeBand('2.4GHz')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              wifiBand === '2.4GHz'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            2.4 GHz (Jarak)
          </button>
        </div>

        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
          <span>Peta Panas Sinyal (RSSI 3D)</span>
          <input
            type="checkbox"
            checked={showHeatmap}
            onChange={onToggleHeatmap}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>
        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
          <span>Radius Efektif AP (-65 dBm)</span>
          <input
            type="checkbox"
            checked={showCoverage}
            onChange={onToggleCoverage}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        <div className="pt-1 grid grid-cols-2 gap-1.5 text-[11px] text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-500/40 border border-emerald-600/40" />
            <span>Kuat (&ge; -58 dBm)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-lime-500/40 border border-lime-600/40" />
            <span>Baik (-59..-68)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-500/40 border border-amber-600/40" />
            <span>Lemah (-69..-76)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-red-500/35 border border-red-600/40" />
            <span>Blank (&lt; -76)</span>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Kalkulasi RSSI memperhitungkan tinggi pemasangan AP (jarak 3D ke klien 1.2m), TX power,
          gain antena, serta jenis tembok.
        </p>
      </div>

      {/* Room Signal Audit */}
      <div className="pt-4 border-t border-slate-100 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-900">
            Audit Sinyal Ruangan ({wifiBand})
          </h4>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {roomAudits.length} ruang
          </span>
        </div>

        {roomAudits.length === 0 ? (
          <p className="text-xs text-slate-500">
            Tambahkan kotak ruangan pada denah untuk melihat estimasi kekuatan sinyal per ruang.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
            {roomAudits.map((room) => (
              <div
                key={room.id}
                className="px-3 py-2 flex items-center justify-between text-xs bg-white"
              >
                <div className="min-w-0 pr-2">
                  <div className="font-medium text-slate-800 truncate">{room.label}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {room.area} m²
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`font-semibold ${room.colorClass}`}>{room.status}</div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    {room.rssi} dBm
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Switch PoE Port & Wattage Budget */}
      <div className="pt-4 border-t border-slate-100 space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-900">
          Kapasitas Port &amp; Daya PoE Switch
        </h4>
        {switchAudits.length === 0 ? (
          <p className="text-xs text-slate-500">
            Belum ada Switch atau Gateway di {floor.name}.
          </p>
        ) : (
          <div className="space-y-2">
            {switchAudits.map((sw) => {
              const overBudget = sw.poeBudget > 0 && sw.poeDraw > sw.poeBudget;
              return (
                <div
                  key={sw.id}
                  className="p-2.5 border border-slate-200 rounded-md text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-medium text-slate-900">
                    <span className="truncate pr-2">{sw.label}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {sw.usedPorts}/{sw.totalPorts} port
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">{sw.modelId}</div>
                  {sw.poeBudget > 0 && (
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Beban Daya PoE</span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          overBudget ? 'text-red-700' : 'text-slate-800'
                        }`}
                      >
                        {sw.poeDraw}W / {sw.poeBudget}W
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Total tarikan kabel</span>
                    <span className="font-mono tabular-nums text-slate-700">{sw.totalRun} m</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
