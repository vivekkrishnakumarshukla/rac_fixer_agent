import { expect, Locator, Page } from '@playwright/test';

export async function expectPageReady(page: Page, marker?: Locator): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle').catch(() => undefined);
  if (marker) await expect(marker).toBeVisible();
}

export async function expectUrlContains(page: Page, text: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
}

export async function expectVisible(locator: Locator, message?: string): Promise<void> {
  await expect(locator, message).toBeVisible();
}
