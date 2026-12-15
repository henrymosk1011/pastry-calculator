# Pastry Costs

A small private website that shows what each pastry costs to make, so it can be priced.
It is used by one person, age 67, on her iPhone and iPad. It must stay extremely easy.

## Working rules

1. Short messages. Numbered steps.
2. No em dashes, en dashes, or double dashes in any text, comment, or message.
   Command line flags and CSS variables are the only exception.
3. Short plan first, then build.
4. Show phone and iPad screenshots before deploying.
5. Ask before adding any of these:
   * Labor, packaging, or oven costs
   * Accounts, orders, charts, or reports

## Commands

1. Add ingredients and pastries from `catalog/items.json`: `npm run add-items`
2. Back up the live database into `backups/`: `npm run backup`
3. Set or change the PIN: `npm run set-pin`
4. Build and deploy: `npm run deploy`
5. Math tests: `npm test`
6. Full browser tests: `npm run test:e2e`
7. Run the whole site on this computer: `npm run preview`

Local practice copies: `npm run add-items:local`, `npm run backup local`, `npm run set-pin local`.

### Adding items

1. Add a new entry to `catalog/items.json`. Copy an entry that is already there.
2. Give it a new `id` that has never been used.
3. Run `npm run add-items`.

This command only adds rows that are missing (`INSERT OR IGNORE`).
It never changes, replaces, or brings back anything already in the database.
Never write a script or migration that updates or deletes her rows.
To change something she already has, change it in the site itself.

### Backups

1. `npm run backup` saves `backups/pastry.<date>.sql`, photos included.
2. `backups/` is in `.gitignore`. Never commit a backup.
3. Take a backup before any migration.

### PIN

1. `npm run set-pin` asks for 6 digits and saves only a salted hash,
   as the Cloudflare secret `PIN_HASH`.
2. The PIN and its hash never go in the repo.
3. Changing the PIN does not sign anyone out. To sign every device out, run
   `npx wrangler d1 execute pastry-db --remote --command "DELETE FROM sessions"`.

## How it is built

1. React, Vite, TypeScript, Tailwind. One Cloudflare Worker serves the site and the API.
2. Cloudflare D1 (`pastry-db`) holds all data and the shrunken photos.
3. Folders:
   * `shared/` math, units, formatting, PIN hashing. Used by the site, the Worker, and the scripts.
   * `src/` the site. `worker/` the API. `scripts/` the commands. `catalog/` starting items.
   * `migrations/` database tables. `tests/` math tests and browser tests.

## Math rules

1. Ingredient cost = package price / package amount x amount used.
2. Cost each = batch total / number of pastries.
3. Round only for display. All rounding lives in `shared/format.ts`.
4. 1 oz = 28.3495 g. 1 lb = 453.592 g.
5. Baking powder 4.6 g per tsp. Sugar 12.5 g per tbsp.
   Other spoon and cup weights are in `shared/common-ingredients.json`.
6. Amounts are always stored for a single batch (1x). 2x and 3x multiply at the end.
7. 2x and 3x multiply all ingredients, the pastry count, and the slider ranges and steps.
8. Changing only "How many am I making?" never changes ingredients.

These six results must always hold (`tests/math.test.ts` and the browser tests check them):

1. Start: batch $4.72, 15¢ each
2. Double: 64 rolls, $9.43, 15¢ each
3. Triple: 96 rolls, $14.15, 15¢ each
4. Single, makes 16: $4.72, 29¢ each
5. Sugar price now $6: $4.77, 15¢ each
6. No vanilla sugar: $4.05, 13¢ each

## Design rules

1. Light, warm, calm, minimal. One accent color.
2. Text 18 px or larger. Buttons 56 px tall or larger.
3. Every button has a word on it. Plain language.
4. No hidden menus, swipes, long press, or hover.
5. Sliders have 5 to 11 chunky stops. Each recipe has its own ranges.
6. Typed amounts are used exactly, even between stops.
7. Scrolling over a slider must never move it. No wheel handler. Up and down swipes scroll the page.
8. Result bar: pinned to the bottom on phone and iPad portrait, a panel on the right on iPad landscape.
   Big "15¢ each", smaller "Whole batch: $4.72". It must never cover the last ingredient.
9. Removing something asks first and can be undone. Removal is a soft delete (`deletedAt`).
10. Simple illustrations until she uploads her own photos.
    Never use photos from store or brand websites.
11. Photos are shrunk to under 300 KB in the browser before upload. The Worker refuses larger ones.

## Wording rules

Her English is limited. All words on screen must be very easy.

1. Short sentences. Common words. One idea per sentence.
2. Use digits, not number words: "1 pastry", not "one pastry".
3. No idioms or phrasal verbs when a plain word works: "Remove", not "Take out".
4. Batch size buttons say "1x", "2x", "3x" with "makes 32" under each. Never Single, Double, Triple.
5. An amount and its unit stay together on one line: "200 g".
6. Labels and buttons should fit on one line on a phone. The browser tests check the main ones.

## Saving rules

1. Everything saves automatically, including unfinished changes.
2. Refreshing or switching devices loses nothing.
3. Offline changes wait in the browser and are sent later.
4. Each field keeps its own time stamp. The newest change to a field wins.

## Privacy rules

1. 6 digit PIN once per device, remembered for a year.
2. 5 wrong tries locks the PIN for 15 minutes, for every device.
3. Every `/api/*` request checks the session, except login and the session check.
4. The site is hidden from search engines (header, meta tag, robots.txt). Keep it that way.
5. No analytics, no trackers, no third party scripts or fonts.

## Before saying a change is done

1. `npm test` and `npm run test:e2e` both pass.
2. Checked at 390x844, 820x1180, and 1180x820.
3. Checked refresh, a second device, offline, scrolling over sliders, and the keyboard opening.
4. Accessibility: 0 errors, 0 contrast errors (the browser tests run axe on every screen).
