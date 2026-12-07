import { describe, expect, it } from "vitest";
import { preferredRecordingType, recordingFormat } from "./recordingFormat";

describe("browser recording containers", () => {
  it("uses MP4 on a browser without WebM recording", () => {
    expect(preferredRecordingType(type => type === "video/mp4")).toBe("video/mp4");
    expect(recordingFormat("", "video/mp4;codecs=avc1", "video/mp4")).toEqual({ type: "video/mp4;codecs=avc1", extension: "mp4" });
  });
  it("keeps the emitted video container, which can differ from the request", () => {
    expect(recordingFormat("video/webm;codecs=vp8", "video/mp4")).toEqual({ type: "video/webm;codecs=vp8", extension: "webm" });
    expect(preferredRecordingType(() => false)).toBeUndefined();
  });
});
