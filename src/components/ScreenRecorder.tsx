import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Square, Play, Pause, X, Download, MonitorUp, Monitor, Camera } from "lucide-react";
import { Card } from "@/components/ui/card";
import { preferredRecordingType, recordingFormat } from "@/lib/recordingFormat";

export interface ScreenRecordingFile {
  name: string;
  url: string;
  size: string;
  date: string;
  blob?: Blob;
  durationSeconds: number;
}

interface ScreenRecorderProps {
  onSave?: (file: ScreenRecordingFile) => void;
  customTrigger?: React.ReactNode;
  hideIdleTrigger?: boolean;
}

type CaptureSource = "screen" | "camera";

export default function ScreenRecorder({ onSave, customTrigger, hideIdleTrigger }: ScreenRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [recordingName, setRecordingName] = useState<string | null>(null);
  const [requestingCapture, setRequestingCapture] = useState(false);
  const [timer, setTimer] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [source, setSource] = useState<CaptureSource>("screen");
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const discardRef = useRef(false);
  const captureRequest = useRef(0);
  const capturePending = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  useEffect(() => () => {
    captureRequest.current += 1;
    capturePending.current = false;
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      try { if (recorder.state !== "inactive") recorder.stop(); } catch { /* always stop tracks below */ }
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, []);
  const timerValueRef = useRef(0);
  const livePreviewRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    timerValueRef.current = timer;
  }, [timer]);

  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = setInterval(() => setTimer((prev) => prev + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isRecording, isPaused]);

  // Attach the live camera stream to the preview element while recording.
  useEffect(() => {
    if (isRecording && source === "camera" && livePreviewRef.current && streamRef.current) {
      livePreviewRef.current.srcObject = streamRef.current;
      livePreviewRef.current.play().catch(() => {});
    }
  }, [isRecording, source]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const startRecording = async (chosenSource: CaptureSource) => {
    if (capturePending.current) return;
    const request = ++captureRequest.current;
    capturePending.current = true;
    setRequestingCapture(true);
    setCaptureError(null);
    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices) {
        setCaptureError("Recording is only available in a supported browser.");
        return;
      }
      let stream: MediaStream;
      if (chosenSource === "camera") {
        if (!navigator.mediaDevices.getUserMedia) {
          setCaptureError("Camera recording is not available in this browser.");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } else {
        if (!navigator.mediaDevices.getDisplayMedia) {
          setCaptureError("Screen recording is only available in a deployed application or supported browser.");
          return;
        }
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      }
      if (request !== captureRequest.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      setSource(chosenSource);
      discardRef.current = false;

      const preferred = preferredRecordingType(MediaRecorder.isTypeSupported?.bind(MediaRecorder));
      const recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onerror = () => {
        stopTracks();
        setMediaRecorder(null);
        setIsRecording(false);
        setIsPaused(false);
        setShowSourcePicker(true);
        setCaptureError("Recording stopped unexpectedly. Please try again.");
        recorder.onstop = null;
      };

      recorder.onstop = () => {
        const shouldDiscard = discardRef.current;
        const durationSeconds = timerValueRef.current;
        setIsRecording(false);
        setIsPaused(false);
        setMediaRecorder(null);
        stopTracks();

        if (shouldDiscard) {
          discardRef.current = false;
          setRecordingUrl(null);
          setRecordingName(null);
          setTimer(0);
          setIsOpen(false);
          return;
        }

        if (chunks.length > 0) {
          const format = recordingFormat(chunks[0].type, recorder.mimeType, preferred);
          const blob = new Blob(chunks, { type: format.type });
          const url = URL.createObjectURL(blob);
          const fileName = `Screen_Recording_${Date.now()}.${format.extension}`;
          previewUrlRef.current = url;
          setRecordingName(fileName);
          setRecordingUrl(url);

          if (onSave) {
            const sizeMB = (blob.size / (1024 * 1024)).toFixed(1) + " MB";
            const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
            onSave({ name: fileName, url, size: sizeMB, date: dateStr, blob, durationSeconds });
          }
        } else {
          setShowSourcePicker(true);
          setCaptureError("No video was captured. Choose a screen or camera and try again.");
        }
      };

      // If the user stops sharing from the browser's own UI, treat it as Stop.
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (recorder.state !== "inactive") recorder.stop();
        };
      });

      setMediaRecorder(recorder);
      recorder.start(1000);
      setIsRecording(true);
      setIsOpen(true);
      setShowSourcePicker(false);
      setTimer(0);
      setRecordingUrl(null);
    } catch (err: any) {
      if (request !== captureRequest.current) return;
      console.error("Error starting recording:", err);
      stopTracks();
      if (err.name === "NotAllowedError" || err.message?.includes("Permission denied")) {
        setCaptureError("Recording permission was denied. Please allow access and try again.");
      } else {
        setCaptureError("Couldn’t start recording in this browser. Try a different capture source.");
      }
    } finally {
      if (request === captureRequest.current) {
        capturePending.current = false;
        setRequestingCapture(false);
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

  /** Explicit Stop — saves via onSave (fired from recorder.onstop). */
  const stopRecording = () => {
    discardRef.current = false;
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  };

  /** X while recording or with an unsaved preview — DISCARD, never save. */
  const closeRecorder = () => {
    captureRequest.current += 1;
    capturePending.current = false;
    setRequestingCapture(false);
    if (isRecording) {
      discardRef.current = true;
      if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
      } else {
        stopTracks();
      }
      setIsOpen(false);
      return;
    }
    if (recordingUrl) URL.revokeObjectURL(recordingUrl);
    previewUrlRef.current = null;
    setRecordingName(null);
    setIsOpen(false);
    setRecordingUrl(null);
    setTimer(0);
    setShowSourcePicker(false);
  };

  const handleDownload = () => {
    if (recordingUrl) {
      const a = document.createElement("a");
      a.href = recordingUrl;
      a.download = recordingName ?? "screen-recording.webm";
      a.click();
    }
  };

  const openPicker = () => {
    setCaptureError(null);
    setIsOpen(true);
    setShowSourcePicker(true);
  };

  if (!isOpen && !isRecording && !recordingUrl) {
    if (hideIdleTrigger) return null;
    if (customTrigger) {
      if (React.isValidElement(customTrigger)) {
        return React.cloneElement(customTrigger as React.ReactElement<any>, {
          onClick: (e: any) => {
            if ((customTrigger.props as any).onClick) (customTrigger.props as any).onClick(e);
            openPicker();
          },
        });
      }
      return <div onClick={openPicker} className="inline-block cursor-pointer">{customTrigger}</div>;
    }
    return (
      <Button variant="ghost" size="icon" onClick={openPicker} className="text-muted-foreground hover:text-primary hover:bg-accent/10" title="Record Screen">
        <MonitorUp className="w-5 h-5" />
      </Button>
    );
  }

  return (
    <Card className="fixed bottom-3 right-3 w-[min(20rem,calc(100dvw-1.5rem))] p-4 glass shadow-2xl z-50 sm:bottom-6 sm:right-6 flex flex-col gap-4 motion-safe:animate-in motion-safe:slide-in-from-bottom-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-3 h-3 rounded-full ${isRecording && !isPaused ? "bg-destructive motion-safe:animate-pulse" : "bg-muted-foreground"}`} />
          <span className="font-medium text-sm text-foreground">
            {showSourcePicker && !isRecording
              ? "Choose a source"
              : isRecording
                ? isPaused ? "Paused" : "Recording..."
                : "Recording preview"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isRecording && <span className="text-sm font-mono">{formatTime(timer)}</span>}
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={closeRecorder} aria-label="Close recorder">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {showSourcePicker && captureError ? (
        <p role="alert" className="rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">
          {captureError}
        </p>
      ) : null}

      {showSourcePicker && !isRecording && !recordingUrl ? (
        <div className="flex flex-wrap gap-2" aria-busy={requestingCapture}>
          <Button variant="outline" className="flex-1" disabled={requestingCapture} onClick={() => startRecording("screen")}>
            <Monitor className="w-4 h-4 mr-2" /> Screen
          </Button>
          <Button variant="outline" className="flex-1" disabled={requestingCapture} onClick={() => startRecording("camera")}>
            <Camera className="w-4 h-4 mr-2" /> Camera
          </Button>
        </div>
      ) : recordingUrl ? (
        <div className="space-y-3">
          <video src={recordingUrl} controls className="w-full rounded-lg bg-black aspect-video object-contain" />
          <div className="flex gap-2">
            <Button className="flex-1" variant="outline" onClick={handleDownload}>
              <Download className="w-4 h-4 mr-2" /> Download
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {source === "camera" && isRecording && (
            <video ref={livePreviewRef} autoPlay muted playsInline className="w-full rounded-lg bg-black aspect-video object-cover" />
          )}
          <div className="flex justify-center gap-3">
            {isRecording && !isPaused ? (
              <Button variant="outline" size="icon" onClick={pauseRecording} className="h-10 w-10 rounded-full" aria-label="Pause recording">
                <Pause className="w-5 h-5" />
              </Button>
            ) : (
              <Button variant="outline" size="icon" onClick={isRecording ? resumeRecording : () => setShowSourcePicker(true)} className="h-10 w-10 rounded-full" aria-label="Resume recording">
                <Play className="w-5 h-5" />
              </Button>
            )}
            <Button variant="destructive" size="icon" onClick={stopRecording} disabled={!isRecording} className="h-10 w-10 rounded-full" aria-label="Stop recording">
              <Square className="w-5 h-5" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
