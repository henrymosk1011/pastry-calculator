// The shapes of the saved data, and all of the cost math.
// Nothing in here rounds. Rounding is for display only.

import { convert, type SpoonWeights, type Unit } from './units.ts';

export type Batch = 1 | 2 | 3;

export interface Ingredient extends SpoonWeights {
  id: string;
  name: string;
  /** Price of one package, in dollars. */
  price: number;
  /** How much is in one package. */
  packAmount: number;
  packUnit: Unit;
  /** For things sold by count: "packet", "piece", "egg". */
  countWord?: string;
  /** Which drawing to show until there is a photo. */
  art: string;
  photoId?: string | null;
  deletedAt?: number | null;
}

/** One ingredient in a saved recipe. Amounts are for a single batch. */
export interface RecipeLine {
  ingredientId: string;
  amount: number;
  unit: Unit;
  included: boolean;
  /** Slider range for a single batch: 0 to max, in steps of step. */
  max: number;
  step: number;
}

/** What she has on screen right now. Saved even when not finished. */
export interface Work {
  /** How many she is making, for a single batch. */
  count: number;
  batch: Batch;
  /** Amounts for a single batch, by ingredient id. */
  lines: Record<string, { amount: number; included: boolean }>;
  /** Selling price for one pastry, in dollars. */
  price: number | null;
}

export interface Pastry {
  id: string;
  name: string;
  art: string;
  photoId?: string | null;
  /** How many one single batch of the saved recipe makes. */
  makes: number;
  /** Quick pick buttons for "How many am I making?", for a single batch. */
  quick: number[];
  lines: RecipeLine[];
  work?: Work | null;
  deletedAt?: number | null;
}

export const DEFAULT_QUICK = [10, 16, 20, 32];

/** Cost of using some amount of an ingredient. Null when it cannot be worked out. */
export function ingredientCost(ing: Ingredient, amount: number, unit: Unit): number | null {
  if (!(ing.packAmount > 0)) return null;
  const inPackUnits = convert(amount, unit, ing.packUnit, ing);
  if (inPackUnits == null) return null;
  // Ingredient cost = package price / package amount x amount used.
  return (ing.price / ing.packAmount) * inPackUnits;
}

export function startingWork(p: Pastry): Work {
  const lines: Work['lines'] = {};
  for (const line of p.lines) {
    lines[line.ingredientId] = { amount: line.amount, included: line.included };
  }
  return { count: p.makes, batch: 1, lines, price: null };
}

/** The work in progress, filled in from the saved recipe where needed. */
export function currentWork(p: Pastry): Work {
  const base = startingWork(p);
  const w = p.work;
  if (!w) return base;
  const lines: Work['lines'] = {};
  for (const line of p.lines) {
    lines[line.ingredientId] = w.lines?.[line.ingredientId] ?? base.lines[line.ingredientId];
  }
  return {
    count: w.count > 0 ? w.count : base.count,
    batch: w.batch === 2 || w.batch === 3 ? w.batch : 1,
    lines,
    price: w.price ?? null,
  };
}

export interface LineResult {
  line: RecipeLine;
  ingredient: Ingredient | null;
  /** Amount for the chosen batch size. */
  amount: number;
  included: boolean;
  /** Cost for the chosen batch size. Null when it cannot be worked out. */
  cost: number | null;
  /** Slider range for the chosen batch size. */
  max: number;
  step: number;
}

export interface PastryResult {
  batch: Batch;
  /** How many she is making, for the chosen batch size. */
  count: number;
  lines: LineResult[];
  /** Whole batch cost. */
  total: number;
  /** Cost of one pastry. */
  each: number;
  price: number | null;
  /** What she keeps per pastry and per batch, after ingredients. */
  keepEach: number | null;
  keepBatch: number | null;
}

export function calculate(p: Pastry, ingredients: Record<string, Ingredient>): PastryResult {
  const w = currentWork(p);
  const batch = w.batch;
  // Always calculate from the single batch, then multiply.
  const count = Math.max(1, Math.round(w.count * batch));
  let total = 0;
  const lines: LineResult[] = [];
  for (const line of p.lines) {
    const found = ingredients[line.ingredientId];
    const ingredient = found && !found.deletedAt ? found : null;
    const state = w.lines[line.ingredientId];
    const amount = state.amount * batch;
    const included = state.included && ingredient != null;
    const cost = ingredient ? ingredientCost(ingredient, amount, line.unit) : null;
    if (included && cost != null) total += cost;
    lines.push({
      line,
      ingredient,
      amount,
      included: state.included,
      cost,
      max: line.max * batch,
      step: line.step * batch,
    });
  }
  const each = total / count;
  const price = w.price;
  return {
    batch,
    count,
    lines,
    total,
    each,
    price,
    keepEach: price == null ? null : price - each,
    keepBatch: price == null ? null : (price - each) * count,
  };
}

function same(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** True when what is on screen is not the saved recipe. Batch size does not count. */
export function differsFromRecipe(p: Pastry): boolean {
  if (!p.work) return false;
  const w = currentWork(p);
  if (!same(w.count, p.makes)) return true;
  for (const line of p.lines) {
    const state = w.lines[line.ingredientId];
    if (!same(state.amount, line.amount) || state.included !== line.included) return true;
  }
  return false;
}

const NICE_STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

/**
 * Pick a chunky slider range for an amount: about twice the amount,
 * with 5 to 11 stops, and the amount itself sitting on a stop when possible.
 */
export function niceRange(amount: number): { max: number; step: number } {
  const target = amount > 0 ? amount * 2 : 10;
  let best: { max: number; step: number; score: number } | null = null;
  for (const step of NICE_STEPS) {
    const max = Math.ceil(target / step - 1e-9) * step;
    const stops = Math.round(max / step) + 1;
    if (stops < 5 || stops > 11) continue;
    const onStop = amount > 0 && same(Math.round(amount / step) * step, amount);
    const score = (onStop ? 0 : 100) + (11 - stops);
    if (!best || score < best.score) best = { max, step, score };
  }
  if (best) return { max: best.max, step: best.step };
  const step = target / 8;
  return { max: step * 8, step };
}

/** Saving a recipe keeps its slider range, unless an amount no longer fits on it. */
export function rangeForSaved(line: RecipeLine, amount: number): { max: number; step: number } {
  if (amount <= line.max + 1e-9) return { max: line.max, step: line.step };
  return niceRange(amount);
}

/** The next chunky stop up or down from a value. */
export function nextStop(value: number, step: number, direction: 1 | -1): number {
  if (!(step > 0)) return value;
  const ratio = value / step;
  const eps = 1e-9;
  const next = direction === 1 ? Math.floor(ratio + eps) + 1 : Math.ceil(ratio - eps) - 1;
  return Math.max(0, next * step);
}
