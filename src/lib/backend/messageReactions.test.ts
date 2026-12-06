import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../db";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { summarizeReactions } from "@/components/chat/reactions";

const workspaceId = "ws_flowsync_main";
const userId = DEMO_USER.id;
const otherId = "usr_sarah_02";

async function setup(kind: "channel" | "private" | "direct") {
  const channel = await db.channels.create({ workspace_id: workspaceId, name: "Scoped reaction", is_private: kind === "private", is_direct: kind === "direct" });
  const message = await db.messages.create({ workspace_id: workspaceId, channel_id: channel.id, user_id: otherId, content: "Check this" });
  return { workspaceId, channelId: channel.id, messageId: message.id, userId, emoji: "👍", enabled: true };
}

beforeEach(() => localStorage.clear());

describe("demo message reactions", () => {
  it("loads the relation, counts users once, and preserves other users on remove", async () => {
    const scope = await setup("channel");
    const first = await db.messages.setReaction(scope);
    expect(await db.messages.setReaction(scope)).toMatchObject({ id: first.id, emoji: scope.emoji, user_id: userId });
    await new LocalQueryBuilder("message_reactions").insert([
      { message_id: scope.messageId, user_id: otherId, emoji: scope.emoji },
      { message_id: scope.messageId, user_id: otherId, emoji: scope.emoji },
    ]);
    const [message] = await db.messages.list(scope.channelId);
    expect(message.message_reactions).toHaveLength(3);
    expect(summarizeReactions(message.message_reactions, userId)).toEqual([{ emoji: scope.emoji, count: 2, selected: true }]);
    await db.messages.setReaction({ ...scope, enabled: false });
    const [updated] = await db.messages.list(scope.channelId);
    expect(summarizeReactions(updated.message_reactions, userId)).toEqual([{ emoji: scope.emoji, count: 1, selected: false }]);
  });

  it.each(["private", "direct"] as const)("requires explicit membership in %s conversations", async (kind) => {
    const scope = await setup(kind);
    await expect(db.messages.setReaction(scope)).rejects.toThrow("unavailable");
    await db.channels.addMember(scope.channelId, userId);
    await expect(db.messages.setReaction(scope)).resolves.toMatchObject({ user_id: userId, workspace_id: workspaceId });
  });

  it("does not apply to a mismatched actor, message or workspace", async () => {
    const scope = await setup("channel");
    await expect(db.messages.setReaction({ ...scope, userId: otherId })).rejects.toThrow("Sign in");
    await expect(db.messages.setReaction({ ...scope, workspaceId: "another-workspace" })).rejects.toThrow("unavailable");
    await expect(db.messages.setReaction({ ...scope, messageId: "another-message" })).rejects.toThrow("unavailable");
    const [message] = await db.messages.list(scope.channelId);
    expect(message.message_reactions).toEqual([]);
  });
});

it("hydrates demo DM display names without listing DMs outside my membership", async () => {
  const mine = await setup("direct");
  const other = await setup("direct");
  await db.channels.addMember(mine.channelId, userId);
  await db.channels.addMember(mine.channelId, otherId);
  await db.channels.addMember(other.channelId, otherId);
  const dms = await db.channels.listDirect(workspaceId);
  expect(dms.map((channel) => channel.id)).toEqual([mine.channelId]);
  expect(dms[0].channel_members).toContainEqual({
    user_id: otherId,
    profiles: expect.objectContaining({ name: expect.stringContaining("Sarah") }),
  });
  expect(dms[0].channel_members[0].profiles).not.toHaveProperty("email");
});
