import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import type { Asset } from '../domain/types';
import type { ExternalComponent } from '../core/graph/types';
import { useAppStore } from '../state/appStore';

// --- Modal types & helpers (restored) ---
type PortRole = 'input' | 'output' | 'control' | 'bidirectional';

interface PointPosition {
  x: number;
  y: number;
}

interface CustomComponentPortDraft {
  id: string;
  label: string;
  role: PortRole;
  position: PointPosition;
}

interface CustomComponentInstanceDraft {
  id: string;
  assetId: string;
  position: PointPosition;
}

interface CustomComponentWirePoint {
  id: string;
  x: number;
  y: number;
}

interface CustomComponentWireRef {
  kind: 'port' | 'instance';
  portId?: string;
  instanceId?: string;
  assetPointId?: string;
}

interface CustomComponentWire {
  id: string;
  path: CustomComponentWirePoint[];
  from?: CustomComponentWireRef;
  to?: CustomComponentWireRef;
  thickness?: number;
  colors?: string[];
}

interface CustomComponentConnectionDraft {
  id: string;
  fromPortId: string;
  toPortId: string;
  label?: string;
  thickness?: number;
  colorMode?: 'single' | 'dual';
  colors?: string[];
  path?: PointPosition[];
}

interface SelectionRect {
  start: PointPosition;
  current: PointPosition;
}

interface DragState {
  pointerId: number;
  portIds: string[];
  startPoint: PointPosition;
  startPositions: Map<string, PointPosition>;
  moved: boolean;
}

interface WebKitGestureEvent extends Event {
  scale: number;
}

type LogicPreset = 'light-switch' | 'if' | 'manual';
type EditingTool = 'select' | 'connect' | 'pan';

interface ViewportState {
  offset: PointPosition;
  zoom: number;
}

export interface CustomComponentDraft {
  name: string;
  type: string;
  group: string;
  description: string;
  width: number;
  height: number;
  ports: CustomComponentPortDraft[];
  connections: CustomComponentConnectionDraft[];
  instances?: CustomComponentInstanceDraft[];
  wires?: CustomComponentWire[];
  logicPreset: LogicPreset;
}

export interface SerializedCustomComponent {
  asset: Omit<Asset, 'id'>;
  points: Asset['points'];
}

interface CustomComponentModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialDraft: CustomComponentDraft;
  editingAssetId?: string | null;
  onClose: () => void;
  onSave: (draft: CustomComponentDraft) => void;
}

const roles: Array<{ value: PortRole; label: string }> = [
  { value: 'input', label: 'Вход' },
  { value: 'output', label: 'Выход' },
  { value: 'control', label: 'Управление' },
  { value: 'bidirectional', label: 'Двунаправленный' },
];

const roleDescriptions: Record<PortRole, string> = {
  input: 'Вход — сюда приходит сигнал с датчика, кнопки или другого источника.',
  output: 'Выход — отсюда уходит сигнал к лампе, реле или другому узлу.',
  control: 'Управляющий — служебный контакт для логики, переключения и условий.',
  bidirectional: 'Двунаправленный — контакт можно использовать и как вход, и как выход.',
};

const createId = (): string => crypto.randomUUID();

const MODAL_BOARD_MIN_WIDTH = 1600;
const MODAL_BOARD_MIN_HEIGHT = 1000;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const getBoardDimensions = (draft: Pick<CustomComponentDraft, 'width' | 'height'>): { width: number; height: number } => ({
  width: Math.max(draft.width, MODAL_BOARD_MIN_WIDTH),
  height: Math.max(draft.height, MODAL_BOARD_MIN_HEIGHT),
});

const slugify = (value: string): string => value.trim().toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'custom-component';

const clonePort = (port: CustomComponentPortDraft): CustomComponentPortDraft => ({
  ...port,
  position: { ...port.position },
});

const cloneDraft = (draft: CustomComponentDraft): CustomComponentDraft => ({
  ...draft,
  ports: draft.ports.map(clonePort),
  connections: draft.connections.map((connection) => ({ ...connection })),
  instances: draft.instances ? draft.instances.map((ins) => ({ ...ins, position: { ...ins.position } })) : [],
  wires: draft.wires ? draft.wires.map((wire) => ({ ...wire, path: wire.path.map((p) => ({ ...p })) })) : [],
});

const findPortById = (ports: CustomComponentPortDraft[], portId: string): CustomComponentPortDraft | undefined => ports.find((port) => port.id === portId);

const getDefaultPorts = (): CustomComponentPortDraft[] => [
  { id: createId(), label: 'ГАБАРИТЫ', role: 'input', position: { x: 56, y: 56 } },
  { id: createId(), label: 'БЛИЖНИЙ', role: 'input', position: { x: 56, y: 110 } },
  { id: createId(), label: 'ДАЛЬНИЙ', role: 'input', position: { x: 56, y: 164 } },
  { id: createId(), label: 'ПОДСВЕТКА', role: 'output', position: { x: 404, y: 56 } },
  { id: createId(), label: 'КНОПКИ', role: 'output', position: { x: 404, y: 110 } },
  { id: createId(), label: 'ГАБАРИТЫ OUT', role: 'output', position: { x: 404, y: 164 } },
  { id: createId(), label: 'БЛИЖНИЙ OUT', role: 'output', position: { x: 404, y: 218 } },
  { id: createId(), label: 'ДАЛЬНИЙ OUT', role: 'output', position: { x: 404, y: 272 } },
];

const getLightSwitchConnections = (ports: CustomComponentPortDraft[]): CustomComponentConnectionDraft[] => {
  const [tail, low, high, panel, buttons, tailOut, lowOut, highOut] = ports;
  const connections: Array<CustomComponentConnectionDraft | null> = [
    tail && panel ? { id: createId(), fromPortId: tail.id, toPortId: panel.id } : null,
    tail && buttons ? { id: createId(), fromPortId: tail.id, toPortId: buttons.id } : null,
    tail && tailOut ? { id: createId(), fromPortId: tail.id, toPortId: tailOut.id } : null,
    low && panel ? { id: createId(), fromPortId: low.id, toPortId: panel.id } : null,
    low && buttons ? { id: createId(), fromPortId: low.id, toPortId: buttons.id } : null,
    low && tailOut ? { id: createId(), fromPortId: low.id, toPortId: tailOut.id } : null,
    low && lowOut ? { id: createId(), fromPortId: low.id, toPortId: lowOut.id } : null,
    high && panel ? { id: createId(), fromPortId: high.id, toPortId: panel.id } : null,
    high && buttons ? { id: createId(), fromPortId: high.id, toPortId: buttons.id } : null,
    high && tailOut ? { id: createId(), fromPortId: high.id, toPortId: tailOut.id } : null,
    high && lowOut ? { id: createId(), fromPortId: high.id, toPortId: lowOut.id } : null,
    high && highOut ? { id: createId(), fromPortId: high.id, toPortId: highOut.id } : null,
  ];

  return connections.filter((connection): connection is CustomComponentConnectionDraft => Boolean(connection));
};

const getIfPorts = (): CustomComponentPortDraft[] => [
  { id: createId(), label: 'СЕНСОР', role: 'input', position: { x: 56, y: 54 } },
  { id: createId(), label: 'ДА', role: 'input', position: { x: 56, y: 128 } },
  { id: createId(), label: 'НЕТ', role: 'input', position: { x: 56, y: 202 } },
  { id: createId(), label: 'ВЫХОД', role: 'output', position: { x: 404, y: 128 } },
];

const getIfConnections = (ports: CustomComponentPortDraft[]): CustomComponentConnectionDraft[] => {
  const [sensor, yes, no, output] = ports;
  const connections: Array<CustomComponentConnectionDraft | null> = [
    sensor && yes ? { id: createId(), fromPortId: sensor.id, toPortId: yes.id } : null,
    sensor && no ? { id: createId(), fromPortId: sensor.id, toPortId: no.id } : null,
    yes && output ? { id: createId(), fromPortId: yes.id, toPortId: output.id } : null,
    no && output ? { id: createId(), fromPortId: no.id, toPortId: output.id } : null,
  ];

  return connections.filter((connection): connection is CustomComponentConnectionDraft => Boolean(connection));
};

const buildIfDraft = (): CustomComponentDraft => {
  const ports = getIfPorts();
  return {
    name: 'IF',
    type: 'if-logic',
    group: 'Custom',
    description: 'Условный узел: если сенсор активен, запускается ветка ДА, иначе НЕТ.',
    width: 480,
    height: 312,
    ports,
    connections: getIfConnections(ports),
    logicPreset: 'if',
  };
};

const buildLightSwitchDraft = (): CustomComponentDraft => {
  const ports = getDefaultPorts();
  return {
    name: 'Автосвет',
    type: 'auto-light-switch',
    group: 'Custom',
    description: 'Кастомный компонент для габаритов, подсветки, ближнего и дальнего света.',
    width: 480,
    height: 328,
    ports,
    connections: getLightSwitchConnections(ports),
    logicPreset: 'light-switch',
  };
};

const buildEmptyDraft = (): CustomComponentDraft => ({
  name: 'Новый компонент',
  type: 'custom-component',
  group: 'Custom',
  description: 'Собери собственный компонент из контактов и связей.',
  width: 480,
  height: 312,
  ports: [],
  connections: [],
  logicPreset: 'manual',
});

const assetToDraft = (asset: Asset): CustomComponentDraft => {
  const defaultDraft = buildLightSwitchDraft();
  const logic = asset.logic?.logic as { kind?: string; preset?: 'light-switch' | 'if' | 'manual'; connections?: CustomComponentConnectionDraft[] } | undefined;
  return {
    name: asset.name,
    type: asset.type,
    group: asset.group,
    description: asset.description,
    width: asset.size.width,
    height: asset.size.height,
    ports: asset.points.map((point) => ({
      id: point.id,
      label: point.label ?? point.type.toUpperCase(),
      role: 'bidirectional',
      position: { x: point.position.x, y: point.position.y },
    })),
    connections: logic?.kind === 'custom-graph' && Array.isArray(logic.connections) ? logic.connections : defaultDraft.connections,
    instances: (logic && (logic as any).internalInstances && Array.isArray((logic as any).internalInstances)) ? (logic as any).internalInstances.map((ins: any) => ({ id: ins.id, assetId: ins.assetId, position: { x: ins.x ?? ins.position?.x ?? 0, y: ins.y ?? ins.position?.y ?? 0 } })) : [],
    logicPreset: logic?.preset ?? 'manual',
  };
};

const serializeDraft = (draft: CustomComponentDraft): SerializedCustomComponent => {
  // Build a compact bounding box based on external ports and instances.
  const PADDING = 28;

  // Collect port positions (external pins)
  const portPositions = draft.ports.map((p) => ({ id: p.id, x: p.position.x, y: p.position.y, role: p.role, label: p.label }));

  // If no ports, fallback to a small default area
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  if (portPositions.length === 0) {
    minX = 0; minY = 0; maxX = 120; maxY = 80;
  } else {
    for (const p of portPositions) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }

  // Expand bounds to include instances extents
  for (const ins of draft.instances ?? []) {
    const asset = useAppStore.getState().schema.assets.find((a) => a.id === ins.assetId);
    const w = asset?.size?.width ?? 80;
    const h = asset?.size?.height ?? 56;
    minX = Math.min(minX, ins.position.x - w / 2);
    minY = Math.min(minY, ins.position.y - h / 2);
    maxX = Math.max(maxX, ins.position.x + w / 2);
    maxY = Math.max(maxY, ins.position.y + h / 2);
  }

  const width = Math.max(120, Math.round(maxX - minX + PADDING * 2));
  const height = Math.max(72, Math.round(maxY - minY + PADDING * 2));

  // Layout inputs on left and outputs on right evenly
  const inputs = draft.ports.filter((p) => p.role === 'input' || p.role === 'control');
  const outputs = draft.ports.filter((p) => p.role === 'output' || p.role === 'control');
  const middle = draft.ports.filter((p) => p.role === 'bidirectional');

  const arrangeYs = (count: number) => {
    const top = PADDING; const bottom = height - PADDING;
    if (count <= 1) return [height / 2];
    const step = (bottom - top) / (count - 1);
    return Array.from({ length: count }, (_, i) => Math.round(top + i * step));
  };

  const inputYs = arrangeYs(inputs.length);
  const outputYs = arrangeYs(outputs.length);
  const middleYs = arrangeYs(middle.length);

  const points: Asset['points'] = [];
  // map positions into compact coordinates
  for (let i = 0; i < inputs.length; i += 1) {
    const p = inputs[i];
    points.push({ id: p.id, position: { x: PADDING, y: inputYs[i] }, type: 'signal', label: p.label });
  }
  for (let i = 0; i < middle.length; i += 1) {
    const p = middle[i];
    points.push({ id: p.id, position: { x: Math.round(width / 2), y: middleYs[i] }, type: 'signal', label: p.label });
  }
  for (let i = 0; i < outputs.length; i += 1) {
    const p = outputs[i];
    points.push({ id: p.id, position: { x: width - PADDING, y: outputYs[i] }, type: 'signal', label: p.label });
  }

  const inputCount = inputs.length;
  const outputCount = outputs.length;

  // shift instances relative to new origin (minX,minY) and padding
  const serializedInstances = (draft.instances ?? []).map((ins) => ({ id: ins.id, assetId: ins.assetId, x: Math.round(ins.position.x - minX + PADDING), y: Math.round(ins.position.y - minY + PADDING) }));

  const serializedWires = (draft.wires ?? []).map((wire) => ({ id: wire.id, points: wire.path.map((p) => ({ id: p.id, x: Math.round(p.x - minX + PADDING), y: Math.round(p.y - minY + PADDING) })), from: wire.from ?? null, to: wire.to ?? null, thickness: wire.thickness ?? 1.5, colors: wire.colors ?? ['#5b8cff'] }));

  return {
    asset: {
      name: draft.name.trim() || 'Custom component',
      type: draft.type.trim() || slugify(draft.name),
      kind: 'custom',
      group: draft.group.trim() || 'Custom',
      description: draft.description.trim() || 'Пользовательский компонент',
      size: { width: Math.max(80, Math.round(width)), height: Math.max(48, Math.round(height)) },
      points: points.map((point) => ({ id: point.id, position: { x: point.position.x, y: point.position.y }, type: 'signal', label: point.label })),
      logic: {
        id: draft.type.trim() || slugify(draft.name),
        name: draft.name.trim() || 'Custom component',
        inputs: inputCount,
        outputs: outputCount,
        logic: {
          kind: 'custom-graph',
          preset: draft.logicPreset,
          connections: draft.connections.map((connection) => ({ ...connection })),
          ports: draft.ports.map((port) => ({ id: port.id, label: port.label, role: port.role, x: 0, y: 0 })),
          internalInstances: serializedInstances,
          internalWires: serializedWires,
        },
      } satisfies ExternalComponent,
    },
    points,
  };
};

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 12, 16, 0.72);
  backdrop-filter: blur(10px);
`;

const Dialog = styled.div`
  width: min(1280px, 100%);
  max-height: min(92vh, 980px);
  overflow: hidden;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(180deg, #1b1e25, #14171d);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5);
  display: grid;
  grid-template-rows: auto 1fr auto;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
`;

const TitleGroup = styled.div`
  display: grid;
  gap: 4px;
`;

const Title = styled.h2`
  margin: 0;
  font-size: 18px;
`;

const Subtitle = styled.div`
  color: #8d96a8;
  font-size: 13px;
`;

const Layout = styled.div`
  min-height: 0;
  display: grid;
  grid-template-columns: 260px 1fr 360px;
`;

const Sidebar = styled.div`
  min-height: 0;
  overflow: auto;
  padding: 18px 12px;
`;

const RightSidebar = styled.div`
  min-height: 0;
  overflow: auto;
  padding: 18px 16px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
`;

const Content = styled.div`
  min-height: 0;
  overflow: auto;
  padding: 18px;
  display: grid;
  gap: 18px;
`;

const Footer = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
`;

const FieldGroup = styled.div`
  display: grid;
  gap: 10px;
  margin-bottom: 18px;
`;

const Field = styled.label`
  display: grid;
  gap: 6px;
  font-size: 12px;
  color: #a7b1c2;
`;

const Input = styled.input`
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #14171d;
  color: #e8ecf3;
`;

const NumberInput = styled(Input)`
  max-width: 160px;
`;

const Select = styled.select`
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #14171d;
  color: #e8ecf3;
`;

const Textarea = styled.textarea`
  min-height: 88px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #14171d;
  color: #e8ecf3;
  resize: vertical;
`;

const ButtonRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const Button = styled.button<{ $variant?: 'primary' | 'ghost' }>`
  border: 1px solid ${({ $variant }) => ($variant === 'primary' ? 'rgba(91, 140, 255, 0.72)' : 'rgba(255, 255, 255, 0.08)')};
  background: ${({ $variant }) => ($variant === 'primary' ? 'rgba(91, 140, 255, 0.2)' : '#1f2430')};
  color: #e8ecf3;
  border-radius: 10px;
  padding: 10px 12px;
  font-weight: 600;
`;

const SectionTitle = styled.div`
  margin: 0 0 10px;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8d96a8;
`;

const StageShell = styled.div`
  display: grid;
  gap: 14px;
`;

const StageToolbar = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
`;

const StageHint = styled.div`
  color: #8d96a8;
  font-size: 13px;
`;

const ToolBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const ToolButton = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.72)' : 'rgba(255, 255, 255, 0.08)')};
  background: ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.18)' : '#1f2430')};
  color: #e8ecf3;
  border-radius: 10px;
  padding: 8px 10px;
  font-weight: 600;
`;

const ToolShortcut = styled.span`
  color: #8d96a8;
  font-size: 12px;
`;

const Stage = styled.div`
  position: relative;
  width: 100%;
  min-height: 720px;
  overflow: auto;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background:
    linear-gradient(rgba(91, 140, 255, 0.08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(91, 140, 255, 0.08) 1px, transparent 1px),
    #11141a;
  background-size: 24px 24px;
  touch-action: none;
  overflow: hidden;
`;

const StageCanvas = styled.div<{ $width: number; $height: number }>`
  position: absolute;
  left: 0;
  top: 0;
  width: ${({ $width }) => `${Math.max($width, MODAL_BOARD_MIN_WIDTH)}px`};
  height: ${({ $height }) => `${Math.max($height, MODAL_BOARD_MIN_HEIGHT)}px`};
  transform-origin: 0 0;
`;

const GraphSvg = styled.svg`
  position: absolute;
  inset: 0;
  pointer-events: none;
`;

const PortNode = styled.button<{ $selected: boolean; $role: PortRole }>`
  position: absolute;
  min-width: 120px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.9)' : 'rgba(255, 255, 255, 0.08)')};
  background: ${({ $selected, $role }) => ($selected ? 'rgba(91,140,255,0.08)' : ($role === 'input' ? 'rgba(91, 140, 255, 0.06)' : $role === 'output' ? 'rgba(87, 211, 155, 0.04)' : 'rgba(255, 184, 108, 0.04)'))};
  color: #e8ecf3;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  transform: translate(-50%, -50%);
  box-shadow: ${({ $selected }) => ($selected ? '0 0 0 4px rgba(91, 140, 255, 0.12)' : 'none')};
  outline: none;
  -webkit-tap-highlight-color: transparent;
`;

const InstanceNode = styled.div<{ $selected: boolean }>`
  position: absolute;
  border-radius: 10px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(91,140,255,0.9)' : 'rgba(255,255,255,0.08)')};
  background: #1b1f24;
  color: #e8ecf3;
  padding: 6px 10px;
  transform: translate(-50%, -50%);
  min-width: 92px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  box-shadow: ${({ $selected }) => ($selected ? '0 0 0 6px rgba(91,140,255,0.08)' : 'none')};
`;

const PortAnchor = styled.span<{ $role: PortRole }>`
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  transform: translateY(-50%);
  background: ${({ $role }) => ($role === 'input' ? '#5b8cff' : $role === 'output' ? '#57d39b' : '#ffb86c')};
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.04), 0 0 0 1px rgba(0, 0, 0, 0.2) inset;
`;

const PortDot = styled(PortAnchor)<{ $role: PortRole }>`
  ${({ $role }) => ($role === 'input' ? 'left: 8px;' : 'right: 8px;')}
`;

const RoleDescriptionList = styled.div`
  display: grid;
  gap: 8px;
  margin-top: 12px;
`;

const RoleDescriptionItem = styled.div`
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #1f2430;
  color: #e8ecf3;
  font-size: 13px;
`;

const RoleDescriptionTitle = styled.div`
  margin-bottom: 4px;
  font-weight: 700;
`;

const PortLabel = styled.div`
  font-size: 12px;
  color: #a7b1c2;
`;

const PortTitle = styled.div`
  font-weight: 700;
  font-size: 13px;
`;

const PortList = styled.div`
  display: grid;
  gap: 10px;
`;

const PaletteDraggable = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px dashed rgba(255,255,255,0.06);
  background: rgba(255,255,255,0.02);
  color: #e8ecf3;
  font-size: 13px;
  cursor: grab;
`;

const PortGroup = styled.div`
  display: grid;
  gap: 8px;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(31, 36, 48, 0.72);
`;

const PortGroupHeader = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  border: 0;
  background: transparent;
  color: #e8ecf3;
  padding: 0;
  font-weight: 700;
  text-align: left;
`;

const PortGroupMeta = styled.span`
  color: #8d96a8;
  font-size: 12px;
  font-weight: 500;
`;

const PortCard = styled.div<{ $selected?: boolean }>`
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.85)' : 'rgba(255, 255, 255, 0.08)')};
  border-radius: 12px;
  background: #1f2430;
  padding: 10px;
  display: grid;
  gap: 10px;
  box-shadow: ${({ $selected }) => ($selected ? '0 0 0 3px rgba(91, 140, 255, 0.16)' : 'none')};
`;

const PortCardRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 112px auto;
  gap: 8px;
`;

const ConnectionList = styled.div`
  display: grid;
  gap: 8px;
`;

const ConnectionRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #1f2430;
  color: #a7b1c2;
  font-size: 13px;
`;

const SmallButton = styled.button`
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #14171d;
  color: #e8ecf3;
  border-radius: 8px;
  padding: 6px 8px;
`;

const formatRole = (role: PortRole): string => roles.find((item) => item.value === role)?.label ?? role;

export const createLightSwitchDraft = (): CustomComponentDraft => cloneDraft(buildLightSwitchDraft());

export const createEmptyDraft = (): CustomComponentDraft => cloneDraft(buildEmptyDraft());

export const createIfDraft = (): CustomComponentDraft => cloneDraft(buildIfDraft());

export const assetToCustomComponentDraft = (asset: Asset): CustomComponentDraft => cloneDraft(assetToDraft(asset));

export const serializeCustomComponentDraft = serializeDraft;

export const CustomComponentModal = ({ isOpen, mode, initialDraft, editingAssetId, onClose, onSave }: CustomComponentModalProps): ReactElement | null => {
  const [draft, setDraft] = useState<CustomComponentDraft>(cloneDraft(initialDraft));
  const [tool, setTool] = useState<EditingTool>('select');
  const [selectedPortIds, setSelectedPortIds] = useState<string[]>([]);
  const [connectionAnchorId, setConnectionAnchorId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<SelectionRect | null>(null);
  const [viewport, setViewport] = useState<ViewportState>({ offset: { x: 0, y: 0 }, zoom: 1 });
  const [collapsedGroups, setCollapsedGroups] = useState<Record<PortRole, boolean>>({
    input: false,
    output: false,
    control: false,
    bidirectional: false,
  });
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'tree' | 'palette'>('tree');
  const dragStateRef = useRef<DragState | null>(null);
  const instanceDragRef = useRef<{ pointerId: number; instanceId: string; startPoint: PointPosition; startPosition: PointPosition } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{ pointerId: number; startPoint: PointPosition; startOffset: PointPosition } | null>(null);
  const spacePressedRef = useRef(false);
  const connectionAnchorRef = useRef<string | null>(null);
  const isConnectingRef = useRef(false);
  const [connectionDraft, setConnectionDraft] = useState<{ from: PointPosition; to: PointPosition } | null>(null);
  const wirePointDragRef = useRef<{ wireId: string; pointIndex: number; pointerId: number; startPoint: PointPosition; startPos: PointPosition } | null>(null);

  const getPointFromEvent = useCallback((event: ReactPointerEvent<HTMLElement>): PointPosition | null => {
    const stage = stageRef.current;
    if (!stage) {
      return null;
    }

    const rect = stage.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - viewport.offset.x) / viewport.zoom,
      y: (event.clientY - rect.top - viewport.offset.y) / viewport.zoom,
    };
  }, [viewport.offset.x, viewport.offset.y, viewport.zoom]);
  const centerOnPosition = useCallback((pos: PointPosition) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    // center point in viewport coordinates
    const worldX = pos.x;
    const worldY = pos.y;
    const viewWidth = rect.width;
    const viewHeight = rect.height;
    setViewport((cur) => ({
      zoom: cur.zoom,
      offset: {
        x: viewWidth / 2 - worldX * cur.zoom,
        y: viewHeight / 2 - worldY * cur.zoom,
      },
    }));
  }, []);
  const assets = useAppStore((state) => state.schema.assets);

  const getNearestBoardPoint = useCallback((p: PointPosition, radius = 24) => {
    // check ports
    let nearest: { kind: 'port' | 'instance'; portId?: string; instanceId?: string; assetPointId?: string; x: number; y: number; dist: number } | null = null;
    for (const port of draft.ports) {
      const dx = port.position.x - p.x;
      const dy = port.position.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= radius && (!nearest || d < nearest.dist)) {
        nearest = { kind: 'port', portId: port.id, x: port.position.x, y: port.position.y, dist: d };
      }
    }

    // instances' asset points
    for (const ins of draft.instances ?? []) {
      const asset = assets.find((a) => a.id === ins.assetId);
      if (!asset) continue;
      for (const pt of asset.points) {
        const cx = ins.position.x + pt.position.x;
        const cy = ins.position.y + pt.position.y;
        const dx = cx - p.x;
        const dy = cy - p.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= radius && (!nearest || d < nearest.dist)) {
          nearest = { kind: 'instance', instanceId: ins.id, assetPointId: pt.id, x: cx, y: cy, dist: d };
        }
      }
    }

    return nearest;
  }, [draft.ports, draft.instances, assets]);


  const addInstance = useCallback((assetId: string, position: PointPosition) => {
    // Prevent direct or indirect recursion: adding an asset that (transitively) includes the currently
    // edited asset would create a cycle. We'll do a DFS over internalInstances of assets in the store.
    const wouldCauseRecursion = (startAssetId: string): boolean => {
      if (!editingAssetId) return false;
      const visited = new Set<string>();
      const stack: string[] = [startAssetId];
      while (stack.length) {
        const cur = stack.pop()!;
        if (cur === editingAssetId) return true;
        if (visited.has(cur)) continue;
        visited.add(cur);
        const a = assets.find((x) => x.id === cur);
        if (!a) continue;
        const logic = a.logic?.logic as any;
        const internal = logic?.internalInstances as any[] | undefined;
        if (Array.isArray(internal)) {
          for (const ins of internal) {
            if (ins && typeof ins.assetId === 'string') {
              stack.push(ins.assetId);
            }
          }
        }
      }
      return false;
    };

    if (editingAssetId && wouldCauseRecursion(assetId)) {
      // For now, quietly refuse and warn in console; UI warning can be added later.
      console.warn('Prevented recursive embedding of asset', assetId, 'into', editingAssetId);
      return;
    }

    setDraft((current) => ({ ...current, instances: [...(current.instances ?? []), { id: createId(), assetId, position }] }));
  }, [editingAssetId, assets]);

  const addWire = useCallback((fromRef: CustomComponentWireRef | undefined, toRef: CustomComponentWireRef | undefined, fromPoint: PointPosition, toPoint: PointPosition) => {
    setDraft((current) => ({
      ...current,
      wires: [...(current.wires ?? []), { id: createId(), path: [{ id: createId(), x: fromPoint.x, y: fromPoint.y }, { id: createId(), x: toPoint.x, y: toPoint.y }], from: fromRef, to: toRef, thickness: 1.5, colors: ['#5b8cff'] }],
    }));
  }, []);

  useEffect(() => {
    if (isOpen) {
      setDraft(cloneDraft(initialDraft));
      setTool('select');
      setSelectedPortIds([]);
      setConnectionAnchorId(null);
      setMarquee(null);
      setViewport({ offset: { x: 0, y: 0 }, zoom: 1 });
      dragStateRef.current = null;
      panStateRef.current = null;
      spacePressedRef.current = false;
      connectionAnchorRef.current = null;
    }
  }, [initialDraft, isOpen]);

  useEffect(() => {
    if (tool === 'connect') {
      return;
    }

    connectionAnchorRef.current = null;
    setConnectionAnchorId(null);
  }, [tool]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }

      if (event.key === ' ' || event.code === 'Space') {
        spacePressedRef.current = true;
      }

      if (event.key.toLowerCase() === 'v') {
        event.preventDefault();
        setTool('select');
        return;
      }

      if (event.key.toLowerCase() === 'w' || event.key.toLowerCase() === 'c') {
        event.preventDefault();
        setTool('connect');
        return;
      }

      if (event.key.toLowerCase() === 'h') {
        event.preventDefault();
        setTool('pan');
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setSelectedPortIds(draft.ports.map((port) => port.id));
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        // delete ports or selected connection/wire
        if (selectedPortIds.length === 0 && !selectedConnectionId) {
          return;
        }

        event.preventDefault();
        if (selectedPortIds.length > 0) {
          setDraft((current) => ({
            ...current,
            ports: current.ports.filter((port) => !selectedPortIds.includes(port.id)),
            connections: current.connections.filter((connection) => !selectedPortIds.includes(connection.fromPortId) && !selectedPortIds.includes(connection.toPortId)),
          }));
          setSelectedPortIds([]);
          setConnectionAnchorId(null);
          setMarquee(null);
        } else if (selectedConnectionId) {
          setDraft((current) => ({
            ...current,
            connections: current.connections.filter((c) => c.id !== selectedConnectionId),
            wires: current.wires?.filter((w) => w.id !== selectedConnectionId) ?? [],
          }));
          setSelectedConnectionId(null);
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.key === ' ' || event.code === 'Space') {
        spacePressedRef.current = false;
      }
    };

    if (!isOpen) {
      return;
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [draft.ports, isOpen, onClose, selectedPortIds]);

  const portsById = useMemo(() => new Map(draft.ports.map((port) => [port.id, port])), [draft.ports]);
  const selectedPorts = useMemo(() => draft.ports.filter((port) => selectedPortIds.includes(port.id)), [draft.ports, selectedPortIds]);
  const groupedPorts = useMemo(() => ({
    input: draft.ports.filter((port) => port.role === 'input'),
    output: draft.ports.filter((port) => port.role === 'output'),
    control: draft.ports.filter((port) => port.role === 'control'),
    bidirectional: draft.ports.filter((port) => port.role === 'bidirectional'),
  }), [draft.ports]);

  const updateDraft = useCallback((patch: Partial<CustomComponentDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  }, []);

  const clearAllPorts = useCallback(() => {
    setDraft((current) => ({ ...current, ports: [], connections: [], logicPreset: 'manual' }));
    setSelectedPortIds([]);
    setConnectionAnchorId(null);
    setMarquee(null);
    connectionAnchorRef.current = null;
  }, []);

  const toggleGroupCollapsed = useCallback((role: PortRole) => {
    setCollapsedGroups((current) => ({ ...current, [role]: !current[role] }));
  }, []);

  const updatePort = useCallback((portId: string, patch: Partial<CustomComponentPortDraft>) => {
    setDraft((current) => ({
      ...current,
      ports: current.ports.map((port) => (port.id === portId ? { ...port, ...patch } : port)),
    }));
  }, []);

  const addPort = useCallback((options: { position?: PointPosition; label?: string; role?: PortRole } = {}) => {
    setDraft((current) => {
      const nextPort: CustomComponentPortDraft = {
        id: createId(),
        label: options.label ?? `P${current.ports.length + 1}`,
        role: options.role ?? 'bidirectional',
        position: options.position ?? { x: current.width / 2, y: current.height / 2 },
      };

      return { ...current, ports: [...current.ports, nextPort] };
    });
  }, []);

  const addConnection = useCallback((fromPortId: string, toPortId: string) => {
    if (fromPortId === toPortId) {
      return;
    }

    setDraft((current) => {
      const exists = current.connections.some((connection) => connection.fromPortId === fromPortId && connection.toPortId === toPortId);
      if (exists) {
        return current;
      }

      return {
        ...current,
        connections: [...current.connections, { id: createId(), fromPortId, toPortId, label: '', thickness: 1.5, colorMode: 'single', colors: ['#5b8cff'], path: [] }],
      };
    });
  }, []);

  const removeConnection = useCallback((connectionId: string) => {
    setDraft((current) => ({
      ...current,
      connections: current.connections.filter((connection) => connection.id !== connectionId),
    }));
  }, []);

  const removePort = useCallback((portId: string) => {
    setDraft((current) => ({
      ...current,
      ports: current.ports.filter((port) => port.id !== portId),
      connections: current.connections.filter((connection) => connection.fromPortId !== portId && connection.toPortId !== portId),
    }));
    setSelectedPortIds((current) => current.filter((id) => id !== portId));
    setConnectionAnchorId((current) => (current === portId ? null : current));
  }, []);

  const handlePortPointerDown = useCallback((portId: string, event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (tool === 'connect') {
      setSelectedPortIds([portId]);

      const anchorId = connectionAnchorRef.current;
      if (anchorId && anchorId !== portId) {
        addConnection(anchorId, portId);
        connectionAnchorRef.current = null;
        setConnectionAnchorId(null);
        return;
      }

      const nextAnchorId = anchorId === portId ? null : portId;
      connectionAnchorRef.current = nextAnchorId;
      setConnectionAnchorId(nextAnchorId);
      // start drag-to-connect
      isConnectingRef.current = true;
      const point = getPointFromEvent(event);
      if (point) {
        setConnectionDraft({ from: point, to: point });
      }
      // ensure stage receives pointer events
      stageRef.current?.setPointerCapture(event.pointerId);
      return;
    }

    const point = getPointFromEvent(event);
    if (!point) {
      return;
    }

    const modifierKey = event.metaKey || event.ctrlKey || event.shiftKey;
    const nextSelection = modifierKey
      ? (selectedPortIds.includes(portId) ? selectedPortIds.filter((item) => item !== portId) : [...selectedPortIds, portId])
      : [portId];

    setSelectedPortIds(nextSelection);
    if (modifierKey) {
      setConnectionAnchorId(null);
    }

    const startPositions = new Map<string, PointPosition>();
    for (const id of nextSelection) {
      const port = findPortById(draft.ports, id);
      if (port) {
        startPositions.set(id, { x: port.position.x, y: port.position.y });
      }
    }

    dragStateRef.current = {
      pointerId: event.pointerId,
      portIds: nextSelection,
      startPoint: point,
      startPositions,
      moved: false,
    };
    stageRef.current?.setPointerCapture(event.pointerId);
  }, [addConnection, draft.ports, getPointFromEvent, selectedPortIds, tool]);

  const handlePortClick = useCallback((portId: string, event: React.MouseEvent<HTMLButtonElement>) => {
    if (tool === 'connect') {
      return;
    }

    const modifierKey = event.metaKey || event.ctrlKey || event.shiftKey;
    setSelectedPortIds((current) => {
      if (modifierKey) {
        return current.includes(portId) ? current.filter((id) => id !== portId) : [...current, portId];
      }
      return [portId];
    });
  }, [tool]);

  const handlePortPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId || !stageRef.current) {
      return;
    }

    const point = getPointFromEvent(event);
    if (!point) {
      return;
    }

    const delta = { x: point.x - dragState.startPoint.x, y: point.y - dragState.startPoint.y };
    if (Math.abs(delta.x) > 2 || Math.abs(delta.y) > 2) {
      dragState.moved = true;
    }

    setDraft((current) => ({
      ...current,
      ports: current.ports.map((port) => {
        if (!dragState.portIds.includes(port.id)) {
          return port;
        }

        const startPosition = dragState.startPositions.get(port.id) ?? port.position;
        const boardDimensions = getBoardDimensions(current);
        return {
          ...port,
          position: {
            x: clamp(startPosition.x + delta.x, 22, boardDimensions.width - 22),
            y: clamp(startPosition.y + delta.y, 22, boardDimensions.height - 22),
          },
        };
      }),
    }));
  }, [getPointFromEvent]);

  

  const handlePortPointerUp = useCallback((portId: string, event: ReactPointerEvent<HTMLButtonElement>) => {
    const dragState = dragStateRef.current;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    dragStateRef.current = null;
    if (dragState?.moved) {
      return;
    }

    if (tool === 'connect') {
      return;
    }

    const modifierKey = event.metaKey || event.ctrlKey || event.shiftKey;
    if (modifierKey) {
      return;
    }

    if (connectionAnchorId && connectionAnchorId !== portId) {
      addConnection(connectionAnchorId, portId);
      setConnectionAnchorId(null);
      connectionAnchorRef.current = null;
      return;
    }

    connectionAnchorRef.current = portId;
    setConnectionAnchorId(portId);
  }, [addConnection, connectionAnchorId, draft.ports, selectedPortIds, tool]);

  const handleBoardPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    const point = getPointFromEvent(event);
    if (!point) {
      return;
    }

    if (event.button === 1 || spacePressedRef.current || tool === 'pan') {
      panStateRef.current = {
        pointerId: event.pointerId,
        startPoint: { x: event.clientX, y: event.clientY },
        startOffset: { ...viewport.offset },
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === 'connect') {
      // try to start a connection from nearest board point (port or instance asset point)
      const nearest = getNearestBoardPoint(point);
      if (nearest) {
        connectionAnchorRef.current = nearest.kind === 'port' ? nearest.portId ?? null : null;
        setConnectionAnchorId(nearest.kind === 'port' ? nearest.portId ?? null : null);
        isConnectingRef.current = true;
        setConnectionDraft({ from: { x: nearest.x, y: nearest.y }, to: { x: nearest.x, y: nearest.y } });
        stageRef.current?.setPointerCapture(event.pointerId);
        return;
      }

      connectionAnchorRef.current = null;
      setConnectionAnchorId(null);
      return;
    }

    setConnectionAnchorId(null);
    setSelectedPortIds([]);
    setMarquee({ start: point, current: point });
  }, [getPointFromEvent, tool, viewport.offset.x, viewport.offset.y]);

  const handleBoardPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const instDrag = instanceDragRef.current;
    if (instDrag && instDrag.pointerId === event.pointerId) {
      const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
      if (!point) return;
      setDraft((current) => ({
        ...current,
        instances: current.instances?.map((ins) => (ins.id === instDrag.instanceId ? { ...ins, position: { x: clamp(instDrag.startPosition.x + (point.x - instDrag.startPoint.x), 10, current.width - 10), y: clamp(instDrag.startPosition.y + (point.y - instDrag.startPoint.y), 10, current.height - 10) } } : ins)) ?? [],
      }));
      return;
    }

    const wpDrag = wirePointDragRef.current;
    if (wpDrag && wpDrag.pointerId === event.pointerId) {
      const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
      if (!point) return;
      setDraft((current) => ({
        ...current,
        wires: current.wires?.map((wire) => {
          if (wire.id !== wpDrag.wireId) return wire;
          const next = { ...wire, path: wire.path.map((p, idx) => (idx === wpDrag.pointIndex ? { ...p, x: clamp(wpDrag.startPos.x + (point.x - wpDrag.startPoint.x), 0, current.width), y: clamp(wpDrag.startPos.y + (point.y - wpDrag.startPoint.y), 0, current.height) } : p)) };
          return next;
        }) ?? [],
      }));
      return;
    }

    if (isConnectingRef.current) {
      const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
      if (point && connectionAnchorRef.current) {
        setConnectionDraft((current) => current ? { from: current.from, to: point } : { from: point, to: point });
      }
      return;
    }
    const dragState = dragStateRef.current;
    if (dragState && dragState.pointerId === event.pointerId) {
      handlePortPointerMove(event);
      return;
    }

    const panState = panStateRef.current;
    if (panState && panState.pointerId === event.pointerId) {
      const delta = { x: event.clientX - panState.startPoint.x, y: event.clientY - panState.startPoint.y };
      setViewport((current) => ({
        zoom: current.zoom,
        offset: {
          x: panState.startOffset.x + delta.x,
          y: panState.startOffset.y + delta.y,
        },
      }));
      return;
    }

    if (tool !== 'select' || !marquee) {
      return;
    }

    const point = getPointFromEvent(event);
    if (!point) {
      return;
    }

    setMarquee({ start: marquee.start, current: point });
  }, [getPointFromEvent, handlePortPointerMove, marquee, tool]);

  const handleBoardPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const instDrag = instanceDragRef.current;
    if (instDrag && instDrag.pointerId === event.pointerId) {
      instanceDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return;
    }

    const wpDrag = wirePointDragRef.current;
    if (wpDrag && wpDrag.pointerId === event.pointerId) {
      wirePointDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return;
    }

    if (isConnectingRef.current) {
      const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
      if (point && connectionAnchorRef.current) {
        // find nearest port within threshold
        let nearest: { id: string; d: number } | null = null;
        for (const port of draft.ports) {
          const dx = port.position.x - point.x;
          const dy = port.position.y - point.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d <= 28 && (!nearest || d < nearest.d)) {
            nearest = { id: port.id, d };
          }
        }

        if (nearest && nearest.id !== connectionAnchorRef.current) {
          addConnection(connectionAnchorRef.current, nearest.id);
        }
      }

      isConnectingRef.current = false;
      setConnectionDraft(null);
      connectionAnchorRef.current = null;
      setConnectionAnchorId(null);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return;
    }

    if (dragStateRef.current?.pointerId === event.pointerId) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragStateRef.current = null;
      return;
    }

    if (panStateRef.current?.pointerId === event.pointerId) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      panStateRef.current = null;
      return;
    }

    if (tool !== 'select' || !marquee) {
      return;
    }

    const bounds = {
      x: Math.min(marquee.start.x, marquee.current.x),
      y: Math.min(marquee.start.y, marquee.current.y),
      width: Math.abs(marquee.current.x - marquee.start.x),
      height: Math.abs(marquee.current.y - marquee.start.y),
    };

    const selected = draft.ports.filter((port) => (
      port.position.x >= bounds.x
      && port.position.x <= bounds.x + bounds.width
      && port.position.y >= bounds.y
      && port.position.y <= bounds.y + bounds.height
    )).map((port) => port.id);

    setSelectedPortIds(selected);
    setMarquee(null);
  }, [draft.ports, marquee, tool]);

  const handleWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    if (!stageRef.current) {
      return;
    }

    event.preventDefault();

    if (event.metaKey || event.ctrlKey) {
      const stage = stageRef.current;
      const rect = stage.getBoundingClientRect();
      const pointer = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const zoomFactor = Math.exp(-event.deltaY * 0.0015);
      const nextZoom = clamp(viewport.zoom * zoomFactor, 0.25, 10);
      const worldBefore = {
        x: (pointer.x - viewport.offset.x) / viewport.zoom,
        y: (pointer.y - viewport.offset.y) / viewport.zoom,
      };

      setViewport({
        zoom: nextZoom,
        offset: {
          x: pointer.x - worldBefore.x * nextZoom,
          y: pointer.y - worldBefore.y * nextZoom,
        },
      });
      return;
    }

    setViewport((current) => ({
      ...current,
      offset: {
        x: current.offset.x - event.deltaX,
        y: current.offset.y - event.deltaY,
      },
    }));
  }, [viewport.offset.x, viewport.offset.y, viewport.zoom]);

  useEffect(() => {
    if (!stageRef.current) {
      return;
    }

    const element = stageRef.current;
    let gestureStartZoom = viewport.zoom;

    const onGestureStart = (event: Event): void => {
      gestureStartZoom = viewport.zoom;
      event.preventDefault();
    };

    const onGestureChange = (event: Event): void => {
      const gestureEvent = event as WebKitGestureEvent;
      const nextZoom = clamp(gestureStartZoom * gestureEvent.scale, 0.25, 10);
      setViewport((current) => ({ ...current, zoom: nextZoom }));
      gestureEvent.preventDefault();
    };

    const onGestureEnd = (): void => {
      gestureStartZoom = viewport.zoom;
    };

    element.addEventListener('gesturestart', onGestureStart as EventListener, { passive: false });
    element.addEventListener('gesturechange', onGestureChange as EventListener, { passive: false });
    element.addEventListener('gestureend', onGestureEnd as EventListener);

    return () => {
      element.removeEventListener('gesturestart', onGestureStart as EventListener);
      element.removeEventListener('gesturechange', onGestureChange as EventListener);
      element.removeEventListener('gestureend', onGestureEnd as EventListener);
    };
  }, [viewport.zoom]);

  const handleStageDoubleClick = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!stageRef.current) {
      return;
    }

    const point = getPointFromEvent(event);
    if (!point) {
      return;
    }

    const boardDimensions = getBoardDimensions(draft);
    addPort({
      position: {
        x: clamp(point.x, 20, boardDimensions.width - 20),
        y: clamp(point.y, 20, boardDimensions.height - 20),
      },
    });
  }, [addPort, draft, getPointFromEvent]);

  const handlePaletteDragStart = useCallback((role: PortRole, label?: string) => (event: React.DragEvent) => {
    try {
      event.dataTransfer.setData('application/x-port', JSON.stringify({ role, label: label ?? '' }));
      event.dataTransfer.effectAllowed = 'copy';
    } catch (e) {
      // noop
    }
  }, []);

  const handleStageDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleStageDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!stageRef.current) {
      return;
    }
    // first, support dropping an asset from the main AssetsPanel into the modal canvas
    const assetId = event.dataTransfer.getData('application/x-wirecad-asset');
    if (assetId) {
      const rect = stageRef.current.getBoundingClientRect();
      const x = (event.clientX - rect.left - viewport.offset.x) / viewport.zoom;
      const y = (event.clientY - rect.top - viewport.offset.y) / viewport.zoom;
      addInstance(assetId, { x: clamp(x, 20, draft.width - 20), y: clamp(y, 20, draft.height - 20) });
      return;
    }

    const payload = event.dataTransfer.getData('application/x-port');
    if (!payload) {
      return;
    }

    let parsed: { role: PortRole; label?: string } | null = null;
    try {
      parsed = JSON.parse(payload);
    } catch (e) {
      return;
    }

    if (!parsed) {
      return;
    }

    const rect = stageRef.current.getBoundingClientRect();
    const x = (event.clientX - rect.left - viewport.offset.x) / viewport.zoom;
    const y = (event.clientY - rect.top - viewport.offset.y) / viewport.zoom;

    addPort({ role: parsed.role, label: parsed.label ?? undefined, position: { x: clamp(x, 20, draft.width - 20), y: clamp(y, 20, draft.height - 20) } });
  }, [addPort, draft.width, draft.height, viewport.offset.x, viewport.offset.y, viewport.zoom]);

  if (!isOpen) {
    return null;
  }

  const serialized = serializeDraft(draft);

  return (
    <Backdrop onMouseDown={onClose}>
      <Dialog onMouseDown={(event) => event.stopPropagation()}>
        <Header>
          <TitleGroup>
            <Title>{mode === 'create' ? 'Создание компонента' : 'Редактирование компонента'}</Title>
            <Subtitle>Панель как на основной доске: зум, панорама, рамка выделения, перетаскивание контактов.</Subtitle>
          </TitleGroup>
          <ButtonRow>
            <Button type="button" onClick={clearAllPorts}>Очистить всё</Button>
            <Button type="button" onClick={() => addPort()}>Добавить контакт</Button>
          </ButtonRow>
        </Header>

        <Layout>
          <Sidebar>
            <SectionTitle>Параметры</SectionTitle>
            <FieldGroup>
              <Field>
                Название
                <Input value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} />
              </Field>
              <Field>
                Внутренний код
                <Input value={draft.type} onChange={(event) => updateDraft({ type: event.target.value })} />
              </Field>
              <Field>
                Группа
                <Input value={draft.group} onChange={(event) => updateDraft({ group: event.target.value })} />
              </Field>
              <Field>
                Описание
                <Textarea value={draft.description} onChange={(event) => updateDraft({ description: event.target.value })} />
              </Field>
              <PortCardRow>
                <Field>
                  Ширина
                  <Input
                    type="number"
                    min={180}
                    value={draft.width}
                    onChange={(event) => updateDraft({ width: Number(event.target.value) || 180 })}
                  />
                </Field>
                <Field>
                  Высота
                  <Input
                    type="number"
                    min={140}
                    value={draft.height}
                    onChange={(event) => updateDraft({ height: Number(event.target.value) || 140 })}
                  />
                </Field>
              </PortCardRow>
            </FieldGroup>

            <SectionTitle>Палитра контактов</SectionTitle>
            <PortList>
              {roles.map((role) => {
                const groupPorts = groupedPorts[role.value];
                const isCollapsed = collapsedGroups[role.value];

                return (
                  <PortGroup key={role.value}>
                    <PortGroupHeader type="button" onClick={() => toggleGroupCollapsed(role.value)}>
                      <span>{role.label}</span>
                      <PortGroupMeta>{groupPorts.length} · {isCollapsed ? 'показать' : 'скрыть'}</PortGroupMeta>
                    </PortGroupHeader>
                    <div style={{ marginTop: 8, marginBottom: 6 }}>
                      <PaletteDraggable draggable onDragStart={handlePaletteDragStart(role.value)} title={`Перетащи ${role.label} на доску`}>{`Перетащи ${role.label}`}</PaletteDraggable>
                    </div>
                    {!isCollapsed && (
                      <>
                        <ButtonRow>
                          <Button type="button" onClick={() => addPort({ role: role.value, label: `${role.label} ${groupPorts.length + 1}` })}>Добавить</Button>
                          <Button type="button" onClick={() => setSelectedPortIds(groupPorts.map((port) => port.id))}>Выбрать всё</Button>
                        </ButtonRow>
                        {groupPorts.map((port) => (
                          <PortCard key={port.id} $selected={selectedPortIds.includes(port.id)} onClick={() => setSelectedPortIds([port.id])}>
                            <PortCardRow>
                              <Input value={port.label} onChange={(event) => updatePort(port.id, { label: event.target.value })} />
                              <Select value={port.role} onChange={(event) => updatePort(port.id, { role: event.target.value as PortRole })}>
                                {roles.map((item) => (
                                  <option key={item.value} value={item.value}>{item.label}</option>
                                ))}
                              </Select>
                              <SmallButton type="button" title="Удалить контакт" onClick={() => removePort(port.id)}>×</SmallButton>
                            </PortCardRow>
                            <PortLabel>
                              {port.position.x.toFixed(0)} × {port.position.y.toFixed(0)} · {formatRole(port.role)}
                            </PortLabel>
                          </PortCard>
                        ))}
                      </>
                    )}
                  </PortGroup>
                );
              })}
            </PortList>

            <SectionTitle>Что значит тип контакта</SectionTitle>
            <RoleDescriptionList>
              {roles.map((role) => (
                <RoleDescriptionItem key={role.value}>
                  <RoleDescriptionTitle>{role.label}</RoleDescriptionTitle>
                  {roleDescriptions[role.value]}
                </RoleDescriptionItem>
              ))}
            </RoleDescriptionList>
          </Sidebar>

          <Content>
            <StageShell>
              <StageToolbar>
                <StageHint>
                  `V` — выбор · `W` — соединение · `H`/Space — панорама · `Cmd/Ctrl+A` — выделить всё · `Backspace` — удалить.
                </StageHint>
                <ToolBar>
                  <ToolButton type="button" $active={tool === 'select'} onClick={() => setTool('select')} aria-pressed={tool === 'select'}>
                    <span>Выбор</span>
                    <ToolShortcut>V</ToolShortcut>
                  </ToolButton>
                  <ToolButton type="button" $active={tool === 'connect'} onClick={() => setTool('connect')} aria-pressed={tool === 'connect'}>
                    <span>Соединение</span>
                    <ToolShortcut>W</ToolShortcut>
                  </ToolButton>
                  <ToolButton type="button" $active={tool === 'pan'} onClick={() => setTool('pan')} aria-pressed={tool === 'pan'}>
                    <span>Панорама</span>
                    <ToolShortcut>H</ToolShortcut>
                  </ToolButton>
                  <Button type="button" onClick={clearAllPorts}>Очистить всё</Button>
                  <Button type="button" onClick={() => setSelectedPortIds(draft.ports.map((port) => port.id))}>Выбрать всё</Button>
                  <Button type="button" onClick={() => {
                    setSelectedPortIds([]);
                    setConnectionAnchorId(null);
                  }}>Снять выделение</Button>
                </ToolBar>
              </StageToolbar>

                <Stage
                  ref={stageRef}
                  onPointerDown={handleBoardPointerDown}
                  onPointerMove={handleBoardPointerMove}
                  onPointerUp={handleBoardPointerUp}
                  onDoubleClick={handleStageDoubleClick}
                  onWheel={handleWheel}
                  onDragOver={handleStageDragOver}
                  onDrop={handleStageDrop}
                >
                <StageCanvas
                  $width={draft.width}
                  $height={draft.height}
                  style={{ transform: `translate(${viewport.offset.x}px, ${viewport.offset.y}px) scale(${viewport.zoom})` }}
                >
                  <GraphSvg viewBox={`0 0 ${draft.width} ${draft.height}`} preserveAspectRatio="none">
                    {draft.connections.map((connection) => {
                      const from = portsById.get(connection.fromPortId);
                      const to = portsById.get(connection.toPortId);
                      if (!from || !to) {
                        return null;
                      }

                      const points: PointPosition[] = [
                        { x: from.position.x, y: from.position.y },
                        ...((connection.path && connection.path.length > 0) ? connection.path : []),
                        { x: to.position.x, y: to.position.y },
                      ];

                      const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                      const stroke = connection.colors?.[0] ?? '#5b8cff';
                      const width = connection.thickness ?? 3;
                      const isSelected = selectedConnectionId === connection.id || selectedPortIds.includes(from.id) || selectedPortIds.includes(to.id);

                      return (
                        <path
                          key={connection.id}
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={isSelected ? Math.max(2, width + 1) : width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.95}
                          onClick={() => { setSelectedConnectionId(connection.id); setSelectedPortIds([]); }}
                          style={{ cursor: 'pointer' }}
                        />
                      );
                    })}
                    {draft.wires?.map((wire) => {
                      const pts = wire.path;
                      if (!pts || pts.length === 0) return null;
                      const dWire = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                      const stroke = wire.colors?.[0] ?? '#5b8cff';
                      const width = wire.thickness ?? 1.5;
                      const isSelected = selectedConnectionId === wire.id;

                      return (
                        <g key={wire.id} style={{ pointerEvents: 'all' }}>
                          <path
                            d={dWire}
                            fill="none"
                            stroke={stroke}
                            strokeWidth={isSelected ? Math.max(2, width + 1) : width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.95}
                            onClick={() => { setSelectedConnectionId(wire.id); setSelectedPortIds([]); }}
                            onDoubleClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              const pt = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
                              if (!pt) return;
                              // find nearest segment to insert
                              let bestIdx = -1;
                              let bestDist = Infinity;
                              for (let i = 0; i < pts.length - 1; i += 1) {
                                const a = pts[i];
                                const b = pts[i + 1];
                                // point-to-segment distance
                                const vx = b.x - a.x;
                                const vy = b.y - a.y;
                                const wx = pt.x - a.x;
                                const wy = pt.y - a.y;
                                const c1 = vx * wx + vy * wy;
                                const c2 = vx * vx + vy * vy;
                                const t = c2 <= 0 ? 0 : Math.max(0, Math.min(1, c1 / c2));
                                const projx = a.x + vx * t;
                                const projy = a.y + vy * t;
                                const dx = projx - pt.x;
                                const dy = projy - pt.y;
                                const dist = Math.sqrt(dx * dx + dy * dy);
                                if (dist < bestDist) {
                                  bestDist = dist;
                                  bestIdx = i + 1;
                                }
                              }

                              if (bestIdx >= 0 && bestDist < 24) {
                                setDraft((current) => ({
                                  ...current,
                                  wires: current.wires?.map((w) => (w.id === wire.id ? { ...w, path: [...w.path.slice(0, bestIdx), { id: createId(), x: Math.round(pt.x), y: Math.round(pt.y) }, ...w.path.slice(bestIdx) ] } : w)) ?? [],
                                }));
                              }
                            }}
                            style={{ cursor: 'pointer', pointerEvents: 'all' }}
                          />

                          {pts.map((p, idx) => (
                            <circle
                              key={p.id}
                              cx={p.x}
                              cy={p.y}
                              r={6}
                              fill={stroke}
                              stroke="#000"
                              strokeWidth={1}
                              style={{ cursor: 'grab', pointerEvents: 'all' }}
                              onPointerDown={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
                                if (!point) return;
                                wirePointDragRef.current = { wireId: wire.id, pointIndex: idx, pointerId: event.pointerId, startPoint: point, startPos: { x: p.x, y: p.y } };
                                stageRef.current?.setPointerCapture(event.pointerId);
                              }}
                              onDoubleClick={(event) => {
                                // double-click on a point removes it (if wire has > 2 points)
                                event.preventDefault();
                                event.stopPropagation();
                                if (wire.path.length <= 2) return;
                                setDraft((current) => ({
                                  ...current,
                                  wires: current.wires?.map((w) => (w.id === wire.id ? { ...w, path: w.path.filter((pp) => pp.id !== p.id) } : w)) ?? [],
                                }));
                              }}
                            />
                          ))}
                        </g>
                      );
                    })}
                    {marquee && (
                      <rect
                        x={Math.min(marquee.start.x, marquee.current.x)}
                        y={Math.min(marquee.start.y, marquee.current.y)}
                        width={Math.abs(marquee.current.x - marquee.start.x)}
                        height={Math.abs(marquee.current.y - marquee.start.y)}
                        fill="rgba(91, 140, 255, 0.12)"
                        stroke="#5b8cff"
                        strokeDasharray="8 6"
                      />
                    )}
                    </GraphSvg>

                  {draft.ports.map((port) => (
                    <PortNode
                      key={port.id}
                      type="button"
                      $selected={selectedPortIds.includes(port.id)}
                      $role={port.role}
                      style={{ left: port.position.x, top: port.position.y }}
                      onPointerDown={(event) => handlePortPointerDown(port.id, event)}
                      onPointerMove={handlePortPointerMove}
                      onPointerUp={(event) => handlePortPointerUp(port.id, event)}
                      onClick={(event) => handlePortClick(port.id, event)}
                      onPointerCancel={(event) => handlePortPointerUp(port.id, event)}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setSelectedPortIds((current) => (current.includes(port.id) ? current : [port.id]));
                      }}
                    >
                      <PortDot $role={port.role} />
                      <PortTitle>{port.label}</PortTitle>
                      <PortLabel>{formatRole(port.role)}</PortLabel>
                    </PortNode>
                  ))}
                  {draft.instances?.map((ins) => {
                    const asset = assets.find((a) => a.id === ins.assetId);
                    const width = asset?.size?.width ?? 120;
                    const height = asset?.size?.height ?? 88;
                    return (
                      <InstanceNode
                        key={ins.id}
                        $selected={selectedInstanceId === ins.id}
                        style={{ left: ins.position.x, top: ins.position.y, width: Math.max(80, Math.min(240, width)), height: Math.max(48, Math.min(180, height)) }}
                        onPointerDown={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          const point = getPointFromEvent(event as unknown as ReactPointerEvent<HTMLElement>);
                          if (!point) return;
                          setSelectedInstanceId(ins.id);
                          instanceDragRef.current = { pointerId: event.pointerId, instanceId: ins.id, startPoint: point, startPosition: { x: ins.position.x, y: ins.position.y } };
                          stageRef.current?.setPointerCapture(event.pointerId);
                        }}
                        onDoubleClick={() => { /* future: open internal asset editor */ }}
                      >
                        <div style={{ fontWeight: 700 }}>{asset?.name ?? 'Instance'}</div>
                        <div style={{ fontSize: 12, color: '#a7b1c2' }}>{Math.round(ins.position.x)}, {Math.round(ins.position.y)}</div>
                      </InstanceNode>
                    );
                  })}
                </StageCanvas>
              </Stage>
            </StageShell>

            <StageShell>
              <SectionTitle>Связи</SectionTitle>
              <ConnectionList>
                  {draft.connections.length === 0 && <StageHint>Связей пока нет. Создай их кликами по контактам.</StageHint>}
                {draft.connections.map((connection) => {
                  const from = portsById.get(connection.fromPortId);
                  const to = portsById.get(connection.toPortId);
                  return (
                    <ConnectionRow key={connection.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
                      <div style={{ display: 'grid', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <span>{from?.label ?? '—'} → {to?.label ?? '—'}</span>
                          <SmallButton type="button" onClick={() => { setSelectedConnectionId(connection.id); }}>Edit</SmallButton>
                        </div>
                        {selectedConnectionId === connection.id && (
                          <div style={{ display: 'grid', gap: 8 }}>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <Input value={connection.label ?? ''} placeholder="Label" onChange={(event) => {
                                const value = event.target.value;
                                setDraft((current) => ({ ...current, connections: current.connections.map((c) => (c.id === connection.id ? { ...c, label: value } : c)) }));
                              }} />
                              <NumberInput type="number" min={0.5} step={0.1} value={connection.thickness ?? 1.5} onChange={(event) => {
                                const value = Number(event.target.value) || 1;
                                setDraft((current) => ({ ...current, connections: current.connections.map((c) => (c.id === connection.id ? { ...c, thickness: value } : c)) }));
                              }} />
                            </div>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <input type="color" value={connection.colors?.[0] ?? '#5b8cff'} onChange={(event) => {
                                  const color = event.target.value;
                                  setDraft((current) => ({ ...current, connections: current.connections.map((c) => (c.id === connection.id ? { ...c, colors: [color, ...(c.colors?.slice(1) ?? [])] } : c)) }));
                                }} />
                                <span style={{ fontSize: 12, color: '#a7b1c2' }}>Color</span>
                              </label>
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <select value={connection.colorMode ?? 'single'} onChange={(event) => {
                                  const mode = event.target.value as 'single' | 'dual';
                                  setDraft((current) => ({ ...current, connections: current.connections.map((c) => (c.id === connection.id ? { ...c, colorMode: mode } : c)) }));
                                }}>
                                  <option value="single">Single</option>
                                  <option value="dual">Dual</option>
                                </select>
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <SmallButton type="button" onClick={() => removeConnection(connection.id)}>Удалить</SmallButton>
                      </div>
                    </ConnectionRow>
                  );
                })}
              </ConnectionList>
            </StageShell>
          </Content>
        </Layout>

        <Footer>
          <Button type="button" onClick={onClose}>Отмена</Button>
          <Button type="button" $variant="primary" onClick={() => onSave(draft)}>
            {mode === 'create' ? 'Создать компонент' : 'Сохранить изменения'}
          </Button>
        </Footer>
      </Dialog>
      <div hidden aria-hidden>{serialized.asset.name}</div>
    </Backdrop>
  );
};