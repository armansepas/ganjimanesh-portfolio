import { handbook } from './handbook';
import { readFileSync } from 'node:fs';
import { activities, chaptersIntro, readings } from './readings';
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

export function pagePath(slug: string) {
  return slug === 'about' ? '/about/' : `/encyclopedia/${slug}/`;
}

export const anatomy = atlas.regions.map(root => {
  const slug = chapters[root.fa];
  if (!slug) throw new Error(`Missing guide route for ${root.fa}`);
  const regions = structures(root);
  return {
    kind: 'anatomy' as const, slug, title: root.fa, regions,
    description: chaptersIntro[slug][0], prompt: chaptersIntro[slug][1],
  };
});

export const structuresIndex = anatomy.flatMap(chapter => chapter.regions.map(region => ({
  region, title: region.fa, href: `${pagePath(chapter.slug)}#r-${region.code}`,
})));

export const topics = atlas.layers.map(topic => ({
  kind: 'topic' as const, slug: topic.id, title: topic.label, description: topic.example, topic,
  reading: readings[topic.id], activity: activities[topic.id],
  // Respect the editorial order of each pathway, e.g. eye to visual cortex.
  related: topic.codes.map(code => {
    const item = structuresIndex.find(({region}) => region.code === code);
    if (!item) throw new Error(`Unknown structure ${code} in ${topic.id}`);
    return item;
  }),
}));

export const overview = [
  { kind: 'overview' as const, slug: 'about', title: 'دربارهٔ مهدیه گنجی‌منش', description: 'مهدیه گنجی‌منش، روان‌شناس شناختی در تهران، در زمینهٔ ارزیابی سازمانی با داده‌های نوار مغزی و مدیریت پروژه‌های آموزشی و درمانی فعالیت می‌کند.' },
  { kind: 'overview' as const, slug: 'eeg', title: 'ثبت و تحلیل نوار مغز (EEG)', description: 'در نمونه‌های آموزشی نوار مغز، تغییر امواج را هنگام بستن چشم‌ها، حرکت دست، تصور حرکت و محاسبهٔ ذهنی با وضعیت پایه مقایسه کنید.' },
];
export const entries = [...overview, ...anatomy, ...topics, ...handbook];
