import { parseLeaveRequestHandoff } from "@/lib/leaveRequestHandoff";

// Notification text and links are data, not authority. Only known module paths
// are accepted; target pages and the backend remain responsible for access.
const routes: Record<string, readonly string[]> = {
  channel_invite: ["/channels"],
  mention: ["/channels", "/messages"],
  message: ["/channels", "/messages"],
  task: ["/tasks", "/kanban"],
  file: ["/files"],
  meeting: ["/calendar"],
  reminder: ["/reminders"],
  team: ["/settings"],
  invite_accepted: ["/settings"],
  leave: ["/leave"],
  payroll: ["/payroll"],
};

export function notificationDestination(note: { type?: unknown; link?: unknown }): string | null {
  if (typeof note.type !== "string" || typeof note.link !== "string" || !Object.prototype.hasOwnProperty.call(routes, note.type)) return null;
  if (routes[note.type].includes(note.link)) return note.link;
  if (note.type === "leave" && parseLeaveRequestHandoff(note.link)) return note.link;
  if (note.type === "mention" && /^\/projects\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\?tab=discussion&comment=[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?![\s\S])/.test(note.link)) {
    return note.link;
  }
  if (note.type === "task" && /^\/tasks\?project=[A-Za-z0-9][A-Za-z0-9_-]{0,127}&task=[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?![\s\S])/.test(note.link)) {
    return note.link;
  }
  return null;
}
