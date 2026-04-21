import type { Asset, SchemaState } from './types';

const createId = (): string => crypto.randomUUID();

const createAsset = (input: Omit<Asset, 'id'>): Asset => ({
  ...input,
  id: createId(),
});

export const defaultAssets: Asset[] = [
  createAsset({
    name: 'Power Source',
    type: 'power',
    kind: 'base',
    group: 'Power',
    description: '12V source node',
    size: { width: 120, height: 84 },
    points: [
      { id: createId(), position: { x: 16, y: 28 }, type: 'power', label: '+' },
      { id: createId(), position: { x: 16, y: 56 }, type: 'ground', label: '-' },
    ],
  }),
  createAsset({
    name: 'Ground',
    type: 'ground',
    kind: 'base',
    group: 'Power',
    description: 'Chassis ground',
    size: { width: 108, height: 64 },
    points: [{ id: createId(), position: { x: 92, y: 32 }, type: 'ground', label: 'GND' }],
  }),
  createAsset({
    name: 'Relay',
    type: 'relay',
    kind: 'base',
    group: 'Power',
    description: 'Замыкает силовую цепь только при подаче сигнала на управляющие контакты.',
    size: { width: 140, height: 96 },
    points: [
      { id: createId(), position: { x: 18, y: 24 }, type: 'power', label: '30' },
      { id: createId(), position: { x: 18, y: 72 }, type: 'ground', label: '85' },
      { id: createId(), position: { x: 122, y: 24 }, type: 'signal', label: '87' },
      { id: createId(), position: { x: 122, y: 72 }, type: 'signal', label: '86' },
    ],
  }),
  createAsset({
    name: 'Fuse',
    type: 'fuse',
    kind: 'base',
    group: 'Power',
    description: 'Всегда пропускает питание, если сам не сгорел.',
    size: { width: 120, height: 72 },
    points: [
      { id: createId(), position: { x: 18, y: 36 }, type: 'power', label: 'IN' },
      { id: createId(), position: { x: 102, y: 36 }, type: 'power', label: 'OUT' },
    ],
  }),
  createAsset({
    name: 'Lamp',
    type: 'lamp',
    kind: 'base',
    group: 'Load',
    description: 'Зажигается, когда на неё приходит питание.',
    size: { width: 124, height: 72 },
    points: [
      { id: createId(), position: { x: 16, y: 36 }, type: 'power', label: 'IN' },
      { id: createId(), position: { x: 108, y: 36 }, type: 'signal', label: 'OUT' },
    ],
  }),
  createAsset({
    name: 'Switch',
    type: 'switch',
    kind: 'base',
    group: 'Control',
    description: 'Ручной переключатель с положениями ON и OFF.',
    size: { width: 132, height: 84 },
    points: [
      { id: createId(), position: { x: 16, y: 24 }, type: 'power', label: 'IN' },
      { id: createId(), position: { x: 116, y: 24 }, type: 'signal', label: 'OUT' },
      { id: createId(), position: { x: 66, y: 60 }, type: 'signal', label: 'CTL' },
    ],
  }),
  createAsset({
    name: 'Splitter',
    type: 'splitter',
    kind: 'base',
    group: 'Routing',
    description: 'Раздаёт один вход на несколько выходов.',
    size: { width: 156, height: 108 },
    splitterOutputCount: 3,
    points: [
      { id: createId(), position: { x: 18, y: 54 }, type: 'signal', label: 'IN' },
      { id: createId(), position: { x: 136, y: 24 }, type: 'signal', label: 'OUT 1' },
      { id: createId(), position: { x: 136, y: 54 }, type: 'signal', label: 'OUT 2' },
      { id: createId(), position: { x: 136, y: 84 }, type: 'signal', label: 'OUT 3' },
    ],
  }),
  createAsset({
    name: 'Blueprint Core',
    type: 'blueprint',
    kind: 'blueprint',
    group: 'Logic',
    description: 'Nested wiring workspace',
    size: { width: 168, height: 108 },
    points: [
      { id: createId(), position: { x: 18, y: 28 }, type: 'signal', label: 'IN 1' },
      { id: createId(), position: { x: 18, y: 80 }, type: 'signal', label: 'IN 2' },
      { id: createId(), position: { x: 150, y: 28 }, type: 'signal', label: 'OUT 1' },
      { id: createId(), position: { x: 150, y: 80 }, type: 'signal', label: 'OUT 2' },
    ],
    blueprint: { assets: [], wires: [], points: [] },
  }),
];

export const createDefaultSchema = (): SchemaState => ({
  assets: defaultAssets,
  instances: [
    { id: createId(), assetId: defaultAssets[0].id, position: { x: 120, y: 140 } },
    { id: createId(), assetId: defaultAssets[2].id, position: { x: 360, y: 160 } },
    { id: createId(), assetId: defaultAssets[3].id, position: { x: 540, y: 140 } },
    { id: createId(), assetId: defaultAssets[4].id, position: { x: 340, y: 340 } },
    { id: createId(), assetId: defaultAssets[5].id, position: { x: 120, y: 360 }, isOn: false },
  ],
  wires: [],
  sections: [{ id: createId(), name: 'Powertrain', bounds: { x: 64, y: 64, width: 720, height: 420 } }],
});
