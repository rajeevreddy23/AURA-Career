import { NextRequest, NextResponse } from 'next/server';
import { generateStructuredJSON } from '@/lib/ai/llm';

export const maxDuration = 60;

const num = (v: unknown, d = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : d; };
const strArr = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x)).filter(Boolean).slice(0, 25) : []);

/** Ensures the model output always matches the shape the UI renders. */
function normalizeAnalysis(a: any, text: string, role?: string, jd?: string) {
  const fb = generateFallbackAnalysis(text, role, jd) as any;
  const sb = a.score_breakdown || {};
  const breakdown = {
    format_structure: num(sb.format_structure, fb.score_breakdown.format_structure),
    content_relevance: num(sb.content_relevance, fb.score_breakdown.content_relevance),
    keyword_matching: num(sb.keyword_matching, fb.score_breakdown.keyword_matching),
    skills: num(sb.skills, fb.score_breakdown.skills),
    experience: num(sb.experience, fb.score_breakdown.experience),
  };
  const score = num(a.ats_score, Math.round(Object.values(breakdown).reduce((x, y) => x + y, 0) / 5));
  return {
    ...fb,
    ...a,
    ats_score: score,
    ats_verdict: ['Excellent', 'Good', 'Needs Work'].includes(a.ats_verdict) ? a.ats_verdict : score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : 'Needs Work',
    takeaway: String(a.takeaway || fb.takeaway),
    score_breakdown: breakdown,
    matched_keywords: strArr(a.matched_keywords),
    partially_matched_keywords: strArr(a.partially_matched_keywords),
    missing_keywords: strArr(a.missing_keywords),
    improvement_tips: Array.isArray(a.improvement_tips) && a.improvement_tips.length
      ? a.improvement_tips.slice(0, 10).map((t: any) => ({ title: String(t?.title || 'Improve this section'), detail: String(t?.detail || ''), section: String(t?.section || 'Experience') }))
      : fb.improvement_tips,
    job_matches: Array.isArray(a.job_matches) && a.job_matches.length
      ? a.job_matches.slice(0, 8).map((j: any) => ({ title: String(j?.title || 'Role'), company: String(j?.company || ''), location: String(j?.location || 'Remote'), match_pct: num(j?.match_pct, 70) }))
      : fb.job_matches,
  };
}

export async function POST(req: NextRequest) {
  try {
    const { resumeText, targetJobDescription, targetRole } = await req.json();

    if (!resumeText || typeof resumeText !== 'string' || resumeText.trim().length === 0) {
      return NextResponse.json(
        { error: 'No resume text provided. Please upload a valid PDF or paste your resume text.' },
        { status: 400 }
      );
    }

    const prompt = `You are an expert ATS (Applicant Tracking System) parser and resume evaluation engine.
Analyze the following resume against ATS standards and the provided job context.

Target Role (if specified): ${targetRole || 'Not specified (infer best role fit)'}
Target Job Description (if specified): ${targetJobDescription || 'Not specified'}

Resume Content:
"""
${resumeText}
"""

Return ONLY a JSON object with this exact JSON structure (no markdown tags, no wrapper formatting):
{
  "ats_score": number (0-100 score calculated based on format, relevance, keywords, skills, and experience),
  "ats_verdict": "Excellent" | "Good" | "Needs Work",
  "takeaway": "A concise one-line overall summary assessment of the candidate's resume.",
  "score_breakdown": {
    "format_structure": number (0-100),
    "content_relevance": number (0-100),
    "keyword_matching": number (0-100),
    "skills": number (0-100),
    "experience": number (0-100)
  },
  "matched_keywords": ["array of exact strings found in resume"],
  "partially_matched_keywords": ["array of related/partial keyword strings"],
  "missing_keywords": ["array of important missing industry/role keywords"],
  "improvement_tips": [
    {
      "title": "Short title",
      "detail": "Actionable advice detailing what to change",
      "section": "Experience" | "Skills" | "Summary" | "Education" | "Formatting"
    }
  ],
  "job_matches": [
    {
      "title": "Job title this resume fits",
      "company": "Kind of employer that hires for it, e.g. 'Fintech startups' or 'IT services firms' (never a specific company name)",
      "location": "City, Country or Remote",
      "match_pct": number (0-100)
    }
  ]
}`;

    let source: 'ai' | 'heuristic' = 'heuristic';
    const raw = await generateStructuredJSON<any>(
      prompt,
      'Analyze the resume now and return only the JSON object.',
      () => null as any,
      { temperature: 0.2, maxTokens: 4096, deadlineAt: Date.now() + 45000 }
    ).catch(() => null);
    if (raw && typeof raw === 'object' && raw.ats_score !== undefined) {
      source = 'ai';
      return NextResponse.json({ success: true, source, analysis: normalizeAnalysis(raw, resumeText, targetRole, targetJobDescription) });
    }

    // Heuristic Fallback Analysis if API key is not present or API call fails
    const fallbackAnalysis = generateFallbackAnalysis(resumeText, targetRole, targetJobDescription);
    return NextResponse.json({ success: true, source: 'heuristic', analysis: fallbackAnalysis });

  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Analysis failed' }, { status: 500 });
  }
}

function generateFallbackAnalysis(text: string, targetRole?: string, jobDesc?: string) {
  // Basic, deterministic keyword check used only when the AI analysis is unavailable.
  // It reports exactly what it finds and never invents keywords or job matches.
  const textLower = text.toLowerCase();
  const jdWords = (jobDesc || '').match(/[A-Za-z][A-Za-z+#.]{1,20}/g) || [];
  const keywordsBank = Array.from(new Set([
    "Python", "JavaScript", "React", "Node.js", "TypeScript", "SQL", "PostgreSQL",
    "MongoDB", "REST API", "Docker", "AWS", "Git", "CI/CD", "Agile", "Data Analysis",
    "Machine Learning", "Kubernetes", "GraphQL", "Tailwind CSS", "Redux", "System Design",
    ...jdWords.filter(w => /^[A-Z]/.test(w) && w.length > 2).slice(0, 15),
  ]));

  const has = (kw: string) => textLower.includes(kw.toLowerCase());
  const matched = keywordsBank.filter(has);
  const missing = keywordsBank.filter(kw => !has(kw));

  const sections = ['experience', 'education', 'skills', 'project'].filter(h => textLower.includes(h));
  const hasNumbers = /\d+\s?%|\$\s?\d|\d{2,}\+?\s(users|customers|requests|ms|hours)/i.test(text);
  const words = text.split(/\s+/).filter(Boolean).length;

  const formatScore = Math.min(95, 50 + sections.length * 10 + (words > 250 && words < 1100 ? 5 : 0));
  const keywordScore = Math.round((matched.length / Math.max(1, keywordsBank.length)) * 100);
  const relevanceScore = Math.min(90, 40 + matched.length * 5);
  const skillsScore = Math.min(92, 45 + matched.length * 4);
  const experienceScore = textLower.includes('experience') || textLower.includes('intern') ? (hasNumbers ? 80 : 65) : 50;

  const atsScore = Math.round((formatScore + relevanceScore + keywordScore + skillsScore + experienceScore) / 5);
  const verdict = atsScore >= 80 ? "Excellent" : atsScore >= 60 ? "Good" : "Needs Work";

  const tips = [
    !hasNumbers && { title: "Add numbers to your achievements", detail: "None of your bullets show a measurable result. Add figures such as users served, time saved, or accuracy reached.", section: "Experience" },
    missing.length > 0 && { title: "Cover more of the role's keywords", detail: `Not found in your resume: ${missing.slice(0, 6).join(', ')}. Add the ones you genuinely have.`, section: "Skills" },
    sections.length < 4 && { title: "Use standard section headings", detail: `Found: ${sections.join(', ') || 'none'}. ATS parsers look for Experience, Education, Skills and Projects.`, section: "Formatting" },
    (words < 250 || words > 1100) && { title: words < 250 ? "Add more detail" : "Shorten your resume", detail: `Your resume has about ${words} words. Aim for roughly 350–800 for one to two pages.`, section: "Formatting" },
  ].filter(Boolean);

  return {
    ats_score: atsScore,
    ats_verdict: verdict,
    takeaway: `Basic keyword check (the AI analysis was unavailable): ${matched.length} of ${keywordsBank.length} common ${targetRole ? `${targetRole} ` : ''}keywords found. Try again for a full AI review.`,
    score_breakdown: {
      format_structure: formatScore,
      content_relevance: relevanceScore,
      keyword_matching: keywordScore,
      skills: skillsScore,
      experience: experienceScore
    },
    matched_keywords: matched.slice(0, 12),
    partially_matched_keywords: [],
    missing_keywords: missing.slice(0, 10),
    improvement_tips: tips,
    job_matches: [],
  };
}
