import { insights } from '../data/topic-insights';
import type { APIRoute } from 'astro';
import { anatomy, pagePath, topics } from '../data/guide';
import { handbook, chapters } from '../data/handbook';
import { cases } from '../components/atlas/eeg/recordings';

export const GET: APIRoute = () =>
  Response.json([
    ...handbook.map((h) => [
      h.title,
      pagePath(h.slug),
      chapters[h.group],
      h.english + ' ' + h.aliases,
      [h.description, h.explanation, h.example, h.question, h.answer].join(' '),
    ]),
    ...handbook.flatMap((h) =>
      h.reading.map((section) => [
        h.title + ' · ' + section.title,
        pagePath(h.slug) + '#' + section.id,
        chapters[h.group],
        h.english,
        section.paragraphs.map((p) => p.text).join(' '),
      ]),
    ),
    ...topics.map(({ title, slug, topic: t, reading }) => [
      title,
      pagePath(slug),
      t.group,
      t.english + ' ' + t.aliases,
      [t.example, t.note, t.detail, t.question, t.answer, ...reading.slice(0, 2)].join(' '),
    ]),
    ...topics.flatMap(({ slug, title, topic }) =>
      insights[slug].map((item) => [
        title + ' · ' + item.title,
        pagePath(slug) + '#' + item.id,
        topic.group,
        topic.english,
        item.text,
      ]),
    ),
    ...anatomy.flatMap((a) => [
      [a.title, pagePath(a.slug), 'ساختارهای مغز', a.slug, a.description],
      ...a.regions.map((r) => [
        r.fa,
        pagePath(a.slug) + '#r-' + r.code,
        a.title,
        r.name + ' ' + r.code,
        [r.description, r.detail, r.explore, r.lesson].join(' '),
      ]),
    ]),
    ['ثبت و تحلیل نوار مغز', '/encyclopedia/eeg/', 'نمونه‌ها', 'EEG', ''],
    ...cases.map((c) => [
      c.title,
      '/encyclopedia/eeg/#' + c.id,
      'نوار مغز',
      c.channels.join(' ') + ' EEG',
      c.event + ' ' + c.context,
    ]),
  ]);
