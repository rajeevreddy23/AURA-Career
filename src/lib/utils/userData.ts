/**
 * Centralized User Data Scoping and Persistence Manager
 * Ensures 100% individual data isolation across students in AuraCareer.
 * All localStorage keys and state queries are strictly scoped to the user's UID.
 */

import { auth } from '@/lib/firebase/config';

export interface UserCertificate {
  id: string;
  courseId: string;
  courseName: string;
  level?: string;
  date: string;
  grade: string;
  score?: number;
  verificationId: string;
  skills: string[];
  studentName: string;
  studentEmail?: string;
  language?: string;
}

export interface UserEnrollment {
  courseId: string;
  courseTitle: string;
  level: string;
  enrolledAt: string;
  currentModuleIndex: number;
  currentSlideIndex: number;
  progress: number;
  lastActive?: string;
}

export interface UserDynamicStats {
  enrolledCount: number;
  inProgressCount: number;
  completedCount: number;
  studyHours: number;
  xpPoints: number;
  level: number;
  dailyStreak: number;
}

/**
 * Returns the active user's unique ID, or 'guest' if unauthenticated
 */
export function getEffectiveUid(explicitUid?: string | null): string {
  if (explicitUid && explicitUid.trim()) return explicitUid.trim();
  if (typeof window !== 'undefined' && auth.currentUser?.uid) {
    return auth.currentUser.uid;
  }
  return 'guest';
}

/**
 * Generates a strictly user-scoped storage key
 */
export function getUserStorageKey(key: string, explicitUid?: string | null): string {
  const uid = getEffectiveUid(explicitUid);
  return `aura_user_${uid}_${key}`;
}

/**
 * Retrieves all verified certificates issued specifically to this user
 */
export function getUserCertificates(explicitUid?: string | null): UserCertificate[] {
  if (typeof window === 'undefined') return [];
  const key = getUserStorageKey('certificates', explicitUid);
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * Saves a new certificate strictly to this user's account
 */
export function saveUserCertificate(cert: UserCertificate, explicitUid?: string | null): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const key = getUserStorageKey('certificates', uid);
  const current = getUserCertificates(uid);
  
  // Upsert certificate by verificationId or courseId
  const existingIdx = current.findIndex((c) => c.verificationId === cert.verificationId || c.id === cert.id);
  let updated: UserCertificate[];
  if (existingIdx >= 0) {
    updated = [...current];
    updated[existingIdx] = { ...updated[existingIdx], ...cert };
  } else {
    updated = [cert, ...current];
  }

  localStorage.setItem(key, JSON.stringify(updated));

  // Also update user's completed count in stats
  const stats = getUserStats(uid);
  stats.completedCount = updated.length;
  saveUserStats(stats, uid);
}

/**
 * Retrieves all course enrollments for this user
 */
export function getUserEnrollments(explicitUid?: string | null): Record<string, UserEnrollment> {
  if (typeof window === 'undefined') return {};
  const key = getUserStorageKey('enrollments', explicitUid);
  const raw = localStorage.getItem(key);
  if (!raw) return {};
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

/**
 * Saves an enrollment for this user
 */
export function saveUserEnrollment(
  courseId: string,
  enrollment: Partial<UserEnrollment>,
  explicitUid?: string | null
): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const key = getUserStorageKey('enrollments', uid);
  const all = getUserEnrollments(uid);
  const isNew = !all[courseId];

  const existing = all[courseId] || {
    courseId,
    courseTitle: enrollment.courseTitle || 'Course',
    level: enrollment.level || 'beginner',
    enrolledAt: new Date().toISOString(),
    currentModuleIndex: 0,
    currentSlideIndex: 0,
    progress: 0,
  };

  all[courseId] = {
    ...existing,
    ...enrollment,
    lastActive: new Date().toISOString(),
  };

  localStorage.setItem(key, JSON.stringify(all));
  if (isNew) logUserActivity({ type: 'enroll', title: `Enrolled in "${all[courseId].courseTitle}"`, xp: 25 }, uid);
}

/**
 * Gets progress percentage (0 - 100) for a specific course for this user
 */
export function getUserCourseProgress(courseId: string, explicitUid?: string | null): number {
  if (typeof window === 'undefined') return 0;
  const enrollments = getUserEnrollments(explicitUid);
  if (enrollments[courseId]?.progress !== undefined) {
    return enrollments[courseId].progress;
  }
  const progKey = getUserStorageKey(`progress_${courseId}`, explicitUid);
  const raw = localStorage.getItem(progKey);
  return raw ? parseInt(raw, 10) || 0 : 0;
}

/**
 * Saves progress percentage for a specific course for this user
 */
export function saveUserCourseProgress(
  courseId: string,
  progress: number,
  explicitUid?: string | null
): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const boundedProgress = Math.max(0, Math.min(100, Math.round(progress)));

  // Save standalone key
  const progKey = getUserStorageKey(`progress_${courseId}`, uid);
  localStorage.setItem(progKey, String(boundedProgress));

  // Also update inside enrollments record
  const enrollments = getUserEnrollments(uid);
  if (enrollments[courseId]) {
    enrollments[courseId].progress = boundedProgress;
    localStorage.setItem(getUserStorageKey('enrollments', uid), JSON.stringify(enrollments));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Real activity ledger (study time, streaks, XP, activity feed, resume score)
// ─────────────────────────────────────────────────────────────────────────────
export type ActivityType = 'lesson' | 'question' | 'quiz' | 'resume' | 'enroll' | 'certificate' | 'study' | 'cover-letter' | 'jobs';

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  title: string;
  detail?: string;
  xp?: number;
  at: string; // ISO
}

export interface UserActivityLedger {
  studySeconds: number;
  daily: Record<string, number>;      // YYYY-MM-DD -> seconds studied
  activeDays: string[];               // YYYY-MM-DD
  xp: number;                         // earned through activity
  lessonsCompleted: number;
  questionsAsked: number;
  quizzes: { score: number; total: number; topic: string; at: string }[];
  resume?: { score: number; at: string; label?: string; history: { score: number; at: string }[] };
  log: ActivityEntry[];
}

const EMPTY_LEDGER: UserActivityLedger = {
  studySeconds: 0, daily: {}, activeDays: [], xp: 0, lessonsCompleted: 0, questionsAsked: 0, quizzes: [], log: [],
};

export const dayKey = (d = new Date()) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export function getActivityLedger(explicitUid?: string | null): UserActivityLedger {
  if (typeof window === 'undefined') return { ...EMPTY_LEDGER };
  try {
    const raw = localStorage.getItem(getUserStorageKey('activity', explicitUid));
    if (!raw) return { ...EMPTY_LEDGER, daily: {}, activeDays: [], quizzes: [], log: [] };
    const parsed = JSON.parse(raw);
    return { ...EMPTY_LEDGER, ...parsed, daily: parsed.daily || {}, activeDays: parsed.activeDays || [], quizzes: parsed.quizzes || [], log: parsed.log || [] };
  } catch {
    return { ...EMPTY_LEDGER, daily: {}, activeDays: [], quizzes: [], log: [] };
  }
}

function saveLedger(ledger: UserActivityLedger, uid: string) {
  // keep storage bounded
  const days = Object.keys(ledger.daily).sort().slice(-60);
  ledger.daily = Object.fromEntries(days.map(d => [d, ledger.daily[d]]));
  ledger.activeDays = Array.from(new Set(ledger.activeDays)).sort().slice(-120);
  ledger.log = ledger.log.slice(0, 60);
  ledger.quizzes = ledger.quizzes.slice(-30);
  localStorage.setItem(getUserStorageKey('activity', uid), JSON.stringify(ledger));
  try { window.dispatchEvent(new CustomEvent('aura:activity', { detail: { uid } })); } catch { /* noop */ }
}

function markActive(ledger: UserActivityLedger) {
  const today = dayKey();
  if (!ledger.activeDays.includes(today)) ledger.activeDays.push(today);
}

/** Record an activity with optional XP; shows on the dashboard feed. */
export function logUserActivity(entry: Omit<ActivityEntry, 'id' | 'at'>, explicitUid?: string | null): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const ledger = getActivityLedger(uid);
  markActive(ledger);
  ledger.xp += entry.xp || 0;
  if (entry.type === 'lesson') ledger.lessonsCompleted += 1;
  if (entry.type === 'question') ledger.questionsAsked += 1;
  // Collapse repeated identical entries within 2 minutes
  const prev = ledger.log[0];
  if (prev && prev.type === entry.type && prev.title === entry.title && Date.now() - new Date(prev.at).getTime() < 120000) {
    prev.at = new Date().toISOString();
    prev.xp = (prev.xp || 0) + (entry.xp || 0);
  } else {
    ledger.log.unshift({ ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString() });
  }
  saveLedger(ledger, uid);
}

/** Add focused study time (seconds). 1 XP per full minute studied. */
export function trackStudySeconds(seconds: number, explicitUid?: string | null): void {
  if (typeof window === 'undefined' || seconds <= 0) return;
  const uid = getEffectiveUid(explicitUid);
  const ledger = getActivityLedger(uid);
  const today = dayKey();
  const before = Math.floor(ledger.studySeconds / 60);
  ledger.studySeconds += seconds;
  ledger.daily[today] = (ledger.daily[today] || 0) + seconds;
  ledger.xp += Math.floor(ledger.studySeconds / 60) - before;
  markActive(ledger);
  saveLedger(ledger, uid);
}

export function recordQuizResult(score: number, total: number, topic: string, explicitUid?: string | null): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const ledger = getActivityLedger(uid);
  ledger.quizzes.push({ score, total, topic, at: new Date().toISOString() });
  saveLedger(ledger, uid);
  logUserActivity({ type: 'quiz', title: `Quiz: ${topic}`, detail: `${score}/${total} correct`, xp: score * 10 }, uid);
}

export function recordResumeScore(score: number, label?: string, explicitUid?: string | null): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const ledger = getActivityLedger(uid);
  const at = new Date().toISOString();
  const history = [...(ledger.resume?.history || []), { score, at }].slice(-12);
  ledger.resume = { score, at, label, history };
  saveLedger(ledger, uid);
  logUserActivity({ type: 'resume', title: 'Resume analyzed', detail: `ATS score ${score}/100${label ? ` · ${label}` : ''}`, xp: 30 }, uid);
}

function computeStreak(days: string[]): number {
  if (!days.length) return 0;
  const set = new Set(days);
  const d = new Date();
  // streak still counts if the last active day was yesterday
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (set.has(dayKey(d))) { streak += 1; d.setDate(d.getDate() - 1); }
  return streak;
}

/** Minutes studied for each of the last `n` days (oldest first). */
export function getRecentStudyMinutes(n = 7, explicitUid?: string | null): { day: string; label: string; minutes: number }[] {
  const ledger = getActivityLedger(explicitUid);
  const out: { day: string; label: string; minutes: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = dayKey(d);
    out.push({ day: k, label: d.toLocaleDateString(undefined, { weekday: 'short' }), minutes: Math.round((ledger.daily[k] || 0) / 60) });
  }
  return out;
}

/**
 * Returns dynamic stats computed strictly from this user's real data
 */
export function getUserStats(explicitUid?: string | null): UserDynamicStats {
  if (typeof window === 'undefined') {
    return { enrolledCount: 0, inProgressCount: 0, completedCount: 0, studyHours: 0, xpPoints: 0, level: 1, dailyStreak: 0 };
  }
  const uid = getEffectiveUid(explicitUid);
  const enrollments = getUserEnrollments(uid);
  const certs = getUserCertificates(uid);
  const ledger = getActivityLedger(uid);
  const enrollmentList = Object.values(enrollments);
  const enrolledCount = enrollmentList.length;
  const completedCount = Math.max(certs.length, enrollmentList.filter((e) => e.progress >= 100).length);
  const inProgressCount = enrollmentList.filter((e) => e.progress < 100).length;
  const xpPoints = ledger.xp + completedCount * 500;
  return {
    enrolledCount,
    inProgressCount,
    completedCount,
    studyHours: Math.round((ledger.studySeconds / 3600) * 10) / 10,
    xpPoints,
    level: Math.max(1, Math.floor(xpPoints / 1000) + 1),
    dailyStreak: computeStreak(ledger.activeDays),
  };
}

/**
 * Kept for compatibility — stats are now derived from the activity ledger.
 */
export function saveUserStats(_stats: Partial<UserDynamicStats>, _explicitUid?: string | null): void {
  /* derived values are no longer persisted */
}

/**
 * Recalculates stats based on enrollments, certificates and activity
 */
export function recalculateUserStats(uid: string): UserDynamicStats {
  return getUserStats(uid);
}

/**
 * Gets the preferred display name for certificates and dashboard
 */
export function getUserStudentName(explicitUid?: string | null, fallback?: string): string {
  if (typeof window === 'undefined') return fallback || 'Student';
  const uid = getEffectiveUid(explicitUid);
  const key = getUserStorageKey('student_name', uid);
  const saved = localStorage.getItem(key);
  if (saved && saved.trim()) return saved.trim();

  if (auth.currentUser?.displayName) return auth.currentUser.displayName;
  if (auth.currentUser?.email) return auth.currentUser.email.split('@')[0];

  return fallback || 'Student';
}

/**
 * Saves customized certificate student name
 */
export function saveUserStudentName(name: string, explicitUid?: string | null): void {
  if (typeof window === 'undefined') return;
  const uid = getEffectiveUid(explicitUid);
  const key = getUserStorageKey('student_name', uid);
  localStorage.setItem(key, name.trim());
}

/**
 * Issues a verified credential for a student
 */
export function issueCredentialForStudent(
  courseId: string,
  courseTitle: string,
  grade = 'A+ (Honors)',
  score: number | null = 98,
  skills: string[] = ['System Architecture', 'Algorithms', 'Engineering'],
  explicitUid?: string | null,
  studentName?: string
): UserCertificate {
  const uid = getEffectiveUid(explicitUid);
  const resolvedName = studentName || getUserStudentName(uid);
  const verificationHash = `AURA-CERT-${courseId.toUpperCase().slice(0, 4)}-${Math.random().toString(36).substring(2, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

  const cert: UserCertificate = {
    id: `cert-${courseId}-${Date.now()}`,
    courseId,
    courseName: courseTitle,
    level: 'Mastery',
    date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    grade,
    score: score ?? undefined,
    verificationId: verificationHash,
    skills,
    studentName: resolvedName,
    studentEmail: auth.currentUser?.email || undefined,
  };

  saveUserCertificate(cert, uid);
  saveUserCourseProgress(courseId, 100, uid);
  return cert;
}
