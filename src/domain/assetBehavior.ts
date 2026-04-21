import type { Asset, Instance } from './types';

export const getAssetBehaviorSummary = (asset: Asset, instance?: Instance): string => {
  if (asset.type === 'power' || asset.type === 'battery') {
    return 'Всегда подаёт питание на выходной контакт.';
  }

  if (asset.type === 'ground') {
    return 'Всегда уводит сигнал в массу.';
  }

  if (asset.type === 'fuse') {
    return 'Всегда пропускает сигнал: вход соединяется с выходом без условия.';
  }

  if (asset.type === 'relay' || asset.type === 'relay4' || asset.type === 'relay5') {
    return 'Замыкает силовую цепь, когда на управляющих контактах появляется питание.';
  }

  if (asset.type === 'switch') {
    return instance?.isOn
      ? 'Переключатель включён: вход соединён с выходом.'
      : 'Переключатель выключён: цепь разомкнута.';
  }

  if (asset.type === 'lamp') {
    return 'Светится, когда на входе есть питание.';
  }

  if (asset.type === 'splitter') {
    return 'Копирует входной сигнал на все выходы.';
  }

  if (asset.kind === 'blueprint') {
    return 'Вложенная схема с отдельной логикой и своими соединениями.';
  }

  if (asset.kind === 'custom') {
    const logic = asset.logic?.logic as { kind?: string; connections?: unknown[] } | undefined;
    const connectionCount = Array.isArray(logic?.connections) ? logic.connections.length : 0;
    return connectionCount > 0
      ? `Пользовательский компонент с ${asset.points.length} контактами и ${connectionCount} связями.`
      : `Пользовательский компонент с ${asset.points.length} контактами.`;
  }

  return asset.description;
};