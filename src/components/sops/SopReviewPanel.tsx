import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import type { SopDocument } from "@/lib/database.types";
import { formatSopReviewDate, sopReviewLabels, sopReviewStatus } from "@/lib/sopReview";
import { localDateKey } from "@/lib/time";
import { errMessage } from "./sopUtils";

type Owner = { id: string; name: string };
type Props = {
  doc: SopDocument;
  owners: readonly Owner[];
  userId?: string;
  canPlan: boolean;
  onSaved: (doc: SopDocument) => void;
};

export default function SopReviewPanel({ doc, owners, userId, canPlan, onSaved }: Props) {
  const [mode, setMode] = useState<"plan" | "review" | null>(null);
  const [owner, setOwner] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const today = localDateKey(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const ownerName = owners.find(m => m.id === doc.review_owner_id)?.name;
  const state = sopReviewStatus(doc, today);
  const canReview = Boolean(userId && doc.review_owner_id === userId && ownerName);

  const begin = (next: "plan" | "review") => {
    setOwner(doc.review_owner_id ?? "");
    setDate(next === "plan" ? doc.review_due_on ?? "" : "");
    setError("");
    setMode(next);
  };

  async function save() {
    if (!mode || saving) return;
    setError("");
    setSaving(true);
    try {
      const input = mode === "plan"
        ? { intent: "plan" as const, ownerId: owner, dueOn: date }
        : { intent: "review" as const, dueOn: date };
      const updated = await db.sops.saveReview(doc.id, doc.workspace_id, doc.version ?? 1, input);
      onSaved(updated);
      setMode(null);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="SOP review" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">SOP review</h2>
            <Badge variant={state === "overdue" ? "destructive" : "outline"}>{sopReviewLabels[state]}</Badge>
          </div>
          {doc.review_owner_id && <p className="text-sm text-muted-foreground">
            Owner: {ownerName ?? "Workspace member unavailable"}
            {doc.review_due_on && <> · Review by {formatSopReviewDate(doc.review_due_on)}</>}
          </p>}
          {doc.reviewed_at && <p className="text-xs text-muted-foreground">Last reviewed: {formatSopReviewDate(doc.reviewed_at.slice(0, 10))} (version {doc.reviewed_version})</p>}
        </div>
        {!mode && <div className="flex flex-wrap gap-2">
          {canPlan && <Button variant="outline" size="sm" onClick={() => begin("plan")}>Set review plan</Button>}
          {canReview && <Button variant="outline" size="sm" onClick={() => begin("review")}>Mark reviewed</Button>}
        </div>}
      </div>
      {mode && <form className="space-y-3 border-t border-border pt-3" onSubmit={event => { event.preventDefault(); void save(); }}>
        {mode === "plan" && <div className="space-y-1">
          <Label htmlFor="sop-review-owner">Review owner</Label>
          <select id="sop-review-owner" value={owner} onChange={e => setOwner(e.target.value)} required
            className="block min-h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="">Choose an active member</option>
            {owners.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </div>}
        <div className="space-y-1">
          <Label htmlFor="sop-review-date">{mode === "plan" ? "Review by" : "Next review date"}</Label>
          <Input id="sop-review-date" type="date" min={mode === "plan" ? today : localDateKey(tomorrow)} value={date}
            onChange={e => setDate(e.target.value)} required/>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={saving || !date || mode === "plan" && !owner}>
            {saving ? "Saving…" : mode === "plan" ? "Save review plan" : "Confirm review"}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setMode(null)}>Cancel</Button>
        </div>
      </form>}
      {(canPlan || canReview || doc.review_owner_id) && <p className="text-xs text-muted-foreground">
        Demo only. Review status does not hide or publish this SOP. No notifications are sent.
      </p>}
    </section>
  );
}
