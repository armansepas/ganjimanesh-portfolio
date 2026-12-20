import type { Region } from './brain-atlas';

const vocabulary: Record<string, string> = {
  هیپوکامپ: 'Hippocampus',
  آمیگدال: 'Amygdala',
  مخچه: 'Cerebellum',
  'قشر مغز': 'Cerebral cortex',
  'قشر آهیانه': 'Parietal cortex',
  'قشر بینایی': 'Visual cortex',
  'قشر شنوایی': 'Auditory cortex',
  'قشر حسی پیکری': 'Somatosensory cortex',
  'کمربندی قدامی': 'Anterior cingulate cortex (ACC)',
  'عقده‌های قاعده‌ای': 'Basal ganglia',
  'جسم مخطط': 'Striatum',
  هیپوفیز: 'Pituitary gland',
  'مادهٔ خاکستری': 'Gray matter',
  'مادهٔ سفید': 'White matter',
  نخاع: 'Spinal cord',
  'مایع مغزی‌نخاعی': 'Cerebrospinal fluid (CSF)',
  دوپامین: 'Dopamine',
  کورتیزول: 'Cortisol',
  ملاتونین: 'Melatonin',
  'دستگاه عصبی خودکار': 'Autonomic nervous system',
  'حافظهٔ کاری': 'Working memory',
  'توجه پایدار': 'Sustained attention',
  'مهار تکانه': 'Impulse control',
  'کنترل تکانه': 'Impulse control',
  'نقص توجه': 'Attention deficit',
  بیش‌فعالی: 'Hyperactivity',
  بی‌توجهی: 'Inattention',
  'عمدتاً بی‌توجه': 'Predominantly inattentive',
  'توجه به جزئیات': 'Attention to detail',
  بی‌قراری: 'Restlessness',
  'کارکردهای اجرایی': 'Executive functions',
  'حافظهٔ رویدادها': 'Episodic memory',
  'پیام عصبی': 'Neural signal',
  'جهت‌دهی توجه': 'Orienting attention',
  'تغییر کار': 'Task switching',
  بازشناسی: 'Recognition',
  رمزگشایی: 'Decoding',
  'فشار خواب': 'Sleep pressure',
  هوشیاری: 'Alertness',
  'مهار حرکتی': 'Motor inhibition',
  'تجربهٔ درد': 'Pain perception',
  یادگیری: 'Learning',
  'پاسخ هورمونی': 'Hormonal response',
  'نشانه‌های غیرحرکتی': 'Nonmotor symptoms',
  'رفتار خودکار': 'Automatic behavior',
  'جهت‌یابی فضایی': 'Spatial navigation',
  بازخورد: 'Feedback',
  برنامه‌ریزی: 'Planning',
  'ساعت شبانه‌روزی': 'Circadian clock',
  'تنظیم هیجان': 'Emotion regulation',
  'کاهش لذت': 'Anhedonia',
  اضطراب: 'Anxiety',
  افسردگی: 'Depression',
  پاداش: 'Reward',
  'تشنج‌های کانونی': 'Focal seizures',
  اورا: 'Aura',
  'نوار مغز': 'Electroencephalogram (EEG)',
  آشناپنداری: 'Déjà vu',
};

export function englishName(region: Region) {
  const [group, name] = region.name.split(/:\s*/);
  if (!name) return group;
  if (group === 'Internal capsule') return name + ' of the internal capsule';
  if (group === 'Lateral ventricles' && name !== 'Septum pellucidum')
    return name + ' of the lateral ventricle';
  return name;
}

// Match complete Persian terms, preferring the longest phrase at each position.
export function annotateReadings(regions: Region[]) {
  const terms = new Map(regions.map((r) => [r.fa.split(' (')[0], englishName(r)]));
  for (const [fa, en] of Object.entries(vocabulary)) terms.set(fa, en);
  const alternatives = [...terms.keys()]
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(
    '(?<![\\p{L}\\u200c])(' + alternatives.join('|') + ')(?![\\p{L}\\u200c])',
    'gu',
  );
  return (body: HTMLElement) => {
    const seen = new Set<string>();
    for (const paragraph of body.querySelectorAll<HTMLElement>('p.ba-desc')) {
      const text = paragraph.textContent || '';
      const content = document.createDocumentFragment();
      let start = 0,
        count = 0;
      for (const match of text.matchAll(pattern)) {
        const fa = match[0];
        if (seen.has(fa)) continue;
        seen.add(fa);
        const term = document.createElement('span');
        term.className = 'ba-term';
        term.tabIndex = 0;
        term.setAttribute('role', 'button');
        term.dataset.english = terms.get(fa);
        term.textContent = fa;
        content.append(text.slice(start, match.index), term);
        start = match.index + fa.length;
        if (++count === 3) break;
      }
      if (start) {
        content.append(text.slice(start));
        paragraph.replaceChildren(content);
      }
    }
  };
}

export class EnglishTooltip {
  private current?: HTMLElement;
  private pinned = false;
  private tip: HTMLElement;

  constructor(root: HTMLElement) {
    this.tip = root.querySelector<HTMLElement>('[data-english-tip]')!;
    root.addEventListener('pointerdown', (event) => {
      if (!(event.target as Element).closest('[data-english]')) this.hide();
    });
    root.addEventListener('scroll', () => this.hide(), true);
    window.addEventListener('resize', () => this.hide());
  }

  bind(body: HTMLElement) {
    this.hide();
    for (const el of body.querySelectorAll<HTMLElement>('[data-english]')) {
      el.onpointerenter = (event) => {
        if (event.pointerType === 'mouse' && !this.pinned) this.show(el);
      };
      el.onpointerleave = () => {
        if (!this.pinned && this.current === el && !el.matches(':focus-visible')) this.hide();
      };
      el.onfocus = () => {
        if (el.matches(':focus-visible')) this.show(el);
      };
      el.onblur = () => {
        if (this.current === el) this.hide();
      };
      el.onclick = () => {
        if (this.pinned && this.current === el) this.hide();
        else this.show(el, true);
      };
      if (el.tagName !== 'BUTTON')
        el.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            el.click();
          }
        };
    }
  }

  hide() {
    if (!this.current) return false;
    this.current.removeAttribute('aria-describedby');
    this.current = undefined;
    this.pinned = false;
    this.tip.hidden = true;
    return true;
  }

  private show(el: HTMLElement, pinned = false) {
    this.hide();
    this.current = el;
    this.pinned = pinned;
    const tip = this.tip;
    tip.textContent = el.dataset.english!;
    if (el.dataset.example) {
      const example = document.createElement('span');
      example.textContent = el.dataset.example;
      tip.appendChild(example);
    }
    tip.hidden = false;
    el.setAttribute('aria-describedby', tip.id);
    const box = el.getBoundingClientRect();
    const gap = 8;
    const x = (box.left + box.right - tip.offsetWidth) / 2;
    const y = box.top - tip.offsetHeight - gap;
    tip.style.left = Math.max(gap, Math.min(x, innerWidth - tip.offsetWidth - gap)) + 'px';
    tip.style.top = (y >= gap ? y : box.bottom + gap) + 'px';
  }
}
