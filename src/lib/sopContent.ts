/**
 * Phase 4h: pure helpers for SOP document content.
 *
 * SOP content is stored as plain text with light markdown-ish markers
 * (# / ## headings, "1." steps, "-"/"•"/"*" bullets). These helpers turn
 * that text into structured blocks for rendering, a plain-text excerpt
 * for list cards, and a reading-time estimate. No React imports.
 */

export type SopBlock =
  | { type: 'heading'; level: 1 | 2; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: string[] };

export const DEFAULT_SOP_CATEGORIES = [
  'Company SOPs',
  'Privacy Policies',
  'Terms & Conditions',
  'Job Descriptions',
  'Onboarding Documents',
];

const STEP_RE = /^\s*\d+[.)]\s+/;
const BULLET_RE = /^\s*[-•*]\s+/;
const H1_RE = /^#\s+/;
const H2_RE = /^#{2,3}\s+/;

export function parseSopContent(content: string | null | undefined): SopBlock[] {
  if (!content || !content.trim()) return [];
  const blocks: SopBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let steps: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: 'list', items: list });
    list = [];
  };
  const flushSteps = () => {
    if (steps.length) blocks.push({ type: 'steps', items: steps });
    steps = [];
  };
  const flushAll = () => { flushParagraph(); flushList(); flushSteps(); };

  for (const rawLine of content.split('\n')) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) { flushAll(); continue; }
    if (H1_RE.test(line)) {
      flushAll();
      blocks.push({ type: 'heading', level: 1, text: line.replace(H1_RE, '').trim() });
      continue;
    }
    if (H2_RE.test(line)) {
      flushAll();
      blocks.push({ type: 'heading', level: 2, text: line.replace(H2_RE, '').trim() });
      continue;
    }
    if (STEP_RE.test(line)) {
      flushParagraph(); flushList();
      steps.push(line.replace(STEP_RE, '').trim());
      continue;
    }
    if (BULLET_RE.test(line)) {
      flushParagraph(); flushSteps();
      list.push(line.replace(BULLET_RE, '').trim());
      continue;
    }
    flushList(); flushSteps();
    paragraph.push(line.trim());
  }
  flushAll();
  return blocks;
}

export function sopExcerpt(content: string | null | undefined, maxLength = 160): string {
  if (!content) return '';
  const plain = content
    .split('\n')
    .map((line) => line.replace(H2_RE, '').replace(H1_RE, '').replace(STEP_RE, '').replace(BULLET_RE, ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  return plain.slice(0, maxLength) + '…';
}

export function sopReadingMinutes(content: string | null | undefined): number {
  if (!content || !content.trim()) return 0;
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.ceil(words / 200));
}
