import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  UPLOAD_REFUSED_MESSAGE,
  isStorageAccessRejection,
  uploadErrorMessage,
} from "@/lib/upload-errors";
import { audioUploadErrorMessage } from "@/lib/audio-upload";
import { MIGRATION_0029_MISSING_MESSAGE } from "@/lib/migration-errors";

// Migration 0045 closed Storage to everyone but the signed-in owner. Before
// it, every bucket policy named `anon` — anyone with the public key in the
// page's JavaScript could list, download, overwrite and delete the studio's
// files. Nothing type-checks a policy, and the way that door reopens is one
// well-meant migration that copies an old `to anon, authenticated` block for
// a new bucket. So this replays every `create policy` / `drop policy` on
// `storage.objects` in order and checks what is left standing.

const ROOT = path.resolve(__dirname, "../../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const SRC = path.join(ROOT, "src");

function stripSqlComments(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

type Policy = {
  name: string;
  command: string;
  roles: string[];
  body: string;
  file: string;
};

/** The policies on `storage.objects` once every migration has run. */
function storagePolicies(): Policy[] {
  const live = new Map<string, Policy>();
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = stripSqlComments(readFileSync(path.join(MIGRATIONS, file), "utf8"));
    for (const raw of sql.split(";")) {
      const statement = raw.trim();
      const dropped =
        /^drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"\s+on\s+storage\.objects/i.exec(
          statement,
        );
      if (dropped) {
        live.delete(dropped[1]);
        continue;
      }
      const created =
        /^create\s+policy\s+"([^"]+)"\s+on\s+storage\.objects\s+for\s+(\w+)\s+to\s+([\w,\s]+?)\s+(using|with\s+check)\b/i.exec(
          statement,
        );
      if (!created) {
        // A policy on storage.objects this cannot read is a policy nobody
        // has checked. Fail loudly rather than skip it.
        expect(
          /create\s+policy[\s\S]*on\s+storage\.objects/i.test(statement),
          `${file}: unreadable storage policy — write it as: create policy "<name>" on storage.objects for <cmd> to <roles> using/with check (…)`,
        ).toBe(false);
        continue;
      }
      live.set(created[1], {
        name: created[1],
        command: created[2].toLowerCase(),
        roles: created[3].split(",").map((r) => r.trim().toLowerCase()),
        body: statement,
        file,
      });
    }
  }
  return [...live.values()];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      return entry === "__tests__" ? [] : sourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

/** Buckets the *browser* writes to — the ones that need an owner policy. */
function browserUploadBuckets(): Set<string> {
  // Bucket constants are declared once each, as `const X_BUCKET = "name"`.
  const constants = new Map<string, string>();
  const files = sourceFiles(SRC).map((file) => ({
    file,
    code: readFileSync(file, "utf8"),
  }));
  for (const { code } of files) {
    for (const m of code.matchAll(/const\s+(\w*BUCKET\w*)\s*=\s*"([\w-]+)"/g)) {
      constants.set(m[1], m[2]);
    }
  }
  const buckets = new Set<string>();
  for (const { file, code } of files) {
    if (!code.includes("getBrowserSupabase")) continue;
    if (file.endsWith(path.join("supabase", "browser.ts"))) continue;
    let found = 0;
    for (const m of code.matchAll(/\.from\(\s*(?:"([\w-]+)"|(\w+))\s*\)/g)) {
      const literal = m[1];
      const viaConstant = m[2] ? constants.get(m[2]) : undefined;
      if (literal) buckets.add(literal);
      else if (viaConstant) buckets.add(viaConstant);
      else continue; // a variable — see the library case below
      found += 1;
    }
    // library-media-fields picks its bucket from a prop; both of the
    // library's buckets reach it.
    if (/\.from\(\s*bucket\s*\)/.test(code)) {
      for (const name of ["LIBRARY_PREVIEW_BUCKET", "LIBRARY_ARTWORK_BUCKET"]) {
        const value = constants.get(name);
        if (value) {
          buckets.add(value);
          found += 1;
        }
      }
    }
    expect(found, `${file}: uses the browser client but no bucket was found`).toBeGreaterThan(0);
  }
  return buckets;
}

describe("Storage policies after every migration", () => {
  const policies = storagePolicies();

  it("leaves policies standing at all", () => {
    expect(policies.length).toBeGreaterThan(0);
  });

  it("grants nothing to the anonymous public", () => {
    const open = policies.filter(
      (p) => p.roles.includes("anon") || p.roles.includes("public"),
    );
    expect(
      open.map((p) => `${p.file}: "${p.name}"`),
      "a storage policy names `anon` — anyone with the page's public key gets it",
    ).toEqual([]);
  });

  it("lets a signed-in account in only through the owner test", () => {
    // `to authenticated` alone is anyone who can create an account.
    const loose = policies.filter(
      (p) =>
        p.roles.includes("authenticated") &&
        !/private\.is_studio_owner\(\)/.test(p.body),
    );
    expect(loose.map((p) => `${p.file}: "${p.name}"`)).toEqual([]);
  });

  it("covers every bucket the browser uploads to, for every operation", () => {
    const buckets = browserUploadBuckets();
    // The five the app has had since 0020. If this list changes, a policy
    // has to change with it — which is the reminder this test exists to give.
    expect([...buckets].sort()).toEqual([
      "library-artwork",
      "library-previews",
      "resource-files",
      "track-audio",
      "track-images",
    ]);
    for (const command of ["select", "insert", "update", "delete"]) {
      const forCommand = policies.filter((p) => p.command === command);
      for (const bucket of buckets) {
        expect(
          forCommand.some((p) => p.body.includes(`'${bucket}'`)),
          `no ${command} policy mentions '${bucket}'`,
        ).toBe(true);
      }
    }
  });

  it("never opens the server-only starter bucket to the browser", () => {
    const mentions = policies.filter((p) =>
      p.body.includes("session-starter-visuals"),
    );
    expect(mentions).toEqual([]);
  });
});

describe("the owner test in 0045", () => {
  const sql = stripSqlComments(
    readFileSync(path.join(MIGRATIONS, "0045_storage_owner_only.sql"), "utf8"),
  );

  it("is not reachable as an API endpoint or by the public", () => {
    expect(sql).toMatch(/create or replace function private\.is_studio_owner\(\)/);
    expect(sql).not.toMatch(/function public\./);
    expect(sql).toMatch(
      /revoke all on function private\.is_studio_owner\(\) from public/,
    );
    expect(sql).toMatch(/revoke all on schema private from public/);
    expect(sql).not.toMatch(/to anon\b/);
  });

  it("pins its search path, as a SECURITY DEFINER function must", () => {
    expect(sql).toMatch(/security definer\s+set search_path = ''/);
  });

  it("names no account: no address and no id is written into the file", () => {
    expect(sql).not.toMatch(/@/);
    expect(sql).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("alters no data", () => {
    expect(sql).not.toMatch(/\b(delete\s+from|truncate|drop\s+table|update\s+storage)\b/i);
  });
});

describe("what a refused upload says", () => {
  // The shapes storage-js hands back: HTTP status in `status`, Storage's own
  // code in `statusCode`.
  const policyRefusal = {
    name: "StorageApiError",
    message: "new row violates row-level security policy",
    status: 400,
    statusCode: "403",
  };

  it("recognises a policy refusal, an expired session and a bare 401", () => {
    expect(isStorageAccessRejection(policyRefusal)).toBe(true);
    expect(isStorageAccessRejection({ message: "jwt expired", status: 400 })).toBe(true);
    expect(isStorageAccessRejection({ error: "Unauthorized", message: "" })).toBe(true);
    expect(isStorageAccessRejection({ message: "nope", status: 401 })).toBe(true);
  });

  it("does not mistake a problem with the file for a problem with who is asking", () => {
    expect(isStorageAccessRejection({ message: "mime type image/tiff is not supported" })).toBe(false);
    expect(isStorageAccessRejection({ message: "The object exceeded the maximum allowed size", status: 413 })).toBe(false);
    expect(isStorageAccessRejection(new Error("Failed to fetch"))).toBe(false);
    expect(isStorageAccessRejection(null)).toBe(false);
  });

  it("says who is refused and what to do, not the database's sentence", () => {
    const message = uploadErrorMessage(policyRefusal);
    expect(message).toBe(UPLOAD_REFUSED_MESSAGE);
    expect(message).not.toMatch(/row-level|policy/i);
    expect(message).toMatch(/sign/i);
  });

  it("passes any other message through, and has a fallback for none", () => {
    expect(uploadErrorMessage(new Error("Failed to fetch"))).toBe("Failed to fetch");
    expect(uploadErrorMessage({})).toBe("Couldn't upload that file.");
    expect(uploadErrorMessage(null, "Couldn't upload that cover.")).toBe(
      "Couldn't upload that cover.",
    );
  });

  it("is what an audio upload says too, without masking the file-specific cases", () => {
    expect(audioUploadErrorMessage(policyRefusal, "audio/wav")).toBe(
      UPLOAD_REFUSED_MESSAGE,
    );
    expect(
      audioUploadErrorMessage({ message: "mime type audio/aiff is not supported" }, "audio/aiff"),
    ).toBe(MIGRATION_0029_MISSING_MESSAGE);
  });

  it("is used by every place the browser uploads from", () => {
    const uploaders = sourceFiles(SRC).filter((file) => {
      const code = readFileSync(file, "utf8");
      return code.includes("getBrowserSupabase()") && /\.upload\(/.test(code);
    });
    expect(uploaders.length).toBeGreaterThanOrEqual(6);
    for (const file of uploaders) {
      const code = readFileSync(file, "utf8");
      expect(
        /uploadErrorMessage|audioUploadErrorMessage/.test(code),
        `${path.relative(ROOT, file)} shows Storage's raw error`,
      ).toBe(true);
    }
  });
});
