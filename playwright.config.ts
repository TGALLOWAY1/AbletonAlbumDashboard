import { createHash } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { localStackEnv } from "./scripts/local-stack-env.mjs";
import {
  EXPIRED_MACHINE_TOKEN,
  GATED,
  MACHINE_TOKEN,
  MACHINE_TOKEN_NAME,
  MACHINE_TOKEN_SCOPES,
  OPEN,
  OWNER_EMAIL,
} from "./e2e/support/servers";

/**
 * Browser tests: the built app, driven through a real browser, against the
 * local Supabase stack — real Postgres with every migration applied, real
 * PostgREST, Auth and Storage. Nothing is mocked.
 *
 *   supabase start      once, needs Docker
 *   pnpm test:e2e
 *
 * The app is started twice from one build, because the sign-in gate is
 * decided by an environment variable read at request time:
 *   - OPEN  — no OWNER_EMAIL, the way a fresh install runs. The core loop.
 *   - GATED — OWNER_EMAIL set. Sign-in, and that a signed-out visitor is
 *     shown nothing.
 * Both are given the same machine tokens, because a machine route has to
 * stay locked on the open copy too.
 *
 * One worker: the specs share one database, and the first of them is about
 * an empty one. See docs/testing.md.
 */
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const stack = {
  ...localStackEnv(),
  // What a deployment's MACHINE_TOKENS looks like: hashes, never tokens.
  MACHINE_TOKENS: JSON.stringify([
    { name: MACHINE_TOKEN_NAME, sha256: sha256(MACHINE_TOKEN), scopes: MACHINE_TOKEN_SCOPES },
    { name: "e2e-expired", sha256: sha256(EXPIRED_MACHINE_TOKEN), scopes: ["tracks.read"], expires: "2020-01-01" },
  ]),
};

// `E2E_SKIP_BUILD=1` reuses the last `.next` while iterating on a spec. The
// build must have been made with the stack's settings: NEXT_PUBLIC_* values
// are fixed into the bundle when it is built.
const build = process.env.E2E_SKIP_BUILD ? "" : "pnpm build && ";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/support/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: OPEN.url,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: /phone\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      // The phone's track page is its own route (`/m/[trackId]`); the parity
      // rule says anything a track can do on one surface it can do on both.
      name: "phone",
      testMatch: /phone\.spec\.ts/,
      dependencies: ["desktop"],
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: [
    {
      command: `${build}pnpm exec next start -p ${OPEN.port}`,
      url: `${OPEN.url}/manifest.webmanifest`,
      env: { ...stack, OWNER_EMAIL: "" },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
      stdout: "pipe",
    },
    {
      command: `pnpm exec next start -p ${GATED.port}`,
      url: `${GATED.url}/manifest.webmanifest`,
      env: { ...stack, OWNER_EMAIL },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: "pipe",
    },
  ],
});
