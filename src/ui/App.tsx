import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import { AssetsPanel } from './AssetsPanel';
import CustomComponentEditor from './CustomComponentEditor';
import { assetToPortDrafts, assetToPortWireDrafts, createGeneratedPortDrafts, type PortDraft, type PortWireDraft } from './customComponentEditor/utils';
import { CanvasView } from './CanvasView';
import { PropertiesPanel } from './PropertiesPanel';
import { Toolbar } from './Toolbar';
import { Icon } from './Icon';
import { CanvasEngine } from '../engine/canvasEngine';
import { useAppStore } from '../state/appStore';
import { findClosestPointHit, hitTestPoint, hitTestInstance, hitTestInteractiveArea } from '../engine/canvasHitTest';
import { FUSE_RATINGS } from '../domain/fuseRatings';
import type { Bounds, XY } from '../shared/math';
import { exportSchemaToJson } from '../engine/canvasExport';
import { buildGuidedWirePath, findClosestWirePoint, findClosestWireSegment, getWireMidpoint, insertWirePoint, resolvePointPosition, resolveWirePoints } from '../shared/wireGeometry';
import { snapPoint } from '../shared/math';
import type { SectionHandle } from '../domain/types';
// Custom component modal removed
import copyIcon from './icons/20px/outline/facilities/copy-20.svg';
import houseIcon from './icons/20px/outline/facilities/House.svg';
import fileIcon from './icons/20px/outline/facilities/file-20.svg';
import trashIcon from './icons/20px/outline/facilities/trash-20.svg';
import closeIcon from './icons/20px/outline/facilities/xmark-20.svg';
import plusIcon from './icons/20px/outline/edit/plus-20.svg';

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
  grid-template-columns: 300px minmax(0, 1fr) 320px;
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

const TopTabsBar = styled.div`
  display: flex;
  align-items: stretch;
  min-height: 42px;
  border-bottom: 1px solid rgba(8, 10, 14, 0.65);
  background: linear-gradient(180deg, #454965 0%, #3c405a 100%);
  overflow: hidden;
`;

const TopTabsSide = styled.div`
  display: flex;
  align-items: stretch;
  flex: 0 0 auto;
`;

const TopTabsScroller = styled.div`
  display: flex;
  align-items: stretch;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const TopChromeButton = styled.button<{ $active?: boolean }>`
  width: 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: ${({ $active }) => ($active ? 'rgba(17, 19, 24, 0.34)' : 'transparent')};
  color: ${({ $active }) => ($active ? '#ffffff' : 'rgba(245, 247, 255, 0.86)')};
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;

  &:hover {
    color: #ffffff;
    background: ${({ $active }) => ($active ? 'rgba(17, 19, 24, 0.42)' : 'rgba(255, 255, 255, 0.06)')};
  }
`;

const TopTabButton = styled.button<{ $active?: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  max-width: 280px;
  min-height: 42px;
  border: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: ${({ $active }) => ($active ? 'linear-gradient(180deg, #2a2d36 0%, #20232b 100%)' : 'transparent')};
  color: ${({ $active }) => ($active ? '#ffffff' : 'rgba(245, 247, 255, 0.86)')};
  padding: 0 16px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, color 140ms ease;

  &::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 1px;
    background: ${({ $active }) => ($active ? 'rgba(255, 255, 255, 0.1)' : 'transparent')};
  }

  &:hover {
    color: #ffffff;
    background: ${({ $active }) => ($active ? 'linear-gradient(180deg, #2c2f39 0%, #21242d 100%)' : 'rgba(255, 255, 255, 0.06)')};
  }
`;

const TopTabIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  opacity: 0.92;
`;

const TopTabTitle = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
`;

const TopTabDirtyDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.22);
  flex: 0 0 auto;
`;

const TopTabCloseButton = styled.button`
  width: 20px;
  height: 20px;
  margin-left: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  opacity: 0.74;
  cursor: pointer;
  transition: background 140ms ease, opacity 140ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    opacity: 1;
  }
`;

const sectionHandleTolerance = 8;

/** Позиционированное выпадающее меню для выбора номинала предохранителя */
const FuseDropdownMenu = styled.div`
  position: fixed;
  z-index: 300;
  background: #1e1e1e;
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 8px;
  padding: 4px;
  min-width: 130px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.55);
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const FuseDropdownItem = styled.button<{ $active?: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: none;
  border-radius: 5px;
  background: ${({ $active }) => ($active ? 'rgba(255,255,255,0.1)' : 'transparent')};
  color: #ffffff;
  font-size: 13px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
  &:hover {
    background: rgba(255,255,255,0.12);
  }
`;

const FuseRatingDot = styled.span<{ $color: string }>`
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`;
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

const arePortDraftsEqual = (left: PortDraft[] | undefined, right: PortDraft[] | undefined): boolean => (
  JSON.stringify(left ?? []) === JSON.stringify(right ?? [])
);

const arePortWireDraftsEqual = (left: PortWireDraft[] | undefined, right: PortWireDraft[] | undefined): boolean => (
  JSON.stringify(left ?? []) === JSON.stringify(right ?? [])
);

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
  // custom component editor tabs
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  type EditorTab = {
    tabId: string;
    mode: 'create' | 'edit';
    assetId?: string | null;
    title: string;
    initialKind?: string | null;
    name?: string;
    color?: string;
    useDefaultHeaderColor?: boolean;
    pinCount?: number;
    description?: string;
    width?: number;
    height?: number;
  };
  const [editorTabs, setEditorTabs] = useState<EditorTab[]>([]);
  // top-level tabs: 'board' plus any editor tabs
  const [activeTopTabId, setActiveTopTabId] = useState<string>('board');
  // drafts for editor tabs (tabId -> ports)
  const [editorDrafts, setEditorDrafts] = useState<Record<string, PortDraft[]>>({});
  // wire drafts for editor tabs (tabId -> inner pin connections)
  const [editorWireDrafts, setEditorWireDrafts] = useState<Record<string, PortWireDraft[]>>({});
  const [editorSelectedWireIdByTab, setEditorSelectedWireIdByTab] = useState<Record<string, string | null>>({});
  // unsaved markers by tab id
  const [editorDirtyTabs, setEditorDirtyTabs] = useState<Record<string, boolean>>({});
  type EditorSnapshot = {
    meta: {
      name: string;
      color: string;
      useDefaultHeaderColor: boolean;
      pinCount: number;
      description: string;
      width: number;
      height: number;
    };
    draft: PortDraft[];
    wireDraft: PortWireDraft[];
  };
  const editorTabsRef = useRef<EditorTab[]>([]);
  const editorDraftsRef = useRef<Record<string, PortDraft[]>>({});
  const editorWireDraftsRef = useRef<Record<string, PortWireDraft[]>>({});
  const editorBaselinesRef = useRef<Record<string, EditorSnapshot>>({});
  const editorHistoryRef = useRef<Record<string, { undo: EditorSnapshot[]; redo: EditorSnapshot[] }>>({});
  const applyingEditorHistoryRef = useRef(false);
  /** Храним колбэк сохранения редактора, чтобы правая панель могла его вызвать */
  const saveEditorRef = useRef<(() => void) | null>(null);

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

  useEffect(() => {
    editorTabsRef.current = editorTabs;
  }, [editorTabs]);

  useEffect(() => {
    editorDraftsRef.current = editorDrafts;
  }, [editorDrafts]);

  useEffect(() => {
    editorWireDraftsRef.current = editorWireDrafts;
  }, [editorWireDrafts]);

  const getEditorSnapshot = useCallback((tabId: string, overrides?: {
    tab?: EditorTab;
    draft?: PortDraft[];
    wireDraft?: PortWireDraft[];
  }): EditorSnapshot | null => {
    const tab = overrides?.tab ?? editorTabsRef.current.find((item) => item.tabId === tabId);
    if (!tab) {
      return null;
    }

    return {
      meta: {
        name: tab.name ?? tab.title,
        color: tab.color ?? '#5b8cff',
        useDefaultHeaderColor: Boolean(tab.useDefaultHeaderColor),
        pinCount: Math.max(1, tab.pinCount ?? 4),
        description: tab.description ?? '',
        width: Math.max(120, tab.width ?? 193),
        height: Math.max(80, tab.height ?? 100),
      },
      draft: overrides?.draft ?? editorDraftsRef.current[tabId] ?? [],
      wireDraft: overrides?.wireDraft ?? editorWireDraftsRef.current[tabId] ?? [],
    };
  }, []);

  const areEditorSnapshotsEqual = useCallback((left: EditorSnapshot | null, right: EditorSnapshot | null): boolean => {
    if (!left || !right) {
      return false;
    }

    return left.meta.name === right.meta.name
      && left.meta.color === right.meta.color
      && left.meta.useDefaultHeaderColor === right.meta.useDefaultHeaderColor
      && left.meta.pinCount === right.meta.pinCount
      && left.meta.description === right.meta.description
      && left.meta.width === right.meta.width
      && left.meta.height === right.meta.height
      && arePortDraftsEqual(left.draft, right.draft)
      && arePortWireDraftsEqual(left.wireDraft, right.wireDraft);
  }, []);

  const updateEditorDirtyBySnapshot = useCallback((tabId: string, snapshot: EditorSnapshot): void => {
    const baseline = editorBaselinesRef.current[tabId] ?? null;
    const isDirty = baseline ? !areEditorSnapshotsEqual(snapshot, baseline) : false;
    setEditorDirtyTabs((dirtyMap) => (
      dirtyMap[tabId] === isDirty ? dirtyMap : { ...dirtyMap, [tabId]: isDirty }
    ));
  }, [areEditorSnapshotsEqual]);

  const pushEditorUndoSnapshot = useCallback((tabId: string, snapshot: EditorSnapshot): void => {
    const history = editorHistoryRef.current[tabId] ?? { undo: [], redo: [] };
    history.undo.push(snapshot);
    if (history.undo.length > 120) {
      history.undo.shift();
    }
    history.redo = [];
    editorHistoryRef.current[tabId] = history;
  }, []);

  const applyEditorSnapshot = useCallback((tabId: string, snapshot: EditorSnapshot): void => {
    applyingEditorHistoryRef.current = true;
    setEditorTabs((tabs) => tabs.map((item) => {
      if (item.tabId !== tabId) {
        return item;
      }

      return {
        ...item,
        title: snapshot.meta.name,
        name: snapshot.meta.name,
        color: snapshot.meta.color,
        useDefaultHeaderColor: snapshot.meta.useDefaultHeaderColor,
        pinCount: snapshot.meta.pinCount,
        description: snapshot.meta.description,
        width: snapshot.meta.width,
        height: snapshot.meta.height,
      };
    }));
    setEditorDrafts((map) => ({ ...map, [tabId]: snapshot.draft }));
    setEditorWireDrafts((map) => ({ ...map, [tabId]: snapshot.wireDraft }));
    updateEditorDirtyBySnapshot(tabId, snapshot);
    window.setTimeout(() => {
      applyingEditorHistoryRef.current = false;
    }, 0);
  }, [updateEditorDirtyBySnapshot]);

  const applyEditorMetaChange = useCallback((tabId: string, meta: { name?: string; color?: string; useDefaultHeaderColor?: boolean; pinCount?: number; description?: string; width?: number; height?: number }): void => {
    if (applyingEditorHistoryRef.current) {
      return;
    }

    const currentSnapshot = getEditorSnapshot(tabId);
    if (!currentSnapshot) {
      return;
    }

    const nextSnapshot: EditorSnapshot = {
      ...currentSnapshot,
      meta: {
        name: meta.name ?? currentSnapshot.meta.name,
        color: meta.color ?? currentSnapshot.meta.color,
        useDefaultHeaderColor: meta.useDefaultHeaderColor ?? currentSnapshot.meta.useDefaultHeaderColor,
        pinCount: meta.pinCount ?? currentSnapshot.meta.pinCount,
        description: meta.description ?? currentSnapshot.meta.description,
        width: meta.width ?? currentSnapshot.meta.width,
        height: meta.height ?? currentSnapshot.meta.height,
      },
    };

    if (areEditorSnapshotsEqual(currentSnapshot, nextSnapshot)) {
      return;
    }

    pushEditorUndoSnapshot(tabId, currentSnapshot);
    setEditorTabs((tabs) => tabs.map((item) => {
      if (item.tabId !== tabId) {
        return item;
      }

      return {
        ...item,
        title: nextSnapshot.meta.name,
        name: nextSnapshot.meta.name,
        color: nextSnapshot.meta.color,
        useDefaultHeaderColor: nextSnapshot.meta.useDefaultHeaderColor,
        pinCount: nextSnapshot.meta.pinCount,
        description: nextSnapshot.meta.description,
        width: nextSnapshot.meta.width,
        height: nextSnapshot.meta.height,
      };
    }));
    updateEditorDirtyBySnapshot(tabId, nextSnapshot);
  }, [areEditorSnapshotsEqual, getEditorSnapshot, pushEditorUndoSnapshot, updateEditorDirtyBySnapshot]);

  const applyEditorDraftChange = useCallback((tabId: string, draft: PortDraft[]): void => {
    if (applyingEditorHistoryRef.current) {
      return;
    }

    const currentSnapshot = getEditorSnapshot(tabId);
    if (!currentSnapshot) {
      return;
    }

    const nextSnapshot: EditorSnapshot = { ...currentSnapshot, draft };
    if (areEditorSnapshotsEqual(currentSnapshot, nextSnapshot)) {
      return;
    }

    pushEditorUndoSnapshot(tabId, currentSnapshot);
    setEditorDrafts((map) => ({ ...map, [tabId]: draft }));
    updateEditorDirtyBySnapshot(tabId, nextSnapshot);
  }, [areEditorSnapshotsEqual, getEditorSnapshot, pushEditorUndoSnapshot, updateEditorDirtyBySnapshot]);

  const applyEditorWireDraftChange = useCallback((tabId: string, wireDraft: PortWireDraft[]): void => {
    if (applyingEditorHistoryRef.current) {
      return;
    }

    const currentSnapshot = getEditorSnapshot(tabId);
    if (!currentSnapshot) {
      return;
    }

    const nextSnapshot: EditorSnapshot = { ...currentSnapshot, wireDraft };
    if (areEditorSnapshotsEqual(currentSnapshot, nextSnapshot)) {
      return;
    }

    pushEditorUndoSnapshot(tabId, currentSnapshot);
    setEditorWireDrafts((map) => ({ ...map, [tabId]: wireDraft }));
    updateEditorDirtyBySnapshot(tabId, nextSnapshot);
  }, [areEditorSnapshotsEqual, getEditorSnapshot, pushEditorUndoSnapshot, updateEditorDirtyBySnapshot]);

  const performEditorUndo = useCallback((tabId: string): boolean => {
    const history = editorHistoryRef.current[tabId];
    if (!history || history.undo.length === 0) {
      return false;
    }

    const currentSnapshot = getEditorSnapshot(tabId);
    const previousSnapshot = history.undo.pop() ?? null;
    if (!currentSnapshot || !previousSnapshot) {
      return false;
    }

    history.redo.push(currentSnapshot);
    editorHistoryRef.current[tabId] = history;
    applyEditorSnapshot(tabId, previousSnapshot);
    return true;
  }, [applyEditorSnapshot, getEditorSnapshot]);

  const performEditorRedo = useCallback((tabId: string): boolean => {
    const history = editorHistoryRef.current[tabId];
    if (!history || history.redo.length === 0) {
      return false;
    }

    const currentSnapshot = getEditorSnapshot(tabId);
    const nextSnapshot = history.redo.pop() ?? null;
    if (!currentSnapshot || !nextSnapshot) {
      return false;
    }

    history.undo.push(currentSnapshot);
    editorHistoryRef.current[tabId] = history;
    applyEditorSnapshot(tabId, nextSnapshot);
    return true;
  }, [applyEditorSnapshot, getEditorSnapshot]);
  
  const updateSection = useAppStore((state) => state.updateSection);
  const addAsset = useAppStore((state) => state.addAsset);
  const updateAsset = useAppStore((state) => state.updateAsset);
  const updateAssetPoints = useAppStore((state) => state.updateAssetPoints);
  const addSection = useAppStore((state) => state.addSection);
  const routeAllWires = useAppStore((state) => state.routeAllWires);
  const compactSchema = useAppStore((state) => state.compactSchema);
  const toggleInstanceState = useAppStore((state) => state.toggleInstanceState);
  const updateInstanceRating = useAppStore((state) => state.updateInstanceRating);
  const setOffset = useAppStore((state) => state.setOffset);
  const setZoom = useAppStore((state) => state.setZoom);
  const addWire = useAppStore((state) => state.addWire);
  const duplicateSelected = useAppStore((state) => state.duplicateSelected);
  const saveToLocalStorage = useAppStore((state) => state.saveToLocalStorage);
  const loadFromLocalStorage = useAppStore((state) => state.loadFromLocalStorage);
  const editorMode = useAppStore((state) => state.editorMode);
  const isPanning = useAppStore((state) => state.interaction.mode === 'panning');

  /** Состояние выпадающего меню выбора номинала предохранителя */
  const [fuseDropdown, setFuseDropdown] = useState<{ instanceId: string; screenX: number; screenY: number } | null>(null);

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

  // handlers for custom component editor removed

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

    /* ── Обработка интерактивных областей (Off/On переключатель, дропдаун преда) ── */
    if (event.button === 0 && tool === 'select') {
      const worldPt = engineRef.current.screenToWorld({ x: event.clientX, y: event.clientY });
      const areaHit = hitTestInteractiveArea(schema, worldPt);
      if (areaHit) {
        if (areaHit.kind === 'switch-on') {
          const inst = schema.instances.find((i) => i.id === areaHit.instanceId);
          if (!inst?.isOn) toggleInstanceState(areaHit.instanceId);
        } else if (areaHit.kind === 'switch-off') {
          const inst = schema.instances.find((i) => i.id === areaHit.instanceId);
          if (inst?.isOn) toggleInstanceState(areaHit.instanceId);
        } else if (areaHit.kind === 'fuse-dropdown') {
          setFuseDropdown({ instanceId: areaHit.instanceId, screenX: event.clientX, screenY: event.clientY });
        }
        event.preventDefault();
        return;
      }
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
        // ensure not clicking an instance or a wire inside — wires should take precedence over sections
        if (hit.kind !== 'instance' && !hoverTarget && hit.kind !== 'wire') {
          useAppStore.getState().beginHistoryBatch();
          setSelection({ kind: 'section', ids: [sectionHoverTarget.sectionId] });
          sectionDragRef.current = { sectionId: sectionHoverTarget.sectionId, startBounds: sectionHoverTarget.bounds, startPoint: point };
          setInteraction({ mode: 'dragging', pointerId: event.pointerId, start: point, current: point });
          return;
        }
      }
      if (event.button === 0 && sectionHoverTarget?.handle && sectionHoverTarget.sectionId) {
        // don't start resizing if a wire is hovered — wire interactions should win
        if (!hoverTarget && hit.kind !== 'wire') {
          beginSectionResize(sectionHoverTarget.sectionId, sectionHoverTarget.handle, sectionHoverTarget.bounds, point, event.pointerId);
          return;
        }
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
  }, [
    addSection,
    addWire,
    clearInstanceDragState,
    clearSectionEdit,
    normalizeBounds,
    resetInteraction,
    schema,
    setSelection,
    tool,
    wireIntersectsBounds,
  ]);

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

  // Fallback: listen on window in case some overlay blocks drop bubbling to the Center container
  useEffect(() => {
    const onWindowDragOver = (e: Event) => {
      const de = e as unknown as DragEvent;
      de.preventDefault();
    };

    const onWindowDrop = (e: Event) => {
      try {
        const de = e as unknown as DragEvent;
        de.preventDefault();
        // Only handle global drops when the main board is the active top tab.
        if (activeTopTabId !== 'board') return;
        if (!engineRef.current || isReadOnly) return;
        const assetId = de.dataTransfer?.getData('application/x-wirecad-asset');
        if (!assetId) return;
        // debug: log drops caught at window level
        // eslint-disable-next-line no-console
        console.debug('[App] window drop', assetId, de.clientX, de.clientY);
        const point = engineRef.current.screenToWorld({ x: de.clientX, y: de.clientY });
        useAppStore.getState().addInstance(assetId, point);
      } catch (err) {
        // ignore
      }
    };

    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    return () => {
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, [isReadOnly, activeTopTabId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isReadOnly) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && (event.code === 'KeyZ' || event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'я')) {
        event.preventDefault();
        if (activeTopTabId !== 'board') {
          if (event.shiftKey) {
            performEditorRedo(activeTopTabId);
          } else {
            performEditorUndo(activeTopTabId);
          }
          return;
        }

        if (event.shiftKey) {
          useAppStore.getState().redo();
        } else {
          useAppStore.getState().undo();
        }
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
  }, [
    activeTopTabId,
    clearSelection,
    createSectionAtViewport,
    duplicateSelected,
    isReadOnly,
    performEditorRedo,
    performEditorUndo,
    removeWirePoint,
    resetInteraction,
    saveToLocalStorage,
    selectedWire,
    setTool,
    tool,
    toggleSimulation,
    wireEdit,
  ]);

  useEffect(() => {
    if (activeTopTabId === 'board') {
      return;
    }

    if (!editorTabs.some((tab) => tab.tabId === activeTopTabId)) {
      setActiveTopTabId('board');
    }
  }, [activeTopTabId, editorTabs]);

  const statusText = useMemo(() => (isReadOnly ? 'View mode' : selection.kind ? `Selected ${selection.kind}` : 'Ready'), [isReadOnly, selection.kind]);
  const activeEditorAssetId = activeTopTabId === 'board' ? null : editorTabs.find((t) => t.tabId === activeTopTabId)?.assetId ?? null;
  const activeEditorTab = activeTopTabId === 'board' ? null : editorTabs.find((t) => t.tabId === activeTopTabId) ?? null;
  const closeEditorTab = useCallback((tabId: string) => {
    setEditorTabs((currentTabs) => {
      const nextTabs = currentTabs.filter((tab) => tab.tabId !== tabId);
      setActiveTopTabId((currentActiveTabId) => (
        currentActiveTabId === tabId ? nextTabs[nextTabs.length - 1]?.tabId ?? 'board' : currentActiveTabId
      ));
      return nextTabs;
    });
    setEditorDrafts((draftMap) => {
      const nextDraftMap = { ...draftMap };
      delete nextDraftMap[tabId];
      return nextDraftMap;
    });
    setEditorWireDrafts((draftMap) => {
      const nextDraftMap = { ...draftMap };
      delete nextDraftMap[tabId];
      return nextDraftMap;
    });
    setEditorSelectedWireIdByTab((selectionMap) => {
      const nextSelectionMap = { ...selectionMap };
      delete nextSelectionMap[tabId];
      return nextSelectionMap;
    });
    setEditorDirtyTabs((dirtyMap) => {
      const nextDirtyMap = { ...dirtyMap };
      delete nextDirtyMap[tabId];
      return nextDirtyMap;
    });
    delete editorBaselinesRef.current[tabId];
    delete editorHistoryRef.current[tabId];
  }, []);

  const openCreateEditorTab = useCallback((kind: string | null) => {
    const tabId = crypto.randomUUID();
    const defaultWidth = 193;
    const defaultHeight = 100;
    const defaultPinCount = 4;
    const defaultName = kind === 'base' ? 'Новая фишка' : 'Новый компонент';
    const nextTab: EditorTab = {
      tabId,
      mode: 'create',
      assetId: null,
      title: defaultName,
      initialKind: kind,
      name: defaultName,
      color: '#5b8cff',
      useDefaultHeaderColor: true,
      pinCount: defaultPinCount,
      description: '',
      width: defaultWidth,
      height: defaultHeight,
    };

    const nextDraft = createGeneratedPortDrafts(defaultPinCount, defaultWidth, defaultHeight);

    setEditorTabs((currentTabs) => [...currentTabs, nextTab]);
    setEditorDrafts((draftMap) => ({ ...draftMap, [tabId]: nextDraft }));
    setEditorWireDrafts((draftMap) => ({ ...draftMap, [tabId]: [] }));
    setEditorSelectedWireIdByTab((selectionMap) => ({ ...selectionMap, [tabId]: null }));
    setEditorDirtyTabs((dirtyMap) => ({ ...dirtyMap, [tabId]: false }));
    const baselineSnapshot = getEditorSnapshot(tabId, {
      tab: nextTab,
      draft: nextDraft,
      wireDraft: [],
    });
    if (baselineSnapshot) {
      editorBaselinesRef.current[tabId] = baselineSnapshot;
      editorHistoryRef.current[tabId] = { undo: [], redo: [] };
    }
    setActiveTopTabId(tabId);
  }, [getEditorSnapshot]);

  const openEditEditorTab = useCallback((assetId: string) => {
    const existingTab = editorTabs.find((tab) => tab.assetId === assetId);
    if (existingTab) {
      setActiveTopTabId(existingTab.tabId);
      return;
    }

    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset) {
      return;
    }

    const tabId = crypto.randomUUID();
    const pinCount = Math.max(1, Math.floor((asset.points?.length ?? 0) / 2) || 1);
    const nextTab: EditorTab = {
      tabId,
      mode: 'edit',
      assetId,
      title: asset.name,
      initialKind: asset.kind ?? null,
      name: asset.name,
      color: asset.color ?? '#5b8cff',
      useDefaultHeaderColor: !asset.color,
      pinCount,
      description: asset.description,
      width: asset.size.width,
      height: asset.size.height,
    };

    const nextDraft = assetToPortDrafts(asset);
    const nextWireDraft = assetToPortWireDrafts(asset);

    setEditorTabs((currentTabs) => [...currentTabs, nextTab]);
    setEditorDrafts((draftMap) => ({ ...draftMap, [tabId]: nextDraft }));
    setEditorWireDrafts((draftMap) => ({ ...draftMap, [tabId]: nextWireDraft }));
    setEditorSelectedWireIdByTab((selectionMap) => ({ ...selectionMap, [tabId]: null }));
    setEditorDirtyTabs((dirtyMap) => ({ ...dirtyMap, [tabId]: false }));
    const baselineSnapshot = getEditorSnapshot(tabId, {
      tab: nextTab,
      draft: nextDraft,
      wireDraft: nextWireDraft,
    });
    if (baselineSnapshot) {
      editorBaselinesRef.current[tabId] = baselineSnapshot;
      editorHistoryRef.current[tabId] = { undo: [], redo: [] };
    }
    setActiveTopTabId(tabId);
  }, [editorTabs, getEditorSnapshot, schema.assets]);

  return (
    <Shell>
      <TopTabsBar>
        <TopTabsSide>
          <TopChromeButton type="button" $active={activeTopTabId === 'board'} onClick={() => setActiveTopTabId('board')} aria-label="Перейти к доске">
            <Icon src={houseIcon} label="Доска" size={18} />
          </TopChromeButton>
        </TopTabsSide>
        <TopTabsScroller>
          {editorTabs.map((tab) => (
            <TopTabButton key={tab.tabId} type="button" $active={activeTopTabId === tab.tabId} onClick={() => setActiveTopTabId(tab.tabId)} aria-label={`Открыть ${tab.title}`}>
              <TopTabIcon>
                <Icon src={fileIcon} label={tab.title} size={18} />
              </TopTabIcon>
              <TopTabTitle>{tab.title}</TopTabTitle>
              {editorDirtyTabs[tab.tabId] ? <TopTabDirtyDot aria-label="Несохраненные изменения" /> : null}
              <TopTabCloseButton type="button" aria-label={`Закрыть ${tab.title}`} onClick={(event) => { event.stopPropagation(); closeEditorTab(tab.tabId); }}>
                <Icon src={closeIcon} label="Закрыть" size={14} />
              </TopTabCloseButton>
            </TopTabButton>
          ))}
        </TopTabsScroller>
        <TopTabsSide>
          <TopChromeButton type="button" onClick={() => openCreateEditorTab(null)} aria-label="Создать новый компонент">
            <Icon src={plusIcon} label="Создать" size={18} />
          </TopChromeButton>
        </TopTabsSide>
      </TopTabsBar>
      <Workspace>
        <AssetsPanel projectName="WireCAD" workspaceLabel={workspaceLabel} workspaceKind={workspaceKind} activeEditorAssetId={activeEditorAssetId} activeEditorTabMode={activeEditorTab?.mode ?? null} activeEditorDraft={activeEditorTab ? editorDrafts[activeEditorTab.tabId] ?? null : null} activeEditorWireDraft={activeEditorTab ? editorWireDrafts[activeEditorTab.tabId] ?? null : null} activeEditorSelectedWireId={activeEditorTab ? editorSelectedWireIdByTab[activeEditorTab.tabId] ?? null : null} onSelectEditorWire={(wireId: string | null) => {
          if (!activeEditorTab) {
            return;
          }
          setEditorSelectedWireIdByTab((selectionMap) => ({ ...selectionMap, [activeEditorTab.tabId]: wireId }));
        }} onCreateAsset={(options) => {
          const kind = options?.kind ?? null;
          openCreateEditorTab(kind);
        }} onEditAsset={(assetId: string) => {
          openEditEditorTab(assetId);
        }} onCreateSection={createSectionAtViewport} onBackToProject={handleBackToProject} onCenterLayer={(request) => {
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
            {/* Top-level tab bar is shown above Workspace; inner duplicate removed */}

            {activeTopTabId !== 'board' ? (
              (() => {
                const tab = editorTabs.find((t) => t.tabId === activeTopTabId);
                if (!tab) {
                  return <CanvasView onReady={onCanvasReady} />;
                }
                return <CustomComponentEditor
                  key={tab.tabId}
                  mode={tab.mode}
                  assetId={tab.assetId}
                  initialKind={tab.initialKind ?? null}
                  draft={editorDrafts[tab.tabId] ?? undefined}
                  wireDraft={editorWireDrafts[tab.tabId] ?? undefined}
                  selectedWireId={editorSelectedWireIdByTab[tab.tabId] ?? null}
                  metaName={tab.name}
                  metaColor={tab.color}
                  metaUseDefaultHeaderColor={tab.useDefaultHeaderColor}
                  metaPinCount={tab.pinCount}
                  metaDescription={tab.description}
                  metaWidth={tab.width}
                  metaHeight={tab.height}
                  onMetaChange={(meta) => {
                    applyEditorMetaChange(tab.tabId, meta);
                  }}
                  onDraftChange={(d) => {
                    applyEditorDraftChange(tab.tabId, d);
                  }}
                  onWireDraftChange={(d) => {
                    applyEditorWireDraftChange(tab.tabId, d);
                  }}
                  onSelectedWireChange={(wireId: string | null) => {
                    setEditorSelectedWireIdByTab((selectionMap) => ({ ...selectionMap, [tab.tabId]: wireId }));
                  }}
                  onClose={() => closeEditorTab(tab.tabId)}
                  onSaveReady={(saveFn) => { saveEditorRef.current = saveFn; }}
                  onSaved={(assetId, name) => {
                    setEditorTabs((tabs) => tabs.map((item) => (item.tabId === tab.tabId ? { ...item, assetId, title: name, name, mode: 'edit' } : item)));
                    const currentSnapshot = getEditorSnapshot(tab.tabId);
                    if (currentSnapshot) {
                      const savedSnapshot: EditorSnapshot = {
                        ...currentSnapshot,
                        meta: {
                          ...currentSnapshot.meta,
                          name,
                        },
                      };
                      editorBaselinesRef.current[tab.tabId] = savedSnapshot;
                      editorHistoryRef.current[tab.tabId] = { undo: [], redo: [] };
                      setEditorDirtyTabs((dirtyMap) => ({ ...dirtyMap, [tab.tabId]: false }));
                    }
                  }} />;
              })()
            ) : (
              <CanvasView onReady={onCanvasReady} />
            )}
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
        <PropertiesPanel
          workspaceLabel={workspaceLabel}
          onOpenBlueprint={handleOpenBlueprint}
          activeEditorTabMode={activeEditorTab?.mode ?? null}
          activeEditorTabId={activeEditorTab?.tabId ?? null}
          activeEditorMeta={activeEditorTab ? {
            name: activeEditorTab.name,
            color: activeEditorTab.color,
            useDefaultHeaderColor: activeEditorTab.useDefaultHeaderColor,
            pinCount: activeEditorTab.pinCount,
            description: activeEditorTab.description,
            width: activeEditorTab.width,
            height: activeEditorTab.height,
          } : null}
          activeEditorDraft={activeEditorTab ? editorDrafts[activeEditorTab.tabId] ?? null : null}
          activeEditorWire={activeEditorTab
            ? (editorWireDrafts[activeEditorTab.tabId] ?? []).find((wire) => wire.id === (editorSelectedWireIdByTab[activeEditorTab.tabId] ?? null)) ?? null
            : null}
          onUpdateEditorMeta={(meta) => {
            if (!activeEditorTab) return;
            applyEditorMetaChange(activeEditorTab.tabId, meta);
          }}
          onUpdateEditorDraft={(draft) => {
            if (!activeEditorTab) return;
            applyEditorDraftChange(activeEditorTab.tabId, draft);
          }}
          onUpdateEditorWire={(wireId: string, patch: Partial<Pick<PortWireDraft, 'label' | 'crossSection' | 'colorMode' | 'colors' | 'thickness'>>) => {
            if (!activeEditorTab) return;
            const currentWires = editorWireDrafts[activeEditorTab.tabId] ?? [];
            const nextWires = currentWires.map((wire) => {
              if (wire.id !== wireId) {
                return wire;
              }

              const nextColorMode = patch.colorMode ?? wire.colorMode;
              const nextPrimaryColor = patch.colors?.[0] ?? wire.colors[0] ?? '#7fa7ff';
              const nextSecondaryColor = patch.colors?.[1] ?? wire.colors[1] ?? wire.colors[0] ?? '#7fa7ff';
              const nextColors: [string, string?] = nextColorMode === 'dual'
                ? [nextPrimaryColor, nextSecondaryColor]
                : [nextPrimaryColor];
              return {
                ...wire,
                ...patch,
                colorMode: nextColorMode,
                colors: nextColors,
                thickness: Math.max(1, patch.thickness ?? wire.thickness ?? 1.8),
                label: patch.label ?? wire.label ?? '',
              };
            });

            applyEditorWireDraftChange(activeEditorTab.tabId, nextWires);
          }}
          onDeleteEditorWire={(wireId: string) => {
            if (!activeEditorTab) return;
            const currentWires = editorWireDrafts[activeEditorTab.tabId] ?? [];
            const nextWires = currentWires.filter((wire) => wire.id !== wireId);
            applyEditorWireDraftChange(activeEditorTab.tabId, nextWires);
            setEditorSelectedWireIdByTab((selectionMap) => ({ ...selectionMap, [activeEditorTab.tabId]: null }));
          }}
          onSaveEditor={activeEditorTab ? () => saveEditorRef.current?.() : undefined}
          onCancelEditor={activeEditorTab ? () => closeEditorTab(activeEditorTab.tabId) : undefined}
        />
      </Workspace>
      <Toolbar />
      {/* Custom component modal removed */}
      <HiddenInput key={importSeed} ref={fileInputRef} type="file" accept="application/json" onChange={handleFileChange} />
      {/* Дропдаун выбора номинала предохранителя */}
      {fuseDropdown && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 299 }}
            onPointerDown={() => setFuseDropdown(null)}
          />
          <FuseDropdownMenu style={{ left: fuseDropdown.screenX, top: fuseDropdown.screenY }}>
            {FUSE_RATINGS.map((rating) => {
              const inst = schema.instances.find((i) => i.id === fuseDropdown.instanceId);
              const currentRating = inst?.instanceRating ?? '15 A';
              return (
                <FuseDropdownItem
                  key={rating.label}
                  $active={currentRating === rating.label}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    updateInstanceRating(fuseDropdown.instanceId, rating.label);
                    setFuseDropdown(null);
                  }}
                >
                  <FuseRatingDot $color={rating.color} />
                  {rating.label}
                </FuseDropdownItem>
              );
            })}
          </FuseDropdownMenu>
        </>
      )}
    </Shell>
  );
};
