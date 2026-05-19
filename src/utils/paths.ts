import path from 'node:path';

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export function resolveFrom(base: string, maybeRelative: string | undefined): string | undefined {
  if (!maybeRelative) return undefined;
  if (path.isAbsolute(maybeRelative)) return maybeRelative;
  return path.resolve(base, maybeRelative);
}

export function relFrom(root: string, abs: string): string {
  return toPosix(path.relative(root, abs));
}

export function safeName(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'default';
}
