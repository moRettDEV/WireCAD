import { useEffect, useMemo, useState, useRef, type MouseEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import type { SchemaState, Wire } from '../domain/types';
import { useAppStore } from '../state/appStore';
import { getWireLengthCentimeters, resolveWirePoints } from '../shared/wireGeometry';
import { Icon } from './Icon';
import menuIcon from './icons/20px/outline/facilities/menu-20.svg';
import plusIcon from './icons/20px/outline/edit/plus-20.svg';
import frameIcon from './icons/20px/outline/other/frame-20.svg';
import playIcon from './icons/20px/outline/player/play.svg';
import backIcon from './icons/20px/outline/arrow/back-20.svg';
import refreshIcon from './icons/20px/outline/arrow/refresh.svg';
import gridIcon from './icons/20px/outline/facilities/grid-20.svg';
import pinIcon from './icons/20px/outline/facilities/pin-20.svg';
import undoIcon from './icons/20px/outline/arrow/uturn/left.svg';
import redoIcon from './icons/20px/outline/arrow/uturn/right.svg';
import importIcon from './icons/20px/outline/connection/import-20.svg';
import exportIcon from './icons/20px/outline/connection/export-20.svg';
import copyIcon from './icons/20px/outline/facilities/copy-20.svg';
import trashIcon from './icons/20px/outline/facilities/trash-20.svg';
import editIcon from './icons/20px/outline/edit/adjust-20.svg';

interface ToggleButtonProps {
  $active?: boolean;
  $selected?: boolean;
}

const Panel = styled.aside`
  width: 280px;
  min-width: 280px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(180deg, #1b1e25, #171a21);
  overflow: hidden;
  display: flex;
  flex-direction: column;
`;

const Brand = styled.div`
  position: relative;
  padding: 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
`;

const BrandRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
`;

const BrandTitle = styled.div`
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.02em;
`;

const BrandSubtitle = styled.div`
  margin-top: 4px;
  color: #8d96a8;
  font-size: 12px;
`;

const MenuButton = styled.button`
  width: 30px;
  height: 30px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #1f2430;
  color: #e8ecf3;
  font-size: 18px;
  line-height: 1;
`;

const MenuPopover = styled.div`
  position: absolute;
  top: 54px;
  right: 12px;
  z-index: 10;
  width: 230px;
  padding: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  background: rgba(23, 26, 33, 0.98);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.38);
`;

const MenuItem = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: 0;
  background: transparent;
  color: #e8ecf3;
  border-radius: 10px;
  padding: 10px 12px;
  text-align: left;

  &:hover {
    background: rgba(91, 140, 255, 0.16);
  }
`;

const MenuItemLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`;

const MenuItemIcon = styled(Icon)`
  width: 16px;
  height: 16px;
`;

const MenuDivider = styled.div`
  height: 1px;
  margin: 6px 0;
  background: rgba(255, 255, 255, 0.08);
`;

const TabBar = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  padding: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
`;

const TabButton = styled.button<ToggleButtonProps>`
  border: 1px solid ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.7)' : 'rgba(255,255,255,0.08)')};
  background: ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.16)' : '#1f2430')};
  color: ${({ $active }) => ($active ? '#ffffff' : '#e8ecf3')};
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 13px;
  font-weight: 600;
`;

const SidebarBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow: auto;
`;

const Section = styled.section`
  padding: 12px 12px 0;
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
`;

const SectionTitle = styled.h2`
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8d96a8;
`;

const CardList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const AssetCard = styled.div<ToggleButtonProps>`
  width: 100%;
  padding: 10px 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  background: ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.16)' : '#1f2430')};
  color: inherit;
  text-align: left;
  display: grid;
  gap: 4px;
  position: relative;
`;

const AssetName = styled.div`
  font-weight: 600;
`;

const AssetMeta = styled.div`
  color: #8d96a8;
  font-size: 12px;
`;

const AssetHeader = styled.div`
  padding-right: 30px;
`;

const SmallButton = styled.button`
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #14171d;
  color: #e8ecf3;
  border-radius: 8px;
  padding: 6px 8px;
  min-width: 32px;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
`;

const SmallButtonIcon = styled(Icon)`
  width: 14px;
  height: 14px;
`;

const GroupSection = styled.section`
  display: grid;
  gap: 10px;
  padding: 0 12px 16px;
`;

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const GroupTitle = styled.h3`
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8d96a8;
`;

const GroupCount = styled.span`
  color: #8d96a8;
  font-size: 12px;
`;

const ContextMenu = styled.div`
  position: fixed;
  z-index: 100;
  width: 220px;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(23, 26, 33, 0.98);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.4);
`;

const ContextMenuButton = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: 0;
  background: transparent;
  color: #e8ecf3;
  border-radius: 10px;
  padding: 10px 12px;
  text-align: left;

  &:hover {
    background: rgba(91, 140, 255, 0.16);
  }
`;

const ContextMenuButtonLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`;

const ContextMenuButtonIcon = styled(Icon)`
  width: 16px;
  height: 16px;
`;

const ContextMenuDivider = styled.div`
  height: 1px;
  margin: 6px 0;
  background: rgba(255, 255, 255, 0.08);
`;

const LayersList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const LayerRow = styled.button<ToggleButtonProps>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.7)' : 'rgba(255,255,255,0.08)')};
  border-radius: 10px;
  background: ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.16)' : '#1f2430')};
  color: #e8ecf3;
  text-align: left;
`;

const LayerMeta = styled.span`
  color: #8d96a8;
  font-size: 12px;
`;

const LayerTree = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const LayerGroup = styled.div`
  display: grid;
  gap: 6px;
`;

const LayerGroupToggle = styled.div<ToggleButtonProps>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.7)' : 'rgba(255,255,255,0.08)')};
  border-radius: 10px;
  background: ${({ $selected }) => ($selected ? 'rgba(91, 140, 255, 0.16)' : '#1f2430')};
  color: #e8ecf3;
  text-align: left;
  cursor: pointer;
`;

const LayerToggleLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`;

const LayerCaret = styled.span<{ $collapsed: boolean }>`
  display: inline-flex;
  width: 18px;
  align-items: center;
  justify-content: center;
  color: #8d96a8;
  font-size: 11px;
  transform: rotate(${({ $collapsed }) => ($collapsed ? '-90deg' : '0deg')});
  transition: transform 120ms ease;
`;

const LayerChildren = styled.div`
  display: grid;
  gap: 6px;
  margin-left: 10px;
  padding-left: 14px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
`;

const LayerChildRow = styled(LayerRow)`
  padding-left: 12px;
`;

const LayerEmptyState = styled.div`
  color: #8d96a8;
  font-size: 12px;
  padding: 6px 10px 6px 32px;
`;

const GroupHeaderButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  padding: 0;
  text-align: left;
`;

type LayerKind = 'section' | 'instance' | 'wire' | 'asset';

interface LayerSelectionState {
  kind: LayerKind | null;
  anchorIndex: number | null;
}

interface LayerCollections {
  sections: { id: string; name: string }[];
  instances: { id: string; assetId: string; position: { x: number; y: number } }[];
  wires: Wire[];
}

interface LayerEntry {
  id: string;
  kind: LayerKind;
  depth: number;
  parentSectionId: string | null;
  sectionId?: string;
  instanceId?: string;
  wireId?: string;
}

interface LayerTreeNode {
  section: { id: string; name: string; bounds: { x: number; y: number; width: number; height: number } };
  children: LayerTreeNode[];
  instances: { id: string; assetId: string; position: { x: number; y: number } }[];
  wires: Wire[];
}

interface AssetGroupState {
  base: boolean;
  custom: boolean;
  blueprint: boolean;
}

interface PanelContextMenu {
  kind: 'asset' | 'layer';
  id: string;
  layerKind?: LayerKind;
  x: number;
  y: number;
}

interface AssetsPanelProps {
  projectName: string;
  workspaceLabel: string;
  workspaceKind: 'project' | 'blueprint';
  onCreateAsset: () => void;
  onEditAsset: (assetId: string) => void;
  onCreateSection: () => void;
  onBackToProject: () => void;
  onCenterLayer: (request: { kind: 'section' | 'instance' | 'wire' | 'asset'; id: string }) => void;
  onOpenBlueprint: (assetId: string) => void;
  onImportJson: () => void;
  onExportJson: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onReset: () => void;
}

const isMetaKeyPressed = (event: MouseEvent<HTMLElement>): boolean => event.metaKey || event.ctrlKey;

const getLayerIds = (kind: LayerKind, layers: LayerCollections): string[] => {
  if (kind === 'section') return layers.sections.map((item) => item.id);
  if (kind === 'instance') return layers.instances.map((item) => item.id);
  if (kind === 'wire') return layers.wires.map((item) => item.id);
  return [];
};

const getBoundsArea = (bounds: { width: number; height: number }): number => Math.max(0, bounds.width) * Math.max(0, bounds.height);

const isPointInsideBounds = (point: { x: number; y: number }, bounds: { x: number; y: number; width: number; height: number }): boolean => (
  point.x >= bounds.x
  && point.x <= bounds.x + bounds.width
  && point.y >= bounds.y
  && point.y <= bounds.y + bounds.height
);

const isSectionInsideSection = (child: { bounds: { x: number; y: number; width: number; height: number } }, parent: { bounds: { x: number; y: number; width: number; height: number } }): boolean => {
  const childRight = child.bounds.x + child.bounds.width;
  const childBottom = child.bounds.y + child.bounds.height;
  const parentRight = parent.bounds.x + parent.bounds.width;
  const parentBottom = parent.bounds.y + parent.bounds.height;
  return child.bounds.x >= parent.bounds.x && child.bounds.y >= parent.bounds.y && childRight <= parentRight && childBottom <= parentBottom;
};

const getPrimarySectionId = (
  sections: { id: string; bounds: { x: number; y: number; width: number; height: number } }[],
  target: { x: number; y: number; width?: number; height?: number },
): string | null => {
  const targetRight = target.x + (target.width ?? 0);
  const targetBottom = target.y + (target.height ?? 0);
  const containers = sections.filter((section) => {
    const sectionRight = section.bounds.x + section.bounds.width;
    const sectionBottom = section.bounds.y + section.bounds.height;
    return target.x >= section.bounds.x
      && target.y >= section.bounds.y
      && targetRight <= sectionRight
      && targetBottom <= sectionBottom;
  });

  if (containers.length === 0) {
    return null;
  }

  return containers
    .slice()
    .sort((left, right) => getBoundsArea(left.bounds) - getBoundsArea(right.bounds))[0]?.id ?? null;
};

const buildLayerTree = (schema: SchemaState): { roots: LayerTreeNode[]; rootInstances: { id: string; assetId: string; position: { x: number; y: number } }[]; rootWires: Wire[] } => {
  const childSectionMap = new Map<string, string[]>();
  const sectionParentMap = new Map<string, string | null>();
  const sectionNodeMap = new Map<string, LayerTreeNode>();

  schema.sections.forEach((section) => {
    const parentSection = schema.sections
      .filter((candidate) => candidate.id !== section.id && isSectionInsideSection(section, candidate))
      .sort((left, right) => getBoundsArea(left.bounds) - getBoundsArea(right.bounds))[0] ?? null;
    sectionParentMap.set(section.id, parentSection?.id ?? null);
    sectionNodeMap.set(section.id, { section, children: [], instances: [], wires: [] });
    if (!parentSection) {
      return;
    }

    const children = childSectionMap.get(parentSection.id) ?? [];
    children.push(section.id);
    childSectionMap.set(parentSection.id, children);
  });

  const assignInstance = (instance: { id: string; assetId: string; position: { x: number; y: number } }): void => {
    const primarySectionId = getPrimarySectionId(schema.sections, instance.position);
    if (!primarySectionId) {
      return;
    }

    sectionNodeMap.get(primarySectionId)?.instances.push(instance);
  };

  const assignWire = (wire: Wire): void => {
    const wirePoints = resolveWirePoints(schema, wire);
    if (wirePoints.length === 0) {
      return;
    }

    const midpoint = wirePoints[Math.floor(wirePoints.length / 2)] ?? wirePoints[0];
    const primarySectionId = getPrimarySectionId(schema.sections, midpoint);
    if (!primarySectionId) {
      return;
    }

    sectionNodeMap.get(primarySectionId)?.wires.push(wire);
  };

  schema.instances.forEach(assignInstance);
  schema.wires.forEach(assignWire);

  const attachChildren = (sectionId: string): LayerTreeNode | null => {
    const node = sectionNodeMap.get(sectionId);
    if (!node) {
      return null;
    }

    node.children = (childSectionMap.get(sectionId) ?? [])
      .map(attachChildren)
      .filter((child): child is LayerTreeNode => Boolean(child))
      .sort((left, right) => left.section.name.localeCompare(right.section.name));
    node.instances.sort((left, right) => left.id.localeCompare(right.id));
    node.wires.sort((left, right) => left.id.localeCompare(right.id));
    return node;
  };

  const roots = schema.sections
    .filter((section) => !sectionParentMap.get(section.id))
    .map((section) => attachChildren(section.id))
    .filter((node): node is LayerTreeNode => Boolean(node))
    .slice()
    .sort((left, right) => left.section.name.localeCompare(right.section.name))
    .map((section) => section);

  const rootInstances = schema.instances.filter((instance) => getPrimarySectionId(schema.sections, instance.position) === null);
  const rootWires = schema.wires.filter((wire) => {
    const wirePoints = resolveWirePoints(schema, wire);
    if (wirePoints.length === 0) {
      return true;
    }

    const midpoint = wirePoints[Math.floor(wirePoints.length / 2)] ?? wirePoints[0];
    return getPrimarySectionId(schema.sections, midpoint) === null;
  });

  return { roots, rootInstances, rootWires };
};

const collectVisibleLayerEntries = (nodes: LayerTreeNode[]): LayerEntry[] => {
  const entries: LayerEntry[] = [];

  const visit = (node: LayerTreeNode, depth: number, parentSectionId: string | null): void => {
    entries.push({ id: node.section.id, kind: 'section', depth, parentSectionId, sectionId: node.section.id });
    node.children.forEach((child) => visit(child, depth + 1, node.section.id));
    node.instances.forEach((instance) => entries.push({ id: instance.id, kind: 'instance', depth: depth + 1, parentSectionId: node.section.id, instanceId: instance.id }));
    node.wires.forEach((wire) => entries.push({ id: wire.id, kind: 'wire', depth: depth + 1, parentSectionId: node.section.id, wireId: wire.id }));
  };

  nodes.forEach((node) => visit(node, 0, null));
  return entries;
};

const formatWireTitle = (wire: Wire, length: number): string => {
  const baseName = wire.label.trim() || 'Провод';
  const lengthLabel = length % 1 === 0 ? String(length) : length.toFixed(1);
  const crossSection = wire.crossSection ?? 1.5;
  const suffix = crossSection % 1 === 0 ? String(crossSection) : crossSection.toFixed(1);
  return `${baseName} ${lengthLabel}см (${suffix} КВ)`;
};

const getVisibleLayerEntries = (roots: LayerTreeNode[], collapsedSections: Set<string>): LayerEntry[] => {
  const entries: LayerEntry[] = [];

  const visit = (node: LayerTreeNode, depth: number, parentSectionId: string | null): void => {
    entries.push({ id: node.section.id, kind: 'section', depth, parentSectionId, sectionId: node.section.id });

    if (collapsedSections.has(node.section.id)) {
      return;
    }

    node.children.forEach((child) => visit(child, depth + 1, node.section.id));
    node.instances.forEach((instance) => entries.push({ id: instance.id, kind: 'instance', depth: depth + 1, parentSectionId: node.section.id, instanceId: instance.id }));
    node.wires.forEach((wire) => entries.push({ id: wire.id, kind: 'wire', depth: depth + 1, parentSectionId: node.section.id, wireId: wire.id }));
  };

  roots.forEach((node) => visit(node, 0, null));
  return entries;
};

export const AssetsPanel = ({
  projectName,
  workspaceLabel,
  workspaceKind,
  onCreateAsset,
  onEditAsset,
  onCreateSection,
  onBackToProject,
  onCenterLayer,
  onOpenBlueprint,
  onImportJson,
  onExportJson,
  onExportPng,
  onExportSvg,
  onReset,
}: AssetsPanelProps): ReactElement => {
  const schema = useAppStore((state) => state.schema);
  const assets = schema.assets;
  const selection = useAppStore((state) => state.selection);
  const setSelection = useAppStore((state) => state.setSelection);
  const duplicateSelected = useAppStore((state) => state.duplicateSelected);
  const deleteSelected = useAppStore((state) => state.deleteSelected);
  const undo = useAppStore((state) => state.undo);
  const redo = useAppStore((state) => state.redo);
  const toggleGrid = useAppStore((state) => state.toggleGrid);
  const toggleSnapToGrid = useAppStore((state) => state.toggleSnapToGrid);
  const setEditorMode = useAppStore((state) => state.setEditorMode);
  const editorMode = useAppStore((state) => state.editorMode);
  const [layerSelection, setLayerSelection] = useState<LayerSelectionState>({ kind: null, anchorIndex: null });
  const [activeTab, setActiveTab] = useState<'layers' | 'assets'>('layers');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<PanelContextMenu | null>(null);
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Set<string>>(() => new Set());
  const [collapsedAssetGroups, setCollapsedAssetGroups] = useState<AssetGroupState>({ base: false, custom: false, blueprint: false });

  const layers = useMemo<LayerCollections>(
    () => ({ sections: schema.sections, instances: schema.instances, wires: schema.wires }),
    [schema.instances, schema.sections, schema.wires],
  );

  const layerTree = useMemo(() => buildLayerTree(schema), [schema]);
  const visibleLayerEntries = useMemo(() => ([
    ...getVisibleLayerEntries(layerTree.roots, collapsedSectionIds),
    ...layerTree.rootInstances.map((instance) => ({ id: instance.id, kind: 'instance' as const, depth: 0, parentSectionId: null, instanceId: instance.id })),
    ...layerTree.rootWires.map((wire) => ({ id: wire.id, kind: 'wire' as const, depth: 0, parentSectionId: null, wireId: wire.id })),
  ]), [collapsedSectionIds, layerTree.rootInstances, layerTree.rootWires, layerTree.roots]);

  const groupedAssets = useMemo(() => ({
    base: assets.filter((asset) => (asset.kind ?? 'custom') === 'base'),
    custom: assets.filter((asset) => (asset.kind ?? 'custom') === 'custom'),
    blueprint: assets.filter((asset) => (asset.kind ?? 'custom') === 'blueprint'),
  }), [assets]);

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      // don't close when clicking inside the panel
      if (panelRef.current && event.target && panelRef.current.contains(event.target as Node)) {
        return;
      }
      setContextMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setContextMenu(null);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const selectLayerIds = (kind: LayerKind, ids: string[], index: number, event: MouseEvent<HTMLElement>): void => {
    const hasMeta = isMetaKeyPressed(event);
    const hasShift = event.shiftKey;

    if (hasShift && layerSelection.kind === kind && layerSelection.anchorIndex !== null) {
      const currentList = visibleLayerEntries.filter((entry) => entry.kind === kind).map((entry) => entry.id);
      const start = Math.min(layerSelection.anchorIndex, index);
      const end = Math.max(layerSelection.anchorIndex, index);
      setSelection({ kind, ids: currentList.slice(start, end + 1) });
      return;
    }

    if (hasMeta && selection.kind === kind) {
      const primaryId = ids[0];
      const nextIds = selection.ids.includes(primaryId)
        ? selection.ids.filter((selectedId) => selectedId !== primaryId)
        : [...selection.ids, primaryId];
      setSelection({ kind, ids: nextIds });
      setLayerSelection({ kind, anchorIndex: index });
      return;
    }

    setSelection({ kind, ids });
    setLayerSelection({ kind, anchorIndex: index });
  };

  const handleEditAsset = (assetId: string): void => {
    setSelection({ kind: 'asset', ids: [assetId] });
    setActiveTab('assets');
  };

  const selectAndDuplicate = (kind: LayerKind, id: string): void => {
    useAppStore.getState().setSelection({ kind, ids: [id] });
    useAppStore.getState().duplicateSelected();
  };

  const selectAndDelete = (kind: LayerKind, id: string): void => {
    useAppStore.getState().setSelection({ kind, ids: [id] });
    useAppStore.getState().deleteSelected();
  };

  const openAssetContextMenu = (assetId: string, event: MouseEvent<HTMLElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ kind: 'asset', id: assetId, x: event.clientX, y: event.clientY });
  };

  const openLayerContextMenu = (layerKind: LayerKind, id: string, event: MouseEvent<HTMLElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ kind: 'layer', id, layerKind, x: event.clientX, y: event.clientY });
  };

  const toggleSectionCollapsed = (sectionId: string): void => {
    setCollapsedSectionIds((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }

      return next;
    });
  };

  const toggleAssetGroupCollapsed = (group: keyof AssetGroupState): void => {
    setCollapsedAssetGroups((current) => ({ ...current, [group]: !current[group] }));
  };

  const renderLayerNode = (node: LayerTreeNode, depth: number, indexState: { value: number }): ReactElement => {
    const currentIndex = indexState.value;
    indexState.value += 1;

    const isSelected = selection.kind === 'section' && selection.ids.includes(node.section.id);
    const isCollapsed = collapsedSectionIds.has(node.section.id);

    return (
      <LayerGroup key={node.section.id}>
        <LayerGroupToggle
          $selected={isSelected}
          onClick={(event) => selectLayerIds('section', [node.section.id], currentIndex, event)}
          onContextMenu={(event) => openLayerContextMenu('section', node.section.id, event)}
          onDoubleClick={() => onCenterLayer({ kind: 'section', id: node.section.id })}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setSelection({ kind: 'section', ids: [node.section.id] });
              setLayerSelection({ kind: 'section', anchorIndex: currentIndex });
            }
          }}
        >
          <LayerToggleLeft style={{ paddingLeft: depth * 12 }}>
            <SmallButton type="button" aria-label={isCollapsed ? 'Развернуть секцию' : 'Свернуть секцию'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleSectionCollapsed(node.section.id); }} style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, padding: 0, borderRadius: 999 }}>
              <LayerCaret $collapsed={isCollapsed}>▾</LayerCaret>
            </SmallButton>
            <span>Section {node.section.name}</span>
          </LayerToggleLeft>
          <LayerMeta>{node.children.length + node.instances.length + node.wires.length}</LayerMeta>
        </LayerGroupToggle>

        {!isCollapsed && (
          <LayerChildren>
            {node.children.map((child) => renderLayerNode(child, depth + 1, indexState))}
            {node.instances.map((instance) => {
              const asset = schema.assets.find((item) => item.id === instance.assetId);
              const entryIndex = indexState.value;
              indexState.value += 1;
              return (
                <LayerChildRow
                  key={instance.id}
                  $selected={selection.kind === 'instance' && selection.ids.includes(instance.id)}
                  onClick={(event) => selectLayerIds('instance', [instance.id], entryIndex, event)}
                  onContextMenu={(event) => openLayerContextMenu('instance', instance.id, event)}
                  onDoubleClick={() => onCenterLayer({ kind: 'instance', id: instance.id })}
                >
                  <span>{asset?.name ?? 'Instance'}</span>
                  <LayerMeta>{Math.round(instance.position.x)}, {Math.round(instance.position.y)}</LayerMeta>
                </LayerChildRow>
              );
            })}
            {node.wires.map((wire) => {
              const entryIndex = indexState.value;
              indexState.value += 1;
              return (
                <LayerChildRow
                  key={wire.id}
                  $selected={selection.kind === 'wire' && selection.ids.includes(wire.id)}
                  onClick={(event) => selectLayerIds('wire', [wire.id], entryIndex, event)}
                  onContextMenu={(event) => openLayerContextMenu('wire', wire.id, event)}
                  onDoubleClick={() => onCenterLayer({ kind: 'wire', id: wire.id })}
                >
                  <span>{formatWireTitle(wire, getWireLengthCentimeters(schema, wire))}</span>
                  <LayerMeta>{Math.round(getWireLengthCentimeters(schema, wire))} см</LayerMeta>
                </LayerChildRow>
              );
            })}
            {node.children.length === 0 && node.instances.length === 0 && node.wires.length === 0 && (
              <LayerEmptyState>Пустая секция</LayerEmptyState>
            )}
          </LayerChildren>
        )}
      </LayerGroup>
    );
  };

  return (
    <Panel ref={panelRef}>
      <Brand>
        <BrandRow>
          <div>
            <BrandTitle>{projectName}</BrandTitle>
            <BrandSubtitle>{workspaceLabel}</BrandSubtitle>
          </div>
          <MenuButton type="button" aria-label="More options" onClick={() => setIsMenuOpen((value) => !value)}>
            <Icon src={menuIcon} label="More options" />
          </MenuButton>
        </BrandRow>
        {isMenuOpen && (
          <MenuPopover>
            <MenuItem type="button" onClick={() => { setEditorMode(editorMode === 'edit' ? 'view' : 'edit'); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={backIcon} label="View mode" />
                <span>View mode</span>
              </MenuItemLeft>
              <span>{editorMode === 'edit' ? 'Off' : 'On'}</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { toggleGrid(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={gridIcon} label="Grid" />
                <span>Grid</span>
              </MenuItemLeft>
              <span>G</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { toggleSnapToGrid(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={pinIcon} label="Snap" />
                <span>Snap</span>
              </MenuItemLeft>
              <span>S</span>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { undo(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={undoIcon} label="Undo" />
                <span>Undo</span>
              </MenuItemLeft>
              <span>⌘Z</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { redo(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={redoIcon} label="Redo" />
                <span>Redo</span>
              </MenuItemLeft>
              <span>⇧⌘Z</span>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { onImportJson(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={importIcon} label="Import JSON" />
                <span>Import JSON</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportJson(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Export JSON" />
                <span>Export JSON</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportPng(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Export PNG" />
                <span>Export PNG</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportSvg(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Export SVG" />
                <span>Export SVG</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { onReset(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={refreshIcon} label="Reset view" />
                <span>Reset view</span>
              </MenuItemLeft>
            </MenuItem>
            {workspaceKind === 'blueprint' && (
              <>
                <MenuDivider />
                <MenuItem type="button" onClick={() => { onBackToProject(); setIsMenuOpen(false); }}>
                  <MenuItemLeft>
                    <MenuItemIcon src={backIcon} label="Back to project" />
                    <span>Back to project</span>
                  </MenuItemLeft>
                </MenuItem>
              </>
            )}
          </MenuPopover>
        )}
      </Brand>

      <TabBar>
        <TabButton type="button" $active={activeTab === 'layers'} onClick={() => setActiveTab('layers')}>
          Layers
        </TabButton>
        <TabButton type="button" $active={activeTab === 'assets'} onClick={() => setActiveTab('assets')}>
          Assets
        </TabButton>
      </TabBar>

      <SidebarBody>
        {activeTab === 'layers' && (
          <Section>
            <SectionHeader>
              <SectionTitle>Layers</SectionTitle>
              <SmallButton type="button" title="New area" aria-label="New area" onClick={onCreateSection}>
                <SmallButtonIcon src={frameIcon} label="New area" />
              </SmallButton>
            </SectionHeader>
            <LayerTree>
              {layerTree.roots.map((node) => renderLayerNode(node, 0, { value: 0 }))}
              {layerTree.rootInstances.map((instance) => {
                const asset = schema.assets.find((item) => item.id === instance.assetId);
                const entryIndex = visibleLayerEntries.findIndex((entry) => entry.id === instance.id);
                return (
                  <LayerRow key={instance.id} $selected={selection.kind === 'instance' && selection.ids.includes(instance.id)} onClick={(event) => selectLayerIds('instance', [instance.id], entryIndex, event)} onContextMenu={(event) => openLayerContextMenu('instance', instance.id, event)} onDoubleClick={() => onCenterLayer({ kind: 'instance', id: instance.id })}>
                    <span>{asset?.name ?? 'Instance'}</span>
                    <LayerMeta>{Math.round(instance.position.x)}, {Math.round(instance.position.y)}</LayerMeta>
                  </LayerRow>
                );
              })}
              {layerTree.rootWires.map((wire) => (
                (() => {
                  const entryIndex = visibleLayerEntries.findIndex((entry) => entry.id === wire.id);
                  return (
                    <LayerRow key={wire.id} $selected={selection.kind === 'wire' && selection.ids.includes(wire.id)} onClick={(event) => selectLayerIds('wire', [wire.id], entryIndex, event)} onContextMenu={(event) => openLayerContextMenu('wire', wire.id, event)} onDoubleClick={() => onCenterLayer({ kind: 'wire', id: wire.id })}>
                      <span>{formatWireTitle(wire, getWireLengthCentimeters(schema, wire))}</span>
                      <LayerMeta>{Math.round(getWireLengthCentimeters(schema, wire))} см</LayerMeta>
                    </LayerRow>
                  );
                })()
              ))}
            </LayerTree>
          </Section>
        )}

        {activeTab === 'assets' && (
          <Section>
            <SectionHeader>
              <SectionTitle>Assets</SectionTitle>
              <SmallButton type="button" title="New asset" aria-label="New asset" onClick={onCreateAsset}>
                <SmallButtonIcon src={plusIcon} label="New asset" />
              </SmallButton>
            </SectionHeader>
            <GroupSection>
              <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('base')}>
                <GroupHeader>
                  <GroupTitle style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <LayerCaret $collapsed={collapsedAssetGroups.base}>▾</LayerCaret>
                    Базовые
                  </GroupTitle>
                  <GroupCount>{groupedAssets.base.length}</GroupCount>
                </GroupHeader>
              </GroupHeaderButton>
              {!collapsedAssetGroups.base && (
                <CardList>
                {groupedAssets.base.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    draggable
                    role="button"
                    tabIndex={0}
                    $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                    onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                    onContextMenu={(event) => openAssetContextMenu(asset.id, event)}
                    onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                    onDoubleClick={() => { if (asset.kind === 'blueprint' || asset.type === 'blueprint') { onOpenBlueprint(asset.id); } }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelection({ kind: 'asset', ids: [asset.id] });
                      }
                    }}
                  >
                    <AssetHeader>
                      <AssetName>{asset.name}</AssetName>
                      <AssetMeta>{(asset.group ?? (asset.kind ?? 'custom')).toString().toUpperCase()} · {asset.points.length} контактов</AssetMeta>
                    </AssetHeader>
                  </AssetCard>
                ))}
                </CardList>
              )}
            </GroupSection>

            <GroupSection>
              <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('custom')}>
                <GroupHeader>
                  <GroupTitle style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <LayerCaret $collapsed={collapsedAssetGroups.custom}>▾</LayerCaret>
                    Пользовательские
                  </GroupTitle>
                  <GroupCount>{groupedAssets.custom.length}</GroupCount>
                </GroupHeader>
              </GroupHeaderButton>
              {!collapsedAssetGroups.custom && (
                <CardList>
                {groupedAssets.custom.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    draggable
                    role="button"
                    tabIndex={0}
                    $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                    onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                    onContextMenu={(event) => openAssetContextMenu(asset.id, event)}
                    onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                    onDoubleClick={() => onEditAsset(asset.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelection({ kind: 'asset', ids: [asset.id] });
                      }
                    }}
                  >
                    <SmallButton
                      type="button"
                      title="Edit asset"
                      aria-label="Edit asset"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onEditAsset(asset.id);
                      }}
                      style={{ position: 'absolute', top: 8, right: 8 }}
                    >
                      <SmallButtonIcon src={editIcon} label="Edit asset" />
                    </SmallButton>
                    <AssetHeader>
                      <AssetName>{asset.name}</AssetName>
                      <AssetMeta>{(asset.group ?? (asset.kind ?? 'custom')).toString().toUpperCase()} · {asset.points.length} контактов</AssetMeta>
                    </AssetHeader>
                  </AssetCard>
                ))}
                </CardList>
              )}
            </GroupSection>

            <GroupSection>
              <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('blueprint')}>
                <GroupHeader>
                  <GroupTitle style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <LayerCaret $collapsed={collapsedAssetGroups.blueprint}>▾</LayerCaret>
                    Чертежи
                  </GroupTitle>
                  <GroupCount>{groupedAssets.blueprint.length}</GroupCount>
                </GroupHeader>
              </GroupHeaderButton>
              {!collapsedAssetGroups.blueprint && (
                <CardList>
                {groupedAssets.blueprint.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    draggable
                    role="button"
                    tabIndex={0}
                    $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                    onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                    onContextMenu={(event) => openAssetContextMenu(asset.id, event)}
                    onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                    onDoubleClick={() => { if (asset.kind === 'blueprint' || asset.type === 'blueprint') { onOpenBlueprint(asset.id); } }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelection({ kind: 'asset', ids: [asset.id] });
                      }
                    }}
                  >
                    <AssetHeader>
                      <AssetName>{asset.name}</AssetName>
                      <AssetMeta>{(asset.group ?? (asset.kind ?? 'custom')).toString().toUpperCase()} · {asset.points.length} контактов</AssetMeta>
                    </AssetHeader>
                  </AssetCard>
                ))}
                </CardList>
              )}
            </GroupSection>
          </Section>
        )}
      </SidebarBody>
      {contextMenu && (
        <ContextMenu style={{ left: contextMenu.x, top: contextMenu.y }} onMouseDown={(event) => event.stopPropagation()}>
          {contextMenu.kind === 'asset' && (
            <>
              <ContextMenuButton type="button" onClick={() => { useAppStore.getState().setSelection({ kind: 'asset', ids: [contextMenu.id] }); onEditAsset(contextMenu.id); setContextMenu(null); }}>
                <ContextMenuButtonLeft><ContextMenuButtonIcon src={editIcon} label="Редактировать" /><span>Редактировать</span></ContextMenuButtonLeft>
              </ContextMenuButton>
              <ContextMenuButton type="button" onClick={() => { useAppStore.getState().setSelection({ kind: 'asset', ids: [contextMenu.id] }); useAppStore.getState().duplicateSelected(); setContextMenu(null); }}>
                <ContextMenuButtonLeft><ContextMenuButtonIcon src={copyIcon} label="Дублировать" /><span>Дублировать</span></ContextMenuButtonLeft>
              </ContextMenuButton>
              <ContextMenuDivider />
              <ContextMenuButton type="button" onClick={() => { useAppStore.getState().deleteAsset(contextMenu.id); setContextMenu(null); }}>
                <ContextMenuButtonLeft><ContextMenuButtonIcon src={trashIcon} label="Удалить" /><span>Удалить</span></ContextMenuButtonLeft>
              </ContextMenuButton>
            </>
          )}
          {contextMenu.kind === 'layer' && (
            <>
              <ContextMenuButton type="button" onClick={() => { if (contextMenu.layerKind) { useAppStore.getState().setSelection({ kind: contextMenu.layerKind, ids: [contextMenu.id] }); useAppStore.getState().duplicateSelected(); } setContextMenu(null); }}>
                <ContextMenuButtonLeft><ContextMenuButtonIcon src={copyIcon} label="Дублировать" /><span>Дублировать</span></ContextMenuButtonLeft>
              </ContextMenuButton>
              <ContextMenuDivider />
              <ContextMenuButton type="button" onClick={() => { if (contextMenu.layerKind) { useAppStore.getState().setSelection({ kind: contextMenu.layerKind, ids: [contextMenu.id] }); useAppStore.getState().deleteSelected(); } setContextMenu(null); }}>
                <ContextMenuButtonLeft><ContextMenuButtonIcon src={trashIcon} label="Удалить" /><span>Удалить</span></ContextMenuButtonLeft>
              </ContextMenuButton>
            </>
          )}
        </ContextMenu>
      )}
    </Panel>
  );
};
