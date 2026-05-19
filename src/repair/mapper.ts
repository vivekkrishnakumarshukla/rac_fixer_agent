import path from 'node:path';
import type { FileIndex, ProjectIndex } from '../types.js';

export interface FileMapping {
  selenium?: FileIndex;
  playwright?: FileIndex;
  confidence: number;
  reason: string;
}

function normalizedBase(relPath: string): string {
  return path.basename(relPath).replace(/(Test|\.spec)?\.(java|ts)$/i, '').toLowerCase();
}

function folderScore(a: string, b: string): number {
  const as = a.toLowerCase().split(/[\\/]/).filter(Boolean);
  const bs = b.toLowerCase().split(/[\\/]/).filter(Boolean);
  const common = as.filter((x) => bs.includes(x)).length;
  return common / Math.max(as.length, bs.length, 1);
}

export function mapFiles(selenium: ProjectIndex, playwright: ProjectIndex): FileMapping[] {
  const mappings: FileMapping[] = [];
  const used = new Set<string>();
  for (const s of selenium.files) {
    const sb = normalizedBase(s.relPath);
    let best: FileIndex | undefined;
    let bestScore = 0;
    let reason = '';
    for (const p of playwright.files) {
      if (used.has(p.absPath)) continue;
      const pb = normalizedBase(p.relPath);
      let score = 0;
      if (s.className && p.className && s.className.replace(/Test$/i, '').toLowerCase() === p.className.replace(/Test$/i, '').toLowerCase()) score += 0.55;
      if (sb === pb) score += 0.35;
      score += folderScore(s.relPath, p.relPath) * 0.25;
      if (score > bestScore) {
        bestScore = score;
        best = p;
        reason = `class/base/folder match score ${score.toFixed(2)}`;
      }
    }
    if (best && bestScore >= 0.35) {
      used.add(best.absPath);
      mappings.push({ selenium: s, playwright: best, confidence: Math.min(1, bestScore), reason });
    } else {
      mappings.push({ selenium: s, confidence: 0, reason: 'no matching Playwright file found' });
    }
  }
  for (const p of playwright.files) {
    if (!used.has(p.absPath)) mappings.push({ playwright: p, confidence: 0, reason: 'no matching Selenium file found' });
  }
  return mappings.sort((a, b) => (b.confidence - a.confidence));
}

export function summarizeMapping(mappings: FileMapping[]): object[] {
  return mappings.map((m) => ({
    selenium: m.selenium?.relPath,
    playwright: m.playwright?.relPath,
    confidence: m.confidence,
    reason: m.reason,
  }));
}
