import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { backendMode } from "@/lib/backend";
import { localDateKey } from "@/lib/time";
import { browserLocalTimesheets } from "@/lib/backend/localTimesheets";
import { lastMonday, PRACTICE_EMPLOYEE, PRACTICE_WORKSPACE, practiceTimesheets } from "@/lib/backend/timesheetPractice";
import { currentTimesheetRevision, timesheetStatus, type TimesheetDecision, type TimesheetEntry, type TimesheetRecord } from "@/lib/timesheets";

type Api = typeof browserLocalTimesheets;
type Preview = Awaited<ReturnType<Api["preview"]>>;
type Load<T> = { loading: true } | { loading: false; value: T } | { loading: false; error: string };
const statusLabel = { submitted: "Waiting for review", approved: "Approved", returned: "Returned for changes" };
const message = (err: unknown) => err instanceof Error ? err.message : "Something went wrong. Try again.";
function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
const trackerDay = (day: string, week: string) => `/time-tracker?${new URLSearchParams({ date: day, week })}`;
function Entries({ entries, total, correctionWeek }: { entries: TimesheetEntry[]; total: number; correctionWeek?: string }) {
  return <div className="space-y-2"><p className="font-medium">{entries.length} {entries.length === 1 ? "entry" : "entries"} · {duration(total)}</p>
    <ul className="divide-y divide-border rounded-lg border border-border">{entries.map(entry =>
      <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 break-words">{entry.description || "Time entry"} <span className="text-muted-foreground">· {entry.day}</span></span>
        <span className="shrink-0 tabular-nums">{duration(entry.seconds)}</span>
        {correctionWeek && <Link className="shrink-0 text-primary underline underline-offset-4"
          to={trackerDay(localDateKey(new Date(entry.startedAt)), correctionWeek)}
          aria-label={`Edit time on ${entry.day}: ${entry.description || "Time entry"}`}>Edit in Time Tracker</Link>}
      </li>
    )}</ul></div>;
}

export default function WeeklyTimesheets() {
  const workspace = useWorkspace();
  const [params, setParams] = useSearchParams();
  const practice = params.get("practice") === "1";
  const previewReviewer = practice && params.get("as") === "reviewer";
  const isReviewer = practice ? previewReviewer : ["Super Admin", "Owner", "Admin", "Manager", "Team Lead"].includes(workspace.userRole);
  const viewReview = practice ? previewReviewer : isReviewer && params.get("view") === "review";
  const workspaceId = practice ? PRACTICE_WORKSPACE : workspace.activeWorkspace?.id;
  const employeeId = practice ? PRACTICE_EMPLOYEE : workspace.userProfile?.id;
  const week = practice ? lastMonday(new Date(), true) : (params.get("week") ?? lastMonday());
  const setWeek = (value: string) => setParams(previous => {
    const next = new URLSearchParams(previous);
    next.set("week", value);
    return next;
  }, { replace: true });

  if (backendMode !== "local") return <main className="space-y-3"><h1 className="text-2xl font-bold">Weekly timesheets</h1>
    <p>Weekly approvals are not connected to hosted storage.</p><Button asChild variant="outline"><Link to="/time-tracker">Open Time Tracker</Link></Button>
  </main>;

  if (workspace.userRole === "Client" && !practice) return <section className="space-y-3">
    <h1 className="text-2xl font-bold">Weekly timesheets</h1><p role="status">Timesheets aren’t available for this role.</p>
    <Button asChild variant="outline"><Link to="/projects">Back to projects</Link></Button>
  </section>;

  return <div className="mx-auto max-w-4xl space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold sm:text-3xl">Weekly timesheets</h1>
        <p className="mt-1 text-sm text-muted-foreground">{practice ? "Fictional walkthrough. Switching roles here does not change your workspace account." : "Submit a fixed copy of your week for your assigned reviewer. This demo saves only in this browser."}</p></div>
      <Button asChild variant="outline"><Link to="/time-tracker">Time Tracker</Link></Button>
    </header>
    {practice ? <div className="flex flex-wrap gap-2" aria-label="Practice role">
      <Button aria-pressed={!previewReviewer} variant={!previewReviewer ? "default" : "outline"} onClick={() => setParams({ practice: "1" })}>Practice as employee</Button>
      <Button aria-pressed={previewReviewer} variant={previewReviewer ? "default" : "outline"} onClick={() => setParams({ practice: "1", as: "reviewer" })}>Practice as reviewer</Button>
      <Button variant="ghost" onClick={() => setParams({})}>Exit walkthrough</Button>
    </div> : <div className="flex flex-wrap gap-2">
      {isReviewer && <div className="flex flex-wrap gap-2" aria-label="Timesheet view">
        <Button aria-pressed={!viewReview} variant={!viewReview ? "default" : "outline"} onClick={() => setParams({})}>My week</Button>
        <Button aria-pressed={viewReview} variant={viewReview ? "default" : "outline"} onClick={() => setParams({ view: "review" })}>Assigned reviews</Button></div>}
      <Button variant="outline" onClick={() => setParams({ practice: "1" })}>Try a fictional walkthrough</Button>
    </div>}
    {!workspaceId || !employeeId ? <p role="status">Choose a workspace to continue.</p> :
      <TimesheetFlow key={JSON.stringify([workspaceId, employeeId, viewReview, practice])}
        workspaceId={workspaceId} employeeId={employeeId} review={viewReview} practice={practice} week={week} onWeek={setWeek}
        members={practice ? [] : workspace.teamMembers} />}
  </div>;
}

function TimesheetFlow({ workspaceId, employeeId, review, practice, members, week, onWeek }: {
  workspaceId: string; employeeId: string; review: boolean; practice: boolean; members: { id: string; name: string }[];
  week: string; onWeek: (value: string) => void;
}) {
  const [note, setNote] = useState("");
  const api = useMemo(() => practice ? practiceTimesheets(review, week, note) : browserLocalTimesheets, [practice, review, week, note]);
  if (review) return <ReviewQueue api={api} workspaceId={workspaceId} members={members} practice={practice} />;
  return <EmployeeWeek key={week} api={api} workspaceId={workspaceId} employeeId={employeeId} week={week}
    onWeek={onWeek} practice={practice} note={note} onNote={setNote} />;
}

function EmployeeWeek({ api, workspaceId, employeeId, week, onWeek, practice, note, onNote }: {
  api: Api; workspaceId: string; employeeId: string; week: string; onWeek: (value: string) => void;
  practice: boolean; note: string; onNote: (value: string) => void;
}) {
  const [data, setData] = useState<Load<{ record: TimesheetRecord | null; preview: Preview | null; previewError?: string }>>({ loading: true });
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [noteDraft, setNoteDraft] = useState(note);
  const timeZone = practice ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setData({ loading: true });
    if (!week) { setData({ loading: false, value: { record: null, preview: null } }); return; }
    async function load() {
      try {
        const record = await api.get({ workspaceId, employeeId, weekStart: week });
        const value = { record, preview: null as Preview | null, previewError: undefined as string | undefined };
        if (!record || timesheetStatus(record) === "returned") {
          try { value.preview = await api.preview({ workspaceId, weekStart: week, timeZone }); }
          catch (err) { value.previewError = message(err); }
        }
        if (active) setData({ loading: false, value });
      } catch (err) { if (active) setData({ loading: false, error: message(err) }); }
    }
    void load();
    return () => { active = false; };
  }, [api, workspaceId, employeeId, week, timeZone, reload]);
  const view = !data.loading && "value" in data ? data.value : null;
  const record = view?.record;
  const status = record ? timesheetStatus(record) : null;

  async function submit() {
    if (lock.current || !view?.preview?.entries.length) return;
    lock.current = true; setBusy(true); setError(""); setFeedback("");
    try {
      const record = await api.submit({ workspaceId, weekStart: week, timeZone });
      setData({ loading: false, value: { record, preview: null } });
      setFeedback("Week submitted. The saved revision is locked for review.");
    } catch (err) { setError(message(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Card className="space-y-4 p-4 sm:p-6">
    <div className="space-y-2"><Label htmlFor="timesheet-week">Week starting Monday</Label>
      <Input id="timesheet-week" className="max-w-64" type="date" value={week} onChange={event => onWeek(event.target.value)} disabled={practice || busy} />
      <p className="text-sm text-muted-foreground">Dates and times use {timeZone}.</p></div>
    {data.loading && <p role="status">Loading the week…</p>}
    {!data.loading && "error" in data && <><p role="alert">{data.error}</p><Button onClick={() => setReload(n => n + 1)}>Retry</Button></>}
    {!week && <p>Choose the Monday that starts the week.</p>}
    {record && <div className="space-y-2">
      <p className="font-semibold">{statusLabel[status!]} · Revision {currentTimesheetRevision(record).revision}</p>
      {record.revisions.map(rev => <details key={rev.revision} open={rev.revision === currentTimesheetRevision(record).revision} className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer font-medium">Revision {rev.revision} · {rev.decision ? statusLabel[rev.decision.status] : statusLabel.submitted}</summary>
        <div className="mt-2 space-y-2">
          {rev.decision?.reason && <p className="break-words text-sm">Review note: {rev.decision.reason}</p>}
          <Entries entries={rev.entries} total={rev.totalSeconds} />
        </div>
      </details>)}
    </div>}
    {practice && status === "returned" && <div className="space-y-2">
      <Label htmlFor="timesheet-practice-note">Update the fictional entry note</Label>
      <Input id="timesheet-practice-note" value={noteDraft} maxLength={200} disabled={busy} onChange={event => setNoteDraft(event.target.value)} />
      <Button type="button" variant="outline" size="sm" disabled={busy || !noteDraft.trim() || noteDraft === note}
        onClick={() => onNote(noteDraft)}>Apply sample note</Button>
    </div>}
    {view?.previewError && <p role="alert">{view.previewError}</p>}
    {view?.preview && (view.preview.entries.length
      ? <><Entries entries={view.preview.entries} total={view.preview.totalSeconds} correctionWeek={practice ? undefined : week} />
        <Button onClick={submit} disabled={busy}>{busy ? "Submitting…" : status === "returned" ? "Submit revised week" : "Submit week"}</Button></>
      : <div className="space-y-2"><p>No finished entries in this week.</p><Button asChild variant="outline"><Link to={practice ? "/time-tracker" : trackerDay(week, week)}>Add time in Time Tracker</Link></Button></div>)}
    {error && <p role="alert" className="break-words text-destructive">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
  </Card>;
}

function ReviewQueue({ api, workspaceId, members, practice }: {
  api: Api; workspaceId: string; members: { id: string; name: string }[]; practice: boolean;
}) {
  const [state, setState] = useState<Load<TimesheetRecord[]>>({ loading: true });
  const [selected, setSelected] = useState<TimesheetRecord | null>(null);
  const [result, setResult] = useState<TimesheetRecord | null>(null);
  const [reason, setReason] = useState("");
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const load = useCallback(() => api.pendingFor({ workspaceId }), [api, workspaceId]);
  useEffect(() => {
    let active = true; setState({ loading: true });
    void load().then(value => { if (active) setState({ loading: false, value }); },
      err => { if (active) setState({ loading: false, error: message(err) }); });
    return () => { active = false; };
  }, [load, reload]);
  const label = (id: string) => practice ? "Sample employee" : members.find(member => member.id === id)?.name || "Assigned employee";

  async function decide(decision: TimesheetDecision) {
    if (!selected || lock.current) return;
    if (decision === "returned" && !reason.trim()) { setError("Add a note so the employee knows what to change."); return; }
    lock.current = true; setBusy(true); setError("");
    try {
      const saved = await api.decide({ workspaceId, employeeId: selected.employeeId, weekStart: selected.weekStart,
        revision: currentTimesheetRevision(selected).revision, decision, reason });
      setResult(saved); setSelected(null); setReason(""); setReload(n => n + 1);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <Card className="space-y-4 p-4 sm:p-6">
    <h2 className="text-xl font-semibold">Assigned reviews</h2>
    {result && <p role="status">{label(result.employeeId)} · Week of {result.weekStart} · {statusLabel[timesheetStatus(result)]}</p>}
    {state.loading === true ? <p role="status">Loading assigned weeks…</p> :
      "error" in state ? <><p role="alert">{state.error}</p><Button onClick={() => setReload(n => n + 1)}>Retry</Button></> :
      !state.value.length ? <p>No weeks assigned to you for review.</p> :
      <ul className="flex flex-col items-start gap-2">{state.value.map(row =>
        <li key={`${row.employeeId}:${row.weekStart}`}><Button disabled={busy} variant="outline" onClick={() => { setSelected(row); setReason(""); setError(""); setResult(null); }}>
          {label(row.employeeId)} · {row.weekStart}
        </Button></li>)}</ul>}
    {selected && <section className="space-y-3 rounded-lg border border-border p-3" aria-label="Review selected timesheet">
      <h3 className="font-semibold">{label(selected.employeeId)} · Week of {selected.weekStart}</h3>
      <p className="text-sm text-muted-foreground">Revision {currentTimesheetRevision(selected).revision}. You are reviewing this fixed copy, not the editable Time Tracker.</p>
      <Entries entries={currentTimesheetRevision(selected).entries} total={currentTimesheetRevision(selected).totalSeconds} />
      <div className="space-y-2"><Label htmlFor="timesheet-review-note">Review note (required to return)</Label>
        <Textarea id="timesheet-review-note" disabled={busy} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></div>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void decide("approved")}>Approve week</Button>
        <Button disabled={busy} variant="outline" onClick={() => void decide("returned")}>Return for changes</Button>
        <Button disabled={busy} variant="ghost" onClick={() => { setSelected(null); setError(""); setReload(n => n + 1); }}>Close review</Button></div>
      {error && <p role="alert" className="break-words text-destructive">{error}</p>}
    </section>}
  </Card>;
}
