# Troubleshooting

## `LLM patch generation failed: Summary field required`

This repo fixes that by accepting `summary`, `Summary` or no summary. The schema in `src/repair/patchSchema.ts` makes the field optional and fills a default.

## DOM scanner cannot find logged-in elements

Save authentication state first and point `scan.storageState` to that file.

Example inside your Playwright project:

```ts
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: false });
const page = await browser.newPage();
await page.goto(process.env.BASE_URL!);
// login manually
await page.context().storageState({ path: '.auth/storageState.json' });
await browser.close();
```

Then set:

```env
STORAGE_STATE=.auth/storageState.json
```

## Codegen file is empty

Close the Playwright Inspector after recording. If the browser stays open, the output file may not be flushed.

## LLM returns a wrong locator

Run a fresh DOM scan for the exact page state and include that scan name in `repair-one --dom`. If the element appears only after clicking another control, record that flow with `codegen` and include it with `--codegen`.

## Tests pass headed but fail headless

Add stable assertions after navigation and avoid arbitrary waits. The agent prompt asks the LLM to use Playwright auto-waiting and `expect` assertions.
