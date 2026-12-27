import type { Piece } from './pieces';
import type { Bounds } from './viewport';

export type Mark = {
  type: string;
  x: number;
  y: number;
  points: number[];
  color: string;
  width: number;
  text?: string;
  plain?: boolean;
  scale?: number;
  group?: string;
};
export type Item = Piece | Mark;

export function expandGroups(all: Item[], hits: Item[]) {
  const ids = new Set(hits.map((p) => p.group).filter(Boolean));
  const selected = new Set(hits);
  return all.filter((p) => selected.has(p) || (p.group && ids.has(p.group)));
}

export function copyItems(items: Item[], uid: () => string, dx: number, dy: number) {
  const groups = new Map<string, string>();
  return structuredClone(items).map((item) => {
    if ('code' in item) item.id = uid();
    if (item.group) {
      if (!groups.has(item.group)) groups.set(item.group, uid());
      item.group = groups.get(item.group)!;
    }
    item.x += dx;
    item.y += dy;
    return item;
  });
}

export function union(boxes: Bounds[]): Bounds {
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

// Transform from the start of the gesture, preserving relative sizes at both limits.
export function transform(items: Item[], x: number, y: number) {
  const start = items.map((p) => ({ p, x: p.x, y: p.y, scale: p.scale ?? 1 }));
  const min = Math.max(...start.map((s) => 0.025 / s.scale));
  const max = Math.min(...start.map((s) => 64 / s.scale));
  return (factor: number) => {
    const k = Math.max(min, Math.min(factor, max));
    for (const s of start) {
      s.p.x = x + (s.x - x) * k;
      s.p.y = y + (s.y - y) * k;
      s.p.scale = s.scale * k;
    }
  };
}
