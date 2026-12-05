/**
 * Backend interface — the ONLY data-layer entry point for the app.
 *
 * Platform: Google Cloud (Firebase) — Firestore + Firebase Storage +
 * Cloud Functions. This module selects the implementation:
 *
 *   VITE_BACKEND_MODE=firebase + VITE_FIREBASE_* set → Firestore backend
 *   otherwise                                        → LOCAL demo fallback
 *
 * The local fallback (local.ts + localData.ts) exists so the app stays
 * runnable with the demo user until the user creates a Firebase project.
 * It is loudly flagged here and in the console, and stores data only in
 * the browser. It is NOT a silent mock: `backendMode` is exported so the
 * UI can surface the state, and the mode is printed on boot.
 *
 * Everything above this layer (src/lib/db.ts repositories, pages,
 * contexts) talks to `db` only — from(table) query builders, auth,
 * storage, channels — and never imports a vendor SDK directly.
 */
import { firestore, firebaseStorage, isFirebaseConfigured } from '../firebase';
import { FirestoreQueryBuilder, firestoreStorageSurface } from './firestore';
import { LocalQueryBuilder, localAuth, localChannel, localStorageSurface } from './local';

export type BackendMode = 'firebase' | 'local';

const requestedMode = (import.meta.env.VITE_BACKEND_MODE as string | undefined) ?? 'auto';

export const backendMode: BackendMode =
  (requestedMode === 'firebase' || requestedMode === 'auto') && isFirebaseConfigured && firestore
    ? 'firebase'
    : 'local';

if (backendMode === 'local') {
  console.warn(
    '[Flow-sync] Backend mode: LOCAL DEMO — no Firebase project is configured. ' +
      'Data is stored in this browser only and auth is the demo user. ' +
      'Set VITE_FIREBASE_* and VITE_BACKEND_MODE=firebase (see .env.example) to use Google Cloud.',
  );
} else {
  console.info('[Flow-sync] Backend mode: Firebase (Google Cloud).');
}

function channelStub(_name: string) {
  const channel: any = {
    on() { return channel; },
    subscribe(cb?: (status: string) => void) {
      if (cb) setTimeout(() => cb('SUBSCRIBED'), 0);
      return { unsubscribe: () => undefined };
    },
    unsubscribe() { return Promise.resolve(); },
  };
  return channel;
}

export const db: any =
  backendMode === 'firebase' && firestore
    ? {
        auth: localAuth, // Demo identity stays for this phase by product decision;
        // firebaseAuth (src/lib/firebase.ts) replaces this object in the auth phase.
        from: (table: string) => new FirestoreQueryBuilder(firestore, table),
        channel: channelStub,
        removeChannel: async (_channel: any) => undefined,
        storage: firestoreStorageSurface(firebaseStorage!),
      }
    : {
        auth: localAuth,
        from: (table: string) => new LocalQueryBuilder(table),
        channel: localChannel,
        removeChannel: async (_channel: any) => undefined,
        storage: localStorageSurface,
      };

export { isFirebaseConfigured };
