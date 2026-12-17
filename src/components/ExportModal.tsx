import React, { useRef, useState } from 'react';
import { Download, FileCode2, FileImage, FileJson, RotateCcw, Upload, X } from 'lucide-react';
import { normalizeProject } from '../data/sampleProject';
import type { FloorPlan, NetworkProject, WifiBand } from '../types/floorplan';
import { buildCleanFloorplanSvg, downloadTextFile, exportSvgAsPng } from '../utils/geometry';

interface ExportModalProps {
  project: NetworkProject;
  activeFloor: FloorPlan;
  wifiBand: WifiBand;
  onClose: () => void;
  onImportProject: (proj: NetworkProject) => void;
  onResetDefault: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  activeFloor,
  wifiBand,
  onClose,
  onImportProject,
  onResetDefault,
}) => {
  const [includeCables, setIncludeCables] = useState(true);
  const [includeCoverage, setIncludeCoverage] = useState(false);
  const [includeHeatmap, setIncludeHeatmap] = useState(false);
  const [includeGrid, setIncludeGrid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const safeSlug = activeFloor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const handleDownloadSvg = () => {
    setExportError(null);
    const svg = buildCleanFloorplanSvg(activeFloor, {
      includeCables,
      includeCoverage,
      includeHeatmap,
      includeGrid,
      band: wifiBand,
    });
    downloadTextFile(`${safeSlug}-denah.svg`, svg, 'image/svg+xml;charset=utf-8');
  };

  const handleDownloadPng = async () => {
    setExportError(null);
    setBusy(true);
    try {
      const svg = buildCleanFloorplanSvg(activeFloor, {
        includeCables,
        includeCoverage,
        includeHeatmap,
        includeGrid,
        band: wifiBand,
      });
      await exportSvgAsPng(`${safeSlug}-denah.png`, svg);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal mengekspor PNG.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadProjectJson = () => {
    downloadTextFile(
      `${project.buildingCode || 'netplan-project'}.json`,
      JSON.stringify(project, null, 2),
      'application/json'
    );
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as NetworkProject;
        if (!parsed.floors || !Array.isArray(parsed.floors) || parsed.floors.length === 0) {
          throw new Error('Struktur file JSON proyek tidak valid.');
        }
        onImportProject(normalizeProject(parsed));
        onClose();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Gagal membaca file JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Ekspor &amp; Manajemen Proyek
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-slate-900">
              Ekspor Denah Bersih ({activeFloor.name})
            </h4>

            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCables}
                  onChange={(e) => setIncludeCables(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Sertakan jalur kabel (UTP &amp; Fiber)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCoverage}
                  onChange={(e) => setIncludeCoverage(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Sertakan lingkaran radius Wi-Fi AP ({wifiBand})
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHeatmap}
                  onChange={(e) => setIncludeHeatmap(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Sertakan peta panas sinyal RSSI ({wifiBand})
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGrid}
                  onChange={(e) => setIncludeGrid(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Sertakan grid skala meter
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPng}
                className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <FileImage className="w-4 h-4" />
                {busy ? 'Memproses...' : 'Unduh PNG'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <FileCode2 className="w-4 h-4" />
                Unduh SVG Vektor
              </button>
            </div>

            {exportError && <p className="text-xs text-red-600">{exportError}</p>}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900">Cadangan Data Proyek (JSON)</h4>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadProjectJson}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <FileJson className="w-3.5 h-3.5" />
                Simpan JSON
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Buka JSON
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            {importError && <p className="text-xs text-red-600">{importError}</p>}

            <button
              type="button"
              onClick={() => {
                onResetDefault();
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kembalikan ke Proyek Contoh 4 Lantai
            </button>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Tersimpan otomatis di browser
          </span>
          <button
            type="button"
            onClick={onClose}
            className="font-medium text-slate-700 hover:text-slate-900"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
