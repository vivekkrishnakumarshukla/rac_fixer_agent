#!/usr/bin/env bash
set -euo pipefail

npm run dev -- index --config repair.config.yaml
npm run dev -- scan --config repair.config.yaml --url "$BASE_URL/login" --name login
npm run dev -- codegen --config repair.config.yaml --url "$BASE_URL/login" --name login-flow

npm run dev -- repair-one \
  --config repair.config.yaml \
  --selenium-test src/test/java/com/rentacenter/racpad/tests/LoginPage.java \
  --selenium-page src/main/java/com/rentacenter/racpad/pages/LoginPage.java \
  --playwright-test tests/LoginPageTest.spec.ts \
  --playwright-page src/pages/LoginPage.ts \
  --dom login \
  --codegen login-flow \
  --apply

npm run dev -- validate --config repair.config.yaml --spec tests/LoginPageTest.spec.ts
