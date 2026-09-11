import React, { useState, useEffect } from 'react';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Play, Pause, Square, Clock, Activity, CheckCircle2, AlertCircle, Calendar as CalendarIcon, Users, FileText, BarChart2 } from 'lucide-react';
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function Reports() {
  const { activeWorkspace, teamMembers } = useWorkspace();
  const [activeTab, setActiveTab] = useState<'my-time' | 'team-reports' | 'attendance'>('my-time');
  const [trackerState, setTrackerState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [flow, setFlow] = useState<'sod' | 'tracking' | 'eod'>('sod');

  const [sodData, setSodData] = useState({ goals: '', priorities: '', blockers: '', projects: '' });
  const [eodData, setEodData] = useState({ completed: '', pending: '', challenges: '' });

  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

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

  // Mock calendar data generation for attendance
  const generateMonthDays = () => {
    const days = [];
    const date = new Date();
    const year = date.getFullYear();
    const month = date.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    for (let i = 1; i <= daysInMonth; i++) {
      const current = new Date(year, month, i);
      const isWeekend = current.getDay() === 0 || current.getDay() === 6;
      let status = 'none';
      
      if (!isWeekend && i <= date.getDate()) {
        const rand = Math.random();
        if (rand > 0.2) status = 'full'; // Green
        else if (rand > 0.05) status = 'short'; // Yellow
        else status = 'absent'; // Red
      }
      
      days.push({
        date: current,
        day: i,
        isWeekend,
        status,
        hours: status === 'full' ? '8h 15m' : status === 'short' ? '4h 30m' : '0h'
      });
    }
    return days;
  };

  const monthDays = generateMonthDays();

  return (
    <div className="h-full flex flex-col space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Reports & Time</h1>
          <p className="text-muted-foreground text-lg">Manage attendance, time tracking, and productivity.</p>
        </div>
        <div className="flex items-center bg-background/50 border border-border/50 rounded-lg p-1">
          <button onClick={() => setActiveTab('my-time')} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'my-time' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>My Time</button>
          <button onClick={() => setActiveTab('attendance')} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'attendance' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Attendance</button>
          <button onClick={() => setActiveTab('team-reports')} className={`px-4 py-1.5 text-sm rounded-md transition-colors ${activeTab === 'team-reports' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Team Reports</button>
        </div>
      </div>

      {activeTab === 'my-time' && (
        <div className="space-y-6">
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

          <Card className="p-8 glass-panel max-w-2xl mx-auto mt-8">
            {flow === 'sod' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 border-b border-border/50 pb-4 mb-6">
                  <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-500"><Clock className="w-5 h-5" /></div>
                  <div>
                    <h2 className="text-xl font-bold text-foreground">Start of Day (SOD)</h2>
                    <p className="text-sm text-muted-foreground">Plan your day before starting the tracker.</p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Top 3 Goals for Today</Label>
                    <Textarea value={sodData.goals} onChange={e => setSodData({...sodData, goals: e.target.value})} placeholder="1. Finish homepage&#10;2. Review PRs&#10;3. Client meeting" className="min-h-[100px]" />
                  </div>
                  <div className="space-y-2">
                    <Label>Key Priorities</Label>
                    <Input value={sodData.priorities} onChange={e => setSodData({...sodData, priorities: e.target.value})} placeholder="E.g. Frontend deployment" />
                  </div>
                  <div className="space-y-2">
                    <Label>Blockers (Optional)</Label>
                    <Input value={sodData.blockers} onChange={e => setSodData({...sodData, blockers: e.target.value})} placeholder="E.g. Waiting for API access" />
                  </div>
                  <Button onClick={submitSOD} className="w-full bg-primary hover:bg-primary/90 text-white h-12 text-lg mt-4">
                    <Play className="w-5 h-5 mr-2" /> Submit SOD & Start Tracker
                  </Button>
                </div>
              </div>
            )}

            {flow === 'tracking' && (
              <div className="text-center space-y-8 py-8">
                <div className="w-32 h-32 rounded-full border-4 border-primary/20 border-t-primary animate-spin mx-auto flex items-center justify-center">
                  <div className="w-28 h-28 rounded-full bg-primary/5 flex items-center justify-center animate-none">
                    <Clock className="w-10 h-10 text-primary" />
                  </div>
                </div>
                <div>
                  <h2 className="text-5xl font-bold text-foreground font-mono tracking-wider">{formatTime(seconds)}</h2>
                  <p className="text-muted-foreground mt-2">Active Session</p>
                </div>
                <div className="flex justify-center gap-4">
                  {trackerState === 'running' ? (
                    <Button variant="outline" size="lg" onClick={() => setTrackerState('paused')} className="w-32 border-orange-500/50 text-orange-500 hover:bg-orange-500/10">
                      <Pause className="w-5 h-5 mr-2" /> Pause
                    </Button>
                  ) : (
                    <Button variant="outline" size="lg" onClick={() => setTrackerState('running')} className="w-32 border-green-500/50 text-green-500 hover:bg-green-500/10">
                      <Play className="w-5 h-5 mr-2" /> Resume
                    </Button>
                  )}
                  <Button size="lg" onClick={() => { setTrackerState('paused'); setFlow('eod'); }} className="w-32 bg-destructive hover:bg-destructive/90 text-white">
                    <Square className="w-5 h-5 mr-2" /> Stop & EOD
                  </Button>
                </div>
              </div>
            )}

            {flow === 'eod' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 border-b border-border/50 pb-4 mb-6">
                  <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center text-green-500"><CheckCircle2 className="w-5 h-5" /></div>
                  <div>
                    <h2 className="text-xl font-bold text-foreground">End of Day (EOD)</h2>
                    <p className="text-sm text-muted-foreground">Wrap up your day and summarize achievements.</p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="p-4 bg-muted/50 rounded-xl mb-4 text-center">
                    <p className="text-sm text-muted-foreground">Total Time Logged</p>
                    <p className="text-3xl font-bold text-foreground font-mono">{formatTime(seconds)}</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Completed Tasks</Label>
                    <Textarea value={eodData.completed} onChange={e => setEodData({...eodData, completed: e.target.value})} placeholder="What did you finish today?" className="min-h-[100px]" />
                  </div>
                  <div className="space-y-2">
                    <Label>Pending for Tomorrow</Label>
                    <Input value={eodData.pending} onChange={e => setEodData({...eodData, pending: e.target.value})} placeholder="What's left?" />
                  </div>
                  <div className="space-y-2">
                    <Label>Challenges / Blockers</Label>
                    <Input value={eodData.challenges} onChange={e => setEodData({...eodData, challenges: e.target.value})} placeholder="Any issues faced?" />
                  </div>
                  <Button onClick={submitEOD} className="w-full bg-green-500 hover:bg-green-600 text-white h-12 text-lg mt-4">
                    <CheckCircle2 className="w-5 h-5 mr-2" /> Submit EOD & Finish
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'attendance' && (
        <div className="flex flex-col lg:flex-row gap-6 h-full">
          <div className="w-full lg:w-64 bg-card border border-border/50 rounded-xl p-4 flex flex-col">
            <h3 className="font-semibold mb-4 text-foreground">Team Members</h3>
            <div className="space-y-1 overflow-y-auto flex-1 custom-scrollbar">
              {teamMembers.map(member => (
                <button
                  key={member.id}
                  onClick={() => setSelectedMember(member.id)}
                  className={`w-full flex items-center gap-3 p-2 rounded-lg transition-colors text-left ${selectedMember === member.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-foreground'}`}
                >
                  <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0 text-xs font-bold">
                    {member.name.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="truncate">
                    <div className="text-sm font-medium truncate">{member.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{member.role}</div>
                  </div>
                </button>
              ))}
              {teamMembers.length === 0 && (
                <div className="text-sm text-muted-foreground p-2">No team members found.</div>
              )}
            </div>
          </div>
          
          <div className="flex-1 flex flex-col gap-6">
            {!selectedMember ? (
              <div className="flex-1 bg-card border border-border/50 rounded-xl flex items-center justify-center text-muted-foreground">
                Select a team member to view their attendance.
              </div>
            ) : (
              <>
                <div className="bg-card border border-border/50 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-lg font-bold text-foreground">Attendance Calendar</h3>
                    <div className="flex gap-4 text-xs font-medium">
                      <div className="flex items-center gap-1"><div className="w-3 h-3 rounded-full bg-green-500"></div> Full Day</div>
                      <div className="flex items-center gap-1"><div className="w-3 h-3 rounded-full bg-yellow-500"></div> Short Day</div>
                      <div className="flex items-center gap-1"><div className="w-3 h-3 rounded-full bg-red-500"></div> Absent</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-2">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                      <div key={day} className="text-center text-xs font-bold text-muted-foreground pb-2">{day}</div>
                    ))}
                    {Array.from({ length: monthDays[0].date.getDay() }).map((_, i) => (
                      <div key={`empty-${i}`} className="aspect-square rounded-lg bg-transparent"></div>
                    ))}
                    {monthDays.map(day => (
                      <button
                        key={day.day}
                        onClick={() => !day.isWeekend && setSelectedDate(day.date)}
                        className={`aspect-square rounded-lg flex flex-col items-center justify-center transition-all ${
                          day.isWeekend 
                            ? 'bg-muted/50 text-muted-foreground cursor-not-allowed' 
                            : selectedDate?.getDate() === day.day
                              ? 'ring-2 ring-primary bg-card border border-border'
                              : 'bg-card border border-border hover:border-primary/50'
                        }`}
                      >
                        <span className="font-medium text-sm">{day.day}</span>
                        {!day.isWeekend && day.status !== 'none' && (
                          <div className={`w-2 h-2 rounded-full mt-1 ${
                            day.status === 'full' ? 'bg-green-500' : 
                            day.status === 'short' ? 'bg-yellow-500' : 'bg-red-500'
                          }`}></div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedDate && (
                  <div className="bg-card border border-border/50 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-foreground mb-4">Details for {selectedDate.toLocaleDateString()}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-4">
                        <div className="flex justify-between items-center p-3 bg-muted/30 rounded-lg">
                          <span className="text-muted-foreground text-sm">Start Time</span>
                          <span className="font-medium">09:00 AM</span>
                        </div>
                        <div className="flex justify-between items-center p-3 bg-muted/30 rounded-lg">
                          <span className="text-muted-foreground text-sm">End Time</span>
                          <span className="font-medium">05:15 PM</span>
                        </div>
                        <div className="flex justify-between items-center p-3 bg-muted/30 rounded-lg">
                          <span className="text-muted-foreground text-sm">Total Hours</span>
                          <span className="font-medium text-primary">8h 15m</span>
                        </div>
                      </div>
                      <div className="space-y-4">
                        <div>
                          <h4 className="text-sm font-semibold mb-2">SOD Notes</h4>
                          <div className="p-3 bg-muted/30 rounded-lg text-sm text-muted-foreground">
                            1. Finish UI redesign<br/>2. Review PRs
                          </div>
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold mb-2">EOD Notes</h4>
                          <div className="p-3 bg-muted/30 rounded-lg text-sm text-muted-foreground">
                            UI redesign completed. PRs reviewed.
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'team-reports' && (
        <div className="flex-1 bg-card border border-border/50 rounded-xl flex items-center justify-center p-12 text-center">
          <div>
            <BarChart2 className="w-16 h-16 text-muted-foreground mx-auto mb-4 opacity-20" />
            <h3 className="text-xl font-bold text-foreground mb-2">Team Productivity Reports</h3>
            <p className="text-muted-foreground max-w-md mx-auto">
              Comprehensive charts and analytics for team productivity, project time distribution, and efficiency metrics.
            </p>
            <Button variant="outline" className="mt-6">Generate Report</Button>
          </div>
        </div>
      )}
    </div>
  );
}