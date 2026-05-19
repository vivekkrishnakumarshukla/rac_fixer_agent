import fs from 'fs-extra';
import path from 'node:path';
import type { RepairConfig, RepairTarget, ValidationResult } from '../types.js';
import { chat } from '../llm/gateway.js';
import { buildRepairMessages } from './promptBuilder.js';
import { parseLlmPatch } from './patchSchema.js';
import { saveAndMaybeApplyPatch } from './patcher.js';
import { runValidation, validationOk } from '../validation/runner.js';
import { log } from '../utils/logger.js';

export interface RepairOptions {
  apply: boolean;
  validate: boolean;
  focusedSpec?: string;
  label?: string;
}

export async function repairOne(cfg: RepairConfig, target: RepairTarget, options: RepairOptions): Promise<void> {
  let history: ValidationResult[] = [];
  const iterations = options.apply && options.validate ? cfg.validation.maxRepairIterations : 1;
  for (let i = 1; i <= iterations; i++) {
    log.step(`LLM repair iteration ${i}/${iterations}`);
    const messages = await buildRepairMessages(cfg, target, history);
    const response = await chat(cfg, messages);
    const patch = parseLlmPatch(response.content);
    patch.notes = [...(patch.notes ?? []), `provider=${response.provider}`, `model=${response.model}`];
    const result = await saveAndMaybeApplyPatch(cfg, patch, options.apply, options.label ?? 'repair-one');
    log.ok(`${options.apply ? 'Applied' : 'Saved dry-run'} patch: ${result.patchPath}`);
    if (result.skipped.length) log.warn(`Skipped files: ${result.skipped.join('; ')}`);
    if (!options.apply || !options.validate) break;

    const extra = options.focusedSpec ? [`npx playwright test ${options.focusedSpec}`] : [];
    history = await runValidation(cfg, extra);
    const failed = history.filter((r) => !r.ok);
    if (validationOk(history)) {
      log.ok('Validation passed.');
      break;
    }
    log.warn(`Validation failed on ${failed.map((f) => f.command).join(', ')}`);
    if (i === iterations) {
      const report = path.join(cfg.agentStateDir, 'reports', `failed-after-${iterations}-iterations.json`);
      await fs.ensureDir(path.dirname(report));
      await fs.writeJson(report, { target, history }, { spaces: 2 });
      log.error(`Stopped after max iterations. See ${report}`);
    }
  }
}
