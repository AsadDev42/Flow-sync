import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertCircle, BarChart2, Calendar as CalendarIcon, ChevronLeft, ChevronRight,
  Clock, Download, FileText, Timer, Users,
} from 'lucide-react';
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { canViewTeamReports } from "@/lib/reports";
import type { DailyLog, TimeEntry } from "@/lib/database.types";
import {
  FULL_DAY_SECONDS,
  dailySeconds,
  dayRange,
  deriveAttendanceStatus,
  downloadCsv,
  entriesToCsv,
  entryElapsedSeconds,
  filterEntriesByRange,
  formatHM,
  formatHMS,
  groupEntriesSeconds,
  localDateKey,
  monthRange,
  sumEntriesSeconds,
  teamSummaryToCsv,
  weekRange,
} from "@/lib/time";

// NOTE (Leave overlay): AttendanceTab loads the selected member's approved
// leave and overlays it as a display-layer status — a weekday covered by
// approved leave shows 'On Leave' instead of absent/short/no-record, EXCEPT
// when the derived status is 'full' (a fully tracked day stays 'full': they
// worked). Weekend and future days are never overridden. The overlay is
// display-only; deriveAttendanceStatus itself is unchanged.

type TabId = 'my-time' | 'attendance' | 'team-reports';
type RangePreset = 'today' | 'week' | 'month' | 'custom';
const RANGE_PRESETS: ReadonlyArray<{ value: RangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom' },
];


type AttendanceStatus = ReturnType<typeof deriveAttendanceStatus>;

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  full: 'Full day',
  short: 'Short day',
  absent: 'Absent',
  weekend: 'Weekend',
  future: 'Upcoming',
  none: 'No record yet',
};

const STATUS_DOT: Record<AttendanceStatus, string> = {
  full: 'bg-primary',
  short: 'bg-muted-foreground',
  absent: 'bg-destructive',
  weekend: 'bg-border',
  future: 'bg-border',
  none: 'bg-border',
};

/** Display-layer status: the derived attendance status plus the approved-
 *  leave overlay variant. 'leave' uses the accent-foreground token — distinct
 *  from full (bg-primary), short (bg-muted-foreground), absent
 *  (bg-destructive) and the border-toned weekend/future/none states. */
type DisplayStatus = AttendanceStatus | 'leave';

const DISPLAY_STATUS_LABEL: Record<DisplayStatus, string> = {
  ...STATUS_LABEL,
  leave: 'On Leave',
};

const DISPLAY_STATUS_DOT: Record<DisplayStatus, string> = {
  ...STATUS_DOT,
  leave: 'bg-accent-foreground',
};

/** Approved leave request (db.leaveRequests contract), enriched by the data layer. */
interface LeaveRequestRow {
  id: string;
  user_id: string;
  start_date: string; // 'YYYY-MM-DD'
  end_date: string; // 'YYYY-MM-DD'
  half_day_start?: boolean | null;
  half_day_end?: boolean | null;
  days_count: number;
  status: string;
  type_name?: string;
  user_name?: string;
}

/** True when the given day of a leave request is a half day: a half-day flag
 *  on that exact date, or a single-day request with a fractional day count. */
function isHalfDayLeaveOn(request: LeaveRequestRow, dateKey: string): boolean {
  if (dateKey === request.start_date && request.half_day_start) return true;
  if (dateKey === request.end_date && request.half_day_end) return true;
  if (request.start_date === request.end_date && dateKey === request.start_date &&
    typeof request.days_count === 'number' && request.days_count % 1 !== 0) return true;
  return false;
}

function formatDayLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTimeOfDay(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function Reports() {
  const workspace = useWorkspace();
  const [params] = useSearchParams();
  const openToday = params.get('view') === 'today-log';
  const reportKey = JSON.stringify([workspace.activeWorkspace?.id, workspace.userProfile?.id, workspace.userRole, openToday]);
  return <ReportsWorkspace key={reportKey} openToday={openToday} {...workspace} />;
}

function ReportsWorkspace({ activeWorkspace, userProfile, userRole, teamMembers, openToday }: ReturnType<typeof useWorkspace> & { openToday: boolean }) {
  const navigate = useNavigate();
  const myId = userProfile?.id;
  const showTeamReports = canViewTeamReports(userRole);
  const attendanceMembers = showTeamReports ? teamMembers : myId ? [{
    id: myId,
    name: userProfile.name || "You",
    email: userProfile.email,
    role: userRole,
    avatarUrl: userProfile.avatarUrl,
  }] : [];
  const [activeTab, setActiveTab] = useState<TabId>(openToday ? 'attendance' : 'my-time');
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Shared range control (My Time + Team Reports)
  const [preset, setPreset] = useState<RangePreset>('week');
  const [customFrom, setCustomFrom] = useState(() => localDateKey(new Date()));
  const [customTo, setCustomTo] = useState(() => localDateKey(new Date()));

  // Attendance state
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [monthDate, setMonthDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(() => openToday ? localDateKey(new Date()) : null);

  // Team report generation state
  const [reportGenerated, setReportGenerated] = useState(false);

  // Re-render every 30s so open (running) entries keep honest, current totals.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);
  const now = new Date();

  useEffect(() => {
    if (!activeWorkspace || !myId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        // Personal views request only the actor's data. Server-side access
        // control remains responsible for authorizing any backend query.
        const userScope = showTeamReports ? undefined : myId;
        const [entryRows, logRows] = await Promise.all([
          db.timeEntries.list(activeWorkspace.id, userScope),
          db.dailyLogs.list(activeWorkspace.id, userScope),
        ]);
        if (cancelled) return;
        setEntries((entryRows ?? []) as TimeEntry[]);
        setLogs((logRows ?? []) as DailyLog[]);
      } catch (err: any) {
        if (cancelled) return;
        setError(err?.message ?? 'Failed to load report data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeWorkspace, myId, reloadKey, showTeamReports]);

  const range = useMemo((): { from: Date; to: Date } | null => {
    const today = new Date();
    if (preset === 'today') return dayRange(today);
    if (preset === 'month') return monthRange(today);
    if (preset === 'custom') {
      const from = new Date(`${customFrom}T00:00:00`);
      const toDay = new Date(`${customTo}T00:00:00`);
      if (!customFrom || !customTo || Number.isNaN(from.getTime()) || Number.isNaN(toDay.getTime()) || from > toDay) return null;
      const to = new Date(toDay);
      to.setDate(to.getDate() + 1);
      return { from, to };
    }
    return weekRange(today);
  }, [preset, customFrom, customTo]);

  const myEntries = useMemo(
    () => entries.filter((e) => (myId ? e.user_id === myId : false)),
    [entries, myId],
  );
  const myEntriesInRange = useMemo(
    () => range ? filterEntriesByRange(myEntries, range.from, range.to) : [],
    [myEntries, range],
  );
  const teamEntriesInRange = useMemo(
    () => range ? filterEntriesByRange(entries, range.from, range.to) : [],
    [entries, range],
  );

  const changePreset = (p: RangePreset) => {
    setPreset(p);
    setReportGenerated(false);
  };

  const showRange = !!activeWorkspace && !loading && !error && activeTab !== 'attendance';

  return (
    <div className="h-full flex flex-col space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground mb-2">Reports</h1>
          <p className="text-muted-foreground text-lg">{showTeamReports ? "Time tracked, attendance, and team summaries." : "See your own time and attendance."}</p>
        </div>
        <Button onClick={() => navigate('/time-tracker')}>
          <Timer className="w-4 h-4 mr-2" /> Open Time Tracker
        </Button>
      </div>

      <div className="space-y-2.5">
        <div className="flex min-w-0 flex-col items-start gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex max-w-full flex-wrap items-center rounded-lg border border-border bg-card p-1">
            <button onClick={() => setActiveTab('my-time')} aria-pressed={activeTab === 'my-time'} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'my-time' ? 'bg-accent text-accent-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>My Time</button>
            <button onClick={() => setActiveTab('attendance')} aria-pressed={activeTab === 'attendance'} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'attendance' ? 'bg-accent text-accent-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>Attendance</button>
            {showTeamReports && <button onClick={() => setActiveTab('team-reports')} aria-pressed={activeTab === 'team-reports'} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'team-reports' ? 'bg-accent text-accent-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}>Team Reports</button>}
          </div>
          {showRange && (
            <Select value={preset} onValueChange={(value) => {
              const selected = RANGE_PRESETS.find((option) => option.value === value);
              if (selected) changePreset(selected.value);
            }}>
              <SelectTrigger aria-label="Report date range" className="w-full sm:ml-auto sm:w-44">
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                {RANGE_PRESETS.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
        {showRange && preset === 'custom' && (
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:ml-auto sm:w-80">
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="report-custom-from">From</Label>
              <Input
                id="report-custom-from"
                type="date"
                aria-label="Report start date"
                aria-invalid={!range}
                aria-describedby={!range ? "report-range-error" : undefined}
                value={customFrom}
                max={customTo}
                onChange={(event) => { setCustomFrom(event.target.value); setReportGenerated(false); }}
                className="min-w-0"
              />
            </div>
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="report-custom-to">To</Label>
              <Input
                id="report-custom-to"
                type="date"
                aria-label="Report end date"
                aria-invalid={!range}
                aria-describedby={!range ? "report-range-error" : undefined}
                value={customTo}
                min={customFrom}
                onChange={(event) => { setCustomTo(event.target.value); setReportGenerated(false); }}
                className="min-w-0"
              />
            </div>
            {!range && (
              <p id="report-range-error" role="alert" className="col-span-2 text-sm text-red-700 dark:text-red-300">
                {!customFrom || !customTo ? "Enter a start date and an end date." : "End date must be on or after the start date."}
              </p>
            )}
          </div>
        )}
      </div>

      {!activeWorkspace ? (
        <Card className="p-12 text-center">
          <p className="text-muted-foreground">Select a workspace to view reports.</p>
        </Card>
      ) : loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-muted animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-muted animate-pulse" />
        </div>
      ) : error ? (
        <Card className="p-12 text-center">
          <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">Could not load reports</h3>
          <p className="text-sm text-muted-foreground mb-6">{error}</p>
          <Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Retry</Button>
        </Card>
      ) : (
        <>
          {activeTab === 'my-time' && range && (
            <MyTimeTab
              entriesInRange={myEntriesInRange}
              now={now}
              onExport={() => downloadCsv('my-time-report.csv', entriesToCsv(myEntriesInRange, { userName: () => userProfile?.name ?? 'Me' }))}
            />
          )}
          {activeTab === 'attendance' && (
            <AttendanceTab
              workspaceId={activeWorkspace.id}
              teamMembers={attendanceMembers}
              showMemberPicker={showTeamReports}
              entries={entries}
              logs={logs}
              myId={myId}
              selectedMemberId={selectedMemberId}
              onSelectMember={(id) => { setSelectedMemberId(id); setSelectedDayKey(null); }}
              monthDate={monthDate}
              onMonthChange={(d) => { setMonthDate(d); setSelectedDayKey(null); }}
              selectedDayKey={selectedDayKey}
              onSelectDay={setSelectedDayKey}
              now={now}
            />
          )}
          {showTeamReports && activeTab === 'team-reports' && range && (
            <TeamReportsTab
              range={range}
              teamMembers={teamMembers}
              entriesInRange={teamEntriesInRange}
              allEntries={entries}
              logs={logs}
              now={now}
              generated={reportGenerated}
              onGenerate={() => setReportGenerated(true)}
            />
          )}
        </>
      )}
    </div>
  );
}

// ── Shared bits ─────────────────────────────────────────────────────────────

function BreakdownList({ title, rows }: { title: string; rows: Array<{ key: string; seconds: number; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.seconds));
  return (
    <Card className="p-5">
      <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase mb-4">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No time recorded yet.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div key={row.key}>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="font-medium text-foreground truncate">{row.key}</span>
                <span className="text-muted-foreground shrink-0 ml-2">{formatHM(row.seconds)} · {row.count} {row.count === 1 ? 'entry' : 'entries'}</span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${Math.round((row.seconds / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ── My Time ─────────────────────────────────────────────────────────────────

function MyTimeTab({
  entriesInRange,
  now,
  onExport,
}: {
  entriesInRange: TimeEntry[];
  now: Date;
  onExport: () => void;
}) {
  const totalSeconds = sumEntriesSeconds(entriesInRange, now);
  const byDay = dailySeconds(entriesInRange, now);
  const activeDays = byDay.size;
  const averageSeconds = activeDays > 0 ? Math.floor(totalSeconds / activeDays) : 0;

  const byProject = groupEntriesSeconds(entriesInRange, (e) => e.project_name ?? 'No project', now);
  const byTask = groupEntriesSeconds(entriesInRange, (e) => e.task_title ?? 'No task', now);

  const perDayRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entriesInRange) {
      const key = localDateKey(new Date(e.start_time));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...byDay.entries()]
      .map(([dateKey, seconds]) => ({ dateKey, seconds, count: counts.get(dateKey) ?? 0 }))
      .sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriesInRange, now]);

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button variant="outline" onClick={onExport} disabled={entriesInRange.length === 0}>
          <Download className="w-4 h-4 mr-2" /> Export CSV
        </Button>
      </div>

      {entriesInRange.length === 0 ? (
        <Card className="p-12 text-center">
          <Clock className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-semibold text-foreground mb-2">No entries in this date range</h3>
          <p className="text-sm text-muted-foreground">Try different dates, or open Time Tracker to record time.</p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
            <Card className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><Clock className="w-5 h-5" /></div>
                <p className="text-sm text-muted-foreground">Total tracked</p>
              </div>
              <p className="text-2xl font-bold text-foreground">{formatHM(totalSeconds)}</p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center"><CalendarIcon className="w-5 h-5" /></div>
                <p className="text-sm text-muted-foreground">Active days</p>
              </div>
              <p className="text-2xl font-bold text-foreground">{activeDays}</p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center"><FileText className="w-5 h-5" /></div>
                <p className="text-sm text-muted-foreground">Entries</p>
              </div>
              <p className="text-2xl font-bold text-foreground">{entriesInRange.length}</p>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center"><BarChart2 className="w-5 h-5" /></div>
                <p className="text-sm text-muted-foreground">Average per active day</p>
              </div>
              <p className="text-2xl font-bold text-foreground">{formatHM(averageSeconds)}</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <BreakdownList title="By Project" rows={byProject} />
            <BreakdownList title="By Task" rows={byTask} />
          </div>

          <Card className="p-5">
            <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase mb-4">Per Day</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Entries</th>
                    <th className="py-2 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {perDayRows.map((row) => (
                    <tr key={row.dateKey} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4 text-foreground">{formatDayLabel(row.dateKey)}</td>
                      <td className="py-2 pr-4 text-muted-foreground">{row.count}</td>
                      <td className="py-2 font-medium text-foreground">{formatHM(row.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase mb-4">Entries</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Start – End</th>
                    <th className="py-2 pr-4 font-medium">Project</th>
                    <th className="py-2 pr-4 font-medium">Task</th>
                    <th className="py-2 pr-4 font-medium">Description</th>
                    <th className="py-2 font-medium">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {entriesInRange.map((entry) => (
                    <tr key={entry.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4 text-foreground whitespace-nowrap">{formatDayLabel(localDateKey(new Date(entry.start_time)))}</td>
                      <td className="py-2 pr-4 text-muted-foreground whitespace-nowrap">
                        {formatTimeOfDay(entry.start_time)} – {entry.end_time ? formatTimeOfDay(entry.end_time) : 'Running'}
                      </td>
                      <td className="py-2 pr-4 text-foreground">{entry.project_name ?? 'No project'}</td>
                      <td className="py-2 pr-4 text-foreground">{entry.task_title ?? 'No task'}</td>
                      <td className="py-2 pr-4 text-muted-foreground">{entry.description ?? '—'}</td>
                      <td className="py-2 font-medium text-foreground whitespace-nowrap">{formatHMS(entryElapsedSeconds(entry, now))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

// ── Attendance ──────────────────────────────────────────────────────────────

function AttendanceTab({
  workspaceId,
  teamMembers,
  showMemberPicker,
  entries,
  logs,
  myId,
  selectedMemberId,
  onSelectMember,
  monthDate,
  onMonthChange,
  selectedDayKey,
  onSelectDay,
  now,
}: {
  workspaceId: string;
  teamMembers: Array<{ id: string; name: string; email: string; role: string; avatarUrl?: string; status?: string }>;
  showMemberPicker: boolean;
  entries: TimeEntry[];
  logs: DailyLog[];
  myId?: string;
  selectedMemberId: string | null;
  onSelectMember: (id: string) => void;
  monthDate: Date;
  onMonthChange: (d: Date) => void;
  selectedDayKey: string | null;
  onSelectDay: (key: string | null) => void;
  now: Date;
}) {
  const selectedMember =
    teamMembers.find((m) => m.id === selectedMemberId) ??
    teamMembers.find((m) => m.id === myId) ??
    teamMembers[0];

  const [memberSearch, setMemberSearch] = useState('');
  const [memberLimit, setMemberLimit] = useState(30);
  const matchingMembers = teamMembers.filter((m) => m.name.toLocaleLowerCase().includes(memberSearch.trim().toLocaleLowerCase()));
  const orderedMembers = !memberSearch.trim() && selectedMember
    ? [selectedMember, ...matchingMembers.filter((member) => member.id !== selectedMember.id)]
    : matchingMembers;

  const memberEntries = useMemo(
    () => (selectedMember ? entries.filter((e) => e.user_id === selectedMember.id) : []),
    [entries, selectedMember],
  );
  const memberLogs = useMemo(
    () => (selectedMember ? logs.filter((l) => l.user_id === selectedMember.id) : []),
    [logs, selectedMember],
  );
  const logByDate = useMemo(() => {
    const map = new Map<string, DailyLog>();
    for (const log of memberLogs) map.set(log.date, log);
    return map;
  }, [memberLogs]);
  const secondsByDay = useMemo(() => dailySeconds(memberEntries, now), [memberEntries, now]);

  // Approved leave for the selected member — reloaded when the member (or
  // workspace) changes. Failure-isolated: on failure the overlay is simply
  // empty and attendance renders exactly as before, with no crash.
  const [memberLeave, setMemberLeave] = useState<LeaveRequestRow[]>([]);
  const selectedMemberIdForLeave = selectedMember?.id;
  useEffect(() => {
    if (!workspaceId || !selectedMemberIdForLeave) {
      setMemberLeave([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const rows = await db.leaveRequests.list(workspaceId, { userId: selectedMemberIdForLeave, status: 'approved' });
        if (!cancelled) setMemberLeave((rows ?? []) as LeaveRequestRow[]);
      } catch (err) {
        console.error('Failed to load approved leave for attendance overlay:', err);
        if (!cancelled) setMemberLeave([]);
      }
    })();
    return () => { cancelled = true; };
  }, [workspaceId, selectedMemberIdForLeave]);

  /** Approved leave covering a date key ('YYYY-MM-DD'), if any. */
  const leaveForDate = (dateKey: string): LeaveRequestRow | undefined =>
    memberLeave.find((r) => r.status === 'approved' && r.start_date <= dateKey && dateKey <= r.end_date);

  /**
   * Display-layer overlay: a weekday covered by approved leave displays
   * 'leave' INSTEAD OF absent/short/none — EXCEPT when the derived status is
   * 'full' (a full tracked day stays 'full': they worked). Weekend and future
   * days are never overridden.
   */
  const displayStatusFor = (dateKey: string, derived: AttendanceStatus): DisplayStatus => {
    if (derived === 'full' || derived === 'weekend' || derived === 'future') return derived;
    return leaveForDate(dateKey) ? 'leave' : derived;
  };

  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-start
  const monthLabel = monthDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const monthKeyPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthStartKey = `${monthKeyPrefix}-01`;
  const monthEndKey = localDateKey(new Date(year, month + 1, 0));
  const monthHasData =
    memberEntries.some((e) => localDateKey(new Date(e.start_time)).startsWith(monthKeyPrefix)) ||
    memberLogs.some((l) => l.date.startsWith(monthKeyPrefix)) ||
    // Approved leave counts as data: a month with leave but no time entries
    // still renders the grid, with the leave days marked On Leave.
    memberLeave.some((l) => l.start_date <= monthEndKey && l.end_date >= monthStartKey);

  const selectedDate = selectedDayKey ? new Date(`${selectedDayKey}T12:00:00`) : null;
  const selectedSeconds = selectedDayKey ? (secondsByDay.get(selectedDayKey) ?? 0) : 0;
  const selectedLog = selectedDayKey ? logByDate.get(selectedDayKey) : undefined;
  const selectedHasLog = !!(selectedLog && (selectedLog.sod_submitted_at || selectedLog.eod_submitted_at));
  const selectedStatus: AttendanceStatus | null = selectedDate
    ? deriveAttendanceStatus({ date: selectedDate, seconds: selectedSeconds, hasLog: selectedHasLog, now })
    : null;
  const selectedLeave = selectedDayKey ? leaveForDate(selectedDayKey) : undefined;
  const selectedDisplayStatus: DisplayStatus | null =
    selectedStatus && selectedDayKey ? displayStatusFor(selectedDayKey, selectedStatus) : null;
  const selectedIsHalfDayLeave = !!(selectedLeave && selectedDayKey && isHalfDayLeaveOn(selectedLeave, selectedDayKey));
  const selectedDayEntries = useMemo(() => {
    if (!selectedDayKey) return [];
    return memberEntries
      .filter((e) => localDateKey(new Date(e.start_time)) === selectedDayKey)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [memberEntries, selectedDayKey]);
  const firstStart = selectedDayEntries[0]?.start_time;
  const lastEntry = selectedDayEntries[selectedDayEntries.length - 1];
  const lastEnd = lastEntry?.end_time;

  const hasSod = !!(selectedLog && (selectedLog.sod_submitted_at || selectedLog.sod_goals || selectedLog.sod_priorities || selectedLog.sod_blockers));
  const hasEod = !!(selectedLog && (selectedLog.eod_submitted_at || selectedLog.eod_completed || selectedLog.eod_pending || selectedLog.eod_challenges));

  if (teamMembers.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
        <h3 className="text-lg font-semibold text-foreground mb-2">No team members yet</h3>
        <p className="text-sm text-muted-foreground">Attendance appears here once team members join the workspace.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row gap-6">
        {showMemberPicker && <div className="w-full lg:w-64 bg-card border border-border rounded-xl p-4 flex flex-col shrink-0">
          <h3 className="font-semibold mb-4 text-foreground">Team Members</h3>
          <Input className="mb-3" aria-label="Find a team member" placeholder="Find a member"
            value={memberSearch} onChange={(e) => { setMemberSearch(e.target.value); setMemberLimit(30); }} />
          <div className="space-y-1 max-h-64 lg:max-h-[32rem] overflow-y-auto">
            {orderedMembers.slice(0, memberLimit).map((member) => (
              <button
                key={member.id}
                onClick={() => onSelectMember(member.id)}
                className={`w-full flex items-center gap-3 p-2 rounded-lg transition-colors text-left ${selectedMember?.id === member.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-foreground'}`}
              >
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0 text-xs font-bold text-foreground">
                  {member.name.substring(0, 2).toUpperCase()}
                </div>
                <div className="truncate">
                  <div className="text-sm font-medium truncate">{member.name}</div>
                  <div className="text-xs text-muted-foreground truncate">{member.role}</div>
                </div>
              </button>
            ))}
            {orderedMembers.length === 0 && <p className="p-2 text-sm text-muted-foreground">No members match.</p>}
            {orderedMembers.length > memberLimit && (
              <Button size="sm" variant="ghost" onClick={() => setMemberLimit((limit) => limit + 30)}>
                Show more ({memberLimit} of {orderedMembers.length})
              </Button>
            )}
          </div>
        </div>}

        <div className="flex-1 space-y-6 min-w-0">
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <h3 className="text-lg font-bold text-foreground">Attendance — {selectedMember?.name}</h3>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onMonthChange(new Date(year, month - 1, 1))} aria-label="Previous month">
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm font-medium text-foreground min-w-[8rem] text-center">{monthLabel}</span>
                <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onMonthChange(new Date(year, month + 1, 1))} aria-label="Next month">
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs font-medium text-muted-foreground mb-4">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" /> Full — {formatHM(FULL_DAY_SECONDS)} or more tracked</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-muted-foreground inline-block" /> Short — checked in / some time tracked</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-destructive inline-block" /> Absent — weekday, no record</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-accent-foreground inline-block" /> On Leave — approved leave</span>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Approved leave overlays attendance — days on approved leave are marked On Leave.</p>
            <p className="text-xs text-muted-foreground mb-6">Today is only final at the end of the day — a partial today is not an absence.</p>

            {!monthHasData ? (
              <div className="border border-dashed border-border rounded-xl p-8 text-center">
                <CalendarIcon className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                <p className="text-sm font-medium text-foreground mb-1">No attendance data for {monthLabel}</p>
                <p className="text-sm text-muted-foreground">No time recorded yet for {selectedMember?.name} in this month.</p>
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1 [container-type:inline-size] sm:gap-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                  <div key={day} className="text-center text-xs font-bold text-muted-foreground pb-2">{day}</div>
                ))}
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} className="aspect-square rounded-lg bg-transparent" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const dayNum = idx + 1;
                  const dateObj = new Date(year, month, dayNum);
                  const dateKey = localDateKey(dateObj);
                  const seconds = secondsByDay.get(dateKey) ?? 0;
                  const log = logByDate.get(dateKey);
                  const hasLog = !!(log && (log.sod_submitted_at || log.eod_submitted_at));
                  const derivedStatus = deriveAttendanceStatus({ date: dateObj, seconds, hasLog, now });
                  const status = displayStatusFor(dateKey, derivedStatus);
                  const isSelected = selectedDayKey === dateKey;
                  const dayLabel = `${formatDayLabel(dateKey)} — ${DISPLAY_STATUS_LABEL[status]}`;
                  return (
                    <button
                      key={dateKey}
                      onClick={() => onSelectDay(dateKey)}
                      title={dayLabel}
                      aria-label={dayLabel}
                      aria-pressed={isSelected}
                      className={`aspect-square min-h-8 min-w-0 rounded-lg flex flex-col items-center justify-center transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isSelected ? 'ring-2 ring-primary bg-card border-border' : status === 'weekend' ? 'bg-muted text-muted-foreground border-transparent' : 'bg-card border-border hover:border-primary/50'}`}
                    >
                      <span className="font-medium text-sm">{dayNum}</span>
                      <span className={`w-2 h-2 rounded-full mt-1 ${DISPLAY_STATUS_DOT[status]}`} />
                      {(status === 'full' || status === 'short' || status === 'absent') && (
                        <span className="mt-0.5 hidden text-[10px] text-muted-foreground [@container_(min-width:340px)]:inline">{DISPLAY_STATUS_LABEL[status].split(' ')[0]}</span>
                      )}
                      {status === 'leave' && (
                        <span className="mt-0.5 hidden text-[10px] text-muted-foreground [@container_(min-width:340px)]:inline">Leave</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {selectedDate && selectedDisplayStatus && (
            <Card className="p-6">
              <h3 className="text-lg font-bold text-foreground mb-4">Details for {formatDayLabel(selectedDayKey!)}</h3>
              {selectedLeave && (
                <div className="flex flex-wrap items-center gap-2 p-3 bg-accent text-accent-foreground rounded-lg mb-6">
                  <CalendarIcon className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-medium">On Leave — {selectedLeave.type_name ?? 'Leave'}</span>
                  <span className="text-sm">
                    {formatDayLabel(selectedLeave.start_date)} – {formatDayLabel(selectedLeave.end_date)}
                  </span>
                  {selectedIsHalfDayLeave && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-background/60">Half day</span>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex justify-between items-center p-3 bg-muted rounded-lg">
                    <span className="text-muted-foreground text-sm">Status</span>
                    <span className="font-medium text-foreground flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${DISPLAY_STATUS_DOT[selectedDisplayStatus]}`} />
                      {DISPLAY_STATUS_LABEL[selectedDisplayStatus]}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-muted rounded-lg">
                    <span className="text-muted-foreground text-sm">Total tracked</span>
                    <span className="font-medium text-foreground">{selectedDayEntries.length > 0 ? formatHM(selectedSeconds) : 'No time recorded yet'}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-muted rounded-lg">
                    <span className="text-muted-foreground text-sm">First entry started</span>
                    <span className="font-medium text-foreground">{firstStart ? formatTimeOfDay(firstStart) : '—'}</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-muted rounded-lg">
                    <span className="text-muted-foreground text-sm">Last entry ended</span>
                    <span className="font-medium text-foreground">{lastEntry ? (lastEnd ? formatTimeOfDay(lastEnd) : 'Still running') : '—'}</span>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground mb-2">Start of Day (SOD)</h4>
                    {hasSod ? (
                      <div className="p-3 bg-muted rounded-lg text-sm space-y-2">
                        {selectedLog?.sod_goals && <p><span className="font-medium text-foreground">Goals: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.sod_goals}</span></p>}
                        {selectedLog?.sod_priorities && <p><span className="font-medium text-foreground">Priorities: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.sod_priorities}</span></p>}
                        {selectedLog?.sod_blockers && <p><span className="font-medium text-foreground">Blockers: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.sod_blockers}</span></p>}
                      </div>
                    ) : (
                      <p className="p-3 bg-muted rounded-lg text-sm text-muted-foreground">No start-of-day submitted</p>
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground mb-2">End of Day (EOD)</h4>
                    {hasEod ? (
                      <div className="p-3 bg-muted rounded-lg text-sm space-y-2">
                        {selectedLog?.eod_completed && <p><span className="font-medium text-foreground">Completed: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.eod_completed}</span></p>}
                        {selectedLog?.eod_pending && <p><span className="font-medium text-foreground">Pending: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.eod_pending}</span></p>}
                        {selectedLog?.eod_challenges && <p><span className="font-medium text-foreground">Challenges: </span><span className="text-muted-foreground whitespace-pre-wrap">{selectedLog.eod_challenges}</span></p>}
                      </div>
                    ) : (
                      <p className="p-3 bg-muted rounded-lg text-sm text-muted-foreground">No end-of-day submitted</p>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Team Reports ────────────────────────────────────────────────────────────

function TeamReportsTab({
  range,
  teamMembers,
  entriesInRange,
  allEntries,
  logs,
  now,
  generated,
  onGenerate,
}: {
  range: { from: Date; to: Date };
  teamMembers: Array<{ id: string; name: string; email: string; role: string; avatarUrl?: string; status?: string }>;
  entriesInRange: TimeEntry[];
  allEntries: TimeEntry[];
  logs: DailyLog[];
  now: Date;
  generated: boolean;
  onGenerate: () => void;
}) {
  const [memberQuery, setMemberQuery] = useState('');
  const [memberLimit, setMemberLimit] = useState(30);
  const memberRows = useMemo(() => {
    if (!generated) return [];
    const fromKey = localDateKey(range.from);
    const toKey = localDateKey(range.to);
    const entriesByUser = new Map<string, TimeEntry[]>();
    const logDatesByUser = new Map<string, Set<string>>();
    for (const entry of entriesInRange) {
      const existing = entriesByUser.get(entry.user_id);
      if (existing) existing.push(entry);
      else entriesByUser.set(entry.user_id, [entry]);
    }
    for (const log of logs) {
      if (!(log.sod_submitted_at || log.eod_submitted_at) || log.date < fromKey || log.date >= toKey) continue;
      const dates = logDatesByUser.get(log.user_id);
      if (dates) dates.add(log.date);
      else logDatesByUser.set(log.user_id, new Set([log.date]));
    }
    return teamMembers
      .map((member) => {
        const memberEntries = entriesByUser.get(member.id) ?? [];
        const seconds = sumEntriesSeconds(memberEntries, now);
        const presentDates = logDatesByUser.get(member.id) ?? new Set<string>();
        for (const [dateKey, secs] of dailySeconds(memberEntries, now).entries()) {
          if (secs > 0) presentDates.add(dateKey);
        }
        return {
          id: member.id,
          name: member.name,
          daysPresent: presentDates.size,
          entries: memberEntries.length,
          seconds,
        };
      })
      .sort((a, b) => b.seconds - a.seconds);
  }, [teamMembers, entriesInRange, logs, range, now, generated]);
  const matchingRows = memberRows.filter((row) => row.name.toLocaleLowerCase().includes(memberQuery.trim().toLocaleLowerCase()));

  const projectRows = useMemo(
    () => groupEntriesSeconds(entriesInRange, (e) => e.project_name ?? 'No project', now),
    [entriesInRange, now],
  );

  const teamTotalSeconds = useMemo(() => sumEntriesSeconds(entriesInRange, now), [entriesInRange, now]);
  const activeMembers = memberRows.filter((r) => r.daysPresent > 0 || r.seconds > 0).length;

  if (allEntries.length === 0 && logs.length === 0) {
    return (
      <div className="space-y-6">
        <Card className="p-12 text-center">
          <BarChart2 className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-semibold text-foreground mb-2">No team time recorded yet</h3>
          <p className="text-sm text-muted-foreground">Once team members track time, team reports will be available here.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button onClick={onGenerate}>
            <BarChart2 className="w-4 h-4 mr-2" /> Generate Report
          </Button>
          <Button
            variant="outline"
            disabled={!generated}
            onClick={() => downloadCsv('team-time-report.csv', teamSummaryToCsv(memberRows.map((r) => ({ name: r.name, daysPresent: r.daysPresent, entries: r.entries, seconds: r.seconds }))))}
          >
            <Download className="w-4 h-4 mr-2" /> Download CSV
          </Button>
        </div>
      </div>

      {!generated ? (
        <Card className="p-12 text-center">
          <BarChart2 className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-semibold text-foreground mb-2">Choose a range and generate the report</h3>
          <p className="text-sm text-muted-foreground">Pick a date range above, then select Generate Report to see team totals and download the CSV.</p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5">
              <p className="text-sm text-muted-foreground mb-1">Team total</p>
              <p className="text-2xl font-bold text-foreground">{formatHM(teamTotalSeconds)}</p>
            </Card>
            <Card className="p-5">
              <p className="text-sm text-muted-foreground mb-1">Active members</p>
              <p className="text-2xl font-bold text-foreground">{activeMembers}</p>
            </Card>
            <Card className="p-5">
              <p className="text-sm text-muted-foreground mb-1">Entries</p>
              <p className="text-2xl font-bold text-foreground">{entriesInRange.length}</p>
            </Card>
          </div>

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase">By Member</h3>
              <Input className="sm:max-w-56" aria-label="Find member in report" placeholder="Find a member"
                value={memberQuery} onChange={(e) => { setMemberQuery(e.target.value); setMemberLimit(30); }} />
            </div>
            {matchingRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No team members found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Member</th>
                      <th className="py-2 pr-4 font-medium">Days present</th>
                      <th className="py-2 pr-4 font-medium">Entries</th>
                      <th className="py-2 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchingRows.slice(0, memberLimit).map((row) => (
                      <tr key={row.id} className="border-b border-border last:border-0">
                        <td className="py-2 pr-4 font-medium text-foreground">{row.name}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{row.daysPresent}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{row.entries}</td>
                        <td className="py-2 font-medium text-foreground">{formatHM(row.seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {matchingRows.length > memberLimit && (
              <Button className="mt-3" variant="outline" size="sm" onClick={() => setMemberLimit((limit) => limit + 30)}>
                Show more ({memberLimit} of {matchingRows.length})
              </Button>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-bold tracking-wider text-muted-foreground uppercase mb-4">By Project</h3>
            {projectRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No time recorded in this range yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Project</th>
                      <th className="py-2 pr-4 font-medium">Entries</th>
                      <th className="py-2 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projectRows.map((row) => (
                      <tr key={row.key} className="border-b border-border last:border-0">
                        <td className="py-2 pr-4 font-medium text-foreground">{row.key}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{row.count}</td>
                        <td className="py-2 font-medium text-foreground">{formatHM(row.seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
