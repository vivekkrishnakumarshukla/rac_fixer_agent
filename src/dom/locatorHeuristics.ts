import type { DomElementEvidence, LocatorCandidate, LocatorPolicy } from '../types.js';

function q(value: string): string {
  return JSON.stringify(value.trim().replace(/\s+/g, ' '));
}

function clean(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.replace(/\s+/g, ' ').trim();
  return v.length ? v.slice(0, 180) : undefined;
}

export function inferRole(tag: string, attrs: Record<string, string | null>): string | undefined {
  const explicit = clean(attrs.role);
  if (explicit) return explicit;
  const t = tag.toLowerCase();
  const type = (attrs.type ?? '').toLowerCase();
  if (t === 'button') return 'button';
  if (t === 'a' && attrs.href) return 'link';
  if (t === 'select') return 'combobox';
  if (t === 'textarea') return 'textbox';
  if (t === 'input') {
    if (['button', 'submit', 'reset'].includes(type)) return 'button';
    if (['checkbox'].includes(type)) return 'checkbox';
    if (['radio'].includes(type)) return 'radio';
    if (['search'].includes(type)) return 'searchbox';
    if (['range'].includes(type)) return 'slider';
    return 'textbox';
  }
  if (/^h[1-6]$/.test(t)) return 'heading';
  if (t === 'img') return 'img';
  if (t === 'table') return 'table';
  if (t === 'tr') return 'row';
  if (t === 'td' || t === 'th') return 'cell';
  return undefined;
}

export function buildCandidates(el: Omit<DomElementEvidence, 'candidates'>, policy: LocatorPolicy): LocatorCandidate[] {
  const candidates: LocatorCandidate[] = [];
  const name = clean(el.name ?? el.text ?? el.label ?? el.placeholder ?? el.title ?? el.alt);
  if (el.role && name) {
    candidates.push({
      kind: 'getByRole',
      expression: `page.getByRole(${q(el.role)}, { name: ${q(name)} })`,
      score: 100,
      reason: 'role plus accessible/user-visible name',
    });
  }
  if (el.label) {
    candidates.push({ kind: 'getByLabel', expression: `page.getByLabel(${q(el.label)})`, score: 94, reason: 'form label text' });
  }
  if (el.placeholder) {
    candidates.push({ kind: 'getByPlaceholder', expression: `page.getByPlaceholder(${q(el.placeholder)})`, score: 90, reason: 'input placeholder' });
  }
  if (el.testId) {
    candidates.push({ kind: 'getByTestId', expression: `page.getByTestId(${q(el.testId)})`, score: 88, reason: `${policy.testIdAttribute} attribute exists` });
  }
  if (el.text && el.text.length <= 120) {
    candidates.push({ kind: 'getByText', expression: `page.getByText(${q(el.text)})`, score: 78, reason: 'visible text fallback' });
  }
  if (el.alt) candidates.push({ kind: 'getByAltText', expression: `page.getByAltText(${q(el.alt)})`, score: 76, reason: 'image alt text' });
  if (el.title) candidates.push({ kind: 'getByTitle', expression: `page.getByTitle(${q(el.title)})`, score: 74, reason: 'title attribute' });
  if (el.css) candidates.push({ kind: 'css', expression: `page.locator(${q(el.css)})`, score: 45, reason: 'CSS fallback from DOM scan' });
  if (policy.allowXPathFallback && el.xpath) candidates.push({ kind: 'xpath', expression: `page.locator(${q(`xpath=${el.xpath}`)})`, score: 35, reason: 'XPath fallback only' });
  return candidates.sort((a, b) => b.score - a.score);
}
