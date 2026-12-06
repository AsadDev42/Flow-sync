import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalQueryBuilder } from './local';
import { buildWorkloadDemo, openWorkloadDemo, workloadPresets, workloadSizes, workloadWorkspaceId } from './workloadDemo';

const DB_KEY = 'flowsync_local_db_v1';

describe('opt-in scale demo', () => {
  beforeEach(async () => {
    localStorage.clear();
    await new LocalQueryBuilder('workspaces').select('*');
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(workloadSizes)('builds %i fictional people and self-contained volume', (size) => {
    const rows = buildWorkloadDemo(size);
    const preset = workloadPresets[size];
    expect(rows.profiles).toHaveLength(size);
    expect(rows.workspace_members).toHaveLength(size + 1);
    expect(rows.projects).toHaveLength(preset.projects);
    expect(rows.tasks).toHaveLength(preset.tasks);
    expect(rows.channels).toHaveLength(preset.channels);
    expect(rows.messages).toHaveLength(preset.messages);
    const people = new Set(rows.profiles.map((person) => person.id));
    const projects = new Set(rows.projects.map((project) => project.id));
    const channels = new Set(rows.channels.map((channel) => channel.id));
    expect(rows.profiles.every((person) => person.email.endsWith('@scale-demo.invalid'))).toBe(true);
    expect(rows.tasks.every((task) => projects.has(task.project_id) && people.has(task.assignee_id))).toBe(true);
    expect(rows.messages.every((message) => channels.has(message.channel_id) && people.has(message.user_id))).toBe(true);
    expect(rows.messages.filter((message) => message.channel_id === rows.channels[1].id)).toHaveLength(preset.messages * .3);
  });

  it('does not add records by default, preserves normal scope, and reopens without replacing edits', async () => {
    const before = JSON.parse(localStorage.getItem(DB_KEY)!);
    expect(before.workspaces.map((w: any) => w.id)).not.toContain(workloadWorkspaceId(1000));
    expect(openWorkloadDemo(1000).created).toBe(true);
    const { data: project } = await new LocalQueryBuilder('projects').select('*')
      .eq('workspace_id', workloadWorkspaceId(1000)).eq('name', 'Atlas Launch').single();
    await new LocalQueryBuilder('projects').update({ name: 'Demo-only edit' }).eq('id', project.id);
    const edited = localStorage.getItem(DB_KEY)!;
    expect(openWorkloadDemo(1000).created).toBe(false);
    expect(localStorage.getItem(DB_KEY)).toBe(edited);
    const after = JSON.parse(edited);
    for (const table of Object.keys(before)) {
      expect(after[table].slice(0, before[table].length)).toEqual(before[table]);
    }
  });

  it('keeps headroom for ordinary local edits before attempting a large write', () => {
    localStorage.setItem('existing-origin-data', 'x'.repeat(2_000_000));
    const before = localStorage.getItem(DB_KEY);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    expect(() => openWorkloadDemo(2000)).toThrow('Not enough reserved browser storage');
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(DB_KEY)).toBe(before);
  });

  it('commits only once and leaves previous data intact when storage rejects that write', () => {
    const before = localStorage.getItem(DB_KEY);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Demo quota test', 'QuotaExceededError');
    });
    expect(() => openWorkloadDemo(2000)).toThrow('Demo quota test');
    expect(write).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(DB_KEY)).toBe(before);
    expect(openWorkloadDemo(2000).created).toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
  });
});
