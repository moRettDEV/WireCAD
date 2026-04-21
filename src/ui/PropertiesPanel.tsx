import { useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import { useAppStore } from '../state/appStore';
import { getWireLengthCentimeters } from '../shared/wireGeometry';
import { getAssetBehaviorSummary } from '../domain/assetBehavior';
import { Icon } from './Icon';
import trashIcon from './icons/20px/outline/facilities/trash-20.svg';

interface PanelButtonProps {
  $active?: boolean;
}

const Panel = styled.aside`
  width: 320px;
  min-width: 320px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(180deg, #1b1e25, #171a21);
  overflow: auto;
  padding: 16px;
`;

const Badge = styled.div`
  display: inline-flex;
  align-items: center;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 999px;
  background: rgba(91, 140, 255, 0.14);
  color: #dbe4ff;
  font-size: 12px;
`;

const Title = styled.h2`
  margin: 0 0 12px;
  font-size: 14px;
  color: #a7b1c2;
`;

const Hint = styled.p`
  margin: 0;
  color: #8d96a8;
  line-height: 1.5;
`;

const Group = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const SectionTitle = styled.h3`
  margin: 16px 0 8px;
  font-size: 13px;
  color: #dbe4ff;
`;

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: #a7b1c2;
`;

const Input = styled.input`
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255,255,255,0.08);
  background: #14171d;
  color: #e8ecf3;
`;

const GroupInput = styled(Input)`
  width: 100%;
`;

const ColorInput = styled(Input)`
  width: 100%;
  min-height: 40px;
  padding: 4px;
  appearance: none;
  -webkit-appearance: none;

  &::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  &::-webkit-color-swatch {
    border: 0;
    border-radius: 8px;
  }
`;

const Select = styled.select`
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255,255,255,0.08);
  background: #14171d;
  color: #e8ecf3;
`;

const Textarea = styled.textarea`
  min-height: 84px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255,255,255,0.08);
  background: #14171d;
  color: #e8ecf3;
  resize: vertical;
`;

const Button = styled.button`
  border: 1px solid rgba(255,255,255,0.08);
  background: #1f2430;
  color: #e8ecf3;
  border-radius: 10px;
  padding: 8px 10px;
`;

const IconButton = styled(Button)`
  min-width: 36px;
  min-height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
`;

const Card = styled.div`
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 12px;
  background: #1f2430;
  padding: 10px;
  display: grid;
  gap: 8px;
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr 0.9fr 0.9fr auto;
  gap: 8px;
`;

const QuickRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const Quick = styled.button`
  border: 1px solid rgba(255,255,255,0.08);
  background: #1f2430;
  color: #e8ecf3;
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 12px;
`;

const stopBoardSelectAll = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
    event.stopPropagation();
  }
};

interface PropertiesPanelProps {
  workspaceLabel: string;
  onOpenBlueprint: (assetId: string) => void;
}

const formatWireDisplayName = (label: string, lengthCm: number, crossSection: number | undefined): string => {
  const baseName = label.trim() || 'Провод';
  const lengthLabel = lengthCm % 1 === 0 ? String(lengthCm) : lengthCm.toFixed(1);
  const sectionValue = crossSection ?? 1.5;
  const sectionLabel = sectionValue % 1 === 0 ? String(sectionValue) : sectionValue.toFixed(1);
  return `${baseName} ${lengthLabel}см (${sectionLabel} КВ)`;
};

export const PropertiesPanel = ({ workspaceLabel, onOpenBlueprint }: PropertiesPanelProps): ReactElement => {
  const panelRef = useRef<HTMLElement | null>(null);
  const schema = useAppStore((state) => state.schema);
  const selection = useAppStore((state) => state.selection);
  const updateAsset = useAppStore((state) => state.updateAsset);
  const updateAssetPoints = useAppStore((state) => state.updateAssetPoints);
  const updateInstancePosition = useAppStore((state) => state.updateInstancePosition);
  const toggleInstanceState = useAppStore((state) => state.toggleInstanceState);
  const updateSection = useAppStore((state) => state.updateSection);
  const updateWireProperties = useAppStore((state) => state.updateWireProperties);
  const deleteWire = useAppStore((state) => state.deleteWire);

  const assetGroupSuggestions = useMemo(() => {
    const values = new Set<string>();
    schema.assets.forEach((asset) => {
      const group = asset.group.trim();
      if (group) {
        values.add(group);
      }
    });

    values.add('Пользовательские');
    values.add('Базовые');
    values.add('Чертежи');

    return Array.from(values).sort((left, right) => left.localeCompare(right, 'ru'));
  }, [schema.assets]);

  const selectedInstances = selection.kind === 'instance' ? schema.instances.filter((item) => selection.ids.includes(item.id)) : [];
  const selectedWires = selection.kind === 'wire' ? schema.wires.filter((item) => selection.ids.includes(item.id)) : [];
  const selectedSections = selection.kind === 'section' ? schema.sections.filter((item) => selection.ids.includes(item.id)) : [];
  const selectedAssets = selection.kind === 'asset' ? schema.assets.filter((item) => selection.ids.includes(item.id)) : [];

  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selection.kind, selection.ids]);

  const handleAssetPointChange = (assetId: string, pointIndex: number, key: 'x' | 'y' | 'label' | 'type', value: string): void => {
    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset) {
      return;
    }

    const nextPoints = asset.points.map((point, index) => {
      if (index !== pointIndex) {
        return point;
      }
      if (key === 'x' || key === 'y') {
        return { ...point, position: { ...point.position, [key]: Number(value) } };
      }
      if (key === 'label') {
        return { ...point, label: value };
      }
      return { ...point, type: value as typeof point.type };
    });

    updateAssetPoints(assetId, nextPoints);
  };

  const handleAddPoint = (assetId: string): void => {
    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset) {
      return;
    }

    updateAssetPoints(assetId, [...asset.points, { id: crypto.randomUUID(), position: { x: Math.max(12, asset.size.width - 18), y: Math.max(12, asset.size.height / 2) }, type: 'signal', label: 'P' }]);
  };

  const buildSplitterPoints = (outputCount: number, assetId: string): void => {
    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset) {
      return;
    }

    const nextCount = Math.max(2, Math.round(outputCount));
    const nextHeight = Math.max(88, 28 + nextCount * 28);
    const availableHeight = nextHeight - 24;
    const outputSpacing = nextCount <= 1 ? 0 : availableHeight / Math.max(1, nextCount - 1);
    const existingOutputs = asset.points.slice(1);
    const outputs = Array.from({ length: nextCount }, (_, index) => {
      const previousPoint = existingOutputs[index];
      return {
        id: previousPoint?.id ?? crypto.randomUUID(),
        position: { x: 132, y: 12 + outputSpacing * index },
        type: 'signal' as const,
        label: previousPoint?.label ?? `OUT ${index + 1}`,
      };
    });
    const inputPoint = asset.points[0] ?? { id: crypto.randomUUID(), position: { x: 18, y: nextHeight / 2 }, type: 'signal' as const, label: 'IN' };

    useAppStore.getState().beginHistoryBatch();
    updateAsset(assetId, { splitterOutputCount: nextCount, size: { width: asset.size.width, height: nextHeight } });
    updateAssetPoints(assetId, [
      { ...inputPoint, position: { x: 18, y: nextHeight / 2 }, type: 'signal', label: inputPoint.label ?? 'IN' },
      ...outputs,
    ]);
    useAppStore.getState().commitHistoryBatch();
  };

  const handleRemovePoint = (assetId: string, pointIndex: number): void => {
    const asset = schema.assets.find((item) => item.id === assetId);
    if (!asset || asset.points.length <= 1) {
      return;
    }

    updateAssetPoints(assetId, asset.points.filter((_, index) => index !== pointIndex));
  };

  const handleWireLengthChange = (wireId: string, value: string): void => {
    const lengthCm = Number(value);
    if (!Number.isFinite(lengthCm)) {
      return;
    }

    updateWireProperties(wireId, { manualLengthCm: Math.max(0, lengthCm) });
  };

  return (
    <Panel ref={panelRef} onKeyDownCapture={stopBoardSelectAll}>
      <Badge>{workspaceLabel}</Badge>
      <Title>Properties</Title>
      {!selection.kind && <Hint>Select an item to edit its properties.</Hint>}

      {selectedWires.length > 0 && (
        <Group>
          <SectionTitle>Провод</SectionTitle>
          {selectedWires.map((wire) => (
            <Group key={wire.id}>
              <Field>
                Имя
                <Input value={wire.label} onChange={(event) => updateWireProperties(wire.id, { label: event.target.value })} />
              </Field>
              <Field>
                Итоговое имя
                <Input readOnly value={formatWireDisplayName(wire.label, getWireLengthCentimeters(schema, wire), wire.crossSection)} />
              </Field>
              <Field>
                Сечение
                <Input type="number" min={0.5} step={0.1} value={wire.crossSection ?? 1.5} onChange={(event) => updateWireProperties(wire.id, { crossSection: Number(event.target.value) })} />
                <QuickRow>
                  {[0.5, 0.75, 1, 1.5, 2, 2.5, 4, 6, 10, 16, 24, 35, 50].map((preset) => (
                    <Quick key={preset} type="button" onClick={() => updateWireProperties(wire.id, { crossSection: preset })}>
                      {preset}
                    </Quick>
                  ))}
                </QuickRow>
              </Field>
              <Field>
                Длина
                <Input type="number" min={0} step={1} value={Math.round(getWireLengthCentimeters(schema, wire))} onChange={(event) => handleWireLengthChange(wire.id, event.target.value)} />
              </Field>
              <Field>
                Режим
                <Select
                  value={wire.colorMode}
                  onChange={(event) => updateWireProperties(wire.id, {
                    colorMode: event.target.value === 'dual' ? 'dual' : 'single',
                    colors: event.target.value === 'dual'
                      ? [wire.colors[0] ?? '#5b8cff', wire.colors[1] ?? wire.colors[0] ?? '#5b8cff']
                      : [wire.colors[0] ?? '#5b8cff'],
                  })}
                >
                  <option value="single">Один</option>
                  <option value="dual">Два</option>
                </Select>
              </Field>
              <Field>
                Цвет 1
                <ColorInput
                  type="color"
                  value={wire.colors[0] ?? '#5b8cff'}
                  onChange={(event) => updateWireProperties(wire.id, {
                    colors: wire.colorMode === 'dual'
                      ? [event.target.value, wire.colors[1] ?? wire.colors[0] ?? event.target.value]
                      : [event.target.value],
                  })}
                />
              </Field>
              {wire.colorMode === 'dual' && (
                <Field>
                  Цвет 2
                  <ColorInput
                    type="color"
                    value={wire.colors[1] ?? wire.colors[0] ?? '#5b8cff'}
                    onChange={(event) => updateWireProperties(wire.id, {
                      colorMode: 'dual',
                      colors: [wire.colors[0] ?? '#5b8cff', event.target.value],
                    })}
                  />
                </Field>
              )}
              <IconButton type="button" title="Удалить провод" aria-label="Удалить провод" onClick={() => deleteWire(wire.id)}>
                <Icon src={trashIcon} label="Удалить провод" />
              </IconButton>
            </Group>
          ))}
        </Group>
      )}

      {selectedAssets.length > 0 && (
        <Group>
          <SectionTitle>Элемент</SectionTitle>
          {selectedAssets.map((asset) => (
            <Group key={asset.id}>
              <Field>
                Имя
                <Input value={asset.name} onChange={(event) => updateAsset(asset.id, { name: event.target.value })} />
              </Field>
              <Field>
                Тип
                <Input value={asset.type} onChange={(event) => updateAsset(asset.id, { type: event.target.value })} />
              </Field>
              <Field>
                Вид
                <Select value={asset.kind ?? 'custom'} onChange={(event) => updateAsset(asset.id, { kind: event.target.value as 'base' | 'custom' | 'blueprint' })}>
                  <option value="base">Базовый</option>
                  <option value="custom">Пользовательский</option>
                  <option value="blueprint">Чертёж</option>
                </Select>
              </Field>
              <Field>
                Группа
                <GroupInput list="asset-group-suggestions" value={asset.group} onChange={(event) => updateAsset(asset.id, { group: event.target.value })} placeholder="Например: Пользовательские" />
              </Field>
              <Field>
                Описание
                <Textarea value={asset.description} onChange={(event) => updateAsset(asset.id, { description: event.target.value })} />
              </Field>
              <Hint>{getAssetBehaviorSummary(asset)}</Hint>
              {asset.kind === 'blueprint' && <Button type="button" onClick={() => onOpenBlueprint(asset.id)}>Открыть рабочее пространство чертежа</Button>}
              {asset.type === 'splitter' ? (
                <Field>
                  Количество выходных контактов
                  <Input
                    type="number"
                    min={2}
                    step={1}
                    value={asset.splitterOutputCount ?? Math.max(2, asset.points.length - 1)}
                    onChange={(event) => buildSplitterPoints(Number(event.target.value), asset.id)}
                  />
                </Field>
              ) : (
                <>
                  <SectionTitle>Точки подключения</SectionTitle>
                  {asset.points.map((point, index) => (
                    <Card key={point.id}>
                      <Row>
                        <Input value={point.type} onChange={(event) => handleAssetPointChange(asset.id, index, 'type', event.target.value)} />
                        <Input value={point.label ?? ''} placeholder="Метка" onChange={(event) => handleAssetPointChange(asset.id, index, 'label', event.target.value)} />
                        <Input type="number" value={point.position.x} onChange={(event) => handleAssetPointChange(asset.id, index, 'x', event.target.value)} />
                        <Input type="number" value={point.position.y} onChange={(event) => handleAssetPointChange(asset.id, index, 'y', event.target.value)} />
                        <Button type="button" onClick={() => handleRemovePoint(asset.id, index)}>Удалить</Button>
                      </Row>
                    </Card>
                  ))}
                  <Button type="button" onClick={() => handleAddPoint(asset.id)}>Добавить точку</Button>
                </>
              )}
            </Group>
          ))}
        </Group>
      )}

      <datalist id="asset-group-suggestions">
        {assetGroupSuggestions.map((group) => (
          <option key={group} value={group} />
        ))}
      </datalist>

      {selectedInstances.length > 0 && (
        <Group>
          <SectionTitle>Экземпляр</SectionTitle>
          {selectedInstances.map((instance) => (
            <Group key={instance.id}>
              {(() => {
                const asset = schema.assets.find((item) => item.id === instance.assetId);
                if (!asset) {
                  return null;
                }

                if (asset.type === 'switch') {
                  return (
                    <Button type="button" onClick={() => toggleInstanceState(instance.id)}>
                      {instance.isOn ? 'Переключатель: ВКЛ' : 'Переключатель: ВЫКЛ'}
                    </Button>
                  );
                }

                if (asset.type === 'splitter') {
                  return (
                    <Field>
                      Количество выходов
                      <Input
                        type="number"
                        min={2}
                        step={1}
                        value={asset.splitterOutputCount ?? Math.max(2, asset.points.length - 1)}
                        onChange={(event) => buildSplitterPoints(Number(event.target.value), asset.id)}
                      />
                    </Field>
                  );
                }

                return null;
              })()}
              <Field>
                X
                <Input type="number" value={instance.position.x} onChange={(event) => updateInstancePosition(instance.id, { x: Number(event.target.value), y: instance.position.y })} />
              </Field>
              <Field>
                Y
                <Input type="number" value={instance.position.y} onChange={(event) => updateInstancePosition(instance.id, { x: instance.position.x, y: Number(event.target.value) })} />
              </Field>
            </Group>
          ))}
        </Group>
      )}

      {selectedSections.length > 0 && (
        <Group>
          <SectionTitle>Область</SectionTitle>
          {selectedSections.map((section) => (
            <Group key={section.id}>
              <Field>
                Name
                <Input value={section.name} onChange={(event) => updateSection(section.id, { name: event.target.value })} />
              </Field>
              <Hint>Область — только визуальная зона. Она не группирует и не двигает содержимое.</Hint>
            </Group>
          ))}
        </Group>
      )}
    </Panel>
  );
};
