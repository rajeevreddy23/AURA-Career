
/**
 * Checks a Firebase ID token sent as "Authorization: Bearer <token>".
 * Needs only the public project id: firebase-admin fetches Google's public signing keys itself.
 * Returns the user's uid, or null when the token is missing or not valid.
 */
export async function verifyRequestUser(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!token || !projectId) return null;
  try {
    const { getApps, initializeApp } = await import('firebase-admin/app');
    const { getAuth } = await import('firebase-admin/auth');
    const app = getApps().find(a => a.name === 'aura-verify') || initializeApp({ projectId }, 'aura-verify');
    const decoded = await getAuth(app).verifyIdToken(token);
    return decoded.uid || null;
  } catch {
    return null;
  }
}
