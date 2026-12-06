import { describe, expect, it } from "vitest";
import { actionMetric, roleHome } from "./roleHomeModel";

describe("role-aware dashboard starting points", () => {
  it("separates Super Admin access from Admin team operations", () => {
    expect(roleHome("Super Admin").primary.to).toBe("/settings?tab=permissions");
    expect(roleHome("Admin").primary.to).toBe("/settings?tab=team");
    expect(roleHome("Owner").shortcuts.some((action) => action.to === "/billing")).toBe(true);
  });

  it("offers both task review and actionable leave approvals to delivery roles", () => {
    for (const role of ["Manager", "Team Lead"] as const) {
      expect(roleHome(role).primary.to).toBe("/tasks?scope=review");
      expect(roleHome(role).shortcuts.some((action) => action.to === "/leave?tab=approvals")).toBe(true);
    }
  });

  it("gives contributors their own assignments and avoids exposing admin links to clients", () => {
    expect(roleHome("Member").primary.to).toBe("/tasks?scope=mine");
    const client = roleHome("Client");
    expect([client.primary, ...client.shortcuts].map((action) => action.to))
      .toEqual(["/projects", "/messages", "/files", "/calendar"]);
  });

  it("does not turn unavailable counts into zero", () => {
    const mine = roleHome("Member").primary;
    expect(actionMetric(mine, {})).toBeNull();
    expect(actionMetric(mine, { myWork: null })).toBeNull();
    expect(actionMetric(mine, { myWork: 0 })).toBe(0);
  });
});

