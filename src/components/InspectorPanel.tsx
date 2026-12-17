import React, { useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Move,
  Ruler,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { RUIJIE_MODELS, getRuijieModel } from '../data/ruijieCatalog';
import { createRuijieNode, EXAMPLE_SKETCH_ASSETS } from '../data/sampleProject';
import type {
  CableType,
  EditorTool,
  FloorPlan,
  RoomCategory,
  SelectedItemRef,
  SupportSymbolType,
  WallMaterial,
  WifiBand,
} from '../types/floorplan';
import { SUPPORT_CATALOG, WALL_MATERIALS } from '../types/floorplan';
import {
  calculateCableLengthMeters,
  computeEffectiveApRadiusMeters,
  distanceBetween,
  getWallMaterialSpec,
} from '../utils/geometry';
import {
  type AnalyzedSketchPayload,
  autoPopulateNetworkFromGeometry,
  mapAnalyzedSketchToFloorElements,
} from '../utils/autoNetworkPlanner';

interface InspectorPanelProps {
  floor: FloorPlan;
  selectedItem: SelectedItemRef | null;
  activeTool: EditorTool;
  wifiBand: WifiBand;
  activeWallMaterial: WallMaterial;
  activeSupportType: SupportSymbolType;
  activeRuijieModelId: string;
  onChangeTool: (tool: EditorTool) => void;
  onChangeWallMaterial: (mat: WallMaterial) => void;
  onChangeSupportType: (supportType: SupportSymbolType) => void;
  onChangeRuijieModel: (modelId: string) => void;
  onSelectItem: (item: SelectedItemRef | null) => void;
  onUpdateFloor: (updater: (prev: FloorPlan) => FloorPlan, recordHistory?: boolean) => void;
  onDeleteSelected: () => void;
  onOpenAutomationModal: () => void;
}

const ROOM_CATEGORIES: Array<{ value: RoomCategory; label: string }> = [
  { value: 'kamar', label: 'Kamar' },
  { value: 'aula', label: 'Aula' },
  { value: 'office', label: 'Office' },
  { value: 'server', label: 'Server' },
  { value: 'resepsionis', label: 'Resepsionis' },
  { value: 'lift', label: 'Lift' },
  { value: 'utility', label: 'Pantry / Gudang / Toilet' },
  { value: 'corridor', label: 'Koridor' },
  { value: 'custom', label: 'Kustom' },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  floor,
  selectedItem,
  activeTool,
  wifiBand,
  activeWallMaterial,
  activeSupportType,
  activeRuijieModelId,
  onChangeTool,
  onChangeWallMaterial,
  onChangeSupportType,
  onChangeRuijieModel,
  onUpdateFloor,
  onDeleteSelected,
  onOpenAutomationModal,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'properties' | 'sketch'>(
    selectedItem ? 'properties' : 'sketch'
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuccessMsg, setAiSuccessMsg] = useState<string | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);

  React.useEffect(() => {
    if (selectedItem) {
      setTab('properties');
    }
  }, [selectedItem]);

  const handleUploadSketch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) return;
      onUpdateFloor(
        (prev) => ({
          ...prev,
          underlay: {
            ...prev.underlay,
            imageUrl: result,
            imageName: file.name,
            visible: true,
            opacity: 0.72,
            rotation: 0,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
          },
        }),
        true
      );
      setTab('sketch');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const applyPresetSketch = (assetUrl: string, label: string, defaultRotation: number) => {
    onUpdateFloor(
      (prev) => ({
        ...prev,
        underlay: {
          ...prev.underlay,
          imageUrl: assetUrl,
          imageName: label,
          visible: true,
          opacity: 0.7,
          rotation: defaultRotation,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          highContrast: assetUrl.includes('be300107') || assetUrl.includes('62098c59'),
        },
      }),
      true
    );
  };

  const handleAnalyzeWithAi = async () => {
    if (!floor.underlay.imageUrl) {
      setAiError('Pilih atau unggah gambar sketsa kasar terlebih dahulu.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiSuccessMsg(null);

    try {
      const payload: Record<string, unknown> = {
        rotationDegrees: floor.underlay.rotation,
        targetFloorHint: floor.name,
        canvasWidthMeters: floor.widthMeters,
        canvasHeightMeters: floor.heightMeters,
      };
      if (floor.underlay.imageUrl.startsWith('data:')) {
        payload.imageDataUrl = floor.underlay.imageUrl;
      } else {
        payload.assetUrl = floor.underlay.imageUrl;
      }

      const res = await fetch('/api/analyze-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as AnalyzedSketchPayload & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menganalisis sketsa.');
      }

      const mapped = mapAnalyzedSketchToFloorElements(data, wifiBand);

      onUpdateFloor(
        (prev) => ({
          ...prev,
          walls: replaceExisting ? mapped.walls : [...prev.walls, ...mapped.walls],
          rooms: replaceExisting ? mapped.rooms : [...prev.rooms, ...mapped.rooms],
          supportElements: replaceExisting
            ? mapped.supportElements
            : [...(prev.supportElements || []), ...mapped.supportElements],
          nodes: replaceExisting ? mapped.nodes : [...prev.nodes, ...mapped.nodes],
          dimensions: replaceExisting
            ? mapped.dimensions
            : [...prev.dimensions, ...mapped.dimensions],
        }),
        true
      );

      setAiSuccessMsg(
        `Berhasil mengekstrak ${mapped.walls.length} dinding, ${mapped.rooms.length} ruangan, ${mapped.supportElements.length} elemen, dan ${mapped.nodes.length} perangkat Ruijie.`
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Terjadi kesalahan saat analisis.');
    } finally {
      setAiLoading(false);
    }
  };

  const selectedWall =
    selectedItem?.kind === 'wall' ? floor.walls.find((w) => w.id === selectedItem.id) : null;
  const selectedRoom =
    selectedItem?.kind === 'room' ? floor.rooms.find((r) => r.id === selectedItem.id) : null;
  const selectedSupport =
    selectedItem?.kind === 'support'
      ? (floor.supportElements || []).find((s) => s.id === selectedItem.id)
      : null;
  const selectedNode =
    selectedItem?.kind === 'node' ? floor.nodes.find((n) => n.id === selectedItem.id) : null;
  const selectedCable =
    selectedItem?.kind === 'cable' ? floor.cables.find((c) => c.id === selectedItem.id) : null;
  const selectedDim =
    selectedItem?.kind === 'dimension'
      ? floor.dimensions.find((d) => d.id === selectedItem.id)
      : null;
  const selectedText =
    selectedItem?.kind === 'text' ? floor.labels.find((l) => l.id === selectedItem.id) : null;

  const indoorApModels = RUIJIE_MODELS.filter(
    (m) => m.category === 'ap' && (m.mounting === 'Wall-Plate' || m.deviceType === 'AP810')
  );
  const ceilingOutdoorApModels = RUIJIE_MODELS.filter(
    (m) => m.category === 'ap' && m.deviceType === 'RAP2260'
  );
  const bridgeModels = RUIJIE_MODELS.filter((m) => m.category === 'bridge');
  const switchModels = RUIJIE_MODELS.filter((m) => m.category === 'switch');
  const gatewayModels = RUIJIE_MODELS.filter(
    (m) => m.category === 'gateway' || m.category === 'firewall'
  );

  const selectedNodeModel = selectedNode ? getRuijieModel(selectedNode.modelId) : null;
  const activeToolModel = getRuijieModel(activeRuijieModelId);

  const renderRuijieOptgroups = () => (
    <>
      <optgroup label="Indoor &amp; Wall-Plate AP">
        {indoorApModels.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id} — {m.wifiStandard}
          </option>
        ))}
      </optgroup>
      <optgroup label="Ceiling, Wi-Fi 7 &amp; Outdoor AP">
        {ceilingOutdoorApModels.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id} — {m.wifiStandard}
          </option>
        ))}
      </optgroup>
      <optgroup label="Wireless Bridge (PtP Antar Gedung)">
        {bridgeModels.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id} — {m.wifiStandard}
          </option>
        ))}
      </optgroup>
      <optgroup label="Switch (Unmanaged, Smart PoE, L2/L3, Core)">
        {switchModels.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id} ({m.ports}P / {m.poeBudgetWatts}W)
          </option>
        ))}
      </optgroup>
      <optgroup label="Cloud Gateway, Router &amp; Firewall">
        {gatewayModels.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id} ({m.ports}P)
          </option>
        ))}
      </optgroup>
    </>
  );

  return (
    <aside className="w-80 shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-hidden">
      {/* Segmented Switcher */}
      <div className="p-3 border-b border-slate-200">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('sketch')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'sketch'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sketsa &amp; Alat
          </button>
          <button
            type="button"
            onClick={() => setTab('properties')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'properties'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Properti Elemen
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'sketch' && (
          <>
            {/* Active Drawing Defaults (Material, Support Element, Ruijie Model) */}
            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Pengaturan Gambar &amp; Perangkat Aktif
              </h3>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Jenis Tembok Default (Tool Dinding)
                </label>
                <select
                  value={activeWallMaterial}
                  onChange={(e) => onChangeWallMaterial(e.target.value as WallMaterial)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                >
                  {Object.values(WALL_MATERIALS).map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.label} ({mat.attenuation5Db} dB @5GHz)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Elemen Pendukung Default (Tool Elemen)
                </label>
                <select
                  value={activeSupportType}
                  onChange={(e) => {
                    onChangeSupportType(e.target.value as SupportSymbolType);
                    onChangeTool('support');
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                >
                  {Object.values(SUPPORT_CATALOG).map((sup) => (
                    <option key={sup.type} value={sup.type}>
                      {sup.label} — {sup.defaultWidth}m × {sup.defaultHeight}m
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Tipe Ruijie Default ({RUIJIE_MODELS.length} SKU Lengkap)
                </label>
                <select
                  value={activeRuijieModelId}
                  onChange={(e) => {
                    const m = getRuijieModel(e.target.value);
                    onChangeRuijieModel(m.id);
                    if (m.category === 'switch') onChangeTool('switch');
                    else if (m.category === 'gateway' || m.category === 'firewall') {
                      onChangeTool('server');
                    } else if (m.deviceType === 'RAP2260') onChangeTool('rap2260');
                    else onChangeTool('ap810');
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                >
                  {renderRuijieOptgroups()}
                </select>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  {activeToolModel.notes}
                </p>
              </div>

              <div className="pt-1 grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={onOpenAutomationModal}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Otomasi Sketsa Foto...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const planned = autoPopulateNetworkFromGeometry(floor, wifiBand);
                    onUpdateFloor(
                      (prev) => ({ ...prev, nodes: planned.nodes, cables: planned.cables }),
                      true
                    );
                    setAiSuccessMsg(planned.summary);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-Tempatkan AP &amp; Kabel
                </button>
              </div>
            </div>

            {/* Floor Identity */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-900">Nama Lantai</label>
              <input
                type="text"
                value={floor.name}
                onChange={(e) =>
                  onUpdateFloor((prev) => ({ ...prev, name: e.target.value }), false)
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Upload / Choose Rough Sketch */}
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Gambar Kasar / Referensi</h3>
                {floor.underlay.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          underlay: { ...prev.underlay, visible: !prev.underlay.visible },
                        }),
                        false
                      )
                    }
                    className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                  >
                    {floor.underlay.visible ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" /> Tampilkan
                      </>
                    )}
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadSketch}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-lg text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50/40 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                Unggah Foto Sketsa / Denah Kasar
              </button>

              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Atau muat contoh gambar terlampir:
                </label>
                <select
                  value={floor.underlay.imageUrl || ''}
                  onChange={(e) => {
                    const found = EXAMPLE_SKETCH_ASSETS.find((a) => a.url === e.target.value);
                    if (found) {
                      applyPresetSketch(found.url, found.label, found.defaultRotation);
                    }
                  }}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Pilih gambar contoh --</option>
                  {EXAMPLE_SKETCH_ASSETS.map((asset) => (
                    <option key={asset.id} value={asset.url}>
                      {asset.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {floor.underlay.imageUrl && (
              <>
                <div className="pt-4 border-t border-slate-100 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Penyesuaian Kanvas Latar
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500 truncate max-w-[140px]">
                      {floor.underlay.imageName || 'Sketsa'}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Transparansi Latar</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(floor.underlay.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={floor.underlay.opacity}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            underlay: { ...prev.underlay, opacity: Number(e.target.value) },
                          }),
                          false
                        )
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Rotasi Gambar</span>
                      <span className="font-mono tabular-nums">{floor.underlay.rotation}°</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[0, 90, 180, -90].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() =>
                            onUpdateFloor(
                              (prev) => ({
                                ...prev,
                                underlay: { ...prev.underlay, rotation: deg },
                              }),
                              true
                            )
                          }
                          className={`py-1 text-[11px] font-mono rounded border transition-colors ${
                            floor.underlay.rotation === deg
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={floor.underlay.rotation}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            underlay: { ...prev.underlay, rotation: Number(e.target.value) },
                          }),
                          false
                        )
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Skala Gambar</span>
                      <span className="font-mono tabular-nums">
                        {floor.underlay.scale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.4}
                      step={0.02}
                      value={floor.underlay.scale}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            underlay: { ...prev.underlay, scale: Number(e.target.value) },
                          }),
                          false
                        )
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTool(activeTool === 'pan_underlay' ? 'select' : 'pan_underlay')
                      }
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors ${
                        activeTool === 'pan_underlay'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Move className="w-3.5 h-3.5" />
                      Geser Latar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTool(activeTool === 'calibrate' ? 'select' : 'calibrate')
                      }
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors ${
                        activeTool === 'calibrate'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      Kalibrasi (m)
                    </button>
                  </div>

                  <label className="flex items-center justify-between pt-1 cursor-pointer">
                    <span className="text-xs text-slate-700">Mode Kontras Sketsa Pena</span>
                    <input
                      type="checkbox"
                      checked={floor.underlay.highContrast}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            underlay: { ...prev.underlay, highContrast: e.target.checked },
                          }),
                          false
                        )
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                </div>

                {/* AI Sketch-to-Vector Conversion */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-blue-600" />
                    <h4 className="text-xs font-semibold text-slate-900">
                      Konversi Sketsa ke Denah Vektor
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Deteksi otomatis dinding, ruangan, dan titik perangkat dari gambar kasar menjadi
                    elemen yang dapat diedit di kanvas.
                  </p>

                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    Ganti elemen denah yang ada saat ini
                  </label>

                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleAnalyzeWithAi}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiLoading ? 'Menganalisis Sketsa...' : 'Ekstrak Denah dari Sketsa'}
                  </button>

                  {aiError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                      {aiError}
                    </p>
                  )}
                  {aiSuccessMsg && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md p-2.5">
                      {aiSuccessMsg}
                    </p>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {tab === 'properties' && (
          <>
            {!selectedItem && (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">Belum ada elemen dipilih</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Klik dinding, ruangan, perangkat Ruijie, kabel, atau garis ukuran pada kanvas
                  untuk mengubah propertinya.
                </p>
              </div>
            )}

            {selectedRoom && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">Properti Ruangan</h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Nama Ruangan</label>
                  <input
                    type="text"
                    value={selectedRoom.label}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          rooms: prev.rooms.map((r) =>
                            r.id === selectedRoom.id ? { ...r, label: e.target.value } : r
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Kategori Fungsi</label>
                  <select
                    value={selectedRoom.category}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          rooms: prev.rooms.map((r) =>
                            r.id === selectedRoom.id
                              ? { ...r, category: e.target.value as RoomCategory }
                              : r
                          ),
                        }),
                        true
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {ROOM_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Lebar (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={selectedRoom.width}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            rooms: prev.rooms.map((r) =>
                              r.id === selectedRoom.id
                                ? { ...r, width: Math.max(0.5, Number(e.target.value) || 1) }
                                : r
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Panjang (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={selectedRoom.height}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            rooms: prev.rooms.map((r) =>
                              r.id === selectedRoom.id
                                ? { ...r, height: Math.max(0.5, Number(e.target.value) || 1) }
                                : r
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex justify-between text-xs text-slate-500">
                  <span>Luas Area</span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {(selectedRoom.width * selectedRoom.height).toFixed(1)} m²
                  </span>
                </div>
              </div>
            )}

            {selectedNode && selectedNodeModel && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Properti Perangkat Ruijie
                  </h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Model Hardware Ruijie</label>
                  <select
                    value={selectedNode.modelId}
                    onChange={(e) => {
                      const nextModel = getRuijieModel(e.target.value);
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? {
                                  ...n,
                                  type: nextModel.deviceType,
                                  modelId: nextModel.id,
                                  label: nextModel.shortLabel,
                                  mountHeightMeters: nextModel.defaultMountHeight,
                                  txPowerDbm:
                                    wifiBand === '5GHz'
                                      ? nextModel.txPower5Dbm
                                      : nextModel.txPower24Dbm,
                                  antennaGainDbi:
                                    wifiBand === '5GHz' ? nextModel.gain5Dbi : nextModel.gain24Dbi,
                                  ports: nextModel.ports,
                                  poeDrawWatts: nextModel.poeDrawWatts,
                                  poeBudgetWatts: nextModel.poeBudgetWatts,
                                  manualRadiusOverride: false,
                                }
                              : n
                          ),
                        }),
                        true
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                  >
                    {renderRuijieOptgroups()}
                  </select>
                  <div className="mt-1.5 p-2 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600 space-y-0.5">
                    <div className="font-medium text-slate-800">{selectedNodeModel.name}</div>
                    <div>
                      {selectedNodeModel.series} · {selectedNodeModel.mounting}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {selectedNodeModel.uplinkSpec}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Label pada Denah</label>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, label: e.target.value } : n
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </div>

                {/* Tinggi Pemasangan AP / Perangkat */}
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Tinggi Pemasangan (dari lantai)</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {(selectedNode.mountHeightMeters ?? 2.8).toFixed(1)} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={12}
                    step={0.2}
                    value={selectedNode.mountHeightMeters ?? 2.8}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? { ...n, mountHeightMeters: Number(e.target.value) }
                              : n
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full accent-blue-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.8m (Wall)</span>
                    <span>3.0m (Plafon)</span>
                    <span>12m (Aula)</span>
                  </div>
                </div>

                {selectedNodeModel.category === 'ap' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>Daya Pancar TX Power</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900">
                          {selectedNode.txPowerDbm} dBm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={27}
                        step={1}
                        value={selectedNode.txPowerDbm}
                        onChange={(e) =>
                          onUpdateFloor(
                            (prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, txPowerDbm: Number(e.target.value) }
                                  : n
                              ),
                            }),
                            false
                          )
                        }
                        className="w-full accent-blue-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">
                          Gain Antena (dBi)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          step={0.2}
                          value={selectedNode.antennaGainDbi}
                          onChange={(e) =>
                            onUpdateFloor(
                              (prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        antennaGainDbi: Math.max(1, Number(e.target.value) || 2.5),
                                      }
                                    : n
                                ),
                              }),
                              true
                            )
                          }
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">
                          Konsumsi PoE
                        </label>
                        <div className="px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-700">
                          {selectedNode.poeDrawWatts ?? selectedNodeModel.poeDrawWatts} W
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Radius Efektif ({wifiBand})</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {computeEffectiveApRadiusMeters(selectedNode, wifiBand)} m
                        </span>
                      </div>
                      <label className="flex items-center justify-between pt-1 text-[11px] text-slate-600 cursor-pointer">
                        <span>Override radius visual manual</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedNode.manualRadiusOverride)}
                          onChange={(e) =>
                            onUpdateFloor(
                              (prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, manualRadiusOverride: e.target.checked }
                                    : n
                                ),
                              }),
                              true
                            )
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                      </label>
                      {selectedNode.manualRadiusOverride && (
                        <input
                          type="range"
                          min={3}
                          max={30}
                          step={0.5}
                          value={selectedNode.coverageRadius}
                          onChange={(e) =>
                            onUpdateFloor(
                              (prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, coverageRadius: Number(e.target.value) }
                                    : n
                                ),
                              }),
                              false
                            )
                          }
                          className="w-full accent-orange-600"
                        />
                      )}
                    </div>
                  </div>
                )}

                {selectedNodeModel.category !== 'ap' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Jumlah Port</label>
                      <input
                        type="number"
                        min={4}
                        max={52}
                        value={selectedNode.ports || selectedNodeModel.ports}
                        onChange={(e) =>
                          onUpdateFloor(
                            (prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, ports: Number(e.target.value) || 24 }
                                  : n
                              ),
                            }),
                            true
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">PoE Budget (W)</label>
                      <input
                        type="number"
                        min={0}
                        max={2000}
                        value={selectedNode.poeBudgetWatts ?? selectedNodeModel.poeBudgetWatts}
                        onChange={(e) =>
                          onUpdateFloor(
                            (prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, poeBudgetWatts: Number(e.target.value) || 0 }
                                  : n
                              ),
                            }),
                            true
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Catatan Teknis</label>
                  <textarea
                    rows={2}
                    value={selectedNode.notes || ''}
                    placeholder="Contoh: VLAN 20 Tamu, PoE Port 1-8..."
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, notes: e.target.value } : n
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            {selectedWall && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">Properti Dinding</h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>

                <div className="flex justify-between text-xs text-slate-500">
                  <span>Panjang Segmen</span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {distanceBetween(
                      selectedWall.x1,
                      selectedWall.y1,
                      selectedWall.x2,
                      selectedWall.y2
                    ).toFixed(2)}{' '}
                    m
                  </span>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Jenis Material Tembok</label>
                  <select
                    value={selectedWall.material || 'brick'}
                    onChange={(e) => {
                      const nextMat = e.target.value as WallMaterial;
                      const spec = WALL_MATERIALS[nextMat];
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          walls: prev.walls.map((w) =>
                            w.id === selectedWall.id
                              ? {
                                  ...w,
                                  material: nextMat,
                                  thickness: spec.defaultThickness,
                                  attenuationDb: spec.attenuation24Db,
                                  attenuation5Db: spec.attenuation5Db,
                                }
                              : w
                          ),
                        }),
                        true
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                  >
                    {Object.values(WALL_MATERIALS).map((mat) => (
                      <option key={mat.id} value={mat.id}>
                        {mat.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {getWallMaterialSpec(selectedWall).description}
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Ketebalan Dinding (m)
                  </label>
                  <input
                    type="number"
                    min={0.08}
                    max={0.8}
                    step={0.02}
                    value={selectedWall.thickness}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          walls: prev.walls.map((w) =>
                            w.id === selectedWall.id
                              ? { ...w, thickness: Number(e.target.value) || 0.25 }
                              : w
                          ),
                        }),
                        true
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Redaman 2.4 GHz (dB)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={35}
                      step={1}
                      value={selectedWall.attenuationDb}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            walls: prev.walls.map((w) =>
                              w.id === selectedWall.id
                                ? { ...w, attenuationDb: Number(e.target.value) || 0 }
                                : w
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Redaman 5 GHz (dB)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      step={1}
                      value={selectedWall.attenuation5Db ?? selectedWall.attenuationDb}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            walls: prev.walls.map((w) =>
                              w.id === selectedWall.id
                                ? { ...w, attenuation5Db: Number(e.target.value) || 0 }
                                : w
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                </div>
              </div>
            )}

            {selectedCable && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">Properti Jalur Kabel</h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>

                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md flex justify-between text-xs">
                  <span className="text-slate-600">Estimasi Panjang Total</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {calculateCableLengthMeters(selectedCable, floor.nodes).totalMeters} m
                  </span>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Jenis Kabel</label>
                  <select
                    value={selectedCable.cableType}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          cables: prev.cables.map((c) =>
                            c.id === selectedCable.id
                              ? { ...c, cableType: e.target.value as CableType }
                              : c
                          ),
                        }),
                        true
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="cat6">UTP Cat6 (PoE+)</option>
                    <option value="fiber">Fiber Optic Uplink</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Pola Jalur</label>
                  <select
                    value={selectedCable.routeMode}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          cables: prev.cables.map((c) =>
                            c.id === selectedCable.id
                              ? {
                                  ...c,
                                  routeMode: e.target.value as 'orthogonal' | 'direct',
                                }
                              : c
                          ),
                        }),
                        true
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="orthogonal">Mengikuti Plafon (90°)</option>
                    <option value="direct">Garis Lurus</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Cadangan Riser / Plafon (m)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={selectedCable.verticalDropMeters}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          cables: prev.cables.map((c) =>
                            c.id === selectedCable.id
                              ? { ...c, verticalDropMeters: Number(e.target.value) || 0 }
                              : c
                          ),
                        }),
                        true
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            {selectedDim && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">Properti Garis Ukuran</h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Teks Skala</label>
                  <input
                    type="text"
                    value={selectedDim.label || ''}
                    placeholder="Contoh: 20m"
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          dimensions: prev.dimensions.map((d) =>
                            d.id === selectedDim.id ? { ...d, label: e.target.value } : d
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            {selectedText && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">Properti Label Teks</h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Isi Teks</label>
                  <input
                    type="text"
                    value={selectedText.text}
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          labels: prev.labels.map((l) =>
                            l.id === selectedText.id ? { ...l, text: e.target.value } : l
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}
            {selectedSupport && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Properti Elemen Pendukung
                  </h3>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Jenis Simbol</label>
                  <select
                    value={selectedSupport.type}
                    onChange={(e) => {
                      const nextType = e.target.value as SupportSymbolType;
                      const spec = SUPPORT_CATALOG[nextType];
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          supportElements: (prev.supportElements || []).map((s) =>
                            s.id === selectedSupport.id
                              ? {
                                  ...s,
                                  type: nextType,
                                  width: spec.defaultWidth,
                                  height: spec.defaultHeight,
                                  label: spec.defaultLabel,
                                }
                              : s
                          ),
                        }),
                        true
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                  >
                    {Object.values(SUPPORT_CATALOG).map((sup) => (
                      <option key={sup.type} value={sup.type}>
                        {sup.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Label Keterangan</label>
                  <input
                    type="text"
                    value={selectedSupport.label || ''}
                    placeholder="Kosongkan jika tanpa teks"
                    onChange={(e) =>
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          supportElements: (prev.supportElements || []).map((s) =>
                            s.id === selectedSupport.id ? { ...s, label: e.target.value } : s
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Rotasi Simbol</span>
                    <span className="font-mono tabular-nums">{selectedSupport.rotation || 0}°</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() =>
                          onUpdateFloor(
                            (prev) => ({
                              ...prev,
                              supportElements: (prev.supportElements || []).map((s) =>
                                s.id === selectedSupport.id ? { ...s, rotation: deg } : s
                              ),
                            }),
                            true
                          )
                        }
                        className={`py-1 text-[11px] font-mono rounded border transition-colors ${
                          (selectedSupport.rotation || 0) === deg
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Lebar (m)</label>
                    <input
                      type="number"
                      step="0.2"
                      min="0.3"
                      value={selectedSupport.width}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            supportElements: (prev.supportElements || []).map((s) =>
                              s.id === selectedSupport.id
                                ? { ...s, width: Math.max(0.3, Number(e.target.value) || 1) }
                                : s
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Tinggi / Tebal (m)</label>
                    <input
                      type="number"
                      step="0.2"
                      min="0.2"
                      value={selectedSupport.height}
                      onChange={(e) =>
                        onUpdateFloor(
                          (prev) => ({
                            ...prev,
                            supportElements: (prev.supportElements || []).map((s) =>
                              s.id === selectedSupport.id
                                ? { ...s, height: Math.max(0.2, Number(e.target.value) || 1) }
                                : s
                            ),
                          }),
                          true
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Floor Dimensions Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
        <span>Ukuran Kanvas</span>
        <span className="font-mono tabular-nums text-slate-900">
          {floor.widthMeters}m × {floor.heightMeters}m
        </span>
      </div>
    </aside>
  );
};
