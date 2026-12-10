<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

## Exception: where the Convex tests live

The guidelines say Convex test files belong under `convex/`. This project keeps them in
`tests/convex/` instead, with the other Vitest suites (see `tests/README.md` and
`vitest.config.ts`); `tests/helpers/convex.ts` builds the module map from `../../convex/**/*.ts`.
Keep new Convex tests there. Moved under `convex/`, they'd be type-checked by `convex/tsconfig.json`,
which doesn't know the `@/` path alias they import through.
