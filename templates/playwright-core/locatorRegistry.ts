import { Page, Locator, expect } from '@playwright/test';

export type LocatorFactory = (page: Page) => Locator;

export interface RegisteredLocator {
  name: string;
  primary: LocatorFactory;
  fallbacks?: LocatorFactory[];
  description?: string;
}

export class LocatorRegistry {
  private readonly locators = new Map<string, RegisteredLocator>();

  register(locator: RegisteredLocator): void {
    this.locators.set(locator.name, locator);
  }

  get(page: Page, name: string): Locator {
    const entry = this.locators.get(name);
    if (!entry) throw new Error(`Locator not registered: ${name}`);
    return entry.primary(page);
  }

  async resolveVisible(page: Page, name: string): Promise<Locator> {
    const entry = this.locators.get(name);
    if (!entry) throw new Error(`Locator not registered: ${name}`);
    const candidates = [entry.primary, ...(entry.fallbacks ?? [])];
    for (const factory of candidates) {
      const locator = factory(page);
      try {
        await expect(locator.first()).toBeVisible({ timeout: 2500 });
        return locator;
      } catch {
        // try next candidate
      }
    }
    throw new Error(`No visible locator matched: ${name}`);
  }
}
