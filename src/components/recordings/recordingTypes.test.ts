import { describe, expect, it } from "vitest";
import { isRecordingVideo } from "./recordingTypes";

describe("video library classifications", () => {
  it.each([
    ["clip.mp4", "video/mp4"],
    ["CLIP.MP4", "application/octet-stream"],
    ["capture", "video/webm"],
    ["export.webm", null],
    ["old-recording", "video"],
  ])("includes %s (%s)", (name, type) => expect(isRecordingVideo(name, type)).toBe(true));

  it.each([
    ["document.pdf", "application/pdf"],
    ["shortcut.mp4.txt", "text/plain"],
    ["screenshot.png", "image/png"],
    ["", null],
  ])("excludes %s (%s)", (name, type) => expect(isRecordingVideo(name, type)).toBe(false));
});
