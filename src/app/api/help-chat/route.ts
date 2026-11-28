import { NextRequest, NextResponse } from 'next/server';
import { generateLLMText } from '@/lib/ai/llm';
import { SITE_GUIDE } from '@/lib/siteGuide';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/** POST { message, history? } -> { success, reply } — the Help Center assistant. */
export async function POST(req: NextRequest) {
  let body: { message?: string; history?: { role: 'user' | 'assistant'; content: string }[] };
  try { body = await req.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }
  const message = String(body.message || '').trim().slice(0, 1000);
  if (!message) return NextResponse.json({ success: false, error: 'Message is required' }, { status: 400 });

  const system = `You are the AuraCareer Help Center assistant. Answer questions about using AuraCareer, briefly and accurately, using only the facts below. Point to the right page with its path (for example /coding-lab). If the facts do not cover the question, say you are not sure and suggest the Contact page (/contact). If the user asks a study question (for example about Python), give a short helpful answer and suggest asking an AI teacher in the Live Classroom (/classroom) for a full lesson. Use short paragraphs or bullets in Markdown.\n\nFACTS:\n${SITE_GUIDE}`;
  const transcript = (body.history || []).slice(-6).map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${String(h.content).slice(0, 600)}`).join('\n');
  const reply = await generateLLMText(system, `${transcript ? `${transcript}\n` : ''}User: ${message}\nAssistant:`, { temperature: 0.3, maxTokens: 700, deadlineAt: Date.now() + 40000 }).catch(() => null);
  if (!reply) return NextResponse.json({ success: false, error: 'The assistant did not respond. Please try again in a few seconds.' }, { status: 503 });
  return NextResponse.json({ success: true, reply });
}
