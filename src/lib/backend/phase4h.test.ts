import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db";
import { DEMO_USER } from "./localData";
import {
  parseSopContent, sopExcerpt, sopReadingMinutes, DEFAULT_SOP_CATEGORIES,
} from "../sopContent";

const ME = DEMO_USER.id;
const OTHER = "usr_sarah_02";
let seq = 0;
function uniq(prefix: string) { seq += 1; return `${prefix}_${Date.now().toString(36)}_${seq}`; }

describe("Phase 4h — SOP content helpers", () => {
  it("parseSopContent: headings, steps, list, merged paragraphs, blank-line separation", () => {
    const content = [
      "# Handbook",
      "Welcome to the team.",
      "Read this first.",
      "",
      "## Steps to onboard",
      "1. Create account",
      "2) Verify email",
      "- Bring ID",
      "* Sign contract",
      "",
      "Closing line one",
      "line two",
    ].join("\n");
    expect(parseSopContent(content)).toEqual([
      { type: "heading", level: 1, text: "Handbook" },
      { type: "paragraph", text: "Welcome to the team. Read this first." },
      { type: "heading", level: 2, text: "Steps to onboard" },
      { type: "steps", items: ["Create account", "Verify email"] },
      { type: "list", items: ["Bring ID", "Sign contract"] },
      { type: "paragraph", text: "Closing line one line two" },
    ]);
  });

  it("parseSopContent: ### is a level-2 heading; • bullets form one list block", () => {
    expect(parseSopContent("### Details\n• one\n• two")).toEqual([
      { type: "heading", level: 2, text: "Details" },
      { type: "list", items: ["one", "two"] },
    ]);
  });

  it("parseSopContent: empty / whitespace / null content → []", () => {
    expect(parseSopContent("")).toEqual([]);
    expect(parseSopContent("   \n \n")).toEqual([]);
    expect(parseSopContent(null)).toEqual([]);
    expect(parseSopContent(undefined)).toEqual([]);
  });

  it("sopExcerpt strips markers, collapses whitespace, truncates with …", () => {
    expect(sopExcerpt("# Title\n1. First step\n- a bullet")).toBe("Title First step a bullet");
    expect(sopExcerpt("")).toBe("");
    expect(sopExcerpt(null)).toBe("");
    const long = "word ".repeat(100).trim(); // 499 chars
    const ex = sopExcerpt(long);
    expect(ex).toHaveLength(161);
    expect(ex.endsWith("…")).toBe(true);
    expect(sopExcerpt("hello world again", 5)).toBe("hello…");
  });

  it("sopReadingMinutes: 0 for empty, ≥1 for short text, rounds up at 200 wpm", () => {
    expect(sopReadingMinutes("")).toBe(0);
    expect(sopReadingMinutes(null)).toBe(0);
    expect(sopReadingMinutes("just a few words")).toBe(1);
    expect(sopReadingMinutes("word ".repeat(201))).toBe(2);
  });

  it("DEFAULT_SOP_CATEGORIES matches the agreed set", () => {
    expect(DEFAULT_SOP_CATEGORIES).toEqual([
      "Company SOPs", "Privacy Policies", "Terms & Conditions",
      "Job Descriptions", "Onboarding Documents",
    ]);
  });
});

describe("Phase 4h — sops repo (local backend)", () => {
  beforeEach(() => { localStorage.clear(); });

  it("create sets version 1 and the default version_note; explicit note is kept", async () => {
    const ws = uniq("ws_sops");
    const doc = await db.sops.create({
      workspace_id: ws, title: "Onboarding SOP", category: "Onboarding Documents",
      content: "# Welcome", created_by: ME,
    });
    expect(doc.version).toBe(1);
    expect(doc.version_note).toBe("Initial version");
    expect(doc.title).toBe("Onboarding SOP");
    expect(doc.profiles?.name).toBe("Asad Farooq");

    const noted = await db.sops.create({
      workspace_id: ws, title: "Privacy Policy", created_by: ME, version_note: "Imported from handbook",
    });
    expect(noted.version).toBe(1);
    expect(noted.version_note).toBe("Imported from handbook");

    await expect(db.sops.create({ workspace_id: ws, title: "   " })).rejects.toThrow("Title is required");
  });

  it("list sorts newest-updated first and enriches the author profile", async () => {
    const ws = uniq("ws_sops_list");
    const older = await db.sops.create({ workspace_id: ws, title: "Older", created_by: ME });
    const newer = await db.sops.create({ workspace_id: ws, title: "Newer", created_by: OTHER });
    // Touching the older doc bumps its updated_at, so it must sort first.
    await db.sops.update(older.id, { content: "revised" });

    const listed = await db.sops.list(ws);
    expect(listed.map((d) => d.id)).toEqual([older.id, newer.id]);
    expect(listed[0].profiles?.name).toBe("Asad Farooq");
    expect(listed[1].profiles?.name).toBe("Sarah Khan");
    expect(await db.sops.list(uniq("ws_empty"))).toEqual([]);
  });

  it("getById returns the enriched doc and null for a missing id", async () => {
    const ws = uniq("ws_sops_get");
    const doc = await db.sops.create({ workspace_id: ws, title: "Refund SOP", created_by: OTHER });
    const got = await db.sops.getById(doc.id);
    expect(got?.id).toBe(doc.id);
    expect(got?.title).toBe("Refund SOP");
    expect(got?.profiles?.name).toBe("Sarah Khan");
    expect((await db.sops.getById(doc.id, ws))?.id).toBe(doc.id);
    expect(await db.sops.getById(doc.id, uniq("ws_other"))).toBeNull();
    expect(await db.sops.getById(doc.id, "")).toBeNull();
    expect(await db.sops.getById("sop_missing_id")).toBeNull();
  });

  it("update increments version 1→2→3, refreshes version_note when provided, keeps it otherwise", async () => {
    const ws = uniq("ws_sops_update");
    const doc = await db.sops.create({ workspace_id: ws, title: "Leave SOP", created_by: ME });

    const v2 = await db.sops.update(doc.id, { content: "v2 body" });
    expect(v2.version).toBe(2);
    expect(v2.version_note).toBe("Initial version"); // not provided → kept
    expect(v2.content).toBe("v2 body");
    expect(v2.updated_at).toBeTruthy();

    const v3 = await db.sops.update(doc.id, { title: "Leave SOP v3", version_note: "Clarified approval chain" });
    expect(v3.version).toBe(3);
    expect(v3.version_note).toBe("Clarified approval chain");
    expect(v3.title).toBe("Leave SOP v3");
    expect(v3.content).toBe("v2 body"); // untouched fields preserved

    await expect(db.sops.update("sop_missing_id", { title: "x" })).rejects.toThrow("SOP not found");
  });

  it("rejects a stale editor and preserves the latest stored SOP", async () => {
    const workspaceId = uniq("ws_sop_stale");
    const doc = await db.sops.create({ workspace_id: workspaceId, title: "Support Playbook", content: "Original" });
    const latest = await db.sops.update(doc.id, { content: "Latest edit" }, { workspaceId, version: 1 });
    expect(latest.version).toBe(2);

    await expect(db.sops.update(doc.id, { content: "Stale draft" }, { workspaceId, version: 1 })).rejects.toThrow("changed while you were editing");
    await expect(db.sops.update(doc.id, { content: "Wrong workspace" }, { workspaceId: uniq("different_ws"), version: 2 })).rejects.toThrow("SOP not found");
    expect(await db.sops.getById(doc.id, workspaceId)).toMatchObject({ version: 2, content: "Latest edit" });
  });

  it("only one local repository write can claim the same starting version", async () => {
    const workspaceId = uniq("ws_sop_overlap");
    const doc = await db.sops.create({ workspace_id: workspaceId, title: "Handoff" });
    const edits = await Promise.allSettled([
      db.sops.update(doc.id, { content: "First draft" }, { workspaceId, version: 1 }),
      db.sops.update(doc.id, { content: "Second draft" }, { workspaceId, version: 1 }),
    ]);
    expect(edits.filter(edit => edit.status === "fulfilled")).toHaveLength(1);
    expect(edits.filter(edit => edit.status === "rejected")).toHaveLength(1);
    const saved = edits.find(edit => edit.status === "fulfilled");
    if (saved?.status !== "fulfilled") throw new Error("Expected a successful edit");
    expect(await db.sops.getById(doc.id, workspaceId)).toMatchObject({ version: 2, content: saved.value.content });
  });

  it("persists the scoped owner and current review without changing document text or visibility", async () => {
    const workspaceId = "ws_flowsync_main";
    const doc = await db.sops.create({ workspace_id: workspaceId, title: "Runbook", content: "Original" });
    await expect(db.sops.saveReview(doc.id, workspaceId, 1, { intent: "review", dueOn: "2999-06-10" }))
      .rejects.toThrow("Only the assigned owner");
    await expect(db.sops.saveReview(doc.id, workspaceId, 1, { intent: "plan", ownerId: "not-a-member", dueOn: "2999-06-10" }))
      .rejects.toThrow("active workspace member");
    await expect(db.sops.saveReview(doc.id, workspaceId, 1, { intent: "plan", ownerId: ME, dueOn: "2999-02-29" }))
      .rejects.toThrow("valid review date");

    await db.sops.saveReview(doc.id, workspaceId, 1, { intent: "plan", ownerId: ME, dueOn: "2999-06-10" });
    expect(await db.sops.getById(doc.id, workspaceId)).toMatchObject({ version: 1, content: "Original", review_owner_id: ME, review_due_on: "2999-06-10" });
    const reviewed = await db.sops.saveReview(doc.id, workspaceId, 1, { intent: "review", dueOn: "2999-07-10" });
    expect(reviewed).toMatchObject({ version: 1, reviewed_version: 1, content: "Original", review_due_on: "2999-07-10" });
    expect(reviewed.is_published).toEqual(doc.is_published);

    await db.sops.update(doc.id, { content: "New content" }, { workspaceId, version: 1 });
    await expect(db.sops.saveReview(doc.id, workspaceId, 1, { intent: "review", dueOn: "2999-07-12" }))
      .rejects.toThrow("SOP changed");
    expect(await db.sops.getById(doc.id, workspaceId)).toMatchObject({ version: 2, reviewed_version: 1 });
  });

  it("delete removes the doc (list and getById confirm)", async () => {
    const ws = uniq("ws_sops_delete");
    const doc = await db.sops.create({ workspace_id: ws, title: "Temp SOP", created_by: ME });
    expect(await db.sops.list(ws)).toHaveLength(1);
    await db.sops.delete(doc.id);
    expect(await db.sops.list(ws)).toHaveLength(0);
    expect(await db.sops.getById(doc.id)).toBeNull();
  });
});
