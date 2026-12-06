
import { describe, expect, it } from "vitest";
import { isSopReviewDate, sopReviewStatus } from "./sopReview";

describe("SOP review status", () => {
  const plan = { id: "doc", title: "Checklist", workspace_id: "sample", review_owner_id: "owner",
    review_due_on: "2030-06-11", version: 3, reviewed_version: 3 };
  it("validates calendar dates including leap days", () => {
    for (const good of ["2032-02-29", "2030-06-01"]) expect(isSopReviewDate(good)).toBe(true);
    for (const bad of ["2030-02-29", "2030-6-01", "2030-06-31", "2030-00-01", "2030-13-01"]) expect(isSopReviewDate(bad)).toBe(false);
  });
  it("keeps overdue and due today distinct from a reviewed document", () => {
    expect(sopReviewStatus(plan, "2030-06-09")).toBe("reviewed");
    expect(sopReviewStatus(plan, "2030-06-11")).toBe("due-today");
    expect(sopReviewStatus(plan, "2030-06-12")).toBe("overdue");
  });
  it("treats newly assigned or changed versions as needing review", () => {
    expect(sopReviewStatus({ ...plan, reviewed_version: null }, "2030-06-09")).toBe("needs-review");
    expect(sopReviewStatus({ ...plan, version: 4 }, "2030-06-09")).toBe("needs-review");
    expect(sopReviewStatus({ ...plan, review_owner_id: null }, "2030-06-09")).toBe("not-scheduled");
  });
});
