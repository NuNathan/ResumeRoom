# Tests

Everything test-related lives in this folder, apart from two config files at the root:
`vitest.config.mts` and `playwright.config.ts`.

```
tests/
  unit/         pure logic: dates, formatting, picking what fits on a page, parsing lines
  import/       whole resumes through the importer: .txt, .pdf and .docx files
    fixtures/   sample resumes and the layouts used to build test PDFs and Word files
  convex/       backend functions run in convex-test, with real Convex Auth sign-ups
  components/   React components in a simulated browser (happy-dom)
  e2e/          Playwright, in real Chrome, against the running app
  helpers/      builders and setup shared by the suites above
```

## Running them

| Command                   | What runs                                    |
| ------------------------- | -------------------------------------------- |
| `npm test`                | every Vitest suite (unit, import, convex, components) |
| `npm run test:watch`      | the same, rerunning as files change          |
| `npm run test:unit`       | one suite: also `test:import`, `test:convex`, `test:components` |
| `npm run test:coverage`   | Vitest suites with a coverage report in `coverage/` |
| `npm run test:e2e`        | Playwright browser tests                     |
| `npm run test:all`        | typecheck, every Vitest suite, then the browser tests |

To run one file or one test: `npx vitest run tests/unit/pick.test.ts -t "trims"`.

The first time you run browser tests on a machine, install the browser with `npx playwright install chromium`.

## Notes

- **The convex suite needs no deployment.** convex-test runs the functions in memory. Emails go to a
  stub, so nothing reaches Resend, and the tests read the sign-in codes out of the stub.
- **e2e uses your dev deployment.** It reuses the dev server on :3000, or starts one. It only covers
  pages a signed-out visitor can open, and never submits a form that would create an account or send
  email. Flows that need a signed-in account are covered by the convex and components suites.
- **Test PDFs are made, not stored.** The import suite renders its PDFs with the app's own templates
  (and a few unusual layouts in `import/fixtures/layouts.tsx`), then reads them back. Word files are
  assembled with JSZip in `import/fixtures/docx.ts`.
