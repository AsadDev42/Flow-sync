import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { isPagesDemo } from "@/lib/appRouting";
import { toast } from "sonner";
import type { PayProfile, SalaryComponent } from "@/lib/database.types";
import { errMessage } from "./payrollUtils";

export interface PayProfileMember {
  id: string;
  name: string;
  email?: string;
}

interface DraftComponent {
  /** Present when the component already exists in the repo. */
  id?: string;
  name: string;
  kind: "earning" | "deduction";
  type: "fixed" | "percent_of_basic";
  amount: string;
}

import type { PayrollTemplate } from "@/lib/payrollTemplates";

interface PayProfileDialogProps {
  template?: PayrollTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  member: PayProfileMember;
  /** The member's existing profile, or null when none has been set up yet. */
  profile: PayProfile | null;
  /** Other profiles (with member names) the structure can be copied from. */
  copySources: PayProfile[];
  onSaved: () => void;
}

function toDraft(c: SalaryComponent): DraftComponent {
  return { id: c.id, name: c.name, kind: c.kind, type: c.type, amount: String(c.amount) };
}

export default function PayProfileDialog({
  open,
  template,
  onOpenChange,
  workspaceId,
  member,
  profile,
  copySources,
  onSaved,
}: PayProfileDialogProps) {
  const [basicSalary, setBasicSalary] = useState("");
  const [currency, setCurrency] = useState("PKR");
  const [employmentType, setEmploymentType] = useState<"full-time" | "part-time" | "contractor">("full-time");
  const [joiningDate, setJoiningDate] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [bankName, setBankName] = useState("");
  const [bankTitle, setBankTitle] = useState("");
  const [bankNumber, setBankNumber] = useState("");
  const [components, setComponents] = useState<DraftComponent[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [copyFromId, setCopyFromId] = useState("");
  const [loadingComponents, setLoadingComponents] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBasicSalary(template ? String(template.basic_salary) : profile ? String(profile.basic_salary) : "");
    setCurrency(template?.currency || profile?.currency || "PKR");
    setEmploymentType(profile?.employment_type ?? "full-time");
    setJoiningDate(profile?.joining_date ?? "");
    setIsActive(profile ? profile.status === "active" : true);
    setBankName(isPagesDemo ? "" : profile?.bank_name ?? "");
    setBankTitle(isPagesDemo ? "" : profile?.bank_account_title ?? "");
    setBankNumber(isPagesDemo ? "" : profile?.bank_account_number ?? "");
    setComponents([]);
    setRemovedIds([]);
    setCopyFromId("");
    if (template) {
      setComponents([...(template.components || []), ...(template.allowance ? [{ name: "Fixed allowance", kind: "earning" as const, type: "fixed" as const, amount: template.allowance }] : []), ...(template.deduction ? [{ name: "Fixed deduction", kind: "deduction" as const, type: "fixed" as const, amount: template.deduction }] : [])].map(c => ({ name: c.name, kind: c.kind, type: c.type, amount: String(c.amount) })));
    } else if (profile) {
      setLoadingComponents(true);
      db.payroll.components
        .listForProfile(profile.id)
        .then((data) => setComponents(((data ?? []) as SalaryComponent[]).map(toDraft)))
        .catch((err) => toast.error("Failed to load salary structure: " + errMessage(err)))
        .finally(() => setLoadingComponents(false));
    }
  }, [open, profile, template]);

  const addComponent = (kind: "earning" | "deduction") =>
    setComponents((prev) => [...prev, { name: "", kind, type: "fixed", amount: "" }]);

  const patchComponent = (idx: number, patch: Partial<DraftComponent>) =>
    setComponents((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));

  const removeComponent = (idx: number) => {
    setComponents((prev) => {
      const target = prev[idx];
      if (target?.id) setRemovedIds((ids) => [...ids, target.id as string]);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const copyStructure = async (sourceProfileId: string) => {
    setCopyFromId(sourceProfileId);
    if (!sourceProfileId) return;
    try {
      const data = (await db.payroll.components.listForProfile(sourceProfileId)) as SalaryComponent[] | null;
      const copied = (data ?? []).map((c) => ({
        name: c.name,
        kind: c.kind,
        type: c.type,
        amount: String(c.amount),
      }));
      if (copied.length === 0) {
        toast.info("That profile has no salary components to copy.");
        return;
      }
      setComponents((prev) => [...prev, ...copied]);
      toast.success(`Copied ${copied.length} component${copied.length === 1 ? "" : "s"} — review and save.`);
    } catch (err) {
      toast.error("Could not copy the structure: " + errMessage(err));
    }
  };

  const save = async () => {
    const salary = Number(basicSalary);
    if (basicSalary === "" || Number.isNaN(salary) || salary < 0) {
      toast.error("Enter a valid basic salary.");
      return;
    }
    for (const c of components) {
      if (!c.name.trim() || c.amount === "" || Number.isNaN(Number(c.amount))) {
        toast.error("Every salary component needs a name and an amount.");
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        workspace_id: workspaceId,
        user_id: member.id,
        basic_salary: salary,
        currency: currency.trim() || "PKR",
        pay_schedule: "monthly",
        employment_type: employmentType,
        joining_date: joiningDate || null,
        status: isActive ? ("active" as const) : ("inactive" as const),
        ...(!isPagesDemo && {
          bank_name: bankName.trim(),
          bank_account_title: bankTitle.trim(),
          bank_account_number: bankNumber.trim(),
        }),
      };
      let profileId = profile?.id;
      if (profile) {
        await db.payroll.profiles.update(profile.id, payload);
      } else {
        const created = (await db.payroll.profiles.create(payload)) as PayProfile | undefined;
        profileId = created?.id;
      }
      if (profileId) {
        for (const id of removedIds) {
          await db.payroll.components.remove(id);
        }
        for (const c of components) {
          const data = {
            pay_profile_id: profileId,
            user_id: member.id,
            name: c.name.trim(),
            kind: c.kind,
            type: c.type,
            amount: Number(c.amount),
          };
          if (c.id) await db.payroll.components.update(c.id, data);
          else await db.payroll.components.create(data);
        }
      }
      toast.success(`Pay profile saved for ${member.name}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error("Could not save the pay profile: " + errMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const renderComponentList = (kind: "earning" | "deduction", title: string) => {
    const rows = components
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => c.kind === kind);
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <Button type="button" size="sm" variant="outline" onClick={() => addComponent(kind)}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Add
          </Button>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No {title.toLowerCase()} yet.</p>
        ) : (
          rows.map(({ c, idx }) => (
            <div key={idx} className="grid grid-cols-[1fr_110px_110px_36px] gap-2 items-center">
              <Input
                value={c.name}
                onChange={(e) => patchComponent(idx, { name: e.target.value })}
                placeholder={kind === "earning" ? "e.g. House rent allowance" : "e.g. Income tax"}
                aria-label="Component name"
              />
              <Select value={c.type} onValueChange={(v) => patchComponent(idx, { type: v as DraftComponent["type"] })}>
                <SelectTrigger aria-label="Component type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fixed">Fixed</SelectItem>
                  <SelectItem value="percent_of_basic">% of basic</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="number"
                min="0"
                value={c.amount}
                onChange={(e) => patchComponent(idx, { amount: e.target.value })}
                placeholder="0"
                aria-label="Component amount"
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => removeComponent(idx)}
                aria-label={`Remove ${c.name || "component"}`}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{profile ? "Edit pay profile" : "Set up pay profile"}</DialogTitle>
          <DialogDescription>
            {member.name}
            {member.email ? ` · ${member.email}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="rounded-lg border border-border p-3">
            <p className="text-sm font-medium">Payslip email</p>
            <p className="break-all text-sm text-muted-foreground">{member.email || "No directory email listed"}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Directory email is read-only here. When delivery is enabled, a paid payslip goes to the employee’s verified sign-in email, which may differ.
            </p>
          </div>
          {template && <p className="text-sm text-muted-foreground">Starting from {template.name}. Review the salary and components before saving.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>Basic salary</Label>
              <Input
                type="number"
                min="0"
                value={basicSalary}
                onChange={(e) => setBasicSalary(e.target.value)}
                placeholder="e.g. 150000"
              />
            </div>
            <div className="grid gap-2">
              <Label>Currency</Label>
              <Input value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="PKR" />
            </div>
            <div className="grid gap-2">
              <Label>Pay schedule</Label>
              <Select value="monthly" disabled>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Employment type</Label>
              <Select
                value={employmentType}
                onValueChange={(v) => setEmploymentType(v as "full-time" | "part-time" | "contractor")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full-time">Full-time</SelectItem>
                  <SelectItem value="part-time">Part-time</SelectItem>
                  <SelectItem value="contractor">Contractor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Joining date</Label>
              <Input type="date" value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/50 px-3 py-2.5 self-end">
              <Label htmlFor="pp-active" className="cursor-pointer">
                Active
              </Label>
              <Switch id="pp-active" checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>

          {isPagesDemo ? (
            <p className="rounded-lg border border-border/50 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              Use sample pay values only. Bank details are disabled in the public demo.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label>Bank name</Label>
                <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. Meezan Bank" />
              </div>
              <div className="grid gap-2">
                <Label>Account title</Label>
                <Input value={bankTitle} onChange={(e) => setBankTitle(e.target.value)} placeholder="Account holder name" />
              </div>
              <div className="grid gap-2">
                <Label>Account number / IBAN</Label>
                <Input value={bankNumber} onChange={(e) => setBankNumber(e.target.value)} placeholder="PK36…" />
              </div>
            </div>
          )}

          <div className="border-t border-border/50 pt-4 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 sm:justify-between">
              <h3 className="text-base font-semibold text-foreground">Salary structure</h3>
              {copySources.length > 0 && (
                <div className="grid gap-1.5 w-full sm:w-64">
                  <Label>Copy structure from</Label>
                  <Select value={copyFromId} onValueChange={copyStructure}>
                    <SelectTrigger>
                      <SelectValue placeholder="Pick a profile…" />
                    </SelectTrigger>
                    <SelectContent>
                      {copySources.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.user_name ?? "Team member"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {loadingComponents ? (
              <p className="text-sm text-muted-foreground">Loading structure…</p>
            ) : (
              <>
                {renderComponentList("earning", "Earnings")}
                {renderComponentList("deduction", "Deductions")}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Amounts are set by you — Flow-sync does not apply statutory tax tables.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save pay profile"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

