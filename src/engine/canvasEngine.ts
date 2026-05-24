import { getAssetByInstance, getInstanceBounds } from './canvasHitTest';
import { exportSchemaToSvg } from './canvasExport';
import { useAppStore } from '../state/appStore';
import type { Asset, Instance, InteractionState, SchemaState, SelectionState, WirePoint, XY } from '../domain/types';
import { distance } from '../shared/math';
import { getWireMidpoint, resolveWirePoints } from '../shared/wireGeometry';
import type { SimulationResult } from '../core/graph/types';
import { getFuseRatingColor } from '../domain/fuseRatings';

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
      const isCustom = asset.kind === 'custom';

      if (isCustom) {
        this.drawCustomInstance(instance, asset, bounds, selected, hovered, zoom, simulation);
        continue;
      }

      if (!isBlueprint) {
        this.drawBaseInstance(instance, asset, bounds, selected, hovered, simulation);
        continue;
      }

      /* ── Blueprint rendering (без изменений) ── */
      const highlight = selected || hovered;
      this.context.save();
      if (highlight) {
        this.context.shadowColor = hovered ? 'rgba(139, 92, 246, 0.36)' : 'rgba(91, 140, 255, 0.28)';
        this.context.shadowBlur = hovered ? 20 : 12;
      }
      this.context.fillStyle = selected ? '#1b2234' : hovered ? '#1b1f2c' : '#171a21';
      this.context.strokeStyle = selected ? '#5b8cff' : hovered ? '#9f7bff' : '#32394b';
      this.context.lineWidth = selected ? 3 : hovered ? 2.5 : 1.5;
      this.roundedRect(bounds.x, bounds.y, bounds.width, bounds.height, 12);
      this.context.fill();
      this.context.stroke();
      if (hovered) {
        this.context.save();
        this.context.globalAlpha = 0.16;
        this.context.fillStyle = '#8b5cf6';
        this.roundedRect(bounds.x + 1, bounds.y + 1, bounds.width - 2, bounds.height - 2, 11);
        this.context.fill();
        this.context.restore();
      }
      this.context.fillStyle = '#e8ecf3';
      this.context.font = '600 14px Inter, system-ui';
      this.context.fillText(asset.name, bounds.x + 12, bounds.y + 22);
      if (zoom >= 0.95 && asset.description) {
        this.context.fillStyle = '#8d96a8';
        this.context.font = '12px Inter, system-ui';
        const descX = bounds.x + 12;
        const descY = bounds.y + 40;
        const maxWidth = Math.max(24, bounds.width - 24);
        const lineHeight = 16;
        const maxLines = Math.max(1, Math.floor((bounds.height - 40) / lineHeight));
        this.drawWrappedText(asset.description, descX, descY, maxWidth, lineHeight, maxLines);
      }
      this.context.restore();
    }
  }

  /**
   * Рисует базовый компонент 1:1 по дизайну Figma.
   * Специальная обработка:
    *   pin-in / pin-out → строка: цветная точка 7px + подпись (без pill)
   *   switch → Off/On chip, оба полупрямоугольника всегда видны
   *   fuse   → chip с цветной полосой номинала + chevron ▾
   *   lamp   → радиальный жёлтый glow при активном сигнале
   */
  private drawBaseInstance(
    instance: Instance,
    asset: Asset,
    bounds: { x: number; y: number; width: number; height: number },
    selected: boolean,
    hovered: boolean,
    simulation: SimulationResult | null,
  ): void {
    const ctx = this.context;
    const { x, y, width, height } = bounds;
    const R = 8;
    const HEADER_H = 24;
    const PAD = 8;
    const CHIP_H = 20;
    const DOT_R = 3.5;
    const DOT_GAP = 4;
    const accentColor = asset.color ?? '#5b8cff';
    const instanceRating = instance.instanceRating ?? asset.rating ?? '15 A';
    const fuseColor = asset.type === 'fuse' ? getFuseRatingColor(instanceRating) : accentColor;
    const hasActiveSignal = asset.points.some((pt) => simulation?.nodes[`${instance.id}:${pt.id}`]?.signal.active ?? false);

    ctx.save();

    /* ══════════════════════════════════════════════════════════
     * Пин-ноды (Вход / Выход): дизайн Figma (точка + текст)
     * ══════════════════════════════════════════════════════════ */
    if (asset.type === 'pin-in' || asset.type === 'pin-out') {
      const isPinIn = asset.type === 'pin-in';
      const dotRadius = 3.5;
      const gap = 4;
      const yCenter = y + height / 2;
      const leftDotX = x + dotRadius + 2;
      const rightDotX = x + width - dotRadius - 2;

      ctx.font = '400 12px Inter, system-ui';
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';

      if (selected || hovered) {
        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = selected ? `${accentColor}ee` : `${accentColor}99`;
        ctx.lineWidth = selected ? 2 : 1.5;
        const ringX = isPinIn ? leftDotX : rightDotX;
        ctx.arc(ringX, yCenter, dotRadius + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.fillStyle = accentColor;
      ctx.arc(isPinIn ? leftDotX : rightDotX, yCenter, dotRadius, 0, Math.PI * 2);
      ctx.fill();

      if (isPinIn) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(asset.name, leftDotX + dotRadius + gap, yCenter);
      } else {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(asset.name, rightDotX - dotRadius - gap, yCenter);
      }

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.restore();
      return;
    }

    /* ══════════════════════════════════════════════════════════
     * Стандартные ноды
     * ══════════════════════════════════════════════════════════ */

    /* 1. Тень выделения */
    if (selected || hovered) {
      ctx.shadowColor = selected ? `${accentColor}cc` : `${accentColor}66`;
      ctx.shadowBlur  = selected ? 16 : 8;
    }

    /* 2. Тело */
    ctx.fillStyle   = '#2c2b2b';
    ctx.strokeStyle = selected ? accentColor : hovered ? `${accentColor}bb` : 'rgba(255,255,255,0.10)';
    ctx.lineWidth   = selected ? 1.5 : 1;
    this.roundedRect(x, y, width, height, R);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    /* 3. Шапка с цветом ноды (clip по скруглению) */
    ctx.save();
    this.roundedRect(x, y, width, height, R);
    ctx.clip();
    ctx.fillStyle = accentColor;
    ctx.fillRect(x, y, width, HEADER_H);

    const isFuseActive = asset.type === 'fuse' && hasActiveSignal;
    if (isFuseActive) {
      const gcx = x + width - 12;
      const gcy = y + height - 10;
      const gr = Math.max(width, height) * 0.65;
      const grad = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, gr);
      grad.addColorStop(0,    `${fuseColor}bf`);
      grad.addColorStop(0.45, `${fuseColor}66`);
      grad.addColorStop(0.8,  `${fuseColor}2e`);
      grad.addColorStop(1,    `${fuseColor}00`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y + HEADER_H, width, height - HEADER_H);
    }

    /* 3a. Лампа активна: жёлтый glow внутри тела в нижней части */
    if (asset.type === 'lamp') {
      const isPowered = asset.points.some((pt) => simulation?.nodes[`${instance.id}:${pt.id}`]?.signal.active ?? false);
      if (isPowered) {
        const gcx = x + width / 2;
        const gcy = y + height - 8;
        const gr = height * 0.85;
        const grad = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, gr);
        grad.addColorStop(0,    'rgba(255,220,58,0.92)');
        grad.addColorStop(0.38, 'rgba(255,205,42,0.62)');
        grad.addColorStop(0.72, 'rgba(255,188,32,0.30)');
        grad.addColorStop(1,    'rgba(255,185,30,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y + HEADER_H, width, height - HEADER_H);
      }
    }

    /* 3b. Кнопка активна: внутренний glow в углу ноды (в цвете ноды) */
    const isSwitchActive = asset.type === 'switch' && Boolean(instance.isOn);
    if (isSwitchActive) {
      const gcx = x + width - 12;
      const gcy = y + height - 10;
      const gr = height * 0.9;
      const grad = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, gr);
      grad.addColorStop(0,    `${accentColor}bf`);
      grad.addColorStop(0.42, `${accentColor}73`);
      grad.addColorStop(0.78, `${accentColor}2e`);
      grad.addColorStop(1,    `${accentColor}00`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y + HEADER_H, width, height - HEADER_H);
    }
    ctx.restore();

    /* 7. Название в шапке */
    ctx.font         = '400 13px Inter, system-ui';
    ctx.fillStyle    = '#ffffff';
    ctx.textAlign    = 'left';
    ctx.textBaseline = 'middle';
    let title = asset.name;
    const maxTW = width - PAD * 2;
    while (title.length > 2 && ctx.measureText(title).width > maxTW) {
      title = title.slice(0, -1);
    }
    if (title.length < asset.name.length) title += '…';
    ctx.fillText(title, x + PAD, y + HEADER_H / 2);

    /* 8. Chip предохранителя */
    if (asset.type === 'fuse') {
      const chipY = y + HEADER_H + PAD;
      const chipW = width - PAD * 2;
      ctx.fillStyle = '#383838';
      this.roundedRect(x + PAD, chipY, chipW, CHIP_H, 4);
      ctx.fill();
      /* Цветная левая полоска — цвет номинала */
      ctx.fillStyle = fuseColor;
      this.roundedRect(x + PAD, chipY, 4, CHIP_H, 2);
      ctx.fill();
      /* Текст номинала */
      ctx.font         = '400 12px Inter, system-ui';
      ctx.textAlign    = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle    = '#ffffff';
      ctx.fillText(instanceRating, x + PAD + 10, chipY + CHIP_H / 2);
      /* Chevron */
      ctx.font      = 'bold 9px Inter, system-ui';
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.textAlign = 'right';
      ctx.fillText('▾', x + width - PAD - 4, chipY + CHIP_H / 2);
    }

    /* 9. Chip кнопки Off / On */
    if (asset.type === 'switch') {
      const isOn  = Boolean(instance.isOn);
      const chipY = y + HEADER_H + PAD;
      const halfW = (width - PAD * 2) / 2;

      /* Off — всегда #383838, активна когда !isOn */
      ctx.fillStyle = isOn ? '#383838' : '#2f2f2f';
      this.roundedRect(x + PAD, chipY, halfW, CHIP_H, 4);
      ctx.fill();

      /* On — акцентный цвет когда isOn, иначе #383838 */
      ctx.fillStyle = isOn ? accentColor : '#383838';
      this.roundedRect(x + PAD + halfW, chipY, halfW, CHIP_H, 4);
      ctx.fill();

      ctx.font         = '400 12px Inter, system-ui';
      ctx.textBaseline = 'middle';
      ctx.textAlign    = 'center';
      ctx.fillStyle    = isOn ? 'rgba(255,255,255,0.38)' : '#ffffff';
      ctx.fillText('Выкл', x + PAD + halfW / 2, chipY + CHIP_H / 2);
      ctx.fillStyle = isOn ? '#ffffff' : 'rgba(255,255,255,0.38)';
      ctx.fillText('Вкл', x + PAD + halfW * 1.5, chipY + CHIP_H / 2);
    }

    /* 10. Декоративные точки и лейблы портов внутри тела */
    ctx.font         = '400 12px Inter, system-ui';
    ctx.textBaseline = 'middle';
    for (const pt of asset.points) {
      const py      = y + pt.position.y;
      const isRight = pt.position.x >= width * 0.5;
      const label   = pt.label ?? pt.type;
      const dotColor = this.getPortDotColor(pt.type, accentColor);

      if (isRight) {
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(label, x + width - PAD - DOT_R * 2 - DOT_GAP, py);
        ctx.beginPath();
        ctx.arc(x + width - PAD - DOT_R, py, DOT_R, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x + PAD + DOT_R, py, DOT_R, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(label, x + PAD + DOT_R * 2 + DOT_GAP, py);
      }
    }

    ctx.textAlign    = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  /** Цвет декоративной точки пина внутри тела ноды */
  private getPortDotColor(type: Asset['points'][number]['type'], accentColor: string): string {
    if (type === 'power') return '#ff6060';
    if (type === 'ground') return '#888888';
    return accentColor;
  }

  /**
   * Осветляет hex-цвет на заданный коэффициент [0..1].
   * Используется для подсветки шапки при выделении ноды.
   */
  private lightenColor(hex: string, amount: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, (num >> 16) + Math.round(255 * amount));
    const g = Math.min(255, ((num >> 8) & 0xff) + Math.round(255 * amount));
    const b = Math.min(255, (num & 0xff) + Math.round(255 * amount));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }

  /**
   * Рисует кастомный компонент на главной доске.
   * Компактный блок с цветной полоской, видимыми внутренними проводами
   * и лёгким frosted-glass оверлеем.
   */
  private drawCustomInstance(
    instance: Instance,
    asset: Asset,
    bounds: { x: number; y: number; width: number; height: number },
    selected: boolean,
    hovered: boolean,
    zoom: number,
    simulation: SimulationResult | null,
  ): void {
    const ctx = this.context;
    const { x, y, width, height } = bounds;
    const r = 8;
    const headerH = 24;
    const pad = 8;
    const dotR = 3.5;
    const dotGap = 4;
    const accentColor = asset.color ?? '#5b8cff';

    ctx.save();

    /* ── 1. Тень при выделении / hover ── */
    if (selected || hovered) {
      ctx.shadowColor = selected ? `${accentColor}cc` : `${accentColor}66`;
      ctx.shadowBlur = selected ? 16 : 8;
    }

    /* ── 2. Основной блок ── */
    ctx.fillStyle = '#2c2b2b';
    ctx.strokeStyle = selected ? accentColor : hovered ? `${accentColor}bb` : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = selected ? 1.5 : 1;
    this.roundedRect(x, y, width, height, r);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    /* ── 3. Шапка ── */
    ctx.save();
    this.roundedRect(x, y, width, height, r);
    ctx.clip();
    ctx.fillStyle = accentColor;
    ctx.fillRect(x, y, width, headerH);
    ctx.restore();

    /* ── 4. Текст шапки ── */
    ctx.font = '400 13px Inter, system-ui';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let title = asset.name;
    const maxTW = width - pad * 2;
    while (title.length > 2 && ctx.measureText(title).width > maxTW) {
      title = title.slice(0, -1);
    }
    if (title.length < asset.name.length) title += '…';
    ctx.fillText(title, x + pad, y + headerH / 2);

    const leftPoints = asset.points
      .filter((point) => point.position.x < (asset.size?.width ?? width) / 2)
      .slice()
      .sort((left, right) => left.position.y - right.position.y);
    const rightPoints = asset.points
      .filter((point) => point.position.x >= (asset.size?.width ?? width) / 2)
      .slice()
      .sort((left, right) => left.position.y - right.position.y);
    const rowCount = Math.max(leftPoints.length, rightPoints.length, 1);
    const rowsTop = y + headerH + 16;
    const rowsBottom = y + height - 12;
    const rowsHeight = Math.max(0, rowsBottom - rowsTop);
    const rowStep = rowCount <= 1 ? 0 : rowsHeight / (rowCount - 1);

    const pointAnchors = new Map<string, { x: number; y: number; side: 'left' | 'right' }>();
    for (let index = 0; index < leftPoints.length; index += 1) {
      pointAnchors.set(leftPoints[index].id, {
        x: x + pad + dotR,
        y: rowsTop + rowStep * index,
        side: 'left',
      });
    }
    for (let index = 0; index < rightPoints.length; index += 1) {
      pointAnchors.set(rightPoints[index].id, {
        x: x + width - pad - dotR,
        y: rowsTop + rowStep * index,
        side: 'right',
      });
    }

    /* ── 5. Внутренние провода (всегда видны, с blur-эффектом) ── */
    if (asset.internalWires && asset.internalWires.length > 0) {
      ctx.save();
      this.roundedRect(x + 1, y + 1, width - 2, height - 2, r - 1);
      ctx.clip();

      // Масштаб из координат ассета в экранный прямоугольник
      const assetW = asset.size?.width ?? width;
      const assetH = asset.size?.height ?? height;
      const scaleX = width / assetW;
      const scaleY = height / assetH;

      const pointsById = new Map(asset.points.map((point) => [point.id, point]));

      for (const wire of asset.internalWires) {
        // Поддержка старого и нового форматов
        const fromId = wire.from?.kind === 'port' ? wire.from.portId : wire.fromPointId;
        const toId = wire.to?.kind === 'port' ? wire.to.portId : wire.toPointId;
        if (!fromId || !toId) continue;

        const fromPoint = pointsById.get(fromId);
        const toPoint = pointsById.get(toId);
        if (!fromPoint || !toPoint) continue;

        const fromNodeId = `${instance.id}:${fromId}`;
        const toNodeId = `${instance.id}:${toId}`;
        const isActive = Boolean(
          simulation?.nodes[fromNodeId]?.signal.active ||
          simulation?.nodes[toNodeId]?.signal.active,
        );

        const fromAnchor = pointAnchors.get(fromId);
        const toAnchor = pointAnchors.get(toId);
        const sx = fromAnchor?.x ?? (x + fromPoint.position.x * scaleX);
        const sy = fromAnchor?.y ?? (y + fromPoint.position.y * scaleY);
        const ex = toAnchor?.x ?? (x + toPoint.position.x * scaleX);
        const ey = toAnchor?.y ?? (y + toPoint.position.y * scaleY);
        const mx = (sx + ex) / 2;

        const colorMode = wire.colorMode === 'dual' ? 'dual' : 'single';
        const primaryColor = wire.colors?.[0] ?? (isActive ? '#57d39b' : '#8fb0ff');
        const secondaryColor = wire.colors?.[1] ?? primaryColor;
        const thickness = Math.max(1, wire.thickness ?? (isActive ? 1.6 : 1.2));

        if (colorMode === 'dual') {
          const laneWidth = Math.max(1, thickness * 0.5);

          // blur-подложка линий
          ctx.save();
          ctx.globalAlpha = isActive ? 0.76 : 0.36;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.shadowBlur = isActive ? 14 : 10;

          ctx.strokeStyle = primaryColor;
          ctx.shadowColor = primaryColor;
          ctx.lineWidth = laneWidth + 0.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy - 1);
          ctx.lineTo(mx, sy - 1);
          ctx.lineTo(mx, ey - 1);
          ctx.lineTo(ex, ey - 1);
          ctx.stroke();

          ctx.strokeStyle = secondaryColor;
          ctx.shadowColor = secondaryColor;
          ctx.lineWidth = laneWidth + 0.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 1);
          ctx.lineTo(mx, sy + 1);
          ctx.lineTo(mx, ey + 1);
          ctx.lineTo(ex, ey + 1);
          ctx.stroke();
          ctx.shadowBlur = 0;

          // основной контур линий
          ctx.globalAlpha = isActive ? 0.98 : 0.56;
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = laneWidth;
          ctx.beginPath();
          ctx.moveTo(sx, sy - 1);
          ctx.lineTo(mx, sy - 1);
          ctx.lineTo(mx, ey - 1);
          ctx.lineTo(ex, ey - 1);
          ctx.stroke();

          ctx.strokeStyle = secondaryColor;
          ctx.lineWidth = laneWidth;
          ctx.beginPath();
          ctx.moveTo(sx, sy + 1);
          ctx.lineTo(mx, sy + 1);
          ctx.lineTo(mx, ey + 1);
          ctx.lineTo(ex, ey + 1);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        if (isActive) {
          // активный провод: яркое свечение + контур
          ctx.save();
          ctx.shadowColor = primaryColor;
          ctx.shadowBlur = 18;
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = thickness + 1.3;
          ctx.globalAlpha = 0.92;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(mx, sy);
          ctx.lineTo(mx, ey);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.lineWidth = thickness;
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(mx, sy);
          ctx.lineTo(mx, ey);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.restore();
        } else {
          // неактивный провод: мягкий blur + приглушённый контур
          ctx.save();
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = thickness + 0.9;
          ctx.globalAlpha = 0.32;
          ctx.shadowColor = primaryColor;
          ctx.shadowBlur = 11;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(mx, sy);
          ctx.lineTo(mx, ey);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.shadowBlur = 0;
          ctx.lineWidth = thickness;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(mx, sy);
          ctx.lineTo(mx, ey);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.restore();
        }
      }

      // матовый слой сверху, чтобы провода были «под стеклом» как в Figma
      const glassGrad = ctx.createLinearGradient(x, y + headerH, x, y + height);
      glassGrad.addColorStop(0, 'rgba(255,255,255,0.02)');
      glassGrad.addColorStop(1, 'rgba(18,22,34,0.07)');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(x, y + headerH, width, height - headerH);

      ctx.restore(); // снимаем clip
    }

    /* ── 6. Ряды пинов как в Figma: слева вход, справа выход ── */
    ctx.font = '400 12px Inter, system-ui';
    ctx.textBaseline = 'middle';
    const leftDotColor = '#23a9ff';
    const rightDotColor = '#d64cff';

    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const rowY = rowsTop + rowStep * rowIndex;
      const leftPoint = leftPoints[rowIndex] ?? null;
      const rightPoint = rightPoints[rowIndex] ?? null;

      if (leftPoint) {
        const leftDotX = x + pad + dotR;
        ctx.beginPath();
        ctx.arc(leftDotX, rowY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = leftDotColor;
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(leftPoint.label ?? leftPoint.type, leftDotX + dotR + dotGap, rowY);
      }

      if (rightPoint) {
        const rightDotX = x + width - pad - dotR;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(rightPoint.label ?? rightPoint.type, rightDotX - dotR - dotGap, rowY);
        ctx.beginPath();
        ctx.arc(rightDotX, rowY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = rightDotColor;
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawInstanceInternalWires(instance: Instance, asset: Asset, emphasized: boolean): void {
    if (!asset.internalWires || asset.internalWires.length === 0) {
      return;
    }

    const pointsById = new Map(asset.points.map((point) => [point.id, point]));
    this.context.save();
    this.context.lineCap = 'round';
    this.context.lineJoin = 'round';
    this.context.strokeStyle = emphasized ? '#8fb0ff' : 'rgba(152, 167, 194, 0.7)';
    this.context.lineWidth = emphasized ? 2.4 : 1.8;

    for (const internalWire of asset.internalWires) {
      const fromId = internalWire.from?.kind === 'port' ? internalWire.from.portId : internalWire.fromPointId;
      const toId = internalWire.to?.kind === 'port' ? internalWire.to.portId : internalWire.toPointId;
      if (!fromId || !toId) continue;
      const fromPoint = pointsById.get(fromId);
      const toPoint = pointsById.get(toId);
      if (!fromPoint || !toPoint) {
        continue;
      }

      const start = { x: instance.position.x + fromPoint.position.x, y: instance.position.y + fromPoint.position.y };
      const end = { x: instance.position.x + toPoint.position.x, y: instance.position.y + toPoint.position.y };
      const middleX = (start.x + end.x) / 2;

      this.context.beginPath();
      this.context.moveTo(start.x, start.y);
      this.context.lineTo(middleX, start.y);
      this.context.lineTo(middleX, end.y);
      this.context.lineTo(end.x, end.y);
      this.context.stroke();
    }

    this.context.restore();
  }

  private drawWrappedText(text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number): void {
    const ctx = this.context;
    const words = String(text).split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (let i = 0; i < words.length; i += 1) {
      const word = words[i];
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = ctx.measureText(testLine);
      if (metrics.width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) {
          lines.push(currentLine);
        }
        // if single word is longer than maxWidth, break the word
        if (ctx.measureText(word).width > maxWidth) {
          let sub = '';
          for (const ch of word) {
            const t = sub + ch;
            if (ctx.measureText(t).width <= maxWidth) {
              sub = t;
            } else {
              if (sub) lines.push(sub);
              sub = ch;
            }
          }
          if (sub) currentLine = sub;
          else currentLine = '';
        } else {
          currentLine = word;
        }
      }

      if (lines.length >= maxLines) break;
    }

    if (lines.length < maxLines && currentLine) {
      lines.push(currentLine);
    }

    // truncate with ellipsis if overflowing
    if (lines.length > maxLines) {
      lines.length = maxLines;
    }

    if (lines.length === maxLines) {
      const lastIndex = lines.length - 1;
      let last = lines[lastIndex];
      while (ctx.measureText(`${last}…`).width > maxWidth && last.length > 0) {
        last = last.slice(0, -1);
      }
      lines[lastIndex] = last + (last.length ? '…' : '');
    }

    for (let i = 0; i < lines.length && i < maxLines; i += 1) {
      ctx.fillText(lines[i], x, y + i * lineHeight);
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
    const shouldSkipPointVisual = asset.kind === 'base' || asset.kind === 'custom';
    if (shouldSkipPointVisual) {
      return;
    }

    const x = instance.position.x + assetPoint.position.x;
    const y = instance.position.y + assetPoint.position.y;
    const radius = interactive ? 5 : 4;
    // Для базовых нод лейблы всегда рисуются внутри тела (drawBaseInstance),
    // поэтому tooltip не показываем — он только для blueprint/custom.
    const showLabel = (zoom >= 1.15 || selected) && asset.kind !== 'base';
    const nodeAccentColor = asset.color ?? undefined;
    const baseColor = interactive ? this.getPointColor(assetPoint.type, selected, nodeAccentColor) : '#5a6475';
    const isControlPin = asset.type?.toString().startsWith('relay') && assetPoint.type === 'signal';
    const activeColor = '#57d39b';
    this.context.save();
    if (interactive && isActive) {
      this.context.shadowColor = 'rgba(87, 211, 155, 0.8)';
      this.context.shadowBlur = 10;
    }
    // relay control pin highlight: draw a subtle warm ring/glow so control pins are easy to spot
    if (isControlPin) {
      this.context.save();
      this.context.beginPath();
      this.context.strokeStyle = 'rgba(255, 209, 102, 0.95)';
      this.context.lineWidth = 2.5;
      this.context.shadowColor = 'rgba(255, 209, 102, 0.35)';
      this.context.shadowBlur = 12;
      this.context.arc(x, y, radius + 6, 0, Math.PI * 2);
      this.context.stroke();
      this.context.restore();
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

  private getPointColor(pointType: Asset['points'][number]['type'], selected: boolean, accentColor?: string): string {
    if (selected) {
      return '#ffffff';
    }
    if (pointType === 'power') {
      return '#ff6060';
    }
    if (pointType === 'ground') {
      return '#888888';
    }
    if (pointType === 'can_h' || pointType === 'can_l') {
      return '#5b8cff';
    }
    return accentColor ?? '#57d39b';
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
