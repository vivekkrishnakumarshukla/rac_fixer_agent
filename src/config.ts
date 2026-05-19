import fs from 'fs-extra';
import path from 'node:path';
import YAML from 'yaml';
import dotenv from 'dotenv';
import { z } from 'zod';
import type { RepairConfig } from './types.js';

dotenv.config();

const ConfigSchema = z.object({
  workspaceRoot: z.string(),
  seleniumProject: z.string(),
  playwrightProject: z.string(),
  baseUrl: z.string().optional(),
  agentStateDir: z.string().default('.repair-agent'),
  locatorPolicy: z.object({
    testIdAttribute: z.string().default('data-testid'),
    preferredOrder: z.array(z.string()).default(['getByRole', 'getByLabel', 'getByPlaceholder', 'getByTestId', 'getByText', 'css', 'xpath']),
    allowXPathFallback: z.boolean().default(true),
    forbidBlindNth: z.boolean().default(true),
    requireUniqueLocator: z.boolean().default(true),
    requireAssertionsForNavigation: z.boolean().default(true),
  }),
  projectGlobs: z.object({
    seleniumPages: z.array(z.string()),
    seleniumTests: z.array(z.string()),
    seleniumResources: z.array(z.string()).default([]),
    playwrightPages: z.array(z.string()),
    playwrightTests: z.array(z.string()),
    playwrightResources: z.array(z.string()).default([]),
  }),
  llm: z.object({
    providerOrder: z.array(z.enum(['deepseek', 'openai', 'anthropic', 'azureOpenAI'])).default(['deepseek', 'openai']),
    temperature: z.number().default(0.1),
    maxTokens: z.number().default(12000),
    requestTimeoutMs: z.number().default(120000),
    deepseek: z.any().optional(),
    openai: z.any().optional(),
    anthropic: z.any().optional(),
    azureOpenAI: z.any().optional(),
  }),
  scan: z.object({
    browser: z.enum(['chromium', 'firefox', 'webkit']).default('chromium'),
    headless: z.boolean().default(false),
    storageState: z.string().optional(),
    extraUrls: z.array(z.string()).default([]),
    maxElementsPerPage: z.number().default(700),
    waitAfterLoadMs: z.number().default(1000),
    includeHidden: z.boolean().default(false),
  }),
  validation: z.object({
    commands: z.array(z.string()).default(['npm install', 'npx tsc --noEmit', 'npx playwright test --list']),
    maxRepairIterations: z.number().default(3),
    stopOnFirstPassingIteration: z.boolean().default(true),
  }),
  repair: z.object({
    dryRunByDefault: z.boolean().default(true),
    backupBeforePatch: z.boolean().default(true),
    neverModify: z.array(z.string()).default(['node_modules/**', '.git/**']),
    preserveImports: z.boolean().default(true),
    preserveTestData: z.boolean().default(true),
    allowStructureEnhancement: z.boolean().default(true),
    allowedStructureEnhancements: z.array(z.string()).default([]),
  }),
});

function expandEnv(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(/\$\{([^}:]+)(?::([^}]*))?\}/g, (_, key: string, fallback: string) => {
      const envValue = process.env[key];
      return envValue === undefined || envValue === '' ? fallback ?? '' : envValue;
    });
  }
  if (Array.isArray(value)) return value.map(expandEnv);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, expandEnv(v)]));
  }
  return value;
}

export async function loadConfig(configPath: string): Promise<RepairConfig> {
  const absConfig = path.resolve(configPath);
  const text = await fs.readFile(absConfig, 'utf8');
  const parsed = expandEnv(YAML.parse(text));
  const cfg = ConfigSchema.parse(parsed) as RepairConfig;
  const configDir = path.dirname(absConfig);

  const workspaceRoot = path.resolve(configDir, cfg.workspaceRoot);
  cfg.workspaceRoot = workspaceRoot;
  cfg.seleniumProject = path.resolve(workspaceRoot, cfg.seleniumProject);
  cfg.playwrightProject = path.resolve(workspaceRoot, cfg.playwrightProject);
  cfg.agentStateDir = path.resolve(configDir, cfg.agentStateDir);
  if (cfg.scan.storageState) cfg.scan.storageState = path.resolve(cfg.playwrightProject, cfg.scan.storageState);
  return cfg;
}

export async function ensureStateDirs(cfg: RepairConfig): Promise<void> {
  for (const dir of ['index', 'dom', 'codegen', 'patches', 'backups', 'validation', 'reports']) {
    await fs.ensureDir(path.join(cfg.agentStateDir, dir));
  }
}
