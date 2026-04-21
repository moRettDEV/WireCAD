export interface XY {
  x: number;
  y: number;
}

export interface Bounds extends XY {
  width: number;
  height: number;
}

export const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const distance = (a: XY, b: XY): number => Math.hypot(b.x - a.x, b.y - a.y);

export const lineLength = (points: XY[]): number => {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += distance(points[index - 1], points[index]);
  }
  return total;
};

export const snapPoint = (point: XY, gridSize: number): XY => ({
  x: Math.round(point.x / gridSize) * gridSize,
  y: Math.round(point.y / gridSize) * gridSize,
});

export const rectContains = (bounds: Bounds, point: XY): boolean =>
  point.x >= bounds.x && point.y >= bounds.y && point.x <= bounds.x + bounds.width && point.y <= bounds.y + bounds.height;
