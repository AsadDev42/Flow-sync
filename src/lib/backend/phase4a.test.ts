import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";

/**
 * Phase 4a backend tests (LOCAL demo backend): realtime channels,
 * last-read/unread counts, mention notification generation, the invite
 * lifecycle, and the notifications round-trip — all through src/lib/db.ts
 * where the contract lives, with LocalQueryBuilder used for assertions.
 */

const WS = "ws_flowsync_main";
const ME = DEMO_USER.id; // usr_asad_01
const SARAH = "usr_sarah_02";

async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}

describe("Phase 4a — realtime channels (local bus)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(a) message insert fires INSERT for the matching channel filter only, and removeChannel deregisters", async () => {
    const client = (db as any).client;
    const payloads: any[] = [];
    const channel = client
      .channel("public:messages:channel_id=eq.chan_rt_a")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages", filter: "channel_id=eq.chan_rt_a" },
        (payload: any) => payloads.push(payload)
      )
      .subscribe();

    await new LocalQueryBuilder("messages").insert([
      { channel_id: "chan_rt_a", workspace_id: WS, user_id: SARAH, content: "hello A" },
    ]);
    await new LocalQueryBuilder("messages").insert([
      { channel_id: "chan_rt_b", workspace_id: WS, user_id: SARAH, content: "hello B" },
    ]);

    expect(payloads).toHaveLength(1);
    expect(payloads[0].eventType).toBe("INSERT");
    expect(payloads[0].table).toBe("messages");
    expect(payloads[0].new.content).toBe("hello A");
    expect(payloads[0].old).toBeNull();

    await client.removeChannel(channel);
    await new LocalQueryBuilder("messages").insert([
      { channel_id: "chan_rt_a", workspace_id: WS, user_id: SARAH, content: "after unsubscribe" },
    ]);
    expect(payloads).toHaveLength(1);
  });
});

describe("Phase 4a — last-read + unread counts", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(b) unreadCounts excludes own messages and drops to 0 after updateLastRead", async () => {
    const channel = await db.channels.create({
      workspace_id: WS,
      name: "unread-test",
      is_direct: false,
    });

    await db.messages.create({ channel_id: channel.id, workspace_id: WS, user_id: SARAH, content: "one" });
    await db.messages.create({ channel_id: channel.id, workspace_id: WS, user_id: SARAH, content: "two" });
    await db.messages.create({ channel_id: channel.id, workspace_id: WS, user_id: ME, content: "mine" });

    const before = await db.channels.unreadCounts(WS);
    expect(before[channel.id]).toBe(2);

    await db.channels.updateLastRead(channel.id);

    const after = await db.channels.unreadCounts(WS);
    expect(after[channel.id]).toBe(0);

    // The channel_members row was created with last_read_at + workspace scope.
    const memberRows = await rows("channel_members", "channel_id", channel.id);
    const mine = memberRows.find((r) => r.user_id === ME);
    expect(mine).toBeTruthy();
    expect(mine.last_read_at).toBeTruthy();
    expect(mine.workspace_id).toBe(WS);
  });
});

describe("Phase 4a — mention notification generation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(c) @mention creates a notification for the mentioned user, and none when their pref is 'mute'", async () => {
    const channel = await db.channels.create({
      workspace_id: WS,
      name: "mention-test",
      is_direct: false,
      is_private: false,
    });

    await db.messages.create({
      channel_id: channel.id,
      workspace_id: WS,
      user_id: ME,
      content: "Hey @Sarah Khan, can you review this?",
    });

    let sarahNotifs = (await rows("notifications", "user_id", SARAH)).filter(
      (n) => n.type === "mention"
    );
    expect(sarahNotifs).toHaveLength(1);
    expect(sarahNotifs[0].workspace_id).toBe(WS);
    expect(sarahNotifs[0].link).toBe("/channels");

    // Mute Sarah for this channel, then mention her again.
    await new LocalQueryBuilder("channel_members").insert([
      { channel_id: channel.id, user_id: SARAH, workspace_id: WS, notification_pref: "mute" },
    ]);
    await db.messages.create({
      channel_id: channel.id,
      workspace_id: WS,
      user_id: ME,
      content: "@Sarah please look again",
    });

    sarahNotifs = (await rows("notifications", "user_id", SARAH)).filter(
      (n) => n.type === "mention"
    );
    expect(sarahNotifs).toHaveLength(1);
  });

  it("does not count mention-shaped email/prefix text or send a full-name mention to other people with the same first name", async () => {
    const channel = await db.channels.create({
      workspace_id: WS, name: "exact-mentions", is_direct: false, is_private: false,
    });
    const otherSarah = "sample-sarah-test";
    await new LocalQueryBuilder("profiles").insert({ id: otherSarah, name: "Sarah Iqbal" });
    await new LocalQueryBuilder("workspace_members").insert({ workspace_id: WS, user_id: otherSarah, status: "Active" });
    const send = (content: string) => db.messages.create({ channel_id: channel.id, workspace_id: WS, user_id: ME, content });

    await send("sample@sarah.test and @Sarahson. @Sarah, please review.");
    expect(await rows("notifications", "workspace_id", WS)).toHaveLength(0);
    await send("(@Sarah Khan), please review. Thanks @Sarah Khan!");
    expect(await rows("notifications", "workspace_id", WS)).toMatchObject([{ user_id: SARAH, type: "mention", is_read: false }]);
    await send("Following up with @Sarah Iqbal.");
    expect(await rows("notifications", "workspace_id", WS)).toMatchObject([
      { user_id: SARAH, type: "mention" }, { user_id: otherSarah, type: "mention" },
    ]);
  });

  it("keeps regular DM alerts for false mentions and never double-counts a true mention", async () => {
    const channel = await db.channels.create({
      workspace_id: WS, name: "exact-mentions-dm", is_direct: true, is_private: true,
    });
    await db.channels.addMember(channel.id, ME);
    await db.channels.addMember(channel.id, SARAH);
    const send = (content: string) => db.messages.create({ channel_id: channel.id, workspace_id: WS, user_id: ME, content });
    await send("FYI, @Sarahson.");
    await send("@Sarah Khan, thanks! @Sarah Khan");
    const notifications = await rows("notifications", "user_id", SARAH);
    expect(notifications).toMatchObject([
      { type: "message", is_read: false, link: "/messages", content: "Open Messages to view this update." },
      { type: "mention", is_read: false, link: "/messages", content: "Open Messages to view this update." },
    ]);
  });

  it.each([
    [true, "/messages"],
    [false, "/channels"],
  ])("confines restricted conversation notifications to members and omits previews (direct=%s)", async (isDirect, destination) => {
    const channel = await db.channels.create({
      workspace_id: WS, name: "Restricted sample", is_private: true, is_direct: isDirect,
    });
    const eligible = "usr_ali_03";
    const other = "usr_zain_04";
    await new LocalQueryBuilder("channel_members").insert([
      { channel_id: channel.id, user_id: ME, workspace_id: WS },
      { channel_id: channel.id, user_id: eligible, workspace_id: WS },
      { channel_id: channel.id, user_id: other, workspace_id: "ws_elsewhere", notification_pref: "all" },
    ]);
    await db.messages.create({
      channel_id: channel.id, workspace_id: WS, user_id: ME,
      content: "Sample note for @Ali Raza",
    });
    const inbox = await rows("notifications", "workspace_id", WS);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ type: "mention", user_id: eligible, link: destination });
    expect(inbox[0].content).toBe(isDirect ? "Open Messages to view this update." : "Open Channels to view this update.");
    expect(inbox[0].title).toBe("You were mentioned");
  });

  it("does not generate notifications without a known conversation and authorized sender membership", async () => {
    const channel = await db.channels.create({
      workspace_id: WS, name: "Members only sample", is_private: true, is_direct: false,
    });
    await new LocalQueryBuilder("channel_members").insert([
      { channel_id: channel.id, user_id: SARAH, workspace_id: WS, notification_pref: "all" },
    ]);
    await db.messages.create({
      channel_id: channel.id, workspace_id: WS, user_id: ME, content: "Sample update",
    });
    expect(await rows("notifications", "workspace_id", WS)).toHaveLength(0);
  });
});

describe("Phase 4a — invite lifecycle", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(d) create → getByToken → accept creates membership + notifies the inviter", async () => {
    const invite = await db.invites.create({
      workspace_id: "ws_invite_test",
      email: "newperson@example.com",
      name: "New Person",
      role: "Member",
      invited_by: ME,
    });
    expect(invite.status).toBe("Pending");
    expect(invite.token).toBeTruthy();

    const byToken = await db.invites.getByToken(invite.token);
    expect(byToken?.id).toBe(invite.id);

    await db.invites.accept(invite.token);

    const after = await db.invites.getByToken(invite.token);
    expect(after?.status).toBe("Accepted");
    expect(after?.accepted_by).toBe(ME);

    const members = (await rows("workspace_members", "workspace_id", "ws_invite_test")).filter(
      (m) => m.user_id === ME
    );
    expect(members).toHaveLength(1);
    expect(members[0].status).toBe("Active");

    const inviterNotifs = (await rows("notifications", "user_id", ME)).filter(
      (n) => n.type === "invite_accepted"
    );
    expect(inviterNotifs.length).toBeGreaterThanOrEqual(1);
  });

  it("(d2) decline marks the invite Declined; unknown token resolves null / throws on accept", async () => {
    const invite = await db.invites.create({
      workspace_id: "ws_invite_test",
      email: "second@example.com",
      name: "Second Person",
      role: "Member",
      invited_by: ME,
    });
    await db.invites.decline(invite.token);
    const after = await db.invites.getByToken(invite.token);
    expect(after?.status).toBe("Declined");

    expect(await db.invites.getByToken("no-such-token")).toBeNull();
    await expect(db.invites.accept("no-such-token")).rejects.toThrow();
  });
});

describe("Phase 4a — notifications round-trip", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(e) create → markRead → markAllRead → delete", async () => {
    const first = await db.notifications.create({
      workspace_id: WS,
      user_id: ME,
      type: "message",
      title: "First",
      content: "hello",
      link: "/channels",
    });
    const second = await db.notifications.create({
      workspace_id: WS,
      user_id: ME,
      type: "message",
      title: "Second",
      content: "world",
      link: "/channels",
    });

    const fromAnotherWorkspace = await db.notifications.create({
      workspace_id: "ws_other", user_id: ME, type: "message", title: "Different workspace",
    });
    const forAnotherUser = await db.notifications.create({
      workspace_id: WS, user_id: SARAH, type: "message", title: "Different recipient",
    });
    expect(await db.notifications.markRead(fromAnotherWorkspace.id, WS, ME)).toBeUndefined();
    expect(await db.notifications.markRead(forAnotherUser.id, WS, ME)).toBeUndefined();
    await db.notifications.delete(fromAnotherWorkspace.id, WS, ME);
    await db.notifications.delete(forAnotherUser.id, WS, ME);
    await expect(db.notifications.list(WS, SARAH)).rejects.toThrow("Sign in");
    await db.notifications.markRead(first.id, WS, ME);
    let mine = await rows("notifications", "user_id", ME);
    expect(mine.find((n) => n.id === first.id)?.is_read).toBe(true);
    expect(mine.find((n) => n.id === second.id)?.is_read).toBeFalsy();
    expect(await db.notifications.setRead(fromAnotherWorkspace.id, WS, ME, false)).toBeUndefined();
    expect(await db.notifications.setRead(forAnotherUser.id, WS, ME, false)).toBeUndefined();
    expect((await db.notifications.setRead(first.id, WS, ME, false))?.is_read).toBe(false);
    expect((await db.notifications.list(WS, ME)).find((n) => n.id === first.id)?.is_read).toBe(false);

    await db.notifications.markAllRead(WS, ME);
    mine = await rows("notifications", "user_id", ME);
    expect(mine.filter((n) => n.workspace_id === WS).every((n) => n.is_read)).toBe(true);
    expect(mine.find((n) => n.id === fromAnotherWorkspace.id)?.is_read).toBeFalsy();
    expect((await rows("notifications", "user_id", SARAH)).some((n) => n.id === forAnotherUser.id)).toBe(true);

    await db.notifications.delete(first.id, WS, ME);
    mine = await rows("notifications", "user_id", ME);
    expect(mine.some((n) => n.id === first.id)).toBe(false);
    expect(mine.some((n) => n.id === second.id)).toBe(true);
  });
});

describe("Phase 4a — clients + profiles repos", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("clients create/list round-trip over the clients table", async () => {
    const created = await db.clients.create({ workspace_id: WS, name: "Acme Corp", email: "hi@acme.example" });
    expect(created.id).toBeTruthy();
    const list = await db.clients.list(WS);
    expect(list.some((c: any) => c.id === created.id)).toBe(true);
  });

  it("profiles get + updateStatus round-trip", async () => {
    const profile = await db.profiles.get(SARAH);
    expect(profile?.name).toBe("Sarah Khan");
    await db.profiles.updateStatus(SARAH, "Away");
    const updated = await db.profiles.get(SARAH);
    expect(updated?.status).toBe("Away");
  });

  it("channels.setNotificationPref stores the pref on my member row", async () => {
    const channel = await db.channels.create({ workspace_id: WS, name: "pref-test", is_direct: false });
    await db.channels.setNotificationPref(channel.id, "all");
    const memberRows = await rows("channel_members", "channel_id", channel.id);
    const mine = memberRows.find((r) => r.user_id === ME);
    expect(mine?.notification_pref).toBe("all");
    expect(mine?.workspace_id).toBe(WS);
  });
});
