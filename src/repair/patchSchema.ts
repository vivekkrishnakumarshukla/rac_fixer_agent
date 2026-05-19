import { z } from 'zod';

export const ChangedFileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  reason: z.string().optional().default('No reason provided'),
  safetyChecks: z.array(z.string()).optional().default([]),
});

export const LlmPatchSchema = z.object({
  summary: z.string().optional().default('No summary provided by model'),
  Summary: z.string().optional(),
  confidence: z.number().min(0).max(1).optional().default(0.5),
  changedFiles: z.array(ChangedFileSchema).default([]),
  notes: z.array(z.string()).optional().default([]),
  blockers: z.array(z.string()).optional().default([]),
});

export type LlmPatch = z.infer<typeof LlmPatchSchema>;

function stripFences(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
}

export function parseLlmPatch(content: string): LlmPatch {
  const stripped = stripFences(content);
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) throw new Error(`LLM did not return a JSON object: ${content.slice(0, 500)}`);
  const jsonText = stripped.slice(firstBrace, lastBrace + 1);
  const parsed = JSON.parse(jsonText);
  if (parsed.Summary && !parsed.summary) parsed.summary = parsed.Summary;
  if (!parsed.changedFiles && Array.isArray(parsed.files)) parsed.changedFiles = parsed.files;
  return LlmPatchSchema.parse(parsed);
}
