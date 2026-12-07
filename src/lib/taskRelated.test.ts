import { describe, expect, it } from "vitest";
import { eligibleRelationTasks, parseRelated, relatedTasks, relationKey, setTaskRelationship } from "./taskRelated";

const first = { id: "a", title: "First", workspace_id: "workspace", project_id: "project" };
const second = { ...first, id: "b", title: "Second", workspace_id: null };
const eligible = eligibleRelationTasks([first, second,
  { ...first, id: "archived", is_archived: true }, { ...first, id: "private", is_private: true },
  { ...first, id: "private-v2", visibility: "private" }, { ...first, id: "other", project_id: "other-project" },
  { ...first, id: "foreign", workspace_id: "other-workspace" }], "workspace", "project");

describe("local related task links", () => {
  it("filters strict project eligibility and isolates workspace/project storage", () => {
    expect([...eligible.keys()]).toEqual(["a", "b"]);
    expect(relationKey("a:b", "c")).not.toBe(relationKey("a", "b:c"));
  });

  it("links both directions once and unlinks from either direction", () => {
    const firstLink = setTaskRelationship([], "b", "a", eligible, true);
    expect(setTaskRelationship(firstLink, "a", "b", eligible, true)).toEqual([["a", "b"]]);
    expect(relatedTasks(firstLink, "a", eligible)).toEqual([second]);
    expect(relatedTasks(firstLink, "b", eligible)).toEqual([first]);
    expect(setTaskRelationship(firstLink, "a", "b", eligible, false)).toEqual([]);
  });

  it("rejects self-links and suppresses edges to unavailable tasks", () => {
    expect(() => setTaskRelationship([], "a", "a", eligible, true)).toThrow();
    expect(() => setTaskRelationship([], "a", "private", eligible, true)).toThrow();
    expect(relatedTasks([["a", "foreign"], ["a", "private"]], "a", eligible)).toEqual([]);
  });

  it("normalizes duplicate input and refuses to overwrite malformed stored data", () => {
    expect(parseRelated('[["a","b"],["b","a"],["a","a"],null]')).toEqual([["a", "b"]]);
    expect(() => parseRelated("{}")).toThrow();
  });
});
