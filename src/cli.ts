#!/usr/bin/env node
import fs from 'fs-extra';
import path from 'node:path';
import { Command } from 'commander';
import { loadConfig, ensureStateDirs } from './config.js';
import { log } from './utils/logger.js';
import { indexSeleniumProject } from './parsers/seleniumIndexer.js';
import { indexPlaywrightProject } from './parsers/playwrightIndexer.js';
import { mapFiles, summarizeMapping } from './repair/mapper.js';
import { scanDom } from './dom/domScanner.js';
import { runCodegen } from './codegen/codegenRunner.js';
import { runValidation } from './validation/runner.js';
import { repairOne } from './repair/repairEngine.js';
import type { RepairConfig, RepairTarget } from './types.js';

async function cfgFrom(options: any): Promise<RepairConfig> {
  const config = await loadConfig(options.config ?? 'repair.config.yaml');
  await ensureStateDirs(config);
  return config;
}

function combinedGlobs(...groups: string[][]): string[] {
  return groups.flat();
}

const program = new Command();
program
  .name('repair-agent')
  .description('Repair Selenium Java migrated Playwright TypeScript frameworks using DOM scan + LLM patch loop')
  .version('1.0.0');

program.command('doctor')
  .requiredOption('-c, --config <path>', 'config file')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    log.ok('Configuration loaded');
    console.log(JSON.stringify({
      seleniumProject: cfg.seleniumProject,
      playwrightProject: cfg.playwrightProject,
      agentStateDir: cfg.agentStateDir,
      baseUrl: cfg.baseUrl,
      llmProviderOrder: cfg.llm.providerOrder,
      locatorPolicy: cfg.locatorPolicy,
    }, null, 2));
  });

program.command('index')
  .requiredOption('-c, --config <path>', 'config file')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    log.step('Indexing Selenium Java project');
    const selenium = await indexSeleniumProject(cfg.seleniumProject, combinedGlobs(cfg.projectGlobs.seleniumPages, cfg.projectGlobs.seleniumTests));
    log.step('Indexing Playwright TypeScript project');
    const playwright = await indexPlaywrightProject(cfg.playwrightProject, combinedGlobs(cfg.projectGlobs.playwrightPages, cfg.projectGlobs.playwrightTests));
    await fs.writeJson(path.join(cfg.agentStateDir, 'index', 'selenium-index.json'), selenium, { spaces: 2 });
    await fs.writeJson(path.join(cfg.agentStateDir, 'index', 'playwright-index.json'), playwright, { spaces: 2 });
    const mappings = mapFiles(selenium, playwright);
    await fs.writeJson(path.join(cfg.agentStateDir, 'index', 'mapping-report.json'), summarizeMapping(mappings), { spaces: 2 });
    log.ok(`Indexed ${selenium.files.length} Selenium files and ${playwright.files.length} Playwright files.`);
  });

program.command('scan')
  .requiredOption('-c, --config <path>', 'config file')
  .option('-u, --url <url>', 'url to scan')
  .option('-n, --name <name>', 'scan name used in .repair-agent/dom/<name>.json')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    const url = options.url ?? cfg.baseUrl;
    if (!url) throw new Error('Provide --url or baseUrl in config/.env');
    log.step(`Scanning DOM: ${url}`);
    const result = await scanDom(cfg, url, options.name);
    log.ok(`Scanned ${result.elements.length} elements from ${result.url}`);
  });

program.command('codegen')
  .requiredOption('-c, --config <path>', 'config file')
  .option('-u, --url <url>', 'url for Playwright codegen')
  .option('-n, --name <name>', 'recording name')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    const url = options.url ?? cfg.baseUrl;
    if (!url) throw new Error('Provide --url or baseUrl in config/.env');
    log.step('Launching Playwright codegen. Complete manual steps and close the inspector when done.');
    const out = await runCodegen(cfg, url, options.name);
    log.ok(`Saved codegen snippet: ${out}`);
  });

program.command('validate')
  .requiredOption('-c, --config <path>', 'config file')
  .option('--spec <path>', 'focused Playwright spec path relative to playwright project')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    const extra = options.spec ? [`npx playwright test ${options.spec}`] : [];
    const results = await runValidation(cfg, extra);
    for (const r of results) {
      console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.command} (${r.durationMs}ms)`);
      if (!r.ok) console.log(`${r.stdout}\n${r.stderr}`.trim());
    }
  });

program.command('repair-one')
  .requiredOption('-c, --config <path>', 'config file')
  .option('--selenium-test <path>', 'Selenium test path relative to selenium project')
  .option('--selenium-page <path>', 'Selenium page path relative to selenium project')
  .option('--playwright-test <path>', 'Playwright test path relative to playwright project')
  .option('--playwright-page <path>', 'Playwright page path relative to playwright project')
  .option('--dom <names>', 'comma-separated DOM scan names')
  .option('--codegen <names>', 'comma-separated codegen names')
  .option('--apply', 'apply patch to Playwright project')
  .option('--dry-run', 'save patch only')
  .option('--no-validate', 'do not run validation after applying')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    const apply = Boolean(options.apply) && !Boolean(options.dryRun);
    const target: RepairTarget = {
      seleniumTest: options.seleniumTest,
      seleniumPage: options.seleniumPage,
      playwrightTest: options.playwrightTest,
      playwrightPage: options.playwrightPage,
      domNames: options.dom ? String(options.dom).split(',').map((s) => s.trim()).filter(Boolean) : [],
      codegenNames: options.codegen ? String(options.codegen).split(',').map((s) => s.trim()).filter(Boolean) : [],
    };
    if (!target.playwrightTest && !target.playwrightPage) throw new Error('Provide --playwright-test and/or --playwright-page');
    await repairOne(cfg, target, { apply, validate: options.validate !== false, focusedSpec: target.playwrightTest, label: 'repair-one' });
  });

program.command('repair')
  .requiredOption('-c, --config <path>', 'config file')
  .option('--apply', 'apply patches; default is dry-run')
  .option('--limit <n>', 'maximum file mappings to repair', '20')
  .option('--dom <names>', 'comma-separated DOM scan names shared for all repairs')
  .option('--codegen <names>', 'comma-separated codegen names shared for all repairs')
  .option('--no-validate', 'do not validate after each patch')
  .action(async (options) => {
    const cfg = await cfgFrom(options);
    const seleniumIndexPath = path.join(cfg.agentStateDir, 'index', 'selenium-index.json');
    const pwIndexPath = path.join(cfg.agentStateDir, 'index', 'playwright-index.json');
    if (!(await fs.pathExists(seleniumIndexPath)) || !(await fs.pathExists(pwIndexPath))) {
      throw new Error('Run index command first.');
    }
    const selenium = await fs.readJson(seleniumIndexPath);
    const playwright = await fs.readJson(pwIndexPath);
    const mappings = mapFiles(selenium, playwright).filter((m) => m.selenium && m.playwright && m.confidence >= 0.35);
    const limit = Number(options.limit ?? 20);
    const domNames = options.dom ? String(options.dom).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const codegenNames = options.codegen ? String(options.codegen).split(',').map((s) => s.trim()).filter(Boolean) : [];
    for (const m of mappings.slice(0, limit)) {
      const target: RepairTarget = {
        seleniumTest: m.selenium!.relPath.includes('/test/') ? m.selenium!.relPath : undefined,
        seleniumPage: m.selenium!.relPath.includes('/main/') ? m.selenium!.relPath : m.selenium!.relPath,
        playwrightTest: m.playwright!.relPath.includes('tests/') ? m.playwright!.relPath : undefined,
        playwrightPage: m.playwright!.relPath.includes('src/pages') ? m.playwright!.relPath : undefined,
        domNames,
        codegenNames,
      };
      log.step(`Repairing mapping ${m.selenium!.relPath} -> ${m.playwright!.relPath}`);
      await repairOne(cfg, target, { apply: Boolean(options.apply), validate: options.validate !== false, focusedSpec: target.playwrightTest, label: m.playwright!.relPath.replace(/[\\/]/g, '-') });
    }
  });

program.parseAsync(process.argv).catch((err) => {
  log.error(err.stack || err.message);
  process.exit(1);
});
