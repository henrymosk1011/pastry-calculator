// Screen 2: one pastry. How many, batch size, ingredients, and what to charge.

import { amountText, centsOrDollars, dollars, plainNumber, unitWord } from '../../shared/format.ts';
import {
  calculate,
  currentWork,
  differsFromRecipe,
  nextStop,
  rangeForSaved,
  startingWork,
  type Batch,
  type LineResult,
  type Pastry,
  type Work,
} from '../../shared/model.ts';
import { Picture } from '../components/Art.tsx';
import { Choices, NumberField, Slider, StepButton } from '../components/inputs.tsx';
import { BottomBar, SidePanel } from '../components/ResultBar.tsx';
import { Button, buttonClass, Card, CheckIcon, Link, Screen, SectionTitle, ToastArea } from '../components/ui.tsx';
import { savePastry, showToast, useStore } from '../store.ts';
import { NotFound } from './NotFound.tsx';

function change(pastry: Pastry, update: (work: Work) => Work) {
  savePastry(pastry.id, { work: update(currentWork(pastry)) });
}

function IngredientCard({ pastry, row, batch }: { pastry: Pastry; row: LineResult; batch: Batch }) {
  const ing = row.ingredient;
  if (!ing) return null;
  const id = row.line.ingredientId;
  const unit = row.line.unit;

  const setAmount = (scaled: number) =>
    change(pastry, (w) => ({ ...w, lines: { ...w.lines, [id]: { ...w.lines[id], amount: scaled / batch } } }));
  const toggle = () =>
    change(pastry, (w) => ({ ...w, lines: { ...w.lines, [id]: { ...w.lines[id], included: !w.lines[id].included } } }));

  const word = unitWord(unit, row.amount, ing);
  return (
    <li
      className={`rounded-3xl border-2 bg-paper ${row.included ? 'border-accent' : 'border-line'}`}
      data-testid={`ingredient-${id}`}
      data-included={row.included}
    >
      <button
        type="button"
        role="switch"
        aria-checked={row.included}
        aria-label={`${ing.name}. ${row.included ? 'Used. Tap to not use it.' : 'Not used. Tap to use it.'}`}
        onClick={toggle}
        data-testid={`toggle-${id}`}
        className="flex w-full items-stretch gap-3 rounded-3xl p-3 text-left active:bg-sand"
      >
        <Picture photoId={ing.photoId} art={ing.art} className={`h-28 w-28 shrink-0 rounded-2xl ${row.included ? '' : 'opacity-50 grayscale'}`} />
        <span className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <span>
            <span className="block text-xl font-bold leading-tight">{ing.name}</span>
            <span className="mt-0.5 block text-lg text-soft" data-testid={`cost-${id}`}>
              {!row.included ? 'Not counted' : row.cost == null ? 'Cost not known' : dollars(row.cost)}
            </span>
          </span>
          <span className="flex items-center gap-2 text-lg font-semibold">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                row.included ? 'border-accent bg-accent text-white' : 'border-edge bg-paper text-paper'
              }`}
            >
              {row.included && <CheckIcon size={22} />}
            </span>
            {row.included ? 'Used' : 'Not used'}
          </span>
        </span>
      </button>

      {row.included && (
        <div className="px-3 pb-3">
          <div className="flex items-stretch gap-2">
            <StepButton
              direction={-1}
              word="Less"
              label={`Less ${ing.name}`}
              onPress={() => setAmount(nextStop(row.amount, row.step, -1))}
              testId={`less-${id}`}
            />
            <NumberField
              label={`${ing.name} amount in ${word}`}
              value={row.amount}
              onChange={(v) => v != null && setAmount(v)}
              after={word}
              className="min-w-0 flex-1"
              testId={`amount-${id}`}
            />
            <StepButton
              direction={1}
              word="More"
              label={`More ${ing.name}`}
              onPress={() => setAmount(nextStop(row.amount, row.step, 1))}
              testId={`more-${id}`}
            />
          </div>
          <Slider
            label={`${ing.name} amount`}
            value={row.amount}
            max={row.max}
            step={row.step}
            valueText={amountText(row.amount, unit, ing)}
            minLabel="0"
            maxLabel={amountText(row.max, unit, ing)}
            onChange={setAmount}
            testId={`slider-${id}`}
          />
          {row.cost == null && (
            <p className="mt-2 text-lg text-ink">
              The cost is not known. Please check the package size in My ingredients and prices.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function PastryPage({ id }: { id: string }) {
  const { pastries, ingredients } = useStore();
  const pastry = pastries[id];
  if (!pastry || pastry.deletedAt) return <NotFound />;

  const result = calculate(pastry, ingredients);
  const { batch, count } = result;
  const changed = differsFromRecipe(pastry);
  const rows = result.lines.filter((row) => row.ingredient);

  const setCount = (next: number) => change(pastry, (w) => ({ ...w, count: Math.max(1, next) / batch }));

  const saveAsRecipe = () => {
    const w = currentWork(pastry);
    savePastry(pastry.id, {
      makes: w.count,
      lines: pastry.lines.map((line) => {
        const state = w.lines[line.ingredientId];
        return { ...line, amount: state.amount, included: state.included, ...rangeForSaved(line, state.amount) };
      }),
      work: w,
    });
    showToast('Saved as your recipe.');
  };

  const putBackRecipe = () => {
    const before = currentWork(pastry);
    savePastry(pastry.id, { work: { ...startingWork(pastry), batch: before.batch, price: before.price } });
    showToast('Your recipe is back.', 'Undo', () => savePastry(pastry.id, { work: before }));
  };

  return (
    <>
      <Screen title={pastry.name} back={{ to: '/', label: 'My pastries' }} roomForBar wideClass="max-w-3xl wide:max-w-[76rem]">
        <div className="wide:flex wide:items-start wide:gap-8">
          <div className="min-w-0 flex-1 space-y-8">
            <section aria-labelledby="how-many">
              <div id="how-many">
                <SectionTitle number={1}>How many am I making?</SectionTitle>
              </div>
              <Card>
                <div className="flex items-stretch gap-2">
                  <StepButton direction={-1} word="Less" label="Make 1 less" onPress={() => setCount(count - 1)} testId="count-less" />
                  <NumberField
                    label="How many am I making"
                    value={count}
                    onChange={(v) => v != null && setCount(Math.round(v))}
                    places={0}
                    min={1}
                    className="min-w-0 flex-1 text-2xl"
                    testId="count"
                  />
                  <StepButton direction={1} word="More" label="Make 1 more" onPress={() => setCount(count + 1)} testId="count-more" />
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="Quick choices for how many">
                  {pastry.quick.map((q) => {
                    const n = q * batch;
                    const picked = n === count;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={picked}
                        aria-label={`Make ${n}`}
                        onClick={() => setCount(n)}
                        data-testid={`quick-${q}`}
                        className={`min-h-14 rounded-2xl border-2 text-xl font-semibold transition active:scale-[0.98] ${
                          picked ? 'border-accent bg-tint text-ink' : 'border-edge bg-paper text-ink'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </Card>
            </section>

            <section aria-labelledby="batch-size">
              <div id="batch-size">
                <SectionTitle number={2}>Batch size</SectionTitle>
              </div>
              <Card>
                <Choices<Batch>
                  label="Batch size"
                  compact
                  value={batch}
                  onChange={(next) => change(pastry, (w) => ({ ...w, batch: next }))}
                  options={([1, 2, 3] as const).map((times) => {
                    const makes = Math.round((count / batch) * times);
                    return {
                      value: times,
                      label: (
                        <>
                          <span className="block text-3xl font-bold leading-none">{times}x</span>
                          <span className="mt-1 block text-base font-normal" data-testid={`batch-makes-${times}`}>
                            makes <span className="font-semibold">{makes}</span>
                          </span>
                        </>
                      ),
                    };
                  })}
                  testId="batch"
                />
                <p className="mt-3 text-lg text-soft">
                  {batch === 1
                    ? '2x means 2 times all ingredients. You also make 2 times more.'
                    : `${batch}x means ${batch} times all ingredients. You also make ${batch} times more.`}
                </p>
              </Card>
            </section>

            <section aria-labelledby="ingredients">
              <div id="ingredients">
                <SectionTitle number={3}>Ingredients</SectionTitle>
              </div>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {rows.map((row) => (
                  <IngredientCard key={row.line.ingredientId} pastry={pastry} row={row} batch={batch} />
                ))}
              </ul>
              {rows.length === 0 && <p className="text-lg text-soft">This pastry has no ingredients yet.</p>}

              {changed && (
                <div className="mt-4 rounded-3xl border-2 border-accent bg-tint p-4" data-testid="recipe-changed">
                  <p className="text-lg font-semibold">These amounts are not the same as your saved recipe.</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Button kind="primary" onClick={saveAsRecipe} data-testid="save-recipe">
                      Save as my recipe
                    </Button>
                    <Button onClick={putBackRecipe} data-testid="put-back-recipe">
                      Put back my recipe
                    </Button>
                  </div>
                </div>
              )}
            </section>

            <section aria-labelledby="charge">
              <div id="charge">
                <SectionTitle number={4}>What should I charge?</SectionTitle>
              </div>
              <Card>
                <label htmlFor="sell-price" className="block text-lg font-semibold">
                  My price for 1 pastry
                </label>
                <NumberField
                  id="sell-price"
                  label="My price for 1 pastry, in dollars"
                  value={result.price}
                  onChange={(v) => change(pastry, (w) => ({ ...w, price: v }))}
                  before="$"
                  canBeEmpty
                  money
                  placeholder="0.00"
                  className="mt-2 max-w-56 text-2xl"
                  testId="price"
                />
                {result.price == null || result.keepEach == null || result.keepBatch == null ? (
                  <p className="mt-3 text-lg text-soft">
                    Type your price here. Then you see how much money you keep. 1 pastry costs {centsOrDollars(result.each)} to make.
                  </p>
                ) : (
                  <div className="mt-4" data-testid="keep">
                    <p className="text-lg font-semibold">{result.keepEach < 0 ? 'Money I lose' : 'Money I keep'}, after ingredients</p>
                    <dl className="mt-2 grid grid-cols-2 gap-2">
                      <div className="rounded-2xl bg-sand p-3">
                        <dt className="text-base text-soft">From 1 pastry</dt>
                        <dd className="text-3xl font-bold" data-testid="keep-each">
                          {centsOrDollars(result.keepEach)}
                        </dd>
                      </div>
                      <div className="rounded-2xl bg-sand p-3">
                        <dt className="text-base text-soft">From all {plainNumber(count, 0)}</dt>
                        <dd className="text-3xl font-bold" data-testid="keep-batch">
                          {dollars(result.keepBatch)}
                        </dd>
                      </div>
                    </dl>
                    {result.keepEach < 0 && (
                      <p className="mt-3 text-lg text-ink">This price is too low. The ingredients cost more than this.</p>
                    )}
                  </div>
                )}
              </Card>
            </section>

            <section aria-label="More for this pastry" className="grid gap-2 sm:grid-cols-2">
              <Link to={`/pastry/${pastry.id}/add`} className={buttonClass('secondary')} data-testid="add-to-pastry">
                Add an ingredient
              </Link>
              <Link to={`/pastry/${pastry.id}/edit`} className={buttonClass('secondary')} data-testid="edit-pastry">
                Change this pastry
              </Link>
            </section>
          </div>

          <SidePanel result={result} />
        </div>
      </Screen>
      <BottomBar result={result} />
      <ToastArea aboveBar />
    </>
  );
}
