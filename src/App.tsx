import React, { useCallback, useEffect, useState } from 'react';
import {
  Cable,
  Copy,
  DoorOpen,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  Image as ImageIcon,
  Layers,
  Minus,
  MousePointer2,
  Network,
  Plus,
  Radio,
  Redo2,
  Router,
  Ruler,
  Server,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Wifi,
} from 'lucide-react';
import { BomOverview } from './components/BomOverview';
import { ExportModal } from './components/ExportModal';
import { FloorplanCanvas } from './components/FloorplanCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { SimulationPanel } from './components/SimulationPanel';
import { SketchAutomationModal } from './components/SketchAutomationModal';
import { TemplateModal } from './components/TemplateModal';
import {
  createDefaultProject,
  createSketchDemoFloor,
  normalizeProject,
} from './data/sampleProject';
import type {
  EditorTool,
  FloorPlan,
  NetworkProject,
  SelectedItemRef,
  SupportSymbolType,
  WallMaterial,
  WifiBand,
  WorkspaceTab,
} from './types/floorplan';

const STORAGE_KEY = 'netplan_studio_project_v1';

function loadInitialProject(): NetworkProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NetworkProject;
      if (parsed && Array.isArray(parsed.floors) && parsed.floors.length > 0) {
        return normalizeProject(parsed);
      }
    }
  } catch {
    // ignore invalid storage
  }
  return createDefaultProject();
}

function createBlankFloor(name: string, levelOrder: number): FloorPlan {
  return {
    id: `floor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    levelOrder,
    widthMeters: 42,
    heightMeters: 54,
    gridSizeMeters: 0.5,
    walls: [],
    rooms: [],
    supportElements: [],
    nodes: [],
    cables: [],
    dimensions: [],
    labels: [],
    underlay: {
      imageUrl: null,
      visible: true,
      opacity: 0.7,
      rotation: 0,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      highContrast: false,
    },
  };
}

const TOOL_BUTTONS: Array<{
  id: EditorTool;
  label: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentDot?: string;
}> = [
  { id: 'select', label: 'Pilih', shortcut: 'V', icon: MousePointer2 },
  { id: 'wall', label: 'Dinding', shortcut: 'W', icon: Minus },
  { id: 'room', label: 'Ruang', shortcut: 'R', icon: Square },
  { id: 'support', label: 'Elemen', icon: DoorOpen },
  { id: 'ap810', label: 'Indoor AP', icon: Wifi, accentDot: '#DC2626' },
  { id: 'rap2260', label: 'Ceiling AP', icon: Radio, accentDot: '#EA580C' },
  { id: 'switch', label: 'Switch PoE', icon: Network, accentDot: '#2563EB' },
  { id: 'server', label: 'Gateway', icon: Server, accentDot: '#0F172A' },
  { id: 'cable', label: 'Kabel', shortcut: 'C', icon: Cable },
  { id: 'dimension', label: 'Skala', icon: Ruler },
  { id: 'text', label: 'Teks', icon: Type },
  { id: 'erase', label: 'Hapus', shortcut: 'E', icon: Eraser },
];

export default function App() {
  const [project, setProject] = useState<NetworkProject>(loadInitialProject);
  const [historyPast, setHistoryPast] = useState<NetworkProject[]>([]);
  const [historyFuture, setHistoryFuture] = useState<NetworkProject[]>([]);

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('editor');
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeWallMaterial, setActiveWallMaterial] = useState<WallMaterial>('brick');
  const [activeSupportType, setActiveSupportType] = useState<SupportSymbolType>('door');
  const [activeRuijieModelId, setActiveRuijieModelId] = useState<string>('RG-AP810-L');
  const [wifiBand, setWifiBand] = useState<WifiBand>('5GHz');
  const [selectedItem, setSelectedItem] = useState<SelectedItemRef | null>(null);

  const [snapEnabled, setSnapEnabled] = useState(true);
  const [orthoEnabled, setOrthoEnabled] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showCables, setShowCables] = useState(false);
  const [showCoverage, setShowCoverage] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showAutomationModal, setShowAutomationModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  const activeFloor =
    project.floors.find((f) => f.id === project.activeFloorId) || project.floors[0];

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // ignore storage quota errors
    }
  }, [project]);

  const updateProjectWithHistory = useCallback(
    (updater: (prev: NetworkProject) => NetworkProject, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-24), prev]);
          setHistoryFuture([]);
        }
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const handleUpdateActiveFloor = useCallback(
    (updater: (prev: FloorPlan) => FloorPlan, recordHistory = true) => {
      updateProjectWithHistory(
        (prev) => ({
          ...prev,
          floors: prev.floors.map((f) => (f.id === activeFloor.id ? updater(f) : f)),
        }),
        recordHistory
      );
    },
    [activeFloor.id, updateProjectWithHistory]
  );

  const handleCommitPreDragSnapshot = useCallback(
    (preDragFloor: FloorPlan) => {
      setProject((current) => {
        const snapshotProject: NetworkProject = {
          ...current,
          floors: current.floors.map((f) => (f.id === preDragFloor.id ? preDragFloor : f)),
        };
        setHistoryPast((past) => [...past.slice(-24), snapshotProject]);
        setHistoryFuture([]);
        return current;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [project, ...f]);
    setProject(previous);
    setSelectedItem(null);
  }, [historyPast, project]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p, project]);
    setProject(next);
    setSelectedItem(null);
  }, [historyFuture, project]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedItem) return;
    handleUpdateActiveFloor((prev) => {
      if (selectedItem.kind === 'wall') {
        return { ...prev, walls: prev.walls.filter((w) => w.id !== selectedItem.id) };
      }
      if (selectedItem.kind === 'room') {
        return { ...prev, rooms: prev.rooms.filter((r) => r.id !== selectedItem.id) };
      }
      if (selectedItem.kind === 'support') {
        return {
          ...prev,
          supportElements: (prev.supportElements || []).filter((s) => s.id !== selectedItem.id),
        };
      }
      if (selectedItem.kind === 'node') {
        return {
          ...prev,
          nodes: prev.nodes.filter((n) => n.id !== selectedItem.id),
          cables: prev.cables.filter(
            (c) => c.fromNodeId !== selectedItem.id && c.toNodeId !== selectedItem.id
          ),
        };
      }
      if (selectedItem.kind === 'cable') {
        return { ...prev, cables: prev.cables.filter((c) => c.id !== selectedItem.id) };
      }
      if (selectedItem.kind === 'dimension') {
        return { ...prev, dimensions: prev.dimensions.filter((d) => d.id !== selectedItem.id) };
      }
      if (selectedItem.kind === 'text') {
        return { ...prev, labels: prev.labels.filter((l) => l.id !== selectedItem.id) };
      }
      return prev;
    }, true);
    setSelectedItem(null);
  }, [handleUpdateActiveFloor, selectedItem]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedItem) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') setActiveTool('select');
      else if (key === 'w') setActiveTool('wall');
      else if (key === 'r') setActiveTool('room');
      else if (key === 'c') setActiveTool('cable');
      else if (key === 'e') setActiveTool('erase');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleRedo, handleUndo, selectedItem]);

  const handleSelectTab = (tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
  };

  const handleAddBlankFloor = () => {
    const nextNum = project.floors.length + 1;
    const newFloor = createBlankFloor(`Lantai ${nextNum}`, nextNum);
    updateProjectWithHistory((prev) => ({
      ...prev,
      activeFloorId: newFloor.id,
      floors: [...prev.floors, newFloor],
    }));
    setSelectedItem(null);
  };

  const handleAddSketchDemoFloor = () => {
    const sketchFloor = createSketchDemoFloor();
    updateProjectWithHistory((prev) => ({
      ...prev,
      activeFloorId: sketchFloor.id,
      floors: [...prev.floors, sketchFloor],
    }));
    setSelectedItem(null);
    setWorkspaceTab('editor');
  };

  const handleDuplicateActiveFloor = () => {
    const stamp = Date.now();
    const idMap = new Map<string, string>();
    const clonedNodes = activeFloor.nodes.map((n, i) => {
      const nextId = `dup-n-${stamp}-${i}`;
      idMap.set(n.id, nextId);
      return { ...n, id: nextId };
    });

    const clonedFloor: FloorPlan = {
      ...activeFloor,
      id: `floor-${stamp}`,
      name: `${activeFloor.name} (Salinan)`,
      levelOrder: project.floors.length + 1,
      walls: activeFloor.walls.map((w, i) => ({ ...w, id: `dup-w-${stamp}-${i}` })),
      rooms: activeFloor.rooms.map((r, i) => ({ ...r, id: `dup-r-${stamp}-${i}` })),
      supportElements: (activeFloor.supportElements || []).map((s, i) => ({
        ...s,
        id: `dup-s-${stamp}-${i}`,
      })),
      nodes: clonedNodes,
      cables: activeFloor.cables.map((c, i) => ({
        ...c,
        id: `dup-c-${stamp}-${i}`,
        fromNodeId: idMap.get(c.fromNodeId) || c.fromNodeId,
        toNodeId: idMap.get(c.toNodeId) || c.toNodeId,
      })),
      dimensions: activeFloor.dimensions.map((d, i) => ({ ...d, id: `dup-d-${stamp}-${i}` })),
      labels: activeFloor.labels.map((l, i) => ({ ...l, id: `dup-l-${stamp}-${i}` })),
    };

    updateProjectWithHistory((prev) => ({
      ...prev,
      activeFloorId: clonedFloor.id,
      floors: [...prev.floors, clonedFloor],
    }));
    setSelectedItem(null);
  };

  const handleDeleteActiveFloor = () => {
    updateProjectWithHistory((prev) => {
      const remaining = prev.floors.filter((f) => f.id !== activeFloor.id);
      if (remaining.length === 0) {
        const untitledFloor = createBlankFloor('untitled', 1);
        return {
          ...prev,
          activeFloorId: untitledFloor.id,
          floors: [untitledFloor],
        };
      }
      return {
        ...prev,
        activeFloorId: remaining[0].id,
        floors: remaining,
      };
    });
    setSelectedItem(null);
  };

  const handleDeleteAllFloors = () => {
    const untitledFloor = createBlankFloor('untitled', 1);
    updateProjectWithHistory((prev) => ({
      ...prev,
      activeFloorId: untitledFloor.id,
      floors: [untitledFloor],
    }));
    setSelectedItem(null);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Top Navigation Bar */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleSelectTab('editor');
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <Router className="w-4 h-4 text-blue-600" />
          NetPlan Studio
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => handleSelectTab('editor')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              workspaceTab === 'editor'
                ? 'text-slate-900 border-blue-600'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Editor Denah
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('simulation')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              workspaceTab === 'simulation'
                ? 'text-slate-900 border-blue-600'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Simulasi &amp; Kabel
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('bom')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              workspaceTab === 'bom'
                ? 'text-slate-900 border-blue-600'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Rekap Perangkat
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Ekspor Denah
          </button>
        </div>
      </header>

      {/* Main Content Body */}
      {workspaceTab === 'bom' ? (
        <BomOverview
          project={project}
          onJumpToFloor={(floorId) => {
            setProject((prev) => ({ ...prev, activeFloorId: floorId }));
            setWorkspaceTab('editor');
          }}
        />
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Workspace Floor & History Bar */}
          <div className="h-11 shrink-0 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
              {project.floors.map((f) => {
                const isActive = f.id === activeFloor.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setProject((prev) => ({ ...prev, activeFloorId: f.id }));
                      setSelectedItem(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {f.name}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleAddBlankFloor}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                title="Tambah Lantai Kosong"
              >
                <Plus className="w-3.5 h-3.5" />
                Kanvas Baru
              </button>

              <button
                type="button"
                onClick={handleAddSketchDemoFloor}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 font-medium"
                title="Buka kanvas kosong dengan contoh sketsa kertas untuk latihan jiplak / AI"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Jiplak Sketsa Contoh
              </button>

              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 font-medium"
                title="Gunakan contoh denah & sketsa sebagai template atau simpan lantai aktif"
              >
                <Layers className="w-3.5 h-3.5" />
                Template
              </button>

              <button
                type="button"
                onClick={() => setShowAutomationModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0 font-medium"
                title="Otomatis ubah foto sketsa kertas menjadi denah vektor & penempatan Ruijie"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Otomasi Sketsa Foto
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeFloor.underlay.imageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateActiveFloor(
                      (prev) => ({
                        ...prev,
                        underlay: { ...prev.underlay, visible: !prev.underlay.visible },
                      }),
                      false
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                    activeFloor.underlay.visible
                      ? 'bg-amber-50 border-amber-200 text-amber-800 font-medium'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {activeFloor.underlay.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <ImageIcon className="w-3.5 h-3.5" />
                  Sketsa Latar
                </button>
              )}

              <button
                type="button"
                onClick={() => setOrthoEnabled((v) => !v)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
                  orthoEnabled
                    ? 'bg-slate-100 border-slate-300 text-slate-900 font-medium'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
                title="Kunci garis lurus 90° saat menggambar dinding"
              >
                Ortho 90°
              </button>

              <div className="flex items-center border-l border-slate-200 pl-1.5 gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyPast.length === 0}
                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded disabled:opacity-35"
                  title="Urungkan (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={historyFuture.length === 0}
                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded disabled:opacity-35"
                  title="Ulangi (Ctrl+Y)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center border-l border-slate-200 pl-1.5 gap-1">
                <button
                  type="button"
                  onClick={handleDuplicateActiveFloor}
                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded"
                  title="Duplikasi Lantai Ini"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteActiveFloor}
                  className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                  title="Hapus Kanvas Ini (otomatis membuat 'untitled' jika semua terhapus)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAllFloors}
                  className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded border border-transparent hover:border-red-200 transition-colors whitespace-nowrap"
                  title="Hapus semua kanvas dan buat kanvas baru bernama untitled"
                >
                  Hapus Semua
                </button>
              </div>
            </div>
          </div>

          {/* 3-Column Studio Body */}
          <div className="flex-1 flex min-h-0">
            {/* Left Vertical Tool Rail */}
            <aside className="w-[76px] shrink-0 bg-white border-r border-slate-200 py-2.5 px-1.5 flex flex-col gap-1 overflow-y-auto">
              {TOOL_BUTTONS.map((tool) => {
                const Icon = tool.icon;
                const isActive = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setActiveTool(tool.id)}
                    title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
                    className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    <span style={tool.accentDot && !isActive ? { color: tool.accentDot } : undefined}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="truncate max-w-full leading-none">{tool.label}</span>
                  </button>
                );
              })}
            </aside>

            {/* Center Interactive Vector & Sketch Canvas */}
            <FloorplanCanvas
              floor={activeFloor}
              activeTool={activeTool}
              activeWallMaterial={activeWallMaterial}
              activeSupportType={activeSupportType}
              activeRuijieModelId={activeRuijieModelId}
              wifiBand={wifiBand}
              selectedItem={selectedItem}
              snapEnabled={snapEnabled}
              orthoEnabled={orthoEnabled}
              showGrid={showGrid}
              showCables={showCables}
              showCoverage={showCoverage}
              showHeatmap={showHeatmap}
              onSelectItem={setSelectedItem}
              onChangeTool={setActiveTool}
              onChangeBand={setWifiBand}
              onUpdateFloor={handleUpdateActiveFloor}
              onCommitPreDragSnapshot={handleCommitPreDragSnapshot}
              onToggleGrid={() => setShowGrid((g) => !g)}
              onToggleSnap={() => setSnapEnabled((s) => !s)}
              onToggleCables={() => setShowCables((c) => !c)}
              onToggleCoverage={() => setShowCoverage((r) => !r)}
            />

            {/* Right Context Panel */}
            {workspaceTab === 'simulation' ? (
              <SimulationPanel
                floor={activeFloor}
                wifiBand={wifiBand}
                showHeatmap={showHeatmap}
                showCoverage={showCoverage}
                onChangeBand={setWifiBand}
                onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                onToggleCoverage={() => setShowCoverage((v) => !v)}
              />
            ) : (
              <InspectorPanel
                floor={activeFloor}
                selectedItem={selectedItem}
                activeTool={activeTool}
                wifiBand={wifiBand}
                activeWallMaterial={activeWallMaterial}
                activeSupportType={activeSupportType}
                activeRuijieModelId={activeRuijieModelId}
                onChangeTool={setActiveTool}
                onChangeWallMaterial={setActiveWallMaterial}
                onChangeSupportType={setActiveSupportType}
                onChangeRuijieModel={setActiveRuijieModelId}
                onSelectItem={setSelectedItem}
                onUpdateFloor={handleUpdateActiveFloor}
                onDeleteSelected={handleDeleteSelected}
                onOpenAutomationModal={() => setShowAutomationModal(true)}
              />
            )}
          </div>
        </div>
      )}

      {showAutomationModal && (
        <SketchAutomationModal
          activeFloor={activeFloor}
          wifiBand={wifiBand}
          onClose={() => setShowAutomationModal(false)}
          onApplyToActiveFloor={(updater) => {
            handleUpdateActiveFloor(updater, true);
            setSelectedItem(null);
          }}
          onCreateNewFloor={(newFloor) => {
            updateProjectWithHistory((prev) => ({
              ...prev,
              activeFloorId: newFloor.id,
              floors: [...prev.floors, { ...newFloor, levelOrder: prev.floors.length + 1 }],
            }));
            setSelectedItem(null);
            setWorkspaceTab('editor');
          }}
        />
      )}

      {showTemplateModal && (
        <TemplateModal
          activeFloor={activeFloor}
          onClose={() => setShowTemplateModal(false)}
          onAddFloor={(newFloor) => {
            updateProjectWithHistory((prev) => ({
              ...prev,
              activeFloorId: newFloor.id,
              floors: [...prev.floors, { ...newFloor, levelOrder: prev.floors.length + 1 }],
            }));
            setSelectedItem(null);
            setWorkspaceTab('editor');
          }}
          onReplaceActiveFloor={(templateFloor) => {
            handleUpdateActiveFloor(() => templateFloor, true);
            setSelectedItem(null);
            setWorkspaceTab('editor');
          }}
          onLoadProjectTemplate={(tplProject) => {
            updateProjectWithHistory(() => tplProject, true);
            setSelectedItem(null);
            setWorkspaceTab('editor');
          }}
        />
      )}

      {showExportModal && (
        <ExportModal
          project={project}
          activeFloor={activeFloor}
          wifiBand={wifiBand}
          onClose={() => setShowExportModal(false)}
          onImportProject={(imported) => {
            setProject(imported);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedItem(null);
          }}
          onResetDefault={() => {
            const fresh = createDefaultProject();
            setProject(fresh);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedItem(null);
          }}
        />
      )}
    </div>
  );
}
