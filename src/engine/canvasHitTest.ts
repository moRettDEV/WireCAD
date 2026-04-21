import type { Asset, Instance, PointRef, SchemaState, Wire, XY } from '../domain/types';
import { distance, rectContains } from '../shared/math';
import { hitTestWirePath, resolveWirePoints } from '../shared/wireGeometry';

const pointRadius = 16;

export interface HitResult {
  kind: 'instance' | 'point' | 'wire' | 'section' | 'empty';
  id: string | null;
  pointRef?: PointRef;
}

export const getAssetByInstance = (schema: SchemaState, instance: Instance): Asset | null =>
  schema.assets.find((asset) => asset.id === instance.assetId) ?? null;

export const getInstanceBounds = (schema: SchemaState, instance: Instance): { x: number; y: number; width: number; height: number } | null => {
  const asset = getAssetByInstance(schema, instance);
  if (!asset) {
    return null;
  }

  return { x: instance.position.x, y: instance.position.y, width: asset.size.width, height: asset.size.height };
};

export const hitTestInstance = (schema: SchemaState, point: XY): Instance | null => {
  for (let index = schema.instances.length - 1; index >= 0; index -= 1) {
    const instance = schema.instances[index];
    const bounds = getInstanceBounds(schema, instance);
    if (bounds && rectContains(bounds, point)) {
      return instance;
    }
  }

  return null;
};

export const hitTestWire = (schema: SchemaState, point: XY): Wire | null => {
  for (let index = schema.wires.length - 1; index >= 0; index -= 1) {
    const wire = schema.wires[index];
    if (hitTestWirePath(resolveWirePoints(schema, wire), point)) {
      return wire;
    }
  }

  return null;
};

export const hitTestPoint = (schema: SchemaState, point: XY): HitResult => {
  for (let index = schema.instances.length - 1; index >= 0; index -= 1) {
    const instance = schema.instances[index];
    const asset = getAssetByInstance(schema, instance);
    if (!asset) {
      continue;
    }

    for (const assetPoint of asset.points) {
      const center = { x: instance.position.x + assetPoint.position.x, y: instance.position.y + assetPoint.position.y };
      if (distance(center, point) <= pointRadius) {
        return { kind: 'point', id: `${instance.id}:${assetPoint.id}`, pointRef: { instanceId: instance.id, assetPointId: assetPoint.id } };
      }
    }
  }

  const instance = hitTestInstance(schema, point);
  if (instance) {
    return { kind: 'instance', id: instance.id };
  }

  const wire = hitTestWire(schema, point);
  if (wire) {
    return { kind: 'wire', id: wire.id };
  }

  return { kind: 'empty', id: null };
};

export const findClosestPointHit = (schema: SchemaState, point: XY, radius = 28): HitResult | null => {
  let closestPoint: HitResult | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (let instanceIndex = schema.instances.length - 1; instanceIndex >= 0; instanceIndex -= 1) {
    const instance = schema.instances[instanceIndex];
    const asset = getAssetByInstance(schema, instance);
    if (!asset) {
      continue;
    }

    for (const assetPoint of asset.points) {
      const center = { x: instance.position.x + assetPoint.position.x, y: instance.position.y + assetPoint.position.y };
      const pointDistance = distance(center, point);
      if (pointDistance <= radius && pointDistance < closestDistance) {
        closestDistance = pointDistance;
        closestPoint = { kind: 'point', id: `${instance.id}:${assetPoint.id}`, pointRef: { instanceId: instance.id, assetPointId: assetPoint.id } };
      }
    }
  }

  return closestPoint;
};
