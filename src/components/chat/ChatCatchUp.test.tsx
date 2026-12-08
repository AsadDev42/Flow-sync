import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatCatchUp } from "./ChatCatchUp";
import { listChatCatchUp } from "@/lib/chatCatchUp";
import { canOpenSavedMessage } from "./openSavedMessage";

vi.mock("@/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({ activeWorkspace: { id: "demo-workspace" }, userProfile: { id: "demo-user" } }),
}));
vi.mock("@/lib/chatCatchUp", () => ({ listChatCatchUp: vi.fn() }));
vi.mock("./openSavedMessage", () => ({ canOpenSavedMessage: vi.fn() }));

const row = { id: "channel-1", kind: "channel" as const, label: "design", unread: 2,
  latestAt: "2026-12-06T08:00:00Z", firstUnreadId: "message-1", href: "/channels?channel=channel-1&msg=message-1" };

afterEach(() => { cleanup(); vi.resetAllMocks(); });

function Location() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}
function setup() {
  render(<MemoryRouter initialEntries={["/dashboard"]}><ChatCatchUp /><Location /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Chat Catch-up" }));
}

describe("Chat Catch-up", () => {
  it("opens the exact first unread only after a scoped confirmation", async () => {
    vi.mocked(listChatCatchUp).mockResolvedValue([row]);
    vi.mocked(canOpenSavedMessage).mockResolvedValue(true);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Direct messages" }));
    expect(await screen.findByText("No unread direct messages.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /^Channels$/ }));
    fireEvent.click(screen.getByRole("button", { name: /#design/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(canOpenSavedMessage).toHaveBeenCalledWith("demo-workspace", "demo-user", "channel", { conversationId: "channel-1", messageId: "message-1" });
    expect(await screen.findByText(row.href, { exact: true })).toBeVisible();
  });

  it("distinguishes a failed load from the empty queue and offers a retry", async () => {
    vi.mocked(listChatCatchUp).mockRejectedValueOnce(new Error("Demo failure")).mockResolvedValueOnce([]);
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You’re caught up in this workspace.")).toBeVisible();
  });

  it("stays in Catch-up when the message is no longer available", async () => {
    vi.mocked(listChatCatchUp).mockResolvedValue([row]);
    vi.mocked(canOpenSavedMessage).mockResolvedValue(false);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: /#design/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(screen.getByRole("dialog", { name: "Chat Catch-up" })).toBeVisible();
  });
});
