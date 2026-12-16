import { firebase } from "../../config/config.json";
import { initializeApp } from "@firebase/app";
import { getAnalytics } from "@firebase/analytics";
import { initializeFirestore } from "@firebase/firestore";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from "@firebase/auth";

const app = initializeApp(firebase);
try {
  getAnalytics(app);
} catch (e) {
  console.warn("Analytics initialization skipped:", e);
}

const database = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  useFetchStreams: false,
});

const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

const isStandalonePwa = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

async function signInWithGoogle() {
  if (isStandalonePwa()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error) {
    if (
      error &&
      (error.code === "auth/popup-blocked" ||
        error.code === "auth/operation-not-supported-in-this-environment")
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

async function signOutUser() {
  await signOut(auth);
}

export {
  app,
  auth,
  database,
  signInWithGoogle,
  signOutUser,
  getRedirectResult,
  onAuthStateChanged,
};
