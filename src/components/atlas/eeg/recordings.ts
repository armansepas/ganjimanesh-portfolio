export const cases = [
  {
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
];
export type Lesson = (typeof cases)[number];
export const source = (lesson: Lesson) =>
  lesson.id === 'math'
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
  const data = new Float32Array(await res.arrayBuffer());
  const size = 4 * lesson.rate;
  if (data.length !== size * 8 || !data.every(Number.isFinite))
    throw new Error('Invalid EEG segment');
  const halves = [0, 1].map((part) =>
    lesson.channels.map((_, index) => {
      const start = (4 * part + index) * size;
      return data.subarray(start, start + size);
    }),
  );
  const power = halves.map((rows) => bandPower(rows[0], lesson.rate, lesson.low, lesson.high));
  return { halves, power };
}
export type Recording = Awaited<ReturnType<typeof recording>>;

export function trace(
  canvas: HTMLCanvasElement,
  lesson: Lesson,
  record: Recording,
  seconds: number,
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
  lesson.channels.forEach((name, i) => {
    const y = 4 + row * (i + 0.5);
    ctx.fillStyle = '#ffffff22';
    ctx.fillRect(34, y, w - 44, 1);
    ctx.fillStyle = i ? '#b8cbc6' : '#ffd099';
    ctx.fillText(name, 14, y + 4);
    record.halves.forEach((rows, part) => {
      const samples = rows[i];
      const n = Math.min(samples.length, Math.floor((seconds - 4 * part) * lesson.rate));
      if (n <= 0) return;
      ctx.strokeStyle = i ? '#8ddfc7' : '#ffcd89';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let j = 0; j < n; j++)
        ctx.lineTo(x(4 * part + j / lesson.rate), y - (samples[j] * row * 0.49) / limit);
      ctx.stroke();
    });
  });
  ctx.fillStyle = '#fff';
  ctx.fillRect(x(seconds), 0, 1, h - 21);
}
