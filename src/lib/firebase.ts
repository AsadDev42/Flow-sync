/**
 * Firebase / Google Cloud client initialisation.
 *
 * The backend platform for Flow-sync is Google Cloud (Firebase):
 * Firestore (data), Firebase Storage (files & recordings) and Cloud
 * Functions (server logic in /functions). Config comes exclusively from
 * environment variables — see .env.example. No project keys exist yet, so
 * `isFirebaseConfigured` is false until the user creates a Firebase project
 * and fills in VITE_FIREBASE_*; the data layer (src/lib/backend) then runs
 * on its clearly-flagged local demo fallback instead of failing silently.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import { isPagesDemo } from './appRouting';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

// Demo assets may be built in an environment carrying real host settings.
// Never initialize a cloud SDK in the public Pages demo, even then.
export const isFirebaseConfigured = !isPagesDemo && Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let firestore: Firestore | null = null;
let storage: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  firestore = getFirestore(app);
  storage = getStorage(app);

  const emulatorHost = import.meta.env.VITE_FIREBASE_EMULATOR_HOST as string | undefined;
  if (emulatorHost) {
    connectFirestoreEmulator(firestore, emulatorHost, 8085);
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
    connectStorageEmulator(storage, emulatorHost, 9199);
  }
}

export { app as firebaseApp, auth as firebaseAuth, firestore, storage as firebaseStorage };
