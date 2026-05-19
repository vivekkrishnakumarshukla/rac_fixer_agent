import fs from 'fs-extra';
import path from 'node:path';
import { chromium, firefox, webkit, type BrowserType } from '@playwright/test';
import type { DomElementEvidence, DomScanResult, LocatorPolicy, RepairConfig } from '../types.js';
import { buildCandidates, inferRole } from './locatorHeuristics.js';
import { safeName } from '../utils/paths.js';

function browserType(name: string): BrowserType {
  if (name === 'firefox') return firefox;
  if (name === 'webkit') return webkit;
  return chromium;
}

function parseStringLiteral(text: string): string | undefined {
  try {
    return JSON.parse(text.trim());
  } catch {
    return undefined;
  }
}

async function countCandidate(page: import('@playwright/test').Page, expression: string): Promise<number> {
  const roleMatch = expression.match(/^page\.getByRole\(("(?:[^\\"]|\\.)*"),\s*\{\s*name:\s*("(?:[^\\"]|\\.)*")\s*\}\)$/);
  if (roleMatch) {
    const role = parseStringLiteral(roleMatch[1] ?? '');
    const name = parseStringLiteral(roleMatch[2] ?? '');
    if (role && name) return await page.getByRole(role as never, { name }).count();
  }
  const simpleMatch = expression.match(/^page\.(getByLabel|getByPlaceholder|getByTestId|getByText|getByAltText|getByTitle)\(("(?:[^\\"]|\\.)*")\)$/);
  if (simpleMatch) {
    const kind = simpleMatch[1];
    const value = parseStringLiteral(simpleMatch[2] ?? '');
    if (!value) return 0;
    if (kind === 'getByLabel') return await page.getByLabel(value).count();
    if (kind === 'getByPlaceholder') return await page.getByPlaceholder(value).count();
    if (kind === 'getByTestId') return await page.getByTestId(value).count();
    if (kind === 'getByText') return await page.getByText(value).count();
    if (kind === 'getByAltText') return await page.getByAltText(value).count();
    if (kind === 'getByTitle') return await page.getByTitle(value).count();
  }
  const locatorMatch = expression.match(/^page\.locator\(("(?:[^\\"]|\\.)*")\)$/);
  if (locatorMatch) {
    const selector = parseStringLiteral(locatorMatch[1] ?? '');
    if (selector) return await page.locator(selector).count();
  }
  return 0;
}

async function markUniqueness(page: import('@playwright/test').Page, elements: DomElementEvidence[]): Promise<void> {
  for (const el of elements) {
    for (const c of el.candidates.slice(0, 6)) {
      try {
        const count = await countCandidate(page, c.expression);
        c.unique = count === 1;
        if (c.unique) c.score += 10;
        if (count > 1) c.reason += `; ${count} matches - scope may be needed`;
      } catch {
        c.unique = false;
      }
    }
    el.candidates.sort((a, b) => b.score - a.score);
  }
}

export async function scanDom(cfg: RepairConfig, url: string, name?: string): Promise<DomScanResult> {
  const browser = await browserType(cfg.scan.browser).launch({ headless: cfg.scan.headless });
  const context = await browser.newContext({
    storageState: cfg.scan.storageState && await fs.pathExists(cfg.scan.storageState) ? cfg.scan.storageState : undefined,
  });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
  if (cfg.scan.waitAfterLoadMs > 0) await page.waitForTimeout(cfg.scan.waitAfterLoadMs);

  const policy = cfg.locatorPolicy;
  const raw = await page.evaluate(({ testIdAttribute, includeHidden, maxElementsPerPage }) => {
    function txt(v: unknown): string | undefined {
      if (typeof v !== 'string') return undefined;
      const s = v.replace(/\s+/g, ' ').trim();
      return s ? s.slice(0, 180) : undefined;
    }
    function cssPath(el: Element): string {
      if (!(el instanceof Element)) return '';
      const parts: string[] = [];
      let cur: Element | null = el;
      while (cur && cur.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
        let part = cur.nodeName.toLowerCase();
        const id = cur.getAttribute('id');
        if (id && /^[A-Za-z][-A-Za-z0-9_:.]*$/.test(id)) {
          part += `#${CSS.escape(id)}`;
          parts.unshift(part);
          break;
        }
        const testid = cur.getAttribute(testIdAttribute);
        if (testid) {
          part += `[${testIdAttribute}="${testid.replace(/"/g, '\\"')}"]`;
          parts.unshift(part);
          break;
        }
        const cls = Array.from(cur.classList).filter(Boolean).slice(0, 2);
        if (cls.length) part += cls.map((c) => `.${CSS.escape(c)}`).join('');
        const parent = cur.parentElement;
        if (parent) {
          const same = Array.from(parent.children).filter((x) => x.nodeName === cur!.nodeName);
          if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
        }
        parts.unshift(part);
        cur = parent;
      }
      return parts.join(' > ');
    }
    function xpath(el: Element): string {
      const segs: string[] = [];
      let cur: Element | null = el;
      while (cur && cur.nodeType === Node.ELEMENT_NODE) {
        const id = cur.getAttribute('id');
        if (id) {
          segs.unshift(`*[@id="${id}"]`);
          break;
        }
        let i = 1;
        let sib = cur.previousElementSibling;
        while (sib) {
          if (sib.nodeName === cur.nodeName) i++;
          sib = sib.previousElementSibling;
        }
        segs.unshift(`${cur.nodeName.toLowerCase()}[${i}]`);
        cur = cur.parentElement;
      }
      return '/' + segs.join('/');
    }
    function labelFor(el: Element): string | undefined {
      const id = el.getAttribute('id');
      if (id) {
        const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        const text = txt(label?.textContent ?? undefined);
        if (text) return text;
      }
      const parentLabel = el.closest('label');
      return txt(parentLabel?.textContent ?? undefined);
    }
    function visible(el: Element): boolean {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity || '1') > 0;
    }
    const selector = [
      'button', 'a[href]', 'input', 'textarea', 'select', '[role]', `[${testIdAttribute}]`,
      '[aria-label]', '[aria-labelledby]', '[placeholder]', '[title]', 'img[alt]', 'summary',
      'table', 'tr', 'td', 'th', '[contenteditable="true"]'
    ].join(',');
    const out: any[] = [];
    for (const el of Array.from(document.querySelectorAll(selector))) {
      const isVisible = visible(el);
      if (!includeHidden && !isVisible) continue;
      const attrs: Record<string, string | null> = {};
      for (const a of ['role', 'type', 'href', 'aria-label', 'aria-labelledby', 'placeholder', 'title', 'alt', 'id', 'name']) attrs[a] = el.getAttribute(a);
      let ariaName = txt(attrs['aria-label'] ?? undefined);
      const labelledBy = attrs['aria-labelledby'];
      if (!ariaName && labelledBy) {
        ariaName = txt(labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
      }
      const valueName = txt((el as HTMLInputElement).value);
      const text = txt(el.textContent ?? undefined);
      out.push({
        tag: el.tagName.toLowerCase(),
        attrs,
        name: ariaName || valueName || text,
        text,
        label: labelFor(el),
        placeholder: txt(el.getAttribute('placeholder') ?? undefined),
        title: txt(el.getAttribute('title') ?? undefined),
        alt: txt(el.getAttribute('alt') ?? undefined),
        id: txt(el.getAttribute('id') ?? undefined),
        testId: txt(el.getAttribute(testIdAttribute) ?? undefined),
        css: cssPath(el),
        xpath: xpath(el),
        visible: isVisible,
        enabled: !(el as HTMLInputElement).disabled,
        elementType: (el as HTMLInputElement).type || el.tagName.toLowerCase(),
      });
      if (out.length >= maxElementsPerPage) break;
    }
    return out;
  }, { testIdAttribute: policy.testIdAttribute, includeHidden: cfg.scan.includeHidden, maxElementsPerPage: cfg.scan.maxElementsPerPage });

  const elements: DomElementEvidence[] = raw.map((e: any) => {
    const role = inferRole(e.tag, e.attrs ?? {});
    const base: Omit<DomElementEvidence, 'candidates'> = {
      tag: e.tag,
      role,
      name: e.name,
      text: e.text,
      label: e.label,
      placeholder: e.placeholder,
      title: e.title,
      alt: e.alt,
      id: e.id,
      testId: e.testId,
      css: e.css,
      xpath: e.xpath,
      visible: Boolean(e.visible),
      enabled: e.enabled,
      elementType: e.elementType,
    };
    return { ...base, candidates: buildCandidates(base, policy) };
  });

  await markUniqueness(page, elements).catch(() => undefined);
  const result: DomScanResult = {
    generatedAt: new Date().toISOString(),
    url: page.url(),
    title: await page.title(),
    testIdAttribute: policy.testIdAttribute,
    elements,
  };
  const outName = safeName(name ?? new URL(url).pathname.replace(/\//g, '-') || 'home');
  await fs.ensureDir(path.join(cfg.agentStateDir, 'dom'));
  await fs.writeJson(path.join(cfg.agentStateDir, 'dom', `${outName}.json`), result, { spaces: 2 });
  await browser.close();
  return result;
}
