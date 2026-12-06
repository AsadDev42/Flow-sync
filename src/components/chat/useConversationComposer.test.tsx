// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useConversationComposer, type ChatAttachment } from "./useConversationComposer";

const a = { workspaceId: "workspace", userId: "sender", conversationId: "A" };
const b = { ...a, conversationId: "B" };
function deferred() {
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
  return { promise, finish, fail };
}
function file(name: string): ChatAttachment { return { name, type: "file", url: "/" + name }; }

describe("conversation composer", () => {
  it("guards double submission synchronously and leaves text and attachment changed while sending", async () => {
    const { result } = renderHook(() => useConversationComposer(a));
    const pending = deferred();
    const persist = vi.fn(() => pending.promise);
    const first = file("submitted.txt"), second = file("next.txt");
    act(() => { result.current.setNewMessage("submitted text"); result.current.setAttachments([first]); });
    let send!: Promise<boolean>;
    let duplicate!: Promise<boolean>;
    act(() => { send = result.current.send(persist); duplicate = result.current.send(persist); });
    await expect(duplicate).resolves.toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith(expect.objectContaining({ newMessage: "submitted text", attachments: [first] }));
    expect(result.current.sending).toBe(true);
    act(() => {
      result.current.setNewMessage("new text");
      result.current.setAttachments([second]);
    });
    await act(async () => { pending.finish(); await expect(send).resolves.toBe(true); });
    expect(result.current.newMessage).toBe("new text");
    expect(result.current.attachments).toEqual([second]);
    expect(result.current.sending).toBe(false);
  });

  it("keeps distinct drafts and in-flight state when moving between conversations or accounts", async () => {
    const { result, rerender } = renderHook(({ scope }) => useConversationComposer(scope), { initialProps: { scope: a } });
    const pending = deferred();
    act(() => result.current.setNewMessage("A message"));
    let send!: Promise<boolean>;
    act(() => { send = result.current.send(() => pending.promise); });
    rerender({ scope: b });
    expect(result.current.sending).toBe(false);
    expect(result.current.newMessage).toBe("");
    act(() => result.current.setNewMessage("B draft"));
    rerender({ scope: { ...b, userId: "someone else" } });
    expect(result.current.newMessage).toBe("");
    rerender({ scope: b });
    await act(async () => { pending.finish(); await send; });
    expect(result.current.newMessage).toBe("B draft");
    rerender({ scope: a });
    expect(result.current.newMessage).toBe("");
  });

  it("preserves the entire failed draft and allows one successful retry", async () => {
    const { result } = renderHook(() => useConversationComposer(a));
    const attachment = file("retry.txt");
    const reply = { id: "message", content: "original" };
    act(() => {
      result.current.setNewMessage("retry text");
      result.current.setReplyingTo(reply);
      result.current.setAttachments([attachment]);
    });
    await act(async () => expect(result.current.send(() => Promise.reject(new Error("offline")))).resolves.toBe(false));
    expect(result.current.newMessage).toBe("retry text");
    expect(result.current.attachments).toEqual([attachment]);
    expect(result.current.replyingTo).toEqual(reply);
    expect(result.current.sendError).toContain("offline");
    expect(result.current.sending).toBe(false);
    await act(async () => expect(result.current.send(() => Promise.resolve())).resolves.toBe(true));
    expect(result.current.newMessage).toBe("");
    expect(result.current.attachments).toEqual([]);
    expect(result.current.replyingTo).toBeNull();
    expect(result.current.sendError).toBeNull();
  });

  it("preserves a later revision and does not allow overlapping media uploads", async () => {
    const { result } = renderHook(() => useConversationComposer(a));
    act(() => { result.current.setEditingMessage({ id: "edit" }); result.current.setNewMessage("first edit"); });
    const pending = deferred();
    let edit!: Promise<boolean>;
    act(() => { edit = result.current.send(() => pending.promise); });
    act(() => result.current.setNewMessage("next edit"));
    const upload = vi.fn(async () => undefined);
    await expect(result.current.send(upload, true)).resolves.toBe(false);
    expect(upload).not.toHaveBeenCalled();
    await act(async () => { pending.finish(); await edit; });
    expect(result.current.editingMessage?.id).toBe("edit");
    expect(result.current.newMessage).toBe("next edit");
    await act(async () => expect(result.current.send(upload, true)).resolves.toBe(true));
    expect(result.current.newMessage).toBe("next edit");
  });
});
