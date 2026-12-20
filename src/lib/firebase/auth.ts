import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  GoogleAuthProvider,
  GithubAuthProvider,
  OAuthProvider,
  PhoneAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  multiFactor,
  PhoneMultiFactorGenerator,
  User,
  UserCredential,
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, setAuthPersistence } from './config';
import type { UserProfile, UserSettings } from '@/types';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const githubProvider = new GithubAuthProvider();
githubProvider.setCustomParameters({ prompt: 'select_account' });

const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.setCustomParameters({
  prompt: 'select_account',
  tenant: 'consumers',
});

const defaultSettings: UserSettings = {
  theme: 'system',
  language: 'en',
  fontSize: 'medium',
  highContrast: false,
  reducedMotion: false,
  classroomStyle: 'whiteboard',
  voiceEnabled: true,
  voiceSpeed: 1,
  voicePitch: 1,
  voiceGender: 'female',
  ambientSound: 'none',
  notifications: {
    push: true,
    email: true,
    sms: false,
    courseUpdates: true,
    reminders: true,
    achievements: true,
    community: true,
    marketing: false,
    quietHours: { start: '22:00', end: '08:00' },
  },
  keyboardShortcuts: true,
  autoNotes: true,
  autoCaptions: true,
};

/** Profile writes never fail a sign-in: the account is already signed in at this point. */
const createUserProfile = async (user: User, additionalData?: Partial<UserProfile>) => {
  try {
    await writeUserProfile(user, additionalData);
  } catch (err) {
    console.warn('[auth] could not save the user profile:', err);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('aura-profile-updated'));
};

const writeUserProfile = async (user: User, additionalData?: Partial<UserProfile>) => {
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    const userProfile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'Learner',
      photoURL: user.photoURL || '',
      role: 'student',
      createdAt: new Date(),
      lastLogin: new Date(),
      emailVerified: user.emailVerified,
      phoneNumber: user.phoneNumber || null,
      settings: defaultSettings,
      learningPreferences: {
        preferredLearningStyle: 'visual',
        codingExperience: 'beginner',
        studySchedule: {
          daysPerWeek: 5,
          hoursPerDay: 1,
          preferredTime: 'evening',
          reminders: true,
          reminderTime: '09:00',
        },
        goals: [],
        weakConcepts: [],
        strongConcepts: [],
        preferredExamples: [],
        interests: [],
      },
      statistics: {
        totalCoursesEnrolled: 0,
        totalCoursesCompleted: 0,
        totalLessonsCompleted: 0,
        totalStudyTime: 0,
        totalQuizzesTaken: 0,
        totalQuizzesPassed: 0,
        totalProjectsCompleted: 0,
        totalCertificatesEarned: 0,
        dailyStreak: 0,
        longestStreak: 0,
        xpPoints: 0,
        currentLevel: 1,
        achievements: [],
        badges: [],
      },
      ...additionalData,
    };

    await setDoc(userRef, {
      ...userProfile,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
    });
  } else {
    await updateDoc(userRef, {
      lastLogin: serverTimestamp(),
    });
  }
};

export const registerWithEmail = async (
  email: string,
  password: string,
  displayName: string
): Promise<UserCredential> => {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(credential.user, { displayName });
  await sendEmailVerification(credential.user);
  await createUserProfile(credential.user, { displayName });
  return credential;
};

export const loginWithEmail = async (
  email: string,
  password: string,
  rememberMe: boolean = false
): Promise<UserCredential> => {
  await setAuthPersistence(rememberMe);
  const credential = await signInWithEmailAndPassword(auth, email, password);
  await createUserProfile(credential.user);
  return credential;
};

export const loginWithGoogle = async (): Promise<UserCredential> => {
  const credential = await signInWithPopup(auth, googleProvider);
  await createUserProfile(credential.user);
  return credential;
};

export const loginWithGithub = async (): Promise<UserCredential> => {
  const credential = await signInWithPopup(auth, githubProvider);
  await createUserProfile(credential.user);
  return credential;
};

export const loginWithMicrosoft = async (): Promise<UserCredential> => {
  const credential = await signInWithPopup(auth, microsoftProvider);
  await createUserProfile(credential.user);
  return credential;
};

export const loginWithPhone = async (
  phoneNumber: string,
  applicationVerifier: RecaptchaVerifier
) => {
  const credential = await signInWithPhoneNumber(auth, phoneNumber, applicationVerifier);
  return credential;
};

export const resetPassword = async (email: string) => {
  await sendPasswordResetEmail(auth, email);
};

export const verifyEmail = async (user: User) => {
  await sendEmailVerification(user);
};

export const logout = async () => {
  await signOut(auth);
};

export const updateUserProfile = async (uid: string, data: Partial<UserProfile>) => {
  const userRef = doc(db, 'users', uid);
  await updateDoc(userRef, { ...data, updatedAt: serverTimestamp() });
};

export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    return userSnap.data() as UserProfile;
  }
  return null;
};

export const setupRecaptcha = (containerId: string): RecaptchaVerifier => {
  return new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
    callback: () => {},
  });
};

export const enrollMFA = async (user: User, phoneNumber: string) => {
  const authInstance = auth;
  const multiFactorSession = await multiFactor(authInstance).getSession();
  const phoneInfoOptions = {
    phoneNumber,
    session: multiFactorSession,
  };
  const phoneAuthProvider = new PhoneAuthProvider(authInstance);
  const verificationId = await phoneAuthProvider.verifyPhoneNumber(
    phoneInfoOptions,
    new RecaptchaVerifier(authInstance, 'recaptcha-container', { size: 'invisible' })
  );
  return verificationId;
};

export const completeMFAEnrollment = async (
  verificationId: string,
  verificationCode: string,
  displayName: string
) => {
  const authInstance = auth;
  const phoneAuthCredential = PhoneAuthProvider.credential(
    verificationId,
    verificationCode
  );
  const multiFactorAssertion = PhoneMultiFactorGenerator.assertion(
    phoneAuthCredential
  );
  await multiFactor(authInstance).enroll(multiFactorAssertion, displayName);
};

/** Turns Firebase auth error codes into a sentence a user can act on. */
export function authErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const code = String((error as { code?: string })?.code || '');
  const map: Record<string, string> = {
    'auth/invalid-email': 'That email address is not valid.',
    'auth/missing-email': 'Enter your email address.',
    'auth/user-not-found': 'No account uses that email.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/invalid-login-credentials': 'Wrong email or password.',
    'auth/email-already-in-use': 'An account already uses that email. Try logging in.',
    'auth/weak-password': 'Choose a stronger password (at least 6 characters).',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'Network error. Check your connection.',
    'auth/popup-closed-by-user': 'The sign-in window was closed before finishing.',
    'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
    'auth/account-exists-with-different-credential': 'This email is already linked to a different sign-in method.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled for AuraCareer yet.',
    'auth/unauthorized-domain': 'Sign-in is not allowed from this web address.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Sign-in is not configured on this deployment.',
    'auth/requires-recent-login': 'For security, log out and log back in, then try again.',
    'auth/no-current-user': 'You are not signed in.',
  };
  return map[code] || fallback;
}

/**
 * Permanently deletes the signed-in user's Firebase account and profile.
 * Firebase refuses this if the last sign-in was long ago; that error has the
 * code 'auth/requires-recent-login' and the caller should ask the user to log in again.
 */
export const deleteCurrentAccount = async () => {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Not signed in'), { code: 'auth/no-current-user' });
  // Firebase only deletes an account signed in within the last few minutes. Check first, so the
  // profile isn't removed when the account delete is then refused.
  const last = Date.parse(user.metadata?.lastSignInTime || '');
  if (Number.isFinite(last) && Date.now() - last > 4 * 60 * 1000) {
    throw Object.assign(new Error('Sign in again first'), { code: 'auth/requires-recent-login' });
  }
  try { await deleteDoc(doc(db, 'users', user.uid)); } catch { /* profile may not exist or rules may block; the account delete below is what matters */ }
  await user.delete();
};
