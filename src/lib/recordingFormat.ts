const VIDEO_PRESETS = ["video/webm", "video/mp4"];

/** Use a browser-supported container, or let the browser choose. */
export function preferredRecordingType(isSupported?: (type: string) => boolean) {
  return isSupported ? VIDEO_PRESETS.find(type => isSupported(type)) : undefined;
}

export function recordingFormat(chunkType: string, recorderType: string, preferredType?: string) {
  const type = [chunkType, recorderType, preferredType].find(candidate => candidate?.startsWith("video/")) ?? "video/webm";
  const container = type.split(";")[0].trim().toLowerCase();
  return { type, extension: container === "video/mp4" ? "mp4" : container === "video/ogg" ? "ogv" : container === "video/quicktime" ? "mov" : "webm" };
}
