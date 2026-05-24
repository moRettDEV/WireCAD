import type { Asset, AssetInternalWire, AssetPoint, InternalInstance } from '../../domain/types';

export interface PortDraft {
  id: string;
  label: string;
  role: 'input' | 'output' | 'bidirectional';
  x: number;
  y: number;
}

export interface PortWireDraft {
  id: string;
  /** id внешнего пина ИЛИ assetPointId внутреннего экземпляра */
  fromPortId: string;
  toPortId: string;
  /** Если задан — fromPortId относится к порту внутреннего экземпляра */
  fromInstanceId?: string;
  /** Если задан — toPortId относится к порту внутреннего экземпляра */
  toInstanceId?: string;
  colorMode: 'single' | 'dual';
  colors: [string, string?];
  thickness: number;
  crossSection?: number;
  label: string;
}

/** Черновик внутреннего экземпляра компонента */
export interface InternalInstanceDraft {
  id: string;
  assetId: string;
  x: number;
  y: number;
}

export const assetToPortDrafts = (asset: Asset): PortDraft[] => (
  (asset.points ?? []).map((p) => {
    const label = p.label ?? '';
    let role: PortDraft['role'] = 'bidirectional';
    const lower = label.toLowerCase();
    if (lower.startsWith('in') || lower.startsWith('i')) role = 'input';
    if (lower.startsWith('out') || lower.startsWith('o')) role = 'output';
    return ({ id: p.id, label, role, x: p.position.x, y: p.position.y });
  })
);

export const serializePortDraftsToPoints = (ports: PortDraft[]): AssetPoint[] => (
  ports.map((p) => ({ id: p.id, position: { x: p.x, y: p.y }, type: 'signal', label: p.label }))
);

export const assetToPortWireDrafts = (asset: Asset): PortWireDraft[] => (
  (asset.internalWires ?? []).map((wire) => {
    const colorMode = wire.colorMode === 'dual' ? 'dual' : 'single';
    const primaryColor = wire.colors?.[0] ?? '#7fa7ff';
    const secondaryColor = wire.colors?.[1] ?? primaryColor;
    // Новый расширенный формат
    if (wire.from && wire.to) {
      return {
        id: wire.id,
        fromPortId: wire.from.portId,
        fromInstanceId: wire.from.kind === 'instance-port' ? wire.from.instanceId : undefined,
        toPortId: wire.to.portId,
        toInstanceId: wire.to.kind === 'instance-port' ? wire.to.instanceId : undefined,
        colorMode,
        colors: colorMode === 'dual' ? [primaryColor, secondaryColor] : [primaryColor],
        thickness: wire.thickness ?? 1.8,
        crossSection: wire.crossSection,
        label: wire.label ?? '',
      };
    }
    // Легаси port-to-port формат
    return {
      id: wire.id,
      fromPortId: wire.fromPointId ?? '',
      toPortId: wire.toPointId ?? '',
      colorMode,
      colors: colorMode === 'dual' ? [primaryColor, secondaryColor] : [primaryColor],
      thickness: wire.thickness ?? 1.8,
      crossSection: wire.crossSection,
      label: wire.label ?? '',
    };
  })
);

export const serializePortWireDrafts = (wires: PortWireDraft[]): AssetInternalWire[] => (
  wires.map((wire) => ({
    id: wire.id,
    // Легаси-поля только для простых port-to-port
    fromPointId: !wire.fromInstanceId ? wire.fromPortId : undefined,
    toPointId: !wire.toInstanceId ? wire.toPortId : undefined,
    from: {
      kind: wire.fromInstanceId ? 'instance-port' : 'port',
      portId: wire.fromPortId,
      instanceId: wire.fromInstanceId,
    },
    to: {
      kind: wire.toInstanceId ? 'instance-port' : 'port',
      portId: wire.toPortId,
      instanceId: wire.toInstanceId,
    },
    colorMode: wire.colorMode,
    colors: wire.colorMode === 'dual'
      ? [wire.colors[0] ?? '#7fa7ff', wire.colors[1] ?? wire.colors[0] ?? '#7fa7ff']
      : [wire.colors[0] ?? '#7fa7ff'],
    thickness: Math.max(1, wire.thickness || 1.8),
    crossSection: wire.crossSection,
    label: wire.label ?? '',
  }))
);

export const assetToInternalInstanceDrafts = (asset: Asset): InternalInstanceDraft[] => (
  (asset.internalInstances ?? []).map((inst) => ({
    id: inst.id,
    assetId: inst.assetId,
    x: inst.position.x,
    y: inst.position.y,
  }))
);

export const serializeInternalInstances = (drafts: InternalInstanceDraft[]): InternalInstance[] => (
  drafts.map((draft) => ({
    id: draft.id,
    assetId: draft.assetId,
    position: { x: draft.x, y: draft.y },
  }))
);

/**
 * Возвращает все assetId, которые транзитивно содержат targetAssetId.
 * Используется для предотвращения рекурсии.
 */
export const getAssetIdsContaining = (targetAssetId: string, allAssets: Asset[]): Set<string> => {
  const result = new Set<string>();
  for (const asset of allAssets) {
    if (asset.id === targetAssetId) continue;
    const visited = new Set<string>();
    const queue = [asset.id];
    let containsTarget = false;
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);
      if (current === targetAssetId) { containsTarget = true; break; }
      const currentAsset = allAssets.find((a) => a.id === current);
      for (const inst of currentAsset?.internalInstances ?? []) {
        queue.push(inst.assetId);
      }
    }
    if (containsTarget) result.add(asset.id);
  }
  return result;
};

export const createGeneratedPortDrafts = (count: number, width: number, height: number): PortDraft[] => {
  const safeCount = Math.max(1, Math.round(count));
  const maxX = Math.max(0, width - 28);
  const inputs: PortDraft[] = [];
  const outputs: PortDraft[] = [];

  for (let index = 1; index <= safeCount; index += 1) {
    const y = Math.round((index * height) / (safeCount + 1));
    inputs.push({ id: crypto.randomUUID(), label: `i${index}`, role: 'input', x: maxX, y });
    outputs.push({ id: crypto.randomUUID(), label: `o${index}`, role: 'output', x: 0, y });
  }

  const interleaved: PortDraft[] = [];
  for (let index = 0; index < safeCount; index += 1) {
    interleaved.push(inputs[index], outputs[index]);
  }

  return interleaved;
};
