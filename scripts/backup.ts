// Saves a full copy of the live database, photos included, into backups/.
// That folder is in .gitignore, so backups never go into git.
//
//   npm run backup

import { mkdirSync, statSync } from 'node:fs';
import { DATABASE, wrangler } from './wrangler.ts';

const where = process.argv[2] === 'local' ? '--local' : '--remote';
const stamp = new Date().toISOString().replace(/[:T]/g, '.').slice(0, 16);
const file = `backups/pastry.${stamp}.sql`;

mkdirSync('backups', { recursive: true });
wrangler(['d1', 'export', DATABASE, where, '--output', file]);
console.log(`Backup saved: ${file} (${Math.round(statSync(file).size / 1024)} KB)`);
