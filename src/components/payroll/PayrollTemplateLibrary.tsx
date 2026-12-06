import { useCallback, useEffect, useState } from 'react';
import { payrollRepo, type PayrollTemplate } from '@/lib/payrollTemplates';
import PayrollTemplatesPanel from './PayrollTemplatesPanel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

interface Member { id: string; name: string; email?: string }

export default function PayrollTemplateLibrary({ workspaceId, workspaceName, members, onAssign }: {
  workspaceId: string; workspaceName: string; members: Member[];
  onAssign: (template: PayrollTemplate, member: Member) => void;
}) {
  const [templates, setTemplates] = useState<PayrollTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<PayrollTemplate | null>(null);
  const [memberId, setMemberId] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setTemplates(await payrollRepo.listTemplates(workspaceId)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load salary templates.'); }
    finally { setLoading(false); }
  }, [workspaceId]);
  useEffect(() => { void load(); }, [load]);

  if (loading) return <p role="status">Loading salary templates…</p>;
  if (error) return <div role="alert" className="space-y-3"><p>{error}</p><Button onClick={() => void load()}>Retry</Button></div>;

  return <>
    <PayrollTemplatesPanel workspaceId={workspaceId} workspaceName={workspaceName} templates={templates} onSaved={load} onApply={template => { setSelected(template); setMemberId(''); }} />
    <Dialog open={!!selected} onOpenChange={open => !open && setSelected(null)}><DialogContent>
      <DialogHeader><DialogTitle>Assign salary template</DialogTitle><DialogDescription>Choose an employee, then review and save their salary profile. Existing profiles should be edited from Pay Profiles.</DialogDescription></DialogHeader>
      <label htmlFor="template-employee" className="text-sm font-medium">Employee</label>
      <select id="template-employee" className="h-10 rounded-lg border border-input bg-background px-3" value={memberId} onChange={e => setMemberId(e.target.value)}>
        <option value="">Choose an employee</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <Button disabled={!memberId} onClick={() => { const member = members.find(m => m.id === memberId); if (selected && member) { onAssign(selected, member); setSelected(null); } }}>Review salary profile</Button>
    </DialogContent></Dialog>
  </>;
}
