import type { View } from './pieces';
export type Bounds = { left: number; right: number; top: number; bottom: number };

// Offsets are in CSS pixels from the centre of the viewport. Keep the point
// under the old centroid under the new one, even when zoom reaches its limit.
export function zoomAround(v: View, factor: number, x = 0, y = 0, nextX = x, nextY = y) {
  const old = v.zoom;
  v.zoom = Math.max(0.025, Math.min(10, old * factor));
  v.x += x / old - nextX / v.zoom;
  v.y += y / old - nextY / v.zoom;
}

export function fitBounds(boxes: Bounds[], width: number, height: number, portrait: boolean): View {
  if (!boxes.length) return { x: 0, y: 0, zoom: 1 };
  const left = Math.min(...boxes.map((b) => b.left));
  const right = Math.max(...boxes.map((b) => b.right));
  const top = Math.min(...boxes.map((b) => b.top));
  const bottom = Math.max(...boxes.map((b) => b.bottom));
  const availableWidth = Math.max(100, width - (portrait ? 48 : 176));
  const availableHeight = Math.max(90, height - (portrait ? 270 : 180));
  const zoom = Math.min(
    4,
    availableWidth / Math.max(1, right - left),
    availableHeight / Math.max(1, bottom - top),
  );
  return { x: (left + right) / 2, y: (top + bottom) / 2 + (portrait ? 44 : 0) / zoom, zoom };
}
