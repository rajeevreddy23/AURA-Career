'use client';

import { getActivityLedger, getUserCertificates, getUserEnrollments, getUserStorageKey, dayKey } from '@/lib/utils/userData';
import { getNotificationPrefs, type NotificationPrefs } from '@/lib/preferences';

export type NotificationKind = 'Learning' | 'Achievement' | 'Community' | 'AI';
export interface AppNotification {
  id: string;          // stable, so read / dismissed state survives reloads
  kind: NotificationKind;
  title: string;
  description: string;
  at: string;          // ISO time the underlying event happened
  actionUrl?: string;
  actionLabel?: string;
  read: boolean;
}

const PREF_FOR: Record<NotificationKind, keyof NotificationPrefs> = { Learning: 'learning', Achievement: 'achievements', Community: 'community', AI: 'suggestions' };

function readSet(name: string, uid?: string | null): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(getUserStorageKey(name, uid)) || '[]')); } catch { return new Set(); }
}
function writeSet(name: string, set: Set<string>, uid?: string | null) {
  try { localStorage.setItem(getUserStorageKey(name, uid), JSON.stringify(Array.from(set).slice(-500))); } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent('aura:notifications')); } catch { /* noop */ }
}

/** Current study streak: consecutive active days ending today or yesterday. */
function streak(activeDays: string[]): number {
  const days = new Set(activeDays);
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function parseDate(s?: string): string {
  const t = s ? new Date(s) : null;
  return t && !isNaN(t.getTime()) ? t.toISOString() : new Date(0).toISOString();
}

/** Builds the list from the student's real progress in this browser. */
export function getNotifications(uid?: string | null): AppNotification[] {
  if (typeof window === 'undefined') return [];
  const prefs = getNotificationPrefs();
  const read = readSet('notifications_read', uid);
  const dismissed = readSet('notifications_dismissed', uid);
  const out: Omit<AppNotification, 'read'>[] = [];

  const enrollments = Object.values(getUserEnrollments(uid));
  const certs = getUserCertificates(uid);
  const ledger = getActivityLedger(uid);

  // Learning: courses in progress
  for (const e of enrollments) {
    const p = Math.round(e.progress || 0);
    if (p >= 100) continue;
    const near = p >= 80;
    out.push({
      id: `continue-${e.courseId}-${e.level}-${near ? 'near' : 'go'}`,
      kind: 'Learning',
      title: near ? `Almost done: ${e.courseTitle}` : `Continue ${e.courseTitle}`,
      description: near ? `You are ${p}% through. Finish it to earn your certificate.` : `You are ${p}% through the ${e.level} level.`,
      at: parseDate(e.lastActive || e.enrolledAt),
      actionUrl: `/classroom?courseId=${encodeURIComponent(e.courseId)}&level=${encodeURIComponent(e.level)}`,
      actionLabel: 'Continue',
    });
  }

  // Achievements
  for (const c of certs) {
    out.push({ id: `cert-${c.id}`, kind: 'Achievement', title: 'Certificate earned', description: `You completed ${c.courseName}.`, at: parseDate(c.date), actionUrl: '/certificates', actionLabel: 'View certificate' });
  }
  const s = streak(ledger.activeDays);
  if (s >= 2) out.push({ id: `streak-${s}-${dayKey()}`, kind: 'Achievement', title: `${s}-day study streak`, description: 'Study today to keep it going.', at: new Date().toISOString(), actionUrl: '/classroom', actionLabel: 'Study now' });
  for (const q of ledger.quizzes.slice(-5)) {
    if (q.total > 0 && q.score / q.total >= 0.8) out.push({ id: `quiz-good-${q.at}`, kind: 'Achievement', title: `Quiz score ${q.score}/${q.total}`, description: `Strong result on "${q.topic}".`, at: parseDate(q.at) });
  }

  // Community: replies from other people on your posts
  try {
    const posts: { id: number; title: string; mine?: boolean; author: string; replies: { id: number; author: string; at: string }[] }[] = JSON.parse(localStorage.getItem('aura_community_v2') || '[]');
    for (const p of posts.filter(p => p.mine)) {
      const others = p.replies.filter(r => r.author !== p.author);
      if (others.length) {
        const last = others[others.length - 1];
        out.push({ id: `reply-${p.id}-${others.length}`, kind: 'Community', title: `${others.length} ${others.length === 1 ? 'reply' : 'replies'} on your discussion`, description: `"${p.title}" — latest from ${last.author}.`, at: parseDate(last.at), actionUrl: '/community', actionLabel: 'Read replies' });
      }
    }
  } catch { /* no community data */ }

  // Suggestions
  const weak = ledger.quizzes.slice(-5).filter(q => q.total > 0 && q.score / q.total < 0.6).pop();
  if (weak) out.push({ id: `review-${weak.at}`, kind: 'AI', title: `Review: ${weak.topic}`, description: `You scored ${weak.score}/${weak.total}. Ask a teacher to go over it again.`, at: parseDate(weak.at), actionUrl: `/classroom?topic=${encodeURIComponent(weak.topic)}`, actionLabel: 'Review with a teacher' });
  if (!enrollments.length) out.push({ id: 'start-first-course', kind: 'AI', title: 'Start your first course', description: 'Pick a course and level to begin learning.', at: new Date(0).toISOString(), actionUrl: '/courses', actionLabel: 'Browse courses' });
  if (!ledger.resume) out.push({ id: 'resume-first-score', kind: 'AI', title: 'Check your resume', description: 'Upload your resume for an ATS score and specific fixes.', at: new Date(0).toISOString(), actionUrl: '/resume-hub', actionLabel: 'Open Resume Hub' });

  return out
    .filter(n => prefs[PREF_FOR[n.kind]] && !dismissed.has(n.id))
    .map(n => ({ ...n, read: read.has(n.id) }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function markNotificationsRead(ids: string[], uid?: string | null) {
  const s = readSet('notifications_read', uid); ids.forEach(i => s.add(i)); writeSet('notifications_read', s, uid);
}
export function dismissNotifications(ids: string[], uid?: string | null) {
  const s = readSet('notifications_dismissed', uid); ids.forEach(i => s.add(i)); writeSet('notifications_dismissed', s, uid);
}
export function unreadNotificationCount(uid?: string | null): number {
  return getNotifications(uid).filter(n => !n.read).length;
}
