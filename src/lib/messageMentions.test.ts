import { describe, expect, it } from "vitest";
import { resolveMentionedMembers } from "./messageMentions";

describe("textual chat mentions", () => {
  const names = new Map([["sarah-1", "Sarah Khan"], ["sarah-2", "Sarah Iqbal"], ["ana", "Ana García"]]);
  it("resolves a unique first name at a punctuation boundary and Unicode-normalized full name", () => {
    expect(resolveMentionedMembers("Thanks, (@Ana!) @Ana Garci\u0301a.", names)).toEqual(new Set(["ana"]));
  });
  it("does not interpret emails, prefixes, handles with suffixes, or ambiguous first names as mentions", () => {
    expect(resolveMentionedMembers("x@Ana.test @Anabelle @Ana-dev @Sarah", names)).toEqual(new Set());
  });
  it("uses the full name and only one notification per recipient", () => {
    expect(resolveMentionedMembers("@SARAH KHAN @Sarah Khan, @Ana.", names)).toEqual(new Set(["sarah-1", "ana"]));
  });
});
