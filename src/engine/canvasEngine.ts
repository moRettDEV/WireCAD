import { getAssetByInstance, getInstanceBounds } from './canvasHitTest';
import { exportSchemaToSvg } from './canvasExport';
import { useAppStore } from '../state/appStore';
import type { Asset, Instance, InteractionState, SchemaState, SelectionState, WirePoint, XY } from '../domain/types';
import { distance } from '../shared/math';
import { getWireMidpoint, resolveWirePoints } from '../shared/wireGeometry';
import type { SimulationResult } from '../core/graph/types';

interface CanvasEngineOptions {
  canvas: HTMLCanvasElement;
}

const gridSize = 20;

export class CanvasEngine {
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private resizeObserver: ResizeObserver;
  private animationFrameId: number | null = null;

  public constructor(options: CanvasEngineOptions) {
    const context = options.canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is unavailable');
    }

    this.canvas = options.canvas;
    this.context = context;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();
  }

  public destroy(): void {
    this.resizeObserver.disconnect();
    if (this.animationFrameId !== null) {
      window.cancelAnimationFrame(this.animationFrameId);
    }
  }

  public start(): void {
    const draw = (): void => {
      this.render();
      this.animationFrameId = window.requestAnimationFrame(draw);
    };

    draw();
  }

  public getCanvasRect(): DOMRect {
    return this.canvas.getBoundingClientRect();
  }

  public screenToWorld(point: XY): XY {
    const rect = this.canvas.getBoundingClientRect();
    const canvasState = useAppStore.getState().canvas;
    return { x: (point.x - rect.left - canvasState.offset.x) / canvasState.zoom, y: (point.y - rect.top - canvasState.offset.y) / canvasState.zoom };
  }

  public worldToScreen(point: XY): XY {
    const rect = this.canvas.getBoundingClientRect();
    const canvasState = useAppStore.getState().canvas;
    return { x: rect.left + point.x * canvasState.zoom + canvasState.offset.x, y: rect.top + point.y * canvasState.zoom + canvasState.offset.y };
  }

  public exportPng(): string {
    return this.canvas.toDataURL('image/png');
  }

  public exportSvg(): string {
    return exportSchemaToSvg(useAppStore.getState().schema);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    this.canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  private render(): void {
    const schema = useAppStore.getState().schema;
    const canvasState = useAppStore.getState().canvas;
    const selection = useAppStore.getState().selection;
    const interaction = useAppStore.getState().interaction;
    const simulation = useAppStore.getState().simulation;
    const tool = useAppStore.getState().tool;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const time = performance.now();

    this.context.save();
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.restore();

    this.context.save();
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.fillStyle = '#0f1115';
    this.context.fillRect(0, 0, width, height);
    this.drawGrid(width, height, canvasState.zoom, canvasState.offset, canvasState.gridVisible);
    this.context.save();
    this.context.translate(canvasState.offset.x, canvasState.offset.y);
    this.context.scale(canvasState.zoom, canvasState.zoom);
    this.drawSections(schema, selection, interaction);
    this.drawInstanceBodies(schema, selection, interaction.hoverInstanceId, canvasState.zoom, simulation);
    this.drawWires(schema, selection, interaction, time, simulation);
    this.drawWireHandles(schema, selection, interaction, simulation);
    this.drawInstancePorts(schema, selection, canvasState.zoom, simulation, tool === 'wire' || tool === 'select');
    this.drawSectionDraft(interaction);
    this.drawSelectionOverlay(interaction);
    this.context.restore();
    this.context.restore();
  }

  private drawGrid(width: number, height: number, zoom: number, offset: XY, gridVisible: boolean): void {
    if (!gridVisible || zoom < 0.35) {
      return;
    }

    const scaledGrid = gridSize * zoom;
    const startX = ((offset.x % scaledGrid) + scaledGrid) % scaledGrid;
    const startY = ((offset.y % scaledGrid) + scaledGrid) % scaledGrid;
    this.context.save();
    this.context.strokeStyle = 'rgba(255,255,255,0.06)';
    this.context.lineWidth = 1;
    for (let x = startX; x <= width; x += scaledGrid) {
      this.context.beginPath();
      this.context.moveTo(x, 0);
      this.context.lineTo(x, height);
      this.context.stroke();
    }
    for (let y = startY; y <= height; y += scaledGrid) {
      this.context.beginPath();
      this.context.moveTo(0, y);
      this.context.lineTo(width, y);
      this.context.stroke();
    }
    this.context.restore();
  }

  private drawSections(schema: SchemaState, selection: SelectionState, interaction: InteractionState): void {
    for (const section of schema.sections) {
      const selected = selection.kind === 'section' && selection.ids.includes(section.id);
      const hovered = interaction.hoverSectionId === section.id;
      this.context.save();
      this.context.strokeStyle = selected || hovered ? '#5b8cff' : '#3d4659';
      this.context.fillStyle = selected ? 'rgba(91, 140, 255, 0.08)' : hovered ? 'rgba(91, 140, 255, 0.05)' : 'rgba(91, 140, 255, 0.03)';
      this.context.lineWidth = selected || hovered ? 3 : 1.5;
      this.context.setLineDash([10, 6]);
      this.roundedRect(section.bounds.x, section.bounds.y, section.bounds.width, section.bounds.height, 12);
      this.context.fill();
      this.context.stroke();
      this.context.setLineDash([]);
      this.context.fillStyle = '#a7b1c2';
      this.context.font = '14px Inter, system-ui';
      this.context.fillText(section.name, section.bounds.x + 12, section.bounds.y + 20);
      this.drawSectionHandles(section.bounds, selected || hovered, interaction.hoverSectionId === section.id ? interaction.hoverSectionHandle : null);
      this.context.restore();
    }
  }

  private drawSectionDraft(interaction: InteractionState): void {
    if (interaction.mode !== 'section-draw' && interaction.mode !== 'section-resize') {
      return;
    }

    const start = interaction.sectionDraft.start ?? interaction.start;
    const current = interaction.sectionDraft.current ?? interaction.current;
    if (!start || !current) {
      return;
    }

    const x = Math.min(start.x, current.x);
    const y = Math.min(start.y, current.y);
    const width = Math.max(32, Math.abs(current.x - start.x));
    const height = Math.max(32, Math.abs(current.y - start.y));

    this.context.save();
    this.context.strokeStyle = '#5b8cff';
    this.context.fillStyle = 'rgba(91, 140, 255, 0.12)';
    this.context.lineWidth = 2;
    this.context.setLineDash([8, 6]);
    this.roundedRect(x, y, width, height, 12);
    this.context.fill();
    this.context.stroke();
    this.context.setLineDash([]);
    this.context.restore();
  }

  private drawSectionHandles(bounds: { x: number; y: number; width: number; height: number }, visible: boolean, hoveredHandle: string | null): void {
    if (!visible) {
      return;
    }

    const handles = [
      { key: 'nw', x: bounds.x, y: bounds.y },
      { key: 'n', x: bounds.x + bounds.width / 2, y: bounds.y },
      { key: 'ne', x: bounds.x + bounds.width, y: bounds.y },
      { key: 'e', x: bounds.x + bounds.width, y: bounds.y + bounds.height / 2 },
      { key: 'se', x: bounds.x + bounds.width, y: bounds.y + bounds.height },
      { key: 's', x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height },
      { key: 'sw', x: bounds.x, y: bounds.y + bounds.height },
      { key: 'w', x: bounds.x, y: bounds.y + bounds.height / 2 },
    ] as const;

    for (const handle of handles) {
      this.context.save();
      this.context.fillStyle = hoveredHandle === handle.key ? '#5b8cff' : '#dbe4ff';
      this.context.strokeStyle = '#0f1115';
      this.context.lineWidth = 2;
      this.context.shadowColor = 'rgba(91, 140, 255, 0.35)';
      this.context.shadowBlur = 6;
      this.roundedRect(handle.x - 4, handle.y - 4, 8, 8, 2);
      this.context.fill();
      this.context.stroke();
      this.context.restore();
    }
  }

  private drawWires(schema: SchemaState, selection: SelectionState, interaction: InteractionState, time: number, simulation: SimulationResult | null): void {
    for (const wire of schema.wires) {
      const selected = selection.kind === 'wire' && selection.ids.includes(wire.id);
      const hovered = interaction.hoverWireId === wire.id;
      const isActive = Boolean(simulation?.activeWireIds.includes(wire.id));
      const resolvedPath = resolveWirePoints(schema, wire);
      this.drawWirePath(resolvedPath, wire, selected, hovered, isActive, time);
      if (wire.label) {
        const midpoint = getWireMidpoint(schema, wire);
        if (midpoint) {
          this.context.save();
          this.context.fillStyle = '#dbe4ff';
          this.context.font = '12px Inter, system-ui';
          this.context.fillText(wire.label, midpoint.x + 6, midpoint.y - 6);
          this.context.restore();
        }
      }
    }

    if (interaction.wireDraft.length > 1) {
      this.drawWirePath(interaction.wireDraft, { colors: ['#5b8cff'], colorMode: 'single', thickness: 2 }, false, false, false, time);
    }
  }

  private drawWireHandles(schema: SchemaState, selection: SelectionState, interaction: { hoverWireId: string | null; hoverPointIndex: number | null; hoverSegmentIndex: number | null }, simulation: SimulationResult | null): void {
    for (const wire of schema.wires) {
      const isSelected = selection.kind === 'wire' && selection.ids.includes(wire.id);
      const isHovered = interaction.hoverWireId === wire.id;
      if (!isSelected && !isHovered) {
        continue;
      }

      const resolvedPath = resolveWirePoints(schema, wire);
      const hoverPointIndex = isHovered ? interaction.hoverPointIndex : null;
      const hoverSegmentIndex = isHovered ? interaction.hoverSegmentIndex : null;

      if (hoverPointIndex !== null && resolvedPath[hoverPointIndex]) {
        this.drawWirePointHandle(resolvedPath[hoverPointIndex], isSelected ? '#5b8cff' : '#8fb0ff');
      }

      if (hoverSegmentIndex !== null && resolvedPath[hoverSegmentIndex] && resolvedPath[hoverSegmentIndex + 1]) {
        this.drawWireSegmentHandle(resolvedPath[hoverSegmentIndex], resolvedPath[hoverSegmentIndex + 1], isSelected ? '#5b8cff' : '#8fb0ff');
      }

      if (isSelected && hoverPointIndex === null && hoverSegmentIndex === null) {
        for (let index = 1; index < resolvedPath.length - 1; index += 1) {
          this.drawWirePointHandle(resolvedPath[index], '#5b8cff');
        }
      }
    }
  }

  private drawWirePointHandle(point: XY, color: string): void {
    this.context.save();
    this.context.fillStyle = color;
    this.context.strokeStyle = '#0f1115';
    this.context.lineWidth = 2;
    this.context.shadowColor = 'rgba(91, 140, 255, 0.35)';
    this.context.shadowBlur = 8;
    this.roundedRect(point.x - 4, point.y - 4, 8, 8, 2);
    this.context.fill();
    this.context.stroke();
    this.context.restore();
  }

  private drawWireSegmentHandle(start: XY, end: XY, color: string): void {
    const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const horizontal = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
    this.context.save();
    this.context.strokeStyle = color;
    this.context.lineWidth = 3;
    this.context.lineCap = 'round';
    this.context.shadowColor = 'rgba(91, 140, 255, 0.45)';
    this.context.shadowBlur = 8;
    this.context.beginPath();
    if (horizontal) {
      this.context.moveTo(midpoint.x - 7, midpoint.y - 4);
      this.context.lineTo(midpoint.x - 7, midpoint.y + 4);
      this.context.moveTo(midpoint.x + 7, midpoint.y - 4);
      this.context.lineTo(midpoint.x + 7, midpoint.y + 4);
    } else {
      this.context.moveTo(midpoint.x - 4, midpoint.y - 7);
      this.context.lineTo(midpoint.x + 4, midpoint.y - 7);
      this.context.moveTo(midpoint.x - 4, midpoint.y + 7);
      this.context.lineTo(midpoint.x + 4, midpoint.y + 7);
    }
    this.context.stroke();
    this.context.restore();
  }

  private drawWirePath(points: XY[], wire: { colors: [string, string?]; colorMode: string; thickness: number }, selected: boolean, hovered: boolean, isActive: boolean, time: number): void {
    if (points.length < 2) {
      return;
    }

    if (wire.colorMode === 'dual' && wire.colors[1]) {
      const laneWidth = Math.max(1.25, wire.thickness * 0.5);
      const laneOffset = laneWidth / 2;
      const leftPath = this.buildOffsetPath(points, -laneOffset);
      const rightPath = this.buildOffsetPath(points, laneOffset);

      this.drawPathStroke(leftPath, wire.colors[0] ?? '#394153', selected ? laneWidth + 1.25 : laneWidth, selected || hovered);
      this.drawPathStroke(rightPath, wire.colors[1], selected ? laneWidth + 1.25 : laneWidth, selected || hovered);

      if (hovered) {
        this.context.save();
        this.context.lineJoin = 'round';
        this.context.lineCap = 'round';
        this.context.globalAlpha = 0.34;
        this.context.shadowColor = 'rgba(91, 140, 255, 0.65)';
        this.context.shadowBlur = 18;
        this.context.strokeStyle = '#8fb0ff';
        this.context.lineWidth = Math.max(8, wire.thickness + 7);
        this.strokeRoundedPath(points, 12);
        this.context.restore();
      }
    } else {
      if (hovered) {
        this.context.save();
        this.context.lineJoin = 'round';
        this.context.lineCap = 'round';
        this.context.globalAlpha = 0.28;
        this.context.shadowColor = 'rgba(91, 140, 255, 0.65)';
        this.context.shadowBlur = 18;
        this.context.strokeStyle = '#8fb0ff';
        this.context.lineWidth = Math.max(8, wire.thickness + 7);
        this.strokeRoundedPath(points, 12);
        this.context.restore();
      }

      this.drawPathStroke(points, selected ? '#5b8cff' : wire.colors[0] ?? '#394153', selected ? wire.thickness + 3 : hovered ? wire.thickness + 2 : wire.thickness, selected || hovered);
    }

    if (isActive) {
      this.context.save();
      this.context.lineJoin = 'round';
      this.context.lineCap = 'round';
      this.context.strokeStyle = '#5ae38a';
      this.context.lineWidth = Math.max(3, wire.thickness + 2);
      this.context.setLineDash([10, 10]);
      this.context.lineDashOffset = -(time / 18);
      this.strokeRoundedPath(points, 12);
      this.context.restore();
    }

    this.context.save();
    this.context.lineJoin = 'round';
    this.context.lineCap = 'round';
    this.context.globalAlpha = 0.16;
    this.context.strokeStyle = '#0f1115';
    this.context.lineWidth = wire.thickness + 1;
    this.strokeRoundedPath(points, 12);
    this.context.restore();
  }

  private drawPathStroke(points: XY[], color: string, width: number, selected: boolean): void {
    this.context.save();
    this.context.lineJoin = 'round';
    this.context.lineCap = 'round';
    this.context.globalAlpha = 1;
    this.context.strokeStyle = selected ? '#5b8cff' : color;
    this.context.lineWidth = width;
    this.strokeRoundedPath(points, 12);
    this.context.restore();
  }

  private buildOffsetPath(points: XY[], offset: number): XY[] {
    if (points.length < 2) {
      return points.map((point) => ({ x: point.x, y: point.y }));
    }

    const normals = points.map((point, index) => {
      const previous = points[Math.max(0, index - 1)];
      const next = points[Math.min(points.length - 1, index + 1)];
      const prevVector = { x: point.x - previous.x, y: point.y - previous.y };
      const nextVector = { x: next.x - point.x, y: next.y - point.y };
      const prevLength = Math.hypot(prevVector.x, prevVector.y) || 1;
      const nextLength = Math.hypot(nextVector.x, nextVector.y) || 1;
      const prevNormal = { x: -prevVector.y / prevLength, y: prevVector.x / prevLength };
      const nextNormal = { x: -nextVector.y / nextLength, y: nextVector.x / nextLength };
      const normal = {
        x: prevNormal.x + nextNormal.x,
        y: prevNormal.y + nextNormal.y,
      };
      const normalLength = Math.hypot(normal.x, normal.y);
      if (normalLength < 0.001) {
        return prevNormal;
      }

      return { x: normal.x / normalLength, y: normal.y / normalLength };
    });

    return points.map((point, index) => ({
      x: point.x + normals[index].x * offset,
      y: point.y + normals[index].y * offset,
    }));
  }

  private strokeRoundedPath(points: XY[], radius: number): void {
    if (points.length < 2) {
      return;
    }

    this.context.beginPath();
    this.context.moveTo(points[0].x, points[0].y);
    if (points.length === 2) {
      this.context.lineTo(points[1].x, points[1].y);
      this.context.stroke();
      return;
    }

    for (let index = 1; index < points.length - 1; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const next = points[index + 1];
      const incoming = distance(previous, current);
      const outgoing = distance(current, next);
      const cornerRadius = Math.min(radius, incoming / 2, outgoing / 2);
      if (cornerRadius <= 0.1) {
        this.context.lineTo(current.x, current.y);
        continue;
      }
      this.context.arcTo(current.x, current.y, next.x, next.y, cornerRadius);
    }

    const lastPoint = points[points.length - 1];
    this.context.lineTo(lastPoint.x, lastPoint.y);
    this.context.stroke();
  }

  private drawInstanceBodies(schema: SchemaState, selection: SelectionState, hoverInstanceId: string | null, zoom: number, simulation: SimulationResult | null): void {
    for (const instance of schema.instances) {
      const asset = getAssetByInstance(schema, instance);
      const bounds = getInstanceBounds(schema, instance);
      if (!asset || !bounds) {
        continue;
      }

      const selected = selection.kind === 'instance' && selection.ids.includes(instance.id);
      const hovered = hoverInstanceId === instance.id;
      const isBlueprint = asset.kind === 'blueprint' || asset.type === 'blueprint';
      const highlight = selected || hovered;
      this.context.save();
      if (highlight && isBlueprint) {
        this.context.shadowColor = hovered ? 'rgba(139, 92, 246, 0.36)' : 'rgba(91, 140, 255, 0.28)';
        this.context.shadowBlur = hovered ? 20 : 12;
      }
      this.context.fillStyle = selected ? '#1b2234' : hovered ? (isBlueprint ? '#1b1f2c' : '#1a1e26') : '#171a21';
      this.context.strokeStyle = selected ? '#5b8cff' : hovered ? (isBlueprint ? '#9f7bff' : '#5b8cff') : '#32394b';
      this.context.lineWidth = selected ? 3 : hovered ? 2.5 : 1.5;
      this.roundedRect(bounds.x, bounds.y, bounds.width, bounds.height, 12);
      this.context.fill();
      this.context.stroke();
      if (hovered) {
        this.context.save();
        this.context.globalAlpha = 0.16;
        this.context.fillStyle = isBlueprint ? '#8b5cf6' : '#5b8cff';
        this.roundedRect(bounds.x + 1, bounds.y + 1, bounds.width - 2, bounds.height - 2, 11);
        this.context.fill();
        this.context.restore();
      }
      this.context.fillStyle = '#e8ecf3';
      this.context.font = '600 14px Inter, system-ui';
      this.context.fillText(asset.name, bounds.x + 12, bounds.y + 22);
      if (zoom >= 0.95) {
        this.context.fillStyle = '#8d96a8';
        this.context.font = '12px Inter, system-ui';
        this.context.fillText(asset.description, bounds.x + 12, bounds.y + 40);
      }
      if (asset.type === 'switch') {
        this.drawSwitchState(instance, bounds);
      }
      if (asset.type === 'lamp') {
        this.drawLampGlow(instance, asset, bounds, simulation);
      }
      this.context.restore();
    }
  }

  private drawInstancePorts(schema: SchemaState, selection: SelectionState, zoom: number, simulation: SimulationResult | null, interactive: boolean): void {
    for (const instance of schema.instances) {
      const asset = getAssetByInstance(schema, instance);
      if (!asset || !getInstanceBounds(schema, instance)) {
        continue;
      }

      const selected = selection.kind === 'instance' && selection.ids.includes(instance.id);
      this.context.save();
      for (const assetPoint of asset.points) {
        const nodeId = `${instance.id}:${assetPoint.id}`;
        const nodeState = simulation?.nodes[nodeId] ?? null;
        const issueKind = simulation?.issues.find((issue) => issue.nodeIds.includes(nodeId))?.kind ?? null;
        this.drawPoint(instance, asset, assetPoint, selected, zoom, Boolean(nodeState?.signal.active), issueKind, interactive);
      }
      this.context.restore();
    }
  }

  private drawPoint(instance: Instance, asset: Asset, assetPoint: Asset['points'][number], selected: boolean, zoom: number, isActive: boolean, issueKind: 'conflict' | 'short_circuit' | null, interactive: boolean): void {
    const x = instance.position.x + assetPoint.position.x;
    const y = instance.position.y + assetPoint.position.y;
    const radius = interactive ? 5 : 4;
    const showLabel = zoom >= 1.15 || selected;
    const baseColor = interactive ? this.getPointColor(assetPoint.type, selected) : '#5a6475';
    const activeColor = '#57d39b';
    this.context.save();
    if (interactive && isActive) {
      this.context.shadowColor = 'rgba(87, 211, 155, 0.8)';
      this.context.shadowBlur = 10;
    }
    this.context.beginPath();
    this.context.globalAlpha = interactive ? 1 : 0.55;
    this.context.fillStyle = interactive && isActive ? activeColor : baseColor;
    this.context.arc(x, y, radius, 0, Math.PI * 2);
    this.context.fill();
    this.context.strokeStyle = '#0f1115';
    this.context.lineWidth = 2;
    this.context.stroke();
    this.context.shadowBlur = 0;
    if (interactive && isActive) {
      this.context.beginPath();
      this.context.strokeStyle = 'rgba(87, 211, 155, 0.55)';
      this.context.lineWidth = 2;
      this.context.arc(x, y, radius + 4, 0, Math.PI * 2);
      this.context.stroke();
    }
    if (interactive && issueKind) {
      this.context.beginPath();
      this.context.strokeStyle = issueKind === 'short_circuit' ? '#ff7b72' : '#ffb86c';
      this.context.lineWidth = 2;
      this.context.arc(x, y, radius + 4, 0, Math.PI * 2);
      this.context.stroke();
    }
    if (showLabel) {
      const label = assetPoint.label ?? assetPoint.type;
      this.context.font = '11px Inter, system-ui';
      const metrics = this.context.measureText(label);
      this.context.fillStyle = 'rgba(15, 17, 21, 0.88)';
      this.roundedRect(x + 10, y - 12, metrics.width + 12, 16, 8);
      this.context.fill();
      this.context.fillStyle = '#dbe4ff';
      this.context.fillText(label, x + 16, y);
    }
    this.context.restore();
  }

  private drawSwitchState(instance: Instance, bounds: { x: number; y: number; width: number; height: number }): void {
    const isOn = Boolean(instance.isOn);
    this.context.save();
    this.context.font = '700 11px Inter, system-ui';
    this.context.fillStyle = isOn ? 'rgba(87, 211, 155, 0.18)' : 'rgba(255, 255, 255, 0.08)';
    const label = isOn ? 'ON' : 'OFF';
    const metrics = this.context.measureText(label);
    const width = metrics.width + 16;
    this.roundedRect(bounds.x + bounds.width - width - 12, bounds.y + 12, width, 20, 10);
    this.context.fill();
    this.context.fillStyle = isOn ? '#57d39b' : '#8d96a8';
    this.context.fillText(label, bounds.x + bounds.width - width - 4, bounds.y + 26);
    this.context.restore();
  }

  private drawLampGlow(instance: Instance, asset: Asset, bounds: { x: number; y: number; width: number; height: number }, simulation: SimulationResult | null): void {
    const isPowered = asset.points.some((point) => simulation?.nodes[`${instance.id}:${point.id}`]?.signal.active ?? false);
    if (!isPowered) {
      return;
    }

    this.context.save();
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    const gradient = this.context.createRadialGradient(centerX, centerY, 8, centerX, centerY, Math.max(bounds.width, bounds.height) * 0.7);
    gradient.addColorStop(0, 'rgba(255, 220, 120, 0.55)');
    gradient.addColorStop(0.45, 'rgba(255, 180, 72, 0.22)');
    gradient.addColorStop(1, 'rgba(255, 180, 72, 0)');
    this.context.fillStyle = gradient;
    this.context.beginPath();
    this.context.arc(centerX, centerY, Math.max(bounds.width, bounds.height) * 0.68, 0, Math.PI * 2);
    this.context.fill();
    this.context.fillStyle = '#ffd166';
    this.context.font = '700 11px Inter, system-ui';
    this.context.fillText('ON', bounds.x + bounds.width - 28, bounds.y + 18);
    this.context.restore();
  }

  private drawSelectionOverlay(interaction: { mode: string; start: XY | null; current: XY | null }): void {
    if (interaction.mode !== 'box-select' || !interaction.start || !interaction.current) {
      return;
    }

    const x = Math.min(interaction.start.x, interaction.current.x);
    const y = Math.min(interaction.start.y, interaction.current.y);
    const width = Math.abs(interaction.current.x - interaction.start.x);
    const height = Math.abs(interaction.current.y - interaction.start.y);
    this.context.save();
    this.context.fillStyle = 'rgba(91, 140, 255, 0.12)';
    this.context.strokeStyle = '#5b8cff';
    this.context.lineWidth = 1;
    this.context.fillRect(x, y, width, height);
    this.context.strokeRect(x, y, width, height);
    this.context.restore();
  }

  private getPointColor(pointType: Asset['points'][number]['type'], selected: boolean): string {
    if (selected) {
      return '#ffffff';
    }
    if (pointType === 'power') {
      return '#ff7b72';
    }
    if (pointType === 'ground') {
      return '#8d96a8';
    }
    if (pointType === 'can_h' || pointType === 'can_l') {
      return '#5b8cff';
    }
    return '#57d39b';
  }

  private roundedRect(x: number, y: number, width: number, height: number, radius: number): void {
    this.context.beginPath();
    this.context.moveTo(x + radius, y);
    this.context.lineTo(x + width - radius, y);
    this.context.quadraticCurveTo(x + width, y, x + width, y + radius);
    this.context.lineTo(x + width, y + height - radius);
    this.context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    this.context.lineTo(x + radius, y + height);
    this.context.quadraticCurveTo(x, y + height, x, y + height - radius);
    this.context.lineTo(x, y + radius);
    this.context.quadraticCurveTo(x, y, x + radius, y);
    this.context.closePath();
  }
}
