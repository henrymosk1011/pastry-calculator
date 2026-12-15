import { describe, expect, it } from 'vitest';
import items from '../catalog/items.json';
import { readCatalog } from '../shared/catalog.ts';
import { findCommon } from '../shared/common.ts';
import { centsOrDollars, dollars, readNumber } from '../shared/format.ts';
import {
  calculate,
  differsFromRecipe,
  nextStop,
  niceRange,
  startingWork,
  type Ingredient,
  type Pastry,
} from '../shared/model.ts';
import { convert, GRAMS_PER_LB, GRAMS_PER_OZ } from '../shared/units.ts';

function fresh(): { pastry: Pastry; ingredients: Record<string, Ingredient> } {
  const catalog = readCatalog(structuredClone(items));
  const ingredients: Record<string, Ingredient> = {};
  for (const i of catalog.ingredients) ingredients[i.id] = i;
  return { pastry: catalog.pastries[0], ingredients };
}

function show(pastry: Pastry, ingredients: Record<string, Ingredient>) {
  const r = calculate(pastry, ingredients);
  return { count: r.count, batch: dollars(r.total), each: centsOrDollars(r.each) };
}

describe('the six tests that must pass', () => {
  it('1. Start: batch $4.72, 15¢ each', () => {
    const { pastry, ingredients } = fresh();
    expect(show(pastry, ingredients)).toEqual({ count: 32, batch: '$4.72', each: '15¢' });
  });

  it('2. Double: 64 rolls, $9.43, 15¢ each', () => {
    const { pastry, ingredients } = fresh();
    pastry.work = { ...startingWork(pastry), batch: 2 };
    expect(show(pastry, ingredients)).toEqual({ count: 64, batch: '$9.43', each: '15¢' });
  });

  it('3. Triple: 96 rolls, $14.15, 15¢ each', () => {
    const { pastry, ingredients } = fresh();
    pastry.work = { ...startingWork(pastry), batch: 3 };
    expect(show(pastry, ingredients)).toEqual({ count: 96, batch: '$14.15', each: '15¢' });
  });

  it('4. Single, makes 16: $4.72, 29¢ each', () => {
    const { pastry, ingredients } = fresh();
    pastry.work = { ...startingWork(pastry), count: 16 };
    expect(show(pastry, ingredients)).toEqual({ count: 16, batch: '$4.72', each: '29¢' });
  });

  it('5. Sugar price now $6: $4.77, 15¢ each', () => {
    const { pastry, ingredients } = fresh();
    ingredients.sugar.price = 6;
    expect(show(pastry, ingredients)).toEqual({ count: 32, batch: '$4.77', each: '15¢' });
  });

  it('6. No vanilla sugar: $4.05, 13¢ each', () => {
    const { pastry, ingredients } = fresh();
    const work = startingWork(pastry);
    work.lines['vanilla-sugar'].included = false;
    pastry.work = work;
    expect(show(pastry, ingredients)).toEqual({ count: 32, batch: '$4.05', each: '13¢' });
  });
});

describe('units', () => {
  it('uses the exact ounce and pound weights', () => {
    expect(GRAMS_PER_OZ).toBe(28.3495);
    expect(GRAMS_PER_LB).toBe(453.592);
    expect(convert(1, 'oz', 'g', {})).toBe(28.3495);
    expect(convert(1, 'lb', 'g', {})).toBe(453.592);
  });

  it('weighs baking powder at 4.6 g per tsp and sugar at 12.5 g per tbsp', () => {
    const { ingredients } = fresh();
    expect(convert(1, 'tsp', 'g', ingredients['baking-powder'])).toBe(4.6);
    expect(convert(4, 'tbsp', 'g', ingredients.sugar)).toBe(50);
  });

  it('knows spoon and cup weights for common ingredients', () => {
    expect(findCommon('Flour')?.gramsPerCup).toBe(125);
    expect(findCommon('Kerrygold butter')?.gramsPerCup).toBe(227);
    expect(findCommon('Powdered sugar')?.gramsPerCup).toBe(120);
    expect(findCommon('Something odd')).toBeNull();
  });

  it('cannot compare a count with a weight', () => {
    expect(convert(1, 'each', 'g', {})).toBeNull();
    expect(convert(1, 'tsp', 'g', {})).toBeNull();
  });
});

describe('batch size and count', () => {
  it('batch size multiplies ingredients and count, count alone does not touch ingredients', () => {
    const { pastry, ingredients } = fresh();
    pastry.work = { ...startingWork(pastry), count: 16 };
    const single = calculate(pastry, ingredients);
    expect(single.lines.map((l) => l.amount)).toEqual([80, 200, 1, 1, 200, 4]);
    pastry.work = { ...pastry.work, batch: 3 };
    const triple = calculate(pastry, ingredients);
    expect(triple.count).toBe(48);
    expect(triple.lines.map((l) => l.amount)).toEqual([240, 600, 3, 3, 600, 12]);
    expect(triple.lines.map((l) => [l.max, l.step])).toEqual([
      [600, 60],
      [1200, 150],
      [12, 3],
      [12, 1.5],
      [1500, 150],
      [24, 3],
    ]);
  });

  it('typed amounts between stops are used exactly', () => {
    const { pastry, ingredients } = fresh();
    const work = startingWork(pastry);
    work.lines.butter.amount = 85;
    pastry.work = work;
    const r = calculate(pastry, ingredients);
    expect(r.lines[0].amount).toBe(85);
    expect(r.lines[0].cost).toBeCloseTo((7 / 16 / 28.3495) * 85, 12);
    expect(differsFromRecipe(pastry)).toBe(true);
  });

  it('changing only the batch size is not a recipe change', () => {
    const { pastry } = fresh();
    pastry.work = { ...startingWork(pastry), batch: 2 };
    expect(differsFromRecipe(pastry)).toBe(false);
  });

  it('works out what she keeps after ingredients', () => {
    const { pastry, ingredients } = fresh();
    pastry.work = { ...startingWork(pastry), price: 0.5 };
    const r = calculate(pastry, ingredients);
    expect(centsOrDollars(r.keepEach!)).toBe('35¢');
    expect(dollars(r.keepBatch!)).toBe('$11.28');
  });
});

describe('sliders', () => {
  it('every starting slider has 5 to 11 chunky stops', () => {
    const { pastry } = fresh();
    for (const line of pastry.lines) {
      const stops = line.max / line.step + 1;
      expect(stops).toBeGreaterThanOrEqual(5);
      expect(stops).toBeLessThanOrEqual(11);
    }
  });

  it('picks chunky ranges for new amounts', () => {
    for (const amount of [0.5, 1, 2, 3, 4, 7, 15, 80, 120, 200, 250, 340, 1000]) {
      const { max, step } = niceRange(amount);
      const stops = max / step + 1;
      expect(stops).toBeGreaterThanOrEqual(5);
      expect(stops).toBeLessThanOrEqual(11);
      expect(max).toBeGreaterThanOrEqual(amount);
    }
  });

  it('plus and minus go to the next stop, even from a typed amount', () => {
    expect(nextStop(80, 20, 1)).toBe(100);
    expect(nextStop(85, 20, 1)).toBe(100);
    expect(nextStop(85, 20, -1)).toBe(80);
    expect(nextStop(0, 20, -1)).toBe(0);
    expect(nextStop(1, 0.5, 1)).toBe(1.5);
  });
});

describe('reading and showing numbers', () => {
  it('rounds only for display', () => {
    expect(centsOrDollars(0.14741)).toBe('15¢');
    expect(centsOrDollars(0.999)).toBe('$1.00');
    expect(centsOrDollars(1.254)).toBe('$1.25');
    expect(dollars(1234.5)).toBe('$1,234.50');
  });

  it('reads what she types', () => {
    expect(readNumber('4.5')).toBe(4.5);
    expect(readNumber('4,5')).toBe(4.5);
    expect(readNumber('$6')).toBe(6);
    expect(readNumber('')).toBeNull();
    expect(readNumber('abc')).toBeNull();
  });
});
