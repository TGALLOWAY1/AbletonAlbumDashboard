/**
 * The two copies of the app the browser tests run against. Plain constants in
 * their own file so the Playwright config and the specs agree on them without
 * the specs importing the config.
 */
export const OPEN = { port: 3210, url: "http://127.0.0.1:3210" } as const;
export const GATED = { port: 3211, url: "http://127.0.0.1:3211" } as const;

/** Who the gated copy lets in. An account is made for it in the local stack. */
export const OWNER_EMAIL = "owner@finish-five.test";
export const OWNER_PASSWORD = "local-stack-only-owner";

/** A second, real account that is not the owner — the gate is an allowlist of one. */
export const STRANGER_EMAIL = "stranger@finish-five.test";
export const STRANGER_PASSWORD = "local-stack-only-stranger";

/**
 * A machine token both copies accept, and the scopes it carries. The servers
 * are given only its SHA-256 (see `machineTokensEnv` in the Playwright
 * config), which is how a real deployment holds one.
 */
export const MACHINE_TOKEN = "ff5_local-stack-only-machine-token";
export const MACHINE_TOKEN_NAME = "e2e-analyzer";
export const MACHINE_TOKEN_SCOPES = ["tracks.read"] as const;
/** A second token whose end date has passed. */
export const EXPIRED_MACHINE_TOKEN = "ff5_local-stack-only-expired-token";
