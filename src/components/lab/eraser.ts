// Trace the entire segment, including the space between successive input events.
// Stroke tests use the displayed SVG paths so arrowheads, rounded joins and
// hollow shapes agree with the drawing even after zooming.
export function eraser(layer: SVGGElement, diameter: number, zoom: number) {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const radius = diameter / 2;
  const tests = Array.from(layer.children, (group) => {
    const path = group.querySelector('path');
    const note = group.querySelector<HTMLElement>('.note');
    const box = (note ?? group).getBoundingClientRect();
    const stroke = Number(path?.getAttribute('stroke-width') ?? 0);
    const matrix = (group as SVGGElement).getScreenCTM()!;
    const scale = Math.hypot(matrix.a, matrix.b) || zoom;
    const padding = radius + (stroke * scale) / 2;
    const outline = path ? new Path2D(path.getAttribute('d')!) : null;
    const inverse = matrix.inverse();
    return (x: number, y: number) => {
      if (
        !group.isConnected ||
        x < box.left - padding ||
        x > box.right + padding ||
        y < box.top - padding ||
        y > box.bottom + padding
      )
        return false;
      if (!outline)
        return (
          Math.hypot(
            Math.max(box.left - x, 0, x - box.right),
            Math.max(box.top - y, 0, y - box.bottom),
          ) <= radius
        );
      ctx.lineWidth = stroke + diameter / scale;
      const p = {
        x: inverse.a * x + inverse.c * y + inverse.e,
        y: inverse.b * x + inverse.d * y + inverse.f,
      };
      return ctx.isPointInStroke(outline, p.x, p.y);
    };
  });
  return (x: number, y: number, indices: number[]) => {
    for (let i = indices.length - 1; i >= 0; i--)
      if (tests[indices[i]](x, y)) {
        layer.children[i].remove();
        indices.splice(i, 1);
      }
  };
}

export function sweep(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
  hit: (x: number, y: number) => void,
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, radius * 0.4)));
  for (let i = 1; i <= steps; i++) hit(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps);
}
