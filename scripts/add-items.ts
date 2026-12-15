// Adds the ingredients and pastries listed in catalog/items.json.
//
//   npm run add-items          the live site
//   npm run add-items:local    the practice copy on this computer
//
// It only ever adds rows that are not there yet (INSERT OR IGNORE).
// It never changes or brings back anything that is already in the database,
// so nothing Mom changed or removed can be overwritten.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCatalog } from '../shared/catalog.ts';
import { DATABASE, whereFlag, wrangler } from './wrangler.ts';

const where = whereFlag(process.argv[2]);
const file = new URL('../catalog/items.json', import.meta.url);

let catalog;
try {
  catalog = readCatalog(JSON.parse(readFileSync(file, 'utf8')));
} catch (error) {
  console.error(`catalog/items.json has a problem: ${(error as Error).message}`);
  process.exit(1);
}

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;

function existingIds(table: string): Set<string> {
  const out = wrangler(['d1', 'execute', DATABASE, where, '--json', '--command', `SELECT id FROM ${table}`], { quiet: true });
  const parsed = JSON.parse(out) as { results: { id: string }[] }[];
  return new Set(parsed[0].results.map((r) => r.id));
}

const have = { ingredients: existingIds('ingredients'), pastries: existingIds('pastries') };
const added: string[] = [];
const leftAlone: string[] = [];
const statements: string[] = [];

function plan(table: 'ingredients' | 'pastries', record: { id: string; name: string }) {
  const { id, ...data } = record;
  if (have[table].has(id)) {
    leftAlone.push(record.name);
    return;
  }
  added.push(record.name);
  statements.push(
    `INSERT OR IGNORE INTO ${table} (id, data, field_ts, updated_at) VALUES (${quote(id)}, ${quote(JSON.stringify(data))}, '{}', 0);`,
  );
}

for (const ingredient of catalog.ingredients) plan('ingredients', ingredient);
for (const pastry of catalog.pastries) plan('pastries', pastry);

if (statements.length > 0) {
  const sqlFile = join(mkdtempSync(join(tmpdir(), 'pastry-')), 'add-items.sql');
  writeFileSync(sqlFile, statements.join('\n') + '\n');
  wrangler(['d1', 'execute', DATABASE, where, '--yes', '--file', sqlFile], { quiet: true });
}

console.log(added.length > 0 ? `Added: ${added.join(', ')}` : 'Nothing new to add.');
if (leftAlone.length > 0) console.log(`Already there, left alone: ${leftAlone.join(', ')}`);
