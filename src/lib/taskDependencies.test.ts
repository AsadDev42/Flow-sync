import { describe, expect, it } from "vitest";
import { dependencyStorageKey, parseTaskDependencies, validateTaskDependency } from "./taskDependencies";

describe("demo task dependencies", () => {
  const A = { taskId: "a", waitsForId: "b" };
  const B = { taskId: "b", waitsForId: "c" };
  const eligible = new Set(["a", "b", "c", "d"]);
  it("persists only valid links with workspace and project isolation", () => {
    expect(dependencyStorageKey("a:b", "c")).not.toBe(dependencyStorageKey("a", "b:c"));
    expect(parseTaskDependencies(JSON.stringify([A, null, { taskId: "a" }]))).toEqual([A]);
  });
  it("permits independent project links and rejects self, missing endpoint and duplicates", () => {
    expect(validateTaskDependency([A], { taskId: "a", waitsForId: "c" }, eligible)).toBeNull();
    expect(validateTaskDependency([A], { taskId: "a", waitsForId: "a" }, eligible)).toMatch(/itself/);
    expect(validateTaskDependency([A], { taskId: "a", waitsForId: "x" }, eligible)).toMatch(/this project/);
    expect(validateTaskDependency([A], A, eligible)).toMatch(/already/);
  });
  it("rejects both reciprocal and transitive cycles", () => {
    expect(validateTaskDependency([A], { taskId: "b", waitsForId: "a" }, eligible)).toMatch(/loop/);
    expect(validateTaskDependency([A, B], { taskId: "c", waitsForId: "a" }, eligible)).toMatch(/loop/);
    expect(validateTaskDependency([A, B], { taskId: "c", waitsForId: "d" }, eligible)).toBeNull();
  });
});
