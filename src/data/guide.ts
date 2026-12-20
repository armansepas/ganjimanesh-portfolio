import { readFileSync } from 'node:fs';
import type { AtlasData, Region } from '../components/atlas/brain-atlas';

// Read the same content as the viewer at build time, without importing Three.js.
const atlas: AtlasData = JSON.parse(readFileSync('public/brain-atlas/atlas.json', 'utf8'));
const chapters: Record<string, string> = {
  'عروق اصلی': 'vessels',
  'اعصاب مغزی': 'cranial-nerves',
  'بطن‌ها': 'ventricles',
  'مخچه': 'cerebellum',
  'ساقه مغز': 'brainstem',
  'ماده سفید زیرقشری': 'white-matter',
  'دی‌انسفالون': 'diencephalon',
  'پوسته مغز': 'cortex',
  'تلانسفالون': 'telencephalon',
};

function structures(region: Region): Region[] {
  return [...(region.model ? [region] : []), ...region.children.flatMap(structures)];
}

export const anatomy = atlas.regions.map(root => {
  const slug = chapters[root.fa];
  if (!slug) throw new Error(`Missing guide route for ${root.fa}`);
  const regions = structures(root);
  return {
    kind: 'anatomy' as const, slug, title: root.fa, regions,
    description: regions.length === 1 ? root.description :
      `راهنمای ${root.fa} در اطلس مغز، شامل ${regions.slice(0, 3).map(r => r.fa).join('، ')} و جایگاه هر ساختار در مدل سه‌بعدی.`,
  };
});

export const topics = atlas.layers.map(topic => ({
  kind: 'topic' as const, slug: topic.id, title: topic.label, description: topic.example, topic,
  related: anatomy.flatMap(chapter => chapter.regions
    .filter(region => region.code && topic.codes.includes(region.code))
    .map(region => ({ title: region.fa, href: `/guide/${chapter.slug}/#r-${region.code}` }))),
}));

export const overview = [
  { kind: 'overview' as const, slug: 'about', title: 'دربارهٔ مهدیه گنجی‌منش', description: 'مهدیه گنجی‌منش، روان‌شناس شناختی در تهران، در زمینهٔ ارزیابی سازمانی با داده‌های نوار مغزی و مدیریت پروژه‌های آموزشی و درمانی فعالیت می‌کند.' },
  { kind: 'overview' as const, slug: 'eeg', title: 'ثبت و تحلیل نوار مغز (EEG)', description: 'در نمونه‌های آموزشی نوار مغز، تغییر امواج را هنگام بستن چشم‌ها، حرکت دست، تصور حرکت و محاسبهٔ ذهنی با وضعیت پایه مقایسه کنید.' },
];
export const entries = [...overview, ...anatomy, ...topics];
