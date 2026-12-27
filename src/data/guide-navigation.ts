import { anatomy, pagePath, topics } from './guide';
import { handbook, chapters } from './handbook';
import { cases } from '../components/atlas/eeg/recordings';

function page(item: { slug: string; title: string }) {
  return { title: item.title, href: pagePath(item.slug) };
}
export const topicGroups = [...new Set(topics.map((t) => t.topic.group))];
export const navigation = [
  {
    title: 'ساختارهای مغز',
    icon: 'separate',
    href: '#anatomy',
    groups: anatomy.map((item) => ({
      title: item.title,
      href: pagePath(item.slug),
      pages: item.regions.map((r) => ({ title: r.fa, href: pagePath(item.slug) + '#r-' + r.code })),
    })),
  },
  {
    title: 'ارزیابی شناختی',
    icon: 'clinical',
    href: '#assessment',
    groups: [
      {
        title: 'نمونه‌های ثبت EEG',
        href: pagePath('eeg'),
        pages: cases.map((c) => ({ title: c.title, href: pagePath('eeg') + '#' + c.id })),
      },
    ],
  },
  {
    title: 'موضوع‌های سه‌بعدی',
    icon: 'brain',
    href: '#topics',
    groups: topicGroups.map((title, i) => ({
      title,
      href: '#topic-group-' + i,
      pages: topics.filter((item) => item.topic.group === title).map(page),
    })),
  },
  {
    title: 'راهنمای روان‌شناسی و مغز',
    icon: 'encyclopedia',
    href: '#handbook',
    groups: Object.entries(chapters).map(([id, title]) => ({
      title,
      href: '#chapter-' + id,
      pages: handbook.filter((item) => item.group === id).map(page),
    })),
  },
];
