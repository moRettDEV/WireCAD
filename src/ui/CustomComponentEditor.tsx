import React, { useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import styled from 'styled-components';
import type { AssetKind } from '../core/graph/types';
import type { Asset, AssetPoint } from '../domain/types';
import {
  assetToPortDrafts,
  assetToPortWireDrafts,
  assetToInternalInstanceDrafts,
  serializePortDraftsToPoints,
  serializePortWireDrafts,
  serializeInternalInstances,
  getAssetIdsContaining,
  type PortDraft as PortDraftUtil,
  type PortWireDraft,
  type InternalInstanceDraft,
} from './customComponentEditor/utils';
import { useAppStore } from '../state/appStore';
import Port from './customComponentEditor/Port';
import { StageWrapper, Stage, BoardLayer, ComponentShell, ShellHeader, ShellTitle, ShellColorDot } from './customComponentEditor/StageParts';
import { EditorShell } from './customComponentEditor/HeaderFooter';

type PortDraft = PortDraftUtil;

/** Точка начала провода — внешний пин или порт внутреннего экземпляра */
interface WireStartPoint {
  portId: string;
  instanceId?: string;
}

const SaveNotice = styled.div<{ $kind: 'success' | 'error' }>`
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 200;
  min-width: 280px;
  max-width: min(520px, calc(100% - 32px));
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid ${({ $kind }) => ($kind === 'success' ? 'rgba(96, 208, 151, 0.35)' : 'rgba(255, 120, 120, 0.35)')};
  background: ${({ $kind }) => ($kind === 'success' ? 'rgba(21, 44, 33, 0.96)' : 'rgba(54, 22, 24, 0.96)')};
  color: #eef3fb;
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.35);
  font-size: 13px;
  line-height: 1.35;
`;

/* ── Внутренний узел внутри ComponentShell ── */
const InternalNodeRoot = styled.div<{ $selected: boolean }>`
  position: absolute;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  background: ${({ $selected }) => ($selected ? '#1c2238' : '#13161f')};
  border: 1px solid ${({ $selected }) => ($selected ? '#5b8cff' : '#252b3c')};
  border-radius: 8px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.45);
  user-select: none;
  cursor: grab;
  min-width: 76px;

  &:active { cursor: grabbing; }
`;

const InternalNodeAccent = styled.div<{ $color: string }>`
  width: 3px;
  border-radius: 0 7px 7px 0;
  background: ${({ $color }) => $color};
  opacity: 0.8;
  flex-shrink: 0;
`;

const InternalNodeAccentLeft = styled.div<{ $color: string }>`
  width: 3px;
  border-radius: 7px 0 0 7px;
  background: ${({ $color }) => $color};
  opacity: 0.8;
  flex-shrink: 0;
`;

const InternalNodeBody = styled.div`
  flex: 1;
  padding: 5px 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`;

const InternalNodeName = styled.span`
  font-size: 10px;
  font-weight: 600;
  color: #cad2e2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const InternalNodeKind = styled.span`
  font-size: 9px;
  color: #454d61;
`;

const InternalPortsCol = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px 4px;
  flex-shrink: 0;
`;

const InternalPortDot = styled.div<{ $active: boolean }>`
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: ${({ $active }) => ($active ? '#57d39b' : '#353d55')};
  border: 1.5px solid ${({ $active }) => ($active ? 'rgba(87,211,155,0.5)' : 'rgba(255,255,255,0.1)')};
  box-shadow: ${({ $active }) => ($active ? '0 0 6px rgba(87,211,155,0.7)' : 'none')};
  cursor: crosshair;
  transition: background 100ms ease, box-shadow 100ms ease;
  pointer-events: auto;

  &:hover {
    background: ${({ $active }) => ($active ? '#57d39b' : '#5b8cff')};
    border-color: rgba(91,140,255,0.5);
    box-shadow: 0 0 5px rgba(91,140,255,0.4);
  }
`;

const DeleteBtn = styled.button`
  position: absolute;
  top: -7px;
  right: -7px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 1px solid rgba(255,255,255,0.08);
  background: #1a1d29;
  color: #6b738a;
  font-size: 9px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 100ms ease;
  pointer-events: auto;
  z-index: 5;

  ${InternalNodeRoot}:hover & { opacity: 1; }
  &:hover { background: rgba(220,60,60,0.25); color: #ff8080; }
`;

interface Props {
  mode: 'create' | 'edit';
  assetId?: string | null;
  initialKind?: string | null;
  onClose: () => void;
  onSaved?: (assetId: string, name: string) => void;
  onSaveReady?: (saveFn: () => void) => void;
  draft?: PortDraft[] | undefined;
  onDraftChange?: (draft: PortDraft[]) => void;
  wireDraft?: PortWireDraft[] | undefined;
  onWireDraftChange?: (draft: PortWireDraft[]) => void;
  selectedWireId?: string | null;
  onSelectedWireChange?: (wireId: string | null) => void;
  metaName?: string | undefined;
  metaColor?: string | undefined;
  metaUseDefaultHeaderColor?: boolean | undefined;
  metaPinCount?: number | undefined;
  metaDescription?: string | undefined;
  metaWidth?: number | undefined;
  metaHeight?: number | undefined;
  onMetaChange?: (meta: { name?: string; color?: string; useDefaultHeaderColor?: boolean; pinCount?: number; description?: string; width?: number; height?: number }) => void;
}

/**
 * Вычисляет позицию порта в координатах ComponentShell.
 * Для внешних пинов — из PortDraft, для экземпляров — по индексу.
 */
const computePortShellPos = (
  portId: string,
  instanceId: string | undefined,
  ports: PortDraft[],
  internalInstances: InternalInstanceDraft[],
  allAssets: Asset[],
): { x: number; y: number } | null => {
  if (!instanceId) {
    const p = ports.find((port) => port.id === portId);
    return p ? { x: p.x + 14, y: p.y + 14 } : null;
  }
  const inst = internalInstances.find((i) => i.id === instanceId);
  if (!inst) return null;
  const asset = allAssets.find((a) => a.id === inst.assetId);
  if (!asset) return null;
  const ptIdx = asset.points.findIndex((p) => p.id === portId);
  if (ptIdx === -1) return null;
  const isInput = ptIdx % 2 === 0;
  const groupPts = asset.points.filter((_, i) => isInput ? i % 2 === 0 : i % 2 !== 0);
  const idx = groupPts.findIndex((p) => p.id === portId);
  const portCenterY = inst.y + 8 + idx * 17 + 4;
  return isInput
    ? { x: inst.x, y: portCenterY }
    : { x: inst.x + 76, y: portCenterY };
};

export const CustomComponentEditor = ({
  mode, assetId, initialKind = null, onClose, onSaved, onSaveReady,
  draft, onDraftChange, wireDraft, onWireDraftChange,
  selectedWireId = null, onSelectedWireChange,
  metaName, metaColor, metaUseDefaultHeaderColor, metaPinCount, metaDescription, metaWidth, metaHeight, onMetaChange,
}: Props): ReactElement => {
  const addAsset = useAppStore((s) => s.addAsset);
  const replaceAsset = useAppStore((s) => s.replaceAsset);
  const schema = useAppStore((s) => s.schema);
  const allAssets = schema.assets;

  const existing = useMemo<Asset | null>(() => schema.assets.find((a) => a.id === assetId) ?? null, [schema.assets, assetId]);

  const [name, setName] = useState<string>(existing?.name ?? metaName ?? 'Новый компонент');
  const [description, setDescription] = useState<string>(existing?.description ?? metaDescription ?? '');
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: metaWidth ?? existing?.size.width ?? 193,
    height: metaHeight ?? existing?.size.height ?? 100,
  });
  const [color, setColor] = useState<string>(metaColor ?? existing?.color ?? '#5b8cff');
  const [useDefaultHeaderColor, setUseDefaultHeaderColor] = useState<boolean>(metaUseDefaultHeaderColor ?? !existing?.color);
  const [pinCount, setPinCount] = useState<number>(() => {
    if (typeof metaPinCount === 'number') return metaPinCount;
    if (existing?.points && existing.points.length >= 2) return Math.max(1, Math.floor(existing.points.length / 2));
    return 4;
  });

  const initialPorts = useMemo<PortDraft[]>(() => (existing ? assetToPortDrafts(existing) : []), [existing]);
  const [ports, setPorts] = useState<PortDraft[]>(initialPorts);

  const initialWires = useMemo<PortWireDraft[]>(() => (existing ? assetToPortWireDrafts(existing) : []), [existing]);
  const [wires, setWires] = useState<PortWireDraft[]>(initialWires);

  const initialInternalInstances = useMemo<InternalInstanceDraft[]>(() => (existing ? assetToInternalInstanceDrafts(existing) : []), [existing]);
  const [internalInstances, setInternalInstances] = useState<InternalInstanceDraft[]>(initialInternalInstances);
  const internalInstancesRef = useRef<InternalInstanceDraft[]>(internalInstances);
  React.useEffect(() => { internalInstancesRef.current = internalInstances; }, [internalInstances]);

  const [wireStartPort, setWireStartPortState] = useState<WireStartPoint | null>(null);
  const wireStartPortRef = useRef<WireStartPoint | null>(null);
  const setWireStart = (point: WireStartPoint | null): void => {
    wireStartPortRef.current = point;
    setWireStartPortState(point);
  };

  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [viewport, setViewport] = useState<{ x: number; y: number; zoom: number }>({ x: 0, y: 0, zoom: 1 });
  const viewportRef = useRef(viewport);
  React.useEffect(() => { viewportRef.current = viewport; }, [viewport]);
  const [saveNotice, setSaveNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [selectedInternalInstanceId, setSelectedInternalInstanceId] = useState<string | null>(null);

  /** Ассеты, запрещённые для добавления (рекурсия) */
  const blockedAssetIds = useMemo<Set<string>>(() => {
    if (!assetId) return new Set();
    return new Set([assetId, ...getAssetIdsContaining(assetId, allAssets)]);
  }, [allAssets, assetId]);

  const availableAssets = useMemo<Asset[]>(() => allAssets.filter((a) => !blockedAssetIds.has(a.id)), [allAssets, blockedAssetIds]);

  // Синхронизация draft/wireDraft от родителя
  React.useEffect(() => {
    if (draft && draft.length > 0) setPorts(draft);
    else if (!draft && existing) setPorts(assetToPortDrafts(existing));
  }, [draft, existing]);

  React.useEffect(() => { if (wireDraft !== undefined) setWires(wireDraft); }, [wireDraft]);

  // Синхронизация meta props
  /* eslint-disable react-hooks/exhaustive-deps */
  React.useEffect(() => { if (typeof metaName === 'string' && metaName !== name) setName(metaName); }, [metaName]);
  React.useEffect(() => { if (typeof metaColor === 'string' && metaColor !== color) setColor(metaColor); }, [metaColor]);
  React.useEffect(() => {
    if (typeof metaUseDefaultHeaderColor === 'boolean' && metaUseDefaultHeaderColor !== useDefaultHeaderColor) {
      setUseDefaultHeaderColor(metaUseDefaultHeaderColor);
    }
  }, [metaUseDefaultHeaderColor, useDefaultHeaderColor]);
  React.useEffect(() => { if (typeof metaPinCount === 'number' && metaPinCount !== pinCount) setPinCount(metaPinCount); }, [metaPinCount]);
  React.useEffect(() => { if (typeof metaDescription === 'string' && metaDescription !== description) setDescription(metaDescription); }, [description, metaDescription]);
  React.useEffect(() => { if (typeof metaWidth === 'number' && metaWidth !== size.width) setSize((s) => ({ ...s, width: metaWidth })); }, [metaWidth, size.width]);
  React.useEffect(() => { if (typeof metaHeight === 'number' && metaHeight !== size.height) setSize((s) => ({ ...s, height: metaHeight })); }, [metaHeight, size.height]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const stageRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef<{ x: number; y: number; startViewportX: number; startViewportY: number } | null>(null);
  const portsRef = useRef<PortDraft[]>(ports);
  React.useEffect(() => { portsRef.current = ports; }, [ports]);

  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const padding = 80;
    setViewport({
      x: Math.max(padding, (stageRect.width - size.width) / 2),
      y: Math.max(padding, (stageRect.height - size.height) / 2),
      zoom: 1,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && wireStartPortRef.current !== null) {
        setWireStart(null);
        setCursorPos(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  React.useEffect(() => {
    onMetaChange?.({ name, color, useDefaultHeaderColor, pinCount, description, width: size.width, height: size.height });
  }, [color, description, name, onMetaChange, pinCount, size.height, size.width, useDefaultHeaderColor]);

  const onSaveRef = useRef<() => void>(() => {});
  React.useLayoutEffect(() => { onSaveRef.current = onSave; });
  React.useEffect(() => {
    onSaveReady?.(() => onSaveRef.current());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSaveReady]);

  React.useEffect(() => {
    if (!saveNotice) return;
    const id = window.setTimeout(() => setSaveNotice(null), 2400);
    return () => window.clearTimeout(id);
  }, [saveNotice]);

  /* ── Перетаскивание внешних пинов ── */
  const startDrag = (ev: React.PointerEvent, id: string): void => {
    const startPort = portsRef.current.find((p) => p.id === id);
    const shellElement = shellRef.current;
    if (!startPort || !shellElement) return;
    ev.preventDefault();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const initialShellRect = shellElement.getBoundingClientRect();
    const pointerOffsetX = startX - (initialShellRect.left + startPort.x);
    const pointerOffsetY = startY - (initialShellRect.top + startPort.y);

    const onMove = (e: PointerEvent): void => {
      e.preventDefault();
      const currentShellRect = shellRef.current?.getBoundingClientRect();
      if (!currentShellRect) return;
      const shellWidth = shellRef.current?.clientWidth ?? size.width;
      const shellHeight = shellRef.current?.clientHeight ?? size.height;
      const maxX = Math.max(0, shellWidth - 28);
      const maxY = Math.max(0, shellHeight - 28);
      const pointerX = e.clientX - currentShellRect.left - pointerOffsetX;
      const nextY = e.clientY - currentShellRect.top - pointerOffsetY;
      setPorts((s) => {
        const next = s.map((p) => (p.id === id ? { ...p, x: Math.max(0, Math.min(maxX, pointerX)), y: Math.max(0, Math.min(maxY, nextY)) } : p));
        onDraftChange?.(next);
        return next;
      });
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  /* ── Перетаскивание внутренних экземпляров ── */
  const startInternalDrag = (ev: React.PointerEvent, instanceId: string): void => {
    ev.preventDefault();
    ev.stopPropagation();
    const inst = internalInstancesRef.current.find((i) => i.id === instanceId);
    const shellElement = shellRef.current;
    if (!inst || !shellElement) return;
    setSelectedInternalInstanceId(instanceId);
    const shellRect = shellElement.getBoundingClientRect();
    const offsetX = ev.clientX - shellRect.left - inst.x;
    const offsetY = ev.clientY - shellRect.top - inst.y;

    const onMove = (e: PointerEvent): void => {
      e.preventDefault();
      const rect = shellRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = Math.max(0, Math.min((shellRef.current?.clientWidth ?? size.width) - 80, e.clientX - rect.left - offsetX));
      const y = Math.max(0, Math.min((shellRef.current?.clientHeight ?? size.height) - 40, e.clientY - rect.top - offsetY));
      setInternalInstances((s) => s.map((i) => (i.id === instanceId ? { ...i, x, y } : i)));
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const updateWires = (updater: (current: PortWireDraft[]) => PortWireDraft[]): void => {
    setWires((current) => {
      const next = updater(current);
      onWireDraftChange?.(next);
      return next;
    });
  };

  const handlePortPointerDown = (event: React.PointerEvent, portId: string, instanceId?: string): void => {
    stopPointer(event);
    if (!instanceId && (event.shiftKey || event.altKey)) {
      startDrag(event, portId);
      return;
    }
    const clickedPoint: WireStartPoint = { portId, instanceId };
    if (!wireStartPort) {
      setWireStart(clickedPoint);
      return;
    }
    if (wireStartPort.portId === portId && wireStartPort.instanceId === instanceId) {
      setWireStart(null);
      setCursorPos(null);
      return;
    }
    updateWires((current) => {
      const from = wireStartPort;
      const to = clickedPoint;
      const alreadyExists = current.some((w) => (
        (w.fromPortId === from.portId && w.fromInstanceId === from.instanceId && w.toPortId === to.portId && w.toInstanceId === to.instanceId)
        || (w.fromPortId === to.portId && w.fromInstanceId === to.instanceId && w.toPortId === from.portId && w.toInstanceId === from.instanceId)
      ));
      if (alreadyExists) return current;
      const nextWire: PortWireDraft = {
        id: crypto.randomUUID(),
        fromPortId: from.portId,
        fromInstanceId: from.instanceId,
        toPortId: to.portId,
        toInstanceId: to.instanceId,
        colorMode: 'single',
        colors: ['#7fa7ff'],
        thickness: 1.8,
        crossSection: 1.5,
        label: '',
      };
      onSelectedWireChange?.(nextWire.id);
      return [...current, nextWire];
    });
    setWireStart(null);
    setCursorPos(null);
  };

  const removeInternalInstance = (instanceId: string): void => {
    setInternalInstances((s) => s.filter((i) => i.id !== instanceId));
    setWires((s) => {
      const nextWires = s.filter((w) => w.fromInstanceId !== instanceId && w.toInstanceId !== instanceId);
      onWireDraftChange?.(nextWires);
      if (selectedWireId && !nextWires.some((wire) => wire.id === selectedWireId)) {
        onSelectedWireChange?.(null);
      }
      return nextWires;
    });
    if (selectedInternalInstanceId === instanceId) setSelectedInternalInstanceId(null);
  };

  const onSave = (): void => {
    try {
      const points: AssetPoint[] = serializePortDraftsToPoints(ports);
      const nextKind: AssetKind = existing?.kind ?? (initialKind === 'base' || initialKind === 'blueprint' ? initialKind : 'custom');
      const nextType = existing?.type ?? (nextKind === 'base' ? 'chip' : 'custom-component');
      const nextGroup = existing?.group ?? (nextKind === 'base' ? 'base' : 'custom');
      const assetPayload: Omit<Asset, 'id'> = {
        name,
        type: nextType,
        group: nextGroup,
        kind: nextKind,
        description,
        points,
        internalWires: serializePortWireDrafts(wires),
        internalInstances: serializeInternalInstances(internalInstances),
        color: useDefaultHeaderColor ? undefined : color,
        size,
      };
      if (mode === 'create') {
        const id = addAsset(assetPayload);
        setSaveNotice({ kind: 'success', text: 'Компонент сохранён' });
        onSaved?.(id, name);
        return;
      }
      if (mode === 'edit' && assetId) {
        const updated = replaceAsset(assetId, assetPayload);
        if (!updated) { setSaveNotice({ kind: 'error', text: 'Не удалось найти компонент' }); return; }
        setSaveNotice({ kind: 'success', text: 'Изменения сохранены' });
        onSaved?.(assetId, name);
        return;
      }
      setSaveNotice({ kind: 'error', text: 'Не удалось сохранить компонент' });
    } catch (error) {
      setSaveNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Ошибка сохранения' });
    }
  };

  const stopPointer = (e: React.PointerEvent): void => { try { e.stopPropagation(); } catch { /* ignore */ } };
  const stopContext = (e: React.MouseEvent): void => { try { e.stopPropagation(); e.preventDefault(); } catch { /* ignore */ } };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 && event.button !== 1) return;
    if (!(event.target instanceof HTMLElement)) return;
    if (Boolean(event.target.closest('[data-pin="true"]'))) return;
    if (wireStartPortRef.current !== null && event.button === 0) {
      setWireStart(null);
      setCursorPos(null);
      return;
    }
    onSelectedWireChange?.(null);
    setSelectedInternalInstanceId(null);
    event.preventDefault();
    const startViewportX = viewportRef.current.x;
    const startViewportY = viewportRef.current.y;
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const onMove = (e: PointerEvent): void => {
      e.preventDefault();
      setViewport((v) => ({ ...v, x: startViewportX + e.clientX - startClientX, y: startViewportY + e.clientY - startClientY }));
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      panRef.current = null;
    };
    panRef.current = { x: startClientX, y: startClientY, startViewportX, startViewportY };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (wireStartPort !== null && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      const vp = viewportRef.current;
      setCursorPos({ x: (event.clientX - rect.left - vp.x) / vp.zoom, y: (event.clientY - rect.top - vp.y) / vp.zoom });
    }
  };

  const handleStageWheel = (event: React.WheelEvent<HTMLDivElement>): void => {
    if (!stageRef.current) return;
    event.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    if (event.ctrlKey || event.metaKey) {
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      const nextZoom = Math.max(0.25, Math.min(4, viewport.zoom * Math.exp(-event.deltaY * 0.0015)));
      const worldX = (pointerX - viewport.x) / viewport.zoom;
      const worldY = (pointerY - viewport.y) / viewport.zoom;
      setViewport({ x: pointerX - worldX * nextZoom, y: pointerY - worldY * nextZoom, zoom: nextZoom });
      return;
    }
    setViewport((v) => ({ ...v, x: v.x - event.deltaX, y: v.y - event.deltaY }));
  };

  const handleShellDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    const droppedAssetId = event.dataTransfer.getData('application/x-wirecad-internal-asset');
    if (!droppedAssetId || blockedAssetIds.has(droppedAssetId)) return;
    const shellElement = shellRef.current;
    if (!shellElement) return;
    const shellRect = shellElement.getBoundingClientRect();
    const x = Math.max(0, event.clientX - shellRect.left - 38);
    const y = Math.max(0, event.clientY - shellRect.top - 20);
    setInternalInstances((s) => [...s, { id: crypto.randomUUID(), assetId: droppedAssetId, x, y }]);
  };

  const wireStartPos = wireStartPort
    ? computePortShellPos(wireStartPort.portId, wireStartPort.instanceId, ports, internalInstances, allAssets)
    : null;
  const headerColor = useDefaultHeaderColor ? '#5b8cff' : color;

  return (
    <EditorShell onContextMenu={stopContext}>
      <StageWrapper>
        <Stage
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onContextMenu={stopContext}
          onWheel={handleStageWheel}
          onDragOver={(ev: React.DragEvent) => { ev.preventDefault(); ev.stopPropagation(); }}
          onDrop={(ev: React.DragEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
          }}
        >
          <BoardLayer style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}>
            <ComponentShell
              ref={shellRef}
              $width={size.width}
              $height={size.height}
              onPointerDown={stopPointer}
              onContextMenu={stopContext}
              onDragOver={(ev: React.DragEvent) => { ev.preventDefault(); ev.stopPropagation(); }}
              onDrop={handleShellDrop}
            >
              <ShellHeader $color={headerColor}>
                <ShellColorDot $color={headerColor} />
                <ShellTitle>{name}</ShellTitle>
              </ShellHeader>

              {/* SVG проводов */}
              <svg style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
                {wireStartPort && cursorPos && wireStartPos && (
                  <line
                    x1={wireStartPos.x} y1={wireStartPos.y}
                    x2={cursorPos.x} y2={cursorPos.y}
                    stroke="#7fa7ff" strokeWidth={1.8} strokeLinecap="round" strokeDasharray="6 4" opacity={0.7}
                  />
                )}
                {wires.map((wire) => {
                  const fromPos = computePortShellPos(wire.fromPortId, wire.fromInstanceId, ports, internalInstances, allAssets);
                  const toPos = computePortShellPos(wire.toPortId, wire.toInstanceId, ports, internalInstances, allAssets);
                  if (!fromPos || !toPos) return null;
                  const mx = (fromPos.x + toPos.x) / 2;
                  const primaryColor = wire.colors[0] ?? '#7fa7ff';
                  const secondaryColor = wire.colors[1] ?? wire.colors[0] ?? '#7fa7ff';
                  const thickness = Math.max(1, wire.thickness ?? 1.8);
                  const isSelectedWire = selectedWireId === wire.id;
                  return (
                    <g key={wire.id}>
                      <path
                        d={`M${fromPos.x},${fromPos.y} L${mx},${fromPos.y} L${mx},${toPos.y} L${toPos.x},${toPos.y}`}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={Math.max(8, thickness + 4)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          event.preventDefault();
                          onSelectedWireChange?.(wire.id);
                        }}
                      />
                      {wire.colorMode === 'dual' ? (
                        <>
                          <path
                            d={`M${fromPos.x},${fromPos.y} L${mx},${fromPos.y} L${mx},${toPos.y} L${toPos.x},${toPos.y}`}
                            fill="none"
                            stroke={primaryColor}
                            strokeWidth={Math.max(1, thickness * 0.5)}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={isSelectedWire ? 1 : 0.95}
                            transform="translate(0 -1)"
                          />
                          <path
                            d={`M${fromPos.x},${fromPos.y} L${mx},${fromPos.y} L${mx},${toPos.y} L${toPos.x},${toPos.y}`}
                            fill="none"
                            stroke={secondaryColor}
                            strokeWidth={Math.max(1, thickness * 0.5)}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={isSelectedWire ? 1 : 0.95}
                            transform="translate(0 1)"
                          />
                        </>
                      ) : (
                        <path
                          d={`M${fromPos.x},${fromPos.y} L${mx},${fromPos.y} L${mx},${toPos.y} L${toPos.x},${toPos.y}`}
                          fill="none"
                          stroke={primaryColor}
                          strokeWidth={thickness}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={isSelectedWire ? 1 : 0.92}
                        />
                      )}
                      {isSelectedWire && (
                        <path
                          d={`M${fromPos.x},${fromPos.y} L${mx},${fromPos.y} L${mx},${toPos.y} L${toPos.x},${toPos.y}`}
                          fill="none"
                          stroke="rgba(91,140,255,0.85)"
                          strokeWidth={thickness + 2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.6}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Внешние пины */}
              {ports.map((p) => (
                <Port
                  key={p.id} id={p.id} x={p.x} y={p.y} role={p.role} label={p.label}
                  active={wireStartPort?.portId === p.id && !wireStartPort?.instanceId}
                  onPointerDown={(event) => handlePortPointerDown(event, p.id)}
                />
              ))}

              {/* Внутренние экземпляры */}
              {internalInstances.map((inst) => {
                const instAsset = allAssets.find((a) => a.id === inst.assetId);
                if (!instAsset) return null;
                const inputs = instAsset.points.filter((_, i) => i % 2 === 0);
                const outputs = instAsset.points.filter((_, i) => i % 2 !== 0);
                const isSelected = selectedInternalInstanceId === inst.id;
                const maxPorts = Math.max(inputs.length, outputs.length, 1);
                const nodeHeight = Math.max(36, 16 + maxPorts * 17);
                return (
                  <InternalNodeRoot
                    key={inst.id}
                    style={{ left: inst.x, top: inst.y, minHeight: nodeHeight }}
                    $selected={isSelected}
                    onPointerDown={(ev) => startInternalDrag(ev, inst.id)}
                    data-pin="false"
                  >
                    <DeleteBtn
                      type="button"
                      aria-label="Удалить узел"
                      onPointerDown={(ev) => { ev.stopPropagation(); ev.preventDefault(); }}
                      onClick={(ev) => { ev.stopPropagation(); removeInternalInstance(inst.id); }}
                    >×</DeleteBtn>

                    {/* Левые порты (входы) */}
                    <InternalPortsCol>
                      {inputs.map((pt) => (
                        <InternalPortDot
                          key={pt.id}
                          $active={wireStartPort?.portId === pt.id && wireStartPort?.instanceId === inst.id}
                          data-pin="true"
                          title={pt.label ?? pt.id}
                          onPointerDown={(ev: React.PointerEvent) => {
                            ev.stopPropagation();
                            ev.preventDefault();
                            handlePortPointerDown(ev as unknown as React.PointerEvent, pt.id, inst.id);
                          }}
                        />
                      ))}
                    </InternalPortsCol>

                    <InternalNodeAccentLeft $color={instAsset.color ?? '#5b8cff'} />
                    <InternalNodeBody>
                      <InternalNodeName title={instAsset.name}>{instAsset.name}</InternalNodeName>
                      <InternalNodeKind>{instAsset.kind ?? 'base'}</InternalNodeKind>
                    </InternalNodeBody>
                    <InternalNodeAccent $color={instAsset.color ?? '#5b8cff'} />

                    {/* Правые порты (выходы) */}
                    <InternalPortsCol>
                      {outputs.map((pt) => (
                        <InternalPortDot
                          key={pt.id}
                          $active={wireStartPort?.portId === pt.id && wireStartPort?.instanceId === inst.id}
                          data-pin="true"
                          title={pt.label ?? pt.id}
                          onPointerDown={(ev: React.PointerEvent) => {
                            ev.stopPropagation();
                            ev.preventDefault();
                            handlePortPointerDown(ev as unknown as React.PointerEvent, pt.id, inst.id);
                          }}
                        />
                      ))}
                    </InternalPortsCol>
                  </InternalNodeRoot>
                );
              })}
            </ComponentShell>
          </BoardLayer>
        </Stage>
      </StageWrapper>

      {saveNotice && <SaveNotice $kind={saveNotice.kind}>{saveNotice.text}</SaveNotice>}
    </EditorShell>
  );
};

export default CustomComponentEditor;
