import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeFlowsyncStore } from '../../../mcp/store';
const state = vi.hoisted(() => ({ client: null as any }));
vi.mock('../backend', () => ({ backendMode: 'local', db: { auth: { getUser: () => state.client.auth.getUser() }, from: (table: string) => state.client.from(table) } }));
import { canViewTeamReports, formatTrackedTime, reportsRepo, timeBounds, workSeconds, type WorkEntry } from '../reports';

const WS = 'ws_flowsync_main';
const date = (time: string) => new Date(`2026-12-06T${time}:00Z`);
const sod = { goals: 'Finish client review', priorities: 'Delivery', blockers: '' };
const eod = { completed: 'Review completed', pending: '', challenges: '' };

describe('persistent report sessions', () => {
  let folder: string;
  beforeEach(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flowsync-reports-')); state.client = new NodeFlowsyncStore(folder); });
  afterEach(() => { if (!path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unexpected test folder'); fs.rmSync(folder, { recursive: true, force: true }); });

  it('tracks only work intervals across pause/resume and keeps SOD/EOD after reload', async () => {
    const session = await reportsRepo.start(WS, sod, date('09:00'));
    await reportsRepo.pause(WS, session.id, false, date('10:00'));
    state.client = new NodeFlowsyncStore(folder);
    expect((await reportsRepo.listMine(WS))[0].session_state).toBe('paused');
    await reportsRepo.resume(WS, session.id, date('10:30'));
    await reportsRepo.pause(WS, session.id, true, date('11:00'));
    await reportsRepo.finish(WS, session.id, eod);
    const rows = await reportsRepo.listMine(WS);
    expect(rows).toHaveLength(2);
    expect(workSeconds(rows, date('00:00'), date('23:59'), date('12:00'))).toBe(5400);
    expect(rows.find(r => r.id === session.id)).toMatchObject({ session_state: 'finished', sod, eod });
    expect(formatTrackedTime(5400)).toBe('01:30:00');
    await expect(reportsRepo.resume(WS, session.id)).rejects.toThrow(/Only paused/);
    await reportsRepo.start(WS, sod, date('12:00'));
  });

  it('requires check-in fields and prevents a second unfinished session or premature finish', async () => {
    await expect(reportsRepo.start(WS, { ...sod, goals: ' ' })).rejects.toThrow(/required/);
    const session = await reportsRepo.start(WS, sod, date('09:00'));
    await expect(reportsRepo.start(WS, sod, date('09:01'))).rejects.toThrow(/existing session/);
    await expect(reportsRepo.finish(WS, session.id, eod)).rejects.toThrow(/Stop the timer/);
    await reportsRepo.pause(WS, session.id, true, date('10:00'));
    await expect(reportsRepo.finish(WS, session.id, { ...eod, completed: ' ' })).rejects.toThrow(/required/);
  });

  it('denies other workspace or employee session access and restricts team reporting', async () => {
    const session = await reportsRepo.start(WS, sod, date('09:00'));
    await expect(reportsRepo.pause('different_ws', session.id)).rejects.toThrow(/not found/);
    await state.client.from('time_entries').insert({ id: 'foreign', workspace_id: WS, user_id: 'other_user', start_time: date('09:00').toISOString(), entry_kind: 'session', session_state: 'running' });
    await expect(reportsRepo.pause(WS, 'foreign')).rejects.toThrow(/not found/);
    expect((await reportsRepo.listMine(WS)).map(r => r.id)).toEqual([session.id]);
    await state.client.from('profiles').update({ role: 'Member' }).eq('id', 'usr_asad_01');
    await expect(reportsRepo.listTeam(WS)).rejects.toThrow(/administrator or manager/);
    expect(canViewTeamReports('Manager')).toBe(true);
    expect(canViewTeamReports('Team Lead')).toBe(false);
  });
});

describe('report interval totals', () => {
  it('clips midnight spans and running intervals to the requested range and ignores invalid dates', () => {
    const rows = [
      { start_time: '2026-12-05T23:30:00Z', end_time: '2026-12-06T00:30:00Z' },
      { start_time: '2026-12-06T11:30:00Z' },
      { start_time: 'invalid', end_time: 'invalid' },
      { start_time: '2026-12-07T10:00:00Z', duration_seconds: 3600 },
    ] as WorkEntry[];
    expect(workSeconds(rows, date('00:00'), date('23:59'), date('12:00'))).toBe(3600);
    const bounds = timeBounds(new Date(2026, 11, 6, 12));
    expect(bounds.week.getDay()).toBe(1);
    expect(bounds.week.getDate()).toBe(30);
    expect(bounds.month.getDate()).toBe(1);
  });
});
