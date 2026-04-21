export interface Vector2 {
  x: number;
  y: number;
}

export interface SignalMeta {
  voltage?: number;
  current?: number;
  type?: string;
}

export interface Signal {
  active: boolean;
  sourceId?: string;
  meta?: SignalMeta;
}

export type AssetKind = 'base' | 'custom' | 'blueprint';
export type LogicNodeKind = 'AND' | 'OR' | 'NOT' | 'IF';
export type ComponentBehavior = 'source' | 'sink' | 'relay' | 'fuse' | 'lamp' | 'switch' | 'splitter' | 'logic' | 'passthrough';

export interface BlueprintPoint {
  id: string;
  x: number;
  y: number;
  type?: string;
  label?: string;
}

export interface BlueprintWire {
  id: string;
  from: string;
  to: string;
  path: Vector2[];
  colorMode: 'single' | 'dual';
  colors: [string, string?];
  thickness: number;
}

export interface BlueprintInstance {
  id: string;
  assetId: string;
  x: number;
  y: number;
  rotation?: number;
}

export interface BlueprintGraph {
  assets: BlueprintInstance[];
  wires: BlueprintWire[];
  points: BlueprintPoint[];
}

export interface ExternalComponent {
  id: string;
  name: string;
  inputs: number;
  outputs: number;
  logic: Record<string, unknown>;
}

export interface ComponentPort {
  id: string;
  role: 'input' | 'output' | 'control' | 'bidirectional' | 'source' | 'sink';
  label?: string;
}

export interface ComponentDefinition {
  kind: string;
  behavior: ComponentBehavior;
  ports: ComponentPort[];
  logicNode?: LogicNodeKind;
}

export interface SimulationIssue {
  kind: 'conflict' | 'short_circuit';
  sourceIds: string[];
  nodeIds: string[];
  wireIds: string[];
  message: string;
}

export interface SimulationNodeState {
  signal: Signal;
  contributors: string[];
}

export interface SimulationResult {
  nodes: Record<string, SimulationNodeState>;
  activeNodeIds: string[];
  activeWireIds: string[];
  issues: SimulationIssue[];
  iterations: number;
}
