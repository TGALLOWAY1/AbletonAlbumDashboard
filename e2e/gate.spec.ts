import { expect, test } from "@playwright/test";
import { settled } from "./support/page";
import {
  EXPIRED_MACHINE_TOKEN,
  GATED,
  MACHINE_TOKEN,
  MACHINE_TOKEN_NAME,
  MACHINE_TOKEN_SCOPES,
  OPEN,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  STRANGER_EMAIL,
  STRANGER_PASSWORD,
} from "./support/servers";
import { ensureTrack } from "./support/stack";

/**
 * Who gets in, against the real thing: the built app with `OWNER_EMAIL` set,
 * real Supabase Auth, real cookies. The unit tests cover the gate's rules
 * with Auth mocked; this is the check that the pieces are actually wired —
 * that the proxy runs on every path, that a signed-out page holds no data,
 * and that a machine token opens the machine routes and nothing else.
 */
const SONG = "Gate Test Song";
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

let trackId = "";

test.beforeAll(async () => {
  trackId = await ensureTrack(SONG);
});

test.describe("with sign-in switched on", () => {
  test.use({ baseURL: GATED.url });

  test("a signed-out visitor is sent to the login page and shown nothing", async ({ page }) => {
    for (const path of ["/", "/tracks", `/tracks/${trackId}`, "/settings", "/analytics"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login(\?next=.*)?$/);
    }
    await page.goto(`/tracks/${trackId}`);
    await expect(page.getByLabel("Email")).toBeVisible();

    // Not hidden: absent. The sidebar prints the current track on every page.
    const html = await page.content();
    expect(html).not.toContain(SONG);
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  test("a signed-out request gets no data from any door", async ({ request }) => {
    // The whole-database export.
    const exported = await request.get("/api/export", { maxRedirects: 0 });
    expect(exported.status()).toBe(307);
    expect(exported.headers().location).toContain("/login");

    // A server action is a POST to its page: refused in words, not redirected.
    const action = await request.post(`/tracks/${trackId}`, {
      headers: { "Next-Action": "0000000000000000000000000000000000000000" },
      data: "[]",
      maxRedirects: 0,
    });
    expect(action.status()).toBe(401);
    expect(await action.text()).toContain("signed out");

    // The router's own data requests.
    const rsc = await request.get(`/tracks/${trackId}?_rsc=abc`, {
      headers: { RSC: "1" },
      maxRedirects: 0,
    });
    expect(rsc.status()).toBe(307);
    expect(await rsc.text()).not.toContain(SONG);
  });

  test("the install assets are served without a session", async ({ request }) => {
    for (const path of ["/manifest.webmanifest", "/icon.png"]) {
      expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
    }
  });

  test("a real account that is not the owner's is turned away", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(STRANGER_EMAIL);
    await page.getByLabel("Password").fill(STRANGER_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    // The same words as a wrong password: which it was is nobody's business.
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That email and password don't match.");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/tracks");
    await expect(page).toHaveURL(/\/login\?next=%2Ftracks$/);
  });

  test("the owner signs in, lands where they were going, and can sign out", async ({ page }) => {
    await page.goto(`/tracks/${trackId}`);
    await expect(page).toHaveURL(/\/login\?next=/);

    await page.getByLabel("Email").fill(OWNER_EMAIL);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That email and password don't match.");

    await page.getByLabel("Password").fill(OWNER_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(new RegExp(`/tracks/${trackId}$`));
    await settled(page);
    await expect(page.getByRole("heading", { level: 1, name: SONG })).toBeVisible();

    // The session opens the pages — and not the routes meant for programs.
    expect((await page.request.get("/api/machine/whoami")).status()).toBe(401);

    await page.goto("/settings");
    await expect(page.getByText(`Signed in as ${OWNER_EMAIL}`)).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/tracks");
    await expect(page).toHaveURL(/\/login\?next=%2Ftracks$/);
  });
});

for (const [label, server] of [
  ["with sign-in switched on", GATED],
  ["with no sign-in at all", OPEN],
] as const) {
  test.describe(`machine routes, ${label}`, () => {
    test.use({ baseURL: server.url });

    test("answer a valid token with what it may do", async ({ request }) => {
      const response = await request.get("/api/machine/whoami", {
        headers: bearer(MACHINE_TOKEN),
      });
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.json()).toEqual({
        name: MACHINE_TOKEN_NAME,
        scopes: [...MACHINE_TOKEN_SCOPES],
        expires: null,
      });
    });

    test("refuse everything else the same way", async ({ request }) => {
      const attempts = {
        "no token": {},
        "a wrong token": bearer(`${MACHINE_TOKEN}x`),
        "an expired token": bearer(EXPIRED_MACHINE_TOKEN),
        "a made-up stamp": { "x-finish-five-machine": "e30.0000" },
      };
      const bodies = new Set<string>();
      for (const [what, headers] of Object.entries(attempts)) {
        const response = await request.get("/api/machine/whoami", { headers, maxRedirects: 0 });
        expect(response.status(), what).toBe(401);
        expect(response.headers()["www-authenticate"], what).toBe("Bearer");
        bodies.add(await response.text());
      }
      expect(bodies.size).toBe(1);

      // A path under the prefix with no route behind it is refused before it is "not found".
      expect((await request.get("/api/machine/nothing-here", { maxRedirects: 0 })).status()).toBe(401);
      expect((await request.post("/api/machine/whoami", { maxRedirects: 0 })).status()).toBe(401);
    });
  });
}

test.describe("a machine token, with sign-in switched on", () => {
  test.use({ baseURL: GATED.url });

  test("opens nothing outside the machine routes", async ({ request }) => {
    const headers = bearer(MACHINE_TOKEN);

    const exported = await request.get("/api/export", { headers, maxRedirects: 0 });
    expect(exported.status()).toBe(307);

    const page = await request.get(`/tracks/${trackId}`, { headers, maxRedirects: 0 });
    expect(page.status()).toBe(307);
    expect(await page.text()).not.toContain(SONG);

    const action = await request.post(`/tracks/${trackId}`, {
      headers: { ...headers, "Next-Action": "0000000000000000000000000000000000000000" },
      data: "[]",
      maxRedirects: 0,
    });
    expect(action.status()).toBe(401);
  });
});
