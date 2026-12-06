import { afterEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({})),
  getAuth: vi.fn(() => ({})),
  getFirestore: vi.fn(() => ({})),
  getStorage: vi.fn(() => ({})),
}));

vi.mock("firebase/app", () => ({ initializeApp: sdk.initializeApp }));
vi.mock("firebase/auth", () => ({
  getAuth: sdk.getAuth, connectAuthEmulator: vi.fn(),
}));
vi.mock("firebase/firestore", async importOriginal => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  getFirestore: sdk.getFirestore, connectFirestoreEmulator: vi.fn(),
}));
vi.mock("firebase/storage", async importOriginal => ({
  ...(await importOriginal<typeof import("firebase/storage")>()),
  getStorage: sdk.getStorage, connectStorageEmulator: vi.fn(),
}));

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("Pages demo backend selection", () => {
  it.each([
    { pages: true, requestedMode: "firebase", selected: "local" },
    { pages: false, requestedMode: "firebase", selected: "firebase" },
  ])("selects $selected with a configured Firebase SDK when Pages demo is $pages", async ({ pages, requestedMode, selected }) => {
    vi.resetModules();
    vi.stubEnv("VITE_PAGES_DEMO", String(pages));
    vi.stubEnv("VITE_BACKEND_MODE", requestedMode);
    vi.stubEnv("VITE_FIREBASE_API_KEY", "sample-local-test-key");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "sample-local-test-project");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "sample-local-test-app");

    const { backendMode, isFirebaseConfigured } = await import("./index");
    expect(backendMode).toBe(selected);
    expect(isFirebaseConfigured).toBe(!pages);
    expect(sdk.initializeApp).toHaveBeenCalledTimes(pages ? 0 : 1);
    expect(sdk.getFirestore).toHaveBeenCalledTimes(pages ? 0 : 1);
  });
});
