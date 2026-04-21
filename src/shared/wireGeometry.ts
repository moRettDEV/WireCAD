import type { SchemaState, Wire, WirePoint } from '../domain/types';
import type { XY } from './math';
import { distance, lineLength } from './math';

const autoRouteLaneSpacing = 24;

const getConnectionKey = (fromPointId: string, toPointId: string): string => [fromPointId, toPointId].sort().join('|');

const dedupePoints = (points: XY[]): XY[] => points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);

export interface PointRefParts {
  instanceId: string;
  assetPointId: string;
}

export const parsePointRefId = (pointId: string): PointRefParts | null => {
  const separatorIndex = pointId.indexOf(':');
  if (separatorIndex < 0) {
    return null;
  }

  const instanceId = pointId.slice(0, separatorIndex);
  const assetPointId = pointId.slice(separatorIndex + 1);
  if (!instanceId || !assetPointId) {
    return null;
  }

  return { instanceId, assetPointId };
};

export const resolvePointPosition = (schema: SchemaState, pointId: string): XY | null => {
  const ref = parsePointRefId(pointId);
  if (!ref) {
    return null;
  }

  const instance = schema.instances.find((item) => item.id === ref.instanceId);
  if (!instance) {
    return null;
  }

  const asset = schema.assets.find((item) => item.id === instance.assetId);
  const assetPoint = asset?.points.find((item) => item.id === ref.assetPointId);
  if (!asset || !assetPoint) {
    return null;
  }

  return {
    x: instance.position.x + assetPoint.position.x,
    y: instance.position.y + assetPoint.position.y,
  };
};

export const WIRE_PIXELS_PER_METER = 100;

export const resolveWirePoints = (schema: SchemaState, wire: Wire): XY[] => {
  if (wire.path.length === 0) {
    return [];
  }

  if (wire.path.length <= 2) {
    return buildAutoRoutedWirePath(schema, wire);
  }

  const resolvedPath = wire.path.map((point) => ({ x: point.x, y: point.y }));
  const start = resolvePointPosition(schema, wire.fromPointId);
  const end = resolvePointPosition(schema, wire.toPointId);

  if (start) {
    resolvedPath[0] = start;
  }

  if (end) {
    resolvedPath[resolvedPath.length - 1] = end;
  }

  return resolvedPath;
};

export const buildAutoRoutedWirePath = (schema: SchemaState, wire: Pick<Wire, 'fromPointId' | 'toPointId' | 'path' | 'id'>): XY[] => {
  const start = resolvePointPosition(schema, wire.fromPointId);
  const end = resolvePointPosition(schema, wire.toPointId);
  if (!start || !end) {
    return wire.path.map((point) => ({ x: point.x, y: point.y }));
  }

  if (wire.path.length > 2) {
    return wire.path.map((point) => ({ x: point.x, y: point.y }));
  }

  const connectionKey = getConnectionKey(wire.fromPointId, wire.toPointId);
  const matchingWires = schema.wires
    .filter((candidate) => getConnectionKey(candidate.fromPointId, candidate.toPointId) === connectionKey)
    .sort((left, right) => left.id.localeCompare(right.id));
  const laneIndex = Math.max(0, matchingWires.findIndex((candidate) => candidate.id === wire.id));
  const laneCount = Math.max(1, matchingWires.length || 1);
  const laneOffset = (laneIndex - (laneCount - 1) / 2) * autoRouteLaneSpacing;
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    const bendX = start.x + deltaX / 2;
    return dedupePoints([
      { x: start.x, y: start.y },
      { x: bendX, y: start.y + laneOffset },
      { x: bendX, y: end.y + laneOffset },
      { x: end.x, y: end.y },
    ]);
  }

  const bendY = start.y + deltaY / 2;
  return dedupePoints([
    { x: start.x, y: start.y },
    { x: start.x + laneOffset, y: bendY },
    { x: end.x + laneOffset, y: bendY },
    { x: end.x, y: end.y },
  ]);
};

export const buildGuidedWirePath = (schema: SchemaState, wire: Pick<Wire, 'fromPointId' | 'toPointId' | 'path' | 'id'>, guidePoint: XY): XY[] => {
  const start = resolvePointPosition(schema, wire.fromPointId);
  const end = resolvePointPosition(schema, wire.toPointId);
  if (!start || !end) {
    return wire.path.map((point) => ({ x: point.x, y: point.y }));
  }

  const isHorizontalRoute = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
  if (isHorizontalRoute) {
    return dedupePoints([
      { x: start.x, y: start.y },
      { x: start.x, y: guidePoint.y },
      { x: end.x, y: guidePoint.y },
      { x: end.x, y: end.y },
    ]);
  }

  return dedupePoints([
    { x: start.x, y: start.y },
    { x: guidePoint.x, y: start.y },
    { x: guidePoint.x, y: end.y },
    { x: end.x, y: end.y },
  ]);
};

export const getWireLength = (schema: SchemaState, wire: Wire): number => lineLength(resolveWirePoints(schema, wire)) / WIRE_PIXELS_PER_METER;

export const getWireLengthCentimeters = (schema: SchemaState, wire: Wire): number => wire.manualLengthCm ?? getWireLength(schema, wire) * 100;

export const getWireMidpoint = (schema: SchemaState, wire: Wire): XY | null => {
  const points = resolveWirePoints(schema, wire);
  if (points.length < 2) {
    return null;
  }

  const totalLength = lineLength(points);
  let traversed = 0;

  for (let index = 1; index < points.length; index += 1) {
    const segmentLength = distance(points[index - 1], points[index]);
    if (traversed + segmentLength >= totalLength / 2) {
      const remainder = totalLength / 2 - traversed;
      const ratio = segmentLength === 0 ? 0 : remainder / segmentLength;
      return {
        x: points[index - 1].x + (points[index].x - points[index - 1].x) * ratio,
        y: points[index - 1].y + (points[index].y - points[index - 1].y) * ratio,
      };
    }

    traversed += segmentLength;
  }

  return points[Math.floor(points.length / 2)] ?? null;
};

export interface ClosestSegmentResult {
  segmentIndex: number;
  point: XY;
  distance: number;
}

export interface ClosestPointResult {
  pointIndex: number;
  point: XY;
  distance: number;
}

export const findClosestPointOnSegment = (point: XY, start: XY, end: XY): { point: XY; distance: number } => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) {
    return { point: { x: start.x, y: start.y }, distance: distance(point, start) };
  }

  const t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const projected = { x: start.x + clamped * dx, y: start.y + clamped * dy };
  return { point: projected, distance: distance(point, projected) };
};

export const findClosestWirePoint = (points: XY[], point: XY, radius = 10): ClosestPointResult | null => {
  let closest: ClosestPointResult | null = null;

  points.forEach((candidate, pointIndex) => {
    const candidateDistance = distance(candidate, point);
    if (candidateDistance <= radius && (!closest || candidateDistance < closest.distance)) {
      closest = {
        pointIndex,
        point: { x: candidate.x, y: candidate.y },
        distance: candidateDistance,
      };
    }
  });

  return closest;
};

export const findClosestWireSegment = (points: XY[], point: XY): ClosestSegmentResult | null => {
  if (points.length < 2) {
    return null;
  }

  let closest: ClosestSegmentResult | null = null;
  for (let segmentIndex = 0; segmentIndex < points.length - 1; segmentIndex += 1) {
    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    const candidate = findClosestPointOnSegment(point, start, end);
    if (!closest || candidate.distance < closest.distance) {
      closest = { segmentIndex, point: candidate.point, distance: candidate.distance };
    }
  }

  return closest;
};

export const insertWirePoint = (path: WirePoint[], segmentIndex: number, point: XY): WirePoint[] => {
  const nextPath = [...path];
  nextPath.splice(segmentIndex + 1, 0, { id: crypto.randomUUID(), x: point.x, y: point.y });
  return nextPath;
};

export const hitTestWirePath = (points: XY[], point: XY, radius = 8): boolean => {
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const segment = findClosestPointOnSegment(point, start, end);
    if (segment.distance <= radius) {
      return true;
    }
  }

  return false;
};
