import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Building2, FilePlus2, Layers, Replace, Trash2, X } from 'lucide-react';
import {
  cloneFloorAsTemplate,
  createDefaultProject,
  createFloor1,
  createSketchDemoFloor,
  createUpperFloor,
  normalizeProject,
} from '../data/sampleProject';
import type { FloorPlan, NetworkProject } from '../types/floorplan';

const CUSTOM_TEMPLATES_KEY = 'netplan_studio_custom_templates_v1';

interface SavedCustomTemplate {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  floor: FloorPlan;
}

interface BuiltInFloorTemplate {
  id: string;
  title: string;
  subtitle: string;
  previewUrl: string;
  previewRotation: number;
  buildFloor: () => FloorPlan;
}

interface TemplateModalProps {
  activeFloor: FloorPlan;
  onClose: () => void;
  onAddFloor: (newFloor: FloorPlan) => void;
  onReplaceActiveFloor: (templateFloor: FloorPlan) => void;
  onLoadProjectTemplate: (project: NetworkProject) => void;
}

function loadCustomTemplates(): SavedCustomTemplate[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedCustomTemplate[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomTemplates(items: SavedCustomTemplate[]) {
  try {
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota
  }
}

export const TemplateModal: React.FC<TemplateModalProps> = ({
  activeFloor,
  onClose,
  onAddFloor,
  onReplaceActiveFloor,
  onLoadProjectTemplate,
}) => {
  const [customTemplates, setCustomTemplates] = useState<SavedCustomTemplate[]>(loadCustomTemplates);
  const [saveName, setSaveName] = useState(`${activeFloor.name} (Template)`);
  const [saveDesc, setSaveDesc] = useState('Template denah kustom hasil modifikasi');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const builtInTemplates: BuiltInFloorTemplate[] = useMemo(
    () => [
      {
        id: 'tpl-lt1',
        title: 'Template Lantai 1 (Aula, Office, Server & Resepsionis)',
        subtitle:
          'Denah dasar lengkap dengan ruang Server, Office, 3 Aula, Resepsionis, Lift, MDF Rack, 4 AP810, 7 RAP2260, Switch & Core EG3230.',
        previewUrl: '/assets/aistudio/image_fcef9bd8.png',
        previewRotation: 180,
        buildFloor: createFloor1,
      },
      {
        id: 'tpl-lt3',
        title: 'Template Lantai Kamar + Switch PoE (Model Lantai 3)',
        subtitle:
          'Denah tipikal 8 sayap Kamar, Koridor, Lift, 8 AP810, 2 RAP2260, serta 1 Switch PoE+ distribusi lantai.',
        previewUrl: '/assets/aistudio/image_cbee0440.png',
        previewRotation: 180,
        buildFloor: () => createUpperFloor(3),
      },
      {
        id: 'tpl-lt24',
        title: 'Template Lantai Kamar Tipikal (Model Lantai 2 / 4)',
        subtitle:
          'Denah tipikal 8 sayap Kamar, Koridor, Lift, 8 AP810 & 2 RAP2260 (uplink ke Switch PoE lantai distribusi).',
        previewUrl: '/assets/aistudio/image_e869db45.png',
        previewRotation: 180,
        buildFloor: () => createUpperFloor(2),
      },
      {
        id: 'tpl-sketch-12',
        title: 'Template Kanvas Jiplak Sketsa Kertas (Lt 1 & 2)',
        subtitle:
          'Kanvas kosong dengan latar foto sketsa pena Lantai 1 & 2 terkalibrasi siap untuk jiplak manual atau ekstraksi AI.',
        previewUrl: '/assets/aistudio/image_be300107.png',
        previewRotation: -90,
        buildFloor: () => createSketchDemoFloor('lt12'),
      },
      {
        id: 'tpl-sketch-34',
        title: 'Template Kanvas Jiplak Sketsa Kertas (Lt 3 & 4)',
        subtitle:
          'Kanvas kosong dengan latar foto sketsa pena Lantai 3 & 4 terkalibrasi siap untuk jiplak manual atau ekstraksi AI.',
        previewUrl: '/assets/aistudio/image_62098c59.png',
        previewRotation: -90,
        buildFloor: () => createSketchDemoFloor('lt34'),
      },
    ],
    []
  );

  const handleSaveActiveAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = saveName.trim() || `${activeFloor.name} (Template)`;
    const snapshot = cloneFloorAsTemplate(activeFloor, { name: cleanName });
    const entry: SavedCustomTemplate = {
      id: `custom-tpl-${Date.now()}`,
      name: cleanName,
      description:
        saveDesc.trim() ||
        `${snapshot.walls.length} dinding · ${snapshot.rooms.length} ruang · ${snapshot.nodes.length} perangkat`,
      createdAt: new Date().toISOString(),
      floor: snapshot,
    };
    const next = [entry, ...customTemplates];
    setCustomTemplates(next);
    saveCustomTemplates(next);
    setShowSaveForm(false);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const next = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(next);
    saveCustomTemplates(next);
  };

  const applyFloorTemplate = (source: FloorPlan, mode: 'add' | 'replace') => {
    if (mode === 'add') {
      const cloned = cloneFloorAsTemplate(source, { name: source.name });
      onAddFloor(cloned);
    } else {
      const cloned = cloneFloorAsTemplate(source, {
        name: activeFloor.name,
        levelOrder: activeFloor.levelOrder,
        preserveId: activeFloor.id,
      });
      onReplaceActiveFloor(cloned);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              Galeri Template Denah &amp; Proyek
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Gunakan contoh denah gedung 4 lantai &amp; sketsa kertas sebagai template yang dapat
              langsung dimodifikasi atau disimpan ulang.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSaveForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Simpan Lantai Aktif Sebagai Template
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {showSaveForm && (
            <form
              onSubmit={handleSaveActiveAsTemplate}
              className="p-4 bg-blue-50/60 border border-blue-200 rounded-lg space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900">
                  Simpan &ldquo;{activeFloor.name}&rdquo; ke Template Kustom
                </h4>
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Batal
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Nama Template</label>
                  <input
                    type="text"
                    required
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Catatan Singkat</label>
                  <input
                    type="text"
                    value={saveDesc}
                    onChange={(e) => setSaveDesc(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700"
                >
                  Simpan Template
                </button>
              </div>
            </form>
          )}

          {/* Full Multi-Floor Project Template */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900">Template Proyek Gedung Penuh</h4>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Template Proyek Gedung Asrama &amp; Kantor (4 Lantai Lengkap)
                </div>
                <p className="text-xs text-slate-600">
                  Memuat proyek lengkap Lantai 1 hingga Lantai 4 (total 40 AP Ruijie, 2 Switch PoE+
                  ES226GC-P, 1 Core Gateway EG3230, beserta struktur dinding &amp; jalur kabel).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLoadProjectTemplate(normalizeProject(createDefaultProject()));
                  onClose();
                }}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Muat Proyek 4 Lantai
              </button>
            </div>
          </div>

          {/* Custom Saved Floor Templates */}
          {customTemplates.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900">
                Template Kustom Anda ({customTemplates.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {customTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3.5 border border-slate-200 rounded-lg bg-white flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{tpl.name}</div>
                        <p className="text-xs text-slate-500 mt-0.5">{tpl.description}</p>
                        <div className="text-[11px] font-mono text-slate-500 mt-1.5 tabular-nums">
                          {tpl.floor.walls.length} dinding · {tpl.floor.rooms.length} ruang ·{' '}
                          {tpl.floor.nodes.length} perangkat
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomTemplate(tpl.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        title="Hapus Template Kustom"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => applyFloorTemplate(tpl.floor, 'add')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Tambah Lantai Baru
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFloorTemplate(tpl.floor, 'replace')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50"
                      >
                        <Replace className="w-3.5 h-3.5" />
                        Timpa {activeFloor.name}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Built-in Reference Templates */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900">
              Template Contoh Denah &amp; Sketsa Bawaan
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {builtInTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="border border-slate-200 rounded-lg bg-white overflow-hidden flex flex-col"
                >
                  <div className="h-32 bg-slate-100 border-b border-slate-200 overflow-hidden flex items-center justify-center p-2">
                    <img
                      src={tpl.previewUrl}
                      alt={tpl.title}
                      className="max-h-full max-w-full object-contain"
                      style={{ transform: `rotate(${tpl.previewRotation}deg)` }}
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{tpl.title}</div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {tpl.subtitle}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => applyFloorTemplate(tpl.buildFloor(), 'add')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Tambah Lantai Baru
                      </button>
                      <button
                        type="button"
                        onClick={() => applyFloorTemplate(tpl.buildFloor(), 'replace')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50"
                      >
                        <Replace className="w-3.5 h-3.5" />
                        Timpa {activeFloor.name}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>Semua template dapat diedit bebas di kanvas dan disimpan sebagai JSON/kustom</span>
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
