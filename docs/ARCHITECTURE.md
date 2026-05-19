# Architecture

```text
Selenium Java project ─┐
                       ├─ indexer ─┐
Playwright TS project ─┘           │
                                   ├─ mapping report ─ repair prompt ─ LLM ─ JSON full-file patch
Live application DOM ─ scanner ────┤                                      │
Playwright codegen ─ manual flow ──┘                                      ▼
                                                                    patcher + backup
                                                                          │
                                                                          ▼
                                                             tsc + playwright validation
                                                                          │
                                                                          └─ failure evidence loops back to LLM
```

## Why this design is deterministic

1. It does not ask the LLM to imagine the old project. It provides the exact Java file content.
2. It does not ask the LLM to imagine the new project. It provides the exact TypeScript file content.
3. It does not ask the LLM to imagine locators. It provides DOM evidence and optional codegen output.
4. It applies full-file JSON patches so parsing is simpler than unified diff repair.
5. It validates immediately after patching and feeds errors back into the next LLM iteration.

## How locator upgrading works

The DOM scanner collects interactive and assertion-worthy elements, then ranks candidates:

- role + accessible name;
- label;
- placeholder;
- test id;
- visible text;
- alt/title;
- CSS fallback;
- XPath fallback.

The LLM gets this ranked evidence and must justify locator replacements in `reason` and `safetyChecks`.

## Where Playwright MCP fits

MCP is best used from VS Code/Copilot/Cursor/Claude Code for manual inspection and iterative browser state. This repo ships a `.vscode/mcp.json` config and Copilot instructions, while the local CLI keeps repeatable repair artifacts under `.repair-agent`.
