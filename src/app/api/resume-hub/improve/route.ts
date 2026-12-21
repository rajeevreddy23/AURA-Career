import { NextRequest, NextResponse } from 'next/server';
import { generateLLMText } from '@/lib/ai/llm';

export const maxDuration = 60;

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

function buildLocalImprovement(section: string, content: string, mode: 'improve' | 'generate', background?: string): string {
  const clean = (content || '').trim();
  const base = clean || background || 'Professional experience in a growing team.';

  if (mode === 'improve') {
    if (section.toLowerCase().includes('summary')) {
      return `Results-driven professional with experience building reliable digital products and collaborating across cross-functional teams. Skilled in delivering measurable impact, solving complex problems, and communicating clearly with stakeholders. ${base}`;
    }

    if (section.toLowerCase().includes('skill')) {
      const inferred = base
        .split(/[,;|\n]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8)
        .join(', ');
      return inferred || 'Problem solving, teamwork, communication, adaptability, analytics, project delivery';
    }

    if (section.toLowerCase().includes('experience')) {
      return `Delivered high-quality work in fast-paced environments by owning key responsibilities, collaborating with stakeholders, and improving outcomes through consistent execution. ${base}`;
    }

    return `Professional ${section} content written to be clear, ATS-friendly, and impactful. ${base}`;
  }

  return `Generated professional ${section} content tailored for ATS-friendly resumes and aligned with your background. ${base}`;
}

async function improveWithAI(section: string, content: string, mode: 'improve' | 'generate', background?: string): Promise<string> {
  let prompt = '';

  if (mode === 'improve') {
    prompt = `Improve this ${section} section of a resume. Make it ATS-friendly, professional, and impactful. Use strong action verbs. Keep every fact, number, name and date exactly as written; never add numbers, percentages, results or experience that are not in the current content. Where a number would help, leave a placeholder like [X%] for the user to fill in. Return only the improved text, no extra commentary.

Section: ${section}
Current content: ${content}`;
  } else {
    prompt = `Generate a professional ${section} section for a resume based on this background description. Make it ATS-friendly. Use only facts from the background; never invent numbers, employers, titles or results. Return only the generated text, no extra commentary.

Section: ${section}
Background: ${background || content}`;
  }

  // The AI providers first: the backend on Render's free plan can take ~50 s to wake up and
  // returns canned text when its own models fail, which used to overwrite the user's section.
  const text = await generateLLMText(
    'You are an expert resume writer and ATS optimisation specialist. Return only the requested resume text.',
    prompt,
    { temperature: 0.6, maxTokens: 1200, deadlineAt: Date.now() + 30000 }
  ).catch(() => null);
  if (text) return text.replace(/^```\w*\n?|```$/g, '').trim();

  if (BACKEND_URL) {
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/agents/resume/improve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, content, mode, background }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data?.data?.improved) return data.data.improved;
      }
    } catch {
      // fall through
    }
  }

  throw new Error('AI_UNAVAILABLE');
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { section, content, mode, background } = body;

    if (!section || !(content || background)) {
      return NextResponse.json(
        { success: false, error: 'Write something in this section first, or describe your background.' },
        { status: 400 }
      );
    }

    const improved = await improveWithAI(section, content, mode || 'improve', background);

    return NextResponse.json({
      success: true,
      data: { improved },
    });
  } catch (error: any) {
    const down = error?.message === 'AI_UNAVAILABLE';
    return NextResponse.json(
      { success: false, error: down ? 'The AI service is not reachable right now. Please try again in a minute.' : (error?.message || 'Failed to improve content.') },
      { status: down ? 503 : 500 }
    );
  }
}
