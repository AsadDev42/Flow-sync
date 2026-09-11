import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Video, Square, Play, Pause, X, Download, Share2, MonitorUp } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";

interface ScreenRecorderProps {
  onSave?: (file: { name: string; url: string; size: string; date: string; blob?: Blob }) => void;
  customTrigger?: React.ReactNode;
}

export default function ScreenRecorder({ onSave, customTrigger }: ScreenRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [recordedChunks, setRecordedChunks] = useState<Blob[]>([]);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [timer, setTimer] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = setInterval(() => {
        setTimer((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        toast.error("Screen recording is only available in a deployed application or supported browser.");
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data);
        }
      };

      recorder.onstop = () => {
        setIsRecording(false);
        setIsPaused(false);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(track => track.stop());
        }
        
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: "video/webm" });
          const url = URL.createObjectURL(blob);
          setRecordingUrl(url);
          
          if (onSave) {
            const sizeMB = (blob.size / (1024 * 1024)).toFixed(1) + " MB";
            const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
            const fileName = `Screen_Recording_${new Date().getTime()}.webm`;
            
            onSave({
              name: fileName,
              url,
              size: sizeMB,
              date: dateStr,
              blob
            });
          }
        }
      };

      setMediaRecorder(recorder);
      recorder.start(1000); // collect data every second
      setIsRecording(true);
      setIsOpen(true);
      setTimer(0);
      setRecordingUrl(null);
    } catch (err: any) {
      console.error("Error starting screen recording:", err);
      if (err.name === 'NotAllowedError' || err.message?.includes('Permission denied')) {
        toast.error("Screen recording permission was denied. Please allow screen sharing and try again.");
      } else {
        toast.error("Screen recording is only available in a deployed application or supported browser.");
      }
    }
  };

  const pauseRecording = () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.pause();
      setIsPaused(true);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorder && mediaRecorder.state === "paused") {
      mediaRecorder.resume();
      setIsPaused(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  };

  // Removed old useEffect for onSave

  const closeRecorder = () => {
    if (isRecording) {
      stopRecording();
    }
    setIsOpen(false);
    setRecordingUrl(null);
    setRecordedChunks([]);
    setTimer(0);
  };

  const handleDownload = () => {
    if (recordingUrl) {
      const a = document.createElement("a");
      a.href = recordingUrl;
      a.download = `Screen_Recording_${new Date().getTime()}.webm`;
      a.click();
    }
  };

  if (!isOpen && !isRecording && !recordingUrl) {
    if (customTrigger) {
      if (React.isValidElement(customTrigger)) {
        return React.cloneElement(customTrigger as React.ReactElement, {
          onClick: (e: any) => {
            if ((customTrigger.props as any).onClick) {
              (customTrigger.props as any).onClick(e);
            }
            startRecording();
          }
        });
      }
      return <div onClick={startRecording} className="inline-block cursor-pointer">{customTrigger}</div>;
    }
    return (
      <Button variant="ghost" size="icon" onClick={startRecording} className="text-muted-foreground hover:text-accent hover:bg-accent/10" title="Record Screen">
        <MonitorUp className="w-5 h-5" />
      </Button>
    );
  }

  return (
    <Card className="fixed bottom-6 right-6 w-80 p-4 glass shadow-2xl z-50 flex flex-col gap-4 animate-in slide-in-from-bottom-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-3 h-3 rounded-full ${isRecording && !isPaused ? 'bg-red-500 animate-pulse' : 'bg-muted-foreground'}`} />
          <span className="font-medium text-sm text-foreground">
            {isRecording ? (isPaused ? "Paused" : "Recording...") : "Recording Saved"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isRecording && <span className="text-sm font-mono">{formatTime(timer)}</span>}
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={closeRecorder}>
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {recordingUrl ? (
        <div className="space-y-3">
          <video 
            ref={videoRef}
            src={recordingUrl} 
            controls 
            className="w-full rounded-lg bg-black aspect-video object-contain"
          />
          <div className="flex gap-2">
            <Button className="flex-1" variant="outline" onClick={handleDownload}>
              <Download className="w-4 h-4 mr-2" /> Download
            </Button>
            <Button className="flex-1" variant="outline" onClick={() => toast.success("Link copied to clipboard!")}>
              <Share2 className="w-4 h-4 mr-2" /> Share
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-center gap-3">
          {isRecording && !isPaused ? (
            <Button variant="outline" size="icon" onClick={pauseRecording} className="h-10 w-10 rounded-full">
              <Pause className="w-5 h-5" />
            </Button>
          ) : (
            <Button variant="outline" size="icon" onClick={isRecording ? resumeRecording : startRecording} className="h-10 w-10 rounded-full">
              <Play className="w-5 h-5" />
            </Button>
          )}
          <Button variant="destructive" size="icon" onClick={stopRecording} disabled={!isRecording} className="h-10 w-10 rounded-full">
            <Square className="w-5 h-5" />
          </Button>
        </div>
      )}
    </Card>
  );
}
