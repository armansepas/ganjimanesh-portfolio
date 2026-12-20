import type { BrainAtlas } from '../brain-atlas';
import { Cap } from './cap';
import { cases, compare, groups, recording, source, trace, type Recording } from './recordings';
import styles from './showcase.css?inline';

const fa = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 1 });
const stages = ['آشنایی', 'کلاه', 'اتصال', 'ثبت', 'تحلیل', 'گزارش'];
const arrow = `
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 8H2m5-5L2 8l5 5"/>
  </svg>`;
const next = (label: string) =>
  `<button class="lab-next" data-next><span>${label}</span>${arrow}</button>`;
const back = `<button data-prev>${arrow}<span>مرحلهٔ قبل</span></button>`;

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
    <header><div><small>مهدیه گنجی‌منش · نمایش تعاملی</small><h2>آزمایشگاه نوار مغز</h2></div>
    <button data-exit>بازگشت به اطلس ×</button></header>
    <div class="lab-model">
      <div class="lab-label" data-caption role="status"></div>
      <div class="lab-layers">
        <label hidden data-cap-control>کدری کلاه<input type="range" min="0" max="100" value="58" data-opacity aria-label="کدری کلاه"></label>
        <button data-portrait aria-pressed="false">چهره</button>
        <button data-inside>نمای درون مغز</button>
        <button data-center aria-label="بازنشانی زاویهٔ دید">↺</button>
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
      atlas.home.radius * (step === 0 && !prepared ? 1.03 : step === 2 ? 1.54 : 1.34);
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
    portrait.setAttribute('aria-pressed', String(on));
    cap.group.scale.set(on ? 1.13 : 1, on ? 1.19 : 1, on ? 1.2 : 1);
    cap.group.position.z = on ? 0.09 : 0;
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
      portrait.textContent = 'تلاش دوباره';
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
    inside.textContent = atlas.surfaceOpacity === 1 ? 'نمای درون مغز' : 'نمای کامل مغز';
    inside.setAttribute('aria-pressed', String(atlas.surfaceOpacity !== 1));
    atlas.applyMaterials();
  };
  function stage(n: number, title: string, html: string) {
    cancelAnimationFrame(frame);
    playing = false;
    step = n;
    signal.w = 0;
    get('[data-cap-control]').hidden = n === 0 && !prepared;
    panel.querySelectorAll('li').forEach((item, i) => {
      item.classList.toggle('done', i < n);
      if (i === n) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    page.innerHTML = `<div class="lab-title"><h3 tabindex="-1">${title}</h3>${n ? back : ''}</div>${html}`;
    if (n) get('[data-prev]').onclick = goBack;
    desk.scrollTop = 0;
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
    caption.textContent = prepared
      ? `${fa(completed.size)} از ${fa(cases.length)} ثبت بررسی شد`
      : 'مدل سه‌بعدی را بچرخانید';
    if (prepared) cap.lights(ready);
    stage(
      0,
      prepared ? 'یک ثبت دیگر را بررسی کنید' : 'از آماده‌سازی تا تحلیل امواج',
      `
      <p>ارزیابی الکتروفیزیولوژیک مغز با ثبت اختلاف پتانسیل الکتریکی روی پوست سر (EEG) آغاز می‌شود. در تحلیل کمی (qEEG) ویژگی‌هایی مثل توان یک بازهٔ فرکانسی را مقایسه می‌کنیم.</p>
      <div class="lab-groups" role="group" aria-label="گروه سناریو">${groups.map((label, i) => `<button data-group="${i}" aria-pressed="${lesson.group === i}">${label}</button>`).join('')}</div>
      <div class="lab-options">${cases
        .map(
          (item, i) => `
        <button data-case="${i}" ${item.group === lesson.group ? '' : 'hidden'} aria-pressed="${lesson === item}"><b>${item.title}</b><span>${completed.has(item.id) ? '✓ بررسی شد' : item.event}</span></button>`,
        )
        .join('')}</div>
      ${message(
        'context',
        cases.map((item) => item.context),
        lesson.context,
      )}
      ${next(prepared ? 'پخش نمونه' : 'شروع آماده‌سازی')}
      ${prepared ? '<button data-restart>تکرار از ابتدا</button>' : ''}
      <small>بازپخش ثبت‌های پژوهشی PhysioNet با مدل آموزشی. این نمایش داده‌ای از شما نمی‌گیرد و برای تشخیص یا خواندن افکار نیست. <a href="/eeg/CREDITS.md" target="_blank" rel="noopener">منابع و روش محاسبه ↗</a></small>`,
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
      inside.textContent = 'نمای درون مغز';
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
      <p>ابتدا کارشناس هدف ثبت را توضیح می‌دهد و اندازهٔ سر و جای الکترودها را بررسی می‌کند. با دکمهٔ «چهره» می‌توانید جای کلاه روی سر را ببینید یا چهره را برای بررسی مغز پنهان کنید.</p>
      <p>الکترودها روی پوست سر قرار می‌گیرند و اختلاف ولتاژ را دریافت می‌کنند. برای دیدن زیر کلاه، کدری آن را با لغزنده تغییر دهید.</p>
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
    button.onclick = contacts;
  }
  function contacts() {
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
        button.textContent = targets[i] + (done ? ' ✓' : '');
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
          atlas.goal.theta =
            name === 'C3' || name === 'P3' ? -0.98 : name === 'O1' ? -2.7 : name === 'C4' ? 1 : 0.2;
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
    <div><b>EEG &nbsp; / &nbsp; 04 CH</b><span>${lesson.rate} Hz</span><span data-time>0.0 / 8 s</span></div>
    <canvas role="img" aria-label="چهار کانال نوار مغز، خط میانی مرز دو بازه است"></canvas>
    <div><span>±${lesson.rate === 160 ? 250 : 80} µV</span><span dir="rtl">بازپخش · PhysioNet</span></div>
    </div>
    <div class="lab-legend" dir="ltr"><span dir="rtl">${lesson.before}</span><span dir="rtl">${lesson.after}</span></div>`;
  function paint() {
    const canvas = get<HTMLCanvasElement>('.lab-screen canvas');
    if (!canvas || !data) return;
    trace(canvas, lesson, data, seconds);
    get('[data-time]').textContent = seconds.toFixed(1) + ' / 8 s';
  }
  const observer = new ResizeObserver(paint);
  observer.observe(desk);
  function cue() {
    const task = seconds >= 4;
    const label = task ? `نمای شماتیک · ${lesson.area}` : 'بازهٔ اول · ' + lesson.before;
    if (caption.textContent !== label) caption.textContent = label;
    const [x, y, z] = lesson.point;
    signal.set(
      x,
      y,
      z,
      task && lesson.group !== 3 ? (reduced ? 0.9 : 0.95 + 0.22 * Math.sin(4 * seconds)) : 0,
    );
    cap.lights(lesson.channels, task ? channel() : '');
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
      ${message('event', [before, after])}
      ${next('مقایسهٔ کمی')}
      <small>خط طلایی مرز دو قطعه است. این قطعه‌ها ممکن است پیوسته نباشند. ${lesson.group === 3 ? 'در هر دو بازه دستور یکسان است.' : 'نور روی مدل فقط راهنمای آناتومی است و از روی امواج محاسبه نشده است.'}</small>`,
    );
    const play = get('[data-play]'),
      scrub = get<HTMLInputElement>('[data-scrub]');
    const analyze = get('[data-next]');
    analyze.onclick = analysis;
    let lastTask: boolean | undefined;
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
        seconds = Math.min(8, seconds + Math.min(0.25, (now - previous) / 1000));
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
      play.textContent = run ? 'مکث' : seconds === 8 ? 'پخش دوباره' : 'پخش';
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
      <p>هر قطعهٔ چهارثانیه‌ای را به چهار پنجرهٔ یک‌ثانیه‌ای تقسیم کردیم و میانگین توان باند انتخابی را در کانال طلایی به دست آوردیم.</p>
      ${comparison()}
      <details class="lab-check" ${challenge || omitted >= 0 ? 'open' : ''}><summary>اگر یک ثانیه را کنار بگذاریم چه می‌شود؟</summary>
      <small>یک ثانیه را از هر دو قطعه موقتاً حذف کنید. این آزمایش حساسیت میانگین را نشان می‌دهد و به معنی وجود نویز در آن ثانیه نیست. اعداد بالا همیشه برای کل ثبت‌اند.</small>
      <div class="lab-omit">${[0, 1, 2, 3].map((i) => `<button data-omit="${i}" aria-pressed="${omitted === i}">ثانیهٔ ${fa(i + 1)}</button>`).join('')}</div>
      ${message('result', [0, 1, 2, 3].map(sensitivity), omitted >= 0 ? sensitivity(omitted) : '')}</details>
      <p>${question}</p>
      <div class="lab-quiz">${answers.map((text) => `<button>${text}</button>`).join('')}</div>
      ${message('feedback', feedback)}
      ${next('پایان ثبت و دریافت گزارش')}<button data-replay>بازپخش</button>`,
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
      <button class="lab-next" data-print>چاپ یا ذخیرهٔ PDF</button><button data-cases>سناریوی دیگر</button><button data-replay>بازپخش</button>`,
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
