import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder, localStorageSurface } from "./local";
import { DEMO_USER } from "./localData";
import { db } from "../db";
import {
  workspaceFilePath,
  taskAttachmentPath,
  recordingPath,
  messageAttachmentPath,
  profileAssetPath,
  workspaceAssetPath,
  uniqueFileName,
  extractStoragePath,
} from "../storagePaths";
import { uploadFile, resolveDisplayUrl, downloadFileBlob } from "../storage";
import { saveRecording, formatDuration } from "../recordings";

/**
 * Phase 4d backend tests (LOCAL demo backend): the storage path scheme
 * (storagePaths.ts), the now-real local storage surface (IndexedDB-backed;
 * jsdom has no IndexedDB, so the in-memory fallback is what runs here),
 * storage-first repo deletes (files.deleteWithStorage,
 * folders.deleteCascade, recordings.deleteWithStorage), and the shared
 * saveRecording helper. Each repo test uses a unique workspace id so the
 * shared local store cannot leak rows between tests.
 */

const ME = DEMO_USER.id; // usr_asad_01

let seq = 0;
function uniq(prefix: string) {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq}`;
}


/** jsdom Blobs lack .text() — read bytes via FileReader instead. */
function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}

describe("Phase 4d — storagePaths builders", () => {
  it("produce the exact scheme strings", () => {
    expect(workspaceFilePath("ws1", "report.pdf")).toBe("workspaces/ws1/files/report.pdf");
    expect(taskAttachmentPath("ws1", "task9", "shot.png")).toBe("workspaces/ws1/task-attachments/task9/shot.png");
    expect(recordingPath("ws1", "rec7", "clip.webm")).toBe("workspaces/ws1/recordings/rec7/clip.webm");
    expect(messageAttachmentPath("ws1", "chan3", "voice.webm")).toBe("workspaces/ws1/messages/chan3/voice.webm");
    expect(profileAssetPath("usr1", "avatar.png")).toBe("users/usr1/avatar.png");
    expect(workspaceAssetPath("ws1", "logo.svg")).toBe("workspaces/ws1/logo.svg");
  });

  it("sanitise fileName — path separators and traversal are stripped", () => {
    expect(workspaceFilePath("ws1", "a/b/c.pdf")).toBe("workspaces/ws1/files/c.pdf");
    expect(workspaceFilePath("ws1", "..\\..\\evil.png")).toBe("workspaces/ws1/files/evil.png");
    expect(recordingPath("ws1", "rec7", "/abs/path/clip.webm")).toBe("workspaces/ws1/recordings/rec7/clip.webm");
  });

  it("uniqueFileName prefixes timestamp+random and preserves the extension", () => {
    expect(uniqueFileName("report.pdf")).toMatch(/^\d+_[a-z0-9]+\.pdf$/);
    expect(uniqueFileName("photo.PNG")).toMatch(/^\d+_[a-z0-9]+\.PNG$/);
    expect(uniqueFileName("noextension")).toMatch(/^\d+_[a-z0-9]+$/);
    expect(uniqueFileName("a/b/name.txt")).toMatch(/^\d+_[a-z0-9]+\.txt$/);
  });
});

describe("Phase 4d — extractStoragePath", () => {
  it("returns a raw path as-is", () => {
    expect(extractStoragePath("workspaces/ws1/files/a.pdf")).toBe("workspaces/ws1/files/a.pdf");
  });

  it("unwraps the firebase-storage:// and flowsync-local:// pseudo-URLs", () => {
    expect(extractStoragePath("firebase-storage://files/workspaces/ws1/files/a.pdf")).toBe("workspaces/ws1/files/a.pdf");
    expect(extractStoragePath("flowsync-local://files/workspaces/ws1/recordings/r1/c.webm")).toBe("workspaces/ws1/recordings/r1/c.webm");
  });

  it("extracts the path from a legacy http(s) URL and strips the query string", () => {
    expect(
      extractStoragePath("https://proj.example.co/storage/v1/object/public/files/workspaces/ws1/files/a.pdf?t=12345")
    ).toBe("workspaces/ws1/files/a.pdf");
    expect(
      extractStoragePath("https://cdn.example.com/files/workspaces/ws1/files/b.png")
    ).toBe("workspaces/ws1/files/b.png");
  });

  it("returns null for empty / '#' / unparseable values", () => {
    expect(extractStoragePath(null)).toBeNull();
    expect(extractStoragePath(undefined)).toBeNull();
    expect(extractStoragePath("")).toBeNull();
    expect(extractStoragePath("#")).toBeNull();
    expect(extractStoragePath("https://example.com/no-bucket-segment-here")).toBeNull();
    expect(extractStoragePath("ftp://example.com/files/x.pdf")).toBeNull();
  });
});

describe("Phase 4d — local storage surface round-trip", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("upload → download returns equal bytes → signed URL → remove → download errors", async () => {
    const surface = localStorageSurface.from("files");
    const path = workspaceFilePath(uniq("ws_store"), "hello.txt");
    const bytes = "hello flowsync 4d";

    const up = await surface.upload(path, new Blob([bytes], { type: "text/plain" }));
    expect(up.error).toBeNull();
    expect(up.data).toEqual({ path, fullPath: path, id: path });

    const down = await surface.download(path);
    expect(down.error).toBeNull();
    expect(await blobText(down.data)).toBe(bytes);

    const signed = await surface.createSignedUrl(path);
    expect(signed.error).toBeNull();
    // jsdom has no URL.createObjectURL, so this may be the pseudo-URL
    // fallback — either way it is a non-empty URL string for the object.
    expect(typeof signed.data.signedUrl).toBe("string");
    expect(signed.data.signedUrl.length).toBeGreaterThan(0);

    expect(surface.getPublicUrl(path).data.publicUrl).toBe(`flowsync-local://files/${path}`);

    const listed = await surface.list("workspaces");
    expect(listed.error).toBeNull();
    expect(listed.data.some((e: any) => e.name === "hello.txt")).toBe(true);

    const removed = await surface.remove([path]);
    expect(removed.error).toBeNull();

    const downAfter = await surface.download(path);
    expect(downAfter.data).toBeNull();
    expect(downAfter.error).toBeTruthy();

    const signedAfter = await surface.createSignedUrl(path);
    expect(signedAfter.error).toBeTruthy();
  });

  it("storage.ts helpers work against the local surface", async () => {
    const path = workspaceFilePath(uniq("ws_helpers"), "note.txt");
    const { path: storedPath, url } = await uploadFile(path, new Blob(["abc"], { type: "text/plain" }));
    expect(storedPath).toBe(path);
    expect(typeof url).toBe("string");
    expect(url.length).toBeGreaterThan(0);

    const blob = await downloadFileBlob(path);
    expect(await blobText(blob)).toBe("abc");

    // The durable pseudo-URL stored in rows resolves back to a live URL.
    const resolved = await resolveDisplayUrl(`flowsync-local://files/${path}`);
    expect(typeof resolved).toBe("string");
    expect(resolved.length).toBeGreaterThan(0);

    // External URLs pass through untouched; empty values resolve to ''.
    expect(await resolveDisplayUrl("https://example.com/some/external.png")).toBe("https://example.com/some/external.png");
    expect(await resolveDisplayUrl("")).toBe("");
    expect(await resolveDisplayUrl("#")).toBe("");
    expect(await resolveDisplayUrl(null)).toBe("");
  });
});

describe("Phase 4d — storage-first repo deletes (local backend)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("files.deleteWithStorage removes the storage object and the row", async () => {
    const ws = uniq("ws_dws");
    const surface = localStorageSurface.from("files");
    const path = workspaceFilePath(ws, "doc.txt");
    await surface.upload(path, new Blob(["payload"], { type: "text/plain" }));

    const created = await db.files.create({
      workspace_id: ws, folder_id: null, name: "doc.txt",
      file_url: `flowsync-local://files/${path}`, storage_path: path,
      size_bytes: 7, file_type: "txt", uploaded_by: ME,
    });

    await db.files.deleteWithStorage(created.id);
    expect(await rows("files", "id", created.id)).toHaveLength(0);
    const down = await surface.download(path);
    expect(down.error).toBeTruthy();
  });

  it("files.deleteWithStorage cleans up a legacy row that only has a file_url pseudo-URL", async () => {
    const ws = uniq("ws_legacy");
    const surface = localStorageSurface.from("files");
    const path = workspaceFilePath(ws, "legacy.pdf");
    await surface.upload(path, new Blob(["legacy"], { type: "application/pdf" }));

    const created = await db.files.create({
      workspace_id: ws, folder_id: null, name: "legacy.pdf",
      file_url: `flowsync-local://files/${path}`, storage_path: null,
      size_bytes: 6, uploaded_by: ME,
    });

    await db.files.deleteWithStorage(created.id);
    expect(await rows("files", "id", created.id)).toHaveLength(0);
    const down = await surface.download(path);
    expect(down.error).toBeTruthy();
  });

  it("folders.deleteCascade removes the whole tree: storage objects, file rows, folder rows", async () => {
    const ws = uniq("ws_cascade");
    const surface = localStorageSurface.from("files");

    const root = await db.folders.create({ workspace_id: ws, name: "Root", parent_id: null, created_by: ME });
    const child = await db.folders.create({ workspace_id: ws, name: "Child", parent_id: root.id, created_by: ME });
    const grandchild = await db.folders.create({ workspace_id: ws, name: "Grandchild", parent_id: child.id, created_by: ME });
    const sibling = await db.folders.create({ workspace_id: ws, name: "Sibling", parent_id: null, created_by: ME });

    const storedPath = workspaceFilePath(ws, "in-child.txt");
    await surface.upload(storedPath, new Blob(["x"], { type: "text/plain" }));
    await db.files.create({
      workspace_id: ws, folder_id: child.id, name: "in-child.txt",
      file_url: `flowsync-local://files/${storedPath}`, storage_path: storedPath,
      size_bytes: 1, uploaded_by: ME,
    });
    await db.files.create({
      workspace_id: ws, folder_id: grandchild.id, name: "no-object.txt",
      file_url: null, storage_path: null, size_bytes: 0, uploaded_by: ME,
    });
    await db.files.create({
      workspace_id: ws, folder_id: sibling.id, name: "keep.txt",
      file_url: null, storage_path: null, size_bytes: 0, uploaded_by: ME,
    });

    const counts = await db.folders.deleteCascade(root.id);
    expect(counts).toEqual({ files: 2, folders: 3 });

    const remainingFolders = await rows("folders", "workspace_id", ws);
    expect(remainingFolders.map((f: any) => f.id)).toEqual([sibling.id]);
    const remainingFiles = await rows("files", "workspace_id", ws);
    expect(remainingFiles).toHaveLength(1);
    expect(remainingFiles[0].name).toBe("keep.txt");

    const down = await surface.download(storedPath);
    expect(down.error).toBeTruthy();
  });

  it("recordings.deleteWithStorage removes the storage object and the row", async () => {
    const ws = uniq("ws_rec_del");
    const surface = localStorageSurface.from("files");
    const path = recordingPath(ws, "rec1", "clip.webm");
    await surface.upload(path, new Blob(["video"], { type: "video/webm" }));

    const created = await db.recordings.create({
      workspace_id: ws, user_id: ME, name: "clip.webm",
      url: `flowsync-local://files/${path}`, storage_path: path, duration: 12, size: 5,
    });

    await db.recordings.deleteWithStorage(created.id);
    expect(await rows("screen_recordings", "id", created.id)).toHaveLength(0);
    const down = await surface.download(path);
    expect(down.error).toBeTruthy();
  });
});

describe("Phase 4d — saveRecording + formatDuration", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("formatDuration renders m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(9)).toBe("0:09");
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(3600)).toBe("60:00");
  });

  it("saveRecording uploads the blob and creates the files + screen_recordings rows", async () => {
    const ws = uniq("ws_save_rec");
    const blob = new Blob(["fake-video-bytes"], { type: "video/webm" });
    const fileRow = await saveRecording({
      workspaceId: ws, userId: ME, blob, name: "Demo recording", durationSeconds: 42,
    });

    expect(fileRow).toBeTruthy();
    expect(fileRow.workspace_id).toBe(ws);
    expect(fileRow.storage_path).toMatch(new RegExp(`^workspaces/${ws}/recordings/[^/]+/\\d+_[a-z0-9]+\\.webm$`));
    expect(fileRow.size_bytes).toBe(blob.size);
    expect(fileRow.duration_seconds).toBe(42);
    expect(fileRow.uploaded_by).toBe(ME);

    // The "Screen Recordings" folder was found-or-created and used.
    const folders = await rows("folders", "workspace_id", ws);
    expect(folders).toHaveLength(1);
    expect(folders[0].name).toBe("Screen Recordings");
    expect(fileRow.folder_id).toBe(folders[0].id);

    // screen_recordings row mirrors it and links back to the file row.
    const recordings = await rows("screen_recordings", "workspace_id", ws);
    expect(recordings).toHaveLength(1);
    expect(recordings[0].storage_path).toBe(fileRow.storage_path);
    expect(recordings[0].file_id).toBe(fileRow.id);
    expect(recordings[0].duration).toBe(42);
    expect(recordings[0].size).toBe(blob.size);

    // The blob bytes are really in the local storage surface.
    const down = await localStorageSurface.from("files").download(fileRow.storage_path);
    expect(down.error).toBeNull();
    expect(await blobText(down.data)).toBe("fake-video-bytes");

    // Second save reuses the same folder.
    const second = await saveRecording({
      workspaceId: ws, userId: ME, blob, name: "Second recording", durationSeconds: 5,
    });
    expect(second.folder_id).toBe(folders[0].id);
    expect(await rows("folders", "workspace_id", ws)).toHaveLength(1);
  });
});
