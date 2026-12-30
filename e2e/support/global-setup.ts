import { clearStudio, ensureUser } from "./stack";
import { OWNER_EMAIL, OWNER_PASSWORD, STRANGER_EMAIL, STRANGER_PASSWORD } from "./servers";

/**
 * Before any spec: an empty studio and the two accounts the gate specs sign
 * in with. The owner is created first on purpose — Storage's policies treat
 * the project's oldest account as the owner (migration 0045).
 */
export default async function globalSetup(): Promise<void> {
  await clearStudio();
  await ensureUser(OWNER_EMAIL, OWNER_PASSWORD);
  await ensureUser(STRANGER_EMAIL, STRANGER_PASSWORD);
}
