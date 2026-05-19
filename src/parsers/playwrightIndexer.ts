import fs from 'fs-extra';
import path from 'node:path';
import fg from 'fast-glob';
import type { CodeLocator, CodeMethod, FileIndex, ProjectIndex } from '../types.js';
import { collectImports, detectIncomplete, findMatchingBrace, lineNumberAt } from './common.js';
import { relFrom } from '../utils/paths.js';

function extractClassName(source: string): string | undefined {
  return source.match(/\bexport\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/)?.[1]
    ?? source.match(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/)?.[1];
}

function extractTsMethods(source: string): CodeMethod[] {
  const methods: CodeMethod[] = [];
  const methodRe = /((?:public\s+|private\s+|protected\s+)?(?:async\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*(?::\s*[^{}]+)?\s*)\{/g;
  let match: RegExpExecArray | null;
  while ((match = methodRe.exec(source))) {
    const name = match[2] ?? 'unknown';
    if (['if', 'for', 'while', 'switch', 'catch', 'function'].includes(name)) continue;
    const openIndex = methodRe.lastIndex - 1;
    const closeIndex = findMatchingBrace(source, openIndex);
    const body = source.slice(openIndex, closeIndex + 1);
    const inc = detectIncomplete(body);
    methods.push({
      name,
      signature: match[1]?.trim() ?? name,
      startLine: lineNumberAt(source, match.index),
      endLine: lineNumberAt(source, closeIndex),
      body,
      isIncomplete: inc.isIncomplete,
      incompleteReasons: inc.reasons,
    });
    methodRe.lastIndex = closeIndex + 1;
  }

  const arrowRe = /(?:export\s+)?(?:const|let)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>\s*\{/g;
  while ((match = arrowRe.exec(source))) {
    const name = match[1] ?? 'unknown';
    const openIndex = arrowRe.lastIndex - 1;
    const closeIndex = findMatchingBrace(source, openIndex);
    const body = source.slice(openIndex, closeIndex + 1);
    const inc = detectIncomplete(body);
    methods.push({
      name,
      signature: match[0].slice(0, -1).trim(),
      startLine: lineNumberAt(source, match.index),
      endLine: lineNumberAt(source, closeIndex),
      body,
      isIncomplete: inc.isIncomplete,
      incompleteReasons: inc.reasons,
    });
    arrowRe.lastIndex = closeIndex + 1;
  }
  return methods;
}

function extractTsLocators(source: string): CodeLocator[] {
  const locators: CodeLocator[] = [];
  const re = /(getByRole|getByText|getByTestId|getByLabel|getByPlaceholder|getByAltText|getByTitle|locator)\s*\(([^\n;]+?)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const before = source.slice(Math.max(0, match.index - 120), match.index);
    const name = before.match(/(?:const|let|readonly|private|public|protected)?\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:this\.)?(?:page\.)?$/)?.[1]
      ?? `${match[1]}_${locators.length + 1}`;
    locators.push({
      name,
      strategy: match[1] ?? 'unknown',
      selector: match[2]?.trim() ?? '',
      line: lineNumberAt(source, match.index),
      raw: match[0],
    });
  }

  const migratedRe = /(?:xpath|cssSelector|By\.xpath|By\.cssSelector)\s*\(\s*(['"])(.*?)\1\s*\)/g;
  while ((match = migratedRe.exec(source))) {
    locators.push({
      name: `migrated_${locators.length + 1}`,
      strategy: match[0].startsWith('css') || match[0].includes('cssSelector') ? 'css' : 'xpath',
      selector: match[2] ?? '',
      line: lineNumberAt(source, match.index),
      raw: match[0],
    });
  }
  return locators;
}

export async function indexPlaywrightProject(root: string, globs: string[]): Promise<ProjectIndex> {
  const files = await fg(globs, { cwd: root, absolute: true, onlyFiles: true, dot: false, ignore: ['node_modules/**', 'dist/**', 'reports/**'] });
  const indexed: FileIndex[] = [];
  for (const file of files.sort()) {
    const source = await fs.readFile(file, 'utf8');
    indexed.push({
      absPath: file,
      relPath: relFrom(root, file),
      className: extractClassName(source),
      imports: collectImports(source),
      methods: extractTsMethods(source),
      locators: extractTsLocators(source),
    });
  }
  return { generatedAt: new Date().toISOString(), root: path.resolve(root), files: indexed };
}
