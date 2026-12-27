import type { Region } from '../atlas/brain-atlas';

export function partReader(
  lookup: (code: string) => Region | undefined,
  insert: (code: string) => void,
) {
  const panel = document.querySelector<HTMLElement>('#part-reader')!;
  const trigger = document.querySelector<HTMLButtonElement>('#read-part')!;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    panel.querySelector<T>(selector)!;
  const body = get('.reader-body');
  const back = get<HTMLButtonElement>('[data-back]');
  const history: { region: Region; scroll: number; expanded: boolean }[] = [];
  let selected: Region | undefined;
  let preview = false;
  let timer = 0;
  const open = () => panel.matches(':popover-open');

  function place() {
    if (!open()) return;
    const rect = trigger.getBoundingClientRect();
    const w = panel.offsetWidth,
      h = panel.offsetHeight;
    const right = rect.right + 12;
    const left = rect.left - w - 12;
    const toolbar = trigger.parentElement!.getBoundingClientRect();
    const spaceLeft = toolbar.left - w - 12;
    let x = right + w <= innerWidth - 12 ? right : spaceLeft >= 12 ? spaceLeft : left;
    let y = rect.top - 40;
    if (x < 12) {
      x = (innerWidth - w) / 2;
      y = rect.top > innerHeight - rect.bottom ? rect.top - h - 10 : rect.bottom + 10;
      if (innerWidth <= 620) y = rect.top > innerHeight / 2 ? 12 : innerHeight - h - 12;
    }
    panel.style.left = Math.max(12, x) + 'px';
    panel.style.top = Math.max(12, Math.min(innerHeight - h - 12, y)) + 'px';
  }

  function thumbnail(selector: string, region: Region) {
    const tile = document.querySelector<HTMLElement>(`#parts [data-code="${region.code}"] i`);
    const image = get(selector);
    image.hidden = !tile;
    if (tile) image.style.backgroundPosition = tile.style.backgroundPosition;
  }

  function read(region: Region, scroll = 0, expanded = false) {
    back.hidden = history.length === 0;
    thumbnail('header i', region);
    get('h2').textContent = region.fa;
    get('bdi').textContent = region.name.split(':').at(-1)!.trim();
    get('[data-summary]').textContent = region.description;
    get('[data-detail]').textContent = region.detail;
    get('[data-example]').textContent = region.explore;
    get('[data-lesson]').textContent = region.lesson;
    const lesson = get<HTMLDetailsElement>('details');
    lesson.open = expanded;
    get<HTMLAnchorElement>('[data-source]').href = region.reference;
    get<HTMLAnchorElement>('[data-model]').href = '/#' + region.code;
    get('[data-note]').hidden = region !== selected;
    get('[data-insert]').hidden = region === selected;
    get('[data-insert]').onclick = () => {
      panel.hidePopover();
      insert(region.code!);
    };
    const next = lookup(region.next);
    const related = get('[data-related]');
    related.hidden = !next;
    if (next) {
      get('[data-related] strong').textContent = next.fa;
      thumbnail('[data-related] i', next);
      related.onclick = () => {
        history.push({ region, scroll: body.scrollTop, expanded: lesson.open });
        read(next);
        body.focus({ preventScroll: true });
      };
    }
    body.scrollTop = scroll;
  }

  function show(hover: boolean) {
    if (!selected || open()) return;
    preview = hover;
    history.length = 0;
    read(selected);
    panel.showPopover({ source: trigger });
    place();
    if (!hover) body.focus({ preventScroll: true });
  }
  back.onclick = () => {
    const previous = history.pop()!;
    read(previous.region, previous.scroll, previous.expanded);
    body.focus({ preventScroll: true });
  };
  get('[data-close]').onclick = () => {
    panel.hidePopover();
    trigger.focus({ preventScroll: true });
  };
  get('[data-note]').onclick = () => {
    panel.hidePopover();
    document.getElementById('explain')!.click();
  };
  function cancel() {
    clearTimeout(timer);
  }
  function leave() {
    cancel();
    if (preview)
      timer = window.setTimeout(() => {
        if (preview && open()) panel.hidePopover();
      }, 320);
  }
  trigger.onpointerenter = (event) => {
    cancel();
    if (event.pointerType === 'mouse' && !event.buttons && !open())
      timer = window.setTimeout(() => show(true), 340);
  };
  trigger.onpointerleave = panel.onpointerleave = leave;
  panel.onpointerenter = cancel;
  for (const event of ['pointerdown', 'focusin'])
    panel.addEventListener(event, () => {
      cancel();
      preview = false;
    });
  trigger.onclick = (event) => {
    event.preventDefault();
    cancel();
    if (!open()) show(false);
    else if (preview) {
      preview = false;
      body.focus({ preventScroll: true });
    } else panel.hidePopover();
  };
  panel.addEventListener('toggle', () => {
    trigger.ariaExpanded = String(open());
    if (!open()) {
      cancel();
      preview = false;
      history.length = 0;
    }
  });
  new ResizeObserver(place).observe(panel);
  window.addEventListener('resize', place);
  return {
    place,
    select(region?: Region) {
      cancel();
      if (open()) panel.hidePopover();
      selected = region;
      trigger.querySelector('span')!.textContent = region?.fa ?? '';
      trigger.setAttribute('aria-label', 'خواندن توضیح ' + (region?.fa ?? ''));
    },
  };
}
