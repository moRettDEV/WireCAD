import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import { AssetsPanel } from './AssetsPanel';
import { CanvasView } from './CanvasView';
import { PropertiesPanel } from './PropertiesPanel';
import { Toolbar } from './Toolbar';
import { Icon } from './Icon';
import { CanvasEngine } from '../engine/canvasEngine';
import { useAppStore } from '../state/appStore';
import { findClosestPointHit, hitTestPoint, hitTestInstance } from '../engine/canvasHitTest';
import type { Bounds, XY } from '../shared/math';
import { exportSchemaToJson } from '../engine/canvasExport';
import { buildGuidedWirePath, findClosestWirePoint, findClosestWireSegment, getWireMidpoint, insertWirePoint, resolvePointPosition, resolveWirePoints } from '../shared/wireGeometry';
import { snapPoint } from '../shared/math';
import type { SectionHandle } from '../domain/types';
import { CustomComponentModal, assetToCustomComponentDraft, createEmptyDraft, serializeCustomComponentDraft, type CustomComponentDraft } from './CustomComponentModal';
import copyIcon from './icons/20px/outline/facilities/copy-20.svg';
import trashIcon from './icons/20px/outline/facilities/trash-20.svg';

interface ViewportProps {
  $isPanning: boolean;
  $tool: string;
}

const Shell = styled.div`
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const Workspace = styled.div`
  flex: 1;
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr) 320px;
  min-height: 0;
  overflow: hidden;
`;

const Center = styled.main`
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
`;

const Overlay = styled.div`
  position: absolute;
  left: 12px;
  bottom: 12px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(23, 26, 33, 0.88);
  color: #a7b1c2;
  pointer-events: none;
`;

const CanvasContextMenu = styled.div`
  position: fixed;
  z-index: 120;
  width: 220px;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(23, 26, 33, 0.98);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.4);
`;

const CanvasContextMenuButton = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: 0;
  background: transparent;
  color: #e8ecf3;
  border-radius: 10px;
  padding: 10px 12px;
  text-align: left;

  &:hover {
    background: rgba(91, 140, 255, 0.16);
  }
`;

const CanvasContextMenuLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`;

const CanvasContextMenuIcon = styled(Icon)`
  width: 16px;
  height: 16px;
`;

const CanvasContextMenuDivider = styled.div`
  height: 1px;
  margin: 6px 0;
  background: rgba(255, 255, 255, 0.08);
`;

const Viewport = styled.div<ViewportProps>`
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  touch-action: none;
  overscroll-behavior: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: ${({ $isPanning, $tool }) => ($isPanning ? 'grabbing' : $tool === 'section' ? 'crosshair' : 'default')};
`;

const HiddenInput = styled.input`
  display: none;
`;

const sectionHandleTolerance = 8;
const MAX_ZOOM = 10;

interface WireEditState {
  wireId: string;
  pointIndex: number;
}

interface WireHoverTarget {
  wireId: string;
  kind: 'point' | 'segment';
  pointIndex?: number;
  segmentIndex?: number;
}

interface SectionEditState {
  sectionId: string;
  handle: SectionHandle | null;
  startBounds: Bounds;
}

interface SectionHoverTarget {
  sectionId: string;
  handle: SectionHandle | null;
  bounds: Bounds;
}

interface CanvasContextMenuState {
  x: number;
  y: number;
  instanceId: string;
}

interface WebKitGestureEvent extends Event {
  scale: number;
}

const downloadText = (content: string, fileName: string, mimeType: string): void => {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};

const downloadDataUrl = (dataUrl: string, fileName: string): void => {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.click();
};

interface WheelLikeEvent {
  currentTarget: EventTarget & HTMLElement;
  clientX: number;
  clientY: number;
  deltaMode: number;
  deltaX: number;
  deltaY: number;
  metaKey: boolean;
  ctrlKey: boolean;
  preventDefault: () => void;
}

export const App = (): ReactElement => {
  const engineRef = useRef<CanvasEngine | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const spacePressedRef = useRef(false);
  const dragStartPositionsRef = useRef<Map<string, XY> | null>(null);
  const dragAxisLockRef = useRef<'x' | 'y' | null>(null);
  const sectionEditRef = useRef<SectionEditState | null>(null);
  const sectionDragRef = useRef<{ sectionId: string; startBounds: Bounds; startPoint: XY } | null>(null);
  const [importSeed, setImportSeed] = useState(0);
  const [wireEdit, setWireEdit] = useState<WireEditState | null>(null);
  const [activeBlueprintId, setActiveBlueprintId] = useState<string | null>(null);
  const [canvasContextMenu, setCanvasContextMenu] = useState<CanvasContextMenuState | null>(null);
  const canvasContextMenuRef = useRef<HTMLDivElement | null>(null);
  const [customComponentEditor, setCustomComponentEditor] = useState<{ mode: 'create' | 'edit'; assetId: string | null; draft: CustomComponentDraft } | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  const schema = useAppStore((state) => state.schema);
  const canvas = useAppStore((state) => state.canvas);
  const selection = useAppStore((state) => state.selection);
  const tool = useAppStore((state) => state.tool);
  const simulation = useAppStore((state) => state.simulation);
  const toggleSimulation = useAppStore((state) => state.toggleSimulation);
  const clearSimulation = useAppStore((state) => state.clearSimulation);
  const setSelection = useAppStore((state) => state.setSelection);
  const setTool = useAppStore((state) => state.setTool);
  const clearSelection = useAppStore((state) => state.clearSelection);
  const setInteraction = useAppStore((state) => state.setInteraction);
  const resetInteraction = useAppStore((state) => state.resetInteraction);
  const updateSection = useAppStore((state) => state.updateSection);
  const addAsset = useAppStore((state) => state.addAsset);
  const updateAsset = useAppStore((state) => state.updateAsset);
  const updateAssetPoints = useAppStore((state) => state.updateAssetPoints);
  const addSection = useAppStore((state) => state.addSection);
  const routeAllWires = useAppStore((state) => state.routeAllWires);
  const compactSchema = useAppStore((state) => state.compactSchema);
  const setOffset = useAppStore((state) => state.setOffset);
  const setZoom = useAppStore((state) => state.setZoom);
  const addWire = useAppStore((state) => state.addWire);
  const duplicateSelected = useAppStore((state) => state.duplicateSelected);
  const saveToLocalStorage = useAppStore((state) => state.saveToLocalStorage);
  const loadFromLocalStorage = useAppStore((state) => state.loadFromLocalStorage);
  const editorMode = useAppStore((state) => state.editorMode);
  const isPanning = useAppStore((state) => state.interaction.mode === 'panning');

  const activeBlueprint = useMemo(
    () => schema.assets.find((asset) => asset.id === activeBlueprintId && (asset.kind === 'blueprint' || asset.type === 'blueprint')) ?? null,
    [activeBlueprintId, schema.assets],
  );
  const workspaceLabel = activeBlueprint ? `${activeBlueprint.name} / Blueprint` : 'Project workspace';
  const workspaceKind = activeBlueprint ? 'blueprint' : 'project';
  const isReadOnly = editorMode === 'view' || isMobileViewport;

  const selectedWire = useMemo(() => {
    if (selection.kind !== 'wire' || selection.ids.length === 0) {
      return null;
    }

    return schema.wires.find((wire) => selection.ids.includes(wire.id)) ?? null;
  }, [schema.wires, selection.ids, selection.kind]);

  const centerViewportOnWorldPoint = useCallback((point: XY, zoomOverride?: number) => {
    if (!engineRef.current) {
      return;
    }

    const rect = engineRef.current.getCanvasRect();
    const nextZoom = zoomOverride ?? canvas.zoom;
    setOffset({ x: rect.width / 2 - point.x * nextZoom, y: rect.height / 2 - point.y * nextZoom });
    if (zoomOverride !== undefined) {
      setZoom(nextZoom);
    }
  }, [canvas.zoom, setOffset, setZoom]);

  const centerViewportOnBounds = useCallback((bounds: { x: number; y: number; width: number; height: number }, fit = false) => {
    const centerPoint = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    if (!engineRef.current) {
      return;
    }

    if (!fit) {
      centerViewportOnWorldPoint(centerPoint);
      return;
    }

    const rect = engineRef.current.getCanvasRect();
    const margin = 80;
    const zoomX = (rect.width - margin * 2) / Math.max(1, bounds.width);
    const zoomY = (rect.height - margin * 2) / Math.max(1, bounds.height);
    const nextZoom = Math.max(0.25, Math.min(MAX_ZOOM, Math.min(zoomX, zoomY)));
    centerViewportOnWorldPoint(centerPoint, nextZoom);
  }, [centerViewportOnWorldPoint]);

  const handleOpenBlueprint = useCallback((assetId: string) => {
    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset || asset.kind !== 'blueprint') {
      return;
    }

    setActiveBlueprintId(asset.id);
    setSelection({ kind: 'asset', ids: [asset.id] });
    clearSimulation();
  }, [clearSimulation, schema.assets, setSelection]);

  const handleBackToProject = useCallback(() => {
    setActiveBlueprintId(null);
    clearSimulation();
  }, [clearSimulation]);

  const handleCloseCanvasContextMenu = useCallback(() => {
    setCanvasContextMenu(null);
  }, []);

  const handleCanvasContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!engineRef.current || isReadOnly) {
      setCanvasContextMenu(null);
      return;
    }

    const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
    const hit = hitTestPoint(schema, point);

    if (hit.kind === 'instance' && hit.id) {
      setSelection({ kind: 'instance', ids: [hit.id] });
      setCanvasContextMenu({ x: event.clientX, y: event.clientY, instanceId: hit.id });
      return;
    }

    setCanvasContextMenu(null);
  }, [isReadOnly, schema, setSelection]);

  const handleDuplicateCanvasInstance = useCallback(() => {
    if (!canvasContextMenu) {
      return;
    }

    const store = useAppStore.getState();
    store.setSelection({ kind: 'instance', ids: [canvasContextMenu.instanceId] });
    store.duplicateSelected();
    setCanvasContextMenu(null);
  }, [canvasContextMenu]);

  const handleDeleteCanvasInstance = useCallback(() => {
    if (!canvasContextMenu) {
      return;
    }

    const store = useAppStore.getState();
    store.setSelection({ kind: 'instance', ids: [canvasContextMenu.instanceId] });
    store.deleteSelected();
    setCanvasContextMenu(null);
  }, [canvasContextMenu]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      if (canvasContextMenuRef && canvasContextMenuRef.current && event.target && canvasContextMenuRef.current.contains(event.target as Node)) {
        return;
      }
      setCanvasContextMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setCanvasContextMenu(null);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleCreateCustomAsset = useCallback(() => {
    setCustomComponentEditor({ mode: 'create', assetId: null, draft: createEmptyDraft() });
  }, []);

  const handleEditCustomAsset = useCallback((assetId: string) => {
    const asset = schema.assets.find((item) => item.id === assetId && item.kind === 'custom');
    if (!asset) {
      return;
    }

    setSelection({ kind: 'asset', ids: [asset.id] });
    setCustomComponentEditor({ mode: 'edit', assetId: asset.id, draft: assetToCustomComponentDraft(asset) });
  }, [schema.assets, setSelection]);

  const handleSaveCustomComponent = useCallback((draft: CustomComponentDraft) => {
    const serialized = serializeCustomComponentDraft(draft);
    if (customComponentEditor?.mode === 'edit' && customComponentEditor.assetId) {
      updateAsset(customComponentEditor.assetId, serialized.asset);
      updateAssetPoints(customComponentEditor.assetId, serialized.points);
      setSelection({ kind: 'asset', ids: [customComponentEditor.assetId] });
    } else {
      const assetId = addAsset(serialized.asset);
      setSelection({ kind: 'asset', ids: [assetId] });
    }

    setCustomComponentEditor(null);
  }, [addAsset, customComponentEditor, setSelection, updateAsset, updateAssetPoints]);

  const handleCloseCustomComponent = useCallback(() => {
    setCustomComponentEditor(null);
  }, []);

  const createSectionAtViewport = useCallback(() => {
    if (!engineRef.current) {
      return;
    }

    const rect = engineRef.current.getCanvasRect();
    const centerX = (rect.width / 2 - canvas.offset.x) / canvas.zoom;
    const centerY = (rect.height / 2 - canvas.offset.y) / canvas.zoom;
    const sectionId = addSection({
      name: 'New area',
      bounds: { x: centerX - 180, y: centerY - 120, width: 360, height: 240 },
    });
    setSelection({ kind: 'section', ids: [sectionId] });
  }, [addSection, canvas.offset.x, canvas.offset.y, canvas.zoom, setSelection]);

  const normalizeBounds = useCallback((start: XY, current: XY): Bounds => ({
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    width: Math.abs(current.x - start.x),
    height: Math.abs(current.y - start.y),
  }), []);

  const pointInBounds = useCallback((point: XY, bounds: Bounds): boolean => (
    point.x >= bounds.x
    && point.x <= bounds.x + bounds.width
    && point.y >= bounds.y
    && point.y <= bounds.y + bounds.height
  ), []);

  const segmentIntersectsBounds = useCallback((start: XY, end: XY, bounds: Bounds): boolean => {
    if (pointInBounds(start, bounds) || pointInBounds(end, bounds)) {
      return true;
    }

    const edges: Array<[XY, XY]> = [
      [{ x: bounds.x, y: bounds.y }, { x: bounds.x + bounds.width, y: bounds.y }],
      [{ x: bounds.x + bounds.width, y: bounds.y }, { x: bounds.x + bounds.width, y: bounds.y + bounds.height }],
      [{ x: bounds.x + bounds.width, y: bounds.y + bounds.height }, { x: bounds.x, y: bounds.y + bounds.height }],
      [{ x: bounds.x, y: bounds.y + bounds.height }, { x: bounds.x, y: bounds.y }],
    ];

    const orientation = (a: XY, b: XY, c: XY): number => {
      const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
      if (Math.abs(value) < 1e-9) return 0;
      return value > 0 ? 1 : 2;
    };

    const onSegment = (a: XY, b: XY, c: XY): boolean => (
      Math.min(a.x, c.x) <= b.x && b.x <= Math.max(a.x, c.x)
      && Math.min(a.y, c.y) <= b.y && b.y <= Math.max(a.y, c.y)
    );

    const segmentsIntersect = (p1: XY, q1: XY, p2: XY, q2: XY): boolean => {
      const o1 = orientation(p1, q1, p2);
      const o2 = orientation(p1, q1, q2);
      const o3 = orientation(p2, q2, p1);
      const o4 = orientation(p2, q2, q1);

      if (o1 !== o2 && o3 !== o4) {
        return true;
      }

      if (o1 === 0 && onSegment(p1, p2, q1)) return true;
      if (o2 === 0 && onSegment(p1, q2, q1)) return true;
      if (o3 === 0 && onSegment(p2, p1, q2)) return true;
      if (o4 === 0 && onSegment(p2, q1, q2)) return true;
      return false;
    };

    return edges.some(([edgeStart, edgeEnd]) => segmentsIntersect(start, end, edgeStart, edgeEnd));
  }, [pointInBounds]);

  const wireIntersectsBounds = useCallback((wire: typeof schema.wires[number], bounds: Bounds): boolean => {
    const resolvedPath = resolveWirePoints(schema, wire);
    if (resolvedPath.some((point) => pointInBounds(point, bounds))) {
      return true;
    }

    for (let index = 1; index < resolvedPath.length; index += 1) {
      if (segmentIntersectsBounds(resolvedPath[index - 1], resolvedPath[index], bounds)) {
        return true;
      }
    }

    return false;
  }, [pointInBounds, schema, segmentIntersectsBounds]);

  const findSectionHoverTarget = useCallback((point: XY): SectionHoverTarget | null => {
    // if the pointer is over a point or an instance, don't treat the click as a section hit
    if (findClosestPointHit(schema, point, 28)) {
      return null;
    }
    if (hitTestInstance(schema, point)) {
      return null;
    }

    for (let index = schema.sections.length - 1; index >= 0; index -= 1) {
      const section = schema.sections[index];
      const bounds = section.bounds;
      const withinExtendedBounds = point.x >= bounds.x - sectionHandleTolerance && point.x <= bounds.x + bounds.width + sectionHandleTolerance && point.y >= bounds.y - sectionHandleTolerance && point.y <= bounds.y + bounds.height + sectionHandleTolerance;
      if (!withinExtendedBounds) {
        continue;
      }

      const onLeft = Math.abs(point.x - bounds.x) <= sectionHandleTolerance;
      const onRight = Math.abs(point.x - (bounds.x + bounds.width)) <= sectionHandleTolerance;
      const onTop = Math.abs(point.y - bounds.y) <= sectionHandleTolerance;
      const onBottom = Math.abs(point.y - (bounds.y + bounds.height)) <= sectionHandleTolerance;

      let handle: SectionHandle | null = null;
      if (onTop && onLeft) handle = 'nw';
      else if (onTop && onRight) handle = 'ne';
      else if (onBottom && onLeft) handle = 'sw';
      else if (onBottom && onRight) handle = 'se';
      else if (onTop) handle = 'n';
      else if (onBottom) handle = 's';
      else if (onLeft) handle = 'w';
      else if (onRight) handle = 'e';

      if (handle || (point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height)) {
        return { sectionId: section.id, handle, bounds };
      }
    }

    return null;
  }, [schema.sections]);

  const resizeSectionBounds = useCallback((startBounds: Bounds, handle: SectionHandle, point: XY): Bounds => {
    let x = startBounds.x;
    let y = startBounds.y;
    let width = startBounds.width;
    let height = startBounds.height;

    if (handle.includes('w')) {
      const right = x + width;
      x = Math.min(point.x, right - 32);
      width = right - x;
    }
    if (handle.includes('e')) {
      width = Math.max(32, point.x - x);
    }
    if (handle.includes('n')) {
      const bottom = y + height;
      y = Math.min(point.y, bottom - 32);
      height = bottom - y;
    }
    if (handle.includes('s')) {
      height = Math.max(32, point.y - y);
    }

    return { x, y, width, height };
  }, []);

  const clearSectionEdit = useCallback(() => {
    sectionEditRef.current = null;
  }, []);

  const beginSectionDraw = useCallback((startPoint: XY, pointerId: number) => {
    sectionEditRef.current = null;
    setSelection({ kind: 'section', ids: [] });
    setInteraction({
      mode: 'section-draw',
      pointerId,
      start: startPoint,
      current: startPoint,
      sectionDraft: { start: startPoint, current: startPoint },
      sectionResizeId: null,
      sectionResizeHandle: null,
    });
  }, [setInteraction, setSelection]);

  const beginSectionResize = useCallback((sectionId: string, handle: SectionHandle, bounds: Bounds, startPoint: XY, pointerId: number) => {
    sectionEditRef.current = { sectionId, handle, startBounds: bounds };
    useAppStore.getState().beginHistoryBatch();
    setSelection({ kind: 'section', ids: [sectionId] });
    setInteraction({
      mode: 'section-resize',
      pointerId,
      start: startPoint,
      current: startPoint,
      sectionDraft: { start: startPoint, current: startPoint },
      sectionResizeId: sectionId,
      sectionResizeHandle: handle,
    });
  }, [setInteraction, setSelection]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const updateMode = (): void => {
      const nextIsMobile = window.innerWidth < 900;
      setIsMobileViewport(nextIsMobile);
      if (nextIsMobile) {
        useAppStore.getState().setEditorMode('view');
      }
    };

    updateMode();
    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, []);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    clearSelection();
    resetInteraction();
    setWireEdit(null);
    setTool('select');
    clearSimulation();
  }, [clearSelection, clearSimulation, resetInteraction, setOffset, setTool, setZoom]);

  const onCanvasReady = useCallback((engine: CanvasEngine) => {
    engineRef.current = engine;
  }, []);

  const updateWirePointPosition = useCallback((wireId: string, pointIndex: number, point: XY) => {
    const state = useAppStore.getState();
    const wire = state.schema.wires.find((item) => item.id === wireId);
    if (!wire || pointIndex <= 0 || pointIndex >= wire.path.length - 1) {
      return;
    }

    const nextPoint = state.canvas.snapToGrid ? snapPoint(point, 10) : point;
    const nextPath = buildGuidedWirePath(state.schema, wire, nextPoint).map((wirePoint) => ({
      id: crypto.randomUUID(),
      x: wirePoint.x,
      y: wirePoint.y,
    }));
    state.updateWirePath(wireId, nextPath);
  }, []);

  const insertWirePointAt = useCallback((wireId: string, segmentIndex: number, point: XY) => {
    const state = useAppStore.getState();
    const wire = state.schema.wires.find((item) => item.id === wireId);
    if (!wire || segmentIndex < 0 || segmentIndex >= wire.path.length - 1) {
      return null;
    }

    const nextPoint = state.canvas.snapToGrid ? snapPoint(point, 10) : point;
    const nextPath = insertWirePoint(wire.path, segmentIndex, nextPoint);
    state.updateWirePath(wireId, nextPath);
    return segmentIndex + 1;
  }, []);

  const findWireHoverTarget = useCallback((point: XY): WireHoverTarget | null => {
    let closestPointTarget: WireHoverTarget | null = null;
    let closestPointDistance = Number.POSITIVE_INFINITY;
    let closestSegmentTarget: WireHoverTarget | null = null;
    let closestSegmentDistance = Number.POSITIVE_INFINITY;

    for (const wire of schema.wires) {
      const resolvedPath = resolveWirePoints(schema, wire);
      const pointHit = findClosestWirePoint(resolvedPath, point, 10);
      if (pointHit && pointHit.pointIndex > 0 && pointHit.pointIndex < resolvedPath.length - 1 && pointHit.distance < closestPointDistance) {
        closestPointDistance = pointHit.distance;
        closestPointTarget = { wireId: wire.id, kind: 'point', pointIndex: pointHit.pointIndex };
      }

      const segmentHit = findClosestWireSegment(resolvedPath, point);
      if (segmentHit && segmentHit.distance <= 10 && segmentHit.distance < closestSegmentDistance) {
        closestSegmentDistance = segmentHit.distance;
        closestSegmentTarget = { wireId: wire.id, kind: 'segment', segmentIndex: segmentHit.segmentIndex };
      }
    }

    if (closestPointTarget && closestPointDistance <= closestSegmentDistance) {
      return closestPointTarget;
    }

    return closestSegmentTarget;
  }, [schema]);

  const beginWirePointDrag = useCallback((wireId: string, pointIndex: number) => {
    const state = useAppStore.getState();
    const wire = state.schema.wires.find((item) => item.id === wireId);
    if (!wire || pointIndex <= 0 || pointIndex >= wire.path.length - 1) {
      return;
    }

    state.beginHistoryBatch();
    setSelection({ kind: 'wire', ids: [wireId] });
    setWireEdit({ wireId, pointIndex });
  }, [setSelection]);

  const beginWireSegmentDrag = useCallback((wireId: string, segmentIndex: number, point: XY) => {
    useAppStore.getState().beginHistoryBatch();
    const insertedPointIndex = insertWirePointAt(wireId, segmentIndex, point);
    if (insertedPointIndex === null) {
      return;
    }

    beginWirePointDrag(wireId, insertedPointIndex);
  }, [beginWirePointDrag, insertWirePointAt]);

  const clearInstanceDragState = useCallback(() => {
    dragStartPositionsRef.current = null;
    dragAxisLockRef.current = null;
  }, []);

  const removeWirePoint = useCallback((wireId: string, pointIndex: number) => {
    const state = useAppStore.getState();
    const wire = state.schema.wires.find((item) => item.id === wireId);
    if (!wire || pointIndex <= 0 || pointIndex >= wire.path.length - 1 || wire.path.length <= 3) {
      return false;
    }

    const nextPath = wire.path.filter((_, index) => index !== pointIndex);
    state.updateWirePath(wireId, nextPath);
    return true;
  }, []);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!engineRef.current || isReadOnly) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
    const hit = hitTestPoint(schema, point);
    const pointHit = findClosestPointHit(schema, point);
    const hoverTarget = findWireHoverTarget(point);
    const sectionHoverTarget = findSectionHoverTarget(point);
    const canWireConnect = tool === 'wire' || tool === 'select';
    const canEditWirePath = tool === 'wire';

    if (canWireConnect && event.button === 0) {
      const wirePointHit = hit.kind === 'point' ? hit : pointHit;

      if (wirePointHit?.kind === 'point' && wirePointHit.pointRef) {
        if (wirePointHit.id) {
          setSelection({ kind: 'point', ids: [wirePointHit.id] });
        }
        const startPosition = wirePointHit.id ? resolvePointPosition(schema, wirePointHit.id) ?? point : point;
        setInteraction({
          mode: 'wiring',
          pointerId: event.pointerId,
          start: startPosition,
          current: point,
          wireDraft: [
            { id: crypto.randomUUID(), x: startPosition.x, y: startPosition.y },
            { id: crypto.randomUUID(), x: point.x, y: point.y },
          ],
          wireStartPointId: wirePointHit.id,
          wireStartPointRef: wirePointHit.pointRef,
        });
        return;
      }
    }

    if (canEditWirePath && event.button === 0 && hoverTarget && (event.metaKey || event.ctrlKey)) {
      if (hoverTarget.kind === 'point' && hoverTarget.pointIndex !== undefined) {
        const removed = removeWirePoint(hoverTarget.wireId, hoverTarget.pointIndex);
        if (removed) {
          setSelection({ kind: 'wire', ids: [hoverTarget.wireId] });
          setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point, hoverWireId: hoverTarget.wireId, hoverPointIndex: hoverTarget.pointIndex, hoverSegmentIndex: null });
          return;
        }
      }

      if (hoverTarget.kind === 'segment' && hoverTarget.segmentIndex !== undefined) {
        const insertedPointIndex = insertWirePointAt(hoverTarget.wireId, hoverTarget.segmentIndex, point);
        if (insertedPointIndex !== null) {
          setSelection({ kind: 'wire', ids: [hoverTarget.wireId] });
          setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point, hoverWireId: hoverTarget.wireId, hoverPointIndex: insertedPointIndex, hoverSegmentIndex: hoverTarget.segmentIndex });
          return;
        }
      }
    }

    if (canEditWirePath && event.button === 0 && hoverTarget && !event.metaKey && !event.ctrlKey) {
      if (hoverTarget.kind === 'point' && hoverTarget.pointIndex !== undefined) {
        beginWirePointDrag(hoverTarget.wireId, hoverTarget.pointIndex);
        setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point, hoverWireId: hoverTarget.wireId, hoverPointIndex: hoverTarget.pointIndex, hoverSegmentIndex: null });
        return;
      }

      if (hoverTarget.kind === 'segment' && hoverTarget.segmentIndex !== undefined) {
        beginWireSegmentDrag(hoverTarget.wireId, hoverTarget.segmentIndex, point);
        setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point, hoverWireId: hoverTarget.wireId, hoverPointIndex: null, hoverSegmentIndex: hoverTarget.segmentIndex });
        return;
      }
    }

    if (event.button === 0 && tool === 'section') {
      if (sectionHoverTarget?.handle) {
        beginSectionResize(sectionHoverTarget.sectionId, sectionHoverTarget.handle, sectionHoverTarget.bounds, point, event.pointerId);
        return;
      }

      beginSectionDraw(point, event.pointerId);
      return;
    }

    if (canEditWirePath && event.button === 0) {
      if (hit.kind === 'wire' && hit.id) {
        if (event.metaKey || event.ctrlKey) {
          setSelection({ kind: 'wire', ids: [hit.id] });
        }
        setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point });
        return;
      }

      setInteraction({ mode: 'panning', pointerId: event.pointerId, start: point, current: point });
      return;
    }

    if (tool === 'select') {
      // start moving section when clicking inside its body (not on handles)
      if (event.button === 0 && sectionHoverTarget && !sectionHoverTarget.handle) {
        // ensure not clicking an instance inside
        if (hit.kind !== 'instance') {
          useAppStore.getState().beginHistoryBatch();
          setSelection({ kind: 'section', ids: [sectionHoverTarget.sectionId] });
          sectionDragRef.current = { sectionId: sectionHoverTarget.sectionId, startBounds: sectionHoverTarget.bounds, startPoint: point };
          setInteraction({ mode: 'dragging', pointerId: event.pointerId, start: point, current: point });
          return;
        }
      }
      if (event.button === 0 && sectionHoverTarget?.handle && sectionHoverTarget.sectionId) {
        beginSectionResize(sectionHoverTarget.sectionId, sectionHoverTarget.handle, sectionHoverTarget.bounds, point, event.pointerId);
        return;
      }

      if (hit.kind === 'instance' && hit.id) {
        const selectedIds = selection.kind === 'instance' && selection.ids.includes(hit.id)
          ? selection.ids
          : event.shiftKey && selection.kind === 'instance'
            ? Array.from(new Set([...selection.ids, hit.id]))
            : event.metaKey || event.ctrlKey
              ? (selection.kind === 'instance' && selection.ids.includes(hit.id) ? selection.ids.filter((selectedId) => selectedId !== hit.id) : [...selection.ids, hit.id])
              : [hit.id];

        const shouldDuplicate = event.altKey;

        if (event.metaKey || event.ctrlKey) {
          setSelection({ kind: 'instance', ids: selectedIds });
        } else if (event.shiftKey && selection.kind === 'instance') {
          setSelection({ kind: 'instance', ids: selectedIds });
        } else {
          setSelection({ kind: 'instance', ids: selectedIds });
        }

        useAppStore.getState().beginHistoryBatch();
        if (shouldDuplicate) {
          duplicateSelected();
        }
        const currentState = useAppStore.getState();
        const dragSelectionIds = shouldDuplicate ? currentState.selection.ids : selectedIds;
        dragStartPositionsRef.current = new Map(dragSelectionIds.map((id) => {
          const instance = currentState.schema.instances.find((item) => item.id === id);
          return [id, instance ? { x: instance.position.x, y: instance.position.y } : { x: 0, y: 0 }];
        }));
        dragAxisLockRef.current = null;
        setInteraction({ mode: 'dragging', pointerId: event.pointerId, start: point, current: point });
        return;
      }

      if (hit.kind === 'section' && hit.id) {
        setSelection({ kind: 'section', ids: [hit.id] });
        return;
      }

      if (hit.kind === 'wire' && hit.id) {
        const selectedIds = selection.kind === 'wire' && selection.ids.includes(hit.id)
          ? selection.ids
          : event.shiftKey && selection.kind === 'wire'
            ? Array.from(new Set([...selection.ids, hit.id]))
            : event.metaKey || event.ctrlKey
              ? (selection.kind === 'wire' && selection.ids.includes(hit.id) ? selection.ids.filter((selectedId) => selectedId !== hit.id) : [...selection.ids, hit.id])
              : [hit.id];

        setSelection({ kind: 'wire', ids: selectedIds });
        setInteraction({ mode: 'idle', pointerId: event.pointerId, start: point, current: point });
        return;
      }

      clearSelection();
      setInteraction({ mode: 'box-select', pointerId: event.pointerId, start: point, current: point });
      return;
    }
    if (event.button === 1 || spacePressedRef.current) {
      setInteraction({ mode: 'panning', pointerId: event.pointerId, start: point, current: point });
    }
  }, [beginWirePointDrag, beginWireSegmentDrag, clearSelection, findWireHoverTarget, insertWirePointAt, isReadOnly, removeWirePoint, schema, selection.ids, selection.kind, setInteraction, setSelection, tool]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!engineRef.current) {
      return;
    }

    const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
    const state = useAppStore.getState();
    const hit = hitTestPoint(schema, point);

    if (wireEdit) {
      updateWirePointPosition(wireEdit.wireId, wireEdit.pointIndex, point);
      return;
    }

    if (state.interaction.mode === 'panning' && state.interaction.start) {
      const delta = { x: point.x - state.interaction.start.x, y: point.y - state.interaction.start.y };
      setOffset({ x: canvas.offset.x + delta.x * canvas.zoom, y: canvas.offset.y + delta.y * canvas.zoom });
      setInteraction({ start: point, current: point });
      return;
    }

    if (state.interaction.mode === 'section-draw' && state.interaction.start) {
      setInteraction({
        current: point,
        sectionDraft: { start: state.interaction.start, current: point },
      });
      return;
    }

    if (state.interaction.mode === 'section-resize') {
      const sectionEdit = sectionEditRef.current;
      if (sectionEdit) {
        const nextBounds = resizeSectionBounds(sectionEdit.startBounds, sectionEdit.handle ?? 'se', point);
        updateSection(sectionEdit.sectionId, { bounds: nextBounds });
        setInteraction({
          current: point,
          sectionDraft: { start: sectionEdit.startBounds, current: point },
        });
      }
      return;
    }

    if (state.interaction.mode === 'dragging' && state.selection.kind === 'section') {
      const dragStart = state.interaction.start ?? point;
      const sectionDrag = sectionDragRef.current;
      if (sectionDrag) {
        const delta = { x: point.x - (sectionDrag.startPoint.x), y: point.y - (sectionDrag.startPoint.y) };
        const nextBounds = { x: sectionDrag.startBounds.x + delta.x, y: sectionDrag.startBounds.y + delta.y, width: sectionDrag.startBounds.width, height: sectionDrag.startBounds.height };
        updateSection(sectionDrag.sectionId, { bounds: nextBounds });
        setInteraction({ current: point, start: dragStart });
      }
      return;
    }

    if (state.interaction.mode === 'dragging' && state.selection.kind === 'instance') {
      const startPoint = state.interaction.start ?? point;
      const rawDelta = { x: point.x - startPoint.x, y: point.y - startPoint.y };
      const shouldLockAxis = event.shiftKey;

      if (!shouldLockAxis) {
        dragAxisLockRef.current = null;
      } else if (!dragAxisLockRef.current) {
        dragAxisLockRef.current = Math.abs(rawDelta.x) >= Math.abs(rawDelta.y) ? 'x' : 'y';
      }

      const constrainedDelta = dragAxisLockRef.current === 'x'
        ? { x: rawDelta.x, y: 0 }
        : dragAxisLockRef.current === 'y'
          ? { x: 0, y: rawDelta.y }
          : rawDelta;

      const dragStartPositions = dragStartPositionsRef.current;
      for (const id of state.selection.ids) {
        const startPosition = dragStartPositions?.get(id) ?? state.schema.instances.find((item) => item.id === id)?.position;
        if (startPosition) {
          state.updateInstancePosition(id, { x: startPosition.x + constrainedDelta.x, y: startPosition.y + constrainedDelta.y });
        }
      }
      setInteraction({ current: point, start: startPoint });
      return;
    }

    if (state.interaction.mode === 'wiring') {
      setInteraction({
        current: point,
        wireDraft: [
          { id: crypto.randomUUID(), x: state.interaction.start?.x ?? point.x, y: state.interaction.start?.y ?? point.y },
          { id: crypto.randomUUID(), x: point.x, y: point.y },
        ],
      });
      return;
    }

    if (state.interaction.mode === 'box-select') {
      setInteraction({ current: point });
      return;
    }

    const hoverInstanceId = hit.kind === 'point' && hit.pointRef
      ? hit.pointRef.instanceId
      : hit.kind === 'instance' && hit.id
        ? hit.id
        : null;

    const hoverTarget = findWireHoverTarget(point);
    if (hoverTarget) {
      setInteraction({
        hoverSectionId: null,
        hoverSectionHandle: null,
        hoverInstanceId,
        hoverWireId: hoverTarget.wireId,
        hoverPointIndex: hoverTarget.kind === 'point' ? hoverTarget.pointIndex ?? null : null,
        hoverSegmentIndex: hoverTarget.kind === 'segment' ? hoverTarget.segmentIndex ?? null : null,
      });
      return;
    }

    const sectionHoverTarget = findSectionHoverTarget(point);
    if (sectionHoverTarget) {
      setInteraction({
        hoverWireId: null,
        hoverPointIndex: null,
        hoverSegmentIndex: null,
        hoverInstanceId,
        hoverSectionId: sectionHoverTarget.sectionId,
        hoverSectionHandle: sectionHoverTarget.handle,
      });
      return;
    }

    setInteraction({ hoverWireId: null, hoverPointIndex: null, hoverSegmentIndex: null, hoverInstanceId, hoverSectionId: null, hoverSectionHandle: null });
  }, [canvas.offset.x, canvas.offset.y, canvas.zoom, findSectionHoverTarget, findWireHoverTarget, resizeSectionBounds, schema, setInteraction, setOffset, updateSection, updateWirePointPosition, wireEdit]);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!engineRef.current) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setWireEdit(null);
    clearInstanceDragState();
    const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
    const state = useAppStore.getState();
    const canWireConnect = tool === 'wire' || tool === 'select';

    if (canWireConnect && state.interaction.mode === 'wiring') {
      const startPointId = state.interaction.wireStartPointId;
      const endHit = hitTestPoint(schema, point);
      const endPointHit = endHit.kind === 'point' ? endHit : findClosestPointHit(schema, point);
      if (startPointId && endPointHit?.kind === 'point' && endPointHit.id && endPointHit.id !== startPointId) {
        addWire({
          fromPointId: startPointId,
          toPointId: endPointHit.id,
          path: [
            { id: crypto.randomUUID(), x: state.interaction.start?.x ?? point.x, y: state.interaction.start?.y ?? point.y },
            { id: crypto.randomUUID(), x: point.x, y: point.y },
          ],
          colorMode: 'single',
          colors: ['#5b8cff'],
          thickness: 1.5,
          crossSection: 1.5,
          label: '',
        });
      }
    }

    if (state.interaction.mode === 'box-select' && state.interaction.start) {
      const bounds = normalizeBounds(state.interaction.start, point);
      const selectedInstanceIds = state.schema.instances.filter((instance) => {
        const asset = state.schema.assets.find((item) => item.id === instance.assetId);
        return Boolean(asset) && instance.position.x + asset!.size.width >= bounds.x && instance.position.y + asset!.size.height >= bounds.y && instance.position.x <= bounds.x + bounds.width && instance.position.y <= bounds.y + bounds.height;
      }).map((instance) => instance.id);
      const selectedWireIds = state.schema.wires.filter((wire) => wireIntersectsBounds(wire, bounds)).map((wire) => wire.id);

      if (selectedInstanceIds.length > 0) {
        if (state.selection.kind === 'instance' && (event.shiftKey || event.metaKey || event.ctrlKey)) {
          const merged = event.metaKey || event.ctrlKey
            ? state.selection.ids.reduce<string[]>((acc, id) => {
                if (selectedInstanceIds.includes(id)) {
                  return acc.filter((selectedId) => selectedId !== id);
                }
                acc.push(id);
                return acc;
              }, [...state.selection.ids])
            : Array.from(new Set([...state.selection.ids, ...selectedInstanceIds]));
          setSelection({ kind: 'instance', ids: merged });
        } else {
          setSelection({ kind: 'instance', ids: selectedInstanceIds });
        }
      } else if (selectedWireIds.length > 0) {
        if (state.selection.kind === 'wire' && (event.shiftKey || event.metaKey || event.ctrlKey)) {
          const merged = event.metaKey || event.ctrlKey
            ? state.selection.ids.reduce<string[]>((acc, id) => {
                if (selectedWireIds.includes(id)) {
                  return acc.filter((selectedId) => selectedId !== id);
                }
                acc.push(id);
                return acc;
              }, [...state.selection.ids])
            : Array.from(new Set([...state.selection.ids, ...selectedWireIds]));
          setSelection({ kind: 'wire', ids: merged });
        } else {
          setSelection({ kind: 'wire', ids: selectedWireIds });
        }
      }
    }

    if (state.interaction.mode === 'dragging' && state.selection.kind === 'section') {
      // finish moving section
      sectionDragRef.current = null;
      useAppStore.getState().commitHistoryBatch();
      setInteraction({ mode: 'idle', pointerId: null, start: null, current: null });
      return;
    }

    if (state.interaction.mode === 'section-draw' && state.interaction.sectionDraft.start && state.interaction.sectionDraft.current) {
      const start = state.interaction.sectionDraft.start;
      const current = state.interaction.sectionDraft.current;
      const bounds = {
        x: Math.min(start.x, current.x),
        y: Math.min(start.y, current.y),
        width: Math.max(32, Math.abs(current.x - start.x)),
        height: Math.max(32, Math.abs(current.y - start.y)),
      };
      const sectionId = addSection({ name: `Section ${schema.sections.length + 1}`, bounds });
      setSelection({ kind: 'section', ids: [sectionId] });
      clearSectionEdit();
      useAppStore.getState().commitHistoryBatch();
      resetInteraction();
      return;
    }

    if (state.interaction.mode === 'section-resize') {
      clearSectionEdit();
      useAppStore.getState().commitHistoryBatch();
      resetInteraction();
      return;
    }

    useAppStore.getState().commitHistoryBatch();
    resetInteraction();
  }, [addSection, addWire, clearInstanceDragState, resetInteraction, schema.sections.length, setSelection]);

  const handlePointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setWireEdit(null);
    clearInstanceDragState();
    clearSectionEdit();
    useAppStore.getState().commitHistoryBatch();
    resetInteraction();
  }, [clearInstanceDragState, resetInteraction, setInteraction]);

  const handleWheel = useCallback((event: WheelLikeEvent) => {
    if (!engineRef.current) {
      return;
    }

    if (!(event.currentTarget instanceof HTMLElement)) {
      return;
    }

    event.preventDefault();
    const rect = engineRef.current.getCanvasRect();
    const wheelScale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    const deltaX = event.deltaX * wheelScale;
    const deltaY = event.deltaY * wheelScale;

    if (event.ctrlKey || event.metaKey) {
      const currentState = useAppStore.getState().canvas;
      const zoomFactor = Math.exp(-deltaY * 0.0015);
      const nextZoom = Math.max(0.25, Math.min(MAX_ZOOM, currentState.zoom * zoomFactor));
      const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const worldBefore = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
      setZoom(nextZoom);
      setOffset({ x: pointer.x - worldBefore.x * nextZoom, y: pointer.y - worldBefore.y * nextZoom });
      return;
    }

    const currentOffset = useAppStore.getState().canvas.offset;
    setOffset({ x: currentOffset.x - deltaX, y: currentOffset.y - deltaY });
  }, [setOffset, setZoom]);

  useEffect(() => {
    if (!boardRef.current) {
      return;
    }

    const element = boardRef.current;
    const onWheel = (event: WheelEvent): void => {
      handleWheel(event as unknown as WheelLikeEvent);
    };

    element.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      element.removeEventListener('wheel', onWheel);
    };
  }, [handleWheel]);

  useEffect(() => {
    if (!boardRef.current) {
      return;
    }

    let gestureStartZoom = useAppStore.getState().canvas.zoom;

    const onGestureStart = (event: Event): void => {
      const gestureEvent = event as WebKitGestureEvent;
      gestureStartZoom = useAppStore.getState().canvas.zoom;
      gestureEvent.preventDefault();
    };

    const onGestureChange = (event: Event): void => {
      const gestureEvent = event as WebKitGestureEvent;
      if (!engineRef.current) {
        return;
      }

      const rect = engineRef.current.getCanvasRect();
      const center = { x: rect.width / 2, y: rect.height / 2 };
      const nextZoom = Math.max(0.25, Math.min(MAX_ZOOM, gestureStartZoom * gestureEvent.scale));
      const worldCenter = engineRef.current.screenToWorld({ x: rect.left + center.x, y: rect.top + center.y });
      setZoom(nextZoom);
      setOffset({ x: center.x - worldCenter.x * nextZoom, y: center.y - worldCenter.y * nextZoom });
      gestureEvent.preventDefault();
    };

    const onGestureEnd = (): void => {
      gestureStartZoom = useAppStore.getState().canvas.zoom;
    };

    const element = boardRef.current;
    element.addEventListener('gesturestart', onGestureStart as EventListener, { passive: false });
    element.addEventListener('gesturechange', onGestureChange as EventListener, { passive: false });
    element.addEventListener('gestureend', onGestureEnd as EventListener);

    return () => {
      element.removeEventListener('gesturestart', onGestureStart as EventListener);
      element.removeEventListener('gesturechange', onGestureChange as EventListener);
      element.removeEventListener('gestureend', onGestureEnd as EventListener);
    };
  }, [setOffset, setZoom]);

  const handleFileChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const text = await file.text();
    const parsed = JSON.parse(text) as { schema?: typeof schema };
    if (parsed.schema) {
      useAppStore.getState().importSchema(parsed.schema);
    } else {
      useAppStore.getState().importSchema(JSON.parse(text) as typeof schema);
    }
    setImportSeed((value) => value + 1);
    event.target.value = '';
  }, [schema]);

  const handleImportJson = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleExportJson = useCallback(() => {
    downloadText(exportSchemaToJson(schema), 'wirecad-schema.json', 'application/json');
  }, [schema]);

  const handleExportSvg = useCallback(() => {
    if (!engineRef.current) {
      return;
    }
    downloadText(engineRef.current.exportSvg(), 'wirecad-schema.svg', 'image/svg+xml');
  }, []);

  const handleExportPng = useCallback(() => {
    if (!engineRef.current) {
      return;
    }
    downloadDataUrl(engineRef.current.exportPng(), 'wirecad-schema.png');
  }, []);

  const handleDrop = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!engineRef.current || isReadOnly) {
      return;
    }

    const assetId = event.dataTransfer.getData('application/x-wirecad-asset');
    if (!assetId) {
      return;
    }

    const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
    useAppStore.getState().addInstance(assetId, point);
  }, [isReadOnly]);

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isReadOnly) {
        return;
      }

      if (event.target instanceof HTMLElement) {
        const tagName = event.target.tagName.toLowerCase();
        if (tagName === 'input' || tagName === 'textarea' || tagName === 'select' || event.target.isContentEditable) {
          return;
        }
      }

      if (event.code === 'Space') {
        event.preventDefault();
        spacePressedRef.current = true;
        toggleSimulation();
        return;
      }

      if (event.code === 'KeyV' || event.key.toLowerCase() === 'v' || event.key.toLowerCase() === 'м') {
        event.preventDefault();
        setTool('select');
        return;
      }

      if (event.code === 'KeyW' || event.key.toLowerCase() === 'w' || event.key.toLowerCase() === 'ц') {
        event.preventDefault();
        setTool('wire');
        return;
      }

      if ((event.code === 'KeyS' || event.key.toLowerCase() === 's' || event.key.toLowerCase() === 'ы') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        createSectionAtViewport();
        return;
      }

      if ((event.code === 'KeyG' || event.key.toLowerCase() === 'g' || event.key.toLowerCase() === 'п') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        useAppStore.getState().toggleGrid();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyS' || event.key.toLowerCase() === 's' || event.key.toLowerCase() === 'ы')) {
        event.preventDefault();
        saveToLocalStorage();
      }

      if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyD' || event.key.toLowerCase() === 'd' || event.key.toLowerCase() === 'в')) {
        event.preventDefault();
        duplicateSelected();
      }

      if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyZ' || event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'я')) {
        event.preventDefault();
        if (event.shiftKey) {
          useAppStore.getState().redo();
        } else {
          useAppStore.getState().undo();
        }
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (wireEdit && selectedWire) {
          const removed = removeWirePoint(wireEdit.wireId, wireEdit.pointIndex);
          if (removed) {
            setWireEdit(null);
            return;
          }
        }

        useAppStore.getState().deleteSelected();
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        clearSelection();
        resetInteraction();
        setWireEdit(null);
        setTool('select');
        return;
      }
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Space') {
        spacePressedRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [clearSelection, createSectionAtViewport, duplicateSelected, isReadOnly, removeWirePoint, resetInteraction, saveToLocalStorage, selectedWire, setTool, tool, toggleSimulation, wireEdit]);

  const statusText = useMemo(() => (isReadOnly ? 'View mode' : selection.kind ? `Selected ${selection.kind}` : 'Ready'), [isReadOnly, selection.kind]);
  return (
    <Shell>
      <Workspace>
        <AssetsPanel projectName="WireCAD" workspaceLabel={workspaceLabel} workspaceKind={workspaceKind} onCreateAsset={handleCreateCustomAsset} onEditAsset={handleEditCustomAsset} onCreateSection={createSectionAtViewport} onBackToProject={handleBackToProject} onCenterLayer={(request) => {
          if (request.kind === 'instance') {
            const instance = schema.instances.find((item) => item.id === request.id);
            const asset = instance ? schema.assets.find((item) => item.id === instance.assetId) : null;
            if (instance && asset) {
              centerViewportOnBounds({ x: instance.position.x, y: instance.position.y, width: asset.size.width, height: asset.size.height }, true);
            }
            return;
          }
          if (request.kind === 'section') {
            const section = schema.sections.find((item) => item.id === request.id);
            if (section) {
              centerViewportOnBounds(section.bounds, true);
            }
            return;
          }
          if (request.kind === 'wire') {
            const wire = schema.wires.find((item) => item.id === request.id);
            const midpoint = wire ? getWireMidpoint(schema, wire) : null;
            if (midpoint) {
              centerViewportOnWorldPoint(midpoint);
            }
            return;
          }
          const asset = schema.assets.find((item) => item.id === request.id);
          if (asset) {
            centerViewportOnBounds({ x: 0, y: 0, width: asset.size.width, height: asset.size.height }, true);
          }
        }} onOpenBlueprint={handleOpenBlueprint} onImportJson={handleImportJson} onExportJson={handleExportJson} onExportPng={handleExportPng} onExportSvg={handleExportSvg} onReset={handleResetView} />
        <Viewport $isPanning={isPanning} $tool={tool}>
          <Center ref={boardRef} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel} onPointerLeave={() => setInteraction({ hoverWireId: null, hoverPointIndex: null, hoverSegmentIndex: null, hoverInstanceId: null, hoverSectionId: null, hoverSectionHandle: null })} onDoubleClick={(event) => {
            if (!engineRef.current || isReadOnly || !selectedWire) {
              return;
            }

            const point = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
            const wirePoints = resolveWirePoints(schema, selectedWire);
            const segmentHit = findClosestWireSegment(wirePoints, point);
            if (!segmentHit || segmentHit.distance > 12) {
              return;
            }

            const insertedPointIndex = insertWirePointAt(selectedWire.id, segmentHit.segmentIndex, segmentHit.point);
            if (insertedPointIndex !== null) {
              setWireEdit({ wireId: selectedWire.id, pointIndex: insertedPointIndex });
              setSelection({ kind: 'wire', ids: [selectedWire.id] });
            }
          }} onDrop={handleDrop} onDragOver={handleDragOver} onContextMenu={handleCanvasContextMenu}>
            <CanvasView onReady={onCanvasReady} />
            <Overlay>{simulation ? `${workspaceLabel} · ${statusText} · ${simulation.activeWireIds.length} active wires · ${simulation.issues.length} issues` : `${workspaceLabel} · ${statusText}`}</Overlay>
            {canvasContextMenu && (
              <CanvasContextMenu ref={canvasContextMenuRef} style={{ left: canvasContextMenu.x, top: canvasContextMenu.y }} onMouseDown={(event) => event.stopPropagation()}>
                <CanvasContextMenuButton type="button" onClick={handleDuplicateCanvasInstance}>
                  <CanvasContextMenuLeft>
                    <CanvasContextMenuIcon src={copyIcon} label="Дублировать ноду" />
                    <span>Дублировать</span>
                  </CanvasContextMenuLeft>
                </CanvasContextMenuButton>
                <CanvasContextMenuDivider />
                <CanvasContextMenuButton type="button" onClick={handleDeleteCanvasInstance}>
                  <CanvasContextMenuLeft>
                    <CanvasContextMenuIcon src={trashIcon} label="Удалить ноду" />
                    <span>Удалить</span>
                  </CanvasContextMenuLeft>
                </CanvasContextMenuButton>
              </CanvasContextMenu>
            )}
          </Center>
        </Viewport>
        <PropertiesPanel workspaceLabel={workspaceLabel} onOpenBlueprint={handleOpenBlueprint} />
      </Workspace>
      <Toolbar />
      {customComponentEditor && (
        <CustomComponentModal
          isOpen
          mode={customComponentEditor.mode}
          initialDraft={customComponentEditor.draft}
          editingAssetId={customComponentEditor.assetId}
          onClose={handleCloseCustomComponent}
          onSave={handleSaveCustomComponent}
        />
      )}
      <HiddenInput key={importSeed} ref={fileInputRef} type="file" accept="application/json" onChange={handleFileChange} />
    </Shell>
  );
};
