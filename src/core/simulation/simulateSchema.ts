import type { Asset, SchemaState } from '../../domain/types';
import type { ComponentDefinition, Signal, SimulationIssue, SimulationNodeState, SimulationResult } from '../graph/types';
import { getComponentDefinition } from '../graph/library';

interface CustomGraphConnection {
  fromPortId: string;
  toPortId: string;
}

interface CustomGraphLogic {
  kind?: string;
  preset?: 'light-switch' | 'manual';
  connections?: CustomGraphConnection[];
}

interface PortRecord {
  id: string;
  instanceId: string;
  asset: Asset;
  index: number;
}

const inactiveSignal = (): Signal => ({ active: false });

const cloneSignal = (signal: Signal): Signal => ({
  active: signal.active,
  sourceId: signal.sourceId,
  meta: signal.meta ? { ...signal.meta } : undefined,
});

const mergeSignals = (signals: Signal[]): Signal => {
  const activeSignals = signals.filter((signal) => signal.active);
  if (activeSignals.length === 0) {
    return inactiveSignal();
  }

  const sourceIds = new Set(activeSignals.map((signal) => signal.sourceId).filter((sourceId): sourceId is string => Boolean(sourceId)));
  return {
    active: true,
    sourceId: sourceIds.size === 1 ? sourceIds.values().next().value : undefined,
  };
};

const getPortRecords = (schema: SchemaState): PortRecord[] => {
  const records: PortRecord[] = [];
  for (const instance of schema.instances) {
    const asset = schema.assets.find((item) => item.id === instance.assetId);
    if (!asset) {
      continue;
    }

    asset.points.forEach((point, index) => {
      records.push({ id: `${instance.id}:${point.id}`, instanceId: instance.id, asset, index });
    });
  }
  return records;
};

const getPortRole = (definition: ComponentDefinition, index: number): ComponentDefinition['ports'][number]['role'] =>
  definition.ports[index]?.role ?? 'bidirectional';

const buildConnectedPointIds = (schema: SchemaState): Set<string> => {
  const connectedPointIds = new Set<string>();

  for (const wire of schema.wires) {
    connectedPointIds.add(wire.fromPointId);
    connectedPointIds.add(wire.toPointId);
  }

  return connectedPointIds;
};

const evaluateComponent = (
  definition: ComponentDefinition,
  pointStates: Map<string, SimulationNodeState>,
  pointIds: string[],
  instance: { isOn?: boolean },
  asset: Asset,
  connectedPointIds: Set<string>,
): Map<string, Signal> => {
  const nextStates = new Map<string, Signal>();
  const signals = pointIds.map((pointId) => cloneSignal(pointStates.get(pointId)?.signal ?? inactiveSignal()));
  const inputIndices = definition.ports.map((port, index) => ({ port, index })).filter(({ port }) => port.role === 'input' || port.role === 'bidirectional' || port.role === 'source').map(({ index }) => index);
  const outputIndices = definition.ports.map((port, index) => ({ port, index })).filter(({ port }) => port.role === 'output' || port.role === 'bidirectional' || port.role === 'source').map(({ index }) => index);
  const controlIndices = definition.ports.map((port, index) => ({ port, index })).filter(({ port }) => port.role === 'control').map(({ index }) => index);
  const mergedInput = mergeSignals(inputIndices.map((index) => signals[index] ?? inactiveSignal()));
  const mergedControl = mergeSignals(controlIndices.map((index) => signals[index] ?? inactiveSignal()));
  const mergedAll = mergeSignals(signals);
  const switchEnabled = Boolean(instance.isOn);

  pointIds.forEach((pointId, index) => {
    const role = getPortRole(definition, index);
    const currentSignal = signals[index] ?? inactiveSignal();

    if (definition.behavior === 'source') {
      nextStates.set(pointId, { active: role === 'source', sourceId: asset.id });
      return;
    }

    if (definition.behavior === 'sink') {
      nextStates.set(pointId, inactiveSignal());
      return;
    }

    if (definition.behavior === 'logic' && definition.logicNode) {
      if (role === 'output') {
        if (definition.logicNode === 'AND') {
          nextStates.set(pointId, { active: inputIndices.every((inputIndex) => signals[inputIndex]?.active), sourceId: mergedInput.sourceId });
          return;
        }
        if (definition.logicNode === 'OR') {
          nextStates.set(pointId, { active: inputIndices.some((inputIndex) => signals[inputIndex]?.active), sourceId: mergedInput.sourceId });
          return;
        }
        if (definition.logicNode === 'IF') {
          const conditionActive = signals[0]?.active ?? false;
          const thenSignal = signals[1] ?? inactiveSignal();
          const elseSignal = signals[2] ?? inactiveSignal();
          const nextSignal = conditionActive ? thenSignal : elseSignal;
          nextStates.set(pointId, { active: nextSignal.active, sourceId: nextSignal.sourceId ?? mergedInput.sourceId });
          return;
        }
        nextStates.set(pointId, { active: !signals[inputIndices[0] ?? 0]?.active, sourceId: mergedInput.sourceId });
        return;
      }

      nextStates.set(pointId, currentSignal);
      return;
    }

    if (definition.behavior === 'switch') {
      if (outputIndices.includes(index)) {
        nextStates.set(pointId, switchEnabled && mergedInput.active ? mergedInput : inactiveSignal());
        return;
      }

      if (role === 'control') {
        nextStates.set(pointId, currentSignal);
        return;
      }

      nextStates.set(pointId, mergedInput.active ? mergedInput : currentSignal);
      return;
    }

    if (definition.behavior === 'relay') {
      const terminalToIndex = new Map<string, number>();
      asset.points.forEach((point, pointIndex) => {
        const normalizedLabel = (point.label ?? '').trim();
        if (normalizedLabel) {
          terminalToIndex.set(normalizedLabel, pointIndex);
        }
      });

      const powerInIndex = terminalToIndex.get('30') ?? inputIndices[0] ?? -1;
      const coilGroundIndex = terminalToIndex.get('85') ?? -1;
      const out86Index = terminalToIndex.get('86') ?? -1;
      const out87Index = terminalToIndex.get('87') ?? outputIndices[0] ?? -1;

      const inputSignal = powerInIndex >= 0 ? (signals[powerInIndex] ?? inactiveSignal()) : mergedInput;
      const coilGroundPointId = coilGroundIndex >= 0 ? (pointIds[coilGroundIndex] ?? null) : null;
      const coilGroundConnected = coilGroundPointId ? connectedPointIds.has(coilGroundPointId) : false;
      const relayConducting = inputSignal.active && coilGroundConnected;

      if (index === out86Index || index === out87Index || outputIndices.includes(index)) {
        nextStates.set(pointId, relayConducting ? inputSignal : inactiveSignal());
        return;
      }

      if (index === powerInIndex || role === 'input') {
        nextStates.set(pointId, inputSignal.active ? inputSignal : currentSignal);
        return;
      }

      if (role === 'control') {
        nextStates.set(pointId, currentSignal);
        return;
      }

      nextStates.set(pointId, inputSignal.active ? inputSignal : currentSignal);
      return;
    }

    if (definition.behavior === 'fuse') {
      nextStates.set(pointId, mergedInput.active ? mergedInput : currentSignal);
      return;
    }

    if (definition.behavior === 'lamp') {
      nextStates.set(pointId, mergedInput.active ? mergedInput : currentSignal);
      return;
    }

    if (definition.behavior === 'splitter') {
      nextStates.set(pointId, mergedAll.active ? mergedAll : currentSignal);
      return;
    }

    nextStates.set(pointId, mergedAll.active ? mergedAll : currentSignal);
  });

  return nextStates;
};

const pushConflict = (issues: SimulationIssue[], nodeId: string, sourceIds: string[]): void => {
  if (sourceIds.length > 1) {
    issues.push({
      kind: 'conflict',
      sourceIds,
      nodeIds: [nodeId],
      wireIds: [],
      message: 'Сигналы конфликтуют в одной точке',
    });
  }
};

/**
 * Вычисляет состояния портов кастомного компонента на основе asset.internalWires.
 * Если соединений нет — все порты изолированы (не проводят сигнал).
 */
const evaluateByInternalWires = (
  asset: Asset,
  pointIds: string[],
  pointStates: Map<string, SimulationNodeState>,
): Map<string, Signal> => {
  const result = new Map<string, Signal>(
    pointIds.map((id) => [id, cloneSignal(pointStates.get(id)?.signal ?? inactiveSignal())]),
  );

  const internalWires = asset.internalWires ?? [];
  if (internalWires.length === 0) {
    // Нет внутренних соединений — все порты изолированы
    return new Map(pointIds.map((id) => [id, inactiveSignal()]));
  }

  // Строим маппинг assetPointId → instancePointId (формат instanceId:assetPointId)
  const assetToInstance = new Map<string, string>();
  for (const pid of pointIds) {
    const colonIndex = pid.indexOf(':');
    if (colonIndex === -1) continue;
    const assetPointId = pid.slice(colonIndex + 1);
    assetToInstance.set(assetPointId, pid);
  }

  // Двунаправленный граф смежности
  const adjacency = new Map<string, string[]>();
  for (const wire of internalWires) {
    const fromPid = assetToInstance.get(wire.fromPointId ?? '');
    const toPid = assetToInstance.get(wire.toPointId ?? '');
    if (!fromPid || !toPid) continue;
    if (!adjacency.has(fromPid)) adjacency.set(fromPid, []);
    if (!adjacency.has(toPid)) adjacency.set(toPid, []);
    adjacency.get(fromPid)!.push(toPid);
    adjacency.get(toPid)!.push(fromPid);
  }

  // Распространяем сигналы по графу
  const maxIterations = Math.max(1, pointIds.length);
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let didChange = false;
    for (const [fromPid, targets] of adjacency.entries()) {
      const fromSignal = result.get(fromPid) ?? inactiveSignal();
      if (!fromSignal.active) continue;
      for (const toPid of targets) {
        const current = result.get(toPid) ?? inactiveSignal();
        if (!current.active) {
          result.set(toPid, { active: true, sourceId: fromSignal.sourceId });
          didChange = true;
        }
      }
    }
    if (!didChange) break;
  }

  return result;
};

const evaluateCustomGraph = (
  schema: SchemaState,
  asset: Asset,
  pointIds: string[],
  pointStates: Map<string, SimulationNodeState>,
): Map<string, Signal> => {
  const logic = asset.logic?.logic as CustomGraphLogic | undefined;
  const signals = new Map<string, Signal>(pointIds.map((pointId) => [pointId, cloneSignal(pointStates.get(pointId)?.signal ?? inactiveSignal())]));

  // Fallback: if no custom-graph or no internal topology, use simple connections list if present
  if (!logic || logic.kind !== 'custom-graph') {
    return signals;
  }

  // If the simple connections array is provided and there are no internal instances/wires,
  // evaluate using the lightweight adjacency approach (backwards compatible).
  const simpleConnections = Array.isArray((logic as any).connections) ? (logic as any).connections as CustomGraphConnection[] : [];
  // Сначала пробуем internalInstances прямо на ассете, затем из logic
  const internalInstances = Array.isArray(asset.internalInstances) && asset.internalInstances.length > 0
    ? asset.internalInstances.map((inst) => ({ id: inst.id, assetId: inst.assetId, position: inst.position, x: inst.position.x, y: inst.position.y }))
    : Array.isArray((logic as any).internalInstances) ? (logic as any).internalInstances as Array<{ id: string; assetId: string; x?: number; y?: number; position?: { x?: number; y?: number } }> : [];
  // Провода из internalWires ассета или из logic
  const rawInternalWires = Array.isArray((logic as any).internalWires) ? (logic as any).internalWires as Array<{ id: string; points: Array<{ id: string; x: number; y: number }>; from?: any; to?: any; thickness?: number }> : [];

  if (internalInstances.length === 0 && rawInternalWires.length === 0 && simpleConnections.length > 0) {
    const adjacency = new Map<string, string[]>();
    for (const connection of simpleConnections) {
      if (!signals.has(connection.fromPortId) || !signals.has(connection.toPortId)) {
        continue;
      }

      const targets = adjacency.get(connection.fromPortId) ?? [];
      targets.push(connection.toPortId);
      adjacency.set(connection.fromPortId, targets);
    }

    const maxIterations = Math.max(1, pointIds.length);
    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
      let didChange = false;

      for (const [fromPortId, targets] of adjacency.entries()) {
        const sourceSignal = signals.get(fromPortId) ?? inactiveSignal();
        if (!sourceSignal.active) {
          continue;
        }

        for (const toPortId of targets) {
          const currentSignal = signals.get(toPortId) ?? inactiveSignal();
          if (currentSignal.active) {
            continue;
          }

          signals.set(toPortId, { active: true, sourceId: sourceSignal.sourceId ?? asset.id });
          didChange = true;
        }
      }

      if (!didChange) {
        break;
      }
    }

    return signals;
  }

  // Build a temporary sub-schema for internal simulation. We'll create an external instance
  // representing the outer ports and include internal instances/wires as a small schema.
  const EXT_ID = '__EXT__';
  const subSchema: SchemaState = {
    assets: [],
    instances: [],
    wires: [],
    sections: [],
  };

  // include parent asset so external ports resolve
  subSchema.assets.push(asset);

  // include all assets referenced by internal instances
  for (const ins of internalInstances) {
    const referenced = schema.assets.find((a) => a.id === ins.assetId);
    if (referenced && !subSchema.assets.find((a) => a.id === referenced.id)) {
      subSchema.assets.push(referenced);
    }
  }

  // external instance representing the outer asset's ports
  subSchema.instances.push({ id: EXT_ID, assetId: asset.id, position: { x: 0, y: 0 } });

  // internal instances
  for (const ins of internalInstances) {
    subSchema.instances.push({ id: ins.id, assetId: ins.assetId, position: { x: ins.x ?? ins.position?.x ?? 0, y: ins.y ?? ins.position?.y ?? 0 } });
  }

  // map internal wires into subSchema wires
  // Поддерживаем как rawInternalWires из logic, так и asset.internalWires с from/to эндпоинтами
  const makeEndpoint = (ref: any): string | null => {
    if (!ref) return null;
    // Новый формат: { kind: 'port'|'instance-port', portId, instanceId? }
    if (ref.kind === 'instance-port') {
      if (!ref.instanceId || !ref.portId) return null;
      return `${ref.instanceId}:${ref.portId}`;
    }
    if (ref.kind === 'port') {
      if (!ref.portId) return null;
      return `${EXT_ID}:${ref.portId}`;
    }
    // Легаси формат из logic: { kind: 'instance', instanceId, assetPointId }
    if (ref.kind === 'instance') {
      if (!ref.instanceId || !ref.assetPointId) return null;
      return `${ref.instanceId}:${ref.assetPointId}`;
    }
    return null;
  };

  for (const w of rawInternalWires) {
    const fromPointId = makeEndpoint(w.from) ?? '';
    const toPointId = makeEndpoint(w.to) ?? '';
    const path = (w.points ?? []).map((p: any) => ({ id: p.id ?? crypto.randomUUID(), x: p.x, y: p.y }));
    subSchema.wires.push({ id: w.id, fromPointId, toPointId, path, colorMode: 'single', colors: ['#5b8cff'], thickness: w.thickness ?? 1.5, length: 0, label: '' });
  }

  // Добавляем провода из нового формата asset.internalWires (с instance-port эндпоинтами)
  if (internalInstances.length > 0) {
    for (const aw of asset.internalWires ?? []) {
      if (!aw.from || !aw.to) continue;
      if (aw.from.kind === 'port' && aw.to.kind === 'port') continue; // простые pin-to-pin обрабатывает evaluateByInternalWires
      const fromPointId = makeEndpoint(aw.from) ?? '';
      const toPointId = makeEndpoint(aw.to) ?? '';
      if (!fromPointId || !toPointId) continue;
      if (subSchema.wires.some((wire) => wire.id === aw.id)) continue;
      subSchema.wires.push({ id: aw.id, fromPointId, toPointId, path: [], colorMode: 'single', colors: ['#5b8cff'], thickness: 1.5, length: 0, label: '' });
    }
  }

  // Build initial node states for the subSchema
  const subPortRecords = getPortRecords(subSchema);
  const subNodeStates = new Map<string, SimulationNodeState>();
  for (const record of subPortRecords) {
    // For external ports, map signal from provided pointStates by matching point id suffix
    if (record.instanceId === EXT_ID) {
      // find matching original point id in pointIds
      const match = pointIds.find((pid) => pid.endsWith(`:${record.id.split(':')[1]}`) || pid.endsWith(`:${record.asset.points[record.index]?.id}`));
      const provided = match ? pointStates.get(match) : undefined;
      subNodeStates.set(record.id, { signal: cloneSignal(provided?.signal ?? inactiveSignal()), contributors: provided?.contributors ? [...provided.contributors] : [] });
    } else {
      subNodeStates.set(record.id, { signal: inactiveSignal(), contributors: [] });
    }
  }

  // Connected points in subSchema
  const subConnectedPointIds = buildConnectedPointIds(subSchema);

  // Run a limited simulation loop on the sub-schema (similar to simulateSchema)
  const subMaxIterations = Math.max(1, subPortRecords.length);
  for (let iter = 0; iter < subMaxIterations; iter += 1) {
    const nextStates = new Map<string, SimulationNodeState>();
    for (const [nodeId, state] of subNodeStates.entries()) {
      nextStates.set(nodeId, { signal: cloneSignal(state.signal), contributors: [...state.contributors] });
    }

    for (const wire of subSchema.wires) {
      const fromSignal = subNodeStates.get(wire.fromPointId)?.signal ?? inactiveSignal();
      const toSignal = subNodeStates.get(wire.toPointId)?.signal ?? inactiveSignal();
      const merged = mergeSignals([fromSignal, toSignal]);

      if (merged.active) {
        const fromNode = nextStates.get(wire.fromPointId);
        const toNode = nextStates.get(wire.toPointId);
        if (fromNode) {
          fromNode.signal = merged;
          fromNode.contributors = [...new Set([...(fromNode.contributors ?? []), merged.sourceId ?? wire.id])];
          pushConflict([], wire.fromPointId, fromNode.contributors);
        }
        if (toNode) {
          toNode.signal = merged;
          toNode.contributors = [...new Set([...(toNode.contributors ?? []), merged.sourceId ?? wire.id])];
          pushConflict([], wire.toPointId, toNode.contributors);
        }
      }
    }

    const propagatedStates = new Map<string, SimulationNodeState>();
    for (const [nodeId, state] of nextStates.entries()) {
      propagatedStates.set(nodeId, { signal: cloneSignal(state.signal), contributors: [...state.contributors] });
    }

    const recordsByInstance = new Map<string, PortRecord[]>();
    for (const record of subPortRecords) {
      const list = recordsByInstance.get(record.instanceId) ?? [];
      list.push(record);
      recordsByInstance.set(record.instanceId, list);
    }

    for (const [instId, records] of recordsByInstance.entries()) {
      const instAsset = records[0]?.asset;
      if (!instAsset) continue;
      const inst = subSchema.instances.find((i) => i.id === instId) ?? { isOn: false } as any;
      const ids = records.map((r) => r.id);
      const subCustomLogic = instAsset.kind === 'custom' ? (instAsset.logic?.logic as CustomGraphLogic | undefined) : undefined;
      let evaluated: Map<string, Signal>;
      if (instAsset.kind === 'custom' && subCustomLogic?.kind === 'custom-graph') {
        evaluated = evaluateCustomGraph(schema, instAsset, ids, propagatedStates);
      } else if (instAsset.kind === 'custom') {
        evaluated = evaluateByInternalWires(instAsset, ids, propagatedStates);
      } else {
        evaluated = evaluateComponent(getComponentDefinition(instAsset.type, instAsset.points.length), propagatedStates, ids, inst, instAsset, subConnectedPointIds);
      }

      for (const [pointId, signal] of evaluated.entries()) {
        const state = nextStates.get(pointId);
        if (!state) continue;
        state.signal = signal;
        state.contributors = signal.active ? [...state.contributors, signal.sourceId ?? instAsset.id] : state.contributors;
      }
    }

    // compare snapshots
    const nextSnapshot = JSON.stringify(Array.from(nextStates.entries()));
    const currentSnapshot = JSON.stringify(Array.from(subNodeStates.entries()));
    subNodeStates.clear();
    for (const [nodeId, state] of nextStates.entries()) subNodeStates.set(nodeId, state);
    if (nextSnapshot === currentSnapshot) break;
  }

  // Map resulting signals for external ports back to the original outer pointIds
  const result = new Map<string, Signal>();
  for (const outerId of pointIds) {
    const suffix = outerId.split(':').slice(1).join(':');
    const extId = `${EXT_ID}:${suffix}`;
    const state = subNodeStates.get(extId);
    result.set(outerId, cloneSignal(state?.signal ?? inactiveSignal()));
  }

  return result;
};

export const simulateSchema = (schema: SchemaState, maxIterations = 12): SimulationResult => {
  const portRecords = getPortRecords(schema);
  const connectedPointIds = buildConnectedPointIds(schema);
  const nodeStates = new Map<string, SimulationNodeState>();
  const issues: SimulationIssue[] = [];

  for (const record of portRecords) {
    nodeStates.set(record.id, { signal: inactiveSignal(), contributors: [] });
  }

  for (const record of portRecords) {
    const definition = getComponentDefinition(record.asset.type, record.asset.points.length);
    if (definition.behavior === 'source' && getPortRole(definition, record.index) === 'source') {
      const state = nodeStates.get(record.id);
      if (state) {
        state.signal = { active: true, sourceId: record.asset.id };
        state.contributors = [record.asset.id];
      }
    }
  }

  let iterations = 0;
  for (; iterations < maxIterations; iterations += 1) {
    const nextStates = new Map<string, SimulationNodeState>();
    for (const [nodeId, state] of nodeStates.entries()) {
      nextStates.set(nodeId, { signal: cloneSignal(state.signal), contributors: [...state.contributors] });
    }

    for (const wire of schema.wires) {
      const fromSignal = nodeStates.get(wire.fromPointId)?.signal ?? inactiveSignal();
      const toSignal = nodeStates.get(wire.toPointId)?.signal ?? inactiveSignal();
      const merged = mergeSignals([fromSignal, toSignal]);

      if (merged.active) {
        const fromNode = nextStates.get(wire.fromPointId);
        const toNode = nextStates.get(wire.toPointId);
        if (fromNode) {
          fromNode.signal = merged;
          fromNode.contributors = [...new Set([...(fromNode.contributors ?? []), merged.sourceId ?? wire.id])];
          pushConflict(issues, wire.fromPointId, fromNode.contributors);
        }
        if (toNode) {
          toNode.signal = merged;
          toNode.contributors = [...new Set([...(toNode.contributors ?? []), merged.sourceId ?? wire.id])];
          pushConflict(issues, wire.toPointId, toNode.contributors);
        }
      }
    }

    const propagatedStates = new Map<string, SimulationNodeState>();
    for (const [nodeId, state] of nextStates.entries()) {
      propagatedStates.set(nodeId, {
        signal: cloneSignal(state.signal),
        contributors: [...state.contributors],
      });
    }

    const recordsByInstance = new Map<string, PortRecord[]>();
    for (const record of portRecords) {
      const list = recordsByInstance.get(record.instanceId) ?? [];
      list.push(record);
      recordsByInstance.set(record.instanceId, list);
    }

    for (const records of recordsByInstance.values()) {
      const asset = records[0]?.asset;
      if (!asset) {
        continue;
      }

      const instanceId = records[0]?.instanceId;
      const instance = schema.instances.find((item) => item.id === instanceId);
      if (!instance) {
        continue;
      }

      const pointIds = records.map((record) => record.id);
      const customGraphLogic = asset.kind === 'custom' ? (asset.logic?.logic as CustomGraphLogic | undefined) : undefined;
      const evaluated = asset.kind === 'custom' && (customGraphLogic?.kind === 'custom-graph' || (asset.internalInstances?.length ?? 0) > 0)
        ? evaluateCustomGraph(schema, asset, pointIds, propagatedStates)
        : asset.kind === 'custom'
        ? evaluateByInternalWires(asset, pointIds, propagatedStates)
        : evaluateComponent(getComponentDefinition(asset.type, asset.points.length), propagatedStates, pointIds, instance, asset, connectedPointIds);
      for (const [pointId, signal] of evaluated.entries()) {
        const state = nextStates.get(pointId);
        if (!state) {
          continue;
        }

        state.signal = signal;
        state.contributors = signal.active ? [...state.contributors, signal.sourceId ?? asset.id] : state.contributors;
      }
    }

    const nextSnapshot = JSON.stringify(Array.from(nextStates.entries()));
    const currentSnapshot = JSON.stringify(Array.from(nodeStates.entries()));
    nodeStates.clear();
    for (const [nodeId, state] of nextStates.entries()) {
      nodeStates.set(nodeId, state);
    }

    if (nextSnapshot === currentSnapshot) {
      break;
    }
  }

  const activeNodeIds = Array.from(nodeStates.entries()).filter(([, state]) => state.signal.active).map(([nodeId]) => nodeId);
  const activeWireIds = schema.wires.filter((wire) => nodeStates.get(wire.fromPointId)?.signal.active || nodeStates.get(wire.toPointId)?.signal.active).map((wire) => wire.id);

  return {
    nodes: Object.fromEntries(nodeStates.entries()),
    activeNodeIds,
    activeWireIds,
    issues,
    iterations: iterations + 1,
  };
};
