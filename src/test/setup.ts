import "@testing-library/jest-dom";

// Node 26 exposes a global localStorage getter without a backing file. Use
// isolated browser-style storage for jsdom instead of that host-level getter.
class TestStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(String(key)) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(String(key)); }
  setItem(key: string, value: string) { this.values.set(String(key), String(value)); }
}
Object.defineProperty(window, 'Storage', { configurable: true, value: TestStorage });
Object.defineProperty(globalThis, 'Storage', { configurable: true, value: TestStorage });
for (const key of ['localStorage', 'sessionStorage']) {
  const storage = new TestStorage();
  Object.defineProperty(window, key, { configurable: true, value: storage });
  Object.defineProperty(globalThis, key, { configurable: true, value: storage });
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
