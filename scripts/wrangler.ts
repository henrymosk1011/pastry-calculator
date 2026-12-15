// Small helper so the other scripts can call wrangler.

import { spawnSync } from 'node:child_process';

export const DATABASE = 'pastry-db';

export function wrangler(args: string[], options: { input?: string; quiet?: boolean } = {}): string {
  const result = spawnSync('npx', ['wrangler', ...args], {
    input: options.input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', options.quiet ? 'pipe' : 'inherit'],
  });
  if (result.status !== 0) {
    if (result.stdout) console.error(result.stdout);
    if (options.quiet && result.stderr) console.error(result.stderr);
    console.error(`\nwrangler ${args[0]} did not finish. Nothing else was changed.`);
    process.exit(1);
  }
  return result.stdout ?? '';
}

/** "remote" is the live site. "local" is the practice copy on this computer. */
export function whereFlag(where: string | undefined): string {
  if (where === 'remote') return '--remote';
  if (where === 'local') return '--local';
  console.error('Say where: "remote" for the live site, or "local" for this computer.');
  process.exit(1);
}
