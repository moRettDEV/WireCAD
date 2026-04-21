import type { SchemaState } from '../domain/types';
import { getAssetByInstance } from './canvasHitTest';
import { resolveWirePoints } from '../shared/wireGeometry';
import type { XY } from '../shared/math';

export const exportSchemaToJson = (schema: SchemaState): string => JSON.stringify(schema, null, 2);

export const exportSchemaToSvg = (schema: SchemaState): string => {
  const width = 1920;
  const height = 1080;

  const sections = schema.sections
    .map((section) => `<rect x="${section.bounds.x}" y="${section.bounds.y}" width="${section.bounds.width}" height="${section.bounds.height}" fill="none" stroke="#3d4659" stroke-width="2" stroke-dasharray="8 6" /><text x="${section.bounds.x + 10}" y="${section.bounds.y + 20}" fill="#a7b1c2" font-family="Inter, sans-serif" font-size="14">${section.name}</text>`)
    .join('');

  const assets = schema.instances
    .map((instance) => {
      const asset = getAssetByInstance(schema, instance);
      if (!asset) {
        return '';
      }

      const points = asset.points.map((point) => `<circle cx="${instance.position.x + point.position.x}" cy="${instance.position.y + point.position.y}" r="5" fill="#5b8cff" />`).join('');
      return `<rect x="${instance.position.x}" y="${instance.position.y}" width="${asset.size.width}" height="${asset.size.height}" rx="12" fill="#171a21" stroke="#5b8cff" /><text x="${instance.position.x + 12}" y="${instance.position.y + 24}" fill="#e8ecf3" font-family="Inter, sans-serif" font-size="14">${asset.name}</text>${points}`;
    })
    .join('');

  const buildOffsetPath = (points: XY[], offset: number): XY[] => {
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
      const normal = { x: prevNormal.x + nextNormal.x, y: prevNormal.y + nextNormal.y };
      const normalLength = Math.hypot(normal.x, normal.y);
      if (normalLength < 0.001) {
        return prevNormal;
      }

      return { x: normal.x / normalLength, y: normal.y / normalLength };
    });

    return points.map((point, index) => ({ x: point.x + normals[index].x * offset, y: point.y + normals[index].y * offset }));
  };

  const wires = schema.wires
    .map((wire) => {
      const points = resolveWirePoints(schema, wire);
      if (wire.colorMode === 'dual' && wire.colors[1]) {
        const laneWidth = Math.max(1.25, wire.thickness * 0.5);
        const laneOffset = laneWidth / 2;
        const firstPath = buildOffsetPath(points, -laneOffset).map((point) => `${point.x},${point.y}`).join(' ');
        const secondPath = buildOffsetPath(points, laneOffset).map((point) => `${point.x},${point.y}`).join(' ');
        return `<polyline points="${firstPath}" fill="none" stroke="${wire.colors[0]}" stroke-width="${laneWidth}" stroke-linecap="round" stroke-linejoin="round" /><polyline points="${secondPath}" fill="none" stroke="${wire.colors[1]}" stroke-width="${laneWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
      }

      return `<polyline points="${points.map((point) => `${point.x},${point.y}`).join(' ')}" fill="none" stroke="${wire.colors[0]}" stroke-width="${wire.thickness}" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#0f1115" />
  ${sections}
  ${wires}
  ${assets}
</svg>`;
};
