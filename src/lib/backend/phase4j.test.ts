import { describe, it, expect, vi, afterEach } from "vitest";
import { db } from "../db";
import { DEMO_USER } from "./localData";
import {
  INTEGRATION_CATALOGUE, catalogueById, effectiveStatus, maskSecret,
  generateSecret, hashSecret, WEBHOOK_EVENTS,
} from "../integrations";

const ME = DEMO_USER.id;
void ME;

let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }

afterEach(() => { vi.unstubAllGlobals(); });

describe("Phase 4j — integration catalogue", () => {
  it("has exactly the 7 providers with honest availability", () => {
    expect(INTEGRATION_CATALOGUE).toHaveLength(7);
    expect(INTEGRATION_CATALOGUE.map((d) => d.id).sort()).toEqual([
      "github", "google_calendar", "google_drive", "resend", "slack", "stripe", "zoom",
    ]);
    expect(catalogueById("stripe")?.availability).toBe("coming_soon");
    for (const id of ["slack", "google_calendar", "google_drive"]) {
      expect(catalogueById(id)?.availability).toBe("requires_live_backend");
      expect(catalogueById(id)?.authType).toBe("oauth");
    }
    for (const id of ["github", "zoom", "resend"]) {
      expect(catalogueById(id)?.availability).toBe("connectable");
    }
  });

  it("GoHighLevel appears NOWHERE in the catalogue", () => {
    const blob = JSON.stringify(INTEGRATION_CATALOGUE).toLowerCase();
    expect(blob).not.toContain("gohighlevel");
    expect(blob).not.toContain("highlevel");
    for (const def of INTEGRATION_CATALOGUE) {
      expect(def.id.toLowerCase()).not.toContain("highlevel");
      expect(def.name.toLowerCase()).not.toContain("highlevel");
    }
  });

  it("exposes the webhook event list", () => {
    expect(WEBHOOK_EVENTS.map((e) => e.id)).toEqual([
      "task.created", "task.completed", "message.sent", "leave.requested",
      "leave.approved", "payroll.finalised", "sop.published",
    ]);
  });
});

describe("Phase 4j — effectiveStatus + secret helpers", () => {
  it("maps stored statuses, with legacy 'active' never surfacing as verified", () => {
    expect(effectiveStatus(null)).toBe("not_connected");
    expect(effectiveStatus(undefined)).toBe("not_connected");
    expect(effectiveStatus({ status: "active" })).toBe("configured");
    expect(effectiveStatus({ status: "verified" })).toBe("verified");
    expect(effectiveStatus({ status: "error" })).toBe("error");
    expect(effectiveStatus({ status: "configured" })).toBe("configured");
    expect(effectiveStatus({})).toBe("configured");
  });

  it("maskSecret never returns the full input for long secrets", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("abc")).not.toBe("abc");
    expect(maskSecret("12345678")).not.toBe("12345678");
    const long = "ghp_1234567890abcdefghij";
    const masked = maskSecret(long);
    expect(masked).not.toBe(long);
    expect(masked).not.toContain("567890abcd");
    expect(masked.length).toBeLessThan(long.length);
  });

  it("generateSecret is prefixed hex of the requested length; hashSecret is SHA-256 hex", async () => {
    const s = generateSecret("whsec_", 32);
    expect(s.startsWith("whsec_")).toBe(true);
    expect(s).toHaveLength(6 + 32);
    expect(s.slice(6)).toMatch(/^[0-9a-f]{32}$/);
    expect(generateSecret("whsec_", 32)).not.toBe(s);
    const hash = await hashSecret(s);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(await hashSecret(s));
    expect(hash).not.toBe(await hashSecret("different"));
  });
});

describe("Phase 4j — integrations repo (local backend)", () => {
  it("connect rejects OAuth and coming-soon providers, and missing required fields", async () => {
    const WS = uniq("ws_int");
    await expect(db.integrations.connect(WS, "slack", {})).rejects.toThrow(/cannot be connected in demo mode/i);
    await expect(db.integrations.connect(WS, "stripe", {})).rejects.toThrow(/Billing phase/);
    await expect(db.integrations.connect(WS, "nope", {})).rejects.toThrow(/Unknown integration/);
    await expect(db.integrations.connect(WS, "github", {})).rejects.toThrow(/access_token/);
    await expect(db.integrations.connect(WS, "github", { access_token: "  " })).rejects.toThrow(/access_token/);
  });

  it("connect stores a configured row; connecting again updates it (no duplicate)", async () => {
    const WS = uniq("ws_int");
    const row = await db.integrations.connect(WS, "github", { access_token: "ghp_first" });
    expect(row.status).toBe("configured");
    expect(row.name).toBe("GitHub");
    expect(row.provider).toBe("github");
    expect(row.config.verification).toEqual({ status: "not_run" });
    expect(row.created_by).toBe(ME);

    const again = await db.integrations.connect(WS, "github", { access_token: "ghp_second" });
    expect(again.id).toBe(row.id);
    expect(again.config.access_token).toBe("ghp_second");
    const all = await db.integrations.list(WS);
    expect(all.filter((r) => r.provider === "github")).toHaveLength(1);
  });

  it("updateConfig merges fields and resets verification/status; throws when not connected", async () => {
    const WS = uniq("ws_int");
    await expect(db.integrations.updateConfig(WS, "resend", { from_name: "X" })).rejects.toThrow(/not connected/i);
    await db.integrations.connect(WS, "resend", { api_key: "re_123", from_email: "a@example.com" });
    // Force a verified state, then updateConfig must reset it.
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
    const verified = await db.integrations.verify(WS, "resend");
    expect(verified.status).toBe("verified");
    vi.unstubAllGlobals();
    const updated = await db.integrations.updateConfig(WS, "resend", { from_name: "Flow-sync" });
    expect(updated.status).toBe("configured");
    expect(updated.config.verification.status).toBe("not_run");
    expect(updated.config.api_key).toBe("re_123"); // merged, not replaced
    expect(updated.config.from_name).toBe("Flow-sync");
  });

  it("verify: GitHub 200 → verified with the account login in the detail", async () => {
    const WS = uniq("ws_int");
    await db.integrations.connect(WS, "github", { access_token: "ghp_good" });
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200, json: async () => ({ login: "octocat" }),
    })));
    const row = await db.integrations.verify(WS, "github");
    expect(row.status).toBe("verified");
    expect(row.config.verification.status).toBe("verified");
    expect(row.config.verification.detail).toContain("octocat");
    expect(row.config.verification.checked_at).toBeTruthy();
  });

  it("verify: GitHub 401 → status 'error'", async () => {
    const WS = uniq("ws_int");
    await db.integrations.connect(WS, "github", { access_token: "ghp_bad" });
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false, status: 401, json: async () => ({}),
    })));
    const row = await db.integrations.verify(WS, "github");
    expect(row.status).toBe("error");
    expect(row.config.verification.status).toBe("failed");
    expect(row.config.verification.detail).toContain("401");
  });

  it("verify: network failure → inconclusive, status stays 'configured'", async () => {
    const WS = uniq("ws_int");
    await db.integrations.connect(WS, "github", { access_token: "ghp_x" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    const row = await db.integrations.verify(WS, "github");
    expect(row.status).toBe("configured");
    expect(row.config.verification.status).toBe("inconclusive");
  });

  it("disconnect removes the row; get returns null afterwards", async () => {
    const WS = uniq("ws_int");
    await db.integrations.connect(WS, "zoom", { account_id: "a", client_id: "c", client_secret: "s" });
    expect(await db.integrations.get(WS, "zoom")).not.toBeNull();
    await db.integrations.disconnect(WS, "zoom");
    expect(await db.integrations.get(WS, "zoom")).toBeNull();
  });

  it("emailStatus reflects the resend row", async () => {
    const WS = uniq("ws_int");
    const before = await db.integrations.emailStatus(WS);
    expect(before.state).toBe("not_connected");
    expect(before.record).toBeNull();
    await db.integrations.connect(WS, "resend", { api_key: "re_1", from_email: "hi@example.com" });
    const after = await db.integrations.emailStatus(WS);
    expect(after.state).toBe("configured");
    expect(after.record?.provider).toBe("resend");
  });
});

describe("Phase 4j — webhooks", () => {
  it("createWebhook returns the secret once and stores only its hash", async () => {
    const WS = uniq("ws_hook");
    const { record, signingSecret } = await db.integrations.createWebhook(WS, {
      name: "Deploy hook", url: "https://example.com/hook", events: ["task.created"],
    });
    expect(signingSecret.startsWith("whsec_")).toBe(true);
    expect(record.provider).toBe("webhook");
    expect(record.config.signing_secret_hash).toBe(await hashSecret(signingSecret));
    expect(record.config.signing_secret_hash).not.toBe(signingSecret);
    expect(record.config.signing_secret_prefix).toBe(signingSecret.slice(0, 12));
    expect(JSON.stringify(record.config)).not.toContain(signingSecret);
    expect(JSON.stringify(record)).not.toContain(signingSecret);

    const hooks = await db.integrations.listWebhooks(WS);
    expect(hooks.map((h) => h.id)).toContain(record.id);

    await db.integrations.deleteWebhook(WS, record.id);
    expect(await db.integrations.listWebhooks(WS)).toHaveLength(0);
  });

  it("testWebhook posts a test event and records the outcome", async () => {
    const WS = uniq("ws_hook");
    const { record } = await db.integrations.createWebhook(WS, {
      name: "Hook", url: "https://example.com/ok", events: ["task.created"],
    });
    let postedBody: any = null;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
      postedBody = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({}) };
    }));
    const tested = await db.integrations.testWebhook(WS, record.id);
    expect(postedBody?.type).toBe("flowsync.test");
    expect(tested.status).toBe("verified");
    expect(tested.config.verification.status).toBe("verified");
  });
});

describe("Phase 4j — API keys", () => {
  it("create returns the secret once; only hash + prefix are stored", async () => {
    const WS = uniq("ws_keys");
    const { record, secret } = await db.apiKeys.create(WS, "CI key");
    expect(secret.startsWith("fsk_live_")).toBe(true);
    expect(record.status).toBe("active");
    expect(record.key_hash).toBe(await hashSecret(secret));
    expect(record.key_prefix).toBe(secret.slice(0, 13));
    expect(record.key_prefix.startsWith("fsk_live_")).toBe(true);
    expect(JSON.stringify(record)).not.toContain(secret);
    const listed = await db.apiKeys.list(WS);
    expect(listed.map((k) => k.id)).toContain(record.id);
  });

  it("revoke sets status + revoked_at; revoking again throws", async () => {
    const WS = uniq("ws_keys");
    const { record } = await db.apiKeys.create(WS, "Temp key");
    const revoked = await db.apiKeys.revoke(WS, record.id);
    expect(revoked.status).toBe("revoked");
    expect(revoked.revoked_at).toBeTruthy();
    await expect(db.apiKeys.revoke(WS, record.id)).rejects.toThrow(/already revoked/i);
  });

  it("regenerate revokes the old row and returns a new active key with a different secret", async () => {
    const WS = uniq("ws_keys");
    const first = await db.apiKeys.create(WS, "Main key");
    const regen = await db.apiKeys.regenerate(WS, first.record.id);
    expect(regen.secret).not.toBe(first.secret);
    expect(regen.secret.startsWith("fsk_live_")).toBe(true);
    expect(regen.record.id).not.toBe(first.record.id);
    expect(regen.record.status).toBe("active");
    expect(regen.record.name).toBe("Main key");
    expect(regen.record.key_hash).toBe(await hashSecret(regen.secret));
    const all = await db.apiKeys.list(WS);
    const old = all.find((k) => k.id === first.record.id);
    expect(old?.status).toBe("revoked");
    expect(old?.revoked_at).toBeTruthy();
  });
});
