import { expect, Locator, Page } from '@playwright/test';

export interface LocatorCandidate {
  name: string;
  factory: (page: Page) => Locator;
  reason?: string;
}

export async function firstVisible(page: Page, candidates: LocatorCandidate[], timeoutMs = 2500): Promise<Locator> {
  const errors: string[] = [];
  for (const candidate of candidates) {
    const locator = candidate.factory(page);
    try {
      await expect(locator.first()).toBeVisible({ timeout: timeoutMs });
      return locator;
    } catch (err) {
      errors.push(`${candidate.name}: ${(err as Error).message.split('\n')[0]}`);
    }
  }
  throw new Error(`No candidate locator became visible. ${errors.join(' | ')}`);
}

export async function clickFirstVisible(page: Page, candidates: LocatorCandidate[]): Promise<void> {
  const locator = await firstVisible(page, candidates);
  await locator.click();
}

export async function fillFirstVisible(page: Page, candidates: LocatorCandidate[], value: string): Promise<void> {
  const locator = await firstVisible(page, candidates);
  await locator.fill(value);
}
