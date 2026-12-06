import { describe, expect, it } from 'vitest';
import { parseCalendarLinkDate, reminderCalendarPath, reminderPath } from './reminderLinks';

describe('reminder routes', () => {
  it('encodes ids without injecting extra search params', () => {
    const id = 'an/id & date=bad';
    expect(new URL(reminderPath(id), 'https://demo.invalid').searchParams.get('reminder')).toBe(id);
    const params = new URL(reminderCalendarPath(id, '2026-12-06'), 'https://demo.invalid').searchParams;
    expect(params.get('reminder')).toBe(id);
    expect(params.get('date')).toBe('2026-12-06');
  });
  it('preserves a valid date in the browser’s local timezone and rejects rolled dates', () => {
    const value = parseCalendarLinkDate('2024-02-29');
    expect([value?.getFullYear(), value?.getMonth(), value?.getDate()]).toEqual([2024, 1, 29]);
    expect(parseCalendarLinkDate('2026-02-29')).toBeNull();
    expect(parseCalendarLinkDate('2026-06-31')).toBeNull();
    expect(parseCalendarLinkDate('12/06/2026')).toBeNull();
  });
});
