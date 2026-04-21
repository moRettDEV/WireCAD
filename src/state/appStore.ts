import { create, type StateCreator } from 'zustand';
import { persist } from 'zustand/middleware';
import { createDefaultSchema } from '../domain/defaults';
import type { Asset, AppState, CanvasViewport, EditorTool, Instance, InteractionState, PointRef, Section, SelectionState, SchemaState, Wire, WirePoint } from '../domain/types';
import { lineLength, snapPoint } from '../shared/math';
import type { XY } from '../shared/math';
import { simulateSchema } from '../core/simulation/simulateSchema';
import type { SimulationResult } from '../core/graph/types';
import { buildAutoRoutedWirePath, WIRE_PIXELS_PER_METER } from '../shared/wireGeometry';
import type { AssetPoint } from '../domain/types';

export interface AppActions {
  addAsset: (asset: Omit<Asset, 'id'>) => string;
  toggleInstanceState: (instanceId: string) => void;
  updateInstanceState: (instanceId: string, patch: Partial<Pick<Instance, 'isOn'>>) => void;
  setZoom: (zoom: number) => void;
  setOffset: (offset: XY) => void;
  toggleGrid: () => void;
  toggleSnapToGrid: () => void;
  setSelection: (selection: SelectionState) => void;
  clearSelection: () => void;
  setTool: (tool: EditorTool) => void;
  setInteraction: (patch: Partial<InteractionState>) => void;
  resetInteraction: () => void;
  addInstance: (assetId: string, position: XY) => void;
  updateInstancePosition: (instanceId: string, position: XY) => void;
  deleteSelected: () => void;
  updateAsset: (assetId: string, patch: Partial<Omit<Asset, 'id' | 'points'>>) => void;
  updateAssetPoints: (assetId: string, points: Asset['points']) => void;
  deleteAsset: (assetId: string) => void;
  addWire: (wire: Omit<Wire, 'id' | 'length'>) => void;
  updateWirePath: (wireId: string, path: WirePoint[]) => void;
  updateWireProperties: (wireId: string, patch: Partial<Pick<Wire, 'label' | 'crossSection' | 'colorMode' | 'colors' | 'manualLengthCm'>>) => void;
  updateWireLabel: (wireId: string, label: string) => void;
  deleteWire: (wireId: string) => void;
  addSection: (section: Omit<Section, 'id'>) => string;
  updateSection: (sectionId: string, patch: Partial<Section>) => void;
  routeAllWires: () => void;
  compactSchema: () => void;
  duplicateSelected: () => void;
  beginHistoryBatch: () => void;
  commitHistoryBatch: () => void;
  undo: () => void;
  redo: () => void;
  saveToLocalStorage: () => void;
  loadFromLocalStorage: () => void;
  importSchema: (schema: SchemaState) => void;
  setEditorMode: (mode: 'edit' | 'view') => void;
  runSimulation: () => void;
  toggleSimulation: () => void;
  clearSimulation: () => void;
}

interface AppStore extends AppState, AppActions {
  editorMode: 'edit' | 'view';
  historyPast: SchemaState[];
  historyFuture: SchemaState[];
  simulation: SimulationResult | null;
}

const STORAGE_KEY = 'wirecad:v2:state';
const LEGACY_STORAGE_KEYS = ['wirecad:state'];

if (typeof window !== 'undefined') {
  for (const legacyKey of LEGACY_STORAGE_KEYS) {
    window.localStorage.removeItem(legacyKey);
  }
}

const initialCanvas: CanvasViewport = { zoom: 1, offset: { x: 0, y: 0 }, gridVisible: true, snapToGrid: true };
const initialSelection: SelectionState = { kind: null, ids: [] };
const initialInteraction: InteractionState = {
  mode: 'idle',
  pointerId: null,
  start: null,
  current: null,
  wireDraft: [],
  wireStartPointId: null,
  wireStartPointRef: null,
  sectionDraft: { start: null, current: null },
  sectionResizeId: null,
  sectionResizeHandle: null,
  hoverWireId: null,
  hoverPointIndex: null,
  hoverSegmentIndex: null,
  hoverInstanceId: null,
  hoverSectionId: null,
  hoverSectionHandle: null,
};

const snapshot = (schema: SchemaState): SchemaState => JSON.parse(JSON.stringify(schema)) as SchemaState;
const createId = (): string => crypto.randomUUID();

const runSchemaSimulation = (schema: SchemaState): SimulationResult => simulateSchema(schema);

const updateSimulationIfActive = (state: AppStore, schema: SchemaState): SimulationResult | null => {
  if (!state.simulation) {
    return state.simulation;
  }

  return runSchemaSimulation(schema);
};

const routeWiresInSchema = (schema: SchemaState): SchemaState => {
  let workingSchema = snapshot(schema);
  const nextWires = workingSchema.wires.map((wire) => {
    const routedPath = buildAutoRoutedWirePath(workingSchema, wire);
    const storedPath = routedPath.map((point) => ({ id: crypto.randomUUID(), x: point.x, y: point.y }));
    const nextWire = { ...wire, path: storedPath, length: lineLength(storedPath) / WIRE_PIXELS_PER_METER };
    workingSchema = { ...workingSchema, wires: [...workingSchema.wires.filter((item) => item.id !== wire.id), nextWire] };
    return nextWire;
  });

  return { ...schema, wires: nextWires };
};

const getSchemaBounds = (schema: SchemaState): { x: number; y: number; width: number; height: number } | null => {
  if (schema.instances.length === 0) {
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const instance of schema.instances) {
    const asset = schema.assets.find((item) => item.id === instance.assetId);
    if (!asset) {
      continue;
    }

    minX = Math.min(minX, instance.position.x);
    minY = Math.min(minY, instance.position.y);
    maxX = Math.max(maxX, instance.position.x + asset.size.width);
    maxY = Math.max(maxY, instance.position.y + asset.size.height);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return null;
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

let historyBatchSnapshot: SchemaState | null = null;

const createHistoryState = <T extends { historyPast: SchemaState[]; historyFuture: SchemaState[]; schema: SchemaState }>(state: T): Pick<T, 'historyPast' | 'historyFuture'> => {
  if (historyBatchSnapshot) {
    return { historyPast: state.historyPast, historyFuture: [] };
  }

  return { historyPast: [...state.historyPast, snapshot(state.schema)], historyFuture: [] };
};

const resolvePointByRef = (schema: SchemaState, pointRef: PointRef): XY | null => {
  const instance = schema.instances.find((item) => item.id === pointRef.instanceId);
  const asset = schema.assets.find((item) => item.id === instance?.assetId);
  const point = asset?.points.find((item) => item.id === pointRef.assetPointId);
  if (!instance || !asset || !point) {
    return null;
  }

  return { x: instance.position.x + point.position.x, y: instance.position.y + point.position.y };
};

const normalizeGenericAssetPoints = (points: AssetPoint[], previousSize: { width: number; height: number }, nextSize: { width: number; height: number }): AssetPoint[] => {
  const widthScale = previousSize.width === 0 ? 1 : nextSize.width / previousSize.width;
  const heightScale = previousSize.height === 0 ? 1 : nextSize.height / previousSize.height;

  return points.map((point) => ({
    ...point,
    position: {
      x: Math.max(12, Math.min(nextSize.width - 12, point.position.x * widthScale)),
      y: Math.max(12, Math.min(nextSize.height - 12, point.position.y * heightScale)),
    },
  }));
};

const normalizeSplitterPoints = (asset: Asset): AssetPoint[] => {
  const nextCount = Math.max(2, asset.splitterOutputCount ?? asset.points.length - 1);
  const nextHeight = Math.max(88, 28 + nextCount * 28);
  const availableHeight = nextHeight - 24;
  const outputSpacing = nextCount <= 1 ? 0 : availableHeight / Math.max(1, nextCount - 1);
  const outputs = Array.from({ length: nextCount }, (_, index) => {
    const previousPoint = asset.points[index + 1];
    return {
      id: previousPoint?.id ?? createId(),
      position: { x: Math.max(12, asset.size.width - 24), y: 12 + outputSpacing * index },
      type: 'signal' as const,
      label: previousPoint?.label ?? `OUT ${index + 1}`,
    };
  });

  const inputPoint = asset.points[0] ?? { id: createId(), position: { x: 18, y: nextHeight / 2 }, type: 'signal' as const, label: 'IN' };
  return [
    { ...inputPoint, position: { x: 18, y: nextHeight / 2 }, type: 'signal', label: inputPoint.label ?? 'IN' },
    ...outputs,
  ];
};

const normalizeAssetPoints = (asset: Asset, points: AssetPoint[], previousSize: { width: number; height: number }): AssetPoint[] => {
  if (asset.type === 'splitter') {
    return normalizeSplitterPoints({ ...asset, points });
  }

  return normalizeGenericAssetPoints(points, previousSize, asset.size);
};

const createAppStore: StateCreator<AppStore> = (set, get) => ({
      schema: createDefaultSchema(),
      canvas: initialCanvas,
      selection: initialSelection,
      interaction: initialInteraction,
      tool: 'select',
      editorMode: 'edit',
      historyPast: [],
      historyFuture: [],
      simulation: null,
      beginHistoryBatch: () => {
        historyBatchSnapshot = snapshot(get().schema);
      },
      commitHistoryBatch: () => {
        const state = get();
        const batchSnapshot = historyBatchSnapshot;
        historyBatchSnapshot = null;

        if (!batchSnapshot) {
          return;
        }

        if (JSON.stringify(batchSnapshot) === JSON.stringify(state.schema)) {
          return;
        }

        set((current) => ({ historyPast: [...current.historyPast, batchSnapshot], historyFuture: [] }));
      },
      addAsset: (asset) => {
        const id = createId();
        // Ensure points are normalized to the asset size on insert so newly created/serialized
        // custom assets have compact pin placement when added to the main board.
        const tempAsset = { ...asset, id: createId() } as Asset;
        const normalizedPoints = normalizeAssetPoints(tempAsset, asset.points, asset.size);
        const nextAsset = { ...asset, id, points: normalizedPoints } as Asset;
        set((state) => ({
          ...createHistoryState(state),
          schema: { ...state.schema, assets: [...state.schema.assets, nextAsset] },
        }));
        return id;
      },
      setZoom: (zoom) => set((state) => ({ canvas: { ...state.canvas, zoom } })),
      setOffset: (offset) => set((state) => ({ canvas: { ...state.canvas, offset } })),
      toggleGrid: () => set((state) => ({ canvas: { ...state.canvas, gridVisible: !state.canvas.gridVisible } })),
      toggleSnapToGrid: () => set((state) => ({ canvas: { ...state.canvas, snapToGrid: !state.canvas.snapToGrid } })),
      setSelection: (selection) => set({ selection }),
      clearSelection: () => set({ selection: initialSelection }),
      setTool: (tool) => set({ tool }),
      setInteraction: (patch) => set((state) => ({ interaction: { ...state.interaction, ...patch } })),
      resetInteraction: () => set({ interaction: initialInteraction }),
      addInstance: (assetId, position) => {
        const nextPosition = get().canvas.snapToGrid ? snapPoint(position, 10) : position;
        const asset = get().schema.assets.find((item) => item.id === assetId);
        const id = createId();
        const instance = { id, assetId, position: nextPosition, isOn: asset?.type === 'switch' ? false : undefined };
        set((state) => ({
          ...createHistoryState(state),
          schema: { ...state.schema, instances: [...state.schema.instances, instance] },
          simulation: updateSimulationIfActive(state, { ...state.schema, instances: [...state.schema.instances, instance] }),
        }));
      },
      updateInstancePosition: (instanceId, position) => {
        const nextPosition = get().canvas.snapToGrid ? snapPoint(position, 10) : position;
        set((state) => ({
          ...createHistoryState(state),
          schema: { ...state.schema, instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, position: nextPosition } : instance)) },
          simulation: updateSimulationIfActive(state, { ...state.schema, instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, position: nextPosition } : instance)) }),
        }));
      },
      toggleInstanceState: (instanceId) => {
        set((state) => ({
          ...createHistoryState(state),
          schema: {
            ...state.schema,
            instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, isOn: !instance.isOn } : instance)),
          },
          simulation: updateSimulationIfActive(state, {
            ...state.schema,
            instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, isOn: !instance.isOn } : instance)),
          }),
        }));
      },
      updateInstanceState: (instanceId, patch) => {
        set((state) => ({
          ...createHistoryState(state),
          schema: { ...state.schema, instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, ...patch } : instance)) },
          simulation: updateSimulationIfActive(state, { ...state.schema, instances: state.schema.instances.map((instance) => (instance.id === instanceId ? { ...instance, ...patch } : instance)) }),
        }));
      },
      deleteSelected: () => {
        const selection = get().selection;
        if (!selection.kind || selection.ids.length === 0) {
          return;
        }

        set((state) => {
          if (selection.kind === 'instance') {
            const nextSchema = { ...state.schema, instances: state.schema.instances.filter((instance) => !selection.ids.includes(instance.id)) };
            return {
              ...createHistoryState(state),
              schema: nextSchema,
              simulation: updateSimulationIfActive(state, nextSchema),
              selection: initialSelection,
            };
          }
          if (selection.kind === 'wire') {
            const nextSchema = { ...state.schema, wires: state.schema.wires.filter((wire) => !selection.ids.includes(wire.id)) };
            return {
              ...createHistoryState(state),
              schema: nextSchema,
              simulation: updateSimulationIfActive(state, nextSchema),
              selection: initialSelection,
            };
          }
          if (selection.kind === 'section') {
            const nextSchema = { ...state.schema, sections: state.schema.sections.filter((section) => !selection.ids.includes(section.id)) };
            return {
              ...createHistoryState(state),
              schema: nextSchema,
              simulation: updateSimulationIfActive(state, nextSchema),
              selection: initialSelection,
            };
          }
          return state;
        });
      },
      duplicateSelected: () => {
        const selection = get().selection;
        if (!selection.kind || selection.ids.length === 0) {
          return;
        }

        const offset = { x: 16, y: 16 };

        set((state) => {
          if (selection.kind === 'asset') {
            const duplicatedAssets = state.schema.assets
              .filter((asset) => selection.ids.includes(asset.id))
              .map((asset) => {
                const clonedAsset = JSON.parse(JSON.stringify(asset)) as Asset;
                return {
                  ...clonedAsset,
                  id: createId(),
                  name: `${clonedAsset.name} Copy`,
                  points: clonedAsset.points.map((point) => ({ ...point, id: createId() })),
                };
              });

            if (duplicatedAssets.length === 0) {
              return state;
            }

            return {
              ...createHistoryState(state),
              schema: { ...state.schema, assets: [...state.schema.assets, ...duplicatedAssets] },
              selection: { kind: 'asset', ids: duplicatedAssets.map((asset) => asset.id) },
            };
          }

          if (selection.kind === 'instance') {
            const duplicatedInstances = state.schema.instances
              .filter((instance) => selection.ids.includes(instance.id))
              .map((instance) => ({
                ...instance,
                id: createId(),
                position: { x: instance.position.x + offset.x, y: instance.position.y + offset.y },
              }));

            if (duplicatedInstances.length === 0) {
              return state;
            }

            const nextSchema = { ...state.schema, instances: [...state.schema.instances, ...duplicatedInstances] };
            return {
              ...createHistoryState(state),
              schema: nextSchema,
              simulation: updateSimulationIfActive(state, nextSchema),
              selection: { kind: 'instance', ids: duplicatedInstances.map((instance) => instance.id) },
            };
          }

          if (selection.kind === 'wire') {
            const duplicatedWires = state.schema.wires
              .filter((wire) => selection.ids.includes(wire.id))
              .map((wire) => ({
                ...wire,
                id: createId(),
                path: wire.path.map((point) => ({ ...point, id: createId(), x: point.x + offset.x, y: point.y + offset.y })),
              }))
              .map((wire) => ({ ...wire, length: lineLength(wire.path) / WIRE_PIXELS_PER_METER }));

            if (duplicatedWires.length === 0) {
              return state;
            }

            const nextSchema = { ...state.schema, wires: [...state.schema.wires, ...duplicatedWires] };
            return {
              ...createHistoryState(state),
              schema: nextSchema,
              simulation: updateSimulationIfActive(state, nextSchema),
              selection: { kind: 'wire', ids: duplicatedWires.map((wire) => wire.id) },
            };
          }

          if (selection.kind === 'section') {
            const duplicatedSections = state.schema.sections
              .filter((section) => selection.ids.includes(section.id))
              .map((section) => ({
                ...section,
                id: createId(),
                bounds: {
                  ...section.bounds,
                  x: section.bounds.x + offset.x,
                  y: section.bounds.y + offset.y,
                },
              }));

            if (duplicatedSections.length === 0) {
              return state;
            }

            return {
              ...createHistoryState(state),
              schema: { ...state.schema, sections: [...state.schema.sections, ...duplicatedSections] },
              selection: { kind: 'section', ids: duplicatedSections.map((section) => section.id) },
            };
          }

          return state;
        });
      },
      updateAsset: (assetId, patch) => set((state) => {
        const nextAssets = state.schema.assets.map((asset) => {
          if (asset.id !== assetId) {
            return asset;
          }

          const nextAsset = { ...asset, ...patch };
          const pointsToNormalize = patch.size ? asset.points : nextAsset.points;
          const previousSize = patch.size ? asset.size : nextAsset.size;
          return { ...nextAsset, points: normalizeAssetPoints(nextAsset, pointsToNormalize, previousSize) };
        });

        const nextSchema = { ...state.schema, assets: nextAssets };
        return { ...createHistoryState(state), schema: nextSchema, simulation: updateSimulationIfActive(state, nextSchema) };
      }),
      updateAssetPoints: (assetId, points) => set((state) => {
        const nextAssets = state.schema.assets.map((asset) => {
          if (asset.id !== assetId) {
            return asset;
          }

          return { ...asset, points: normalizeAssetPoints(asset, points, asset.size) };
        });

        const nextSchema = { ...state.schema, assets: nextAssets };
        return { ...createHistoryState(state), schema: nextSchema, simulation: updateSimulationIfActive(state, nextSchema) };
      }),
      deleteAsset: (assetId: string) => set((state) => {
        const nextAssets = state.schema.assets.filter((asset) => asset.id !== assetId);
        const nextInstances = state.schema.instances.filter((instance) => instance.assetId !== assetId);
        const nextSchema = { ...state.schema, assets: nextAssets, instances: nextInstances };
        return {
          ...createHistoryState(state),
          schema: nextSchema,
          simulation: updateSimulationIfActive(state, nextSchema),
          selection: initialSelection,
        };
      }),
      addWire: (wire) => {
        const id = createId();
        const provisionalWire: Wire = { ...wire, id, length: 0 };
        const provisionalSchema: SchemaState = { ...get().schema, wires: [...get().schema.wires, provisionalWire] };
        const nextPath = wire.path.length <= 2
          ? buildAutoRoutedWirePath(provisionalSchema, provisionalWire)
          : wire.path;
        const storedPath = nextPath.map((point) => ({ id: crypto.randomUUID(), x: point.x, y: point.y }));
        const nextWire: Wire = { ...wire, id, path: storedPath, length: lineLength(storedPath) / WIRE_PIXELS_PER_METER };

        set((state) => ({
          ...createHistoryState(state),
          schema: { ...state.schema, wires: [...state.schema.wires, nextWire] },
          simulation: updateSimulationIfActive(state, { ...state.schema, wires: [...state.schema.wires, nextWire] }),
        }));
      },
      updateWirePath: (wireId, path) => set((state) => ({ ...createHistoryState(state), schema: { ...state.schema, wires: state.schema.wires.map((wire) => (wire.id === wireId ? { ...wire, path, length: lineLength(path) / WIRE_PIXELS_PER_METER } : wire)) }, simulation: updateSimulationIfActive(state, { ...state.schema, wires: state.schema.wires.map((wire) => (wire.id === wireId ? { ...wire, path, length: lineLength(path) / WIRE_PIXELS_PER_METER } : wire)) }) })),
      updateWireProperties: (wireId, patch) => set((state) => {
        const nextWires = state.schema.wires.map((wire) => {
          if (wire.id !== wireId) {
            return wire;
          }

          const nextCrossSection = patch.crossSection ?? wire.crossSection;
          const primaryColor = patch.colors?.[0] ?? wire.colors[0] ?? '#5b8cff';
          const secondaryColor = patch.colors?.[1] ?? wire.colors[1] ?? wire.colors[0] ?? '#5b8cff';
          const nextColors: Wire['colors'] = patch.colorMode === 'dual'
            ? [primaryColor, secondaryColor]
            : patch.colorMode === 'single'
              ? [primaryColor]
              : patch.colors ?? wire.colors;

          return {
            ...wire,
            ...patch,
            thickness: nextCrossSection ?? wire.thickness,
            colors: nextColors,
          };
        });

        const nextSchema = { ...state.schema, wires: nextWires };
        return { ...createHistoryState(state), schema: nextSchema, simulation: updateSimulationIfActive(state, nextSchema) };
      }),
      updateWireLabel: (wireId, label) => set((state) => ({ ...createHistoryState(state), schema: { ...state.schema, wires: state.schema.wires.map((wire) => (wire.id === wireId ? { ...wire, label } : wire)) }, simulation: updateSimulationIfActive(state, { ...state.schema, wires: state.schema.wires.map((wire) => (wire.id === wireId ? { ...wire, label } : wire)) }) })),
      deleteWire: (wireId) => set((state) => ({ ...createHistoryState(state), schema: { ...state.schema, wires: state.schema.wires.filter((wire) => wire.id !== wireId) }, simulation: updateSimulationIfActive(state, { ...state.schema, wires: state.schema.wires.filter((wire) => wire.id !== wireId) }) })),
      addSection: (section) => {
        const id = createId();
        set((state) => ({ ...createHistoryState(state), schema: { ...state.schema, sections: [...state.schema.sections, { ...section, id }] }, simulation: updateSimulationIfActive(state, { ...state.schema, sections: [...state.schema.sections, { ...section, id }] }) }));
        return id;
      },
      updateSection: (sectionId, patch) => set((state) => ({ ...createHistoryState(state), schema: { ...state.schema, sections: state.schema.sections.map((section) => (section.id === sectionId ? { ...section, ...patch } : section)) }, simulation: updateSimulationIfActive(state, { ...state.schema, sections: state.schema.sections.map((section) => (section.id === sectionId ? { ...section, ...patch } : section)) }) })),
      routeAllWires: () => set((state) => {
        const nextSchema = routeWiresInSchema(state.schema);
        return { ...createHistoryState(state), schema: nextSchema, simulation: updateSimulationIfActive(state, nextSchema) };
      }),
      compactSchema: () => set((state) => {
        const baseBounds = getSchemaBounds(state.schema);
        if (!baseBounds) {
          return state;
        }

        const sortedInstances = [...state.schema.instances].sort((left, right) => (left.position.y - right.position.y) || (left.position.x - right.position.x));
        const columns = Math.max(2, Math.ceil(Math.sqrt(sortedInstances.length)));
        const originX = baseBounds.x;
        const originY = baseBounds.y;

        let cursorX = originX;
        let cursorY = originY;
        let rowHeight = 0;
        let columnIndex = 0;

        const nextInstances = sortedInstances.map((instance) => {
          const asset = state.schema.assets.find((item) => item.id === instance.assetId);
          const width = asset?.size.width ?? 140;
          const height = asset?.size.height ?? 88;
          const nextInstance = { ...instance, position: { x: cursorX, y: cursorY } };

          cursorX += Math.max(220, width + 60);
          rowHeight = Math.max(rowHeight, Math.max(160, height + 60));
          columnIndex += 1;

          if (columnIndex >= columns) {
            columnIndex = 0;
            cursorX = originX;
            cursorY += rowHeight;
            rowHeight = 0;
          }

          return nextInstance;
        });

        const nextSchema: SchemaState = routeWiresInSchema({ ...state.schema, instances: nextInstances });
        return { ...createHistoryState(state), schema: nextSchema, simulation: updateSimulationIfActive(state, nextSchema) };
      }),
      undo: () => {
        const state = get();
        const previous = state.historyPast[state.historyPast.length - 1];
        if (!previous) {
          return;
        }

        historyBatchSnapshot = null;
        const previousSchema = snapshot(previous);
        set({ schema: previousSchema, historyPast: state.historyPast.slice(0, -1), historyFuture: [snapshot(state.schema), ...state.historyFuture], selection: initialSelection, simulation: updateSimulationIfActive(state, previousSchema) });
      },
      redo: () => {
        const state = get();
        const next = state.historyFuture[0];
        if (!next) {
          return;
        }

        historyBatchSnapshot = null;
        const nextSchema = snapshot(next);
        set({ schema: nextSchema, historyPast: [...state.historyPast, snapshot(state.schema)], historyFuture: state.historyFuture.slice(1), selection: initialSelection, simulation: updateSimulationIfActive(state, nextSchema) });
      },
      saveToLocalStorage: () => {
        const state = get();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schema: state.schema, canvas: state.canvas, editorMode: state.editorMode }));
      },
      loadFromLocalStorage: () => {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          return;
        }

        const parsed = JSON.parse(raw) as Partial<AppStore>;
        historyBatchSnapshot = null;
        set((state) => ({ schema: parsed.schema ?? state.schema, canvas: parsed.canvas ?? state.canvas, editorMode: parsed.editorMode ?? state.editorMode, simulation: updateSimulationIfActive(state, parsed.schema ?? state.schema) }));
      },
      importSchema: (schema) => set((state) => ({ ...createHistoryState(state), schema: snapshot(schema), simulation: updateSimulationIfActive(state, schema) })),
      setEditorMode: (mode) => set({ editorMode: mode }),
      runSimulation: () => set((state) => ({ simulation: simulateSchema(state.schema) })),
      toggleSimulation: () => set((state) => ({ simulation: state.simulation ? null : simulateSchema(state.schema) })),
      clearSimulation: () => set({ simulation: null }),
});

export const useAppStore = create<AppStore>()(
  persist(createAppStore, { name: STORAGE_KEY, partialize: (state) => ({ schema: state.schema, canvas: state.canvas, editorMode: state.editorMode }) }),
);

export const selectCanvas = (state: AppStore): CanvasViewport => state.canvas;
export const selectSchema = (state: AppStore): SchemaState => state.schema;
export const selectSelection = (state: AppStore): SelectionState => state.selection;
export const selectInteraction = (state: AppStore): InteractionState => state.interaction;
export const selectPointPosition = (state: AppStore, pointRef: PointRef): XY | null => resolvePointByRef(state.schema, pointRef);
