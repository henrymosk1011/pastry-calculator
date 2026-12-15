// Shared helpers for the browser tests.
import { chromium } from 'playwright';

export const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
export const PIN = process.env.TEST_PIN ?? '123456';

export const SIZES = {
  phone: { width: 390, height: 844 },
  ipadPortrait: { width: 820, height: 1180 },
  ipadLandscape: { width: 1180, height: 820 },
};

export async function launch() {
  return chromium.launch();
}

/** A new device: its own cookies and storage, with a touch screen. */
export async function newDevice(browser, size, extra = {}) {
  return browser.newContext({ viewport: size, hasTouch: true, isMobile: size.width < 500, deviceScaleFactor: 2, ...extra });
}

export async function typePin(page, pin = PIN) {
  for (const digit of pin) await page.getByTestId(`key-${digit}`).click();
}

export async function open(context, path = '/') {
  const page = await context.newPage();
  await page.goto(BASE + path);
  await page.waitForSelector('[data-testid="pin-dots"], main h1');
  if (await page.getByTestId('pin-dots').count()) {
    await typePin(page);
    await page.waitForSelector('[data-testid="save-status"]');
  }
  return page;
}

export async function waitSaved(page) {
  await page.waitForSelector('[data-testid="save-status"][data-status="saved"]');
}
