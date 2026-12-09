import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * Convex Auth hashes passwords in WebAssembly and imports the .wasm file expecting a
 * compiled module, as Convex's bundler provides. This does the same for tests.
 */
const wasmModules: Plugin = {
  name: "wasm-as-module",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".wasm")) return null;
    const bytes = readFileSync(id).toString("base64");
    return `const bytes = Uint8Array.from(atob(${JSON.stringify(bytes)}), (c) => c.charCodeAt(0));
export default new WebAssembly.Module(bytes);`;
  },
};

/*
 * Test layout (see tests/README.md):
 *   unit        pure logic, Node
 *   import      whole resumes through the importer: text, PDF and Word files
 *   convex      backend functions in convex-test, with real Convex Auth sign-ups
 *   components  React components in a simulated browser (happy-dom)
 * Browser tests against the running app live in tests/e2e and run with Playwright.
 */
export default defineConfig({
  plugins: [wasmModules],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    // Rendering PDFs and hashing passwords take a lot of memory per worker. Uncapped, Vitest starts
    // one worker per core, which can exhaust WSL's memory and take the whole VM down.
    maxWorkers: Number(process.env.TEST_WORKERS) || 4,
    coverage: {
      provider: "v8",
      include: ["lib/**", "convex/**", "components/**", "app/**"],
      exclude: ["convex/_generated/**", "**/*.d.ts"],
      reporter: ["text-summary", "html"],
    },
    projects: [
      {
        extends: true,
        test: { name: "unit", environment: "node", include: ["tests/unit/**/*.test.{ts,tsx}"] },
      },
      {
        extends: true,
        test: {
          name: "import",
          environment: "node",
          include: ["tests/import/**/*.test.{ts,tsx}"],
          // Rendering and reading PDFs takes a few seconds per file.
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: "convex",
          environment: "edge-runtime",
          include: ["tests/convex/**/*.test.ts"],
          server: { deps: { inline: ["convex-test", "@convex-dev/auth", "password-hash-wasm"] } },
          // What convex/convex.config.ts declares. Emails go to a stub, never to Resend.
          env: {
            RESEND_API_KEY: "re_test_key",
            SENDER_EMAIL: "auth@example.com",
            SITE_URL: "http://localhost:3000",
            // Set by Convex on a real deployment; tokens name it as their issuer.
            CONVEX_CLOUD_URL: "https://test.convex.cloud",
          },
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          environment: "happy-dom",
          include: ["tests/components/**/*.test.tsx"],
          setupFiles: ["tests/helpers/dom-setup.ts"],
        },
      },
    ],
  },
});
