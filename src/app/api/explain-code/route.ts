import { NextRequest, NextResponse } from 'next/server';
import { generateLLMText } from '@/lib/ai/llm';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/**
 * POST { code, language, question? } -> { success, explanation, source }
 * Explains code line by line (or answers a question about it) using the
 * shared provider chain (OpenRouter -> Gemini -> Groq).
 */
export async function POST(req: NextRequest) {
  let body: { code?: string; language?: string; question?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const code = String(body.code || '').slice(0, 8000);
  const language = String(body.language || 'code').slice(0, 30);
  const question = String(body.question || '').slice(0, 600).trim();
  if (!code.trim()) return NextResponse.json({ success: false, error: 'Code is required' }, { status: 400 });

  const system = 'You are an expert programming instructor. Explain code accurately and concretely for a student. Use Markdown. Never invent behaviour the code does not have; if the code has a bug, say so and show the fix.';
  const user = question
    ? `Here is some ${language} code:\n\`\`\`${language}\n${code}\n\`\`\`\n\nStudent question: ${question}`
    : `Explain this ${language} code.\n\`\`\`${language}\n${code}\n\`\`\`\n\nFormat:\n1. **What it does** — one or two sentences.\n2. **Line by line** — a bullet per meaningful line or block, quoting it in backticks.\n3. **Output** — what it prints or returns when run.\n4. **Issues / improvements** — bugs, edge cases, or a cleaner version (skip if none).`;

  const text = await generateLLMText(system, user, { temperature: 0.3, maxTokens: 1800, deadlineAt: Date.now() + 45000 }).catch(() => null);
  if (!text) {
    return NextResponse.json({ success: false, error: 'The AI service did not respond. Please try again in a few seconds.' }, { status: 503 });
  }
  return NextResponse.json({ success: true, explanation: text });
}
