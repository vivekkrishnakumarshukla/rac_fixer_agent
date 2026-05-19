import fs from 'fs-extra';
import path from 'node:path';
import { execaCommand } from 'execa';
import type { RepairConfig, ValidationResult } from '../types.js';

export async function runValidation(cfg: RepairConfig, extraCommands: string[] = []): Promise<ValidationResult[]> {
  const commands = [...cfg.validation.commands, ...extraCommands];
  const results: ValidationResult[] = [];
  for (const command of commands) {
    const started = Date.now();
    try {
      const res = await execaCommand(command, { cwd: cfg.playwrightProject, all: false, reject: false, shell: true });
      results.push({
        ok: res.exitCode === 0,
        command,
        exitCode: res.exitCode ?? 0,
        stdout: res.stdout ?? '',
        stderr: res.stderr ?? '',
        durationMs: Date.now() - started,
      });
    } catch (err: any) {
      results.push({ ok: false, command, exitCode: err.exitCode ?? 1, stdout: err.stdout ?? '', stderr: err.stderr ?? err.message, durationMs: Date.now() - started });
    }
  }
  await fs.ensureDir(path.join(cfg.agentStateDir, 'validation'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.writeJson(path.join(cfg.agentStateDir, 'validation', `${stamp}.json`), results, { spaces: 2 });
  return results;
}

export function validationOk(results: ValidationResult[]): boolean {
  return results.every((r) => r.ok);
}
