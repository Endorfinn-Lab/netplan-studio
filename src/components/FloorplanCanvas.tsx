import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid, Magnet, Maximize2, Radio, Cable, ZoomIn, ZoomOut } from 'lucide-react';
import { getRuijieModel } from '../data/ruijieCatalog';
import { createRuijieNode } from '../data/sampleProject';
import type {
  CableLink,
  DimensionBar,
  EditorTool,
  FloorPlan,
  NetworkNode,
  RoomElement,
  SelectedItemRef,
  SupportElement,
  SupportSymbolType,
  TextLabel,
  WallElement,
  WallMaterial,
  WifiBand,
} from '../types/floorplan';
import { SUPPORT_CATALOG, WALL_MATERIALS } from '../types/floorplan';
import { SupportSymbolSvg } from './SupportSymbolSvg';
import {
  calculateCableLengthMeters,
  computeEffectiveApRadiusMeters,
  distanceBetween,
  estimateSignalAtPoint,
  getBuildingBounds,
  getRoomStyle,
  getWallMaterialSpec,
  snapOrthoPoint,
  snapValue,
} from '../utils/geometry';

interface FloorplanCanvasProps {
  floor: FloorPlan;
  activeTool: EditorTool;
  activeWallMaterial: WallMaterial;
  activeSupportType: SupportSymbolType;
  activeRuijieModelId: string;
  wifiBand: WifiBand;
  selectedItem: SelectedItemRef | null;
  snapEnabled: boolean;
  orthoEnabled: boolean;
  showGrid: boolean;
  showCables: boolean;
  showCoverage: boolean;
  showHeatmap: boolean;
  onSelectItem: (item: SelectedItemRef | null) => void;
  onChangeTool: (tool: EditorTool) => void;
  onChangeBand: (band: WifiBand) => void;
  onUpdateFloor: (updater: (prev: FloorPlan) => FloorPlan, recordHistory?: boolean) => void;
  onCommitPreDragSnapshot: (preDragFloor: FloorPlan) => void;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  onToggleCables: () => void;
  onToggleCoverage: () => void;
}

type DragState =
  | { kind: 'pan'; startClientX: number; startClientY: number; origPanX: number; origPanY: number }
  | {
      kind: 'pan_underlay';
      startMx: number;
      startMy: number;
      origOffX: number;
      origOffY: number;
    }
  | { kind: 'move_node'; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | { kind: 'move_room'; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | {
      kind: 'resize_room';
      id: string;
      origW: number;
      origH: number;
      startMx: number;
      startMy: number;
    }
  | {
      kind: 'move_wall';
      id: string;
      startMx: number;
      startMy: number;
      origX1: number;
      origY1: number;
      origX2: number;
      origY2: number;
    }
  | { kind: 'move_wall_pt'; id: string; endpoint: 1 | 2 }
  | {
      kind: 'move_dim';
      id: string;
      startMx: number;
      startMy: number;
      origX1: number;
      origY1: number;
      origX2: number;
      origY2: number;
    }
  | { kind: 'move_dim_pt'; id: string; endpoint: 1 | 2 }
  | { kind: 'move_text'; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | { kind: 'move_support'; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | { kind: 'draw_wall'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'draw_room'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'draw_dim'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'calibrate_line'; x1: number; y1: number; x2: number; y2: number };

const BASE_PX_PER_M = 14;

export const FloorplanCanvas: React.FC<FloorplanCanvasProps> = ({
  floor,
  activeTool,
  activeWallMaterial,
  activeSupportType,
  activeRuijieModelId,
  wifiBand,
  selectedItem,
  snapEnabled,
  orthoEnabled,
  showGrid,
  showCables,
  showCoverage,
  showHeatmap,
  onSelectItem,
  onChangeTool,
  onChangeBand,
  onUpdateFloor,
  onCommitPreDragSnapshot,
  onToggleGrid,
  onToggleSnap,
  onToggleCables,
  onToggleCoverage,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const preDragFloorRef = useRef<FloorPlan | null>(null);

  const [zoom, setZoom] = useState(1.1);
  const [pan, setPan] = useState({ x: 48, y: 36 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoverMeters, setHoverMeters] = useState<{ x: number; y: number } | null>(null);
  const [hoveredItem, setHoveredItem] = useState<SelectedItemRef | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [cableStartNodeId, setCableStartNodeId] = useState<string | null>(null);
  const [calibrationDraft, setCalibrationDraft] = useState<{
    measuredMeters: number;
    realMetersInput: string;
  } | null>(null);

  const pxPerMeter = BASE_PX_PER_M * zoom;

  const fitToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const padX = 72;
    const padY = 72;
    const scaleX = (rect.width - padX) / (floor.widthMeters * BASE_PX_PER_M);
    const scaleY = (rect.height - padY) / (floor.heightMeters * BASE_PX_PER_M);
    const nextZoom = Math.max(0.45, Math.min(2.4, Math.min(scaleX, scaleY)));
    const contentW = floor.widthMeters * BASE_PX_PER_M * nextZoom;
    const contentH = floor.heightMeters * BASE_PX_PER_M * nextZoom;
    setZoom(nextZoom);
    setPan({
      x: Math.round((rect.width - contentW) / 2),
      y: Math.round((rect.height - contentH) / 2),
    });
  }, [floor.heightMeters, floor.widthMeters]);

  useEffect(() => {
    fitToViewport();
    setCableStartNodeId(null);
    setCalibrationDraft(null);
  }, [floor.id, fitToViewport]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement
        )
      ) {
        e.preventDefault();
        setSpacePressed(true);
      }
      if (e.key === 'Escape') {
        setCableStartNodeId(null);
        setDragState(null);
        preDragFloorRef.current = null;
        setCalibrationDraft(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const clientToMeters = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      const x = (clientX - rect.left - pan.x) / pxPerMeter;
      const y = (clientY - rect.top - pan.y) / pxPerMeter;
      return { x, y };
    },
    [pan.x, pan.y, pxPerMeter]
  );

  // Precompute Wi-Fi heatmap cells strictly inside building footprint
  const heatmapCells = useMemo(() => {
    if (!showHeatmap) return [];
    const bounds = getBuildingBounds(floor);
    const step = 1.25;
    const cells: Array<{ x: number; y: number; color: string }> = [];
    for (let y = bounds.minY; y < bounds.maxY; y += step) {
      for (let x = bounds.minX; x < bounds.maxX; x += step) {
        const rssi = estimateSignalAtPoint(
          x + step / 2,
          y + step / 2,
          floor.nodes,
          floor.walls,
          wifiBand
        );
        let color = 'rgba(220,38,38,0.16)';
        if (rssi >= -58) color = 'rgba(22,163,74,0.28)';
        else if (rssi >= -68) color = 'rgba(132,204,22,0.24)';
        else if (rssi >= -76) color = 'rgba(245,158,11,0.20)';
        cells.push({ x, y, color });
      }
    }
    return { step, cells };
  }, [showHeatmap, floor, wifiBand]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.35, Math.min(4.0, zoom * factor));
    const ratio = nextZoom / zoom;

    setZoom(nextZoom);
    setPan({
      x: pointerX - (pointerX - pan.x) * ratio,
      y: pointerY - (pointerY - pan.y) * ratio,
    });
  };

  const applyPointerMoveLogic = useCallback(
    (clientX: number, clientY: number, shiftKey: boolean) => {
      const raw = clientToMeters(clientX, clientY);
      const sx = snapValue(raw.x, floor.gridSizeMeters, snapEnabled);
      const sy = snapValue(raw.y, floor.gridSizeMeters, snapEnabled);
      setHoverMeters({ x: sx, y: sy });

      if (!dragState) return;

      if (dragState.kind === 'pan') {
        setPan({
          x: dragState.origPanX + (clientX - dragState.startClientX),
          y: dragState.origPanY + (clientY - dragState.startClientY),
        });
        return;
      }

      if (dragState.kind === 'pan_underlay') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        onUpdateFloor(
          (prev) => ({
            ...prev,
            underlay: {
              ...prev.underlay,
              offsetX: Number((dragState.origOffX + dx).toFixed(2)),
              offsetY: Number((dragState.origOffY + dy).toFixed(2)),
            },
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'draw_wall' || dragState.kind === 'draw_dim') {
        const useOrtho = orthoEnabled || shiftKey;
        const pt = useOrtho ? snapOrthoPoint(dragState.x1, dragState.y1, sx, sy) : { x: sx, y: sy };
        setDragState((d) => (d && (d.kind === 'draw_wall' || d.kind === 'draw_dim') ? { ...d, x2: pt.x, y2: pt.y } : d));
        return;
      }

      if (dragState.kind === 'draw_room') {
        setDragState((d) => (d && d.kind === 'draw_room' ? { ...d, x2: sx, y2: sy } : d));
        return;
      }

      if (dragState.kind === 'calibrate_line') {
        setDragState((d) => (d && d.kind === 'calibrate_line' ? { ...d, x2: raw.x, y2: raw.y } : d));
        return;
      }

      if (dragState.kind === 'move_node') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        const nx = snapValue(dragState.origX + dx, floor.gridSizeMeters, snapEnabled);
        const ny = snapValue(dragState.origY + dy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            nodes: prev.nodes.map((n) => (n.id === dragState.id ? { ...n, x: nx, y: ny } : n)),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_room') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        const rx = snapValue(dragState.origX + dx, floor.gridSizeMeters, snapEnabled);
        const ry = snapValue(dragState.origY + dy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            rooms: prev.rooms.map((r) => (r.id === dragState.id ? { ...r, x: rx, y: ry } : r)),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'resize_room') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        const newW = Math.max(1, snapValue(dragState.origW + dx, floor.gridSizeMeters, snapEnabled));
        const newH = Math.max(1, snapValue(dragState.origH + dy, floor.gridSizeMeters, snapEnabled));
        onUpdateFloor(
          (prev) => ({
            ...prev,
            rooms: prev.rooms.map((r) =>
              r.id === dragState.id ? { ...r, width: newW, height: newH } : r
            ),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_wall') {
        const dx = snapValue(raw.x - dragState.startMx, floor.gridSizeMeters, snapEnabled);
        const dy = snapValue(raw.y - dragState.startMy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            walls: prev.walls.map((w) =>
              w.id === dragState.id
                ? {
                    ...w,
                    x1: dragState.origX1 + dx,
                    y1: dragState.origY1 + dy,
                    x2: dragState.origX2 + dx,
                    y2: dragState.origY2 + dy,
                  }
                : w
            ),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_wall_pt') {
        onUpdateFloor(
          (prev) => ({
            ...prev,
            walls: prev.walls.map((w) => {
              if (w.id !== dragState.id) return w;
              const anchorX = dragState.endpoint === 1 ? w.x2 : w.x1;
              const anchorY = dragState.endpoint === 1 ? w.y2 : w.y1;
              const pt = shiftKey ? snapOrthoPoint(anchorX, anchorY, sx, sy) : { x: sx, y: sy };
              return dragState.endpoint === 1
                ? { ...w, x1: pt.x, y1: pt.y }
                : { ...w, x2: pt.x, y2: pt.y };
            }),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_dim') {
        const dx = snapValue(raw.x - dragState.startMx, floor.gridSizeMeters, snapEnabled);
        const dy = snapValue(raw.y - dragState.startMy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            dimensions: prev.dimensions.map((d) =>
              d.id === dragState.id
                ? {
                    ...d,
                    x1: dragState.origX1 + dx,
                    y1: dragState.origY1 + dy,
                    x2: dragState.origX2 + dx,
                    y2: dragState.origY2 + dy,
                  }
                : d
            ),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_dim_pt') {
        onUpdateFloor(
          (prev) => ({
            ...prev,
            dimensions: prev.dimensions.map((d) => {
              if (d.id !== dragState.id) return d;
              return dragState.endpoint === 1
                ? { ...d, x1: sx, y1: sy }
                : { ...d, x2: sx, y2: sy };
            }),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_text') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        const tx = snapValue(dragState.origX + dx, floor.gridSizeMeters, snapEnabled);
        const ty = snapValue(dragState.origY + dy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            labels: prev.labels.map((l) => (l.id === dragState.id ? { ...l, x: tx, y: ty } : l)),
          }),
          false
        );
        return;
      }

      if (dragState.kind === 'move_support') {
        const dx = raw.x - dragState.startMx;
        const dy = raw.y - dragState.startMy;
        const sx2 = snapValue(dragState.origX + dx, floor.gridSizeMeters, snapEnabled);
        const sy2 = snapValue(dragState.origY + dy, floor.gridSizeMeters, snapEnabled);
        onUpdateFloor(
          (prev) => ({
            ...prev,
            supportElements: (prev.supportElements || []).map((s) =>
              s.id === dragState.id ? { ...s, x: sx2, y: sy2 } : s
            ),
          }),
          false
        );
      }
    },
    [clientToMeters, dragState, floor.gridSizeMeters, onUpdateFloor, orthoEnabled, snapEnabled]
  );

  const finalizeDrag = useCallback(() => {
    if (!dragState) return;

    if (dragState.kind === 'draw_wall') {
      const len = distanceBetween(dragState.x1, dragState.y1, dragState.x2, dragState.y2);
      if (len >= 0.4) {
        const matSpec = WALL_MATERIALS[activeWallMaterial] || WALL_MATERIALS.brick;
        const newWall: WallElement = {
          id: `wall-${Date.now()}`,
          x1: dragState.x1,
          y1: dragState.y1,
          x2: dragState.x2,
          y2: dragState.y2,
          material: matSpec.id,
          thickness: matSpec.defaultThickness,
          attenuationDb: matSpec.attenuation24Db,
          attenuation5Db: matSpec.attenuation5Db,
        };
        onUpdateFloor((prev) => ({ ...prev, walls: [...prev.walls, newWall] }), true);
        onSelectItem({ kind: 'wall', id: newWall.id });
      }
    } else if (dragState.kind === 'draw_room') {
      const x = Math.min(dragState.x1, dragState.x2);
      const y = Math.min(dragState.y1, dragState.y2);
      const w = Math.abs(dragState.x2 - dragState.x1);
      const h = Math.abs(dragState.y2 - dragState.y1);
      if (w >= 1 && h >= 1) {
        const newRoom: RoomElement = {
          id: `room-${Date.now()}`,
          x,
          y,
          width: w,
          height: h,
          label: 'Kamar',
          category: 'kamar',
        };
        onUpdateFloor((prev) => ({ ...prev, rooms: [...prev.rooms, newRoom] }), true);
        onSelectItem({ kind: 'room', id: newRoom.id });
      }
    } else if (dragState.kind === 'draw_dim') {
      const len = distanceBetween(dragState.x1, dragState.y1, dragState.x2, dragState.y2);
      if (len >= 0.5) {
        const newDim: DimensionBar = {
          id: `dim-${Date.now()}`,
          x1: dragState.x1,
          y1: dragState.y1,
          x2: dragState.x2,
          y2: dragState.y2,
          label: `${len.toFixed(1).replace(/\.0$/, '')}m`,
        };
        onUpdateFloor((prev) => ({ ...prev, dimensions: [...prev.dimensions, newDim] }), true);
        onSelectItem({ kind: 'dimension', id: newDim.id });
      }
    } else if (dragState.kind === 'calibrate_line') {
      const dist = distanceBetween(dragState.x1, dragState.y1, dragState.x2, dragState.y2);
      if (dist >= 0.5) {
        setCalibrationDraft({
          measuredMeters: dist,
          realMetersInput: '20',
        });
      }
    } else if (
      (dragState.kind === 'move_node' ||
        dragState.kind === 'move_room' ||
        dragState.kind === 'resize_room' ||
        dragState.kind === 'move_wall' ||
        dragState.kind === 'move_wall_pt' ||
        dragState.kind === 'move_dim' ||
        dragState.kind === 'move_dim_pt' ||
        dragState.kind === 'move_text' ||
        dragState.kind === 'move_support' ||
        dragState.kind === 'pan_underlay') &&
      preDragFloorRef.current
    ) {
      onCommitPreDragSnapshot(preDragFloorRef.current);
    }

    preDragFloorRef.current = null;
    setDragState(null);
  }, [activeWallMaterial, dragState, floor, onCommitPreDragSnapshot, onSelectItem, onUpdateFloor]);

  // Window-level pointer listeners while dragging so drags never stall outside SVG
  useEffect(() => {
    if (!dragState) return;
    const onWinMove = (e: PointerEvent) => {
      applyPointerMoveLogic(e.clientX, e.clientY, e.shiftKey);
    };
    const onWinUp = () => {
      finalizeDrag();
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
    };
  }, [applyPointerMoveLogic, dragState, finalizeDrag]);

  const handleBackgroundPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || spacePressed) {
      setDragState({
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      });
      return;
    }

    const raw = clientToMeters(e.clientX, e.clientY);
    const sx = snapValue(raw.x, floor.gridSizeMeters, snapEnabled);
    const sy = snapValue(raw.y, floor.gridSizeMeters, snapEnabled);

    if (activeTool === 'pan_underlay') {
      preDragFloorRef.current = floor;
      setDragState({
        kind: 'pan_underlay',
        startMx: raw.x,
        startMy: raw.y,
        origOffX: floor.underlay.offsetX,
        origOffY: floor.underlay.offsetY,
      });
      return;
    }

    if (activeTool === 'select') {
      onSelectItem(null);
      return;
    }

    if (activeTool === 'wall') {
      setDragState({ kind: 'draw_wall', x1: sx, y1: sy, x2: sx, y2: sy });
      return;
    }

    if (activeTool === 'room') {
      setDragState({ kind: 'draw_room', x1: sx, y1: sy, x2: sx, y2: sy });
      return;
    }

    if (activeTool === 'dimension') {
      setDragState({ kind: 'draw_dim', x1: sx, y1: sy, x2: sx, y2: sy });
      return;
    }

    if (activeTool === 'calibrate') {
      setDragState({ kind: 'calibrate_line', x1: raw.x, y1: raw.y, x2: raw.x, y2: raw.y });
      return;
    }

    if (activeTool === 'support') {
      const spec = SUPPORT_CATALOG[activeSupportType] || SUPPORT_CATALOG.door;
      const newSupport: SupportElement = {
        id: `sup-${Date.now()}`,
        type: spec.type,
        x: sx,
        y: sy,
        width: spec.defaultWidth,
        height: spec.defaultHeight,
        rotation: 0,
        label: spec.defaultLabel,
      };
      onUpdateFloor(
        (prev) => ({
          ...prev,
          supportElements: [...(prev.supportElements || []), newSupport],
        }),
        true
      );
      onSelectItem({ kind: 'support', id: newSupport.id });
      return;
    }

    if (
      activeTool === 'ap810' ||
      activeTool === 'rap2260' ||
      activeTool === 'switch' ||
      activeTool === 'server'
    ) {
      const selectedModel = getRuijieModel(activeRuijieModelId);
      let modelIdToPlace = selectedModel.id;
      if (activeTool === 'ap810' && selectedModel.deviceType !== 'AP810') {
        modelIdToPlace = 'RG-AP810-L';
      } else if (activeTool === 'rap2260' && selectedModel.deviceType !== 'RAP2260') {
        modelIdToPlace = 'RG-RAP2260';
      } else if (activeTool === 'switch' && selectedModel.category !== 'switch') {
        modelIdToPlace = 'RG-ES226GC-P';
      } else if (
        activeTool === 'server' &&
        selectedModel.category !== 'gateway' &&
        selectedModel.category !== 'firewall'
      ) {
        modelIdToPlace = 'RG-EG3230';
      }

      const newNode = createRuijieNode(`node-${Date.now()}`, modelIdToPlace, sx, sy);
      const spec = getRuijieModel(modelIdToPlace);
      if (spec.category === 'ap') {
        newNode.txPowerDbm = wifiBand === '5GHz' ? spec.txPower5Dbm : spec.txPower24Dbm;
        newNode.antennaGainDbi = wifiBand === '5GHz' ? spec.gain5Dbi : spec.gain24Dbi;
      }

      onUpdateFloor(
        (prev) => ({
          ...prev,
          nodes: [...prev.nodes, newNode],
        }),
        true
      );
      onSelectItem({ kind: 'node', id: newNode.id });
      return;
    }

    if (activeTool === 'text') {
      const newLabel: TextLabel = {
        id: `txt-${Date.now()}`,
        x: sx,
        y: sy,
        text: 'Label Baru',
        fontSize: 1,
      };
      onUpdateFloor(
        (prev) => ({
          ...prev,
          labels: [...prev.labels, newLabel],
        }),
        true
      );
      onSelectItem({ kind: 'text', id: newLabel.id });
      onChangeTool('select');
    }
  };

  const applyCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calibrationDraft) return;
    const realM = parseFloat(calibrationDraft.realMetersInput);
    if (!Number.isFinite(realM) || realM <= 0) return;
    const ratio = realM / calibrationDraft.measuredMeters;
    onUpdateFloor(
      (prev) => ({
        ...prev,
        underlay: {
          ...prev.underlay,
          scale: Number((prev.underlay.scale * ratio).toFixed(3)),
        },
      }),
      true
    );
    setCalibrationDraft(null);
    onChangeTool('select');
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: NetworkNode) => {
    if (
      activeTool !== 'select' &&
      activeTool !== 'erase' &&
      activeTool !== 'cable'
    ) {
      return;
    }
    e.stopPropagation();

    if (activeTool === 'erase') {
      onUpdateFloor(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.filter((n) => n.id !== node.id),
          cables: prev.cables.filter((c) => c.fromNodeId !== node.id && c.toNodeId !== node.id),
        }),
        true
      );
      if (selectedItem?.id === node.id) onSelectItem(null);
      return;
    }

    if (activeTool === 'cable') {
      if (!cableStartNodeId) {
        setCableStartNodeId(node.id);
      } else if (cableStartNodeId === node.id) {
        setCableStartNodeId(null);
      } else {
        const newCable: CableLink = {
          id: `cab-${Date.now()}`,
          fromNodeId: cableStartNodeId,
          toNodeId: node.id,
          cableType: 'cat6',
          routeMode: 'orthogonal',
          verticalDropMeters: 3,
        };
        onUpdateFloor((prev) => ({ ...prev, cables: [...prev.cables, newCable] }), true);
        onSelectItem({ kind: 'cable', id: newCable.id });
        setCableStartNodeId(null);
      }
      return;
    }

    onSelectItem({ kind: 'node', id: node.id });
    if (activeTool === 'select') {
      const raw = clientToMeters(e.clientX, e.clientY);
      preDragFloorRef.current = floor;
      setDragState({
        kind: 'move_node',
        id: node.id,
        startMx: raw.x,
        startMy: raw.y,
        origX: node.x,
        origY: node.y,
      });
    }
  };

  const cursorClass =
    spacePressed || dragState?.kind === 'pan' || dragState?.kind?.startsWith('move_')
      ? 'cursor-cad-grabbing'
      : activeTool === 'pan_underlay'
        ? 'cursor-cad-grab'
        : activeTool === 'erase'
          ? 'cursor-cad-erase'
          : activeTool === 'select'
            ? hoveredItem
              ? 'cursor-cad-grab'
              : 'cursor-cad-select'
            : 'cursor-cad-crosshair';

  const boardW = floor.widthMeters * pxPerMeter;
  const boardH = floor.heightMeters * pxPerMeter;

  const underlayW = floor.widthMeters * pxPerMeter * floor.underlay.scale;
  const underlayH = floor.heightMeters * pxPerMeter * floor.underlay.scale;
  const underlayX = floor.underlay.offsetX * pxPerMeter;
  const underlayY = floor.underlay.offsetY * pxPerMeter;

  const selectedWall =
    selectedItem?.kind === 'wall' ? floor.walls.find((w) => w.id === selectedItem.id) : null;
  const selectedRoom =
    selectedItem?.kind === 'room' ? floor.rooms.find((r) => r.id === selectedItem.id) : null;
  const selectedDim =
    selectedItem?.kind === 'dimension'
      ? floor.dimensions.find((d) => d.id === selectedItem.id)
      : null;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 overflow-hidden bg-slate-100 select-none"
      onWheel={handleWheel}
    >
      <svg
        className={`w-full h-full ${cursorClass}`}
        onPointerDown={handleBackgroundPointerDown}
        onPointerLeave={() => setHoveredItem(null)}
        onPointerMove={(e) => {
          if (!dragState) {
            const raw = clientToMeters(e.clientX, e.clientY);
            setHoverMeters({
              x: snapValue(raw.x, floor.gridSizeMeters, snapEnabled),
              y: snapValue(raw.y, floor.gridSizeMeters, snapEnabled),
            });
          }
        }}
      >
        <defs>
          <filter id="sketch-contrast">
            <feColorMatrix
              type="matrix"
              values="1.4 0 0 0 -0.15  0 1.4 0 0 -0.15  0 0 1.4 0 -0.15  0 0 0 1 0"
            />
          </filter>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y})`}>
          {/* Architectural paper sheet */}
          <rect
            x={0}
            y={0}
            width={boardW}
            height={boardH}
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth={1.5}
          />

          {/* Tracing Underlay */}
          {floor.underlay.visible && floor.underlay.imageUrl && (
            <g
              opacity={floor.underlay.opacity}
              filter={floor.underlay.highContrast ? 'url(#sketch-contrast)' : undefined}
              style={{ pointerEvents: 'none' }}
            >
              <image
                href={floor.underlay.imageUrl}
                x={underlayX}
                y={underlayY}
                width={underlayW}
                height={underlayH}
                preserveAspectRatio="xMidYMid meet"
                transform={`rotate(${floor.underlay.rotation} ${underlayX + underlayW / 2} ${
                  underlayY + underlayH / 2
                })`}
              />
            </g>
          )}

          {/* Meter Grid */}
          {showGrid && (
            <g style={{ pointerEvents: 'none' }}>
              {Array.from({ length: Math.floor(floor.widthMeters) + 1 }).map((_, idx) => {
                const isMajor = idx % 5 === 0;
                return (
                  <line
                    key={`gx-${idx}`}
                    x1={idx * pxPerMeter}
                    y1={0}
                    x2={idx * pxPerMeter}
                    y2={boardH}
                    stroke={isMajor ? '#E2E8F0' : '#F1F5F9'}
                    strokeWidth={isMajor ? 1 : 0.7}
                  />
                );
              })}
              {Array.from({ length: Math.floor(floor.heightMeters) + 1 }).map((_, idx) => {
                const isMajor = idx % 5 === 0;
                return (
                  <line
                    key={`gy-${idx}`}
                    x1={0}
                    y1={idx * pxPerMeter}
                    x2={boardW}
                    y2={idx * pxPerMeter}
                    stroke={isMajor ? '#E2E8F0' : '#F1F5F9'}
                    strokeWidth={isMajor ? 1 : 0.7}
                  />
                );
              })}
            </g>
          )}

          {/* Rooms */}
          {floor.rooms.map((room) => {
            const style = getRoomStyle(room.category);
            const isSelected = selectedItem?.kind === 'room' && selectedItem.id === room.id;
            const rx = room.x * pxPerMeter;
            const ry = room.y * pxPerMeter;
            const rw = room.width * pxPerMeter;
            const rh = room.height * pxPerMeter;
            const isVertical = rh > rw * 1.75 && room.label.length > 5;
            const cx = rx + rw / 2;
            const cy = ry + rh / 2;

            return (
              <g
                key={room.id}
                onPointerDown={(e) => {
                  if (activeTool !== 'select' && activeTool !== 'erase') return;
                  e.stopPropagation();
                  if (activeTool === 'erase') {
                    onUpdateFloor(
                      (prev) => ({ ...prev, rooms: prev.rooms.filter((r) => r.id !== room.id) }),
                      true
                    );
                    if (isSelected) onSelectItem(null);
                    return;
                  }
                  onSelectItem({ kind: 'room', id: room.id });
                  const raw = clientToMeters(e.clientX, e.clientY);
                  preDragFloorRef.current = floor;
                  setDragState({
                    kind: 'move_room',
                    id: room.id,
                    startMx: raw.x,
                    startMy: raw.y,
                    origX: room.x,
                    origY: room.y,
                  });
                }}
              >
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={style.fill}
                  fillOpacity={floor.underlay.visible ? 0.55 : 0.92}
                  stroke={isSelected ? '#2563EB' : style.stroke}
                  strokeWidth={isSelected ? 2 : 1}
                />
                {room.label.trim() && (
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={Math.max(10, Math.min(14, pxPerMeter * 0.78))}
                    fontWeight={500}
                    fill={room.category === 'corridor' ? '#94A3B8' : style.textColor}
                    transform={isVertical ? `rotate(-90 ${cx} ${cy})` : undefined}
                    style={{ pointerEvents: 'none' }}
                  >
                    {room.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Wi-Fi Signal Heatmap */}
          {showHeatmap && !Array.isArray(heatmapCells) && (
            <g style={{ pointerEvents: 'none' }}>
              {heatmapCells.cells.map((cell, idx) => (
                <rect
                  key={idx}
                  x={cell.x * pxPerMeter}
                  y={cell.y * pxPerMeter}
                  width={heatmapCells.step * pxPerMeter}
                  height={heatmapCells.step * pxPerMeter}
                  fill={cell.color}
                />
              ))}
            </g>
          )}

          {/* Physics-Computed AP Coverage Radius Rings */}
          {showCoverage && (
            <g style={{ pointerEvents: 'none' }}>
              {floor.nodes.map((node) => {
                const effRadius = computeEffectiveApRadiusMeters(node, wifiBand, -65);
                if (effRadius <= 0) return null;
                const rad = effRadius * pxPerMeter;
                const fill =
                  node.type === 'RAP2260' ? 'rgba(234,88,12,0.08)' : 'rgba(220,38,38,0.07)';
                const stroke =
                  node.type === 'RAP2260' ? 'rgba(234,88,12,0.45)' : 'rgba(220,38,38,0.38)';
                return (
                  <g key={`cov-${node.id}`}>
                    <circle
                      cx={node.x * pxPerMeter}
                      cy={node.y * pxPerMeter}
                      r={rad}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={1.35}
                      strokeDasharray="5 4"
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* Walls by Material */}
          {floor.walls.map((wall) => {
            const isSelected = selectedItem?.kind === 'wall' && selectedItem.id === wall.id;
            const isHovered = hoveredItem?.kind === 'wall' && hoveredItem.id === wall.id;
            const mat = getWallMaterialSpec(wall);
            const sw = Math.max(2.5, wall.thickness * pxPerMeter);
            return (
              <g key={wall.id}>
                <line
                  x1={wall.x1 * pxPerMeter}
                  y1={wall.y1 * pxPerMeter}
                  x2={wall.x2 * pxPerMeter}
                  y2={wall.y2 * pxPerMeter}
                  stroke="transparent"
                  strokeWidth={Math.max(14, sw + 10)}
                  strokeLinecap="round"
                  className={
                    activeTool === 'select'
                      ? 'cursor-cad-grab'
                      : activeTool === 'erase'
                        ? 'cursor-cad-erase'
                        : undefined
                  }
                  onPointerEnter={() => {
                    if (activeTool === 'select' || activeTool === 'erase') {
                      setHoveredItem({ kind: 'wall', id: wall.id });
                    }
                  }}
                  onPointerLeave={() => {
                    setHoveredItem((h) => (h?.id === wall.id ? null : h));
                  }}
                  onPointerDown={(e) => {
                    if (activeTool !== 'select' && activeTool !== 'erase') return;
                    e.stopPropagation();
                    if (activeTool === 'erase') {
                      onUpdateFloor(
                        (prev) => ({ ...prev, walls: prev.walls.filter((w) => w.id !== wall.id) }),
                        true
                      );
                      if (isSelected) onSelectItem(null);
                      return;
                    }
                    onSelectItem({ kind: 'wall', id: wall.id });
                    const raw = clientToMeters(e.clientX, e.clientY);
                    preDragFloorRef.current = floor;
                    setDragState({
                      kind: 'move_wall',
                      id: wall.id,
                      startMx: raw.x,
                      startMy: raw.y,
                      origX1: wall.x1,
                      origY1: wall.y1,
                      origX2: wall.x2,
                      origY2: wall.y2,
                    });
                  }}
                />
                {(isSelected || isHovered) && (
                  <line
                    x1={wall.x1 * pxPerMeter}
                    y1={wall.y1 * pxPerMeter}
                    x2={wall.x2 * pxPerMeter}
                    y2={wall.y2 * pxPerMeter}
                    stroke={
                      activeTool === 'erase' && isHovered
                        ? 'rgba(220,38,38,0.35)'
                        : 'rgba(37,99,235,0.28)'
                    }
                    strokeWidth={sw + 6}
                    strokeLinecap="round"
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                <line
                  x1={wall.x1 * pxPerMeter}
                  y1={wall.y1 * pxPerMeter}
                  x2={wall.x2 * pxPerMeter}
                  y2={wall.y2 * pxPerMeter}
                  stroke={isSelected ? '#2563EB' : isHovered ? '#1D4ED8' : mat.strokeColor}
                  strokeWidth={sw}
                  strokeDasharray={mat.dashArray}
                  strokeLinecap="round"
                  style={{ pointerEvents: 'none' }}
                />
              </g>
            );
          })}

          {/* Architectural & Infrastructure Support Elements */}
          {(floor.supportElements || []).map((sup) => {
            const isSelected = selectedItem?.kind === 'support' && selectedItem.id === sup.id;
            const isHovered = hoveredItem?.kind === 'support' && hoveredItem.id === sup.id;
            return (
              <g
                key={sup.id}
                className={
                  activeTool === 'select'
                    ? 'cursor-cad-grab'
                    : activeTool === 'erase'
                      ? 'cursor-cad-erase'
                      : undefined
                }
                onPointerEnter={() => {
                  if (activeTool === 'select' || activeTool === 'erase') {
                    setHoveredItem({ kind: 'support', id: sup.id });
                  }
                }}
                onPointerLeave={() => {
                  setHoveredItem((h) => (h?.id === sup.id ? null : h));
                }}
                onPointerDown={(e) => {
                  if (activeTool !== 'select' && activeTool !== 'erase') return;
                  e.stopPropagation();
                  if (activeTool === 'erase') {
                    onUpdateFloor(
                      (prev) => ({
                        ...prev,
                        supportElements: (prev.supportElements || []).filter(
                          (s) => s.id !== sup.id
                        ),
                      }),
                      true
                    );
                    if (isSelected) onSelectItem(null);
                    return;
                  }
                  onSelectItem({ kind: 'support', id: sup.id });
                  const raw = clientToMeters(e.clientX, e.clientY);
                  preDragFloorRef.current = floor;
                  setDragState({
                    kind: 'move_support',
                    id: sup.id,
                    startMx: raw.x,
                    startMy: raw.y,
                    origX: sup.x,
                    origY: sup.y,
                  });
                }}
              >
                <SupportSymbolSvg
                  item={sup}
                  pxPerMeter={pxPerMeter}
                  isSelected={isSelected}
                  isHovered={isHovered}
                />
              </g>
            );
          })}

          {/* Cables */}
          {showCables &&
            floor.cables.map((cable) => {
              const from = floor.nodes.find((n) => n.id === cable.fromNodeId);
              const to = floor.nodes.find((n) => n.id === cable.toNodeId);
              if (!from || !to) return null;
              const isSelected = selectedItem?.kind === 'cable' && selectedItem.id === cable.id;
              const x1 = from.x * pxPerMeter;
              const y1 = from.y * pxPerMeter;
              const x2 = to.x * pxPerMeter;
              const y2 = to.y * pxPerMeter;
              const pathD =
                cable.routeMode === 'orthogonal'
                  ? `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2}`
                  : `M ${x1} ${y1} L ${x2} ${y2}`;
              const color = isSelected
                ? '#0F172A'
                : cable.cableType === 'fiber'
                  ? '#7C3AED'
                  : '#2563EB';
              const { totalMeters } = calculateCableLengthMeters(cable, floor.nodes);
              const labelX = cable.routeMode === 'orthogonal' ? x2 : (x1 + x2) / 2;
              const labelY = cable.routeMode === 'orthogonal' ? y1 : (y1 + y2) / 2;

              return (
                <g
                  key={cable.id}
                  onPointerDown={(e) => {
                    if (activeTool !== 'select' && activeTool !== 'erase') return;
                    e.stopPropagation();
                    if (activeTool === 'erase') {
                      onUpdateFloor(
                        (prev) => ({
                          ...prev,
                          cables: prev.cables.filter((c) => c.id !== cable.id),
                        }),
                        true
                      );
                      if (isSelected) onSelectItem(null);
                      return;
                    }
                    onSelectItem({ kind: 'cable', id: cable.id });
                  }}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={12} />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={color}
                    strokeWidth={isSelected ? 2.6 : 1.7}
                    strokeDasharray={cable.cableType === 'fiber' ? undefined : '5 3'}
                    opacity={0.85}
                  />
                  {isSelected && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <rect x={-22} y={-10} width={44} height={18} rx={3} fill="#0F172A" />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        fontSize={10}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#FFFFFF"
                      >
                        {totalMeters}m
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Dimensions / Scale Bars */}
          {floor.dimensions.map((dim) => {
            const isSelected = selectedItem?.kind === 'dimension' && selectedItem.id === dim.id;
            const x1 = dim.x1 * pxPerMeter;
            const y1 = dim.y1 * pxPerMeter;
            const x2 = dim.x2 * pxPerMeter;
            const y2 = dim.y2 * pxPerMeter;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const autoLen = distanceBetween(dim.x1, dim.y1, dim.x2, dim.y2)
              .toFixed(1)
              .replace(/\.0$/, '');
            const text = dim.label || `${autoLen}m`;

            return (
              <g
                key={dim.id}
                onPointerDown={(e) => {
                  if (activeTool !== 'select' && activeTool !== 'erase') return;
                  e.stopPropagation();
                  if (activeTool === 'erase') {
                    onUpdateFloor(
                      (prev) => ({
                        ...prev,
                        dimensions: prev.dimensions.filter((d) => d.id !== dim.id),
                      }),
                      true
                    );
                    if (isSelected) onSelectItem(null);
                    return;
                  }
                  onSelectItem({ kind: 'dimension', id: dim.id });
                  const raw = clientToMeters(e.clientX, e.clientY);
                  preDragFloorRef.current = floor;
                  setDragState({
                    kind: 'move_dim',
                    id: dim.id,
                    startMx: raw.x,
                    startMy: raw.y,
                    origX1: dim.x1,
                    origY1: dim.y1,
                    origX2: dim.x2,
                    origY2: dim.y2,
                  });
                }}
              >
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isSelected ? '#2563EB' : '#0F172A'}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                  className={activeTool === 'select' ? 'cursor-cad-grab' : undefined}
                />
                <rect x={mx - 18} y={my - 9} width={36} height={18} rx={3} fill="#FFFFFF" />
                <text
                  x={mx}
                  y={my + 4}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                  fill={isSelected ? '#2563EB' : '#0F172A'}
                >
                  {text}
                </text>
              </g>
            );
          })}

          {/* Custom Text Labels */}
          {floor.labels.map((lbl) => {
            const isSelected = selectedItem?.kind === 'text' && selectedItem.id === lbl.id;
            return (
              <g
                key={lbl.id}
                onPointerDown={(e) => {
                  if (activeTool !== 'select' && activeTool !== 'erase') return;
                  e.stopPropagation();
                  if (activeTool === 'erase') {
                    onUpdateFloor(
                      (prev) => ({
                        ...prev,
                        labels: prev.labels.filter((l) => l.id !== lbl.id),
                      }),
                      true
                    );
                    if (isSelected) onSelectItem(null);
                    return;
                  }
                  onSelectItem({ kind: 'text', id: lbl.id });
                  const raw = clientToMeters(e.clientX, e.clientY);
                  preDragFloorRef.current = floor;
                  setDragState({
                    kind: 'move_text',
                    id: lbl.id,
                    startMx: raw.x,
                    startMy: raw.y,
                    origX: lbl.x,
                    origY: lbl.y,
                  });
                }}
              >
                <text
                  x={lbl.x * pxPerMeter}
                  y={lbl.y * pxPerMeter}
                  fontSize={12 * (lbl.fontSize || 1)}
                  fontWeight={500}
                  fill={isSelected ? '#2563EB' : '#334155'}
                  className={activeTool === 'select' ? 'cursor-cad-grab' : undefined}
                >
                  {lbl.text}
                </text>
              </g>
            );
          })}

          {/* Network Device Nodes */}
          {floor.nodes.map((node) => {
            const model = getRuijieModel(node.modelId);
            const isSelected = selectedItem?.kind === 'node' && selectedItem.id === node.id;
            const isCableSource = cableStartNodeId === node.id;
            const cx = node.x * pxPerMeter;
            const cy = node.y * pxPerMeter;

            return (
              <g
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                className={
                  activeTool === 'cable'
                    ? 'cursor-cad-crosshair'
                    : activeTool === 'select'
                      ? 'cursor-cad-grab'
                      : activeTool === 'erase'
                        ? 'cursor-cad-erase'
                        : undefined
                }
              >
                {(isSelected || isCableSource) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={12}
                    fill="none"
                    stroke={isCableSource ? '#7C3AED' : '#2563EB'}
                    strokeWidth={2}
                    strokeDasharray={isCableSource ? '3 2' : undefined}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={7}
                  fill={model.color}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <text
                  x={cx}
                  y={cy - 11}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#0F172A"
                  style={{ pointerEvents: 'none' }}
                >
                  {node.label}
                </text>
                {isSelected && model.category === 'ap' && (
                  <text
                    x={cx}
                    y={cy + 18}
                    textAnchor="middle"
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#475569"
                    style={{ pointerEvents: 'none' }}
                  >
                    h:{(node.mountHeightMeters ?? 2.8).toFixed(1)}m · r:
                    {computeEffectiveApRadiusMeters(node, wifiBand, -65)}m
                  </text>
                )}
              </g>
            );
          })}

          {/* Selection Endpoint / Resize Handles */}
          {activeTool === 'select' && selectedWall && (
            <g>
              <circle
                cx={selectedWall.x1 * pxPerMeter}
                cy={selectedWall.y1 * pxPerMeter}
                r={5.5}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={2}
                className="cursor-cad-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  preDragFloorRef.current = floor;
                  setDragState({ kind: 'move_wall_pt', id: selectedWall.id, endpoint: 1 });
                }}
              />
              <circle
                cx={selectedWall.x2 * pxPerMeter}
                cy={selectedWall.y2 * pxPerMeter}
                r={5.5}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={2}
                className="cursor-cad-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  preDragFloorRef.current = floor;
                  setDragState({ kind: 'move_wall_pt', id: selectedWall.id, endpoint: 2 });
                }}
              />
            </g>
          )}

          {activeTool === 'select' && selectedDim && (
            <g>
              <circle
                cx={selectedDim.x1 * pxPerMeter}
                cy={selectedDim.y1 * pxPerMeter}
                r={5}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={2}
                className="cursor-cad-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  preDragFloorRef.current = floor;
                  setDragState({ kind: 'move_dim_pt', id: selectedDim.id, endpoint: 1 });
                }}
              />
              <circle
                cx={selectedDim.x2 * pxPerMeter}
                cy={selectedDim.y2 * pxPerMeter}
                r={5}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={2}
                className="cursor-cad-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  preDragFloorRef.current = floor;
                  setDragState({ kind: 'move_dim_pt', id: selectedDim.id, endpoint: 2 });
                }}
              />
            </g>
          )}

          {activeTool === 'select' && selectedRoom && (
            <rect
              x={(selectedRoom.x + selectedRoom.width) * pxPerMeter - 5}
              y={(selectedRoom.y + selectedRoom.height) * pxPerMeter - 5}
              width={10}
              height={10}
              fill="#FFFFFF"
              stroke="#2563EB"
              strokeWidth={2}
              className="cursor-nwse-resize"
              onPointerDown={(e) => {
                e.stopPropagation();
                const raw = clientToMeters(e.clientX, e.clientY);
                preDragFloorRef.current = floor;
                setDragState({
                  kind: 'resize_room',
                  id: selectedRoom.id,
                  origW: selectedRoom.width,
                  origH: selectedRoom.height,
                  startMx: raw.x,
                  startMy: raw.y,
                });
              }}
            />
          )}

          {/* Active Drawing Previews */}
          {dragState?.kind === 'draw_wall' && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={dragState.x1 * pxPerMeter}
                y1={dragState.y1 * pxPerMeter}
                x2={dragState.x2 * pxPerMeter}
                y2={dragState.y2 * pxPerMeter}
                stroke={WALL_MATERIALS[activeWallMaterial]?.strokeColor || '#2563EB'}
                strokeWidth={4}
                strokeLinecap="round"
              />
              <text
                x={((dragState.x1 + dragState.x2) / 2) * pxPerMeter}
                y={((dragState.y1 + dragState.y2) / 2) * pxPerMeter - 10}
                textAnchor="middle"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
                fill="#1D4ED8"
              >
                {distanceBetween(dragState.x1, dragState.y1, dragState.x2, dragState.y2).toFixed(1)}m
              </text>
            </g>
          )}

          {dragState?.kind === 'draw_room' && (
            <g style={{ pointerEvents: 'none' }}>
              <rect
                x={Math.min(dragState.x1, dragState.x2) * pxPerMeter}
                y={Math.min(dragState.y1, dragState.y2) * pxPerMeter}
                width={Math.abs(dragState.x2 - dragState.x1) * pxPerMeter}
                height={Math.abs(dragState.y2 - dragState.y1) * pxPerMeter}
                fill="rgba(37,99,235,0.08)"
                stroke="#2563EB"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
              <text
                x={((dragState.x1 + dragState.x2) / 2) * pxPerMeter}
                y={((dragState.y1 + dragState.y2) / 2) * pxPerMeter}
                textAnchor="middle"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
                fill="#1D4ED8"
              >
                {Math.abs(dragState.x2 - dragState.x1).toFixed(1)}m ×{' '}
                {Math.abs(dragState.y2 - dragState.y1).toFixed(1)}m
              </text>
            </g>
          )}

          {dragState?.kind === 'draw_dim' && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={dragState.x1 * pxPerMeter}
                y1={dragState.y1 * pxPerMeter}
                x2={dragState.x2 * pxPerMeter}
                y2={dragState.y2 * pxPerMeter}
                stroke="#2563EB"
                strokeWidth={3}
              />
              <text
                x={((dragState.x1 + dragState.x2) / 2) * pxPerMeter}
                y={((dragState.y1 + dragState.y2) / 2) * pxPerMeter - 10}
                textAnchor="middle"
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={600}
                fill="#1D4ED8"
              >
                {distanceBetween(dragState.x1, dragState.y1, dragState.x2, dragState.y2).toFixed(1)}m
              </text>
            </g>
          )}

          {dragState?.kind === 'calibrate_line' && (
            <g style={{ pointerEvents: 'none' }}>
              <line
                x1={dragState.x1 * pxPerMeter}
                y1={dragState.y1 * pxPerMeter}
                x2={dragState.x2 * pxPerMeter}
                y2={dragState.y2 * pxPerMeter}
                stroke="#D97706"
                strokeWidth={3}
                strokeDasharray="6 3"
              />
            </g>
          )}

          {activeTool === 'cable' &&
            cableStartNodeId &&
            hoverMeters &&
            (() => {
              const startNode = floor.nodes.find((n) => n.id === cableStartNodeId);
              if (!startNode) return null;
              return (
                <line
                  x1={startNode.x * pxPerMeter}
                  y1={startNode.y * pxPerMeter}
                  x2={hoverMeters.x * pxPerMeter}
                  y2={hoverMeters.y * pxPerMeter}
                  stroke="#7C3AED"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  style={{ pointerEvents: 'none' }}
                />
              );
            })()}
        </g>
      </svg>

      {/* Active tool prompt banner */}
      {(activeTool === 'cable' ||
        activeTool === 'calibrate' ||
        activeTool === 'pan_underlay' ||
        activeTool === 'support') && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs px-3.5 py-1.5 rounded-md shadow-sm flex items-center gap-3">
          {activeTool === 'cable' && (
            <span>
              {cableStartNodeId
                ? 'Klik perangkat tujuan untuk menyambung kabel (Esc batal)'
                : 'Klik Switch / Gateway asal terlebih dahulu'}
            </span>
          )}
          {activeTool === 'calibrate' && (
            <span>Tarik garis di atas garis ukuran pada gambar sketsa untuk kalibrasi skala</span>
          )}
          {activeTool === 'pan_underlay' && (
            <span>Seret gambar sketsa kasar agar sejajar dengan grid kanvas</span>
          )}
          {activeTool === 'support' && (
            <span>
              Klik area kanvas untuk menempatkan {SUPPORT_CATALOG[activeSupportType].label}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setCableStartNodeId(null);
              onChangeTool('select');
            }}
            className="text-slate-300 hover:text-white underline"
          >
            Selesai
          </button>
        </div>
      )}

      {/* Scale Calibration Input Dialog */}
      {calibrationDraft && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 bg-white border border-slate-200 rounded-lg shadow-md p-4 w-72 z-20">
          <form onSubmit={applyCalibration} className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Kalibrasi Skala Gambar</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Panjang garis di kanvas saat ini{' '}
                <span className="font-mono tabular-nums">
                  {calibrationDraft.measuredMeters.toFixed(1)}m
                </span>
                . Masukkan panjang sebenarnya pada sketsa:
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={calibrationDraft.realMetersInput}
                onChange={(e) =>
                  setCalibrationDraft({ ...calibrationDraft, realMetersInput: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                autoFocus
              />
              <span className="text-xs text-slate-600 font-mono">meter</span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCalibrationDraft(null)}
                className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 rounded"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                Terapkan Skala
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom Floating Canvas Controls */}
      <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-xs text-xs text-slate-600">
          <button
            type="button"
            onClick={onToggleGrid}
            className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors whitespace-nowrap ${
              showGrid ? 'bg-slate-100 text-slate-900 font-medium' : 'hover:bg-slate-50'
            }`}
            title="Tampilkan Grid Meter"
          >
            <Grid className="w-3.5 h-3.5" />
            Grid
          </button>
          <button
            type="button"
            onClick={onToggleSnap}
            className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors whitespace-nowrap ${
              snapEnabled ? 'bg-slate-100 text-slate-900 font-medium' : 'hover:bg-slate-50'
            }`}
            title="Snap ke Grid"
          >
            <Magnet className="w-3.5 h-3.5" />
            Snap {floor.gridSizeMeters}m
          </button>
          <button
            type="button"
            onClick={onToggleCoverage}
            className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors whitespace-nowrap ${
              showCoverage ? 'bg-orange-50 text-orange-700 font-medium' : 'hover:bg-slate-50'
            }`}
            title="Radius Jangkauan AP"
          >
            <Radio className="w-3.5 h-3.5" />
            Radius AP
          </button>
          {(showCoverage || showHeatmap) && (
            <button
              type="button"
              onClick={() => onChangeBand(wifiBand === '5GHz' ? '2.4GHz' : '5GHz')}
              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap"
              title="Ganti Band Frekuensi RF"
            >
              {wifiBand}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCables}
            className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors whitespace-nowrap ${
              showCables ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-50'
            }`}
            title="Tampilkan Jalur Kabel"
          >
            <Cable className="w-3.5 h-3.5" />
            Kabel
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1 shadow-xs text-xs text-slate-600">
          {hoverMeters && (
            <span className="font-mono tabular-nums text-slate-500 pr-2 border-r border-slate-200">
              {hoverMeters.x.toFixed(1)}m, {hoverMeters.y.toFixed(1)}m
            </span>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, z * 0.85))}
            className="p-1 hover:bg-slate-100 rounded"
            title="Perkecil"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums w-11 text-center text-slate-800">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.0, z * 1.15))}
            className="p-1 hover:bg-slate-100 rounded"
            title="Perbesar"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToViewport}
            className="p-1 hover:bg-slate-100 rounded border-l border-slate-200 pl-2"
            title="Sesuaikan Layar"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
