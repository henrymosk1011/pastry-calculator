// Browser tests for the whole site, run against a local copy of the Worker and database.
//
//   npm run test:e2e
//
// It builds nothing. Run "npm run build" first. It wipes and refills the LOCAL practice
// database only. It never touches the live site.

import AxeBuilder from '@axe-core/playwright';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { BASE, launch, newDevice, open, PIN, SIZES, typePin, waitSaved } from './helpers.mjs';

const SHOTS = new URL('./shots/', import.meta.url).pathname;
const PORT = new URL(BASE).port || '8787';
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };

function wrangler(args, input) {
  return execFileSync('npx', ['wrangler', ...args], { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
}

function sql(command) {
  return wrangler(['d1', 'execute', 'pastry-db', '--local', '--json', '--command', command]);
}

function resetDatabase() {
  wrangler(['d1', 'migrations', 'apply', 'pastry-db', '--local']);
  sql(
    'DELETE FROM pastries; DELETE FROM ingredients; DELETE FROM photos; DELETE FROM sessions; UPDATE login_guard SET fails = 0, locked_until = 0;',
  );
  execFileSync('npx', ['tsx', 'scripts/add-items.ts', 'local'], { env, stdio: 'pipe' });
}

async function startServer() {
  const child = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--ip', '127.0.0.1'], { env, stdio: 'pipe', detached: true });
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(`${BASE}/api/session`);
      if (response.ok) return child;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The local Worker did not start.');
}

// ===== A very small test runner =====

const results = [];
let group = '';

async function check(name, run) {
  const label = group ? `${group}: ${name}` : name;
  try {
    await run();
    results.push({ label, ok: true });
    console.log(`  pass  ${label}`);
  } catch (error) {
    results.push({ label, ok: false, error });
    console.log(`  FAIL  ${label}\n        ${String(error.message).split('\n').join('\n        ')}`);
  }
}

function equal(actual, expected, what = 'value') {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function truthy(value, what) {
  if (!value) throw new Error(what);
}

// ===== Helpers for reading the screen =====

const text = async (page, testId) => (await page.getByTestId(testId).first().innerText()).replace(/\s+/g, ' ').trim();

async function answer(page) {
  // Works for the pinned bar and for the side panel on a wide iPad.
  const wide = await page.getByTestId('result-panel').isVisible();
  const each = await text(page, wide ? 'panel-each' : 'bar-each');
  const batch = await text(page, wide ? 'panel-batch' : 'bar-batch');
  return `${batch}, ${each}`;
}

const count = async (page) => page.getByTestId('count').inputValue();
const amount = async (page, id) => page.getByTestId(`amount-${id}`).inputValue();
const sliderValue = async (page, id) => Number(await page.getByTestId(`slider-${id}`).getAttribute('data-value'));

async function fill(page, testId, value) {
  const box = page.getByTestId(testId);
  await box.click();
  await box.fill(String(value));
}

async function openPastry(context) {
  const page = await open(context, '/pastry/cheese-roll');
  await page.waitForSelector('[data-testid="count"]');
  return page;
}

async function axe(page, where) {
  const found = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const contrast = found.violations.filter((v) => v.id.startsWith('color-contrast'));
  const lines = found.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target} ${v.nodes[0].failureSummary?.split('\n')[1] ?? ''}`);
  if (found.violations.length > 0) {
    throw new Error(`${where}: ${found.violations.length} errors, ${contrast.length} contrast errors\n${lines.join('\n')}`);
  }
}

/** Every piece of text is 18 px or larger, and every button is 56 px tall or taller. */
async function sizes(page) {
  const problems = await page.evaluate(() => {
    const out = [];
    const visible = (el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    const hiddenForReaders = (el) => el.closest('.sr-only') != null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || !el || !visible(el) || hiddenForReaders(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 18) out.push(`text ${size}px: "${node.textContent.trim().slice(0, 30)}"`);
    }
    for (const el of document.querySelectorAll('button, a, input:not([type=file]), label:has(input[type=file]), .slider')) {
      if (!visible(el) || hiddenForReaders(el)) continue;
      const target = el.tagName === 'INPUT' ? (el.closest('label') ?? el) : el;
      const height = target.getBoundingClientRect().height;
      if (height < 56) out.push(`${el.tagName.toLowerCase()} ${Math.round(height)}px tall: "${(el.innerText || el.getAttribute('aria-label') || '').slice(0, 30)}"`);
      if (el.tagName === 'BUTTON' && !(el.innerText || '').trim()) out.push(`button with no word: ${el.outerHTML.slice(0, 80)}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push('the page scrolls sideways');
    return out;
  });
  if (problems.length > 0) throw new Error(problems.join('\n'));
}

async function touchDrag(page, from, to, steps = 8) {
  const client = await page.context().newCDPSession(page);
  const point = (p) => [{ x: Math.round(p.x), y: Math.round(p.y), id: 1 }];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
  for (let i = 1; i <= steps; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(p) });
    await page.waitForTimeout(16);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await client.detach();
}

/** A finger swipe up or down that starts right on top of something, the way she scrolls the page. */
async function touchScrollOver(page, locator, distance) {
  const box = await locator.boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await touchDrag(page, from, { x: from.x + 4, y: from.y - distance }, 10);
}

// ===== The tests =====

async function costTests(browser) {
  group = 'Costs';
  const context = await newDevice(browser, SIZES.phone);
  const page = await openPastry(context);

  await check('1. Start: batch $4.72, 15¢ each', async () => {
    equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
    equal(await count(page), '32', 'count');
    equal(await text(page, 'batch-1'), '1x makes 32');
    equal(await text(page, 'batch-2'), '2x makes 64');
    equal(await text(page, 'batch-3'), '3x makes 96');
  });

  await check('2. Double: 64 rolls, $9.43, 15¢ each', async () => {
    await page.getByTestId('batch-2').click();
    equal(await count(page), '64', 'count');
    equal(await answer(page), 'Whole batch: $9.43, 15¢ each');
    equal(await amount(page, 'butter'), '160', 'butter');
    truthy((await page.getByTestId('ingredient-butter').innerText()).includes('400 g'), 'the butter slider range did not double');
  });

  await check('3. Triple: 96 rolls, $14.15, 15¢ each', async () => {
    await page.getByTestId('batch-3').click();
    equal(await count(page), '96', 'count');
    equal(await answer(page), 'Whole batch: $14.15, 15¢ each');
    equal(await amount(page, 'baking-powder'), '3', 'baking powder');
  });

  await check('4. Single, makes 16: $4.72, 29¢ each, ingredients untouched', async () => {
    await page.getByTestId('batch-1').click();
    await page.getByTestId('quick-16').click();
    equal(await count(page), '16', 'count');
    equal(await answer(page), 'Whole batch: $4.72, 29¢ each');
    equal(await amount(page, 'butter'), '80', 'butter');
    equal(await amount(page, 'flour'), '200', 'flour');
    await page.getByTestId('quick-32').click();
  });

  await check('5. Sugar price now $6: $4.77, 15¢ each, updated right away everywhere', async () => {
    await page.getByTestId('back').click();
    await page.getByTestId('open-ingredients').click();
    await page.getByTestId('ingredient-row-sugar').click();
    await fill(page, 'ingredient-price', 6);
    equal(await text(page, 'used-in-cheese-roll'), 'Cheese roll 15¢ each');
    await page.getByTestId('done').click();
    await page.getByTestId('back').click();
    equal(await text(page, 'tile-cost-cheese-roll'), '15¢ each');
    await page.getByTestId('tile-cheese-roll').click();
    equal(await answer(page), 'Whole batch: $4.77, 15¢ each');
    // Put the price back for the tests that follow.
    await page.goto(`${BASE}/ingredients/sugar`);
    await fill(page, 'ingredient-price', 4);
    await waitSaved(page);
    await page.goto(`${BASE}/pastry/cheese-roll`);
    equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
  });

  await check('6. No vanilla sugar: $4.05, 13¢ each', async () => {
    await page.getByTestId('toggle-vanilla-sugar').click();
    equal(await answer(page), 'Whole batch: $4.05, 13¢ each');
    equal(await page.getByTestId('toggle-vanilla-sugar').getAttribute('aria-checked'), 'false');
    await page.getByTestId('toggle-vanilla-sugar').click();
    equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
  });

  await check('What she keeps, after ingredients', async () => {
    await fill(page, 'price', '0.50');
    equal(await text(page, 'keep-each'), '35¢');
    equal(await text(page, 'keep-batch'), '$11.28');
    truthy((await text(page, 'keep')).includes('after ingredients'), 'the words "after ingredients" are missing');
    await fill(page, 'price', '');
    await waitSaved(page);
  });

  await context.close();
}

async function sliderTests(browser) {
  group = 'Sliders';
  const context = await newDevice(browser, SIZES.phone);
  const page = await openPastry(context);

  await check('every slider has 5 to 11 chunky stops', async () => {
    const counts = await page.$$eval('.slider', (sliders) => sliders.map((s) => s.querySelectorAll('span.rounded-full').length));
    equal(counts.length, 6, 'number of sliders');
    for (const stops of counts) truthy(stops >= 5 && stops <= 11, `a slider has ${stops} stops`);
    equal(JSON.stringify(counts), '[11,9,5,9,11,9]', 'stops');
  });

  await check('scrolling with a finger over a slider never moves it', async () => {
    for (const [id, value, where] of [
      ['butter', 80, 'track'],
      ['butter', 80, 'thumb'],
      ['flour', 200, 'track'],
    ]) {
      const slider = page.getByTestId(`slider-${id}`);
      await slider.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(100);
      const before = await page.evaluate(() => window.scrollY);
      await touchScrollOver(page, where === 'thumb' ? slider.locator('[role=slider]') : slider, 220);
      await page.waitForTimeout(300);
      truthy((await page.evaluate(() => window.scrollY)) > before + 100, `the page did not scroll from the ${id} ${where}`);
      equal(await sliderValue(page, id), value, `${id} after scrolling from its ${where}`);
      equal(await amount(page, id), String(value), `${id} box`);
    }
    // And back up again.
    const slider = page.getByTestId('slider-flour');
    const before = await page.evaluate(() => window.scrollY);
    await touchScrollOver(page, slider, -200);
    await page.waitForTimeout(300);
    truthy((await page.evaluate(() => window.scrollY)) < before - 100, 'the page did not scroll back up');
    equal(await sliderValue(page, 'flour'), 200, 'flour');
  });

  await check('a slanted, mostly up and down swipe over a slider does not move it', async () => {
    const slider = page.getByTestId('slider-cottage-cheese');
    await slider.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(100);
    const box = await slider.boundingBox();
    const before = await page.evaluate(() => window.scrollY);
    await touchDrag(page, { x: box.x + 60, y: box.y + 28 }, { x: box.x + 130, y: box.y - 190 }, 10);
    await page.waitForTimeout(300);
    truthy((await page.evaluate(() => window.scrollY)) > before + 100, 'the page did not scroll');
    equal(await sliderValue(page, 'cottage-cheese'), 200, 'cottage cheese');
  });

  await check('the mouse wheel over a slider never moves it', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const slider = page.getByTestId('slider-butter');
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 240);
    await page.mouse.wheel(40, 0);
    await page.waitForTimeout(200);
    truthy((await page.evaluate(() => window.scrollY)) > before, 'the page did not scroll');
    equal(await sliderValue(page, 'butter'), 80, 'butter');
  });

  await check('a sideways drag moves it, and only to chunky stops', async () => {
    const slider = page.getByTestId('slider-butter');
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const y = box.y + box.height / 2;
    const track = { left: box.x + 20, width: box.width - 40 };
    await touchDrag(page, { x: track.left + track.width * 0.4, y }, { x: track.left + track.width * 0.73, y: y + 6 });
    equal(await sliderValue(page, 'butter'), 140, 'butter after drag');
    equal(await amount(page, 'butter'), '140', 'butter box');
    await touchDrag(page, { x: track.left + track.width * 0.7, y }, { x: track.left + track.width * 0.41, y });
    equal(await sliderValue(page, 'butter'), 80, 'butter after dragging back');
  });

  await check('plus and minus step by one chunky stop', async () => {
    await page.getByTestId('more-butter').click();
    equal(await amount(page, 'butter'), '100');
    await page.getByTestId('less-butter').click();
    equal(await amount(page, 'butter'), '80');
    await page.getByTestId('more-baking-powder').click();
    equal(await amount(page, 'baking-powder'), '1.5');
    await page.getByTestId('less-baking-powder').click();
  });

  await check('a typed amount between stops is used exactly', async () => {
    await fill(page, 'amount-butter', 85);
    equal(await sliderValue(page, 'butter'), 85, 'butter');
    equal(await text(page, 'cost-butter'), '$1.31');
    equal(await answer(page), 'Whole batch: $4.79, 15¢ each');
  });

  await check('"Save as my recipe" and "Put back my recipe" show only when amounts differ', async () => {
    truthy(await page.getByTestId('recipe-changed').isVisible(), 'the two buttons should show');
    equal(await text(page, 'save-recipe'), 'Save as my recipe');
    equal(await text(page, 'put-back-recipe'), 'Put back my recipe');
    await page.getByTestId('put-back-recipe').click();
    equal(await amount(page, 'butter'), '80');
    equal(await page.getByTestId('recipe-changed').count(), 0, 'buttons after putting back');
    await page.getByTestId('batch-2').click();
    equal(await page.getByTestId('recipe-changed').count(), 0, 'buttons after only changing batch size');
    await page.getByTestId('batch-1').click();
    await fill(page, 'amount-butter', 100);
    await page.getByTestId('save-recipe').click();
    equal(await page.getByTestId('recipe-changed').count(), 0, 'buttons after saving');
    await page.reload();
    equal(await amount(page, 'butter'), '100', 'saved recipe after refresh');
    await fill(page, 'amount-butter', 80);
    await page.getByTestId('save-recipe').click();
    await waitSaved(page);
  });

  await context.close();
}

async function layoutTests(browser) {
  for (const [name, size] of Object.entries(SIZES)) {
    group = `${size.width}x${size.height}`;
    const context = await newDevice(browser, size);
    const page = await openPastry(context);
    const wide = name === 'ipadLandscape';
    await page.screenshot({ path: `${SHOTS}${name}-2-pastry.png` });

    await check('every amount and its unit sit together on one line, on 1x, 2x and 3x', async () => {
      for (const times of [1, 2, 3]) {
        await page.getByTestId(`batch-${times}`).click();
        const problems = await page.$$eval('input[data-testid^="amount-"]', (inputs) =>
          inputs.flatMap((input) => {
            const unit = input.nextElementSibling;
            const box = input.closest('label');
            const a = input.getBoundingClientRect();
            const b = unit.getBoundingClientRect();
            const c = box.getBoundingClientRect();
            const name = `${input.dataset.testid} "${input.value} ${unit.textContent}"`;
            const found = [];
            if (Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 4) found.push(`${name} is on two lines`);
            if (b.left < a.right - 1) found.push(`${name} overlaps`);
            if (b.left - a.right > 12) found.push(`${name} has a gap of ${Math.round(b.left - a.right)} px`);
            if (a.left < c.left + 2 || b.right > c.right - 2) found.push(`${name} does not fit in its box`);
            if (input.scrollWidth > input.clientWidth + 1) found.push(`${name} is cut off`);
            if (b.height > 34) found.push(`${name} unit wraps`);
            return found;
          }),
        );
        equal(problems.join('; '), '', `problems on ${times}x`);
      }
      for (const times of [1, 2, 3]) {
        const h = (await page.getByTestId(`batch-makes-${times}`).boundingBox()).height;
        truthy(h < 34, `"makes" on the ${times}x button is on two lines`);
      }
      await page.getByTestId('price').fill('0.50');
      for (const dt of await page.locator('[data-testid="keep"] dt').all()) {
        truthy((await dt.boundingBox()).height < 34, `"${await dt.innerText()}" is on two lines`);
      }
      await page.getByTestId('price').fill('');
      await page.getByTestId('batch-3').click();
      await page.getByTestId('ingredient-vanilla-sugar').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: `${SHOTS}${name}-2-pastry-3x.png` });
      await page.getByTestId('batch-1').click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await waitSaved(page);
    });

    if (!wide) {
      await check('the result bar is pinned to the bottom, with big and small text', async () => {
        const bar = page.getByTestId('result-bar');
        equal(await bar.evaluate((el) => getComputedStyle(el).position), 'fixed');
        const box = await bar.boundingBox();
        truthy(Math.abs(box.y + box.height - size.height) < 2, 'the bar is not at the bottom');
        const big = await page.getByTestId('bar-each').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        const small = await page.getByTestId('bar-batch').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        truthy(big > small && small >= 18, `big ${big}px, small ${small}px`);
        const eachHeight = (await page.getByTestId('bar-each').boundingBox()).height;
        truthy(eachHeight < big * 1.5, `"15¢ each" is on two lines (${eachHeight}px tall)`);
        equal(await page.getByTestId('result-panel').isVisible(), false, 'side panel hidden');
      });

      await check('the bar never covers the last ingredient', async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(150);
        const barTop = (await page.getByTestId('result-bar').locator('[role=status]').boundingBox()).y;
        const last = await page.getByTestId('ingredient-sugar').boundingBox();
        truthy(last.y + last.height <= barTop, 'the last ingredient is under the bar');
        const end = await page.getByTestId('edit-pastry').boundingBox();
        truthy(end.y + end.height <= barTop, 'the last button is under the bar');
      });
    } else {
      await check('the result panel sits on the right and stays in view while scrolling', async () => {
        equal(await page.getByTestId('result-bar').isVisible(), false, 'bottom bar hidden');
        const panel = page.getByTestId('result-panel');
        const first = await panel.boundingBox();
        truthy(first.x > size.width / 2, 'the panel is not on the right');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(150);
        const box = await panel.boundingBox();
        truthy(box.y >= 0 && box.y + box.height <= size.height, 'the panel scrolled out of view');
        equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
        await page.screenshot({ path: `${SHOTS}${name}-2-pastry-scrolled.png` });
      });
    }

    await check('updates live while changing an amount', async () => {
      await page.getByTestId('more-butter').click();
      equal(await answer(page), 'Whole batch: $5.03, 16¢ each');
      await page.getByTestId('less-butter').click();
      equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
    });

    const screens = [
      ['2-pastry', '/pastry/cheese-roll'],
      ['1-home', '/'],
      ['3-ingredients', '/ingredients'],
      ['3-ingredient-edit', '/ingredients/butter'],
      ['4-add-ingredient', '/add-ingredient'],
      ['4-add-pastry', '/add-pastry'],
      ['5-pastry-edit', '/pastry/cheese-roll/edit'],
      ['5-add-to-pastry', '/pastry/cheese-roll/add'],
    ];
    for (const [shot, path] of screens) {
      await page.goto(BASE + path);
      await page.waitForSelector('main h1');
      await page.waitForTimeout(150);
      await check(`${path} text is 18 px or larger, buttons 56 px or taller, every button has a word`, () => sizes(page));
      await check(`${path} accessibility: 0 errors, 0 contrast errors`, () => axe(page, path));
      if (shot !== '2-pastry') await page.screenshot({ path: `${SHOTS}${name}-${shot}.png`, fullPage: true });
    }

    await check('the "ask first" box passes accessibility too', async () => {
      await page.goto(`${BASE}/ingredients/flour`);
      await page.getByTestId('remove-ingredient').click();
      await page.waitForSelector('dialog[open]');
      await axe(page, 'confirm dialog');
      await sizes(page);
      await page.screenshot({ path: `${SHOTS}${name}-6-ask-first.png` });
      await page.getByTestId('confirm-no').click();
    });

    await page.goto(`${BASE}/pastry/cheese-roll`);
    await page.waitForSelector('[data-testid="count"]');
    await page.screenshot({ path: `${SHOTS}${name}-2-pastry-full.png`, fullPage: wide });
    await context.close();
  }

  group = 'PIN screen';
  const context = await newDevice(browser, SIZES.phone);
  const page = await context.newPage();
  await page.goto(BASE);
  await page.waitForSelector('[data-testid="pin-dots"]');
  await check('accessibility: 0 errors, 0 contrast errors', () => axe(page, 'PIN screen'));
  await check('text is 18 px or larger, buttons 56 px or taller', () => sizes(page));
  await page.screenshot({ path: `${SHOTS}phone-0-pin.png` });
  await context.close();
}

async function savingTests(browser) {
  group = 'Saving';
  const phone = await newDevice(browser, SIZES.phone);
  const page = await openPastry(phone);

  await check('refresh keeps unfinished changes', async () => {
    await page.getByTestId('quick-20').click();
    await page.getByTestId('batch-2').click();
    await fill(page, 'amount-flour', 475);
    await page.getByTestId('toggle-sugar').click();
    await fill(page, 'price', '0.75');
    const before = await answer(page);
    await waitSaved(page);
    await page.reload();
    await page.waitForSelector('[data-testid="count"]');
    equal(await count(page), '40', 'count');
    equal(await amount(page, 'flour'), '475', 'flour');
    equal(await page.getByTestId('toggle-sugar').getAttribute('aria-checked'), 'false', 'sugar');
    equal(await page.getByTestId('price').inputValue(), '0.75', 'price');
    equal(await page.getByTestId('batch-2').getAttribute('aria-checked'), 'true', 'batch');
    equal(await answer(page), before);
    truthy(await page.getByTestId('recipe-changed').isVisible(), 'unsaved recipe change is still offered');
  });

  await check('refresh in the same moment as a change still keeps it', async () => {
    await fill(page, 'amount-flour', 450);
    await page.reload();
    await page.waitForSelector('[data-testid="count"]');
    equal(await amount(page, 'flour'), '450', 'flour');
    await waitSaved(page);
  });

  const ipad = await newDevice(browser, SIZES.ipadPortrait);
  let second;
  await check('a second device asks for the PIN, then shows the same unfinished changes', async () => {
    second = await ipad.newPage();
    await second.goto(`${BASE}/pastry/cheese-roll`);
    await second.waitForSelector('[data-testid="pin-dots"]');
    await typePin(second);
    await second.waitForSelector('[data-testid="count"]');
    equal(await count(second), '40', 'count');
    equal(await amount(second, 'flour'), '450', 'flour');
    equal(await second.getByTestId('toggle-sugar').getAttribute('aria-checked'), 'false', 'sugar');
    equal(await answer(second), await answer(page));
  });

  await check('a change on one device shows up on the other', async () => {
    await fill(second, 'amount-flour', 400);
    await second.getByTestId('toggle-sugar').click();
    await waitSaved(second);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.querySelector('[data-testid="amount-flour"]').value === '400');
    equal(await page.getByTestId('toggle-sugar').getAttribute('aria-checked'), 'true', 'sugar');
  });

  await check('offline: changes are kept, survive a refresh, and are sent later', async () => {
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null);
    await phone.setOffline(true);
    await fill(page, 'amount-butter', 120);
    await page.getByTestId('quick-10').click();
    await page.waitForSelector('[data-testid="offline-note"]');
    equal(await text(page, 'save-status'), 'Saved on this device');
    equal(await answer(page), 'Whole batch: $8.82, 44¢ each');
    await page.reload();
    await page.waitForSelector('[data-testid="count"]');
    equal(await amount(page, 'butter'), '120', 'butter after an offline refresh');
    equal(await count(page), '20', 'count after an offline refresh');
    equal(await amount(second, 'butter'), '160', 'the other device before reconnecting');
    await phone.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await waitSaved(page);
    equal(await page.getByTestId('offline-note').count(), 0, 'offline note after reconnecting');
    await second.evaluate(() => window.dispatchEvent(new Event('focus')));
    await second.waitForFunction(() => document.querySelector('[data-testid="amount-butter"]').value === '120');
    equal(await count(second), '20', 'count on the other device');
  });

  await check('put everything back', async () => {
    await page.getByTestId('put-back-recipe').click();
    await page.getByTestId('batch-1').click();
    await fill(page, 'price', '');
    await waitSaved(page);
    equal(await answer(page), 'Whole batch: $4.72, 15¢ each');
  });

  await phone.close();
  await ipad.close();
}

async function keyboardTests(browser) {
  group = 'Keyboard';
  // There is no real on screen keyboard in a test browser. So we do what the keyboard does:
  // it shrinks the part of the screen you can see (the visual viewport) from the bottom.
  const context = await newDevice(browser, SIZES.phone);
  await context.addInitScript(() => {
    const fake = new EventTarget();
    Object.assign(fake, { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    window.__keyboard = (height) => {
      fake.height = innerHeight - height;
      fake.dispatchEvent(new Event('resize'));
    };
  });
  const page = await openPastry(context);
  const KEYBOARD = 336;

  for (const testId of ['count', 'amount-butter', 'amount-sugar', 'price']) {
    await check(`typing in "${testId}": the bar sits above the keyboard and does not cover the box`, async () => {
      const box = page.getByTestId(testId);
      await box.scrollIntoViewIfNeeded();
      // Put the box low on the screen, where the keyboard and bar would land on it.
      await box.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - (innerHeight - 40)));
      await box.focus();
      await page.evaluate((h) => window.__keyboard(h), KEYBOARD);
      await page.waitForTimeout(250);
      const bar = await page.getByTestId('result-bar').locator('[role=status]').boundingBox();
      const visibleBottom = SIZES.phone.height - KEYBOARD;
      truthy(bar.y + bar.height <= visibleBottom + 1, `the bar is behind the keyboard (bar bottom ${bar.y + bar.height}, keyboard top ${visibleBottom})`);
      truthy(bar.y + bar.height >= visibleBottom - 20, 'the bar floated away from the keyboard');
      const field = await box.boundingBox();
      truthy(field.y >= 0, 'the box scrolled off the top');
      truthy(field.y + field.height <= bar.y, `the bar covers the box (box bottom ${field.y + field.height}, bar top ${bar.y})`);
      await box.fill(testId === 'price' ? '0.5' : testId === 'count' ? '24' : '90');
      truthy((await answer(page)).includes('each'), 'the bar still shows the answer while typing');
      if (testId === 'amount-butter') await page.screenshot({ path: `${SHOTS}phone-7-keyboard.png` });
      await page.evaluate(() => window.__keyboard(0));
      await box.evaluate((el) => el.blur());
      await page.waitForTimeout(100);
      const back = await page.getByTestId('result-bar').boundingBox();
      truthy(Math.abs(back.y + back.height - SIZES.phone.height) < 2, 'the bar did not return to the bottom');
    });
  }

  await check('number boxes open the number keypad, and typing is not rewritten', async () => {
    equal(await page.getByTestId('amount-butter').getAttribute('inputmode'), 'decimal');
    equal(await page.getByTestId('count').getAttribute('inputmode'), 'numeric');
    const box = page.getByTestId('amount-butter');
    await box.click();
    await box.fill('');
    await box.pressSequentially('12.5');
    equal(await box.inputValue(), '12.5');
    await box.fill('');
    equal(await box.inputValue(), '', 'an empty box stays empty while typing');
    await box.pressSequentially('0.');
    equal(await box.inputValue(), '0.');
    await page.getByTestId('batch-3').click();
    await fill(page, 'amount-butter', '100');
    equal(await box.inputValue(), '100', 'typed 100 on Triple');
    await page.getByTestId('batch-1').click();
    equal(await box.inputValue(), '33.33', 'single batch of a typed triple amount');
    await page.getByTestId('put-back-recipe').click();
    await fill(page, 'price', '');
    await waitSaved(page);
  });

  await context.close();
}

async function ingredientTests(browser) {
  group = 'Ingredients and prices';
  const context = await newDevice(browser, SIZES.phone);
  const page = await open(context, '/ingredients');

  await check('change the package size, and it updates the pastry right away', async () => {
    await page.getByTestId('ingredient-row-flour').click();
    await fill(page, 'ingredient-size', 10);
    equal(await text(page, 'package-text'), 'Now: $5.00 for 10 lb');
    equal(await text(page, 'used-in-cheese-roll'), 'Cheese roll 14¢ each');
    await page.getByTestId('pack-unit-kg').click();
    equal(await text(page, 'package-text'), 'Now: $5.00 for 10 kg');
    await page.getByTestId('pack-unit-lb').click();
    await fill(page, 'ingredient-size', 5);
    equal(await text(page, 'used-in-cheese-roll'), 'Cheese roll 15¢ each');
    await waitSaved(page);
  });

  await check('removing asks first, and "No" keeps it', async () => {
    await page.getByTestId('remove-ingredient').click();
    await page.waitForSelector('dialog[open]');
    truthy((await page.locator('dialog').innerText()).includes('Remove Flour?'), 'the question is missing');
    await page.getByTestId('confirm-no').click();
    equal(await page.locator('dialog[open]').count(), 0);
    equal(await page.getByTestId('ingredient-size').count(), 1, 'still on the flour page');
  });

  await check('removing can be undone from the message', async () => {
    await page.getByTestId('remove-ingredient').click();
    await page.getByTestId('confirm-yes').click();
    await page.waitForSelector('[data-testid="toast"]');
    equal(await page.getByTestId('ingredient-row-flour').count(), 0, 'flour is gone from the list');
    equal(await text(page, 'toast-action'), 'Undo');
    await page.getByTestId('toast-action').click();
    equal(await page.getByTestId('ingredient-row-flour').count(), 1, 'flour is back');
  });

  await check('removing can also be undone later, from the Removed list', async () => {
    await page.getByTestId('ingredient-row-flour').click();
    await page.getByTestId('remove-ingredient').click();
    await page.getByTestId('confirm-yes').click();
    await waitSaved(page);
    await page.goto(`${BASE}/pastry/cheese-roll`);
    await page.waitForSelector('[data-testid="count"]');
    equal(await answer(page), 'Whole batch: $4.28, 13¢ each', 'cost without flour');
    await page.goto(`${BASE}/ingredients`);
    await page.getByTestId('restore-flour').click();
    equal(await page.getByTestId('removed').count(), 0, 'the Removed list is empty again');
    await waitSaved(page);
  });

  await check('add an ingredient, one question at a time, with a camera photo shrunk under 300 KB', async () => {
    await page.getByTestId('add-ingredient').click();
    equal(await text(page, 'question-count'), 'Question 1 of 4');
    await page.getByTestId('question-next').click();
    truthy((await page.locator('[role=alert]').innerText()).includes('Please type a name'), 'no hint for an empty name');
    await page.getByTestId('answer-name').fill('Walnuts');
    await page.getByTestId('question-next').click();
    equal(await text(page, 'question'), 'What is the price of 1 package of Walnuts?');
    await fill(page, 'answer-price', '6.50');
    // A refresh in the middle of the questions keeps the answers.
    await page.reload();
    await page.waitForSelector('[data-testid="answer-price"]');
    equal(await page.getByTestId('answer-price').inputValue(), '6.50');
    await page.getByTestId('question-next').click();
    await fill(page, 'answer-size', 8);
    await page.getByTestId('answer-unit-oz').click();
    await page.getByTestId('question-next').click();
    equal(await text(page, 'question-count'), 'Question 4 of 4');

    // A large, noisy 4000 x 3000 photo, like one straight from a phone camera.
    const big = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 4000;
      canvas.height = 3000;
      const c = canvas.getContext('2d');
      for (let i = 0; i < 16000; i++) {
        c.fillStyle = `hsl(${Math.random() * 360} 70% ${30 + Math.random() * 50}%)`;
        c.fillRect(Math.random() * 4000, Math.random() * 3000, 40 + Math.random() * 200, 40 + Math.random() * 200);
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    truthy(big.length > 900_000, `the test photo should be large, it is ${big.length} bytes`);
    equal(await page.getByTestId('photo-camera').getAttribute('capture'), 'environment', 'opens the camera');
    await page.getByTestId('photo-camera').setInputFiles({ name: 'camera.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big) });
    await page.waitForSelector('form img');
    await page.getByTestId('question-next').click();
    await page.waitForSelector('[data-testid^="ingredient-row-walnuts"]');
    await waitSaved(page);
    const row = page.locator('[data-testid^="ingredient-row-walnuts"]');
    truthy((await row.innerText()).includes('$6.50 for 8 oz'), 'the new ingredient shows its price');
    const stored = JSON.parse(sql('SELECT id, mime, length(bytes) AS size FROM photos'))[0].results;
    equal(stored.length, 1, 'photos stored in D1');
    truthy(stored[0].size < 300_000 && stored[0].size > 10_000, `stored photo is ${stored[0].size} bytes`);
    const served = await page.evaluate(async (id) => {
      const response = await fetch(`/api/photos/${id}`);
      const bitmap = await createImageBitmap(await response.blob());
      return { status: response.status, type: response.headers.get('content-type'), width: bitmap.width, height: bitmap.height };
    }, stored[0].id);
    equal(served.status, 200);
    equal(served.type, 'image/jpeg');
    truthy(Math.max(served.width, served.height) <= 1200, 'photo was not made smaller');
    console.log(`        (photo: ${big.length} bytes shrunk to ${stored[0].size} bytes, ${served.width}x${served.height})`);
  });

  await check('add a pastry, one question at a time, and it gets its own chunky sliders', async () => {
    await page.getByTestId('add-pastry').click();
    await page.getByTestId('answer-name').fill('Walnut cookies');
    await page.getByTestId('question-next').click();
    await fill(page, 'answer-makes', 24);
    await page.getByTestId('question-next').click();
    await page.getByTestId('pick-butter').click();
    await page.locator('[data-testid^="pick-walnuts"]').click();
    await page.getByTestId('pick-sugar').click();
    await page.getByTestId('question-next').click();
    equal(await text(page, 'question-count'), 'Question 4 of 7');
    equal(await text(page, 'question'), 'How much Butter is in 1 batch?');
    await fill(page, 'answer-amount', 120);
    await page.getByTestId('question-next').click();
    equal(await text(page, 'question'), 'How much Sugar is in 1 batch?');
    await fill(page, 'answer-amount', 0.5);
    await page.getByTestId('answer-unit-cup').click();
    await page.getByTestId('question-next').click();
    equal(await text(page, 'question'), 'How much Walnuts is in 1 batch?');
    await fill(page, 'answer-amount', 1);
    await page.getByTestId('answer-unit-cup').click();
    await page.getByTestId('question-next').click();
    await page.getByTestId('question-next').click();
    await page.waitForSelector('[data-testid="count"]');
    equal(await count(page), '24');
    // Butter 120 g: 7/453.592*120. Sugar half a cup = 100 g of a 4 lb bag. Walnuts 1 cup = 120 g of an 8 oz bag.
    const expected = (7 / 453.592) * 120 + (4 / (4 * 453.592)) * 100 + (6.5 / (8 * 28.3495)) * 120;
    equal(await answer(page), `Whole batch: $${expected.toFixed(2)}, ${Math.round((expected / 24) * 100)}¢ each`);
    const stops = await page.$$eval('.slider', (sliders) => sliders.map((s) => s.querySelectorAll('span.rounded-full').length));
    for (const n of stops) truthy(n >= 5 && n <= 11, `a new slider has ${n} stops`);
    await sizes(page);
    await axe(page, 'new pastry');
    await waitSaved(page);
    await page.screenshot({ path: `${SHOTS}phone-8-new-pastry.png`, fullPage: true });
  });

  await check('removing a pastry asks first and can be undone', async () => {
    await page.getByTestId('edit-pastry').click();
    await page.getByTestId('remove-pastry').click();
    await page.waitForSelector('dialog[open]');
    await page.getByTestId('confirm-yes').click();
    await page.waitForSelector('[data-testid="toast"]');
    equal(await page.locator('[data-testid^="tile-walnut-cookies"]').count(), 0, 'tile after removing');
    await page.getByTestId('toast-action').click();
    await page.waitForSelector('[data-testid^="tile-walnut-cookies"]');
    await waitSaved(page);
  });

  await context.close();
}

async function commandTests(browser) {
  group = 'Commands';
  await check('"npm run add-items" never overwrites what she changed or removed', async () => {
    const context = await newDevice(browser, SIZES.phone);
    const page = await open(context, '/ingredients/sugar');
    await fill(page, 'ingredient-price', 9);
    await waitSaved(page);
    await page.goto(`${BASE}/ingredients/vanilla-sugar`);
    await page.getByTestId('remove-ingredient').click();
    await page.getByTestId('confirm-yes').click();
    await waitSaved(page);
    const out = execFileSync('npx', ['tsx', 'scripts/add-items.ts', 'local'], { env, encoding: 'utf8' });
    truthy(out.includes('Nothing new to add'), out);
    await page.goto(`${BASE}/ingredients`);
    await page.waitForSelector('[data-testid="ingredient-row-sugar"]');
    truthy((await page.getByTestId('ingredient-row-sugar').innerText()).includes('$9.00'), 'her sugar price was overwritten');
    equal(await page.getByTestId('ingredient-row-vanilla-sugar').count(), 0, 'her removed ingredient came back');
    await page.getByTestId('restore-vanilla-sugar').click();
    await page.goto(`${BASE}/ingredients/sugar`);
    await fill(page, 'ingredient-price', 4);
    await waitSaved(page);
    await context.close();
  });

  await check('"npm run backup" saves the data and the photos, outside of git', async () => {
    const before = existsSync('backups') ? readdirSync('backups') : [];
    const out = execFileSync('npx', ['tsx', 'scripts/backup.ts', 'local'], { env, encoding: 'utf8' });
    const file = /backups\/[^\s]+\.sql/.exec(out)?.[0];
    truthy(file && existsSync(file), `no backup file: ${out}`);
    const dump = readFileSync(file, 'utf8');
    truthy(dump.includes('Cheese roll') && dump.includes('Walnuts'), 'the backup is missing data');
    truthy(/INSERT INTO "?photos"?/.test(dump), 'the backup is missing photos');
    truthy(readFileSync('.gitignore', 'utf8').includes('backups/'), 'backups/ is not in .gitignore');
    if (!before.includes(file.split('/')[1])) rmSync(file);
  });
}

async function privacyTests(browser) {
  group = 'Privacy';
  await check('the API refuses everything without a session', async () => {
    for (const [method, path] of [
      ['GET', '/api/state'],
      ['POST', '/api/sync'],
      ['GET', '/api/photos/abc'],
      ['PUT', '/api/photos/abc'],
    ]) {
      const response = await fetch(BASE + path, { method, headers: { Cookie: '__Host-pastry=not-a-real-session-token-000000' } });
      equal(response.status, 401, `${method} ${path}`);
    }
  });

  await check('search engines are told to stay away', async () => {
    const pageResponse = await fetch(BASE);
    truthy(pageResponse.headers.get('x-robots-tag')?.includes('noindex'), 'no X-Robots-Tag header on the page');
    truthy((await pageResponse.text()).includes('name="robots" content="noindex'), 'no robots meta tag');
    truthy((await (await fetch(`${BASE}/robots.txt`)).text()).includes('Disallow: /'), 'robots.txt does not disallow');
    truthy((await fetch(`${BASE}/api/session`)).headers.get('x-robots-tag')?.includes('noindex'), 'no header on the API');
  });

  await check('the session cookie is locked down and lasts a year', async () => {
    const response = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN }) });
    equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    for (const part of ['__Host-pastry=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Max-Age=31536000', 'Path=/']) {
      truthy(cookie.includes(part), `cookie is missing ${part}`);
    }
    const stored = JSON.parse(sql('SELECT token_hash FROM sessions'))[0].results;
    const token = /__Host-pastry=([^;]+)/.exec(cookie)[1];
    truthy(stored.every((row) => row.token_hash !== token && row.token_hash.length === 64), 'the session token is stored in the clear');
    const state = await fetch(`${BASE}/api/state`, { headers: { Cookie: `__Host-pastry=${token}` } });
    equal(state.status, 200, 'state with a real session');
  });

  await check('a request from another website is refused', async () => {
    const response = await fetch(`${BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ pin: PIN }),
    });
    equal(response.status, 403);
  });

  await check('5 wrong tries lock the PIN screen for 15 minutes, even for the right PIN', async () => {
    const context = await newDevice(browser, SIZES.phone);
    const page = await context.newPage();
    await page.goto(BASE);
    await page.waitForSelector('[data-testid="pin-dots"]');
    for (let i = 1; i <= 4; i++) {
      await typePin(page, '000000');
      await page.waitForFunction((left) => document.querySelector('[data-testid="pin-message"]').innerText.includes(`${left} `), 5 - i);
    }
    truthy((await text(page, 'pin-message')).includes('1 try left'), await text(page, 'pin-message'));
    await typePin(page, '000000');
    await page.waitForFunction(() => document.querySelector('[data-testid="pin-message"]').innerText.includes('Too many'));
    truthy((await text(page, 'pin-message')).includes('15 minutes'), await text(page, 'pin-message'));
    await typePin(page, PIN);
    await page.waitForFunction(() => document.querySelector('[data-testid="pin-message"]').innerText.includes('Too many'));
    equal(await page.getByTestId('save-status').count(), 0, 'the right PIN got in while locked');
    const guard = JSON.parse(sql('SELECT fails, locked_until FROM login_guard'))[0].results[0];
    const minutes = (guard.locked_until - Date.now()) / 60000;
    truthy(minutes > 14 && minutes <= 15, `locked for ${minutes} minutes`);
    // 12 tries at the same moment still cannot get more than the limit checked.
    sql('UPDATE login_guard SET fails = 0, locked_until = 0');
    const burst = await Promise.all(
      Array.from({ length: 12 }, () =>
        fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '111111' }) }).then((r) => r.status),
      ),
    );
    equal(burst.filter((status) => status === 401).length, 4, 'wrong answers before the lock in a burst');
    equal(burst.filter((status) => status === 429).length, 8, 'locked answers in a burst');
    sql('UPDATE login_guard SET fails = 0, locked_until = 0');
    await context.close();
  });
}

// ===== Run =====

if (!existsSync('dist/index.html')) throw new Error('Run "npm run build" first.');
if (!existsSync('.dev.vars')) execFileSync('npx', ['tsx', 'scripts/set-pin.ts', 'local'], { input: `${PIN}\n`, stdio: ['pipe', 'pipe', 'pipe'] });
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

console.log('Setting up a fresh local database');
resetDatabase();
const server = await startServer();
const browser = await launch();
const only = process.argv[2];
const suites = { costTests, sliderTests, layoutTests, savingTests, keyboardTests, ingredientTests, commandTests, privacyTests };

try {
  for (const [name, suite] of Object.entries(suites)) {
    if (only && !name.toLowerCase().startsWith(only.toLowerCase())) continue;
    console.log(`\n${name}`);
    await suite(browser);
  }
} finally {
  await browser.close();
  try {
    process.kill(-server.pid);
  } catch {
    server.kill();
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length > 0 ? 1 : 0);
