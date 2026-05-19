import path from 'node:path';
import fs from 'fs-extra';
import { execa } from 'execa';
import type { RepairConfig } from '../types.js';
import { safeName } from '../utils/paths.js';

export async function runCodegen(cfg: RepairConfig, url: string, name?: string): Promise<string> {
  const outName = safeName(name ?? new URL(url).pathname.replace(/\//g, '-') || 'recording');
  const outPath = path.join(cfg.agentStateDir, 'codegen', `${outName}.spec.ts`);
  await fs.ensureDir(path.dirname(outPath));
  const args = ['playwright', 'codegen', '--target=playwright-test', `--output=${outPath}`, url];
  await execa('npx', args, { cwd: cfg.playwrightProject, stdio: 'inherit' });
  return outPath;
}
