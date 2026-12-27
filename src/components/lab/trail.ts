// Transient screen-space ink. Keep presentation gestures out of slides and undo.
export function pointerTrail(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  type Sample = { x: number; y: number; time: number; start: boolean };
  let points: Sample[] = [];
  let head: Sample | undefined;
  let connected = false;
  let frame = 0,
    duration = 0,
    size = 0,
    color = '',
    erasing = false;
  function draw() {
    frame = 0;
    const now = performance.now();
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio),
      height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    while (points.length && now - points[0].time > duration) points.shift();
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      if (b.start) continue;
      const fade = Math.max(0, 1 - (now - b.time) / duration);
      ctx.globalAlpha = fade * (erasing ? 0.23 : 0.92);
      ctx.lineWidth = erasing ? size : size * (0.16 + 0.59 * fade);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (head) {
      const { x, y } = head;
      ctx.beginPath();
      ctx.arc(x, y, size / 2, 0, Math.PI * 2);
      if (erasing) {
        ctx.fillStyle = '#fff9';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.shadowColor = color;
        ctx.shadowBlur = size * ratio;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, size * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (points.length > 1) frame = requestAnimationFrame(draw);
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function clear() {
    points = [];
    head = undefined;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  return {
    clear,
    leave() {
      head = undefined;
      request();
    },
    move(
      x: number,
      y: number,
      ink: string,
      diameter: number,
      ms: number,
      erase = false,
      trace = true,
    ) {
      const time = performance.now();
      color = ink;
      size = diameter;
      duration = ms;
      erasing = erase;
      const last = points.at(-1);
      head = { x, y, time, start: !connected || !head || !last || time - last.time > ms };
      connected = trace;
      if (trace && ms > 0 && (!last || head.start || last.x !== x || last.y !== y)) {
        if (points.length >= 1024) points.shift();
        points.push(head);
      }
      request();
    },
  };
}
