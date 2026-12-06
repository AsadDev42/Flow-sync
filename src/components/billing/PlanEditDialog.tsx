import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BillingPlan } from "@/lib/billing";

interface PlanEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: BillingPlan | null;
  /** Persist the patch (the page calls db.billing.plans.update + refetch). */
  onSave: (id: string, patch: Partial<BillingPlan>) => Promise<void> | void;
  saving?: boolean;
}

interface LimitFieldProps {
  label: string;
  value: string;
  unlimited: boolean;
  onValueChange: (v: string) => void;
  onUnlimitedChange: (v: boolean) => void;
}

function LimitField({ label, value, unlimited, onValueChange, onUnlimitedChange }: LimitFieldProps) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Unlimited
          <Switch checked={unlimited} onCheckedChange={onUnlimitedChange} />
        </label>
      </div>
      {!unlimited && (
        <Input type="number" min="0" value={value} onChange={(e) => onValueChange(e.target.value)} />
      )}
    </div>
  );
}

/**
 * Admin editor for one plan-catalogue record: description, prices, limits
 * (each with an unlimited toggle) and features (one per line).
 */
export default function PlanEditDialog({ open, onOpenChange, plan, onSave, saving = false }: PlanEditDialogProps) {
  const [description, setDescription] = useState("");
  const [priceMonthly, setPriceMonthly] = useState("");
  const [priceAnnual, setPriceAnnual] = useState("");
  const [members, setMembers] = useState("");
  const [membersUnlimited, setMembersUnlimited] = useState(false);
  const [projects, setProjects] = useState("");
  const [projectsUnlimited, setProjectsUnlimited] = useState(false);
  const [storageGb, setStorageGb] = useState("");
  const [storageUnlimited, setStorageUnlimited] = useState(false);
  const [featuresText, setFeaturesText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !plan) return;
    setDescription(plan.description ?? "");
    setPriceMonthly(String(plan.price_monthly ?? ""));
    setPriceAnnual(String(plan.price_annual ?? ""));
    setMembers(plan.limits?.members == null ? "" : String(plan.limits.members));
    setMembersUnlimited(plan.limits?.members == null);
    setProjects(plan.limits?.projects == null ? "" : String(plan.limits.projects));
    setProjectsUnlimited(plan.limits?.projects == null);
    setStorageGb(plan.limits?.storage_gb == null ? "" : String(plan.limits.storage_gb));
    setStorageUnlimited(plan.limits?.storage_gb == null);
    setFeaturesText((plan.features ?? []).join("\n"));
    setError(null);
  }, [open, plan]);

  if (!plan) return null;

  const parseNumber = (raw: string): number | null => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isNaN(n) || n < 0 ? null : n;
  };

  const submit = async () => {
    const monthly = parseNumber(priceMonthly);
    const annual = parseNumber(priceAnnual);
    if (monthly == null || annual == null) {
      setError("Enter valid monthly and annual prices (0 or more).");
      return;
    }
    const memberLimit = membersUnlimited ? null : parseNumber(members);
    const projectLimit = projectsUnlimited ? null : parseNumber(projects);
    const storageLimit = storageUnlimited ? null : parseNumber(storageGb);
    if (
      (!membersUnlimited && memberLimit == null) ||
      (!projectsUnlimited && projectLimit == null) ||
      (!storageUnlimited && storageLimit == null)
    ) {
      setError("Enter a valid limit for every limited field, or switch it to Unlimited.");
      return;
    }
    setError(null);
    await onSave(plan.id, {
      description: description.trim(),
      price_monthly: monthly,
      price_annual: annual,
      limits: { members: memberLimit, projects: projectLimit, storage_gb: storageLimit },
      features: featuresText.split("\n").map((f) => f.trim()).filter(Boolean),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {plan.name}</DialogTitle>
          <DialogDescription>
            Changes apply to the plan catalogue everywhere, including the public pricing section.
          </DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[60vh] gap-4 overflow-y-auto py-2 pr-1">
          <div className="grid gap-2">
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>Monthly price (per user)</Label>
              <Input type="number" min="0" step="0.01" value={priceMonthly} onChange={(e) => setPriceMonthly(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Annual price (per user / mo)</Label>
              <Input type="number" min="0" step="0.01" value={priceAnnual} onChange={(e) => setPriceAnnual(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <LimitField label="Members" value={members} unlimited={membersUnlimited} onValueChange={setMembers} onUnlimitedChange={setMembersUnlimited} />
            <LimitField label="Projects" value={projects} unlimited={projectsUnlimited} onValueChange={setProjects} onUnlimitedChange={setProjectsUnlimited} />
            <LimitField label="Storage (GB)" value={storageGb} unlimited={storageUnlimited} onValueChange={setStorageGb} onUnlimitedChange={setStorageUnlimited} />
          </div>
          <div className="grid gap-2">
            <Label>Features (one per line)</Label>
            <Textarea value={featuresText} onChange={(e) => setFeaturesText(e.target.value)} rows={6} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saving…" : "Save plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
