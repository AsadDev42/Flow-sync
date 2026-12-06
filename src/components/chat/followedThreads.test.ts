import { describe, expect, it } from "vitest";
import { followKey, newReplyCount, newestReply, readThreadFollows, updateThreadFollows } from "./followedThreads";

describe("following channel threads", () => {
  it("keeps follows scoped to workspace, channel and identity", () => {
    expect(followKey("workspace", "channel", "member")).not.toBe(followKey("workspace", "channel", "other-member"));
    expect(followKey("workspace", "channel", "member")).not.toBe(followKey("other-workspace", "channel", "member"));
    expect(followKey("workspace", "channel", "member")).not.toBe(followKey("workspace", "other-channel", "member"));
    expect(followKey("workspace", "channel")).toBe("");
  });
  it("counts only new replies from somebody else, including equal timestamps", () => {
    const time = "2026-12-06T09:00:00Z";
    const first = { id: "a", created_at: time, user_id: "other" };
    const second = { ...first, id: "b" };
    const mine = { ...first, id: "c", user_id: "me" };
    expect(newReplyCount([first, second, mine, { id: "d" }], newestReply([first]), "me")).toBe(1);
    expect(newReplyCount([first, second, mine], newestReply([first, second, mine]), "me")).toBe(0);
  });
  it("persists only IDs and read markers, tolerates corrupt storage, and can unfollow", () => {
    const mark = { time: 123, id: "reply-id" };
    const followed = updateThreadFollows({}, "thread-id", mark)!;
    expect(readThreadFollows(JSON.stringify(Object.entries(followed)))).toEqual({ "thread-id": mark });
    expect(updateThreadFollows(followed, "thread-id", null)).toEqual({});
    expect(readThreadFollows("{{corrupt")).toEqual({});
  });
});
