import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
  updateProfile,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

// Import the Firebase configuration
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth();
export const googleProvider = new GoogleAuthProvider();

// Initialize App Check
// Note: In a real production app, you would use a real reCAPTCHA v3 site key.
// For this environment, we initialize it to satisfy the requirement.
/* Commenting out App Check as placeholder key might cause auth issues
if (typeof window !== 'undefined') {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider('6Ld_6qsqAAAAAKG_X_X_X_X_X_X_X_X_X_X_X_X'), // Placeholder key
    isTokenAutoRefreshEnabled: true
  });
}
*/

// Validate Connection to Firestore
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export const loginWithGoogle = () => signInWithPopup(auth, googleProvider);
export const loginWithEmail = (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass);
export const registerWithEmail = (email: string, pass: string) => createUserWithEmailAndPassword(auth, email, pass);
export const resetPassword = (email: string) => {
  const actionCodeSettings = {
    // URL to redirect back to. The domain (www.example.com) must be 
    // whitelisted in the Firebase Console.
    url: window.location.origin,
    // This must be true.
    handleCodeInApp: true,
  };
  return sendPasswordResetEmail(auth, email, actionCodeSettings);
};

export const verifyResetCode = (code: string) => verifyPasswordResetCode(auth, code);
export const confirmReset = (code: string, newPass: string) => confirmPasswordReset(auth, code, newPass);
export const updateDisplayName = (name: string) => {
  if (auth.currentUser) {
    return updateProfile(auth.currentUser, { displayName: name });
  }
  return Promise.reject('No user logged in');
};

export const reauthenticate = (password: string) => {
  const user = auth.currentUser;
  if (!user || !user.email) return Promise.reject('No user logged in');
  const credential = EmailAuthProvider.credential(user.email, password);
  return reauthenticateWithCredential(user, credential);
};

export const changePassword = (newPassword: string) => {
  const user = auth.currentUser;
  if (!user) return Promise.reject('No user logged in');
  return updatePassword(user, newPassword);
};

// Function to create a user without signing out the current admin
export const adminCreateUser = async (email: string, pass: string, displayName: string) => {
  const secondaryApp = initializeApp(firebaseConfig, 'Secondary');
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, pass);
    await updateProfile(userCredential.user, { displayName });
    await signOut(secondaryAuth);
    return userCredential.user;
  } finally {
    // Clean up secondary app
    const { deleteApp } = await import('firebase/app');
    await deleteApp(secondaryApp);
  }
};

export const logout = () => signOut(auth);
