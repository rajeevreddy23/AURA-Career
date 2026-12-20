import { NextRequest, NextResponse } from 'next/server';
import { generateStructuredJSON } from '@/lib/ai/llm';

// Allow up to 60 seconds for AI resume analysis
export const maxDuration = 60;

interface ResumeAnalysisResult {
  skills: string[];
  experienceLevel: 'entry' | 'mid' | 'senior' | 'lead';
  suggestedRoles: string[];
  summary: string;
  strengths: string[];
  improvements: string[];
  searchKeywords: string[];
  atsScore: number;
  atsGaps: string[];
}

export async function POST(request: NextRequest) {
  try {
    const { text } = await request.json();

    if (!text || !text.trim()) {
      return NextResponse.json(
        { success: false, error: 'No resume text content provided.' },
        { status: 400 }
      );
    }

    const systemPrompt = `You are an expert ATS resume analyst and principal career coach.
Thoroughly analyze the student's raw resume text and return a strictly grounded, accurate evaluation.

You MUST return a JSON object with this exact schema:
{
  "skills": ["Array of detected technical and soft skills (at least 6-12)"],
  "experienceLevel": "entry" | "mid" | "senior" | "lead",
  "suggestedRoles": ["Top 3-5 job roles the candidate is best qualified for"],
  "summary": "2-3 sentence executive summary accurately highlighting the candidate's core background and value proposition",
  "strengths": ["3-5 concrete strengths grounded directly in their projects/work"],
  "improvements": ["3-5 high-impact, actionable resume recommendations (metrics, impact verbs, structure)"],
  "searchKeywords": ["5-8 optimized search keywords for tech job searches"],
  "atsScore": number from 40 to 95 reflecting keyword density, formatting clarity, and quantified impact,
  "atsGaps": ["2-4 specific missing sections, metrics, or technical keywords that could improve ATS ranking"]
}

Return ONLY valid JSON without markdown fences.`;

    const userPrompt = `Resume text to analyze:\n${text.slice(0, 12000)}`;

    // No canned results: if the AI providers are unreachable we say so instead of showing made-up scores.
    const fallbackAnalysis = (): ResumeAnalysisResult => { throw new Error('AI_UNAVAILABLE'); };

    const analysis = await generateStructuredJSON<ResumeAnalysisResult>(
      systemPrompt,
      userPrompt,
      fallbackAnalysis,
      { requiredKeys: ['skills'] }
    );

    return NextResponse.json({
      success: true,
      data: { analysis, rawText: text.slice(0, 5000) },
    });
  } catch (error: any) {
    console.error('Resume analysis error:', error);
    const down = error?.message === 'AI_UNAVAILABLE';
    return NextResponse.json(
      { success: false, error: down ? 'The AI service is not reachable right now, so no analysis was produced. Please try again in a minute.' : (error?.message || 'Failed to analyze resume.') },
      { status: down ? 503 : 500 }
    );
  }
}
