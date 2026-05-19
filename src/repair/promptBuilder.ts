import fs from 'fs-extra';
import path from 'node:path';
import type { DomScanResult, RepairConfig, RepairTarget, ValidationResult } from '../types.js';
import type { ChatMessage } from '../llm/gateway.js';
import { truncate } from '../parsers/common.js';

async function readMaybe(base: string, rel?: string): Promise<string> {
  if (!rel) return '';
  const abs = path.isAbsolute(rel) ? rel : path.join(base, rel);
  if (!(await fs.pathExists(abs))) return `/* FILE NOT FOUND: ${rel} */`;
  return await fs.readFile(abs, 'utf8');
}

async function readDom(cfg: RepairConfig, names: string[]): Promise<DomScanResult[]> {
  const out: DomScanResult[] = [];
  for (const n of names) {
    const file = path.join(cfg.agentStateDir, 'dom', `${n}.json`);
    if (await fs.pathExists(file)) out.push(await fs.readJson(file));
  }
  return out;
}

async function readCodegen(cfg: RepairConfig, names: string[]): Promise<Array<{ name: string; content: string }>> {
  const out: Array<{ name: string; content: string }> = [];
  for (const n of names) {
    const file = path.join(cfg.agentStateDir, 'codegen', `${n}.spec.ts`);
    if (await fs.pathExists(file)) out.push({ name: n, content: await fs.readFile(file, 'utf8') });
  }
  return out;
}

function compactDom(dom: DomScanResult[]): unknown {
  return dom.map((d) => ({
    url: d.url,
    title: d.title,
    elements: d.elements.slice(0, 300).map((e) => ({
      tag: e.tag,
      role: e.role,
      name: e.name,
      text: e.text,
      label: e.label,
      placeholder: e.placeholder,
      testId: e.testId,
      elementType: e.elementType,
      visible: e.visible,
      candidates: e.candidates.slice(0, 5),
    })),
  }));
}

export async function buildRepairMessages(
  cfg: RepairConfig,
  target: RepairTarget,
  validationHistory: ValidationResult[] = [],
): Promise<ChatMessage[]> {
  const seleniumTest = await readMaybe(cfg.seleniumProject, target.seleniumTest);
  const seleniumPage = await readMaybe(cfg.seleniumProject, target.seleniumPage);
  const pwTest = await readMaybe(cfg.playwrightProject, target.playwrightTest);
  const pwPage = await readMaybe(cfg.playwrightProject, target.playwrightPage);
  const dom = await readDom(cfg, target.domNames);
  const codegen = await readCodegen(cfg, target.codegenNames);

  const system = `You are a senior QA automation architect repairing a Selenium Java to Playwright TypeScript migration.\n\nRules:\n- Selenium Java source is the business-flow truth.\n- Migrated Playwright TypeScript structure, class names, test names and test data intention must be preserved.\n- Fill missing/vibe-coded Playwright steps from Selenium Java behavior.\n- Convert weak Selenium-style xpath/css selectors to Playwright locators when DOM/codegen evidence supports it.\n- Locator priority: ${cfg.locatorPolicy.preferredOrder.join(' > ')}.\n- Use CSS/XPath fallback only when no stronger locator is supported by evidence.\n- Avoid blind .nth(), locator('..') and brittle parent traversal. Scope with cards/tables/sections when needed.\n- Use Playwright auto-waiting and expect assertions; avoid Thread.sleep/waitForTimeout unless truly unavoidable.\n- Preserve test data, imports, logging and reporting unless broken.\n- You may add small helper files only if they match the allowed enhancements in config.\n- Return ONLY valid JSON matching this exact shape:\n{\n  \"summary\": \"what changed\",\n  \"confidence\": 0.0,\n  \"changedFiles\": [\n    {\"path\": \"relative/path/from/playwrightProject\", \"content\": \"full updated file content\", \"reason\": \"why\", \"safetyChecks\": [\"checks\"]}\n  ],\n  \"notes\": [\"optional notes\"],\n  \"blockers\": [\"optional exact blockers\"]\n}`;

  const user = {
    task: 'Repair migrated Playwright TypeScript files using Selenium Java truth, DOM locator evidence and codegen snippets.',
    target,
    configConstraints: {
      preserveTestData: cfg.repair.preserveTestData,
      allowedStructureEnhancements: cfg.repair.allowedStructureEnhancements,
      locatorPolicy: cfg.locatorPolicy,
    },
    seleniumTest: truncate(seleniumTest),
    seleniumPage: truncate(seleniumPage),
    migratedPlaywrightTest: truncate(pwTest),
    migratedPlaywrightPage: truncate(pwPage),
    domEvidence: compactDom(dom),
    codegenEvidence: codegen.map((c) => ({ name: c.name, content: truncate(c.content, 12000) })),
    validationHistory: validationHistory.map((v) => ({ command: v.command, ok: v.ok, exitCode: v.exitCode, stdout: truncate(v.stdout, 6000), stderr: truncate(v.stderr, 6000) })),
  };

  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(user, null, 2) },
  ];
}
