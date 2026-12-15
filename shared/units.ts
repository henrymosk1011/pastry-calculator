// Units and conversions. Nothing in here rounds. Rounding is for display only.

export type Unit =
  | 'g'
  | 'kg'
  | 'oz'
  | 'lb'
  | 'ml'
  | 'l'
  | 'floz'
  | 'tsp'
  | 'tbsp'
  | 'cup'
  | 'each';

export const GRAMS_PER_OZ = 28.3495;
export const GRAMS_PER_LB = 453.592;

const GRAMS: Partial<Record<Unit, number>> = {
  g: 1,
  kg: 1000,
  oz: GRAMS_PER_OZ,
  lb: GRAMS_PER_LB,
};

const MILLILITERS: Partial<Record<Unit, number>> = {
  ml: 1,
  l: 1000,
  floz: 29.5735,
  tsp: 4.92892,
  tbsp: 14.7868,
  cup: 236.588,
};

export type Family = 'weight' | 'volume' | 'spoon' | 'count';

export function familyOf(unit: Unit): Family {
  if (unit === 'each') return 'count';
  if (unit === 'tsp' || unit === 'tbsp' || unit === 'cup') return 'spoon';
  if (unit in GRAMS) return 'weight';
  return 'volume';
}

/** How much a spoon or cup of one ingredient weighs, in grams. */
export interface SpoonWeights {
  gramsPerTsp?: number;
  gramsPerTbsp?: number;
  gramsPerCup?: number;
}

/**
 * Grams in one tsp, tbsp, or cup of this ingredient. Uses the exact number
 * when we have it, and works it out from the others when we do not
 * (1 tbsp = 3 tsp, 1 cup = 16 tbsp).
 */
export function spoonGrams(w: SpoonWeights, unit: 'tsp' | 'tbsp' | 'cup'): number | null {
  const tsp = w.gramsPerTsp;
  const tbsp = w.gramsPerTbsp;
  const cup = w.gramsPerCup;
  if (unit === 'tsp') {
    if (tsp != null) return tsp;
    if (tbsp != null) return tbsp / 3;
    if (cup != null) return cup / 48;
  } else if (unit === 'tbsp') {
    if (tbsp != null) return tbsp;
    if (tsp != null) return tsp * 3;
    if (cup != null) return cup / 16;
  } else {
    if (cup != null) return cup;
    if (tbsp != null) return tbsp * 16;
    if (tsp != null) return tsp * 48;
  }
  return null;
}

export function hasSpoonWeights(w: SpoonWeights): boolean {
  return w.gramsPerTsp != null || w.gramsPerTbsp != null || w.gramsPerCup != null;
}

export function toGrams(amount: number, unit: Unit, w: SpoonWeights): number | null {
  const direct = GRAMS[unit];
  if (direct != null) return amount * direct;
  if (unit === 'tsp' || unit === 'tbsp' || unit === 'cup') {
    const g = spoonGrams(w, unit);
    return g == null ? null : amount * g;
  }
  if (unit === 'ml' || unit === 'l' || unit === 'floz') {
    const cup = spoonGrams(w, 'cup');
    if (cup == null) return null;
    return ((amount * MILLILITERS[unit]!) / MILLILITERS.cup!) * cup;
  }
  return null;
}

export function toMilliliters(amount: number, unit: Unit, w: SpoonWeights): number | null {
  const direct = MILLILITERS[unit];
  if (direct != null) return amount * direct;
  if (unit in GRAMS) {
    const cup = spoonGrams(w, 'cup');
    if (cup == null) return null;
    return ((amount * GRAMS[unit]!) / cup) * MILLILITERS.cup!;
  }
  return null;
}

/**
 * Convert an amount into another unit for one ingredient.
 * Returns null when the two units cannot be compared.
 */
export function convert(amount: number, from: Unit, to: Unit, w: SpoonWeights): number | null {
  if (from === to) return amount;
  if (from === 'each' || to === 'each') return null;
  const toFamily = familyOf(to);
  if (toFamily === 'weight') {
    const g = toGrams(amount, from, w);
    return g == null ? null : g / GRAMS[to]!;
  }
  const ml = toMilliliters(amount, from, w);
  return ml == null ? null : ml / MILLILITERS[to]!;
}

/** Units she can measure a recipe amount in, given how the package is sold. */
export function recipeUnitsFor(packUnit: Unit, w: SpoonWeights): Unit[] {
  const family = familyOf(packUnit);
  if (family === 'count') return ['each'];
  if (family === 'weight') {
    return hasSpoonWeights(w) ? ['g', 'oz', 'tsp', 'tbsp', 'cup'] : ['g', 'oz'];
  }
  return hasSpoonWeights(w) ? ['ml', 'tsp', 'tbsp', 'cup', 'g'] : ['ml', 'tsp', 'tbsp', 'cup'];
}

/** Other package units that mean the same kind of thing. */
export function packUnitsLike(packUnit: Unit): Unit[] {
  const family = familyOf(packUnit);
  if (family === 'count') return ['each'];
  if (family === 'weight') return ['g', 'kg', 'oz', 'lb'];
  return ['ml', 'l', 'floz'];
}
