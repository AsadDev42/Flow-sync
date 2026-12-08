import { describe, expect, it } from "vitest";
import { composerMentionTargets } from "./composerMentionTargets";

const alice = { id: "alice", name: "Alice Rivers", status: "Active" };
const bob = { id: "bob", name: "Bob Lake", status: "Active" };
const suspended = { id: "sam", name: "Sam Pond", status: "Suspended" };
const invitation = { id: "eve", name: "Eve Rowan", status: "Active", inviteId: "sample" };

describe("composer mention choices", () => {
  it("excludes the sender and ineligible workspace members", () => {
    expect(composerMentionTargets([alice, bob, suspended, invitation], alice.id)).toEqual([{ id: bob.id, name: bob.name }]);
  });
  it("does not disclose unrelated coworkers in restricted conversations", () => {
    expect(composerMentionTargets([alice, bob], alice.id, new Set([alice.id]))).toEqual([]);
    expect(composerMentionTargets([alice, bob], alice.id, new Set([alice.id, bob.id]))).toEqual([{ id: bob.id, name: bob.name }]);
  });
  it("does not suggest names that the existing backend parser cannot resolve uniquely", () => {
    const secondBob = { id: "bob2", name: "bob lake", status: "Active" };
    const singleName = { id: "plain-bob", name: "Bob", status: "Active" };
    expect(composerMentionTargets([alice, bob, secondBob, singleName], alice.id)).toEqual([]);
  });
});
