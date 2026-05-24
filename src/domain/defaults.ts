import type { Asset, SchemaState } from './types';

const createId = (): string => crypto.randomUUID();

const createAsset = (input: Omit<Asset, 'id'>): Asset => ({
  ...input,
  id: createId(),
});

/**
 * Позиции портов по формуле Figma-дизайна:
 *   HEADER=24 | PAD=8 | DOT_R=3.5 | GAP=8 | ROW_H=7
 *   portY = HEADER + PAD + (contentH - totalRowsH)/2 + row*(7+8) + DOT_R
 *   Нода 1 ряд  (h=54):  contentH=14 → offset=3.5 → portY=39
 *   Нода 2 ряда (h=76):  contentH=36 → offset=7   → portY=43, 58
 *   Chip-нода   (h=82):  chip+gap=28 → portY=67
 *   Нода 4 ряда (h=120): contentH=80 → offset=14  → portY=50, 65, 80, 95
 */
export const defaultAssets: Asset[] = [
  createAsset({
    name: 'Реле',
    type: 'relay',
    kind: 'base',
    group: 'Питание',
    color: '#6b5dff',
    description: '4-контактное реле (пример в проекте): 30 — вход плюса после кнопки, 85 — масса, 86 и 87 — выходы с током при замыкании.',
    size: { width: 110, height: 76 },
    points: [
      { id: createId(), position: { x: 0,   y: 43 }, type: 'power',  label: '30' },
      { id: createId(), position: { x: 0,   y: 58 }, type: 'ground', label: '85' },
      { id: createId(), position: { x: 110, y: 43 }, type: 'signal', label: '86' },
      { id: createId(), position: { x: 110, y: 58 }, type: 'signal', label: '87' },
    ],
  }),
  createAsset({
    name: 'Аккумулятор',
    type: 'battery',
    kind: 'base',
    group: 'Питание',
    color: '#ff383c',
    description: 'Источник питания. Всегда подаёт напряжение на выходные контакты.',
    size: { width: 110, height: 76 },
    points: [
      { id: createId(), position: { x: 0, y: 43 }, type: 'power',  label: 'Плюс' },
      { id: createId(), position: { x: 0, y: 58 }, type: 'ground', label: 'Масса' },
    ],
  }),
  createAsset({
    name: 'Масса',
    type: 'ground',
    kind: 'base',
    group: 'Питание',
    color: '#8e8e93',
    description: 'Точка заземления. Сводит сигнал на общий провод.',
    size: { width: 90, height: 54 },
    points: [
      { id: createId(), position: { x: 90, y: 39 }, type: 'ground', label: 'Масса' },
    ],
  }),
  createAsset({
    name: 'Предохранитель',
    type: 'fuse',
    kind: 'base',
    group: 'Защита',
    color: '#00c3d0',
    rating: '15 A',
    description: 'Ставится после АКБ в разрыв плюсовой линии: Вход от АКБ, Выход на кнопку/нагрузку.',
    size: { width: 160, height: 82 },
    points: [
      { id: createId(), position: { x: 0,   y: 67 }, type: 'power', label: 'Вход'  },
      { id: createId(), position: { x: 160, y: 67 }, type: 'power', label: 'Выход' },
    ],
  }),
  createAsset({
    name: 'Лампа',
    type: 'lamp',
    kind: 'base',
    group: 'Нагрузка',
    color: '#ffcc00',
    description: 'Нагрузка: Плюс от 87 (или 86), Масса на общий провод.',
    size: { width: 90, height: 76 },
    points: [
      { id: createId(), position: { x: 0, y: 43 }, type: 'power',  label: 'Плюс' },
      { id: createId(), position: { x: 0, y: 58 }, type: 'ground', label: 'Масса' },
    ],
  }),
  createAsset({
    name: 'Кнопка',
    type: 'switch',
    kind: 'base',
    group: 'Управление',
    color: '#6b5dff',
    description: 'Кнопка в разрыв плюса: Вход от предохранителя, Выход на 30 реле.',
    size: { width: 130, height: 82 },
    points: [
      { id: createId(), position: { x: 0,   y: 67 }, type: 'power',  label: 'Вход'  },
      { id: createId(), position: { x: 130, y: 67 }, type: 'signal', label: 'Выход' },
    ],
  }),
  createAsset({
    name: 'Разветвитель',
    type: 'splitter',
    kind: 'base',
    group: 'Маршрутизация',
    color: '#cb30e0',
    description: 'Раздаёт один входной сигнал на несколько выходов.',
    size: { width: 170, height: 120 },
    splitterOutputCount: 4,
    points: [
      { id: createId(), position: { x: 0,   y: 50 }, type: 'signal', label: 'Вход 1'  },
      { id: createId(), position: { x: 170, y: 50 }, type: 'signal', label: 'Выход 1' },
      { id: createId(), position: { x: 170, y: 65 }, type: 'signal', label: 'Выход 2' },
      { id: createId(), position: { x: 170, y: 80 }, type: 'signal', label: 'Выход 3' },
      { id: createId(), position: { x: 170, y: 95 }, type: 'signal', label: 'Выход 4' },
    ],
  }),
  createAsset({
    name: '4 контактная фишка',
    type: 'connector4',
    kind: 'base',
    group: 'Разъёмы',
    color: '#0088ff',
    description: 'Четырёхконтактный разъём: 4 входа и 4 выхода.',
    size: { width: 190, height: 120 },
    points: [
      { id: createId(), position: { x: 0,   y: 50 }, type: 'signal', label: 'Вход 1'  },
      { id: createId(), position: { x: 0,   y: 65 }, type: 'signal', label: 'Вход 2'  },
      { id: createId(), position: { x: 0,   y: 80 }, type: 'signal', label: 'Вход 3'  },
      { id: createId(), position: { x: 0,   y: 95 }, type: 'signal', label: 'Вход 4'  },
      { id: createId(), position: { x: 190, y: 50 }, type: 'signal', label: 'Выход 1' },
      { id: createId(), position: { x: 190, y: 65 }, type: 'signal', label: 'Выход 2' },
      { id: createId(), position: { x: 190, y: 80 }, type: 'signal', label: 'Выход 3' },
      { id: createId(), position: { x: 190, y: 95 }, type: 'signal', label: 'Выход 4' },
    ],
  }),
  createAsset({
    name: 'Вход',
    type: 'pin-in',
    kind: 'base',
    group: 'Пины',
    color: '#0088ff',
    description: 'Именованная точка входного сигнала на доске.',
    size: { width: 72, height: 26 },
    points: [
      { id: createId(), position: { x: 72, y: 13 }, type: 'signal', label: 'Вход' },
    ],
  }),
  createAsset({
    name: 'Выход',
    type: 'pin-out',
    kind: 'base',
    group: 'Пины',
    color: '#cb30e0',
    description: 'Именованная точка выходного сигнала на доске.',
    size: { width: 72, height: 26 },
    points: [
      { id: createId(), position: { x: 0, y: 13 }, type: 'signal', label: 'Выход' },
    ],
  }),
  createAsset({
    name: 'Blueprint Core',
    type: 'blueprint',
    kind: 'blueprint',
    group: 'Логика',
    description: 'Вложенная схема с отдельной логикой и своими соединениями.',
    size: { width: 168, height: 108 },
    points: [
      { id: createId(), position: { x: 18,  y: 28 }, type: 'signal', label: 'IN 1'  },
      { id: createId(), position: { x: 18,  y: 80 }, type: 'signal', label: 'IN 2'  },
      { id: createId(), position: { x: 150, y: 28 }, type: 'signal', label: 'OUT 1' },
      { id: createId(), position: { x: 150, y: 80 }, type: 'signal', label: 'OUT 2' },
    ],
    blueprint: { assets: [], wires: [], points: [] },
  }),
];

export const createDefaultSchema = (): SchemaState => {
  const relayAsset = defaultAssets[0];
  const batteryAsset = defaultAssets[1];
  const groundAsset = defaultAssets[2];
  const fuseAsset = defaultAssets[3];
  const lampAsset = defaultAssets[4];
  const switchAsset = defaultAssets[5];
  const pinOutAsset = defaultAssets[9];

  const batteryInstance = { id: createId(), assetId: batteryAsset.id, position: { x: 90, y: 120 } };
  const fuseInstance = { id: createId(), assetId: fuseAsset.id, position: { x: 280, y: 116 } };
  const switchInstance = { id: createId(), assetId: switchAsset.id, position: { x: 490, y: 116 }, isOn: false };
  const relayInstance = { id: createId(), assetId: relayAsset.id, position: { x: 700, y: 120 } };
  const lampInstance = { id: createId(), assetId: lampAsset.id, position: { x: 920, y: 120 } };
  const groundInstance = { id: createId(), assetId: groundAsset.id, position: { x: 700, y: 320 } };
  const relayOutPinInstance = { id: createId(), assetId: pinOutAsset.id, position: { x: 920, y: 230 } };

  const getPointIdByLabel = (asset: Asset, label: string): string =>
    asset.points.find((point) => point.label === label)?.id ?? asset.points[0].id;

  const makeWire = (
    fromInstanceId: string,
    fromPointId: string,
    toInstanceId: string,
    toPointId: string,
    label: string,
  ): SchemaState['wires'][number] => ({
    id: createId(),
    fromPointId: `${fromInstanceId}:${fromPointId}`,
    toPointId: `${toInstanceId}:${toPointId}`,
    path: [],
    colorMode: 'single',
    colors: ['#5b8cff', undefined],
    thickness: 1.5,
    crossSection: 1.5,
    manualLengthCm: 120,
    label,
    length: 0,
  });

  const batteryPlusPointId = getPointIdByLabel(batteryAsset, 'Плюс');
  const batteryGroundPointId = getPointIdByLabel(batteryAsset, 'Масса');
  const fuseInPointId = getPointIdByLabel(fuseAsset, 'Вход');
  const fuseOutPointId = getPointIdByLabel(fuseAsset, 'Выход');
  const switchInPointId = getPointIdByLabel(switchAsset, 'Вход');
  const switchOutPointId = getPointIdByLabel(switchAsset, 'Выход');
  const relay30PointId = getPointIdByLabel(relayAsset, '30');
  const relay85PointId = getPointIdByLabel(relayAsset, '85');
  const relay86PointId = getPointIdByLabel(relayAsset, '86');
  const relay87PointId = getPointIdByLabel(relayAsset, '87');
  const lampPlusPointId = getPointIdByLabel(lampAsset, 'Плюс');
  const lampGroundPointId = getPointIdByLabel(lampAsset, 'Масса');
  const groundPointId = getPointIdByLabel(groundAsset, 'Масса');
  const pinOutPointId = getPointIdByLabel(pinOutAsset, 'Выход');

  return {
    assets: defaultAssets,
    instances: [
      batteryInstance,
      fuseInstance,
      switchInstance,
      relayInstance,
      lampInstance,
      groundInstance,
      relayOutPinInstance,
    ],
    wires: [
      makeWire(batteryInstance.id, batteryPlusPointId, fuseInstance.id, fuseInPointId, 'АКБ + → Пред'),
      makeWire(fuseInstance.id, fuseOutPointId, switchInstance.id, switchInPointId, 'Пред → Кнопка'),
      makeWire(switchInstance.id, switchOutPointId, relayInstance.id, relay30PointId, 'Кнопка → 30 реле'),
      makeWire(relayInstance.id, relay87PointId, lampInstance.id, lampPlusPointId, '87 реле → Лампа +'),
      makeWire(relayInstance.id, relay86PointId, relayOutPinInstance.id, pinOutPointId, '86 реле → Выход'),
      makeWire(relayInstance.id, relay85PointId, groundInstance.id, groundPointId, '85 реле → Масса'),
      makeWire(lampInstance.id, lampGroundPointId, groundInstance.id, groundPointId, 'Лампа − → Масса'),
      makeWire(batteryInstance.id, batteryGroundPointId, groundInstance.id, groundPointId, 'АКБ − → Масса'),
    ],
    sections: [{ id: createId(), name: 'Пример: 4-контактное реле с кнопкой', bounds: { x: 40, y: 70, width: 1060, height: 360 } }],
  };
};
