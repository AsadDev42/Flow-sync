import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { backendMode } from '@/lib/backend';
import { openWorkloadDemo, workloadPresets, workloadSizes, type WorkloadSize } from '@/lib/backend/workloadDemo';

interface WorkloadDemoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
}

export default function WorkloadDemoDialog({ open, onOpenChange, returnFocus }: WorkloadDemoDialogProps) {
  const { refreshWorkspaces, setActiveWorkspace, setSelectedProjectId } = useWorkspace();
  const navigate = useNavigate();
  const [size, setSize] = useState<WorkloadSize>(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (backendMode !== 'local') return null;

  const createOrOpen = async () => {
    setBusy(true);
    setError('');
    try {
      const { id, name } = openWorkloadDemo(size);
      await refreshWorkspaces();
      setActiveWorkspace({ id, name, initials: 'SD', color: 'bg-blue-500 text-white' });
      setSelectedProjectId(null);
      onOpenChange(false);
      navigate('/projects');
    } catch (err) {
      setError(err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'There isn’t enough browser storage for this sample. Your other workspaces are unchanged. Try a smaller option or open the demo in a separate browser profile.'
        : 'Could not open the sample workspace. Try again in this browser.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) { setError(''); onOpenChange(next); } }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={(event) => {
        if (returnFocus) {
          event.preventDefault();
          returnFocus();
        }
      }}>
        <DialogHeader>
          <DialogTitle>Explore a scale demo</DialogTitle>
          <DialogDescription>
            Open a separate workspace with fictional records stored only in this browser. This checks how the interface handles larger lists, not how many people can use FlowSync at once.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2 min-w-0 sm:grid-cols-2" disabled={busy}>
          <legend className="mb-2 text-sm font-medium">Fictional people</legend>
          {workloadSizes.map((count) => {
            const preset = workloadPresets[count];
            return (
              <label key={count} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm focus-within:ring-2 focus-within:ring-ring has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="workload-demo-size" className="mt-1 size-4 accent-primary" checked={size === count} onChange={() => setSize(count)} />
                <span>
                  <span className="block font-medium">{count.toLocaleString('en-US')} people{count === 1000 ? ' · Recommended' : ''}</span>
                  <span className="block text-xs text-muted-foreground">{preset.projects} projects · {preset.tasks.toLocaleString('en-US')} tasks · {preset.messages.toLocaleString('en-US')} messages</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className="text-sm text-muted-foreground">Try “Atlas Launch” in Projects or “release-war-room” in Channels. Reopening a size keeps any local changes.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy} onClick={createOrOpen}>{busy ? 'Opening…' : 'Open sample workspace'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
