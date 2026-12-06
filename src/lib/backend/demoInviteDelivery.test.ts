import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({ mode: "local", pagesDemo: false }));
vi.mock("./index", async importOriginal => ({
  ...(await importOriginal<typeof import("./index")>()),
  get backendMode() { return config.mode; },
}));
vi.mock("../appRouting", async importOriginal => ({
  ...(await importOriginal<typeof import("../appRouting")>()),
  get isPagesDemo() { return config.pagesDemo; },
}));

import { db } from "../db";

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllEnvs());
afterEach(() => vi.unstubAllGlobals());

describe("link-only demo invitations", () => {
  it.each([
    { label: "local backend", mode: "local", pagesDemo: false },
    { label: "Pages demo", mode: "firebase", pagesDemo: true },
  ])("blocks invite delivery through a configured endpoint on $label", async ({ mode, pagesDemo }) => {
    config.mode = mode;
    config.pagesDemo = pagesDemo;
    vi.stubEnv("VITE_FUNCTIONS_BASE_URL", "https://demo-email.invalid");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    const invite = await db.invites.create({
      workspace_id: "sample-workspace", email: "sample@example.invalid", name: "Sample Demo",
      role: "Member", invited_by: "usr_asad_01",
    });
    expect(invite.token).toBeTruthy();
    expect(invite.status).toBe("Pending");
    const refreshed = await db.invites.resend(invite.id);
    expect(refreshed.token).toBe(invite.token);
    expect(refreshed.resend_count).toBe(1);
    expect(fetch).not.toHaveBeenCalled();
  });
});
