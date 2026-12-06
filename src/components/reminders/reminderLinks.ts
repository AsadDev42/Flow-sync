/** Paths remain router-relative so both Pages hashes and the normal router work. */
export const reminderPath = (id: string) => `/reminders?${new URLSearchParams({ reminder: id })}`;
export const reminderCalendarPath = (id: string, day: string) =>
  `/calendar?${new URLSearchParams({ date: day, reminder: id })}`;

export function parseCalendarLinkDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(parsed.getTime())) return null;
  const day = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  return day === value ? parsed : null;
}
