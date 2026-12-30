import { afterEach, describe, expect, it, vi } from "vitest";
// The class the router throws when the server does not know an action by the
// id the page sent. It has no public constructor to import; if Next moves
// this file, this test is the one that should say so.
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import {
  STALE_PAGE_MESSAGE,
  UNEXPLAINED_FAILURE_MESSAGE,
  actionErrorMessage,
  isStalePageError,
} from "@/lib/action-errors";

const stale = () =>
  new UnrecognizedActionError(
    'Server Action "40f00" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
  );

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isStalePageError", () => {
  it("knows the error a page from an older build gets", () => {
    expect(isStalePageError(stale())).toBe(true);
  });

  it("is not fooled by an ordinary error, or by something that is not one", () => {
    expect(isStalePageError(new Error("was not found on the server"))).toBe(false);
    expect(isStalePageError(null)).toBe(false);
    expect(isStalePageError("Server Action")).toBe(false);
  });
});

describe("actionErrorMessage", () => {
  it("never shows the framework's wording for an out-of-date page", () => {
    const message = actionErrorMessage(stale());
    expect(message).toBe(STALE_PAGE_MESSAGE);
    expect(message).not.toMatch(/Server Action|nextjs\.org/);
    expect(message).toMatch(/Reload/);
  });

  it("says the page is out of date even when the caller has its own fallback", () => {
    expect(actionErrorMessage(stale(), "the upload failed.")).toBe(STALE_PAGE_MESSAGE);
  });

  it("passes on a message that was written for the person", () => {
    expect(actionErrorMessage(new Error("That track no longer exists."))).toBe(
      "That track no longer exists.",
    );
  });

  it("falls back when there is nothing to say", () => {
    expect(actionErrorMessage(new Error(""))).toBe(UNEXPLAINED_FAILURE_MESSAGE);
    expect(actionErrorMessage(new Error("   "), "That file could not be read.")).toBe(
      "That file could not be read.",
    );
    expect(actionErrorMessage(undefined)).toBe(UNEXPLAINED_FAILURE_MESSAGE);
    expect(actionErrorMessage("a string, not an Error")).toBe(UNEXPLAINED_FAILURE_MESSAGE);
  });

  // A production build does not send the words a server action threw; what
  // arrives is a stand-in and a `digest`.
  const redacted = () =>
    Object.assign(
      new Error(
        "Minified React error #441; visit https://react.dev/errors/441 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.",
      ),
      { digest: "2317463221" },
    );

  it("does not show a production build's stand-in for a thrown message", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(actionErrorMessage(redacted())).toBe(UNEXPLAINED_FAILURE_MESSAGE);
    expect(actionErrorMessage(redacted(), "That file could not be read.")).toBe(
      "That file could not be read.",
    );
  });

  it("keeps the real message in development, where it does arrive", () => {
    vi.stubEnv("NODE_ENV", "development");
    const error = Object.assign(new Error("That session no longer exists."), {
      digest: "2317463221",
    });
    expect(actionErrorMessage(error)).toBe("That session no longer exists.");
  });

  it("still shows a message thrown in the browser, in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(actionErrorMessage(new Error("That file is not an audio file."))).toBe(
      "That file is not an audio file.",
    );
  });
});
