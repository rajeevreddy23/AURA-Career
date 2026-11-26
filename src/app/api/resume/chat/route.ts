import { NextRequest, NextResponse } from 'next/server';
import { generateLLMText } from '@/lib/ai/llm';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { message, resumeText, history } = await req.json();
    if (!message || typeof message !== 'string') {
      return NextResponse.json({ success: false, error: 'Message is required' }, { status: 400 });
    }
    const systemPrompt = `You are an expert career coach and resume advisor on the AuraCareer platform. You have analyzed the user's resume and are now having a conversation about it. Be specific, actionable, and encouraging. Reference specific parts of their resume when giving advice. Use markdown formatting for clarity.\n\nUser's Resume:\n${String(resumeText || '').slice(0, 12000)}`;
    const transcript = (Array.isArray(history) ? history : []).slice(-10)
      .map((h: any) => `${h.role === 'model' || h.role === 'assistant' ? 'Coach' : 'Candidate'}: ${h.parts?.[0]?.text || h.content || h.text || ''}`)
      .join('\n');
    const text = await generateLLMText(systemPrompt, `${transcript ? `${transcript}\n` : ''}Candidate: ${message}\nCoach:`, { temperature: 0.7, maxTokens: 2048, deadlineAt: Date.now() + 40000 }).catch(() => null);
    return NextResponse.json({ success: true, response: text || 'Sorry, I could not reach the AI coach just now. Please try again in a moment.' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Chat failed' }, { status: 500 });
  }
}
