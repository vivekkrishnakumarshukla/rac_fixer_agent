export function lineNumberAt(source: string, index: number): number {
  return source.slice(0, index).split(/\r?\n/).length;
}

export function collectImports(source: string): string[] {
  return source
    .split(/\r?\n/)
    .filter((line) => /^\s*(import\s|package\s|const\s+\w+\s*=\s*require\()/.test(line))
    .map((line) => line.trim());
}

export function findMatchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  let inString: string | null = null;
  let escaped = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch;
      continue;
    }
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return source.length - 1;
}

export function truncate(text: string, max = 18000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.floor(max / 2))}\n\n/* ...TRUNCATED... */\n\n${text.slice(-Math.floor(max / 2))}`;
}

export function detectIncomplete(body: string): { isIncomplete: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (/TODO|FIXME|vibe|missing|not implemented|to be implemented/i.test(body)) reasons.push('contains TODO/FIXME/vibe/missing marker');
  if (/throw\s+new\s+Error\s*\(\s*['"](TODO|Not implemented|No canonical action matched)/i.test(body)) reasons.push('throws not implemented error');
  if (/\/\/\s*(click|enter|fill|select|verify|validate|navigate|open|pass|assert)/i.test(body) && !/(await|expect\(|\.click\(|\.fill\(|\.goto\()/i.test(body)) reasons.push('contains action-like comment without implementation');
  const noCommentBody = body.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').trim();
  if (/^\{?\s*\}?$/.test(noCommentBody)) reasons.push('empty method body');
  return { isIncomplete: reasons.length > 0, reasons };
}
