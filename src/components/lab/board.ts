import { openNote, paper } from './sticky';
import { eraser, sweep } from './eraser';
import { pointerTrail } from './trail';
import { toolKeys } from './shortcuts';
import { partReader } from './reader';
import { fitBounds, zoomAround, type Bounds } from './viewport';
import type { createPieces, Piece, View } from './pieces';

import { copyItems, expandGroups, transform, union, type Mark, type Item } from './groups';

type Board = {
  hollow?: boolean;
  colored?: boolean;
  labeled?: boolean;
  parts: Piece[];
  marks: Mark[];
  view: View;
};
const key = 'atlas.teaching-board.v1';
const find = <T extends Element = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function makeMark(mark: Mark) {
  const el = (name: string) => document.createElementNS('http://www.w3.org/2000/svg', name);
  const g = el('g');
  g.setAttribute('transform', `translate(${mark.x} ${mark.y}) scale(${mark.scale ?? 1})`);
  if (mark.type === 'note') {
    const node = el('foreignObject');
    node.setAttribute('width', '228');
    node.setAttribute('height', '105');
    node.append(paper(mark));
    g.append(node);
    return g;
  }
  const [x, y] = mark.points;
  const path = el('path');
  path.setAttribute('stroke', mark.color);
  path.setAttribute('stroke-width', String(mark.width));
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('fill', 'none');
  if (mark.type === 'highlight') path.setAttribute('opacity', '.36');
  let d = 'M0 0 L' + mark.points.join(' ');
  if (mark.type === 'rectangle') d = `M0 0 H${x} V${y} H0 Z`;
  if (mark.type === 'ellipse')
    d = `M0 ${y / 2} a${Math.abs(x / 2)} ${Math.abs(y / 2)} 0 1 0 ${x} 0 a${Math.abs(x / 2)} ${Math.abs(y / 2)} 0 1 0 ${-x} 0`;
  if (mark.type === 'arrow') {
    const angle = Math.atan2(y, x),
      r = 12 + mark.width;
    for (const a of [angle - 0.48, angle + 0.48])
      d += ` M${x} ${y} l${-r * Math.cos(a)} ${-r * Math.sin(a)}`;
  }
  path.setAttribute('d', d);
  g.append(path);
  return g;
}

export function board() {
  const stage = find<HTMLElement>('#stage'),
    ink = find<SVGSVGElement>('#ink'),
    layer = find<SVGGElement>('#ink g');
  type Models = Awaited<ReturnType<typeof createPieces>>;
  let models: Models | undefined;
  let loading: Promise<Models | undefined> | undefined;
  function load() {
    if (models) return Promise.resolve(models);
    if (loading) return loading;
    status.hidden = false;
    status.textContent = 'در حال آماده کردن مغز…';
    loading = import('./pieces')
      .then((m) => m.createPieces(find<HTMLCanvasElement>('#model')))
      .then((result) => {
        models = result;
        status.hidden = true;
        refresh();
        return result;
      })
      .catch((error) => {
        console.error(error);
        status.hidden = false;
        status.textContent =
          'مدل بارگیری نشد. اتصال و پشتیبانی WebGL را بررسی کنید. برای تلاش دوباره، مغز را انتخاب کنید.';
        loading = undefined;
        return undefined;
      });
    return loading;
  }
  const color = find<HTMLInputElement>('[type=color]'),
    width = find<HTMLInputElement>('[type=range]');
  let editing: (ReturnType<typeof openNote> & { mark: Mark }) | undefined;
  const selectedNote = () =>
    editing?.mark ?? (keyboardMark?.type === 'note' ? keyboardMark : undefined);
  const noteObserver = new ResizeObserver(() => request());
  const status = find<HTMLElement>('[role=status]'),
    saved = find<HTMLElement>('#saved');
  const trail = pointerTrail(find<HTMLCanvasElement>('#trail'));
  const laserColor = find<HTMLInputElement>('#laser-color'),
    laserHold = find<HTMLInputElement>('#laser-hold'),
    laserWidth = find<HTMLInputElement>('#laser-width'),
    laserDuration = find<HTMLInputElement>('#laser-duration'),
    eraseWidth = find<HTMLInputElement>('#erase-width'),
    eraseParts = find<HTMLInputElement>('#erase-parts');
  const settings = [laserColor, laserHold, laserWidth, laserDuration, eraseWidth, eraseParts];
  const selection = find<HTMLElement>('#selection');

  const reader = partReader((code) => models?.region(code), add);
  const partsDialog = find<HTMLDialogElement>('#parts');
  const handle = find('#resize-part');
  const orbit = find('#rotate-part');
  const empty = find<HTMLElement>('#empty');
  const compact = matchMedia('(max-width:760px) and (orientation:portrait)');
  const uid = () =>
    crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  const undo: string[] = [],
    redo: string[] = [];
  const defaultView = () => ({
    x: 0,
    y: 0,
    zoom: 1,
  });
  let state: Board = { parts: [], marks: [], view: defaultView() };
  let pages = [state],
    index = 0;
  function hydrate(data: { pages: Board[]; index: number }) {
    if (
      !Array.isArray(data?.pages) ||
      !data.pages[data.index] ||
      !data.pages.every((p) => Array.isArray(p.parts) && Array.isArray(p.marks) && p.view?.zoom > 0)
    )
      return;
    // Older slides used the region code as their only identity.
    for (const page of data.pages) for (const p of page.parts) p.id ??= p.code;
    pages = data.pages;
    index = data.index;
    state = pages[index];
  }
  function snapshot() {
    pages[index] = state;
    return JSON.stringify({ pages, index });
  }
  try {
    for (const control of settings) {
      const value = localStorage.getItem(key + '.' + control.id);
      if (value === null) continue;
      if (control.type === 'checkbox') control.checked = value === 'true';
      else control.value = value;
    }
    const previous = JSON.parse(localStorage.getItem(key) || 'null');
    hydrate(previous?.parts ? { pages: [previous], index: 0 } : previous);
    color.value = localStorage.getItem(key + '.color') || color.value;
    width.value = localStorage.getItem(key + '.width') || width.value;
  } catch {
    saved.classList.add('failed');
    saved.dataset.tip = 'ذخیره‌سازی محلی در دسترس نیست.';
  }
  let tool = 'move',
    selected = '',
    frame = 0,
    presenting = false;
  const current = () => state.parts.find((p) => p.id === selected);
  function save() {
    try {
      localStorage.setItem(key, snapshot());
      for (const control of settings)
        localStorage.setItem(
          key + '.' + control.id,
          control.type === 'checkbox' ? String(control.checked) : control.value,
        );
      localStorage.setItem(key + '.color', color.value);
      localStorage.setItem(key + '.width', width.value);
      saved.classList.remove('failed');
      saved.dataset.tip = 'ذخیره شد · فقط روی این دستگاه · مشخصات بیمار را وارد نکنید.';
    } catch {
      saved.classList.add('failed');
      saved.dataset.tip = 'ذخیره نشد. فضای ذخیره‌سازی مرورگر را بررسی کنید.';
      status.textContent = saved.dataset.tip;
      status.hidden = false;
    }
  }
  const captions = find<HTMLElement>('#captions');
  let transition: { parts: Map<string, Piece>; view: View; start: number } | undefined;
  function beginTransition() {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    transition = {
      parts: new Map(state.parts.map((p) => [p.id, { ...p }])),
      view: { ...state.view },
      start: performance.now(),
    };
  }
  const picked = new Set<Item>();
  const box = find<HTMLElement>('#group-box');
  const toolbar = find<HTMLElement>('#group-tools');
  const grip = find('#resize-group');
  const marquee = find<HTMLElement>('#marquee');
  const allItems = (): Item[] => [...state.parts, ...state.marks];
  function selectionItems(): Item[] {
    const single = current() ?? keyboardMark;
    return picked.size ? [...picked] : single ? [single] : [];
  }
  function pickMany(items: Item[]) {
    select();
    for (const p of items) picked.add(p);
    state.marks.forEach((m, i) => {
      if (picked.has(m)) layer.children[i]?.classList.add('multi-picked');
    });
    request();
  }
  function toggleItem(item: Item) {
    const unit = expandGroups(allItems(), [item]);
    const next = new Set(selectionItems());
    const remove = next.has(item);
    for (const p of unit)
      if (remove) next.delete(p);
      else next.add(p);
    pickMany([...next]);
  }
  // Use world coordinates throughout, including for SVG annotations at non-unit zoom.
  function itemBounds(item: Item): Bounds {
    const { x, y } = item;
    if ('code' in item) return models?.bounds(item.id) ?? { left: x, top: y, right: x, bottom: y };
    const node = layer.children[state.marks.indexOf(item)] as SVGGElement;
    const note = node.querySelector<HTMLElement>('.note');
    const r = note
      ? { x: 0, y: 0, width: note.offsetWidth, height: note.offsetHeight }
      : node.getBBox();
    const k = item.scale ?? 1,
      pad = note ? 0 : item.width / 2;
    return {
      left: x + (r.x - pad) * k,
      top: y + (r.y - pad) * k,
      right: x + (r.x + r.width + pad) * k,
      bottom: y + (r.y + r.height + pad) * k,
    };
  }
  function world(px: number, py: number) {
    const { x, y, zoom } = state.view;
    return { x: x + (px - ink.clientWidth / 2) / zoom, y: y + (py - ink.clientHeight / 2) / zoom };
  }
  function drawBox(node: HTMLElement, b: Bounds) {
    const { x, y, zoom } = state.view;
    const left = ink.clientWidth / 2 + (b.left - x) * zoom,
      top = ink.clientHeight / 2 + (b.top - y) * zoom;
    const width = (b.right - b.left) * zoom,
      height = (b.bottom - b.top) * zoom;
    Object.assign(node.style, {
      left: left + 'px',
      top: top + 'px',
      width: width + 'px',
      height: height + 'px',
    });
    return { left, top, width, height };
  }
  function paintGroup() {
    box.hidden = toolbar.hidden = grip.hidden = !picked.size;
    if (!picked.size) return;
    const members = [...picked],
      group = members[0].group;
    const bound = !!group && members.every((p) => p.group === group);
    box.classList.toggle('bound', bound);
    find('#bind').hidden = bound || members.length < 2;
    find('#unbind').hidden = !members.some((p) => p.group);
    toolbar.querySelector('output')!.textContent = members.length.toLocaleString('fa-IR');
    const b = union(members.map(itemBounds)),
      pad = 7 / state.view.zoom;
    const r = drawBox(box, {
      left: b.left - pad,
      top: b.top - pad,
      right: b.right + pad,
      bottom: b.bottom + pad,
    });
    const w = ink.clientWidth,
      h = ink.clientHeight,
      limit = h - (compact.matches ? 182 : 78);
    toolbar.style.left =
      clamp(r.left + (r.width - toolbar.offsetWidth) / 2, 6, w - toolbar.offsetWidth - 6) + 'px';
    toolbar.style.top = clamp(r.top - 54, 68, limit - 43) + 'px';
    grip.style.left = clamp(r.left + r.width, 20, w - 20) + 'px';
    grip.style.top = clamp(r.top + r.height, 116, limit) + 'px';
  }
  function updateItems() {
    state.marks.forEach((m, i) => {
      if (picked.has(m))
        layer.children[i]?.setAttribute(
          'transform',
          `translate(${m.x} ${m.y}) scale(${m.scale ?? 1})`,
        );
    });
    request();
  }
  function moveItems(dx: number, dy: number) {
    for (const p of picked) {
      p.x += dx;
      p.y += dy;
    }
    updateItems();
  }
  function changeGroup(bind: boolean) {
    if (!picked.size || (bind && picked.size < 2)) return;
    edit(() => {
      const group = bind ? uid() : undefined;
      for (const item of picked) item.group = group;
      choose('move');
      if (!bind) select();
      find('#board-announcement').textContent = bind ? 'گروه ساخته شد' : 'گروه جدا شد';
    });
  }
  find('#bind').onclick = () => changeGroup(true);
  find('#unbind').onclick = () => changeGroup(false);
  function scaleItems(factor: number) {
    if (!picked.size) return;
    const b = union([...picked].map(itemBounds));
    edit(() => transform([...picked], (b.left + b.right) / 2, (b.top + b.bottom) / 2)(factor));
  }
  find('#reduce').onclick = () => scaleItems(1 / 1.2);
  find('#enlarge').onclick = () => scaleItems(1.2);
  let clipboard: Item[] = [];
  let copiedView = { ...state.view },
    pasteCount = 0;
  function duplicateItems(items: Item[]) {
    if (!items.length) return;
    edit(() => {
      const paste = items === clipboard;
      const offset = (36 * (paste ? 1 + (pasteCount++ % 5) : 1)) / state.view.zoom;
      const dx = paste ? state.view.x - copiedView.x : 0,
        dy = paste ? state.view.y - copiedView.y : 0;
      const copies = copyItems(items, uid, offset + dx, offset + dy);
      for (const copy of copies)
        if ('code' in copy) state.parts.push(copy);
        else state.marks.push(copy);
      choose('move');
      pickMany(copies);
    });
  }
  find('#copy-group').onclick = () => duplicateItems([...picked]);
  find('#delete-group').onclick = () => {
    if (picked.size)
      edit(() => {
        state.parts = state.parts.filter((p) => !picked.has(p));
        state.marks = state.marks.filter((p) => !picked.has(p));
        select();
      });
  };
  let stretching:
    | {
        id: number;
        before: string;
        resize: (k: number) => void;
        x: number;
        y: number;
        radius: number;
      }
    | undefined;
  grip.onpointerdown = (e) => {
    if (e.button !== 0 || !picked.size || drag || touches.size || stretching) return;
    e.preventDefault();
    const b = union([...picked].map(itemBounds)),
      origin = world(e.clientX, e.clientY);
    stretching = {
      id: e.pointerId,
      before: snapshot(),
      resize: transform([...picked], b.left, b.top),
      x: b.left,
      y: b.top,
      radius: Math.max(0.001, Math.hypot(origin.x - b.left, origin.y - b.top)),
    };
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove = (e) => {
    if (stretching?.id !== e.pointerId) return;
    const p = world(e.clientX, e.clientY);
    stretching.resize(Math.hypot(p.x - stretching.x, p.y - stretching.y) / stretching.radius);
    updateItems();
  };
  grip.onlostpointercapture = (e) => {
    if (stretching?.id !== e.pointerId) return;
    const before = stretching.before;
    stretching = undefined;
    commit(before);
  };

  function paint() {
    frame = 0;
    const { x, y, zoom } = state.view;
    layer.setAttribute(
      'transform',
      `translate(${ink.clientWidth / 2 - x * zoom} ${ink.clientHeight / 2 - y * zoom}) scale(${zoom})`,
    );
    let parts = state.parts;
    if (transition) {
      const { parts: from, view, start } = transition;
      const t = clamp((performance.now() - start) / 560, 0, 1);
      const mix = t * t * (3 - 2 * t);
      // Interpolate the projected position so zooming out does not sweep
      // the outer pieces beyond the viewport during the transition.
      const ratio = view.zoom / zoom;
      parts = parts.map((p) => {
        const a = from.get(p.id);
        if (!a) return p;
        return {
          ...p,
          x: p.x * mix + (x + (a.x - view.x) * ratio) * (1 - mix),
          y: p.y * mix + (y + (a.y - view.y) * ratio) * (1 - mix),
          scale: p.scale * mix + a.scale * ratio * (1 - mix),
          rx: p.rx * mix + a.rx * (1 - mix),
          ry: p.ry * mix + a.ry * (1 - mix),
          rz: (p.rz ?? 0) * mix + (a.rz ?? 0) * (1 - mix),
        };
      });
      if (t === 1) transition = undefined;
      else request();
    }
    models?.render(parts, state.view, selected, state.colored, state.hollow, picked);
    paintGroup();
    const bounds = selected && models?.bounds(selected);
    if (bounds) {
      const w = ink.clientWidth,
        h = ink.clientHeight;
      const right = w / 2 + (bounds.right - x) * zoom,
        bottom = h / 2 + (bounds.bottom - y) * zoom;
      const center = w / 2 + (current()!.x - x) * zoom,
        top = h / 2 + (bounds.top - y) * zoom;
      const maxY = h - (compact.matches ? 196 : 115);
      selection.style.left =
        clamp(center - selection.offsetWidth / 2, 10, w - selection.offsetWidth - 10) + 'px';
      selection.style.top = clamp(top - 60, 72, maxY) + 'px';
      reader.place();
      const left = w / 2 + (bounds.left - x) * zoom;
      const resizeX = clamp(Math.max(right + 12, center + 25), 74, w - 24);
      handle.style.left = resizeX + 'px';
      handle.style.top = clamp(bottom + 12, 122, maxY + 30) + 'px';
      if (!turning) {
        orbit.style.left = clamp(left - 12, 24, resizeX - 50) + 'px';
        orbit.style.top = handle.style.top;
      }
    }
    const note = selectedNote();
    if (note) {
      editing?.place();
      const node = noteNode(note);
      handle.hidden = !node;
      if (node) {
        const scale = (note.scale ?? 1) * zoom;
        const right = ink.clientWidth / 2 + (note.x - x) * zoom + node.offsetWidth * scale;
        const bottom = ink.clientHeight / 2 + (note.y - y) * zoom + node.offsetHeight * scale;
        handle.style.left = clamp(right + 8, 22, ink.clientWidth - 22) + 'px';
        handle.style.top =
          clamp(bottom + 8, 90, ink.clientHeight - (compact.matches ? 186 : 76)) + 'px';
      }
    } else if (!bounds) handle.hidden = true;
    if (state.labeled) {
      const w = ink.clientWidth,
        h = ink.clientHeight;
      parts.forEach((p, i) => {
        const label = captions.children[i] as HTMLElement;
        label.style.maxWidth = Math.max(62, 395 * zoom) + 'px';
        const bottom = models?.bounds(p.id)?.bottom ?? p.y;
        label.style.transform = `translate(${w / 2 + (p.x - x) * zoom}px,${h / 2 + (bottom - y) * zoom + 6}px) translateX(-50%)`;
      });
    }
    captions.hidden = !!transition;
    find('#actual').textContent = Math.round(zoom * 100).toLocaleString('fa-IR') + '٪';
    const spacing = 24 * zoom * 2 ** -Math.floor(Math.log2(zoom));
    stage.style.backgroundSize = spacing + 'px ' + spacing + 'px';
    stage.style.backgroundPosition = `calc(50% - ${x * zoom}px) calc(50% - ${y * zoom}px)`;
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function select(id = '') {
    picked.clear();
    marquee.hidden = true;
    layer.querySelectorAll('.multi-picked').forEach((n) => n.classList.remove('multi-picked'));
    deselectMark();
    selected = id;
    const code = current()?.code;
    const region = code && models?.region(code);
    selection.hidden = orbit.hidden = handle.hidden = !region;
    reader.select(region || undefined);
    request();
  }
  function refresh() {
    if (state.parts.length && !models && !loading) void load();
    empty.hidden = !!(state.parts.length || state.marks.length || tool !== 'move');
    find('#rejoin').disabled = find('#separate').disabled = !state.parts.some((p) => !p.group);
    find('#labels').disabled = !state.parts.length;
    find('#hollow').setAttribute('aria-pressed', String(!!state.hollow));
    find('#hollow span').textContent = state.hollow
      ? 'بازگشت به قطعات توپر'
      : 'نمای توخالی قشر مغز';
    find('#region-colors').setAttribute('aria-pressed', String(!!state.colored));
    find('#region-colors span').textContent = state.colored
      ? 'بازگشت به رنگ طبیعی بافت'
      : 'رنگ‌بندی ناحیه‌ها';
    find('#labels').setAttribute('aria-pressed', String(!!state.labeled));
    if (!editing) layer.replaceChildren(...state.marks.map(makeMark));
    captions.replaceChildren(
      ...(state.labeled
        ? state.parts.map((p) => {
            const label = document.createElement('span');
            label.textContent = models?.region(p.code)?.fa || '';
            return label;
          })
        : []),
    );
    if (picked.size) {
      const live = new Set(allItems());
      if ([...picked].some((p) => !live.has(p))) select();
    }
    if (!picked.size && !current()) select();
    if (picked.size)
      state.marks.forEach((m, i) =>
        layer.children[i].classList.toggle('multi-picked', picked.has(m)),
      );
    find('#prev').disabled = index === 0;
    find('#next').disabled = index === pages.length - 1;
    find('#clear').disabled = !state.parts.length && !state.marks.length;
    find('#discard').disabled = pages.length === 1;
    find<HTMLOutputElement>('#slides output').textContent =
      (index + 1).toLocaleString('fa-IR') + ' / ' + pages.length.toLocaleString('fa-IR');
    find('#undo').disabled = !undo.length;
    find('#redo').disabled = !redo.length;
    request();
  }
  function commit(before: string, rebuild = true) {
    if (before === snapshot()) return;
    undo.push(before);
    while (
      undo.length > 1 &&
      (undo.length > 50 || undo.reduce((sum, item) => sum + item.length, 0) > 6000000)
    )
      undo.shift();
    redo.length = 0;
    if (rebuild) refresh();
    else {
      // Inline edits preserve the DOM, so refresh action availability here.
      find('#clear').disabled = !state.parts.length && !state.marks.length;
      find('#undo').disabled = false;
      find('#redo').disabled = true;
    }
    save();
  }
  function edit(change: () => void) {
    const before = snapshot();
    change();
    commit(before);
  }
  function restore(from: string[], to: string[]) {
    if (!from.length) return;
    transition = undefined;
    to.push(snapshot());
    hydrate(JSON.parse(from.pop()!));
    select();
    refresh();
    save();
  }
  find('#undo').onclick = () => restore(undo, redo);
  find('#redo').onclick = () => restore(redo, undo);
  function showPage(i: number) {
    if (!pages[i]) return;
    transition = undefined;
    trail.clear();
    keyCursor.hidden = true;
    index = i;
    state = pages[i];
    select();
    refresh();
    save();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      stage.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 220 });
  }
  find('#prev').onclick = () => showPage(index - 1);
  find('#next').onclick = () => showPage(index + 1);
  find('#duplicate').onclick = () =>
    edit(() => {
      state = structuredClone(state);
      pages.splice(++index, 0, state);
      select();
    });
  const confirmation = find<HTMLDialogElement>('#confirm-clear');
  function confirmRemoval(discard: boolean) {
    const slide = state;
    const number = (index + 1).toLocaleString('fa-IR');
    find('#clear-title').textContent = discard
      ? `اسلاید ${number} حذف شود؟`
      : `محتوای اسلاید ${number} پاک شود؟`;
    find('#clear-detail').textContent = discard
      ? 'خود اسلاید و همهٔ قطعه‌ها، نوشته‌ها و طرح‌های آن حذف می‌شوند. اسلایدهای دیگر باقی می‌مانند.'
      : 'همهٔ قطعه‌ها، نوشته‌ها و طرح‌های این اسلاید پاک می‌شوند. اسلایدهای دیگر تغییری نمی‌کنند.';
    find('#confirm-action span').textContent = discard ? 'حذف اسلاید' : 'پاک کردن محتوا';
    confirmation.returnValue = '';
    confirmation.onclose = () => {
      if (confirmation.returnValue !== 'confirm' || state !== slide) return;
      edit(() => {
        if (discard) {
          if (pages.length < 2) return;
          pages.splice(index, 1);
          index = Math.min(index, pages.length - 1);
          state = pages[index];
        } else {
          state = { marks: [], parts: [], view: defaultView() };
        }
        transition = undefined;
        choose('move');
        select();
      });
    };
    confirmation.showModal();
  }
  find('#discard').onclick = () => confirmRemoval(true);
  find('#clear').onclick = () => confirmRemoval(false);
  find('#blank').onclick = () =>
    edit(() => {
      state = { parts: [], marks: [], view: defaultView() };
      pages.splice(++index, 0, state);
      choose('move');
      select();
    });
  find('#hollow').onclick = () => edit(() => (state.hollow = !state.hollow));
  find('#region-colors').onclick = () => edit(() => (state.colored = !state.colored));
  find('#labels').onclick = () => edit(() => (state.labeled = !state.labeled));
  find('#assemble').onclick = find('#start-brain').onclick = () => insertBrain(false);
  find('#add-grid').onclick = find('#start-grid').onclick = () => insertBrain(true);
  async function insertBrain(separated: boolean) {
    const page = state;
    const m = await load();
    if (!m || page !== state) return;
    edit(() => {
      const factor = Math.min(1.2, stage.clientWidth / 605, (stage.clientHeight - 140) / 495);
      const offset = state.parts.length ? Math.min(250, stage.clientWidth * 0.24) : 0;
      const scale = factor / state.view.zoom;
      const added = m.assembled.map((p) => ({
        ...p,
        id: uid(),
        scale: p.scale * scale,
        x: state.view.x + p.x * scale + offset / state.view.zoom,
        y: state.view.y + p.y * scale - (compact.matches ? 42 : 0) / state.view.zoom,
      }));
      const edge = Math.max(
        state.view.x + stage.clientWidth / (2 * state.view.zoom),
        ...state.parts.map((p) => m.bounds(p.id)?.right ?? p.x),
      );
      if (separated)
        arrange(added, state.parts.length || state.marks.length ? edge + 220 : undefined);
      else if (!state.parts.length) state.labeled = false;
      state.parts.push(...added);
      choose('move');
      select();
    });
  }
  find('#rejoin').onclick = () => {
    if (!models) return;
    const homes = new Map(models.assembled.map((p) => [p.code, p]));
    edit(() => {
      beginTransition();
      const scale = Math.min(1.2, stage.clientWidth / 605, (stage.clientHeight - 140) / 495);
      // Rejoin one copy of each surface patch and keep extra teaching specimens.
      for (const piece of state.parts) {
        if (piece.group) continue;
        const home = homes.get(piece.code);
        if (!home) continue;
        Object.assign(piece, {
          x: home.x * scale,
          y: home.y * scale - (compact.matches ? 42 : 0),
          rx: home.rx,
          ry: home.ry,
          initialYaw: home.ry,
          rz: 0,
          scale: home.scale * scale,
        });
        homes.delete(piece.code);
      }
      state.view = defaultView();
      state.labeled = false;
      select();
      choose('move');
    });
  };
  find('#separate').onclick = () =>
    edit(() => {
      beginTransition();
      arrange(state.parts.filter((p) => !p.group));
      select();
    });
  function arrange(parts: Piece[], left?: number) {
    const cols = Math.ceil(Math.sqrt((parts.length * stage.clientWidth) / stage.clientHeight));
    if (!cols) return;
    const center = left === undefined ? 0 : left + ((cols - 1) * 415) / 2;
    state.labeled = true;
    choose('move');
    const rows = Math.ceil(parts.length / cols);
    parts.forEach((p, i) => {
      p.x = center + ((i % cols) - (cols - 1) / 2) * 415;
      p.y = (Math.floor(i / cols) - (rows - 1) / 2) * 410;
      p.scale = 0.86;
    });
    state.view = {
      x: center,
      y: 0,
      zoom: Math.max(
        0.08,
        Math.min(
          (stage.clientWidth - (compact.matches ? 32 : 170)) / (cols * 415),
          (stage.clientHeight - (compact.matches ? 250 : 165)) / (rows * 410),
        ),
      ),
    };
    if (compact.matches) state.view.y = 42 / state.view.zoom;
    else state.view.x += 32 / state.view.zoom;
  }
  function choose(t: string) {
    laserPressed = false;
    tool = t;
    empty.hidden = !!(state.parts.length || state.marks.length || tool !== 'move');
    trail.clear();
    keyCursor.hidden = true;
    updateSettings();
    if (!['move', 'multi', 'rotate'].includes(t)) select();
    if (t === 'multi' && !picked.size) pickMany(selectionItems());
    document
      .querySelectorAll<HTMLButtonElement>('[data-tool]')
      .forEach((b) => b.setAttribute('aria-pressed', String(t === b.dataset.tool)));
    ink.style.cursor = ['laser', 'erase'].includes(t)
      ? 'none'
      : ['move', 'pan', 'rotate'].includes(t)
        ? 'grab'
        : 'crosshair';
  }
  document
    .querySelectorAll<HTMLButtonElement>('[data-tool]')
    .forEach((b) => (b.onclick = () => choose(b.dataset.tool!)));
  async function add(code: string) {
    const page = state;
    const m = await load();
    if (!m?.region(code) || state !== page) return;
    edit(() => {
      const delta = state.parts.length ? Math.min(230, stage.clientWidth * 0.19) : 0;
      const p = {
        id: uid(),
        code,
        x: state.view.x + delta / state.view.zoom,
        y: state.view.y - (compact.matches ? 42 : 0) / state.view.zoom,
        rx: 0,
        ry: -1.15,
        scale: Math.min(1, stage.clientWidth / 510) / state.view.zoom,
      };
      state.parts.push(p);
      select(p.id);
      choose('move');
    });
  }
  const query = partsDialog.querySelector('input')!;
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[\s\u200c\u064b-\u065f]/g, '');
  const options = Array.from(
    partsDialog.querySelectorAll<HTMLButtonElement>('[data-code]'),
    (button) => {
      button.onclick = () => {
        partsDialog.close();
        void add(button.dataset.code!);
      };
      return { button, term: normalize(button.textContent) };
    },
  );
  function filter() {
    const q = normalize(query.value);
    for (const { button, term } of options) button.hidden = !term.includes(q);
    partsDialog
      .querySelectorAll('section')
      .forEach((s) => (s.hidden = !s.querySelector('button:not([hidden])')));
    partsDialog.querySelector('p')!.hidden = options.some((o) => !o.button.hidden);
  }
  query.oninput = filter;
  query.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      options.find((o) => !o.button.hidden)?.button.click();
    }
  };
  find('#library').onclick = find('#start-part').onclick = () => {
    query.value = '';
    filter();
    partsDialog.showModal();
    query.focus();
  };
  const search = find<HTMLInputElement>('#shortcut-search');
  search.oninput = () => {
    const rows = document.querySelectorAll<HTMLElement>('#shortcuts>div');
    rows.forEach(
      (row) => (row.hidden = !normalize(row.textContent).includes(normalize(search.value))),
    );
    find('#no-shortcuts').hidden = !!document.querySelector('#shortcuts>div:not([hidden])');
  };
  find('#help').onclick = find('#menu-guide').onclick = () => {
    search.value = '';
    search.dispatchEvent(new Event('input'));
    find<HTMLDialogElement>('#instructions').showModal();
  };
  find('#more').addEventListener('click', () => find<HTMLElement>('#more').hidePopover());
  const part = new URLSearchParams(location.search).get('part');
  if (part)
    void add(part).then(() => {
      if (models) history.replaceState(history.state, '', location.pathname);
    });
  function note(x: number, y: number, text: string): Mark {
    const scale = 1 / state.view.zoom;
    const half = ink.clientWidth / 2;
    x = clamp(x, state.view.x + (12 - half) * scale, state.view.x + (half - 240) * scale);
    y = clamp(
      y,
      state.view.y + (65 - ink.clientHeight / 2) * scale,
      state.view.y + (ink.clientHeight / 2 - (compact.matches ? 290 : 200)) * scale,
    );
    return { x, y, text, scale, type: 'note', color: color.value, width: 1, points: [] };
  }
  function noteNode(mark: Mark) {
    return layer.children[state.marks.indexOf(mark)]?.querySelector<HTMLElement>('.note');
  }
  function settle(mark: Mark) {
    const node = noteNode(mark);
    if (!node || mark.plain || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    node.animate(
      [
        { transform: 'scale(1.045)' },
        { transform: 'scale(.974)', offset: 0.52 },
        { transform: 'scale(1)' },
      ],
      { duration: 245, easing: 'ease-out' },
    );
  }
  function resizeNote(mark: Mark, scale: number) {
    mark.scale = clamp(scale, 0.025, 64);
    noteNode(mark)
      ?.closest('g')
      ?.setAttribute('transform', `translate(${mark.x} ${mark.y}) scale(${mark.scale})`);
    editing?.sync();
    request();
  }
  function write(mark: Mark, point?: PointerEvent) {
    editing?.close();
    select();
    const before = snapshot();
    const fresh = !state.marks.includes(mark);
    if (fresh) {
      state.marks.push(mark);
      layer.append(makeMark(mark));
    }
    choose('move');
    const node = noteNode(mark)!;
    const editor = openNote(
      node,
      mark,
      save,
      () => {
        editing = undefined;
        noteObserver.disconnect();
        request();
        if (!mark.text?.trim()) {
          state.marks.splice(state.marks.indexOf(mark), 1);
          node.closest('g')?.remove();
          empty.hidden = !!(state.parts.length || state.marks.length || tool !== 'move');
          if (fresh) save();
        }
        // Preserve other notes and pointer targets during focus changes.
        commit(before, false);
      },
      (factor) => resizeNote(mark, (mark.scale ?? 1) * factor),
      point,
    );
    editing = { ...editor, mark };
    noteObserver.observe(node);
    request();
    if (fresh) settle(mark);
  }
  find('#explain').onclick = () => {
    edit(() => {
      const piece = current()!;
      const r = models!.region(piece.code)!;
      const box = models!.bounds(selected)!;
      const gap = 22 / state.view.zoom;
      const right = state.view.x + ink.clientWidth / 2 / state.view.zoom;
      const left = state.view.x - ink.clientWidth / 2 / state.view.zoom;
      const noteWidth = 228 / state.view.zoom;
      const x = clamp(
        box.right + gap + noteWidth < right ? box.right + gap : box.left - gap - noteWidth,
        left + gap,
        Math.max(left + gap, right - gap - noteWidth),
      );
      state.marks.push(note(x, piece.y - 60 / state.view.zoom, r.fa + '\n' + r.description));
      choose('move');
    });
    settle(state.marks.at(-1)!);
  };
  find('#clone').onclick = () =>
    edit(() => {
      const p = current()!;
      const copy = {
        ...p,
        id: uid(),
        x: p.x + 64 / state.view.zoom,
        y: p.y + 40 / state.view.zoom,
      };
      state.parts.push(copy);
      select(copy.id);
    });
  find('#remove').onclick = () =>
    edit(() => (state.parts = state.parts.filter((p) => p.id !== selected)));
  for (const [id, factor] of [
    ['larger', 1.2],
    ['smaller', 1 / 1.2],
  ] as const)
    find('#' + id).onclick = () =>
      edit(() => {
        const p = current()!;
        p.scale = clamp(p.scale * factor, 0.025, 64);
      });
  function zoom(factor: number, dx = 0, dy = 0) {
    zoomAround(state.view, factor, dx, dy);
    request();
  }
  function fitContent() {
    const boxes: Bounds[] = [];
    for (const p of state.parts) {
      const b = models?.bounds(p.id);
      if (b) boxes.push(b);
    }
    if (state.marks.length) {
      const b = layer.getBBox();
      boxes.push({ left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height });
      state.marks.forEach((m, i) => {
        if (m.type !== 'note') return;
        const node = layer.children[i].querySelector<HTMLElement>('.note')!;
        boxes.push({
          left: m.x,
          right: m.x + 228 * (m.scale ?? 1),
          top: m.y,
          bottom: m.y + node.offsetHeight * (m.scale ?? 1),
        });
      });
    }
    state.view = fitBounds(boxes, stage.clientWidth, stage.clientHeight, compact.matches);
    select();
  }
  find('#actual').onclick = () => {
    state.view.zoom = 1;
    request();
    save();
  };
  let turning: { id: number; x: number; y: number; before: string; moved: boolean } | undefined;
  function resetAngle() {
    const p = current();
    if (p) edit(() => Object.assign(p, { rx: 0, ry: p.initialYaw ?? -1.15, rz: 0 }));
  }
  orbit.onpointerdown = (e) => {
    if (e.button !== 0 || !current() || sizing || turning || drag || touches.size) return;
    turning = { id: e.pointerId, x: e.clientX, y: e.clientY, before: snapshot(), moved: false };
    orbit.setPointerCapture(e.pointerId);
  };
  orbit.onpointermove = (e) => {
    const p = current();
    if (!p || turning?.id !== e.pointerId) return;
    const dx = e.clientX - turning.x,
      dy = e.clientY - turning.y;
    if (!turning.moved && Math.hypot(dx, dy) < 4) return;
    turning.moved = true;
    models?.rotate(p, dx, dy);
    turning.x = e.clientX;
    turning.y = e.clientY;
    request();
  };
  orbit.onlostpointercapture = (e) => {
    if (turning?.id !== e.pointerId) return;
    const before = turning.before;
    turning = undefined;
    commit(before);
    request();
  };
  orbit.onpointerup = (e) => {
    if (turning?.id === e.pointerId && !turning.moved) {
      turning = undefined;
      resetAngle();
    }
  };
  orbit.onclick = (e) => {
    if (!e.detail) resetAngle();
  };
  let sizing:
    | { id: number; start: number; distance: number; before: string; x: number; y: number }
    | undefined;
  handle.onpointerdown = (e) => {
    const p = current() ?? selectedNote();
    if (!p || sizing || turning || drag || touches.size) return;
    e.preventDefault();
    const x = ink.clientWidth / 2 + (p.x - state.view.x) * state.view.zoom;
    const y = ink.clientHeight / 2 + (p.y - state.view.y) * state.view.zoom;
    sizing = {
      id: e.pointerId,
      start: p.scale ?? 1,
      distance: Math.max(1, Math.hypot(e.clientX - x, e.clientY - y)),
      before: snapshot(),
      x,
      y,
    };
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = (e) => {
    const p = current() ?? selectedNote();
    if (!p || sizing?.id !== e.pointerId) return;
    const scale = clamp(
      (sizing.start * Math.hypot(e.clientX - sizing.x, e.clientY - sizing.y)) / sizing.distance,
      0.025,
      64,
    );
    if ('type' in p) resizeNote(p, scale);
    else {
      p.scale = scale;
      request();
    }
  };
  handle.onlostpointercapture = (e) => {
    if (e.pointerId === sizing?.id) {
      if (!editing) commit(sizing.before, !selectedNote());
      sizing = undefined;
    }
  };
  find('#plus').onclick = () => {
    zoom(1.2);
    save();
  };
  find('#minus').onclick = () => {
    zoom(1 / 1.2);
    save();
  };
  find('#fit').onclick = () => {
    fitContent();
    request();
    save();
  };
  let timer = 0;
  let space = false;
  const keyCursor = find<HTMLElement>('#key-cursor');
  let kx = 0,
    ky = 0;
  let keyboardMark: Mark | undefined;
  function deselectMark() {
    layer.querySelector('.keyboard-selection')?.classList.remove('keyboard-selection');
    if (keyboardMark?.type === 'note') handle.hidden = true;
    keyboardMark = undefined;
  }
  function hold(value: boolean) {
    space = value;
    ink.classList.toggle('space-pan', value);
    trail.clear();
  }
  let laserPressed = false;
  function pointer(x: number, y: number, pressed = false) {
    if (space || drag?.pan) return;
    if (tool === 'laser')
      trail.move(
        x,
        y,
        laserColor.value,
        laserWidth.valueAsNumber,
        laserDuration.valueAsNumber * 1000,
        false,
        !laserHold.checked || laserPressed || !keyCursor.hidden,
      );
    if (tool === 'erase') trail.move(x, y, '#23554c', eraseWidth.valueAsNumber, 210, true, pressed);
  }
  ink.onwheel = (e) => {
    if ((e.target as Element).closest('textarea')) return;
    e.preventDefault();
    if (editing || drag || sizing || turning || stretching || touches.size) return;
    const rect = ink.getBoundingClientRect();
    zoom(
      Math.exp(-clamp(e.deltaY, -150, 150) * 0.002),
      e.clientX - rect.left - rect.width / 2,
      e.clientY - rect.top - rect.height / 2,
    );
    clearTimeout(timer);
    timer = window.setTimeout(save, 180);
  };
  let drag:
    | undefined
    | {
        id: number;
        before: string;
        lastX: number;
        lastY: number;
        mark?: Mark;
        part?: Piece;
        drawing?: boolean;
        lifted?: boolean;
        pan?: boolean;
        bundle?: boolean;
        toggle?: Item;
        area?: { x: number; y: number; add: boolean; endX: number; endY: number };
        erase?: (x: number, y: number) => void;
      };
  function hit(target: EventTarget | null) {
    const g = (target as Element)?.closest('g');
    return g && g !== layer ? state.marks[Array.from(layer.children).indexOf(g)] : undefined;
  }

  function point(e: PointerEvent): [number, number] {
    const rect = ink.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }
  const touches = new Map<number, [number, number]>();
  function gesture() {
    const [[ax, ay], [bx, by]] = [...touches.values()];
    return {
      x: (ax + bx - ink.clientWidth) / 2,
      y: (ay + by - ink.clientHeight) / 2,
      distance: Math.max(1, Math.hypot(ax - bx, ay - by)),
    };
  }
  function beginErase() {
    const rect = ink.getBoundingClientRect();
    const marks = state.marks.slice(),
      indices = marks.map((_, i) => i);
    const wipe = eraser(layer, eraseWidth.valueAsNumber, state.view.zoom);
    const scan = eraseParts.checked && state.parts.length ? models?.eraserMap() : undefined;
    const removed = new Set<string>();
    const erased = new Set<string>();
    return (x: number, y: number) => {
      wipe(x + rect.left, y + rect.top, indices);
      scan?.(x, y, eraseWidth.valueAsNumber / 2, removed);
      if (indices.length !== state.marks.length) state.marks = indices.map((i) => marks[i]);
      for (const id of removed) if (erased.has(id)) removed.delete(id);
      if (removed.size) {
        state.parts = state.parts.filter((p, i) => {
          if (!removed.has(p.id)) return true;
          if (state.labeled && captions.children[i])
            (captions.children[i] as HTMLElement).hidden = true;
          return false;
        });
        for (const id of removed) erased.add(id);
        removed.clear();
        if (state.labeled) for (const node of captions.querySelectorAll('[hidden]')) node.remove();
        request();
      }
    };
  }
  function begin(id: number, px: number, py: number, target?: Mark, shift = false) {
    if (transition || frame) {
      transition = undefined;
      cancelAnimationFrame(frame);
      paint();
    }
    if (space || tool === 'pan') {
      drag = { id, before: snapshot(), lastX: px, lastY: py, pan: true };
      return;
    }
    pointer(px, py, true);
    if (tool === 'laser') return;
    if (['move', 'multi', 'rotate'].includes(tool)) {
      const hitId = target ? undefined : models?.pick(px, py);
      const item = target ?? state.parts.find((p) => p.id === hitId);
      const multi = tool === 'multi' || shift;
      if (!item && multi) {
        const start = world(px, py);
        drag = {
          id,
          before: snapshot(),
          lastX: px,
          lastY: py,
          area: { ...start, endX: start.x, endY: start.y, add: shift },
        };
        return;
      }
      if (item && (multi || item.group || picked.has(item))) {
        const already = picked.has(item);
        if (multi && !already) toggleItem(item);
        else if (!already) pickMany(expandGroups(allItems(), [item]));
        drag = {
          id,
          before: snapshot(),
          lastX: px,
          lastY: py,
          bundle: true,
          toggle: multi && already ? item : undefined,
        };
        return;
      }
      if (item && 'code' in item) {
        select(item.id);
        drag = { id, before: snapshot(), lastX: px, lastY: py, part: item };
        return;
      }
    }
    deselectMark();
    const v = state.view,
      x = v.x + (px - ink.clientWidth / 2) / v.zoom,
      y = v.y + (py - ink.clientHeight / 2) / v.zoom;
    if (tool === 'note') {
      write(note(x - 114 / v.zoom, y - 60 / v.zoom, ''));
      return;
    }
    drag = { id, before: snapshot(), lastX: px, lastY: py };
    if (tool === 'erase') {
      drag.erase = beginErase();
      drag.erase(px, py);
      return;
    }
    if (tool === 'move' || tool === 'rotate') {
      select();
      drag.mark = target;
      drag.part = current();
      drag.pan = !drag.mark && !drag.part;
    } else {
      const mark = {
        type: tool,
        x,
        y,
        color: color.value,
        width: (width.valueAsNumber / v.zoom) * (tool === 'highlight' ? 5 : 1),
        points: [0, 0],
      };
      drag.mark = mark;
      drag.drawing = true;
      state.marks.push(mark);
      layer.append(makeMark(mark));
    }
  }
  function cancelDrag() {
    if (!drag) return;
    hydrate(JSON.parse(drag.before));
    drag = undefined;
    trail.clear();
    select();
    refresh();
  }
  function finish() {
    if (!drag) return;
    const gesture = drag;
    drag = undefined;
    if (gesture.area) {
      const { x, y, endX, endY, add } = gesture.area;
      const hits =
        Math.hypot(endX - x, endY - y) * state.view.zoom < 4
          ? []
          : allItems().filter((item) => {
              const b = itemBounds(item);
              return (
                b.right >= Math.min(x, endX) &&
                b.left <= Math.max(x, endX) &&
                b.bottom >= Math.min(y, endY) &&
                b.top <= Math.max(y, endY)
              );
            });
      pickMany(expandGroups(allItems(), [...(add ? selectionItems() : []), ...hits]));
      return;
    }
    if (gesture.toggle) {
      toggleItem(gesture.toggle);
      return;
    }
    if (gesture.lifted && gesture.mark) {
      noteNode(gesture.mark)?.classList.remove('lifted');
      commit(gesture.before);
      settle(gesture.mark);
      return;
    }
    if (gesture.erase) {
      const all = allItems(),
        counts = new Map<string, number>();
      for (const p of all) if (p.group) counts.set(p.group, (counts.get(p.group) ?? 0) + 1);
      for (const p of all) if (p.group && counts.get(p.group) === 1) delete p.group;
    }
    if (gesture.pan) save();
    else commit(gesture.before);
  }
  ink.onpointerdown = (e) => {
    if (e.button !== 0 || sizing || turning || stretching) return;
    if (editing && editing.node.contains(e.target as Node)) return;
    if (tool === 'note' && !space) e.preventDefault();
    laserPressed = true;
    if (drag?.id === -1) finish();
    keyCursor.hidden = true;
    if (e.pointerType === 'touch' && !presenting) {
      if (touches.size >= 2) return;
      touches.set(e.pointerId, point(e));
      ink.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        cancelDrag();
        trail.clear();
        return;
      }
    }
    if (drag) return;
    begin(e.pointerId, ...point(e), hit(e.target), e.shiftKey);
    if (drag || tool === 'laser') ink.setPointerCapture(e.pointerId);
  };
  ink.onpointermove = (e) => {
    if (drag?.id === -1 || editing) return;
    keyCursor.hidden = true;
    const [px, py] = point(e);
    if (touches.has(e.pointerId)) {
      const previous = touches.size === 2 ? gesture() : undefined;
      touches.set(e.pointerId, [px, py]);
      if (previous) {
        const now = gesture();
        zoomAround(
          state.view,
          now.distance / previous.distance,
          previous.x,
          previous.y,
          now.x,
          now.y,
        );
        request();
        return;
      }
    }
    if (drag && e.pointerId !== drag.id) return;
    const samples = drag?.erase || tool === 'laser' ? e.getCoalescedEvents?.() : undefined;
    if (samples?.length) for (const sample of samples) advance(...point(sample));
    advance(px, py);
  };
  function advance(px: number, py: number) {
    pointer(px, py, !!drag);
    if (!drag) return;
    const v = state.view,
      dx = (px - drag.lastX) / v.zoom,
      dy = (py - drag.lastY) / v.zoom;
    const { mark, part } = drag;
    if (drag.area) {
      const a = drag.area,
        p = world(px, py);
      a.endX = p.x;
      a.endY = p.y;
      marquee.hidden = false;
      drawBox(marquee, {
        left: Math.min(a.x, p.x),
        right: Math.max(a.x, p.x),
        top: Math.min(a.y, p.y),
        bottom: Math.max(a.y, p.y),
      });
    } else if (drag.bundle) {
      if (drag.toggle && Math.hypot(px - drag.lastX, py - drag.lastY) < 4) return;
      drag.toggle = undefined;
      moveItems(dx, dy);
    } else if (drag.erase)
      sweep(drag.lastX, drag.lastY, px, py, eraseWidth.valueAsNumber / 2, drag.erase);
    else if (mark) {
      const node = layer.children[state.marks.indexOf(mark)];
      if (mark.type === 'note' && !drag.lifted) {
        if (Math.hypot(px - drag.lastX, py - drag.lastY) < 4) return;
        drag.lifted = true;
      }
      if (drag.drawing) {
        const x = v.x + (px - ink.clientWidth / 2) / v.zoom - mark.x,
          y = v.y + (py - ink.clientHeight / 2) / v.zoom - mark.y;
        if (['pen', 'highlight'].includes(mark.type))
          mark.points.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
        else mark.points = [x, y];
        node.replaceWith(makeMark(mark));
      } else {
        if (drag.lifted) node.querySelector('.note')?.classList.add('lifted');
        mark.x += dx;
        mark.y += dy;
        node.setAttribute('transform', `translate(${mark.x} ${mark.y}) scale(${mark.scale ?? 1})`);
      }
    } else {
      if (part) {
        if (tool === 'rotate') {
          models?.rotate(part, px - drag.lastX, py - drag.lastY);
        } else {
          part.x += dx;
          part.y += dy;
        }
      } else {
        v.x -= dx;
        v.y -= dy;
      }
      request();
    }
    drag.lastX = px;
    drag.lastY = py;
  }
  ink.onlostpointercapture = (e) => {
    if (touches.delete(e.pointerId) && touches.size === 1) save();
    if (drag?.id === e.pointerId) finish();
  };
  ink.onpointerleave = () => trail.leave();
  ink.onpointerup = (e) => {
    laserPressed = false;
    if (drag?.id === e.pointerId && (drag.erase || drag.area)) advance(...point(e));
    if (drag?.id === e.pointerId && drag.mark?.type === 'note' && !drag.lifted && tool === 'move') {
      const mark = drag.mark;
      drag = undefined;
      write(mark, e);
    }
    if (e.pointerType !== 'mouse') trail.leave();
  };
  ink.onpointercancel = (e) => {
    laserPressed = false;
    if (drag?.id === e.pointerId) cancelDrag();
    trail.clear();
  };
  let lastTool = 'move';
  function present(value: boolean) {
    if (value === presenting) return;
    if (value) lastTool = tool;
    presenting = value;
    document.body.classList.toggle('presenting', value);
    find('#leave').hidden = find('#present-settings').hidden = !value;
    choose(value ? 'laser' : lastTool);
  }
  find('#present').onclick = () => present(true);
  find('#leave').onclick = () => present(false);
  function updateSettings() {
    document
      .querySelectorAll<HTMLButtonElement>('[data-laser]')
      .forEach((b) => (b.ariaPressed = String(b.dataset.laser === laserColor.value)));
    const laser = tool === 'laser',
      erase = tool === 'erase';
    find('#brush-title').textContent = laser
      ? 'اشاره‌گر لیزری'
      : erase
        ? 'پاک‌کن'
        : 'رنگ و ضخامت قلم';
    find('#laser-options').hidden = !laser;
    find('#erase-options').hidden = !erase;
    find('#swatches').hidden = find('#pen-size').hidden = laser || erase;
    const settingsLabel =
      (laser ? 'تنظیمات لیزر' : erase ? 'تنظیمات پاک‌کن' : 'رنگ و ضخامت قلم') + ' · ,';
    find('#settings').dataset.tip = settingsLabel;
    find('#settings').setAttribute('aria-label', settingsLabel);
    for (const c of [width, laserDuration, laserWidth, eraseWidth]) {
      const label =
        c === laserDuration
          ? c.valueAsNumber
            ? c.valueAsNumber.toLocaleString('fa-IR') + ' ثانیه'
            : 'خاموش'
          : c.valueAsNumber.toLocaleString('fa-IR') + ' پیکسل';
      c.nextElementSibling!.textContent = label;
      c.setAttribute('aria-valuetext', label);
    }
    setColor();
  }
  for (const c of settings) {
    c.oninput = () => {
      trail.clear();
      updateSettings();
    };
    c.onchange = save;
  }
  const brush = find<HTMLElement>('#brush');
  brush.addEventListener('toggle', () => {
    if (brush.matches(':popover-open')) {
      trail.clear();
      (tool === 'laser' ? laserWidth : tool === 'erase' ? eraseWidth : width).focus({
        preventScroll: true,
      });
    }
  });
  function focusMark(m: Mark) {
    keyboardMark = m;
    request();
    layer.children[state.marks.indexOf(m)]?.classList.add('keyboard-selection');
  }
  const announce = find<HTMLElement>('#board-announcement');
  function cycle(step: number) {
    tabFocus = false;
    const groups = new Set<string>();
    const all = allItems();
    const units = all.filter((item) => {
      if (!item.group) return true;
      if (groups.has(item.group)) return false;
      groups.add(item.group);
      return true;
    });
    const total = units.length;
    if (!total) return;
    const first = selectionItems()[0];
    const i = first
      ? units.findIndex((p) => p === first || (first.group && p.group === first.group))
      : step > 0
        ? -1
        : 0;
    const next = (i + step + total) % total;
    const item = units[next];
    choose('move');
    if (item.group) pickMany(expandGroups(all, [item]));
    else {
      select('code' in item ? item.id : '');
      if (!('code' in item)) focusMark(item);
    }
    const name =
      'code' in item
        ? models?.region(item.code)?.fa
        : item.text || find('[data-tool="' + item.type + '"]').ariaLabel;
    announce.textContent =
      (name || '') +
      ' · ' +
      (next + 1).toLocaleString('fa-IR') +
      ' از ' +
      total.toLocaleString('fa-IR');
    if (
      Math.abs(item.x - state.view.x) * state.view.zoom > ink.clientWidth / 2 - 70 ||
      Math.abs(item.y - state.view.y) * state.view.zoom > ink.clientHeight / 2 - 100
    ) {
      state.view.x = item.x;
      state.view.y = item.y;
      request();
      save();
    }
  }
  function cursor(dx = 0, dy = 0) {
    if (keyCursor.hidden) {
      kx = ink.clientWidth / 2;
      ky = ink.clientHeight / 2;
    }
    kx = clamp(kx + dx, 0, ink.clientWidth);
    ky = clamp(ky + dy, 0, ink.clientHeight);
    keyCursor.hidden = false;
    keyCursor.style.left = kx + 'px';
    keyCursor.style.top = ky + 'px';
    keyCursor.style.opacity = tool === 'laser' || tool === 'erase' ? '0' : '1';
    advance(kx, ky);
  }
  const arrows: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };
  const actions: Record<string, string> = {
    KeyG: 'assemble',
    KeyS: 'library',
    KeyX: 'separate',
    KeyQ: 'labels',
    KeyC: 'region-colors',
    KeyF: 'fit',
    Digit0: 'actual',
    Numpad0: 'actual',
    Equal: 'plus',
    NumpadAdd: 'plus',
    Minus: 'minus',
    NumpadSubtract: 'minus',
    KeyU: 'menu',
  };
  const modified: Record<string, string> = {
    KeyG: 'add-grid',
    KeyX: 'rejoin',
    KeyB: 'blank',
    KeyD: 'duplicate',
  };
  let tabFocus = false;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (editing && !(e.target as Element).closest('textarea,.note-actions,#resize-part'))
        editing.close();
      tabFocus = false;
      if (drag?.id === -1) finish();
    },
    true,
  );
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && space) hold(false);
  });
  window.addEventListener('blur', () => {
    laserPressed = false;
    hold(false);
    if (drag) finish();
    touches.clear();
  });
  window.onkeydown = (e) => {
    if (
      editing ||
      e.isComposing ||
      document.querySelector('dialog[open],:popover-open') ||
      sizing ||
      stretching ||
      turning ||
      touches.size ||
      (e.target as Element)?.closest?.('input,textarea,select,[contenteditable=true]')
    )
      return;
    const code = e.code,
      dir = arrows[code],
      mod = e.ctrlKey || e.metaKey;
    if (code === 'Tab') tabFocus = true;
    if (e.altKey) return;
    if (code === 'Escape') {
      if (drag) cancelDrag();
      else if (presenting) present(false);
      else {
        select();
        choose('move');
      }
      return;
    }
    if (drag && drag.id !== -1) return;
    if (mod && !presenting && !drag) {
      const items = selectionItems();
      if (code === 'KeyA') {
        e.preventDefault();
        choose('move');
        pickMany(allItems());
        return;
      }
      if (code === 'KeyG' && picked.size) {
        e.preventDefault();
        if (!e.repeat) changeGroup(!e.shiftKey);
        return;
      }
      if (code === 'KeyC' && items.length) {
        e.preventDefault();
        clipboard = structuredClone(items);
        copiedView = { ...state.view };
        pasteCount = 0;
        return;
      }
      if (code === 'KeyV' && clipboard.length) {
        e.preventDefault();
        if (!e.repeat) duplicateItems(clipboard);
        return;
      }
      if (code === 'KeyD' && items.length) {
        e.preventDefault();
        if (!e.repeat) duplicateItems(items);
        return;
      }
    }
    if (mod) {
      if (!presenting && !drag && ['KeyZ', 'KeyY'].includes(code)) {
        e.preventDefault();
        find(code === 'KeyY' || e.shiftKey ? '#redo' : '#undo').click();
      }
      return;
    }
    const control = (e.target as Element)?.closest?.('button,a');
    if (code === 'Space') {
      if (tabFocus && control && !space) return;
      e.preventDefault();
      if (!drag && !space) hold(true);
      return;
    }
    if (space && !dir) return;
    if (code === 'Enter' && tabFocus && control && !drag) return;
    if (drag && !dir && code !== 'Enter' && code !== 'NumpadEnter') {
      e.preventDefault();
      return;
    }
    if (
      !dir &&
      e.repeat &&
      !['Equal', 'Minus', 'BracketLeft', 'BracketRight', 'KeyJ', 'KeyK'].includes(code)
    )
      return;
    if (code === 'Slash' || code === 'F1') {
      e.preventDefault();
      find('#help').click();
      return;
    }
    if (code === 'Comma') {
      e.preventDefault();
      find(presenting ? '#present-settings' : '#settings').click();
      return;
    }
    if (code === 'KeyP' && e.shiftKey) {
      e.preventDefault();
      present(!presenting);
      return;
    }
    if (
      !drag &&
      (['PageDown', 'PageUp', 'Home', 'End'].includes(code) ||
        (presenting && dir && !e.shiftKey && !space))
    ) {
      e.preventDefault();
      showPage(
        code === 'Home'
          ? 0
          : code === 'End'
            ? pages.length - 1
            : index + (['PageDown', 'ArrowLeft', 'ArrowDown'].includes(code) ? 1 : -1),
      );
      return;
    }
    if (picked.size && !space && !presenting && !drag) {
      if (dir) {
        e.preventDefault();
        const distance = (e.shiftKey ? 40 : 8) / state.view.zoom;
        edit(() => moveItems(dir[0] * distance, dir[1] * distance));
        return;
      }
      const action: Record<string, string> = {
        KeyD: 'copy-group',
        Delete: 'delete-group',
        Backspace: 'delete-group',
        BracketLeft: 'reduce',
        BracketRight: 'enlarge',
      };
      if (action[code]) {
        e.preventDefault();
        find('#' + action[code]).click();
        return;
      }
    }
    if (dir) {
      e.preventDefault();
      const [dx, dy] = dir;
      const distance = e.shiftKey && !presenting ? 40 : 8;
      const mark = keyboardMark,
        part = current();
      if (space || tool === 'pan' || (tool === 'move' && !part && !mark)) {
        state.view.x += (dx * distance * 3) / state.view.zoom;
        state.view.y += (dy * distance * 3) / state.view.zoom;
        request();
        save();
      } else if (part || mark) {
        edit(() => {
          if (part && tool === 'rotate') {
            models?.rotate(part, dx * distance, dy * distance);
          } else {
            const item = part ?? mark!;
            item.x += (dx * distance) / state.view.zoom;
            item.y += (dy * distance) / state.view.zoom;
          }
        });
        if (mark) focusMark(mark);
      } else cursor(dx * distance, dy * distance);
      return;
    }
    if (['BracketLeft', 'BracketRight'].includes(code)) {
      e.preventDefault();
      const up = code === 'BracketRight';
      if (keyboardMark?.type === 'note') {
        const before = snapshot();
        resizeNote(keyboardMark, (keyboardMark.scale ?? 1) * (up ? 1.2 : 1 / 1.2));
        commit(before, false);
        return;
      }
      if (current()) {
        find(up ? '#larger' : '#smaller').click();
        return;
      }
      const size = tool === 'laser' ? laserWidth : tool === 'erase' ? eraseWidth : width;
      if (up) size.stepUp();
      else size.stepDown();
      updateSettings();
      save();
      return;
    }
    if (presenting) return;
    if (code === 'Enter' || code === 'NumpadEnter') {
      e.preventDefault();
      if (drag) finish();
      else if (current()) find('#read-part').click();
      else if (keyboardMark?.type === 'note') write(keyboardMark);
      else if (!['move', 'multi', 'pan', 'rotate', 'laser'].includes(tool)) {
        cursor();
        begin(-1, kx, ky);
      }
      return;
    }
    if (code === 'KeyR' && e.shiftKey && current()) {
      e.preventDefault();
      resetAngle();
      return;
    }
    if (code === 'KeyN' && e.shiftKey) {
      e.preventDefault();
      write(note(state.view.x - 114 / state.view.zoom, state.view.y - 60 / state.view.zoom, ''));
      return;
    }
    const action =
      (e.shiftKey ? modified : actions)[code] ?? (code === 'Equal' ? 'plus' : undefined);
    if (action) {
      tabFocus = false;
      e.preventDefault();
      find('#' + action).click();
      if (action === 'menu') find<HTMLAnchorElement>('#more a').focus();
      return;
    }
    if (code === 'KeyJ' || code === 'KeyK') {
      e.preventDefault();
      cycle(code === 'KeyJ' ? 1 : -1);
      return;
    }
    const toolName = toolKeys[code.replace(/^Key/, '')];
    if (toolName) {
      tabFocus = false;
      e.preventDefault();
      choose(toolName);
      ink.focus({ preventScroll: true });
      return;
    }
    const remove = code === 'Backspace' || code === 'Delete';
    if (current()) {
      const cmd = remove
        ? 'remove'
        : ({ KeyI: 'read-part', KeyD: 'clone', KeyT: 'explain' } as Record<string, string>)[code];
      if (cmd) {
        e.preventDefault();
        find('#' + cmd).click();
      }
    } else if (keyboardMark && (remove || code === 'KeyD')) {
      e.preventDefault();
      const mark = keyboardMark;
      edit(() => {
        if (remove) state.marks.splice(state.marks.indexOf(mark), 1);
        else
          state.marks.push({
            ...structuredClone(mark),
            x: mark.x + 32 / state.view.zoom,
            y: mark.y + 32 / state.view.zoom,
          });
      });
      if (!remove) focusMark(state.marks.at(-1)!);
    }
  };
  function setColor() {
    find<HTMLElement>('#board').style.setProperty(
      '--swatch',
      tool === 'laser' ? laserColor.value : tool === 'erase' ? '#648881' : color.value,
    );
  }
  document.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) => {
    b.onclick = () => {
      color.value = b.dataset.color!;
      setColor();
      save();
    };
  });
  document.querySelectorAll<HTMLButtonElement>('[data-laser]').forEach((b) => {
    b.onclick = () => {
      laserColor.value = b.dataset.laser!;
      updateSettings();
      save();
    };
  });
  width.oninput = updateSettings;
  color.oninput = setColor;
  updateSettings();
  color.onchange = width.onchange = save;
  window.addEventListener('pagehide', save);
  new ResizeObserver(request).observe(stage);
  refresh();
}
