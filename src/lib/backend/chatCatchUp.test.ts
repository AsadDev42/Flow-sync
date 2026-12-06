import { beforeEach, describe, expect, it } from "vitest";
import { listChatCatchUp } from "../chatCatchUp";
import { db } from "../db";
import { DEMO_USER } from "./localData";
import { LocalQueryBuilder } from "./local";

const workspace = "ws_catchup_unit";
const me = DEMO_USER.id;
const other = "usr_sarah_02";

async function channel(id: string, props: object = {}) {
  await new LocalQueryBuilder("channels").insert({ id, workspace_id: workspace, name: id, is_private: false, is_direct: false, ...props });
  return id;
}
async function member(channel_id: string, props: object = {}) {
  await new LocalQueryBuilder("channel_members").insert({ channel_id, workspace_id: workspace, user_id: me, ...props });
}
async function message(channel_id: string, id: string, minute: number, user_id = other) {
  await new LocalQueryBuilder("messages").insert({ id, content: "Do not copy message bodies into the queue", channel_id,
    user_id, created_at: `2020-12-06T08:${String(minute).padStart(2, "0")}:00.000Z` });
}

describe("browser-demo chat Catch-up queue", () => {
  beforeEach(async () => {
    localStorage.clear();
    await new LocalQueryBuilder("workspace_members").insert({ workspace_id: workspace, user_id: me, status: "Active" });
  });

  it("counts unread messages and links to the first, without returning the message body", async () => {
    const publicChannel = await channel("catchup-public");
    await member(publicChannel, { last_read_at: "2020-12-06T08:02:00.000Z" });
    await message(publicChannel, "already-seen", 1);
    await message(publicChannel, "latest-unread", 6);
    await message(publicChannel, "first-unread", 4);
    await message(publicChannel, "my-own-message", 7, me);
    const direct = await channel("catchup-dm", { is_private: true, is_direct: true });
    await member(direct);
    await member(direct, { user_id: other });
    await message(direct, "direct-first", 8);
    const rows = await listChatCatchUp(workspace, me);
    expect(rows).toMatchObject([
      { id: direct, kind: "dm", label: expect.stringContaining("Sarah"), unread: 1, href: "/messages?chat=catchup-dm&msg=direct-first" },
      { id: publicChannel, kind: "channel", unread: 2, href: "/channels?channel=catchup-public&msg=first-unread" },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Do not copy");
  });

  it("omits inactive or inaccessible conversations using the same known visibility gates", async () => {
    const hidden = [
      await channel("hidden-direct", { is_private: true, is_direct: true }),
      await channel("hidden-private", { is_private: true }),
      await channel("hidden-archived", { is_archived: true }),
      await channel("other-workspace", { workspace_id: "different-workspace" }),
    ];
    await member(hidden[1], { workspace_id: "different-workspace" });
    for (const [index, id] of hidden.entries()) await message(id, `hidden-message-${index}`, 10);
    expect(await listChatCatchUp(workspace, me)).toEqual([]);
    await expect(listChatCatchUp(workspace, other)).rejects.toThrow("Sign in");
    await expect(listChatCatchUp("different-workspace", me)).rejects.toThrow("not available");
  });

  it("checking the queue doesn't mark read; opening via the existing reader does", async () => {
    const id = await channel("catchup-read");
    await message(id, "waiting", 1);
    expect(await listChatCatchUp(workspace, me)).toHaveLength(1);
    expect(await listChatCatchUp(workspace, me)).toHaveLength(1);
    await db.channels.updateLastRead(id);
    expect(await listChatCatchUp(workspace, me)).toEqual([]);
  });
});
