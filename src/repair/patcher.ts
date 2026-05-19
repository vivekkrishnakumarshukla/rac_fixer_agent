import fs from 'fs-extra';
import path from 'node:path';
import ignore from 'ignore';
import type { RepairConfig } from '../types.js';
import type { LlmPatch } from './patchSchema.js';
import { safeName, toPosix } from '../utils/paths.js';

export interface ApplyResult {
  applied: boolean;
  patchPath: string;
  changed: string[];
  skipped: string[];
}

function isAllowedPath(cfg: RepairConfig, rel: string): { ok: boolean; reason?: string } {
  const normalized = toPosix(rel).replace(/^\/+/, '');
  const ig = ignore().add(cfg.repair.neverModify);
  if (ig.ignores(normalized)) return { ok: false, reason: 'blocked by neverModify' };
  if (normalized.includes('..')) return { ok: false, reason: 'path traversal not allowed' };
  return { ok: true };
}

async function backupFile(cfg: RepairConfig, rel: string): Promise<void> {
  const src = path.join(cfg.playwrightProject, rel);
  if (!(await fs.pathExists(src))) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(cfg.agentStateDir, 'backups', stamp, rel);
  await fs.ensureDir(path.dirname(dest));
  await fs.copyFile(src, dest);
}

export async function saveAndMaybeApplyPatch(cfg: RepairConfig, patch: LlmPatch, apply: boolean, label = 'repair'): Promise<ApplyResult> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const patchPath = path.join(cfg.agentStateDir, 'patches', `${stamp}-${safeName(label)}.json`);
  await fs.ensureDir(path.dirname(patchPath));
  await fs.writeJson(patchPath, patch, { spaces: 2 });
  const changed: string[] = [];
  const skipped: string[] = [];
  if (!apply) return { applied: false, patchPath, changed, skipped };

  for (const file of patch.changedFiles) {
    const rel = toPosix(file.path).replace(/^\/+/, '');
    const allowed = isAllowedPath(cfg, rel);
    if (!allowed.ok) {
      skipped.push(`${rel}: ${allowed.reason}`);
      continue;
    }
    const abs = path.join(cfg.playwrightProject, rel);
    if (cfg.repair.backupBeforePatch) await backupFile(cfg, rel);
    await fs.ensureDir(path.dirname(abs));
    await fs.writeFile(abs, file.content, 'utf8');
    changed.push(rel);
  }
  return { applied: true, patchPath, changed, skipped };
}
