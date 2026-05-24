import type { AssetKind, BlueprintGraph, ExternalComponent } from '../core/graph/types';
import type { Bounds, XY } from '../shared/math';

export type { Bounds, XY };

export type PointType = 'power' | 'ground' | 'ignition' | 'acc' | 'signal' | 'can_h' | 'can_l';
export type WireColorMode = 'single' | 'dual';
export type SelectionKind = 'asset' | 'instance' | 'point' | 'wire' | 'section';
export type EditorTool = 'select' | 'wire' | 'section';

export type SectionHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface AssetPoint {
  id: string;
  position: XY;
  type: PointType;
  label?: string;
}

/** Эндпоинт провода: внешний пин или порт внутреннего экземпляра */
export interface AssetWireEndpoint {
  kind: 'port' | 'instance-port';
  /** id пина компонента (внешний) или assetPointId (у внутреннего экземпляра) */
  portId: string;
  /** Заполняется для kind === 'instance-port' */
  instanceId?: string;
}

export interface AssetInternalWire {
  id: string;
  /** @deprecated использовать from/to */
  fromPointId?: string;
  /** @deprecated использовать from/to */
  toPointId?: string;
  /** Расширенный формат эндпоинтов */
  from?: AssetWireEndpoint;
  to?: AssetWireEndpoint;
  colorMode?: WireColorMode;
  colors?: [string, string?];
  thickness?: number;
  crossSection?: number;
  label?: string;
}

/** Экземпляр компонента внутри кастомного узла */
export interface InternalInstance {
  id: string;
  assetId: string;
  position: XY;
}

export interface Asset {
  id: string;
  name: string;
  type: string;
  kind?: AssetKind;
  group: string;
  description: string;
  image?: string;
  /** Цвет акцентной шапки ноды на канвасе */
  color?: string;
  /** Номинал предохранителя, например '15 A' */
  rating?: string;
  points: AssetPoint[];
  internalWires?: AssetInternalWire[];
  internalInstances?: InternalInstance[];
  size: { width: number; height: number };
  splitterOutputCount?: number;
  blueprint?: BlueprintGraph;
  logic?: ExternalComponent;
}

export interface Instance {
  id: string;
  assetId: string;
  position: XY;
  rotation?: number;
  isOn?: boolean;
  /** Выбранный номинал предохранителя, переопределяет asset.rating */
  instanceRating?: string;
}

export interface WirePoint extends XY {
  id: string;
}

export interface Wire {
  id: string;
  fromPointId: string;
  toPointId: string;
  path: WirePoint[];
  colorMode: WireColorMode;
  colors: [string, string?];
  thickness: number;
  crossSection?: number;
  manualLengthCm?: number;
  label: string;
  length: number;
}

export interface Section {
  id: string;
  name: string;
  bounds: Bounds;
}

export interface PointRef {
  instanceId: string;
  assetPointId: string;
}

export interface SchemaState {
  assets: Asset[];
  instances: Instance[];
  wires: Wire[];
  sections: Section[];
}

export interface CanvasViewport {
  zoom: number;
  offset: XY;
  gridVisible: boolean;
  snapToGrid: boolean;
}

export interface SelectionState {
  kind: SelectionKind | null;
  ids: string[];
}

export interface InteractionState {
  mode: 'idle' | 'panning' | 'dragging' | 'wiring' | 'box-select' | 'section-draw' | 'section-resize';
  pointerId: number | null;
  start: XY | null;
  current: XY | null;
  wireDraft: WirePoint[];
  wireStartPointId: string | null;
  wireStartPointRef: PointRef | null;
  sectionDraft: { start: XY | null; current: XY | null };
  sectionResizeId: string | null;
  sectionResizeHandle: SectionHandle | null;
  hoverWireId: string | null;
  hoverPointIndex: number | null;
  hoverSegmentIndex: number | null;
  hoverInstanceId: string | null;
  hoverSectionId: string | null;
  hoverSectionHandle: SectionHandle | null;
}

export interface AppState {
  schema: SchemaState;
  canvas: CanvasViewport;
  selection: SelectionState;
  interaction: InteractionState;
  tool: EditorTool;
}
