import { makeSearch, excerpt, type SearchRow } from './search';

const rail = document.querySelector<HTMLElement>('.docs-rail')!;
const tree = document.querySelector<HTMLElement>('#docs-tree')!;
const scroll = tree.querySelector<HTMLElement>('.tree-scroll')!;
const drawer = document.querySelector<HTMLDialogElement>('.tree-drawer')!;
const search = document.querySelector<HTMLDialogElement>('.docs-search')!;
const input = search.querySelector('input')!;
const results = search.querySelector('nav')!;
const status = search.querySelector<HTMLElement>('[role=status]')!;
const expand = rail.querySelector<HTMLButtonElement>('[data-expand]')!;
const actions = rail.querySelector<HTMLElement>('.rail-actions')!;
const menuToggle = document.querySelector<HTMLElement>('.study-toggle')!;
const close = tree.querySelector<HTMLButtonElement>('[data-collapse]')!;
const mobile = matchMedia('(max-width: 960px)');
const key = 'atlas.guide.navigation.v1';
let collapsed = false;
const groups = Array.from(tree.querySelectorAll('details'));
try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  collapsed = !!saved.collapsed;
  for (const group of groups) if (saved.open?.includes(group.dataset.key)) group.open = true;
} catch {
  /* Reading remains available without storage. */
}
function save() {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ collapsed, open: groups.filter((g) => g.open).map((g) => g.dataset.key) }),
    );
  } catch {
    /* Optional layout preference. */
  }
}
for (const group of groups) group.addEventListener('toggle', save);

function reveal(link: Element | null) {
  if (!link || !scroll.clientHeight) return;
  const r = link.getBoundingClientRect(),
    box = scroll.getBoundingClientRect();
  if (r.top < box.top || r.bottom > box.bottom)
    scroll.scrollTop += r.top - box.top - scroll.clientHeight * 0.35;
}
function showActive() {
  reveal(
    tree.querySelector('.tree-scroll [aria-current="location"]') ||
      tree.querySelector('.tree-scroll [aria-current="page"]') ||
      tree.querySelector('.active'),
  );
}
let railMotion: Animation | undefined;
let readingPosition: ResizeObserver | undefined;
function stopMotion() {
  readingPosition?.disconnect();
  railMotion?.cancel();
  railMotion = undefined;
  rail.classList.remove('moving');
}
function layout() {
  stopMotion();
  drawer.close();
  if (mobile.matches) menuToggle.before(actions);
  else rail.prepend(actions);
  (mobile.matches ? drawer : rail).append(tree);
  rail.classList.toggle('mini', collapsed && !mobile.matches);
  expand.setAttribute('aria-expanded', String(!mobile.matches && !collapsed));
  showActive();
}
layout();
mobile.addEventListener('change', layout);
function toggleRail(minimize: boolean) {
  // Changing the column width reflows text above the viewport on long articles.
  const anchor = Array.from(
    document.querySelectorAll('main article :is(p,h2,summary), main section h2'),
  ).find(
    (el) => el.getBoundingClientRect().bottom > 75 && el.getBoundingClientRect().top < innerHeight,
  );
  const before = anchor?.getBoundingClientRect().top;
  const width = rail.getBoundingClientRect().width;
  const keepPosition = () => {
    if (!anchor || before === undefined) return;
    const delta = anchor.getBoundingClientRect().top - before;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
  };
  const pin = scrollY > 0;
  stopMotion();
  collapsed = minimize;
  const animate = matchMedia('(prefers-reduced-motion: no-preference)').matches;
  rail.classList.toggle('moving', animate);
  rail.classList.toggle('mini', minimize);
  expand.setAttribute('aria-expanded', String(!minimize));
  if (animate) {
    // Start at the displayed width, even when reversing mid-transition.
    const motion = rail.animate(
      [{ width: width + 'px' }, { width: getComputedStyle(rail).width }],
      {
        duration: 260,
        easing: 'cubic-bezier(.22,.75,.25,1)',
      },
    );
    railMotion = motion;
    if (pin) {
      readingPosition = new ResizeObserver(keepPosition);
      readingPosition.observe(rail);
    }
    motion.onfinish = () => {
      if (motion !== railMotion) return;
      stopMotion();
      if (pin) keepPosition();
    };
  } else if (pin) keepPosition();
  if (!minimize) showActive();
  save();
  (minimize ? expand : close).focus({ preventScroll: true });
}
expand.onclick = () => {
  if (mobile.matches) {
    drawer.showModal();
    expand.setAttribute('aria-expanded', 'true');
    showActive();
  } else toggleRail(false);
};
close.onclick = () => {
  if (mobile.matches) drawer.close();
  else toggleRail(true);
};
drawer.onclose = () => expand.setAttribute('aria-expanded', String(!mobile.matches && !collapsed));
tree.addEventListener('click', (e) => {
  if ((e.target as Element).closest('a')) drawer.close();
});
const localLinks = Array.from(
  tree.querySelectorAll<HTMLAnchorElement>('details[open] a[href*="#"]'),
).filter((a) => a.pathname === location.pathname);
function setLocation(hash: string) {
  for (const a of localLinks) {
    if (a.hash === hash) {
      a.setAttribute('aria-current', 'location');
      if (a.closest('details')?.open) reveal(a);
    } else a.removeAttribute('aria-current');
  }
}
setLocation(location.hash);
window.addEventListener('hashchange', () => setLocation(location.hash));
document.addEventListener('guide-section', (event) =>
  setLocation((event as CustomEvent<string>).detail),
);

if (document.getElementById('handbook')) {
  const sections = Array.from(
    tree.querySelectorAll<HTMLAnchorElement>('.tree-jumps a'),
    (link) => ({
      link,
      target: document.getElementById(link.hash.slice(1))!,
    }),
  );
  let activeSection = -1;
  const chapters = groups
    .map((group) => ({
      label: group.querySelector('summary')!,
      section: document.getElementById(group.dataset.key!.slice(1)),
    }))
    .filter((item) => item.section);
  let current = -1;
  function markChapter() {
    const line = Math.max(innerHeight * 0.35, 96);
    const sectionIndex = sections.findLastIndex(
      ({ target }) => target.getClientRects().length && target.getBoundingClientRect().top <= line,
    );
    if (sectionIndex !== activeSection) {
      sections[activeSection]?.link.removeAttribute('aria-current');
      sections[sectionIndex]?.link.setAttribute('aria-current', 'location');
      activeSection = sectionIndex;
    }
    const index = chapters.findLastIndex(
      ({ section }) =>
        section!.getClientRects().length && section!.getBoundingClientRect().top <= line,
    );
    if (current === index) return;
    chapters[current]?.label.removeAttribute('aria-current');
    current = index;
    const label = chapters[index]?.label;
    if (label) {
      label.setAttribute('aria-current', 'location');
      reveal(label);
    }
  }
  window.addEventListener('scroll', markChapter, { passive: true });
  window.addEventListener('pageshow', markChapter);
  window.addEventListener('resize', markChapter);
  markChapter();
  document.querySelector('#search-label input')?.addEventListener('input', markChapter);
}
let finder: ReturnType<typeof makeSearch> | undefined;
let pending: Promise<void> | undefined;
let selected = -1;
function renderResults() {
  selected = -1;
  results.replaceChildren();
  const q = input.value.trim();
  if (!q) {
    status.textContent = 'نام، مخفف یا پرسش خود را به فارسی یا انگلیسی بنویسید.';
    return;
  }
  if (!finder) return;
  const hits = finder(q);
  status.textContent = hits.length
    ? hits.length.toLocaleString('fa-IR') + ' نتیجه'
    : 'نتیجه‌ای پیدا نشد. واژهٔ کوتاه‌تری را امتحان کنید.';
  const list = document.createDocumentFragment();
  for (const [title, href, chapter, aliases, body] of hits) {
    const a = document.createElement('a'),
      hint = document.createElement('small');
    a.href = href;
    hint.textContent = chapter;
    a.append(title, hint);
    const snippet = excerpt(q, title, aliases, body);
    if (snippet) {
      const line = document.createElement('span');
      line.textContent = snippet;
      a.append(line);
    }
    list.append(a);
  }
  results.append(list);
  results.scrollTop = 0;
}
function openSearch() {
  drawer.close();
  document.querySelector<HTMLElement>('#study-links:popover-open')?.hidePopover();
  if (!search.open) search.showModal();
  input.focus();
  input.select();
  if (finder) {
    renderResults();
    return;
  }
  status.textContent = 'در حال آماده‌سازی جست‌وجو…';
  pending ??= fetch('/encyclopedia-search.json')
    .then(async (response) => {
      if (!response.ok) throw Error();
      finder = makeSearch((await response.json()) as SearchRow[]);
      renderResults();
    })
    .catch(() => {
      pending = undefined;
      status.textContent = 'جست‌وجو بارگیری نشد. دوباره امتحان کنید.';
    });
}
document
  .querySelectorAll<HTMLButtonElement>('[data-search]')
  .forEach((b) => (b.onclick = openSearch));
if (/Mac|iPhone|iPad/.test(navigator.platform)) tree.querySelector('kbd')!.textContent = '⌘ K';
search.querySelector('button')!.onclick = () => search.close();
results.addEventListener('click', (event) => {
  if ((event.target as Element).closest('a')) search.close();
});
input.oninput = renderResults;
input.onkeydown = (event) => {
  const links = results.querySelectorAll('a');
  if (!links.length || event.isComposing) return;
  if (event.key === 'Enter') links[Math.max(0, selected)].click();
  if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  links[selected]?.removeAttribute('data-selected');
  selected =
    event.key === 'ArrowDown'
      ? (selected + 1) % links.length
      : selected <= 0
        ? links.length - 1
        : selected - 1;
  links[selected].setAttribute('data-selected', '');
  links[selected].scrollIntoView({ block: 'nearest' });
};
document.addEventListener('keydown', (event) => {
  if (
    (event.ctrlKey || event.metaKey) &&
    event.code === 'KeyK' &&
    !event.shiftKey &&
    !event.altKey &&
    !document.querySelector('.reading-preview[open]')
  ) {
    event.preventDefault();
    openSearch();
  }
});
for (const dialog of [drawer, search]) {
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      dialog.close();
  };
}
