# Copilot Agent Prompt: Repair one migrated Playwright script

Use Playwright MCP and the local repair-agent evidence.

Inputs I will provide:

- Selenium Java test path
- Selenium Java page path
- migrated Playwright test path
- migrated Playwright page path
- DOM scan file from `.repair-agent/dom/*.json`
- codegen snippet from `.repair-agent/codegen/*.spec.ts`

Task:

1. Compare the Java test/page with the migrated TypeScript test/page.
2. Fill missing TypeScript lines using the Java behavior as source of truth.
3. Replace Selenium-style `xpath` and weak CSS locators with Playwright locators when the DOM scan/codegen evidence supports it.
4. Keep the current framework shape unless a small helper improves maintainability.
5. Run TypeScript validation and the focused Playwright test.
6. Fix errors until the focused test is runnable or explain the blocker with exact file/line and missing app state/data.

Locator policy:

- Prefer user-facing locators: role, label, placeholder and text.
- Use `getByTestId()` when test IDs exist or when app text is translated/dynamic.
- Use CSS/XPath fallback only if no resilient Playwright locator exists.
- Avoid blind `.nth()` and parent traversal.
- Scope locators using sections/cards/tables when multiple matches exist.
