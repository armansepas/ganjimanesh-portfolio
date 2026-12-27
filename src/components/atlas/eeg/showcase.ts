import { icon, iconButton } from '../icons';
import type { BrainAtlas } from '../brain-atlas';
import { Cap, sites } from './cap';
import {
  cases,
  compare,
  groups,
  recording,
  sampleAt,
  source,
  trace,
  type Recording,
} from './recordings';
import styles from './showcase.css?inline';

const fa = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 1 });
const regions: Record<string, string> = {
  Fp: 'قطب پیشانی',
  F: 'پیشانی',
  T: 'گیجگاهی',
  C: 'مرکزی',
  P: 'آهیانه‌ای',
  O: 'پس‌سری',
};
function siteLabel(name: string) {
  const prefix = name.replace(/[0-9z]/, '');
  const side = name.endsWith('z') ? 'خط میانی' : Number(name.at(-1)) % 2 ? 'چپ' : 'راست';
  return regions[prefix] + ' · ' + side;
}
function montage() {
  return `<div class="lab-map" dir="ltr" role="group" aria-label="الکترودهای کلاه از بالا، بینی در بالا">
    <svg viewBox="0 0 240 212" aria-hidden="true" fill="none" stroke="currentColor">
      <circle cx="120" cy="110" r="97"/><path d="M106 14L120 3L134 14M24 91Q6 74 12 110T24 130M216 91Q234 74 228 110T216 130"/>
      <path d="M23 110H217M120 13V207" stroke-dasharray="3 4" opacity=".5"/>
    </svg>
    ${Object.entries(sites)
      .map(
        ([name, [x, z]]) =>
          `<button data-site="${name}" data-tip="${siteLabel(name)}" aria-pressed="false" aria-label="${name} · ${siteLabel(name)}" style="left:${((120 + x * 50) / 240) * 100}%;top:${((110 - z * 50) / 212) * 100}%">${name}</button>`,
      )
      .join('')}
  </div>`;
}
const stages = ['آشنایی', 'کلاه', 'اتصال', 'ثبت', 'تحلیل', 'گزارش'];
const arrow = `
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 8H2m5-5L2 8l5 5"/>
  </svg>`;
const next = (label: string) =>
  `<button class="lab-next" data-next><span>${label}</span>${arrow}</button>`;
const back = iconButton('back', 'مرحلهٔ قبل', 'data-prev');

// Stack alternatives in one grid cell so wrapping is measured at the current font and width.
function message(name: string, alternatives: string[], current = '') {
  return `<p class="lab-message"><span data-${name} role="status">${current}</span>
    ${alternatives.map((text) => `<span aria-hidden="true">${text}</span>`).join('')}</p>`;
}

export function showcase(atlas: BrainAtlas, launch: HTMLButtonElement) {
  const root = atlas.root;
  const saved = {
    enabled: atlas.enabled,
    appearance: atlas.appearance,
    selected: atlas.selected,
    activeLayer: atlas.activeLayer,
    isolated: atlas.isolated,
    sliceValue: atlas.sliceValue,
    spread: atlas.spread,
    surfaceOpacity: atlas.surfaceOpacity,
    hasInteracted: atlas.hasInteracted,
  };
  const layerOpacity = atlas.overlays.opacity;
  atlas.overlays.opacity = new Map();
  const previousGoal = { ...atlas.goal, target: atlas.goal.target.clone() };
  const light = atlas.tissue.light.value,
    open = atlas.sections.open;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cap = new Cap();
  const panel = document.createElement('section');
  panel.className = 'lab';
  panel.setAttribute('aria-label', 'آزمایشگاه نوار مغز');
  panel.innerHTML = `
    <header><div><small>مهدیه گنجی‌منش · EEG</small><h2>آزمایشگاه نوار مغز</h2></div>
    ${iconButton('close', 'بازگشت به اطلس', 'data-exit')}</header>
    <div class="lab-model">
      <div class="lab-label" data-caption role="status"></div>
      <div class="lab-layers">
        <label hidden data-cap-control>کدری کلاه<input type="range" min="0" max="100" value="58" data-opacity aria-label="کدری کلاه"></label>
        ${iconButton('portrait', 'نمایش چهره', 'data-portrait aria-pressed="false"')}
        ${iconButton('inside', 'نمای درون مغز', 'data-inside aria-pressed="false"')}
        ${iconButton('reset', 'بازنشانی زاویهٔ دید', 'data-center')}
      </div>
    </div>
    <div class="lab-desk">
      <ol>${stages.map((s) => `<li>${s}</li>`).join('')}</ol>
      <div data-lesson></div>
    </div>`;
  const style = document.createElement('style');
  style.textContent = styles;
  panel.append(style);
  root.append(panel);
  root.classList.add('has-lab');
  atlas.scene.add(cap.group);
  atlas.hideHover();
  Object.assign(atlas, {
    enabled: new Set(),
    appearance: 'tissue',
    selected: null,
    activeLayer: null,
    isolated: false,
    sliceValue: 1,
    spread: 0,
    surfaceOpacity: 1,
    hasInteracted: false,
  });
  atlas.tissue.light.value = 1;
  atlas.rescaleSlice();
  atlas.resize();

  const get = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
    panel.querySelector<T>(selector)!;
  const page = get<HTMLElement>('[data-lesson]');
  const desk = get<HTMLElement>('.lab-desk');
  const opacity = get<HTMLInputElement>('[data-opacity]');
  const caption = get<HTMLElement>('[data-caption]');
  const signal = atlas.tissue.stimulus.value;
  let step = 0,
    lesson = cases[0],
    data: Recording | undefined;
  let inspected = '';
  let omitted = -1;
  let selectedAnswer: number | undefined;
  let prepared = false,
    skippedSetup = false,
    seconds = 0,
    playing = false,
    closed = false;
  let frame = 0,
    previous = 0,
    loading: AbortController | undefined;
  const completed = new Set<string>();
  const ready: string[] = [];
  const channel = () => lesson.channels[0];

  function recenter() {
    atlas.hasInteracted = true;
    if (atlas.showingHead) {
      atlas.goal.target.copy(atlas.home.target);
      atlas.goal.theta = step === 2 ? 0.48 : 0.17;
      atlas.goal.phi = step === 2 ? 0.94 : 1.47;
      atlas.goal.radius = atlas.home.radius;
      atlas.invalidate();
      return;
    }
    atlas.goal.target.set(0, 0, 0);
    atlas.goal.theta = step >= 3 ? lesson.view : 1.08;
    atlas.goal.phi = step === 2 ? 0.76 : 1.15;
    atlas.goal.radius =
      atlas.fitRadius * (step === 0 && !prepared ? 1.03 : step === 2 ? 1.54 : 1.34);
    atlas.invalidate();
  }
  function focusContact(name: string) {
    const { theta, phi } = cap.view(name);
    atlas.goal.theta = theta;
    atlas.goal.phi = phi;
    atlas.goal.target.set(0, 0, 0);
    if (atlas.showingHead) atlas.goal.radius = atlas.home.radius * 0.82;
    atlas.invalidate();
  }
  function close() {
    closed = true;
    cancelAnimationFrame(frame);
    loading?.abort();
    observer.disconnect();
    cap.dispose();
    signal.w = 0;
    panel.remove();
    root.classList.remove('has-lab');
    atlas.lab = undefined;
    Object.assign(atlas, saved);
    atlas.overlays.opacity = layerOpacity;
    atlas.sections.open = open;
    atlas.tissue.light.value = light;
    atlas.resize();
    Object.assign(atlas.goal, previousGoal);
    atlas.rescaleSlice();
    launch.focus({ preventScroll: true });
  }
  get('[data-center]').onclick = recenter;
  get('[data-exit]').onclick = close;
  opacity.oninput = () => {
    cap.opacity(+opacity.value / 100);
    atlas.invalidate();
  };
  const portrait = get('[data-portrait]');
  const setPortrait = (on: boolean) => {
    if (on) atlas.enabled.add('face').add('neck');
    else atlas.enabled.clear();
    if (portrait.dataset.tip !== 'نمایش چهره') {
      portrait.dataset.tip = 'نمایش چهره';
      portrait.setAttribute('aria-label', portrait.dataset.tip);
      caption.textContent = 'مدل سه‌بعدی را بچرخانید';
    }
    portrait.setAttribute('aria-pressed', String(on));
    cap.group.scale.set(on ? 1.13 : 1, on ? 1.19 : 1, on ? 1.2 : 1);
    cap.group.position.z = on ? 0.15 : 0;
    cap.group.position.x = on ? -0.025 : 0;
    atlas.updateHome();
    atlas.applyMaterials();
    recenter();
  };
  portrait.onclick = async () => {
    if (atlas.showingHead) return setPortrait(false);
    portrait.disabled = true;
    try {
      await Promise.all([atlas.overlays.load('face'), atlas.overlays.load('neck')]);
      if (!closed) setPortrait(true);
    } catch {
      portrait.dataset.tip = 'بارگیری چهره ناموفق بود. دوباره تلاش کنید.';
      portrait.setAttribute('aria-label', portrait.dataset.tip);
      caption.textContent = portrait.dataset.tip;
    } finally {
      portrait.disabled = false;
    }
  };
  const inside = get('[data-inside]');
  inside.onclick = async () => {
    if (atlas.showingHead) setPortrait(false);
    if (atlas.surfaceOpacity === 1) {
      inside.disabled = true;
      const loaded = await atlas.ensureInternal();
      inside.disabled = false;
      if (!loaded || closed) return;
      atlas.surfaceOpacity = 0.13;
    } else atlas.surfaceOpacity = 1;
    inside.dataset.tip = atlas.surfaceOpacity === 1 ? 'نمای درون مغز' : 'نمای کامل مغز';
    inside.setAttribute('aria-pressed', String(atlas.surfaceOpacity !== 1));
    atlas.applyMaterials();
  };
  const scrollByStep = new Map<number, number>();
  let returningToStep = false;
  function stage(n: number, title: string, html: string) {
    cancelAnimationFrame(frame);
    playing = false;
    scrollByStep.set(step, desk.scrollTop);
    step = n;
    inspected = '';
    signal.w = 0;
    get('[data-cap-control]').hidden = n === 0 && !prepared;
    panel.querySelectorAll('li').forEach((item, i) => {
      item.classList.toggle('done', i < n);
      if (i === n) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    page.innerHTML = `<div class="lab-title"><h3 tabindex="-1">${title}</h3>${n ? back : ''}</div>${html}`;
    if (n) get('[data-prev]').onclick = goBack;
    desk.scrollTop = returningToStep ? (scrollByStep.get(n) ?? 0) : 0;
    returningToStep = false;
    get('h3').focus({ preventScroll: true });
    recenter();
  }
  function animate(duration: number, draw: (t: number) => void, done: () => void) {
    const start = performance.now();
    function tick(now: number) {
      const t = reduced ? 1 : Math.min(1, (now - start) / duration);
      draw(t);
      atlas.invalidate();
      if (t < 1) frame = requestAnimationFrame(tick);
      else done();
    }
    tick(start);
  }
  function goBack() {
    returningToStep = true;
    switch (step) {
      case 1:
        cap.group.visible = false;
        return choose();
      case 2:
        return fit(true);
      case 3:
        loading?.abort();
        return skippedSetup ? choose() : contacts();
      case 4:
        return playback(true);
      case 5:
        cap.fit(1);
        return analysis();
    }
  }
  function choose() {
    data = undefined;
    omitted = -1;
    selectedAnswer = undefined;
    skippedSetup = prepared;
    if (prepared) cap.fit(1);
    else cap.group.visible = false;
    caption.textContent = prepared
      ? `${fa(completed.size)} از ${fa(cases.length)} ثبت بررسی شد`
      : 'مدل سه‌بعدی را بچرخانید';
    if (prepared) cap.lights(ready);
    stage(
      0,
      prepared ? 'یک ثبت دیگر را بررسی کنید' : 'کدام ثبت را ببینیم؟',
      `
      <p>دو برش چهارثانیه‌ای از یک نوار واقعی را مقایسه کنید.</p>
      <div class="lab-groups" role="group" aria-label="گروه سناریو">${groups.map((label, i) => `<button data-group="${i}" aria-pressed="${lesson.group === i}">${label}</button>`).join('')}</div>
      <div class="lab-options">${cases
        .map(
          (item, i) => `
        <button data-case="${i}" ${item.group === lesson.group ? '' : 'hidden'} aria-pressed="${lesson === item}"><b>${item.title}</b><span>${completed.has(item.id) ? icon('done', 14) + 'بررسی شد' : item.event}</span></button>`,
        )
        .join('')}</div>
      ${next(prepared ? 'پخش نمونه' : 'شروع آماده‌سازی')}
      ${prepared ? '<button data-restart>تکرار از ابتدا</button>' : ''}
      <p><span data-context role="status">${lesson.context}</span></p>
      <a class="lab-reading" href="/clinical/#memory">نوار مرجع در استراحت و نمونه‌های بالینی ←</a>
      <small>نمونه‌های پژوهشی PhysioNet · بدون ثبت اطلاعات شما یا تشخیص پزشکی</small>
      <details class="lab-check"><summary>نوار مغز چه چیزی را نشان می‌دهد؟</summary>
      <p>الکترودهای روی سر اختلاف ولتاژ را ثبت می‌کنند. به این ثبت EEG می‌گویند. در تحلیل کمی یا qEEG می‌توانیم سهم یک بازهٔ فرکانسی را در دو وضعیت بسنجیم. مثلاً آیا هنگام بستن چشم‌ها توان ریتم آلفا بیشتر شده است؟</p>
      <a href="/eeg/CREDITS.md" target="_blank" rel="noopener">فهرست قطعه‌ها و روش محاسبه ↗</a></details>`,
    );
    const tabs = page.querySelectorAll<HTMLButtonElement>('[data-group]');
    const options = page.querySelectorAll<HTMLButtonElement>('[data-case]');
    tabs.forEach(
      (tab, group) =>
        (tab.onclick = () => {
          if (group === lesson.group) return;
          tabs.forEach((item) => item.setAttribute('aria-pressed', String(item === tab)));
          options.forEach((item, i) => (item.hidden = cases[i].group !== group));
          options[cases.findIndex((item) => item.group === group)].click();
        }),
    );
    options.forEach(
      (btn, i) =>
        (btn.onclick = () => {
          lesson = cases[i];
          page
            .querySelectorAll('[data-case]')
            .forEach((item) => item.setAttribute('aria-pressed', String(item === btn)));
          get('[data-context]').textContent = lesson.context;
        }),
    );
    get('[data-next]').onclick = () => (prepared ? load() : fit());
    if (prepared) get('[data-restart]').onclick = () => fit();
  }
  function fit(returning = false) {
    prepared = skippedSetup = false;
    if (!returning) {
      ready.length = 0;
      inside.dataset.tip = 'نمای درون مغز';
      inside.setAttribute('aria-pressed', 'false');
      atlas.surfaceOpacity = 1;
      atlas.applyMaterials();
      opacity.value = '58';
      cap.opacity(0.58);
    }
    cap.lights([]);
    caption.textContent = 'کلاه الکترودها · آرایش شماتیک';
    stage(
      1,
      'قرار دادن کلاه ثبت',
      `
      <p>از روی نقشه یک الکترود را انتخاب کنید تا جای آن را روی کلاه ببینید. برای دیدن پوست سر، نشان چهره را زیر مدل بزنید.</p>
      ${montage()}
      <p class="lab-site" data-location role="status">نمای بالا · بینی در بالای نقشه</p>
      <small>آرایش آموزشی ۱۰–۲۰ · عدد فرد سمت چپ، عدد زوج سمت راست و z روی خط میانی است. تعداد کانال‌های ثبت اصلی ممکن است بیشتر باشد.</small>
      ${next('آماده‌سازی الکترودها')}`,
    );
    const button = get('[data-next]');
    if (returning) cap.fit(1);
    else {
      button.disabled = true;
      animate(
        1300,
        (t) => cap.fit(t),
        () => (button.disabled = false),
      );
    }
    const sitesOnMap = page.querySelectorAll<HTMLButtonElement>('[data-site]');
    sitesOnMap.forEach((site) => {
      site.onclick = () => {
        const name = site.dataset.site!;
        sitesOnMap.forEach((b) => b.setAttribute('aria-pressed', String(b === site)));
        get('[data-location]').textContent = name + ' · ' + siteLabel(name);
        cap.lights([], name);
        focusContact(name);
      };
    });
    button.onclick = contacts;
  }
  function contacts() {
    cap.fit(1);
    const targets = [...new Set([channel(), 'Cz', lesson.channels[2], lesson.channels[1]])].slice(
      0,
      3,
    );
    if (+opacity.value < 25) {
      opacity.value = '58';
      cap.opacity(0.58);
    }
    const instructions =
      'روی نام هر الکترود بزنید تا ژل اضافه شود. سبز شدن نشانهٔ تکمیل این تمرین است.';
    const connected =
      'هر سه اتصال آماده‌اند. تقویت‌کننده سیگنال‌های ضعیف را برای ثبت دیجیتال آماده می‌کند.';
    caption.textContent = 'ژل رسانا · بررسی تماس الکترودها';
    stage(
      2,
      'سه اتصال نمونه را آماده کنید',
      `
      <p>کارشناس از ژل رسانا برای بهتر شدن تماس الکترود با پوست سر استفاده می‌کند، امپدانس را می‌سنجد و اتصال به تقویت‌کنندهٔ پشت کلاه را بررسی می‌کند.</p>
      <div class="lab-contacts" dir="ltr">${targets.map((name) => `<button data-contact="${name}">${name}</button>`).join('')}</div>
      ${message('quality', [instructions, connected], instructions)}
      ${next('اتصال و شروع ثبت')}
      <small>این مرحله شبیه‌سازی است. در ثبت واقعی، تماس همهٔ الکترودها و کیفیت سیگنال بررسی می‌شود.</small>`,
    );
    const start = get('[data-next]');

    start.onclick = () => {
      prepared = true;
      if (data) playback(true);
      else void load();
    };
    const buttons = [...page.querySelectorAll<HTMLButtonElement>('[data-contact]')];
    function syncContacts() {
      cap.lights(ready);
      buttons.forEach((button, i) => {
        const done = ready.includes(targets[i]);
        button.disabled = done;
        button.classList.toggle('ok', done);
        button.innerHTML = targets[i] + (done ? icon('done', 15) : '');
      });
      start.disabled = ready.length !== targets.length;
      if (ready.length)
        get('[data-quality]').textContent = start.disabled
          ? `${fa(ready.length)} از ۳ اتصال آماده شد.`
          : connected;
    }
    syncContacts();
    buttons.forEach(
      (button, i) =>
        (button.onclick = () => {
          const name = targets[i];
          buttons.forEach((b) => (b.disabled = true));
          cap.lights(ready, name);
          focusContact(name);
          caption.textContent = name + ' · ' + siteLabel(name);
          animate(
            1050,
            (t) => cap.prepare(name, t),
            () => {
              ready.push(name);
              syncContacts();
            },
          );
        }),
    );
  }
  const monitor = () => `<div class="lab-screen" dir="ltr">
    <div><b data-sample>EEG &nbsp; / &nbsp; 04 CH</b><span>${lesson.rate} Hz</span><span data-time>0.0 / 8 s</span></div>
    <canvas role="img" aria-label="چهار کانال نوار مغز، خط میانی مرز دو بازه است"></canvas>
    <div><span>±${lesson.rate === 160 ? 250 : 80} µV</span><span dir="rtl">بازپخش · PhysioNet</span></div>
    </div>
    <div class="lab-legend" dir="ltr"><span dir="rtl">${lesson.before}</span><span dir="rtl">${lesson.after}</span></div>`;
  function paint() {
    const canvas = get<HTMLCanvasElement>('.lab-screen canvas');
    if (!canvas || !data) return;
    trace(canvas, lesson, data, seconds, inspected);
    const sample = get('[data-sample]');
    if (inspected) {
      const amplitude = sampleAt(data, lesson.channels.indexOf(inspected), seconds);
      sample.textContent = inspected + ' ' + amplitude.toFixed(1) + ' µV';
    } else if (!sample.textContent?.startsWith('EEG')) sample.textContent = 'EEG / 04 CH';
    get('[data-time]').textContent = seconds.toFixed(1) + ' / 8 s';
  }
  const observer = new ResizeObserver(paint);
  observer.observe(desk);
  function cue() {
    const task = seconds >= 4;
    const label = inspected
      ? inspected + ' · ' + siteLabel(inspected)
      : task
        ? `نمای شماتیک · ${lesson.area}`
        : 'بازهٔ اول · ' + lesson.before;
    if (caption.textContent !== label) caption.textContent = label;
    const [x, y, z] = lesson.point;
    signal.set(
      x,
      y,
      z,
      task && !inspected && lesson.group !== 3
        ? reduced
          ? 0.9
          : 0.95 + 0.22 * Math.sin(4 * seconds)
        : 0,
    );
    cap.lights(lesson.channels, inspected || (task ? channel() : ''));
    atlas.invalidate();
  }
  async function load() {
    data = undefined;
    caption.textContent = 'آماده‌سازی نمایشگر';
    stage(3, lesson.title, '<p role="status">در حال خواندن نمونهٔ ثبت‌شده…</p>');
    const request = new AbortController();
    loading = request;
    try {
      const result = await recording(lesson, request.signal);
      if (request.signal.aborted) return;
      data = result;
      playback();
    } catch {
      if (request.signal.aborted) return;
      stage(3, 'نمونه باز نشد', next('تلاش دوباره') + '<button data-cases>تغییر سناریو</button>');
      get('[data-next]').onclick = load;
      get('[data-cases]').onclick = choose;
    }
  }
  function playback(resume = false) {
    cap.fit(1);
    const before = `بازهٔ اول · ${lesson.before} — کارشناس پیش از مقایسه، اثر پلک زدن، حرکت و نویز را بررسی می‌کند.`;
    const after = `بازهٔ دوم · ${lesson.after} — کانال ${channel()} را دنبال کنید.`;
    if (!resume) seconds = reduced ? 1 : 0;
    stage(
      3,
      lesson.event,
      `${monitor()}
      <div class="lab-transport"><button data-play></button>
      <input type="range" aria-label="زمان بازپخش" min="0" max="8" step=".01" value="0" dir="ltr" data-scrub></div>
      <div class="lab-probes" dir="ltr" role="group" aria-label="تمرکز روی کانال">
        ${lesson.channels.map((name) => `<button data-probe="${name}" data-tip="${siteLabel(name)}" aria-pressed="false">${name}</button>`).join('')}
        <button data-speed aria-label="سرعت بازپخش" data-tip="تغییر سرعت بازپخش">1×</button>
      </div>
      <small data-probe-info role="status">برای پیدا کردن الکترود روی کلاه، نام کانال را بزنید.</small>
      ${message('event', [before, after])}
      ${next('مقایسهٔ کمی')}
      <small>خط طلایی مرز دو قطعه است. این قطعه‌ها ممکن است پیوسته نباشند. ${lesson.group === 3 ? 'در هر دو بازه دستور یکسان است.' : 'نور روی مدل فقط راهنمای آناتومی است و از روی امواج محاسبه نشده است.'}</small>`,
    );
    const play = get('[data-play]'),
      scrub = get<HTMLInputElement>('[data-scrub]');
    const analyze = get('[data-next]');
    analyze.onclick = analysis;
    let lastTask: boolean | undefined;
    let speed = 1;
    const pace = get('[data-speed]');
    pace.onclick = () => {
      speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
      pace.textContent = speed + '×';
      pace.setAttribute('aria-label', 'سرعت بازپخش ' + fa(speed) + ' برابر');
    };
    const probes = page.querySelectorAll<HTMLButtonElement>('[data-probe]');
    probes.forEach((button) => {
      button.onclick = () => {
        inspected = inspected === button.dataset.probe ? '' : button.dataset.probe!;
        probes.forEach((b) =>
          b.setAttribute('aria-pressed', String(inspected === b.dataset.probe)),
        );
        get('[data-probe-info]').textContent = inspected
          ? inspected + ' · ' + siteLabel(inspected) + ' · محل الکترود روی پوست سر'
          : 'برای پیدا کردن الکترود روی کلاه، نام کانال را بزنید.';
        if (inspected) focusContact(inspected);
        else recenter();
        draw();
      };
    });
    function draw() {
      paint();
      cue();
      scrub.value = String(seconds);
      analyze.disabled = seconds < 8;
      const task = seconds >= 4;
      if (task !== lastTask) {
        get('[data-event]').textContent = task ? after : before;
        lastTask = task;
      }
    }
    function tick(now: number) {
      if (!playing) return;
      if (now - previous >= 40) {
        seconds = Math.min(8, seconds + speed * Math.min(0.25, (now - previous) / 1000));
        previous = now;
        draw();
      }
      if (seconds === 8) toggle(false);
      else frame = requestAnimationFrame(tick);
    }
    function toggle(run: boolean) {
      cancelAnimationFrame(frame);
      playing = run;
      if (run && seconds === 8) {
        seconds = 0;
        draw();
      }
      play.dataset.tip = run ? 'مکث' : seconds === 8 ? 'پخش دوباره' : 'پخش';
      play.setAttribute('aria-label', play.dataset.tip);
      play.innerHTML = icon(run ? 'pause' : seconds === 8 ? 'reset' : 'play');
      if (run) {
        previous = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    play.onclick = () => toggle(!playing);
    scrub.oninput = () => {
      seconds = +scrub.value;
      toggle(false);
      draw();
    };
    draw();
    toggle(!resume && !reduced);
  }
  function comparison() {
    const {
      power: [a, b],
      changes,
    } = compare(data!.windows);
    return `<div class="lab-bars"><b>توان ${lesson.band} · <bdi>${channel()} · ${lesson.low}–${lesson.high} Hz</bdi></b>
    ${[a, b]
      .map(
        (
          v,
          i,
        ) => `<div><span>${i ? lesson.after : lesson.before}</span><bdi>${fa(v)} µV²</bdi></div>
      <div class="lab-track"><i style="width:${(v / Math.max(a, b)) * 100}%"></i></div>`,
      )
      .join('')}</div>
      <div class="lab-changes" dir="ltr">${changes.map((v, i) => `<span>${lesson.channels[i]}<b>${v > 0 ? '+' : '−'}${fa(Math.abs(v))}٪</b></span>`).join('')}</div>
      <small>تغییر میانگین توان در بازهٔ دوم نسبت به اول، برای هر کانال</small>`;
  }
  function sensitivity(index: number) {
    const { windows } = data!;
    const original = compare(windows).changes[0];
    const revised = compare(windows, index).changes[0];
    const direction = revised * original < 0 ? 'جهت تغییر برعکس شد.' : 'جهت تغییر همان است.';
    return `با کنار گذاشتن ثانیهٔ ${fa(index + 1)} از هر دو بازه، توان ${channel()} در بازهٔ دوم ${fa(Math.abs(revised))}٪ ${revised > 0 ? 'بیشتر' : 'کمتر'} است. ${direction}`;
  }
  function analysis() {
    const { windows } = data!;
    const { changes } = compare(windows);
    const rises = changes.filter((v) => v > 0).length;
    const reversals = [0, 1, 2, 3].filter((i) => compare(windows, i).changes[0] * changes[0] < 0);
    const challenge = lesson.group >= 2;
    const question = challenge
      ? `آیا با حذف یکی از چهار جفت ثانیه، جهت تغییر در ${channel()} برمی‌گردد؟`
      : 'کدام توصیف با هر چهار کانال سازگار است؟';
    const answers = challenge
      ? ['بله، در بعضی حذف‌ها', 'خیر، جهت ثابت است', 'از این ثبت می‌توان اضطراب را سنجید']
      : ['همه افزایش دارند', 'همه کاهش دارند', 'جهت‌ها متفاوت‌اند', 'فرد مضطرب شده است'];
    const answer = challenge ? (reversals.length ? 0 : 1) : rises === 4 ? 0 : rises === 0 ? 1 : 2;
    const evidence = challenge
      ? reversals.length
        ? sensitivity(reversals[0])
        : 'هر چهار حذف را که امتحان کنیم، اندازهٔ اختلاف عوض می‌شود ولی جهت آن ثابت می‌ماند.'
      : `از چهار کانال، ${fa(rises)} کانال افزایش و ${fa(4 - rises)} کانال کاهش دارند. این نتیجه فقط برای این دو قطعه است.`;
    const feedback = answers.map((_, i) =>
      i === answers.length - 1
        ? 'از این مقایسه نمی‌توان اضطراب یا افکار فرد را تشخیص داد. برای شناخت احساس او به گفت‌وگو و اطلاعات بیشتری نیاز داریم.'
        : (i === answer ? 'درست است. ' : 'دوباره بررسی کنید. ') + evidence,
    );
    stage(
      4,
      'از موج تا عدد',
      `
      <p>هر قطعهٔ چهارثانیه‌ای را به چهار پنجرهٔ یک‌ثانیه‌ای تقسیم کردیم و میانگین توان باند انتخابی را در کانال ${channel()} به دست آوردیم.</p>
      ${comparison()}
      <details class="lab-check" ${challenge || omitted >= 0 ? 'open' : ''}><summary>اگر یک ثانیه را کنار بگذاریم چه می‌شود؟</summary>
      <small>یک ثانیه را از هر دو قطعه موقتاً حذف کنید. این آزمایش حساسیت میانگین را نشان می‌دهد و به معنی وجود نویز در آن ثانیه نیست. اعداد بالا همیشه برای کل ثبت‌اند.</small>
      <div class="lab-omit">${[0, 1, 2, 3].map((i) => `<button data-omit="${i}" aria-pressed="${omitted === i}">ثانیهٔ ${fa(i + 1)}</button>`).join('')}</div>
      ${message('result', [0, 1, 2, 3].map(sensitivity), omitted >= 0 ? sensitivity(omitted) : '')}</details>
      <p>${question}</p>
      <div class="lab-quiz">${answers.map((text) => `<button>${text}</button>`).join('')}</div>
      ${message('feedback', feedback)}
      ${next('پایان ثبت و دریافت گزارش')}${iconButton('reset', 'بازپخش', 'data-replay')}`,
    );
    cue();
    get('[data-replay]').onclick = () => playback();
    const controls = page.querySelectorAll<HTMLButtonElement>('[data-omit]');
    controls.forEach(
      (button, i) =>
        (button.onclick = () => {
          omitted = i === omitted ? -1 : i;
          controls.forEach((b, j) => b.setAttribute('aria-pressed', String(j === omitted)));
          get('[data-result]').textContent = omitted < 0 ? '' : sensitivity(omitted);
        }),
    );
    const buttons = page.querySelectorAll<HTMLButtonElement>('.lab-quiz button');
    buttons.forEach(
      (button, i) =>
        (button.onclick = () => {
          selectedAnswer = i;
          get('[data-feedback]').textContent = feedback[i];
          buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
          buttons.forEach((b, j) => b.classList.toggle('ok', i === answer && i === j));
        }),
    );
    if (selectedAnswer !== undefined) buttons[selectedAnswer].click();
    get('[data-next]').onclick = report;
  }
  function report() {
    const {
      power: [a, b],
    } = compare(data!.windows);
    completed.add(lesson.id);
    stage(
      5,
      'گزارش آموزشی ثبت',
      `
      <div class="lab-receipt">
        <small>مهدیه گنجی‌منش · نمایش فرایند EEG / qEEG</small>
        <h4>${lesson.event}</h4>${monitor()}${comparison()}
        <p>در قطعهٔ دوم، توان باند ${lesson.band} در ${channel()} نسبت به قطعهٔ اول ${fa(Math.abs((b - a) / a) * 100)}٪ ${b > a ? 'بیشتر' : 'کمتر'} بود.</p>
        <p>${lesson.why}</p>
        ${omitted >= 0 ? `<p>آزمون حساسیت · ${sensitivity(omitted)}</p>` : ''}
        <p>پس از پایان ثبت، کارشناس کلاه و الکترودها را برمی‌دارد و ژل باقی‌مانده را پاک می‌کند.</p>
        <small>هر بازه ۴ ثانیه · میانگین توان طیفی با پنجرهٔ هان ۱ ثانیه‌ای · چهار کانال منتخب · محدودهٔ آموزشی مدل: ${lesson.area}</small>
        <small>نمونهٔ پژوهشی عمومی، بدون ارزیابی شخصی یا تشخیص اضطراب. <a href="${source(lesson)}" target="_blank" rel="noopener">PhysioNet · <bdi>${lesson.files}</bdi> ↗</a></small>
      </div>
      <a class="lab-reading" href="/encyclopedia/eeg/#${lesson.id}" target="_blank" rel="noopener">همین نمونه در دانشنامه ↗</a>
      <a class="lab-reading" href="/clinical/#memory">نوار مرجع و نمونه‌های بالینی ←</a>
      <button class="lab-next" data-print>${icon('print')} چاپ یا ذخیرهٔ PDF</button><button data-cases>سناریوی دیگر</button>${iconButton('reset', 'بازپخش', 'data-replay')}`,
    );
    seconds = 8;
    paint();
    cue();
    get('[data-cap-control]').hidden = true;
    cap.lights([]);
    animate(
      960,
      (t) => cap.fit(1 - t),
      () => {
        cap.group.visible = false;
        atlas.invalidate();
      },
    );
    get('[data-print]').onclick = () => window.print();
    get('[data-cases]').onclick = choose;
    get('[data-replay]').onclick = () => playback();
  }
  choose();
  return { close, recenter };
}
