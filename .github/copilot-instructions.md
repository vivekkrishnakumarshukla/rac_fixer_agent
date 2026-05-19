# Copilot repair rules for RAC Playwright migration

You are repairing a Selenium Java to Playwright TypeScript migration. Follow these rules strictly:

1. Preserve the migrated framework intention: pages stay in `src/pages`, tests stay in `tests`, test data stays in resources/test-resources.
2. Use Selenium Java source as the business truth when migrated TS has missing or vibe-coded steps.
3. Use Playwright locator priority: `getByRole`, `getByLabel`, `getByPlaceholder`, `getByTestId`, `getByText`, `getByAltText`, `getByTitle`; CSS/XPath only as fallback.
4. Do not invent locators. Prefer evidence from `.repair-agent/dom/*.json` and `.repair-agent/codegen/*.spec.ts`.
5. Avoid `.nth()` unless DOM evidence proves there are repeated identical elements and the parent/container is already scoped.
6. Do not remove existing test data, reporting, logging, API helpers, fixtures or Allure hooks unless compilation proves they are dead and the user approves.
7. Keep tests readable for manual QA and management review.
8. After changes, run `npx tsc --noEmit` and the focused Playwright test.
