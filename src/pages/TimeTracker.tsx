import React, { useState, useEffect } from 'react';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Play, Pause, Square, Clock, Activity, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function TimeTracker() {
  const [trackerState, setTrackerState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [flow, setFlow] = useState<'sod' | 'tracking' | 'eod'>('sod');

  const [sodData, setSodData] = useState({ goals: '', priorities: '', blockers: '', projects: '' });
  const [eodData, setEodData] = useState({ completed: '', pending: '', challenges: '' });

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (trackerState === 'running') {
      interval = setInterval(() => {
        setSeconds(s => s + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [trackerState]);

  const formatTime = (totalSeconds: number) => {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const submitSOD = () => {
    if (!sodData.goals || !sodData.priorities) {
      toast.error("Please fill in goals and priorities");
      return;
    }
    toast.success("SOD Report Submitted. Tracker Started.");
    setFlow('tracking');
    setTrackerState('running');
  };

  const submitEOD = () => {
    if (!eodData.completed) {
      toast.error("Please fill in completed tasks");
      return;
    }
    toast.success("EOD Report Submitted. Tracker Stopped.");
    setFlow('sod');
    setTrackerState('idle');
    setSeconds(0);
    setSodData({ goals: '', priorities: '', blockers: '', projects: '' });
    setEodData({ completed: '', pending: '', challenges: '' });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-24">
      <div>
        <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Time Tracking</h1>
        <p className="text-muted-foreground text-lg">Manage your daily workflow and active sessions.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4 glass-panel flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center"><Clock className="w-6 h-6" /></div>
          <div>
            <p className="text-sm text-muted-foreground">Daily Hours</p>
            <p className="text-2xl font-bold text-foreground">{formatTime(seconds)}</p>
          </div>
        </Card>
        <Card className="p-4 glass-panel flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center"><Activity className="w-6 h-6" /></div>
          <div>
            <p className="text-sm text-muted-foreground">Weekly Hours</p>
            <p className="text-2xl font-bold text-foreground">32:15:00</p>
          </div>
        </Card>
        <Card className="p-4 glass-panel flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-green-500/10 text-green-500 flex items-center justify-center"><CheckCircle2 className="w-6 h-6" /></div>
          <div>
            <p className="text-sm text-muted-foreground">Monthly Hours</p>
            <p className="text-2xl font-bold text-foreground">128:40:00</p>
          </div>
        </Card>
        <Card className="p-4 glass-panel flex flex-col justify-center gap-2">
          <p className="text-sm text-muted-foreground">Current Status</p>
          <Select defaultValue="working">
            <SelectTrigger className="w-full h-8 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="working">🟢 Working</SelectItem>
              <SelectItem value="busy">🔴 Busy</SelectItem>
              <SelectItem value="meeting">🟠 In Meeting</SelectItem>
              <SelectItem value="away">🟡 Away</SelectItem>
              <SelectItem value="offline">⚫ Offline</SelectItem>
            </SelectContent>
          </Select>
        </Card>
      </div>

      {flow === 'sod' && (
        <Card className="p-6 glass-panel border-blue-500/30 shadow-lg shadow-blue-500/5">
          <h2 className="text-xl font-bold text-foreground mb-4">Start of Day (SOD) Report</h2>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Today's Goals</Label>
              <Textarea placeholder="What do you plan to achieve today?" value={sodData.goals} onChange={e => setSodData({...sodData, goals: e.target.value})} className="bg-background/50" />
            </div>
            <div className="space-y-2">
              <Label>Priorities</Label>
              <Input placeholder="Top priorities..." value={sodData.priorities} onChange={e => setSodData({...sodData, priorities: e.target.value})} className="bg-background/50" />
            </div>
            <div className="space-y-2">
              <Label>Blockers</Label>
              <Input placeholder="Any blockers?" value={sodData.blockers} onChange={e => setSodData({...sodData, blockers: e.target.value})} className="bg-background/50" />
            </div>
            <Button className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white" onClick={submitSOD}>Submit & Start Tracker</Button>
          </div>
        </Card>
      )}

      {flow === 'tracking' && (
        <Card className="p-8 glass-panel text-center flex flex-col items-center justify-center space-y-6">
          <div className="w-48 h-48 rounded-full border-8 border-primary/20 flex items-center justify-center relative shadow-[0_0_40px_rgba(59,130,246,0.1)]">
            {trackerState === 'running' && (
              <div className="absolute inset-[-8px] rounded-full border-8 border-primary border-t-transparent animate-spin"></div>
            )}
            <span className="text-5xl font-mono font-bold text-foreground tracking-wider">{formatTime(seconds)}</span>
          </div>
          
          <div className="flex items-center gap-4">
            {trackerState === 'running' ? (
              <Button size="lg" variant="outline" className="w-32 border-orange-500/50 text-orange-500 hover:bg-orange-500/10" onClick={() => setTrackerState('paused')}>
                <Pause className="w-5 h-5 mr-2" /> Pause
              </Button>
            ) : (
              <Button size="lg" className="w-32 bg-green-500 hover:bg-green-600 text-white" onClick={() => setTrackerState('running')}>
                <Play className="w-5 h-5 mr-2" /> Resume
              </Button>
            )}
            <Button size="lg" variant="destructive" className="w-32" onClick={() => setFlow('eod')}>
              <Square className="w-5 h-5 mr-2" /> End Shift
            </Button>
          </div>
        </Card>
      )}

      {flow === 'eod' && (
        <Card className="p-6 glass-panel border-purple-500/30 shadow-lg shadow-purple-500/5">
          <h2 className="text-xl font-bold text-foreground mb-4">End of Day (EOD) Report</h2>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 mb-4">
              <p className="text-sm text-muted-foreground">Hours Worked Today</p>
              <p className="text-2xl font-mono font-bold text-primary">{formatTime(seconds)}</p>
            </div>
            <div className="space-y-2">
              <Label>Completed Tasks</Label>
              <Textarea placeholder="What did you complete?" value={eodData.completed} onChange={e => setEodData({...eodData, completed: e.target.value})} className="bg-background/50" />
            </div>
            <div className="space-y-2">
              <Label>Pending Tasks</Label>
              <Input placeholder="What is left for tomorrow?" value={eodData.pending} onChange={e => setEodData({...eodData, pending: e.target.value})} className="bg-background/50" />
            </div>
            <div className="space-y-2">
              <Label>Challenges</Label>
              <Input placeholder="Any challenges faced?" value={eodData.challenges} onChange={e => setEodData({...eodData, challenges: e.target.value})} className="bg-background/50" />
            </div>
            <Button className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white" onClick={submitEOD}>Submit & Stop Tracker</Button>
          </div>
        </Card>
      )}
    </div>
  );
}