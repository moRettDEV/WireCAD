import { useEffect, useMemo, useState, useRef, type MouseEvent, type ReactElement } from 'react';
import styled from 'styled-components';
import type { SchemaState, Wire } from '../domain/types';
import type { PortDraft, PortWireDraft } from './customComponentEditor/utils';
import { useAppStore } from '../state/appStore';
import { getWireLengthCentimeters, resolveWirePoints } from '../shared/wireGeometry';
import { Icon } from './Icon';
import menuIcon from './icons/20px/outline/facilities/menu-20.svg';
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
import folderIcon from './icons/20px/outline/facilities/folder-20.svg';
import curveIcon from './icons/20px/outline/facilities/curve.svg';
import stackIcon from './icons/20px/outline/facilities/stack.svg';

interface ToggleButtonProps {
  $active?: boolean;
  $selected?: boolean;
}

const CreateCustomButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
  flex-shrink: 0;
  margin-right: 4px;
  transition: background 0.15s, color 0.15s;

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.85);
  }

  &:active {
    background: rgba(255, 255, 255, 0.12);
  }
`;

const Panel = styled.div`
  width: 300px;
  min-width: 300px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  background: linear-gradient(180deg, #1b1e25, #171a21);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  color: #eef2f7;
  box-shadow: inset -1px 0 0 rgba(255, 255, 255, 0.02);
`;

const Brand = styled.div`
  position: relative;
  padding: 14px 16px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.018), rgba(255, 255, 255, 0));
`;

const WorkspacePicker = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  padding: 0;
  text-align: left;
`;

const BrandRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
`;

const BrandTitle = styled.div`
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0;
  color: #f5f7fb;
  line-height: 1.15;
`;

const BrandSubtitle = styled.div`
  color: #979dab;
  font-size: 11px;
  line-height: 1.3;
`;

const MenuButton = styled.button`
  width: 30px;
  height: 30px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.04);
  background: rgba(255, 255, 255, 0.03);
  color: #dfe5ee;
  font-size: 16px;
  line-height: 1;
  transition: background 120ms ease, border-color 120ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.055);
    border-color: rgba(255, 255, 255, 0.06);
  }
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
  display: inline-grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 0;
`;

const TabBarRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  padding: 8px 16px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  background: rgba(0, 0, 0, 0.04);
`;

const TabButton = styled.button<ToggleButtonProps>`
  border: 1px solid ${({ $active }) => ($active ? 'rgba(255,255,255,0.035)' : 'transparent')};
  background: ${({ $active }) => ($active ? 'rgba(255, 255, 255, 0.07)' : 'transparent')};
  color: ${({ $active }) => ($active ? '#ffffff' : '#a9b0bc')};
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;

  &:hover {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.045);
  }
`;

const SidebarBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0 0 10px;

  &::-webkit-scrollbar {
    width: 10px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    border: 2px solid transparent;
    background-clip: padding-box;
  }
`;

const Section = styled.section`
  padding: 0;
`;

const TreeSection = styled.section`
  margin: 0;
  padding: 0;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
`;

const TreeSectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px 8px;
`;

const TreeSectionTitle = styled.h3`
  margin: 0;
  color: #e7ecf3;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
`;

const TreePanelBody = styled.div`
  padding: 0 0 6px;
`;

const SectionHeadTitle = styled.h3`
  margin: 0;
  color: #f1f3f7;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
`;

const SectionHeadMeta = styled.span`
  color: #8d94a2;
  font-size: 10px;
`;

const SmallButton = styled.button`
  border: 1px solid rgba(255, 255, 255, 0.04);
  background: rgba(255, 255, 255, 0.03);
  color: #e5ebf5;
  border-radius: 8px;
  padding: 6px 8px;
  min-width: 32px;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background 120ms ease, border-color 120ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.06);
  }
`;

const SmallButtonIcon = styled(Icon)`
  width: 14px;
  height: 14px;
`;

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0;
`;

const GroupTitle = styled.h3`
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #969eac;
`;

const GroupCount = styled.span`
  color: #848c9a;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.025);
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

const LayerRow = styled.button<ToggleButtonProps>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  max-width: 100%;
  overflow: hidden;
  min-height: 32px;
  padding: 5px 16px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(151, 171, 255, 0.16)' : 'transparent')};
  border-radius: 0;
  background: ${({ $selected }) => ($selected ? 'rgba(104, 126, 255, 0.11)' : 'transparent')};
  color: #e5ebf3;
  text-align: left;
  transition: background 120ms ease, border-color 120ms ease;

  &:hover {
    background: ${({ $selected }) => ($selected ? 'rgba(104, 126, 255, 0.14)' : 'rgba(255, 255, 255, 0.03)')};
  }
`;

const LayerMeta = styled.span`
  color: #7f8796;
  font-size: 10px;
  white-space: nowrap;
`;

const LayerTree = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
`;

const LayerGroup = styled.div`
  display: grid;
  gap: 0;
`;

const LayerGroupToggle = styled.div<ToggleButtonProps>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  max-width: 100%;
  overflow: hidden;
  min-height: 32px;
  padding: 5px 16px;
  border: 1px solid ${({ $selected }) => ($selected ? 'rgba(151, 171, 255, 0.16)' : 'transparent')};
  border-radius: 0;
  background: ${({ $selected }) => ($selected ? 'rgba(104, 126, 255, 0.11)' : 'transparent')};
  color: #e5ebf3;
  text-align: left;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;

  &:hover {
    background: ${({ $selected }) => ($selected ? 'rgba(104, 126, 255, 0.14)' : 'rgba(255, 255, 255, 0.03)')};
  }
`;

const LayerToggleLeft = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`;

const TreeLeading = styled.span<{ $depth?: number }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-left: ${({ $depth = 0 }) => 2 + $depth * 12}px;
`;

const TreeToggleButton = styled.button`
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: #99a1ae;
`;

const TreeSpacer = styled.span`
  width: 14px;
  height: 14px;
  display: inline-flex;
  flex: 0 0 14px;
`;

const TreeTypeIcon = styled(Icon)`
  width: 14px;
  height: 14px;
  opacity: 0.78;
`;

const TreeRowMain = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`;

const LayerCaret = styled.span<{ $collapsed: boolean }>`
  display: inline-flex;
  width: 16px;
  align-items: center;
  justify-content: center;
  color: #98a0ad;
  font-size: 10px;
  transform: rotate(${({ $collapsed }) => ($collapsed ? '-90deg' : '0deg')});
  transition: transform 120ms ease;
`;

const LayerChildren = styled.div`
  display: grid;
  gap: 0;
  margin-left: 0;
  padding-left: 0;
  border-left: 0;
`;

const LayerChildRow = styled(LayerRow)`
  padding-left: 16px;
`;

const LayerEmptyState = styled.div`
  color: #8b93a1;
  font-size: 11px;
  padding: 10px 16px 8px 28px;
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

const HeaderActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`;

const GroupTitleRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`;

const AssetEditButton = styled(SmallButton)`
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease;

  ${LayerRow}:hover &,
  ${LayerRow}[data-selected='true'] & {
    opacity: 1;
    pointer-events: auto;
  }
`;

const TreeTitle = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 1.2;
  color: #e3e8f0;
`;

const TreeMetaColumn = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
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
  activeEditorAssetId?: string | null;
  activeEditorTabMode?: 'create' | 'edit' | null;
  activeEditorDraft?: PortDraft[] | null;
  activeEditorWireDraft?: PortWireDraft[] | null;
  activeEditorSelectedWireId?: string | null;
  onSelectEditorWire?: (wireId: string | null) => void;
  // options: { kind?: 'base' | 'custom' | 'blueprint' }
  onCreateAsset?: (options?: { kind?: 'base' | 'custom' | 'blueprint' }) => void;
  onEditAsset?: (assetId: string) => void;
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
  activeEditorAssetId,
  activeEditorTabMode,
  activeEditorDraft,
  activeEditorWireDraft,
  activeEditorSelectedWireId,
  onSelectEditorWire,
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

  const editorAsset = activeEditorAssetId ? assets.find((a) => a.id === activeEditorAssetId) ?? null : null;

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
          <TreeLeading $depth={depth}>
            <TreeToggleButton type="button" aria-label={isCollapsed ? 'Развернуть секцию' : 'Свернуть секцию'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleSectionCollapsed(node.section.id); }}>
              <LayerCaret $collapsed={isCollapsed}>▾</LayerCaret>
            </TreeToggleButton>
            <TreeRowMain>
              <TreeTypeIcon src={folderIcon} label="Section" />
              <TreeTitle>{node.section.name}</TreeTitle>
            </TreeRowMain>
          </TreeLeading>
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
                  <TreeLeading $depth={depth + 1}>
                    <TreeSpacer />
                    <TreeRowMain>
                      <TreeTypeIcon src={stackIcon} label="Instance" />
                      <TreeTitle>{asset?.name ?? 'Instance'}</TreeTitle>
                    </TreeRowMain>
                  </TreeLeading>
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
                  <TreeLeading $depth={depth + 1}>
                    <TreeSpacer />
                    <TreeRowMain>
                      <TreeTypeIcon src={curveIcon} label="Wire" />
                      <TreeTitle>{formatWireTitle(wire, getWireLengthCentimeters(schema, wire))}</TreeTitle>
                    </TreeRowMain>
                  </TreeLeading>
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
          <WorkspacePicker type="button" aria-label="Выбрать рабочее пространство">
            <BrandTitle>{projectName}</BrandTitle>
            <BrandSubtitle>{workspaceLabel}</BrandSubtitle>
          </WorkspacePicker>
          <MenuButton type="button" aria-label="Дополнительные действия" onClick={() => setIsMenuOpen((value) => !value)}>
            <Icon src={menuIcon} label="Дополнительные действия" />
          </MenuButton>
        </BrandRow>
        {isMenuOpen && (
          <MenuPopover>
            <MenuItem type="button" onClick={() => { setEditorMode(editorMode === 'edit' ? 'view' : 'edit'); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={backIcon} label="Режим просмотра" />
                <span>Режим просмотра</span>
              </MenuItemLeft>
              <span>{editorMode === 'edit' ? 'Выкл' : 'Вкл'}</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { toggleGrid(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={gridIcon} label="Сетка" />
                <span>Сетка</span>
              </MenuItemLeft>
              <span>G</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { toggleSnapToGrid(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={pinIcon} label="Привязка" />
                <span>Привязка</span>
              </MenuItemLeft>
              <span>S</span>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { undo(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={undoIcon} label="Отменить" />
                <span>Отменить</span>
              </MenuItemLeft>
              <span>⌘Z</span>
            </MenuItem>
            <MenuItem type="button" onClick={() => { redo(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={redoIcon} label="Повторить" />
                <span>Повторить</span>
              </MenuItemLeft>
              <span>⇧⌘Z</span>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { onImportJson(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={importIcon} label="Импорт JSON" />
                <span>Импорт JSON</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportJson(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Экспорт JSON" />
                <span>Экспорт JSON</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportPng(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Экспорт PNG" />
                <span>Экспорт PNG</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuItem type="button" onClick={() => { onExportSvg(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={exportIcon} label="Экспорт SVG" />
                <span>Экспорт SVG</span>
              </MenuItemLeft>
            </MenuItem>
            <MenuDivider />
            <MenuItem type="button" onClick={() => { onReset(); setIsMenuOpen(false); }}>
              <MenuItemLeft>
                <MenuItemIcon src={refreshIcon} label="Сбросить вид" />
                <span>Сбросить вид</span>
              </MenuItemLeft>
            </MenuItem>
            {workspaceKind === 'blueprint' && (
              <>
                <MenuDivider />
                <MenuItem type="button" onClick={() => { onBackToProject(); setIsMenuOpen(false); }}>
                  <MenuItemLeft>
                    <MenuItemIcon src={backIcon} label="Назад к проекту" />
                    <span>Назад к проекту</span>
                  </MenuItemLeft>
                </MenuItem>
              </>
            )}
          </MenuPopover>
        )}
      </Brand>

      <TabBarRow>
        <TabBar>
          <TabButton type="button" $active={activeTab === 'layers'} onClick={() => setActiveTab('layers')}>
            Слои
          </TabButton>
          <TabButton type="button" $active={activeTab === 'assets'} onClick={() => setActiveTab('assets')}>
            Ассеты
          </TabButton>
        </TabBar>
      </TabBarRow>

      <SidebarBody>
        {activeTab === 'layers' && (
          <TreeSection>
            <TreeSectionHeader>
              <TreeSectionTitle>Слои</TreeSectionTitle>
              <SectionHeadMeta>{visibleLayerEntries.length}</SectionHeadMeta>
            </TreeSectionHeader>
            <TreePanelBody>
            {/* If an editor tab is active and it provided an asset id, show component-local layers */}
            {activeEditorTabMode && activeEditorDraft ? (
              <LayerTree>
                {activeEditorDraft.map((p: PortDraft) => (
                  <LayerRow key={p.id} $selected={false} onClick={() => {}} onContextMenu={(event) => setContextMenu({ kind: 'layer', id: p.id, layerKind: 'asset', x: event.clientX, y: event.clientY })}>
                    <TreeLeading $depth={0}>
                      <TreeSpacer />
                      <TreeRowMain>
                        <TreeTypeIcon src={pinIcon} label="Point" />
                        <TreeTitle>{p.label ?? p.id}</TreeTitle>
                      </TreeRowMain>
                    </TreeLeading>
                    <LayerMeta>{Math.round(p.x)}, {Math.round(p.y)}</LayerMeta>
                  </LayerRow>
                ))}
                {activeEditorDraft.length === 0 && <LayerEmptyState>Точек нет</LayerEmptyState>}
                {(activeEditorWireDraft ?? []).map((wire) => (
                  <LayerRow key={wire.id} $selected={activeEditorSelectedWireId === wire.id} onClick={() => onSelectEditorWire?.(wire.id)}>
                    <TreeLeading $depth={0}>
                      <TreeSpacer />
                      <TreeRowMain>
                        <TreeTypeIcon src={curveIcon} label="Wire" />
                        <TreeTitle>{wire.label.trim() || 'Провод компонента'}</TreeTitle>
                      </TreeRowMain>
                    </TreeLeading>
                    <LayerMeta>{wire.colorMode === 'dual' ? '2 цвета' : '1 цвет'}</LayerMeta>
                  </LayerRow>
                ))}
                {(activeEditorWireDraft ?? []).length === 0 && <LayerEmptyState>Проводов нет</LayerEmptyState>}
              </LayerTree>
            ) : editorAsset ? (
              <LayerTree>
                {editorAsset.points.map((p) => (
                  <LayerRow key={p.id} $selected={false} onClick={() => setSelection({ kind: 'asset', ids: [editorAsset.id] })} onContextMenu={(event) => openAssetContextMenu(editorAsset.id, event)}>
                    <TreeLeading $depth={0}>
                      <TreeSpacer />
                      <TreeRowMain>
                        <TreeTypeIcon src={pinIcon} label="Point" />
                        <TreeTitle>{p.label ?? p.id}</TreeTitle>
                      </TreeRowMain>
                    </TreeLeading>
                    <LayerMeta>{Math.round(p.position.x)}, {Math.round(p.position.y)}</LayerMeta>
                  </LayerRow>
                ))}
                {editorAsset.points.length === 0 && <LayerEmptyState>Точек нет</LayerEmptyState>}
              </LayerTree>
            ) : (
              <LayerTree>
                {layerTree.roots.map((node) => renderLayerNode(node, 0, { value: 0 }))}
                {layerTree.rootInstances.map((instance) => {
                  const asset = schema.assets.find((item) => item.id === instance.assetId);
                  const entryIndex = visibleLayerEntries.findIndex((entry) => entry.id === instance.id);
                  return (
                    <LayerRow key={instance.id} $selected={selection.kind === 'instance' && selection.ids.includes(instance.id)} onClick={(event) => selectLayerIds('instance', [instance.id], entryIndex, event)} onContextMenu={(event) => openLayerContextMenu('instance', instance.id, event)} onDoubleClick={() => onCenterLayer({ kind: 'instance', id: instance.id })}>
                      <TreeLeading $depth={0}>
                        <TreeSpacer />
                        <TreeRowMain>
                          <TreeTypeIcon src={stackIcon} label="Instance" />
                          <TreeTitle>{asset?.name ?? 'Instance'}</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{Math.round(instance.position.x)}, {Math.round(instance.position.y)}</LayerMeta>
                    </LayerRow>
                  );
                })}
                {layerTree.rootWires.map((wire) => (
                  (() => {
                    const entryIndex = visibleLayerEntries.findIndex((entry) => entry.id === wire.id);
                    return (
                      <LayerRow key={wire.id} $selected={selection.kind === 'wire' && selection.ids.includes(wire.id)} onClick={(event) => selectLayerIds('wire', [wire.id], entryIndex, event)} onContextMenu={(event) => openLayerContextMenu('wire', wire.id, event)} onDoubleClick={() => onCenterLayer({ kind: 'wire', id: wire.id })}>
                        <TreeLeading $depth={0}>
                          <TreeSpacer />
                          <TreeRowMain>
                            <TreeTypeIcon src={curveIcon} label="Wire" />
                            <TreeTitle>{formatWireTitle(wire, getWireLengthCentimeters(schema, wire))}</TreeTitle>
                          </TreeRowMain>
                        </TreeLeading>
                        <LayerMeta>{Math.round(getWireLengthCentimeters(schema, wire))} см</LayerMeta>
                      </LayerRow>
                    );
                  })()
                ))}
              </LayerTree>
            )}
            </TreePanelBody>
          </TreeSection>
        )}

        {activeTab === 'assets' && (
          <TreeSection>
            <TreeSectionHeader>
              <TreeSectionTitle>Assets</TreeSectionTitle>
              <SectionHeadMeta>{assets.length}</SectionHeadMeta>
            </TreeSectionHeader>
            <TreePanelBody>
              <LayerTree>
                <LayerGroup>
                  <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('base')}>
                    <LayerGroupToggle $selected={false}>
                      <TreeLeading $depth={0}>
                        <TreeToggleButton type="button" aria-label={collapsedAssetGroups.base ? 'Развернуть группу' : 'Свернуть группу'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleAssetGroupCollapsed('base'); }}>
                          <LayerCaret $collapsed={collapsedAssetGroups.base}>▾</LayerCaret>
                        </TreeToggleButton>
                        <TreeRowMain>
                          <TreeTypeIcon src={folderIcon} label="Базовые ассеты" />
                          <TreeTitle>Базовые</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{groupedAssets.base.length}</LayerMeta>
                    </LayerGroupToggle>
                  </GroupHeaderButton>
                  {!collapsedAssetGroups.base && groupedAssets.base.map((asset) => (
                    <LayerRow
                      key={asset.id}
                      data-selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      draggable
                      role="button"
                      tabIndex={0}
                      $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                      onContextMenu={(event: MouseEvent<HTMLElement>) => openAssetContextMenu(asset.id, event)}
                      onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                      onDoubleClick={() => { if (asset.kind === 'blueprint' || asset.type === 'blueprint') { onOpenBlueprint(asset.id); } }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelection({ kind: 'asset', ids: [asset.id] });
                        }
                      }}
                    >
                      <TreeLeading $depth={1}>
                        <TreeSpacer />
                        <TreeRowMain>
                          <TreeTypeIcon src={stackIcon} label="Asset" />
                          <TreeTitle>{asset.name}</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{asset.points.length} контактов</LayerMeta>
                    </LayerRow>
                  ))}
                </LayerGroup>

                <LayerGroup>
                  <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('custom')}>
                    <LayerGroupToggle $selected={false}>
                      <TreeLeading $depth={0}>
                        <TreeToggleButton type="button" aria-label={collapsedAssetGroups.custom ? 'Развернуть группу' : 'Свернуть группу'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleAssetGroupCollapsed('custom'); }}>
                          <LayerCaret $collapsed={collapsedAssetGroups.custom}>▾</LayerCaret>
                        </TreeToggleButton>
                        <TreeRowMain>
                          <TreeTypeIcon src={folderIcon} label="Пользовательские ассеты" />
                          <TreeTitle>Пользовательские</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{groupedAssets.custom.length}</LayerMeta>
                      <CreateCustomButton
                        type="button"
                        title="Создать пользовательский компонент"
                        aria-label="Создать пользовательский компонент"
                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); onCreateAsset?.({ kind: 'custom' }); }}
                      >+</CreateCustomButton>
                    </LayerGroupToggle>
                  </GroupHeaderButton>
                  {!collapsedAssetGroups.custom && groupedAssets.custom.map((asset) => (
                    <LayerRow
                      key={asset.id}
                      data-selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      draggable
                      role="button"
                      tabIndex={0}
                      $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                      onContextMenu={(event: MouseEvent<HTMLElement>) => openAssetContextMenu(asset.id, event)}
                      onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                      onDoubleClick={() => onEditAsset?.(asset.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelection({ kind: 'asset', ids: [asset.id] });
                        }
                      }}
                    >
                      <TreeLeading $depth={1}>
                        <TreeSpacer />
                        <TreeRowMain>
                          <TreeTypeIcon src={stackIcon} label="Asset" />
                          <TreeTitle>{asset.name}</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <TreeMetaColumn>
                        <LayerMeta>{asset.points.length} контактов</LayerMeta>
                        <AssetEditButton
                          type="button"
                          title="Редактировать ассет"
                          aria-label="Редактировать ассет"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            onEditAsset?.(asset.id);
                          }}
                        >
                          <SmallButtonIcon src={editIcon} label="Редактировать ассет" />
                        </AssetEditButton>
                      </TreeMetaColumn>
                    </LayerRow>
                  ))}
                </LayerGroup>

                <LayerGroup>
                  <GroupHeaderButton type="button" onClick={() => toggleAssetGroupCollapsed('blueprint')}>
                    <LayerGroupToggle $selected={false}>
                      <TreeLeading $depth={0}>
                        <TreeToggleButton type="button" aria-label={collapsedAssetGroups.blueprint ? 'Развернуть группу' : 'Свернуть группу'} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleAssetGroupCollapsed('blueprint'); }}>
                          <LayerCaret $collapsed={collapsedAssetGroups.blueprint}>▾</LayerCaret>
                        </TreeToggleButton>
                        <TreeRowMain>
                          <TreeTypeIcon src={folderIcon} label="Ассеты чертежей" />
                          <TreeTitle>Чертежи</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{groupedAssets.blueprint.length}</LayerMeta>
                    </LayerGroupToggle>
                  </GroupHeaderButton>
                  {!collapsedAssetGroups.blueprint && groupedAssets.blueprint.map((asset) => (
                    <LayerRow
                      key={asset.id}
                      data-selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      draggable
                      role="button"
                      tabIndex={0}
                      $selected={selection.kind === 'asset' && selection.ids.includes(asset.id)}
                      onClick={() => setSelection({ kind: 'asset', ids: [asset.id] })}
                      onContextMenu={(event: MouseEvent<HTMLElement>) => openAssetContextMenu(asset.id, event)}
                      onDragStart={(event) => { event.dataTransfer.setData('application/x-wirecad-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }}
                      onDoubleClick={() => { if (asset.kind === 'blueprint' || asset.type === 'blueprint') { onOpenBlueprint(asset.id); } }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelection({ kind: 'asset', ids: [asset.id] });
                        }
                      }}
                    >
                      <TreeLeading $depth={1}>
                        <TreeSpacer />
                        <TreeRowMain>
                          <TreeTypeIcon src={stackIcon} label="Blueprint asset" />
                          <TreeTitle>{asset.name}</TreeTitle>
                        </TreeRowMain>
                      </TreeLeading>
                      <LayerMeta>{asset.points.length} контактов</LayerMeta>
                    </LayerRow>
                  ))}
                </LayerGroup>
              </LayerTree>
            </TreePanelBody>
          </TreeSection>
        )}
      </SidebarBody>
      {contextMenu && (
        <ContextMenu style={{ left: contextMenu.x, top: contextMenu.y }} onMouseDown={(event) => event.stopPropagation()}>
          {contextMenu.kind === 'asset' && (
            <>
              <ContextMenuButton type="button" onClick={() => { useAppStore.getState().setSelection({ kind: 'asset', ids: [contextMenu.id] }); onEditAsset?.(contextMenu.id); setContextMenu(null); }}>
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
