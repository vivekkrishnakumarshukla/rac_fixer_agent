import fs from 'fs-extra';
import path from 'node:path';
import fg from 'fast-glob';
import type { CodeLocator, CodeMethod, FileIndex, ProjectIndex } from '../types.js';
import { collectImports, detectIncomplete, findMatchingBrace, lineNumberAt } from './common.js';
import { relFrom } from '../utils/paths.js';

function extractClassName(source: string): string | undefined {
  return source.match(/\b(class|interface|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/)?.[2];
}

function extractPackageName(source: string): string | undefined {
  return source.match(/^\s*package\s+([A-Za-z0-9_.]+)\s*;/m)?.[1];
}

function extractJavaMethods(source: string): CodeMethod[] {
  const methods: CodeMethod[] = [];
  const methodRe = /((?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>\[\], ?]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;{}]*\)\s*(?:throws\s+[\w, ]+\s*)?)\{/g;
  let match: RegExpExecArray | null;
  while ((match = methodRe.exec(source))) {
    const signature = match[1]?.trim() ?? '';
    const name = match[2] ?? 'unknown';
    const openIndex = methodRe.lastIndex - 1;
    const closeIndex = findMatchingBrace(source, openIndex);
    const body = source.slice(openIndex, closeIndex + 1);
    const inc = detectIncomplete(body);
    methods.push({
      name,
      signature,
      startLine: lineNumberAt(source, match.index),
      endLine: lineNumberAt(source, closeIndex),
      body,
      isIncomplete: inc.isIncomplete,
      incompleteReasons: inc.reasons,
    });
    methodRe.lastIndex = closeIndex + 1;
  }
  return methods;
}

function extractJavaLocators(source: string): CodeLocator[] {
  const locators: CodeLocator[] = [];
  const patterns: Array<{ strategy: string; re: RegExp }> = [
    { strategy: 'xpath', re: /(?:By\.)?xpath\s*\(\s*"([^"]+)"\s*\)/g },
    { strategy: 'xpath', re: /(?:By\.)?xpath\s*\(\s*'([^']+)'\s*\)/g },
    { strategy: 'css', re: /(?:By\.)?cssSelector\s*\(\s*"([^"]+)"\s*\)/g },
    { strategy: 'css', re: /(?:By\.)?cssSelector\s*\(\s*'([^']+)'\s*\)/g },
    { strategy: 'id', re: /(?:By\.)?id\s*\(\s*"([^"]+)"\s*\)/g },
    { strategy: 'name', re: /(?:By\.)?name\s*\(\s*"([^"]+)"\s*\)/g },
    { strategy: 'linkText', re: /(?:By\.)?linkText\s*\(\s*"([^"]+)"\s*\)/g },
    { strategy: 'partialLinkText', re: /(?:By\.)?partialLinkText\s*\(\s*"([^"]+)"\s*\)/g },
  ];
  for (const { strategy, re } of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(source))) {
      const before = source.slice(Math.max(0, match.index - 160), match.index);
      const name = before.match(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:new\s+)?$/)?.[1]
        ?? before.match(/@FindBy\([^\n]+\)\s*(?:private|public|protected)?\s*WebElement\s+([A-Za-z_][A-Za-z0-9_]*)/s)?.[1]
        ?? `${strategy}_${locators.length + 1}`;
      locators.push({
        name,
        strategy,
        selector: match[1] ?? '',
        line: lineNumberAt(source, match.index),
        raw: match[0],
      });
    }
  }

  const findByRe = /@FindBy\s*\(\s*(xpath|css|id|name|linkText|partialLinkText)\s*=\s*"([^"]+)"\s*\)\s*(?:private|public|protected)?\s*WebElement\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  let f: RegExpExecArray | null;
  while ((f = findByRe.exec(source))) {
    locators.push({
      name: f[3] ?? `findBy_${locators.length + 1}`,
      strategy: f[1] ?? 'unknown',
      selector: f[2] ?? '',
      line: lineNumberAt(source, f.index),
      raw: f[0],
    });
  }
  return locators;
}

export async function indexSeleniumProject(root: string, globs: string[]): Promise<ProjectIndex> {
  const files = await fg(globs, { cwd: root, absolute: true, onlyFiles: true, dot: false });
  const indexed: FileIndex[] = [];
  for (const file of files.sort()) {
    const source = await fs.readFile(file, 'utf8');
    indexed.push({
      absPath: file,
      relPath: relFrom(root, file),
      className: extractClassName(source),
      packageName: extractPackageName(source),
      imports: collectImports(source),
      methods: extractJavaMethods(source),
      locators: extractJavaLocators(source),
    });
  }
  return { generatedAt: new Date().toISOString(), root: path.resolve(root), files: indexed };
}
