// Spoon and cup weights for common baking ingredients, matched by name.

import list from './common-ingredients.json' with { type: 'json' };
import type { SpoonWeights } from './units.ts';

interface CommonEntry {
  names: string[];
  art: string;
  tsp?: number;
  tbsp?: number;
  cup?: number;
  countWord?: string;
}

const entries = list as CommonEntry[];

function tidy(name: string): string {
  return name.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface CommonMatch extends SpoonWeights {
  art: string;
  countWord?: string;
}

/** Look an ingredient up by name. Returns null when we do not know it. */
export function findCommon(name: string): CommonMatch | null {
  const wanted = tidy(name);
  if (!wanted) return null;
  let entry = entries.find((e) => e.names.includes(wanted));
  if (!entry) {
    // "Kerrygold butter" still counts as butter. Longest name wins.
    let bestLength = 0;
    for (const e of entries) {
      for (const n of e.names) {
        if (n.length > bestLength && new RegExp(`(^| )${n}( |$)`).test(wanted)) {
          entry = e;
          bestLength = n.length;
        }
      }
    }
  }
  if (!entry) return null;
  const match: CommonMatch = { art: entry.art };
  if (entry.tsp != null) match.gramsPerTsp = entry.tsp;
  if (entry.tbsp != null) match.gramsPerTbsp = entry.tbsp;
  if (entry.cup != null) match.gramsPerCup = entry.cup;
  if (entry.countWord) match.countWord = entry.countWord;
  return match;
}
