import { useEffect, useMemo, useRef, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import { useAppStore } from '../state/appStore';
import { getWireLengthCentimeters } from '../shared/wireGeometry';
import { getAssetBehaviorSummary } from '../domain/assetBehavior';
import { Icon } from './Icon';
import { createGeneratedPortDrafts, type PortDraft, type PortWireDraft } from './customComponentEditor/utils';
import trashIcon from './icons/20px/outline/facilities/trash-20.svg';

interface PanelButtonProps {
  $active?: boolean;
}

const Panel = styled.div`
  width: 320px;
  min-width: 320px;
  border-left: 1px solid rgba(8, 10, 14, 0.65);
  background: linear-gradient(180deg, #1b1e25, #171a21);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 0;
  box-shadow: inset 1px 0 0 rgba(255, 255, 255, 0.02);

  &::-webkit-scrollbar {
    width: 8px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.06);
    border-radius: 4px;

    &:hover {
      background: rgba(255, 255, 255, 0.1);
    }
  }
`;

const PanelScroll = styled.div`
  flex: 1;
  overflow: auto;
  padding: 16px;
`;

const Badge = styled.div`
  display: inline-flex;
  align-items: center;
  margin-bottom: 12px;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(91, 140, 255, 0.12);
  color: rgba(219, 228, 255, 0.86);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.3px;
`;

const Title = styled.h2`
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.86);
  letter-spacing: -0.02em;
`;

const Hint = styled.p`
  margin: 0;
  color: rgba(255, 255, 255, 0.5);
  line-height: 1.5;
  font-size: 12px;
`;

const Group = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const SectionTitle = styled.h3`
  margin: 16px 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.86);
  letter-spacing: -0.02em;
  text-transform: uppercase;
  opacity: 0.92;
`;

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.72);
  font-weight: 500;
`;

const Input = styled.input`
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(17, 19, 24, 0.44);
  color: #ffffff;
  font-size: 12px;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    border-color: rgba(255, 255, 255, 0.12);
    background: rgba(17, 19, 24, 0.54);
  }

  &:focus {
    outline: none;
    border-color: rgba(91, 140, 255, 0.4);
    background: rgba(17, 19, 24, 0.68);
  }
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
    border-radius: 4px;
  }
`;

const Select = styled.select`
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(17, 19, 24, 0.44);
  color: #ffffff;
  font-size: 12px;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    border-color: rgba(255, 255, 255, 0.12);
    background: rgba(17, 19, 24, 0.54);
  }

  &:focus {
    outline: none;
    border-color: rgba(91, 140, 255, 0.4);
    background: rgba(17, 19, 24, 0.68);
  }
`;

const Textarea = styled.textarea`
  min-height: 84px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(17, 19, 24, 0.44);
  color: #ffffff;
  font-size: 12px;
  font-family: inherit;
  resize: vertical;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    border-color: rgba(255, 255, 255, 0.12);
    background: rgba(17, 19, 24, 0.54);
  }

  &:focus {
    outline: none;
    border-color: rgba(91, 140, 255, 0.4);
    background: rgba(17, 19, 24, 0.68);
  }
`;

const Button = styled.button`
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(91, 140, 255, 0.14);
  color: rgba(219, 228, 255, 0.92);
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    background: rgba(91, 140, 255, 0.22);
    border-color: rgba(91, 140, 255, 0.2);
  }

  &:active {
    background: rgba(91, 140, 255, 0.3);
  }
`;

const IconButton = styled(Button)`
  min-width: 36px;
  min-height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
`;

const Card = styled.div`
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  padding: 10px;
  display: grid;
  gap: 8px;
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr 0.9fr 0.9fr auto;
  gap: 8px;
`;

const PointRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 6px;
  align-items: flex-end;
`;

const PointFieldSmall = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.72);
`;

const PointLabel = styled.label`
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.6);
  text-transform: uppercase;
  letter-spacing: 0.3px;
`;

const PointInputSmall = styled(Input)`
  padding: 6px 8px;
  font-size: 11px;
`;

const InlineActions = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
`;

const RemovePointButton = styled.button`
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.6);
  border-radius: 4px;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.15);
    color: rgba(255, 255, 255, 0.8);
  }

  &:active {
    background: rgba(255, 0, 0, 0.14);
    border-color: rgba(255, 0, 0, 0.3);
  }
`;

const QuickRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const Quick = styled.button`
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.72);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 11px;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.12);
  }

  &:active {
    background: rgba(91, 140, 255, 0.16);
    border-color: rgba(91, 140, 255, 0.3);
  }
`;

const PanelTopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  min-height: 52px;
  gap: 8px;
`;

const SaveButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  border-radius: 8px;
  border: 0;
  background: #5b8cff;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
  width: 100%;
  justify-content: center;

  &:hover {
    background: #7aa3ff;
  }

  &:active {
    background: #4a7aee;
  }
`;

const CancelButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.9);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  width: 100%;
  justify-content: center;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.22);
  }

  &:active {
    background: rgba(255, 255, 255, 0.12);
  }
`;

const stopBoardSelectAll = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
    event.stopPropagation();
  }
};

interface PropertiesPanelProps {
  workspaceLabel: string;
  onOpenBlueprint: (assetId: string) => void;
  activeEditorTabMode?: 'create' | 'edit' | null;
  activeEditorTabId?: string | null;
  activeEditorMeta?: { name?: string; color?: string; useDefaultHeaderColor?: boolean; pinCount?: number; description?: string; width?: number; height?: number } | null;
  activeEditorDraft?: PortDraft[] | null;
  activeEditorWire?: PortWireDraft | null;
  onUpdateEditorMeta?: (meta: { name?: string; color?: string; useDefaultHeaderColor?: boolean; pinCount?: number; description?: string; width?: number; height?: number }) => void;
  onUpdateEditorDraft?: (draft: PortDraft[]) => void;
  onUpdateEditorWire?: (wireId: string, patch: Partial<Pick<PortWireDraft, 'label' | 'crossSection' | 'colorMode' | 'colors' | 'thickness'>>) => void;
  onDeleteEditorWire?: (wireId: string) => void;
  onSaveEditor?: () => void;
  onCancelEditor?: () => void;
}

const formatWireDisplayName = (label: string, lengthCm: number, crossSection: number | undefined): string => {
  const baseName = label.trim() || 'Провод';
  const lengthLabel = lengthCm % 1 === 0 ? String(lengthCm) : lengthCm.toFixed(1);
  const sectionValue = crossSection ?? 1.5;
  const sectionLabel = sectionValue % 1 === 0 ? String(sectionValue) : sectionValue.toFixed(1);
  return `${baseName} ${lengthLabel}см (${sectionLabel} КВ)`;
};

export const PropertiesPanel = ({ workspaceLabel, onOpenBlueprint, activeEditorTabMode = null, activeEditorTabId = null, activeEditorMeta = null, activeEditorDraft = null, activeEditorWire = null, onUpdateEditorMeta, onUpdateEditorDraft, onUpdateEditorWire, onDeleteEditorWire, onSaveEditor, onCancelEditor }: PropertiesPanelProps): ReactElement => {
  const panelRef = useRef<HTMLDivElement | null>(null);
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

  const handleEditorNumberChange = (key: 'pinCount' | 'width' | 'height') => (event: ChangeEvent<HTMLInputElement>): void => {
    const nextValue = Math.max(1, Number(event.target.value) || 1);
    onUpdateEditorMeta?.({ [key]: nextValue });
  };

  const updateEditorDraft = (updater: (draft: PortDraft[]) => PortDraft[]): void => {
    if (!activeEditorDraft) {
      return;
    }

    onUpdateEditorDraft?.(updater(activeEditorDraft));
  };

  const handleAddEditorPort = (): void => {
    const width = Math.max(120, activeEditorMeta?.width ?? 193);
    const height = Math.max(80, activeEditorMeta?.height ?? 100);
    const nextPort: PortDraft = {
      id: crypto.randomUUID(),
      label: `P${(activeEditorDraft?.length ?? 0) + 1}`,
      role: 'bidirectional',
      x: Math.max(0, Math.round(width / 2) - 14),
      y: Math.max(0, Math.round(height / 2) - 14),
    };

    updateEditorDraft((draft) => [...draft, nextPort]);
  };

  const handleRemoveEditorPort = (portId: string): void => {
    updateEditorDraft((draft) => draft.filter((port) => port.id !== portId));
  };

  const handleUpdateEditorPort = <TKey extends keyof PortDraft>(portId: string, key: TKey, value: PortDraft[TKey]): void => {
    const maxX = Math.max(0, (activeEditorMeta?.width ?? 193) - 28);
    updateEditorDraft((draft) => draft.map((port) => {
      if (port.id !== portId) {
        return port;
      }

      if (key === 'role') {
        const nextRole = value as PortDraft['role'];
        return {
          ...port,
          role: nextRole,
          x: nextRole === 'input' ? maxX : nextRole === 'output' ? 0 : port.x,
        };
      }

      return { ...port, [key]: value };
    }));
  };

  return (
    <Panel ref={panelRef} onKeyDownCapture={stopBoardSelectAll}>
      {activeEditorTabMode && (onSaveEditor || onCancelEditor) && (
        <PanelTopBar>
          {onCancelEditor && <CancelButton type="button" onClick={onCancelEditor}>Отмена</CancelButton>}
          {onSaveEditor && <SaveButton type="button" onClick={onSaveEditor}>Сохранить компонент</SaveButton>}
        </PanelTopBar>
      )}
      <PanelScroll>
        <Badge>{workspaceLabel}</Badge>
        <Title>Properties</Title>
        {!selection.kind && <Hint>Select an item to edit its properties.</Hint>}

      {/* When creating a component in editor and nothing is selected on board, show editor meta */}
      {(!selection.kind && activeEditorTabMode && activeEditorMeta) && (
        <Group>
          <SectionTitle>{activeEditorTabMode === 'create' ? 'Создание компонента' : 'Редактирование компонента'}</SectionTitle>
          <Field>
            Название
            <Input value={activeEditorMeta.name ?? ''} onChange={(e) => onUpdateEditorMeta?.({ name: e.target.value })} />
          </Field>
          <Field>
            Цвет шапки
            <Select value={activeEditorMeta.useDefaultHeaderColor ? 'default' : 'custom'} onChange={(event) => onUpdateEditorMeta?.({ useDefaultHeaderColor: event.target.value === 'default' })}>
              <option value="default">По умолчанию</option>
              <option value="custom">Свой</option>
            </Select>
          </Field>
          {!activeEditorMeta.useDefaultHeaderColor && (
            <Field>
              Кастомный цвет шапки
              <ColorInput type="color" value={activeEditorMeta.color ?? '#5b8cff'} onChange={(e) => onUpdateEditorMeta?.({ color: e.target.value })} />
            </Field>
          )}
          <Field>
            Кол-во пинов (N)
            <Input type="number" min={1} value={activeEditorMeta.pinCount ?? 4} onChange={handleEditorNumberChange('pinCount')} />
          </Field>
          <Field>
            Ширина
            <Input type="number" min={120} value={activeEditorMeta.width ?? 193} onChange={handleEditorNumberChange('width')} />
          </Field>
          <Field>
            Высота
            <Input type="number" min={80} value={activeEditorMeta.height ?? 100} onChange={handleEditorNumberChange('height')} />
          </Field>
          <Field>
            Описание
            <Textarea value={activeEditorMeta.description ?? ''} onChange={(event) => onUpdateEditorMeta?.({ description: event.target.value })} />
          </Field>
          <Button type="button" onClick={() => {
            const count = Math.max(1, activeEditorMeta?.pinCount ?? 4);
            const width = Math.max(120, activeEditorMeta?.width ?? 193);
            const height = Math.max(80, activeEditorMeta?.height ?? 100);
            onUpdateEditorDraft?.(createGeneratedPortDrafts(count, width, height));
          }}>Генерировать пины</Button>
          {activeEditorDraft && (
            <>
              <SectionTitle>Пины</SectionTitle>
              <InlineActions>
                <Button type="button" onClick={handleAddEditorPort}>Добавить пин</Button>
              </InlineActions>
              {activeEditorDraft.map((port) => (
                <Card key={port.id}>
                  <PointRow>
                    <PointFieldSmall>
                      <PointLabel>Метка</PointLabel>
                      <PointInputSmall
                        value={port.label}
                        onChange={(event) => handleUpdateEditorPort(port.id, 'label', event.target.value)}
                      />
                    </PointFieldSmall>
                    <PointFieldSmall>
                      <PointLabel>Роль</PointLabel>
                      <Select
                        value={port.role}
                        onChange={(event) => handleUpdateEditorPort(port.id, 'role', event.target.value as PortDraft['role'])}
                      >
                        <option value="input">Вход</option>
                        <option value="output">Выход</option>
                        <option value="bidirectional">Сквозная</option>
                      </Select>
                    </PointFieldSmall>
                    <RemovePointButton type="button" title="Удалить пин" onClick={() => handleRemoveEditorPort(port.id)}>
                      ×
                    </RemovePointButton>
                  </PointRow>
                  <Hint>{port.role === 'input' ? 'Вход: пин справа' : port.role === 'output' ? 'Выход: пин слева' : 'Сквозной: свободная сторона'}</Hint>
                  <PointRow>
                    <PointFieldSmall>
                      <PointLabel>X</PointLabel>
                      <PointInputSmall
                        type="number"
                        value={Math.round(port.x)}
                        onChange={(event) => handleUpdateEditorPort(port.id, 'x', Number(event.target.value) || 0)}
                      />
                    </PointFieldSmall>
                    <PointFieldSmall>
                      <PointLabel>Y</PointLabel>
                      <PointInputSmall
                        type="number"
                        value={Math.round(port.y)}
                        onChange={(event) => handleUpdateEditorPort(port.id, 'y', Number(event.target.value) || 0)}
                      />
                    </PointFieldSmall>
                  </PointRow>
                </Card>
              ))}
            </>
          )}
        </Group>
      )}

      {(activeEditorTabMode && activeEditorWire) && (
        <Group>
          <SectionTitle>Провод компонента</SectionTitle>
          <Field>
            Имя
            <Input value={activeEditorWire.label ?? ''} onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, { label: event.target.value })} />
          </Field>
          <Field>
            Сечение
            <Input type="number" min={0.5} step={0.1} value={activeEditorWire.crossSection ?? 1.5} onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, { crossSection: Number(event.target.value) })} />
            <QuickRow>
              {[0.5, 0.75, 1, 1.5, 2, 2.5, 4, 6, 10, 16, 24, 35, 50].map((preset) => (
                <Quick key={preset} type="button" onClick={() => onUpdateEditorWire?.(activeEditorWire.id, { crossSection: preset })}>
                  {preset}
                </Quick>
              ))}
            </QuickRow>
          </Field>
          <Field>
            Толщина
            <Input type="number" min={1} step={0.1} value={activeEditorWire.thickness ?? 1.8} onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, { thickness: Number(event.target.value) })} />
          </Field>
          <Field>
            Режим
            <Select
              value={activeEditorWire.colorMode}
              onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, {
                colorMode: event.target.value === 'dual' ? 'dual' : 'single',
                colors: event.target.value === 'dual'
                  ? [activeEditorWire.colors[0] ?? '#7fa7ff', activeEditorWire.colors[1] ?? activeEditorWire.colors[0] ?? '#7fa7ff']
                  : [activeEditorWire.colors[0] ?? '#7fa7ff'],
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
              value={activeEditorWire.colors[0] ?? '#7fa7ff'}
              onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, {
                colors: activeEditorWire.colorMode === 'dual'
                  ? [event.target.value, activeEditorWire.colors[1] ?? activeEditorWire.colors[0] ?? event.target.value]
                  : [event.target.value],
              })}
            />
          </Field>
          {activeEditorWire.colorMode === 'dual' && (
            <Field>
              Цвет 2
              <ColorInput
                type="color"
                value={activeEditorWire.colors[1] ?? activeEditorWire.colors[0] ?? '#7fa7ff'}
                onChange={(event) => onUpdateEditorWire?.(activeEditorWire.id, {
                  colorMode: 'dual',
                  colors: [activeEditorWire.colors[0] ?? '#7fa7ff', event.target.value],
                })}
              />
            </Field>
          )}
          <IconButton type="button" title="Удалить провод" aria-label="Удалить провод" onClick={() => onDeleteEditorWire?.(activeEditorWire.id)}>
            <Icon src={trashIcon} label="Удалить провод" />
          </IconButton>
        </Group>
      )}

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
                    <div key={point.id}>
                      <PointRow>
                        <PointFieldSmall>
                          <PointLabel>Тип</PointLabel>
                          <PointInputSmall value={point.type} onChange={(event) => handleAssetPointChange(asset.id, index, 'type', event.target.value)} />
                        </PointFieldSmall>
                        <PointFieldSmall>
                          <PointLabel>Метка</PointLabel>
                          <PointInputSmall value={point.label ?? ''} placeholder="P" onChange={(event) => handleAssetPointChange(asset.id, index, 'label', event.target.value)} />
                        </PointFieldSmall>
                        <RemovePointButton type="button" title="Удалить точку" onClick={() => handleRemovePoint(asset.id, index)}>
                          ×
                        </RemovePointButton>
                      </PointRow>
                      <PointRow style={{ marginTop: '6px' }}>
                        <PointFieldSmall>
                          <PointLabel>X</PointLabel>
                          <PointInputSmall type="number" value={point.position.x} onChange={(event) => handleAssetPointChange(asset.id, index, 'x', event.target.value)} />
                        </PointFieldSmall>
                        <PointFieldSmall>
                          <PointLabel>Y</PointLabel>
                          <PointInputSmall type="number" value={point.position.y} onChange={(event) => handleAssetPointChange(asset.id, index, 'y', event.target.value)} />
                        </PointFieldSmall>
                      </PointRow>
                    </div>
                  ))}
                  <Button type="button" onClick={() => handleAddPoint(asset.id)}>+ Добавить точку</Button>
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
          {selectedInstances.map((instance) => {
            const asset = schema.assets.find((item) => item.id === instance.assetId);
            return (
              <Group key={instance.id}>
                {asset ? (
                  <>
                    {asset.type === 'switch' && (
                      <Button type="button" onClick={() => toggleInstanceState(instance.id)}>
                        {instance.isOn ? 'Переключатель: ВКЛ' : 'Переключатель: ВЫКЛ'}
                      </Button>
                    )}

                    {asset.type === 'splitter' && (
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
                    )}

                    <Field>
                      Описание
                      <Textarea readOnly value={asset.description} />
                    </Field>
                  </>
                ) : (
                  <Hint>Активный элемент не найден в библиотеке.</Hint>
                )}

                <Field>
                  X
                  <Input type="number" value={instance.position.x} onChange={(event) => updateInstancePosition(instance.id, { x: Number(event.target.value), y: instance.position.y })} />
                </Field>
                <Field>
                  Y
                  <Input type="number" value={instance.position.y} onChange={(event) => updateInstancePosition(instance.id, { x: instance.position.x, y: Number(event.target.value) })} />
                </Field>
              </Group>
            );
          })}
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
      </PanelScroll>
    </Panel>
  );
};
