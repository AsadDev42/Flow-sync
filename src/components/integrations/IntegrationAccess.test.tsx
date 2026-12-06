import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Integrations from "@/pages/Integrations";

const environment = vi.hoisted(() => ({ backendMode: "local", isPagesDemo: true }));

vi.mock("@/lib/backend", () => ({ get backendMode() { return environment.backendMode; } }));
vi.mock("@/lib/appRouting", () => ({ get isPagesDemo() { return environment.isPagesDemo; } }));
vi.mock("@/components/integrations/McpSnapshotCard", () => ({ default: () => null }));
vi.mock("@/lib/db", () => { throw new Error("Integration catalogue must not import credential-management repositories"); });

beforeEach(() => {
  environment.backendMode = "local";
  environment.isPagesDemo = true;
});

afterEach(() => vi.restoreAllMocks());

function renderCatalogue() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Integrations />
    </MemoryRouter>,
  );
}

describe("Integration catalogue security", () => {
  it("keeps browsing usable without loading credentials, sending checks, or rendering credential actions", () => {
    const request = vi.spyOn(globalThis, "fetch");
    const { container } = renderCatalogue();

    expect(screen.getByRole("complementary", { name: "Demo security" })).toHaveTextContent("preview only");
    expect(screen.getByRole("link", { name: /AI Assistant/ })).toHaveAttribute("href", "/ai");
    expect(screen.getByRole("link", { name: /SOPs & knowledge/ })).toHaveAttribute("href", "/sops");

    expect(screen.getByRole("heading", { name: "Slack" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Provider categories" })).getByRole("button", { name: "Development" }));
    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Slack" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search integrations" }), { target: { value: "not-a-provider" } });
    expect(screen.getByRole("status")).toHaveTextContent("No integrations match this search or category");

    expect(container.querySelectorAll("input")).toHaveLength(1);
    expect(container.querySelector("input[type=password], form, [role=dialog]")).toBeNull();
    expect(screen.queryByRole("button", { name: /connect|verify|test|resend|add webhook|create.*key|regenerate/i })).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("fails closed on a Firebase host until authenticated server operations exist", () => {
    environment.backendMode = "firebase";
    environment.isPagesDemo = false;
    renderCatalogue();

    expect(screen.getByRole("complementary", { name: "Integration access" })).toHaveTextContent("authenticated server-side connection");
    expect(screen.queryByRole("button", { name: /connect|verify|test|add webhook|create.*key/i })).not.toBeInTheDocument();
  });
});
