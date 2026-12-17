import React, { useRef, useState } from 'react';
import { ImagePlus, Layers, RotateCw, Sparkles, Wand2, X } from 'lucide-react';
import { EXAMPLE_SKETCH_ASSETS } from '../data/sampleProject';
import type { FloorPlan, WifiBand } from '../types/floorplan';
import {
  type AnalyzedSketchPayload,
  autoPopulateNetworkFromGeometry,
  mapAnalyzedSketchToFloorElements,
} from '../utils/autoNetworkPlanner';

interface SketchAutomationModalProps {
  activeFloor: FloorPlan;
  wifiBand: WifiBand;
  onClose: () => void;
  onApplyToActiveFloor: (updater: (prev: FloorPlan) => FloorPlan) => void;
  onCreateNewFloor: (newFloor: FloorPlan) => void;
}

export const SketchAutomationModal: React.FC<SketchAutomationModalProps> = ({
  activeFloor,
  wifiBand,
  onClose,
  onApplyToActiveFloor,
  onCreateNewFloor,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imageUrl, setImageUrl] = useState<string>(
    activeFloor.underlay.imageUrl || EXAMPLE_SKETCH_ASSETS[0].url
  );
  const [imageName, setImageName] = useState<string>(
    activeFloor.underlay.imageName || EXAMPLE_SKETCH_ASSETS[0].label
  );
  const [rotation, setRotation] = useState<number>(
    activeFloor.underlay.imageUrl
      ? activeFloor.underlay.rotation
      : EXAMPLE_SKETCH_ASSETS[0].defaultRotation
  );
  const [regionFocus, setRegionFocus] = useState<'full' | 'top' | 'bottom'>('full');
  const [targetMode, setTargetMode] = useState<'replace_active' | 'merge_active' | 'new_floor'>(
    'replace_active'
  );
  const [newFloorName, setNewFloorName] = useState('Lantai Hasil Sketsa');
  const [autoPlaceNetwork, setAutoPlaceNetwork] = useState(true);
  const [keepUnderlayVisible, setKeepUnderlayVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setImageName(file.name);
        setRotation(0);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRunAutomation = async () => {
    if (!imageUrl) {
      setErrorMsg('Pilih atau unggah foto sketsa terlebih dahulu.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setResultMsg(null);

    try {
      const payload: Record<string, unknown> = {
        rotationDegrees: rotation,
        regionFocus,
        targetFloorHint: targetMode === 'new_floor' ? newFloorName : activeFloor.name,
        canvasWidthMeters: activeFloor.widthMeters,
        canvasHeightMeters: activeFloor.heightMeters,
      };
      if (imageUrl.startsWith('data:')) {
        payload.imageDataUrl = imageUrl;
      } else {
        payload.assetUrl = imageUrl;
      }

      const res = await fetch('/api/analyze-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let data: (AnalyzedSketchPayload & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as AnalyzedSketchPayload & { error?: string };
      } catch {
        data = null;
      }
      if (!res.ok || !data) {
        throw new Error(data?.error || 'Gagal memproses foto sketsa.');
      }

      const mapped = mapAnalyzedSketchToFloorElements(data, wifiBand);

      const applyOnFloor = (base: FloorPlan, replace: boolean): FloorPlan => {
        let updated: FloorPlan = {
          ...base,
          walls: replace ? mapped.walls : [...base.walls, ...mapped.walls],
          rooms: replace ? mapped.rooms : [...base.rooms, ...mapped.rooms],
          supportElements: replace
            ? mapped.supportElements
            : [...(base.supportElements || []), ...mapped.supportElements],
          nodes: replace ? mapped.nodes : [...base.nodes, ...mapped.nodes],
          cables: replace ? [] : base.cables,
          dimensions: replace ? mapped.dimensions : [...base.dimensions, ...mapped.dimensions],
          underlay: {
            ...base.underlay,
            imageUrl,
            imageName,
            rotation,
            visible: keepUnderlayVisible,
            opacity: 0.45,
            highContrast: true,
          },
        };

        if (autoPlaceNetwork) {
          const planned = autoPopulateNetworkFromGeometry(updated, wifiBand);
          updated = {
            ...updated,
            nodes: planned.nodes,
            cables: planned.cables,
          };
        }
        return updated;
      };

      if (targetMode === 'new_floor') {
        const blank: FloorPlan = {
          id: `floor-auto-${Date.now()}`,
          name: data.floorName || newFloorName || 'Lantai Otomasi',
          levelOrder: 99,
          widthMeters: activeFloor.widthMeters,
          heightMeters: activeFloor.heightMeters,
          gridSizeMeters: 0.5,
          walls: [],
          rooms: [],
          supportElements: [],
          nodes: [],
          cables: [],
          dimensions: [],
          labels: [],
          underlay: {
            imageUrl,
            imageName,
            visible: keepUnderlayVisible,
            opacity: 0.45,
            rotation,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            highContrast: true,
          },
        };
        const created = applyOnFloor(blank, true);
        onCreateNewFloor(created);
        setResultMsg(
          `Kanvas baru "${created.name}" dibuat: ${created.walls.length} dinding, ${created.rooms.length} ruangan, ${created.supportElements.length} elemen, ${created.nodes.length} perangkat Ruijie.`
        );
      } else {
        const replace = targetMode === 'replace_active';
        onApplyToActiveFloor((prev) => applyOnFloor(prev, replace));
        setResultMsg(
          `Berhasil mengekstrak ${mapped.walls.length} dinding, ${mapped.rooms.length} ruangan, ${mapped.supportElements.length} elemen pendukung, dan menyusun perangkat Ruijie.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses sketsa.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoNetworkOnly = () => {
    const planned = autoPopulateNetworkFromGeometry(activeFloor, wifiBand);
    onApplyToActiveFloor((prev) => ({
      ...prev,
      nodes: planned.nodes,
      cables: planned.cables,
    }));
    setResultMsg(planned.summary);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Otomasi Sketsa Foto ke Denah &amp; Jaringan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Konversi foto sketsa kertas menjadi dinding, ruangan, simbol pintu/lift, serta
              penempatan AP, Switch, dan kabel Ruijie otomatis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left: Photo Input & Preview */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50/40"
              >
                <ImagePlus className="w-4 h-4" />
                Unggah Foto Baru
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                title="Putar 90°"
              >
                <RotateCw className="w-3.5 h-3.5" />
                {rotation}°
              </button>
            </div>

            <select
              value={EXAMPLE_SKETCH_ASSETS.some((a) => a.url === imageUrl) ? imageUrl : ''}
              onChange={(e) => {
                const found = EXAMPLE_SKETCH_ASSETS.find((a) => a.url === e.target.value);
                if (found) {
                  setImageUrl(found.url);
                  setImageName(found.label);
                  setRotation(found.defaultRotation);
                }
              }}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
            >
              <option value="">-- Atau pilih foto contoh sketsa --</option>
              {EXAMPLE_SKETCH_ASSETS.map((a) => (
                <option key={a.id} value={a.url}>
                  {a.label}
                </option>
              ))}
            </select>

            {/* Preview Frame */}
            <div className="relative h-64 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center">
              {imageUrl ? (
                <>
                  <img
                    src={imageUrl}
                    alt={imageName}
                    className="max-h-full max-w-full object-contain transition-transform"
                    style={{ transform: `rotate(${rotation}deg)` }}
                  />
                  {regionFocus === 'top' && (
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-slate-900/45 pointer-events-none flex items-center justify-center text-[11px] text-white font-medium">
                      Bagian Bawah Diabaikan
                    </div>
                  )}
                  {regionFocus === 'bottom' && (
                    <div className="absolute inset-x-0 top-0 h-1/2 bg-slate-900/45 pointer-events-none flex items-center justify-center text-[11px] text-white font-medium">
                      Bagian Atas Diabaikan
                    </div>
                  )}
                </>
              ) : (
                <span className="text-xs text-slate-400">Belum ada gambar sketsa</span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 truncate">Sumber: {imageName}</div>
          </div>

          {/* Right: Automation Options */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Area Kertas yang Diproses
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'full', label: 'Seluruh Foto' },
                    { id: 'top', label: 'Bagian Atas' },
                    { id: 'bottom', label: 'Bagian Bawah' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRegionFocus(opt.id)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors ${
                      regionFocus === opt.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Pilih Bagian Atas/Bawah jika satu foto berisi 2 lantai dalam satu lembar kertas.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Tujuan Hasil Ekstraksi
              </label>
              <select
                value={targetMode}
                onChange={(e) =>
                  setTargetMode(
                    e.target.value as 'replace_active' | 'merge_active' | 'new_floor'
                  )
                }
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
              >
                <option value="replace_active">
                  Timpa denah pada lantai aktif ({activeFloor.name})
                </option>
                <option value="merge_active">
                  Tambahkan ke lantai aktif ({activeFloor.name})
                </option>
                <option value="new_floor">Buat tab kanvas lantai baru</option>
              </select>
              {targetMode === 'new_floor' && (
                <input
                  type="text"
                  value={newFloorName}
                  onChange={(e) => setNewFloorName(e.target.value)}
                  placeholder="Nama Lantai Baru"
                  className="mt-2 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                />
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPlaceNetwork}
                  onChange={(e) => setAutoPlaceNetwork(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  Otomatis tempatkan perangkat Ruijie (RG-RAP2260, RG-AP810-L, Switch PoE+, Gateway
                  &amp; jalur kabel) sesuai ruangan terdeteksi
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepUnderlayVisible}
                  onChange={(e) => setKeepUnderlayVisible(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Tampilkan foto sketsa sebagai latar transparan untuk koreksi</span>
              </label>
            </div>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRunAutomation}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Wand2 className="w-4 h-4" />
                {busy ? 'Memproses Foto Sketsa...' : 'Jalankan Otomasi Foto Sketsa'}
              </button>

              <button
                type="button"
                onClick={handleAutoNetworkOnly}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                Auto-Tempatkan AP &amp; Kabel dari Denah Saat Ini Saja
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                {errorMsg}
              </p>
            )}
            {resultMsg && (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md p-2.5">
                {resultMsg}
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>Hasil ekstraksi tetap dapat digeser dan diedit secara manual di kanvas</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 font-medium text-slate-700 hover:text-slate-900"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
