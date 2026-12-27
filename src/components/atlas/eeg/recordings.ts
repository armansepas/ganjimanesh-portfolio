const motor = {
  rate: 160,
  channels: ['C3', 'C4', 'Fz', 'Cz'],
  band: 'مو (μ)',
  low: 8,
  high: 13,
  area: 'ناحیهٔ حسی‌حرکتی چپ',
  point: [-0.68, 0.62, 0.12],
  view: -1.17,
};
const beta = { band: 'بتا', low: 13, high: 30 };
const legs = {
  ...motor,
  ...beta,
  channels: ['Cz', 'C3', 'C4', 'Fz'],
  area: 'بخش میانی قشر حسی‌حرکتی',
  point: [0, 0.93, 0.06],
  view: 0.1,
};
const visual = {
  rate: 160,
  channels: ['O1', 'O2', 'C3', 'C4'],
  band: 'آلفا',
  low: 8,
  high: 13,
  area: 'قشر پس‌سری',
  point: [0.32, 0.17, -0.99],
  view: 2.67,
};
export const groups = ['آشنایی', 'حرکت دوطرفه', 'مقایسهٔ تکلیف‌ها', 'تکرار و نوسان'];
export const cases = [
  {
    group: 0,
    id: 'rest',
    title: 'ثبت پایه',
    event: 'بستن چشم‌ها',
    before: 'چشم باز',
    after: 'چشم بسته',
    rate: 160,
    channels: ['O1', 'O2', 'C3', 'C4'],
    band: 'آلفا',
    low: 8,
    high: 13,
    area: 'قشر پس‌سری',
    point: [0.32, 0.17, -0.99],
    view: 2.67,
    context:
      'در یک ثبت معمول، کارشناس دو وضعیت آرام را با هم مقایسه می‌کند. در این نمونه دو بخش از دو ثبت جداگانه را کنار هم می‌بینید.',
    why: 'هنگام استراحت با چشم بسته، ریتم آلفا در پشت سر اغلب برجسته‌تر می‌شود. باز کردن چشم‌ها و دریافت اطلاعات بینایی می‌تواند این نظم را کاهش دهد.',
    files: 'S001R01 / S001R02',
  },
  {
    group: 0,
    id: 'hand',
    title: 'حرکت دست',
    event: 'باز و بسته کردن مشت راست',
    before: 'استراحت',
    after: 'حرکت دست راست',
    rate: 160,
    channels: ['C3', 'C4', 'O1', 'O2'],
    band: 'مو (μ)',
    low: 8,
    high: 13,
    area: 'قشر حسی‌حرکتی چپ',
    point: [-0.68, 0.62, 0.12],
    view: -1.17,
    context:
      'با نمایش نشانه، شرکت‌کننده مشت راست را باز و بسته می‌کند. به کانال مرکزی سمت چپ، C3، توجه کنید.',
    why: 'هنگام حرکت، ریتم مو در نواحی حسی‌حرکتی می‌تواند کم‌دامنه‌تر شود. کاهش هماهنگی ریتم به معنی خاموش شدن قشر حرکتی نیست. حرکت عضله هم ممکن است روی ثبت اثر بگذارد.',
    files: 'S001R03 · T0 → T2',
  },
  {
    group: 0,
    id: 'imagine',
    title: 'تصور حرکت',
    event: 'تصور حرکت مشت چپ',
    before: 'استراحت',
    after: 'تصور حرکت',
    rate: 160,
    channels: ['C4', 'C3', 'O1', 'O2'],
    band: 'مو (μ)',
    low: 8,
    high: 13,
    area: 'قشر حسی‌حرکتی راست',
    point: [0.68, 0.62, 0.12],
    view: 1.17,
    context:
      'این بار شرکت‌کننده فقط تصور می‌کند مشت چپش را باز و بسته می‌کند. آیا تغییر ریتم در C4 شبیه اجرای واقعی حرکت است؟',
    why: 'تصور حرکت هم می‌تواند ریتم حسی‌حرکتی را تغییر دهد. جهت تغییر در یک بازهٔ کوتاه لزوماً با میانگین چندین تکرار یکی نیست. از این قطعه به‌تنهایی نمی‌توان محتوای فکر را تشخیص داد.',
    files: 'S001R04 · T0 → T1',
  },
  {
    group: 0,
    id: 'math',
    title: 'تمرکز و محاسبه',
    event: 'تفریق ذهنی پیاپی',
    before: 'پیش از تکلیف',
    after: 'حین محاسبه',
    rate: 500,
    channels: ['Fz', 'Cz', 'P3', 'P4'],
    band: 'تتا',
    low: 4,
    high: 7,
    area: 'ناحیهٔ پیشانی میانی',
    point: [0.06, 0.65, 0.68],
    view: 0.35,
    context:
      'فرد باید یک عدد را بارها از عدد قبلی کم کند. چهار ثانیه از ثبت پایه و چهار ثانیه از یک ثبت جداگانه حین تکلیف را مقایسه کنید.',
    why: 'برای ادامهٔ تفریق، نتیجهٔ قبلی باید در حافظهٔ کاری بماند. ریتم تتای پیشانی در پژوهش‌های توجه بررسی می‌شود. این مقایسهٔ کوتاه شدت تمرکز یا میزان اضطراب را اندازه نمی‌گیرد.',
    files: 'EEGMAT · Subject00_1 / Subject00_2',
  },
  {
    ...motor,
    group: 1,
    id: 'fists',
    title: 'هماهنگی دو دست',
    event: 'باز و بسته کردن هر دو مشت',
    before: 'استراحت',
    after: 'دو مشت',
    files: 'S001R05 · T0 → T1',
    context:
      'با دیدن نشانه، فرد هر دو مشت را هم‌زمان باز و بسته می‌کند. تغییر دو سوی سر را در C3 و C4 دنبال کنید.',
    why: 'توان این باند در هر دو کانال مرکزی پایین می‌آید، اما به یک اندازه تغییر نمی‌کند. برای مقایسهٔ هماهنگی دست‌ها به ثبت زمان و دقت حرکت هر دست هم نیاز داریم.',
  },
  {
    ...legs,
    group: 1,
    id: 'feet',
    title: 'حرکت پاها',
    event: 'حرکت هم‌زمان هر دو پا',
    before: 'استراحت',
    after: 'حرکت پاها',
    files: 'S001R05 · T0 → T2',
    context:
      'این بار به جای دست‌ها هر دو پا حرکت می‌کنند. تغییر بتا را در Cz، نزدیک خط میانی سر، با دو کانال کناری بسنجید.',
    why: 'میانگین بتا در Cz کمی بیشتر شده، اما C3 و C4 مسیر دیگری دارند. وقتی اختلاف کوچک است، یک ثانیهٔ پرتوان هم می‌تواند برداشت ما را عوض کند. زمان دقیق شروع حرکت را با نشانهٔ روی صفحه یکی نگیرید.',
  },
  {
    ...motor,
    group: 1,
    id: 'think-fists',
    title: 'تصور دو دست',
    event: 'حرکت ذهنی هر دو مشت',
    before: 'استراحت',
    after: 'تصور دو مشت',
    files: 'S001R06 · T0 → T1',
    context:
      'فرد قرار است بدون حرکت واقعی، باز و بسته شدن هر دو مشت را مجسم کند. آیا تغییر ریتم مو در دو طرف متقارن است؟',
    why: 'میانگین هر دو سمت کمتر شده است. برای بررسی اینکه عضله‌ها واقعاً در استراحت مانده‌اند، ثبت هم‌زمان فعالیت عضله (EMG) کمک می‌کند. چهار کانال مغزی این موضوع را قطعی نمی‌کنند.',
  },
  {
    ...legs,
    group: 1,
    id: 'think-feet',
    title: 'تصور حرکت پاها',
    event: 'تمرین ذهنی بدون اجرای حرکت',
    before: 'استراحت',
    after: 'تصور حرکت پاها',
    files: 'S001R06 · T0 → T2',
    context:
      'شرکت‌کننده حرکت هر دو پا را در ذهن تمرین می‌کند. ابتدا بتای Cz را بررسی کنید و سپس به اندازهٔ تغییر در کانال‌های کناری نگاه کنید.',
    why: 'در هر چهار کانال میانگین بتا بالا رفته است. هم‌جهتی کانال‌ها به‌تنهایی نشان نمی‌دهد فرد حرکت را با چه وضوحی تصور کرده است. برای سنجش تکرارپذیری، چند نوبت دیگر را هم باید دید.',
  },
  {
    ...motor,
    group: 2,
    id: 'sides',
    title: 'راست در برابر چپ',
    event: 'جابه‌جایی دست فعال',
    before: 'مشت راست',
    after: 'مشت چپ',
    files: 'S001R03 · T2 → T1',
    channels: ['C4', 'C3', 'Fz', 'Cz'],
    area: 'ناحیهٔ حسی‌حرکتی راست',
    point: [0.68, 0.62, 0.12],
    view: 1.17,
    context:
      'هر دو قطعه مربوط به حرکت‌اند. فاصلهٔ استراحت بین دو فرمان از بازپخش حذف شده است. آیا تغییر دست باعث می‌شود دو کانال در جهت مخالف تغییر کنند؟',
    why: 'در این دو تلاش، توان هر دو کانال مرکزی بیشتر شده است. برای بررسی تفاوت دو سمت، هر حرکت را با استراحت پیش از خودش مقایسه کنید و این کار را در چند تلاش تکرار کنید.',
  },
  {
    ...motor,
    group: 2,
    id: 'mental-sides',
    title: 'تغییر سمت در ذهن',
    event: 'تصور مشت چپ و سپس راست',
    before: 'تصور چپ',
    after: 'تصور راست',
    files: 'S001R04 · T1 → T2',
    context:
      'دو تلاش جداگانه را به ترتیب چپ و راست کنار هم گذاشته‌ایم. ترتیب نمایش با ترتیب ثبت فرق دارد. به بزرگی اختلاف C3 دقت کنید.',
    why: 'در C3 اختلاف میانگین اندک است، در حالی که در C4 تغییر بزرگ‌تری می‌بینیم. اگر فقط جهت تغییر را گزارش کنیم، تفاوت اندازهٔ این دو اثر از دست می‌رود.',
  },
  {
    ...motor,
    ...beta,
    group: 2,
    id: 'execution',
    title: 'از تصور تا اجرا',
    event: 'یک دست، دو نوع تکلیف',
    before: 'تصور مشت راست',
    after: 'حرکت مشت راست',
    files: 'S001R04 / S001R03 · T2',
    context:
      'حرکت دست راست ابتدا در ذهن و سپس در عمل نمایش داده می‌شود. این دو قطعه از دو ثبت جداگانه‌اند. بتای دو سوی سر را مقایسه کنید.',
    why: 'تغییر بتا در C3 و C4 هم‌جهت نیست. هنگام اجرای حرکت، انقباض عضله هم می‌تواند روی سیگنال اثر بگذارد. برای جدا کردن این احتمال باید ثبت عضله و چند تکرار دیگر را بررسی کرد.',
  },
  {
    group: 2,
    id: 'parietal',
    title: 'محاسبه و توجه',
    event: 'مقایسهٔ پیشانی و آهیانه',
    before: 'پایه',
    after: 'تفریق ذهنی',
    files: 'EEGMAT · Subject00_1 / Subject00_2',
    rate: 500,
    channels: ['P3', 'P4', 'Fz', 'Cz'],
    band: 'آلفا',
    low: 8,
    high: 13,
    area: 'ناحیهٔ آهیانه‌ای چپ',
    point: [-0.48, 0.71, -0.52],
    view: -2.25,
    context:
      'به‌جای تتای پیشانی، این بار آلفا را در بخش دیگری از همان آزمایش تفریق بررسی می‌کنیم. آیا نتیجهٔ P3 را می‌توان به پیشانی تعمیم داد؟',
    why: 'آلفا در P3 و P4 کمتر شده و در Fz و Cz بیشتر است. میانگین گرفتن از همهٔ کانال‌ها می‌تواند این تفاوت را بپوشاند. برای بررسی عملکرد، پاسخ‌های درست و سرعت محاسبه را هم لازم داریم.',
  },
  {
    ...visual,
    group: 3,
    id: 'open',
    title: 'چشم باز',
    event: 'دو لحظه از یک استراحت',
    before: 'ثانیهٔ ۵ تا ۹',
    after: 'ثانیهٔ ۴۰ تا ۴۴',
    files: 'S001R01',
    context:
      'در هر دو قطعه چشم‌ها بازند و فرمان تازه‌ای داده نشده است. ببینید در یک وضعیت ثابت، آلفای پشت سر چقدر جابه‌جا می‌شود.',
    why: 'میانگین آلفا در O1 تغییر کرده، حتی با دستور یکسان. برای بررسی نقش پلک یا حرکت چشم باید کانال‌های چشمی و سیگنال خام را هم دید. این مثال به‌تنهایی وجود پلک را ثابت نمی‌کند.',
  },
  {
    ...visual,
    group: 3,
    id: 'closed',
    title: 'چشم بسته',
    event: 'نوسان آلفا در سکوت بصری',
    before: 'ثانیهٔ ۵ تا ۹',
    after: 'ثانیهٔ ۴۰ تا ۴۴',
    files: 'S001R02',
    channels: ['O2', 'O1', 'C3', 'C4'],
    context:
      'چشم‌ها در هر دو بازه بسته‌اند. آیا بدون باز و بسته شدن چشم هم می‌توان تغییر بزرگی در آلفا دید؟',
    why: 'در این نمونه آلفای O2 با همان دستور چند برابر می‌شود. پس بزرگی اختلاف به‌تنهایی برای تشخیص زمان بستن چشم کافی نیست. برچسب رویداد و چند بازهٔ پایه را کنار هم بگذارید.',
  },
  {
    ...motor,
    ...beta,
    group: 3,
    id: 'repeat',
    title: 'تکرار یک حرکت',
    event: 'مشت راست در دو نوبت',
    before: 'ثبت سوم',
    after: 'ثبت هفتم',
    files: 'S001R03 / S001R07 · T2',
    context:
      'یک نفر فرمان یکسان را در دو نوبت اجرا کرده است. آیا توان بتا هر بار به همان مقدار برمی‌گردد؟',
    why: 'اندازهٔ تغییر در کانال‌ها متفاوت است. زمان شروع، شدت انقباض و وضعیت پایه می‌توانند بین دو تلاش فرق کنند. بدون اندازه‌گیری این عوامل نمی‌توان اختلاف را به یادگیری یا خستگی نسبت داد.',
  },
  {
    group: 3,
    id: 'sustained',
    title: 'ادامهٔ محاسبه',
    event: 'اوایل و اواخر تفریق پیاپی',
    before: 'ثانیهٔ ۵ تا ۹',
    after: 'ثانیهٔ ۴۸ تا ۵۲',
    files: 'EEGMAT · Subject00_2',
    rate: 500,
    channels: ['Fz', 'Cz', 'P3', 'P4'],
    band: 'تتا',
    low: 4,
    high: 7,
    area: 'ناحیهٔ پیشانی میانی',
    point: [0.06, 0.65, 0.68],
    view: 0.35,
    context:
      'در هر دو قطعه فرد مشغول تفریق است. به‌جای مقایسه با استراحت، دو بخش از یک دقیقه محاسبه را می‌بینید.',
    why: 'تتای Fz در بخش دوم کمتر است، در حالی که در Cz اندکی بیشتر شده است. برای بررسی افت توجه باید روند کل ثبت، سرعت پاسخ و خطاها را هم دید. دو قطعه برای نتیجه‌گیری دربارهٔ خستگی کافی نیستند.',
  },
];
export type Lesson = (typeof cases)[number];
export const source = (lesson: Lesson) =>
  lesson.rate === 500
    ? 'https://physionet.org/content/eegmat/1.0.0/'
    : 'https://physionet.org/content/eegmmidb/1.0.0/';

// One-sided band power in µV², averaged over four non-overlapping,
// mean-centered 1 s Hann windows. At this duration each bin spans 1 Hz.
export function bandPower(samples: Float32Array, rate: number, low: number, high: number) {
  let total = 0,
    weight = 0;
  for (let start = 0; start < samples.length; start += rate) {
    const window = samples.subarray(start, start + rate);
    const mean = window.reduce((a, b) => a + b, 0) / rate;
    const values = new Float64Array(rate);
    for (let i = 0; i < rate; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (rate - 1));
      weight += w * w;
      values[i] = w * (window[i] - mean);
    }
    for (let f = low; f <= high; f++) {
      let re = 0,
        im = 0;
      for (let i = 0; i < rate; i++) {
        const phase = (2 * Math.PI * i * f) / rate;
        re += values[i] * Math.cos(phase);
        im -= values[i] * Math.sin(phase);
      }
      total += re * re + im * im;
    }
  }
  return (2 * total) / (rate * weight);
}

export async function recording(lesson: Lesson, signal: AbortSignal) {
  const res = await fetch('/eeg/' + lesson.id + '.bin', { signal });
  if (!res.ok) throw new Error('EEG download failed');
  return decodeRecording(lesson, new Float32Array(await res.arrayBuffer()));
}

export function decodeRecording(lesson: Lesson, data: Float32Array) {
  const size = 4 * lesson.rate;
  if (data.length !== size * 8 || !data.every(Number.isFinite))
    throw new Error('Invalid EEG segment');
  const halves = [0, 1].map((part) =>
    lesson.channels.map((_, index) => {
      const start = (4 * part + index) * size;
      return data.subarray(start, start + size);
    }),
  );
  const windows = halves.map((rows) =>
    rows.map((samples) =>
      Array.from({ length: 4 }, (_, i) =>
        bandPower(
          samples.subarray(i * lesson.rate, (i + 1) * lesson.rate),
          lesson.rate,
          lesson.low,
          lesson.high,
        ),
      ),
    ),
  );
  return { halves, windows };
}

export function compare(windows: number[][][], omit = -1) {
  const means = windows.map((rows) =>
    rows.map((values) => {
      const kept = values.filter((_, i) => i !== omit);
      return kept.reduce((a, b) => a + b, 0) / kept.length;
    }),
  );
  const changes = means[0].map((a, i) => (100 * (means[1][i] - a)) / a);
  return { power: means.map((row) => row[0]), changes };
}
export type Recording = Awaited<ReturnType<typeof recording>>;

// Excerpts are not necessarily contiguous. At the join, read the first
// sample of the second excerpt, and at 8 s hold the last available sample.
export function sampleAt(record: Recording, channel: number, seconds: number) {
  const rows = record.halves[seconds >= 4 ? 1 : 0];
  const samples = rows[channel];
  const local = seconds >= 4 ? seconds - 4 : seconds;
  const index = Math.min(samples.length - 1, Math.floor((Math.max(0, local) * samples.length) / 4));
  return samples[index];
}

// A clip never changes while it plays. Build the signal once at device
// resolution, then reveal only the elapsed interval on each animation frame.
const traces = new WeakMap<
  HTMLCanvasElement,
  {
    record: Recording;
    selected: string;
    image: HTMLCanvasElement;
  }
>();

export function trace(
  canvas: HTMLCanvasElement,
  lesson: Lesson,
  record: Recording,
  seconds: number,
  selected = '',
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const x = (t: number) => 34 + ((w - 44) * t) / 8;
  const row = (h - 25) / 4;
  ctx.font = '11px "Vazirmatn Variable", sans-serif';
  ctx.textAlign = 'center';
  for (let t = 0; t <= 8; t += 0.25) {
    ctx.fillStyle = t === 4 ? '#f5b965' : t % 1 === 0 ? '#ffffff30' : '#ffffff0c';
    ctx.fillRect(x(t), 0, 1, h - 21);
    if (t % 2 === 0) {
      ctx.fillStyle = t === 4 ? '#ffc376' : '#a8c3ba';
      ctx.fillText(t + 's', x(t), h - 4);
    }
  }
  const limit = lesson.rate === 160 ? 250 : 80;
  let cache = traces.get(canvas);
  if (
    !cache ||
    cache.record !== record ||
    cache.selected !== selected ||
    cache.image.width !== canvas.width ||
    cache.image.height !== canvas.height
  ) {
    const image = document.createElement('canvas');
    image.width = canvas.width;
    image.height = canvas.height;
    const ink = image.getContext('2d')!;
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    lesson.channels.forEach((name, i) => {
      const y = 4 + row * (i + 0.5);
      const active = selected ? name === selected : i === 0;
      ink.globalAlpha = !selected || active ? 1 : 0.44;
      ink.strokeStyle = active ? '#ffcd89' : '#8ddfc7';
      ink.lineWidth = active ? 1.25 : 1;
      record.halves.forEach((rows, part) => {
        ink.beginPath();
        rows[i].forEach((value, j) =>
          ink.lineTo(x(4 * part + j / lesson.rate), y - (value * row * 0.49) / limit),
        );
        ink.stroke();
      });
    });
    cache = { image, record, selected };
    traces.set(canvas, cache);
  }
  lesson.channels.forEach((name, i) => {
    const y = 4 + row * (i + 0.5);
    ctx.fillStyle = '#ffffff22';
    ctx.fillRect(34, y, w - 44, 1);
    ctx.fillStyle = (selected ? name === selected : !i) ? '#ffd099' : '#b8cbc6';
    ctx.fillText(name, 14, y + 4);
  });
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, x(seconds), h);
  ctx.clip();
  ctx.drawImage(cache.image, 0, 0, w, h);
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x(seconds), 0, 1, h - 21);
}
