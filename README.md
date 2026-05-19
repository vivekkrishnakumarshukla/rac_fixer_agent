# RAC Playwright Migration Repair Agent

This repo is a practical repair layer for your situation:

- source Selenium Java framework already migrated to Playwright TypeScript;
- compile issues mostly resolved;
- migrated locators still use Selenium-style `xpath` / `cssSelector`;
- some migrated Playwright methods are incomplete or “vibe coded”;
- expected output is working Playwright tests with stronger locators such as `getByRole()`, `getByText()`, `getByTestId()`, `getByLabel()`, etc.

The agent does **not** replace your Playwright framework. It sits beside both projects, indexes the real Selenium Java code, indexes the migrated Playwright TypeScript code, scans the real DOM with Playwright, optionally uses manual `codegen` evidence, asks the selected LLM for a safe full-file patch, applies it, and validates by running TypeScript and Playwright commands.

## 1. Install

```bash
cd rac-playwright-migration-repair-agent
npm install
npx playwright install chromium
cp .env.example .env
cp repair.config.example.yaml repair.config.yaml
```

Edit `.env` and `repair.config.yaml`.

Your expected folder layout can be:

```text
workspace/
  selenium-java-project/
    src/main/java/com/rentacenter/racpad/pages/...
    src/test/java/com/rentacenter/racpad/tests/...
  rac_pad_ui_playwright_ts/
    src/pages/...
    tests/...
  rac-playwright-migration-repair-agent/
    repair.config.yaml
```

## 2. Recommended workflow

### A. Index both codebases

```bash
npm run dev -- index --config repair.config.yaml
```

This creates:

```text
.repair-agent/index/selenium-index.json
.repair-agent/index/playwright-index.json
.repair-agent/index/mapping-report.json
```

### B. Scan the application DOM

Use your real application URL and login state. If login is required, first save Playwright storage state using your own setup or record login with Playwright.

```bash
npm run dev -- scan --config repair.config.yaml --url "$BASE_URL/login" --name login
```

The scanner creates locator evidence:

```text
.repair-agent/dom/login.json
```

The generated locator candidates are ranked in this order:

1. `getByRole()`
2. `getByLabel()`
3. `getByPlaceholder()`
4. `getByTestId()`
5. `getByText()`
6. `getByAltText()`
7. `getByTitle()`
8. CSS fallback
9. XPath fallback

### C. Manually record missing flows with Playwright codegen

This is useful where migration produced incomplete steps. The command launches Playwright Inspector; you perform the missing action manually.

```bash
npm run dev -- codegen --config repair.config.yaml --url "$BASE_URL/login" --name login-flow
```

Generated snippets are saved in:

```text
.repair-agent/codegen/login-flow.spec.ts
```

### D. Repair one script/page pair first

Start safely with dry-run mode.

```bash
npm run dev -- repair-one \
  --config repair.config.yaml \
  --selenium-test src/test/java/com/rentacenter/racpad/tests/LoginPage.java \
  --selenium-page src/main/java/com/rentacenter/racpad/pages/LoginPage.java \
  --playwright-test tests/LoginPageTest.spec.ts \
  --playwright-page src/pages/LoginPage.ts \
  --dom login \
  --codegen login-flow \
  --dry-run
```

Review the proposal:

```text
.repair-agent/patches/<timestamp>-repair-one.json
```

Apply it:

```bash
npm run dev -- repair-one \
  --config repair.config.yaml \
  --selenium-test src/test/java/com/rentacenter/racpad/tests/LoginPage.java \
  --selenium-page src/main/java/com/rentacenter/racpad/pages/LoginPage.java \
  --playwright-test tests/LoginPageTest.spec.ts \
  --playwright-page src/pages/LoginPage.ts \
  --dom login \
  --codegen login-flow \
  --apply
```

### E. Validate

```bash
npm run dev -- validate --config repair.config.yaml --spec tests/LoginPageTest.spec.ts
```

### F. Batch repair after one or two successful page repairs

```bash
npm run dev -- repair --config repair.config.yaml --apply
```

Batch mode maps Java and TS files by package/folder/class name, then repairs file groups one by one. It is intentionally conservative.

## 3. GitHub Copilot + Playwright MCP setup

This repo includes:

```text
.vscode/mcp.json
.github/copilot-instructions.md
prompts/copilot-playwright-repair.prompt.md
```

In VS Code, enable agent mode and MCP. The MCP config uses:

```json
{
  "servers": {
    "playwright": {
      "command": "npx",
      "args": ["@playwright/mcp@latest"]
    }
  }
}
```

Use Copilot Agent for manual inspection and targeted fixes when the local LLM patch is uncertain. Use this local repair agent for repeatable indexing, DOM evidence, patch generation, backups and validation.

## 4. How the repair prompt controls hallucination

The LLM receives only grounded evidence:

- exact Selenium Java page/test source;
- exact migrated Playwright page/test source;
- detected missing methods and TODO/vibe-coded blocks;
- DOM locator candidates collected by Playwright;
- codegen snippets you recorded manually;
- TypeScript/Playwright validation errors from the previous iteration.

The LLM is instructed to:

- preserve class names, test names, test data and folder intention;
- replace XPath/CSS only when a stronger Playwright locator exists;
- never invent business data not present in Java/test resources;
- keep XPath/CSS fallback only if DOM evidence cannot prove a better locator;
- return full file contents as JSON, not a partial patch;
- include `summary`, but the parser also accepts `Summary` or missing summary to prevent schema failures.

## 5. What gets changed in your Playwright project

Only files selected for repair are modified, unless the LLM asks for an allowed helper file listed in `repair.config.yaml`.

Allowed helper files are useful for a large migrated framework:

```text
src/core/locatorRegistry.ts
src/core/selfHealingLocator.ts
src/core/assertions.ts
src/core/baseFixture.ts
```

This lets the project become easier to maintain without changing the end goal or destroying your existing pages/tests/testData structure.

## 6. Important commands

```bash
# show config after env expansion
npm run dev -- doctor --config repair.config.yaml

# index Java and TS code
npm run dev -- index --config repair.config.yaml

# scan DOM route
npm run dev -- scan --config repair.config.yaml --url "$BASE_URL" --name home

# record manual missing steps with codegen
npm run dev -- codegen --config repair.config.yaml --url "$BASE_URL" --name missing-payment-flow

# repair one script safely
npm run dev -- repair-one --config repair.config.yaml --playwright-test tests/LoginPageTest.spec.ts --dry-run

# apply one script repair
npm run dev -- repair-one --config repair.config.yaml --playwright-test tests/LoginPageTest.spec.ts --apply

# validate project
npm run dev -- validate --config repair.config.yaml
```

## 7. DeepSeek first, OpenAI/Claude fallback

`repair.config.yaml` defaults to:

```yaml
providerOrder: [deepseek, openai, anthropic, azureOpenAI]
```

DeepSeek is used first when `DEEPSEEK_API_KEY` is present. You can change provider order anytime.

## 8. Output folders

```text
.repair-agent/
  index/          # Java/TS method, locator and mapping index
  dom/            # DOM locator evidence from live Playwright scan
  codegen/        # manually recorded codegen snippets
  patches/        # patch proposals and applied patch metadata
  backups/        # file backups before patching
  validation/     # validation logs
```

## 9. Practical migration strategy for your RAC structure

Recommended order:

1. `LoginPage` and `HomePage` first.
2. Dashboard smoke tests.
3. AccountManagement and Customer flows.
4. Agreement and Payment flows.
5. Inventory, Operations, Admin and CashManagement.
6. Full regression batch.

This sequence stabilizes authentication, common navigation and shared locators before repairing complex modules.
