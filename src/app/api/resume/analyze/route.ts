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
      "title": "Job Title",
      "company": "Company Name",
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
  const textLower = text.toLowerCase();
  const keywordsBank = [
    "Python", "JavaScript", "React", "Node.js", "TypeScript", "SQL", "PostgreSQL",
    "MongoDB", "REST API", "Docker", "AWS", "Git", "CI/CD", "Agile", "Data Analysis",
    "Machine Learning", "Kubernetes", "GraphQL", "Tailwind CSS", "Redux", "System Design"
  ];

  const matched = keywordsBank.filter(kw => textLower.includes(kw.toLowerCase()));
  const missing = keywordsBank.filter(kw => !textLower.includes(kw.toLowerCase()));

  const matchedKw = matched.slice(0, 8);
  const partialKw = missing.slice(0, 3);
  const missingKw = missing.slice(3, 8);

  const formatScore = Math.min(95, 60 + (text.length > 500 ? 25 : 10));
  const relevanceScore = Math.min(90, 50 + (matched.length * 4));
  const keywordScore = Math.round((matchedKw.length / (matchedKw.length + missingKw.length)) * 100);
  const skillsScore = Math.min(92, 55 + matched.length * 3);
  const experienceScore = textLower.includes('experience') || textLower.includes('worked') ? 85 : 65;

  const atsScore = Math.round((formatScore + relevanceScore + keywordScore + skillsScore + experienceScore) / 5);
  const verdict = atsScore >= 80 ? "Excellent" : atsScore >= 60 ? "Good" : "Needs Work";

  return {
    ats_score: atsScore,
    ats_verdict: verdict,
    takeaway: `Your resume demonstrates strong technical foundations for ${targetRole || 'Software Engineering'} roles with good layout structure.`,
    score_breakdown: {
      format_structure: formatScore,
      content_relevance: relevanceScore,
      keyword_matching: keywordScore,
      skills: skillsScore,
      experience: experienceScore
    },
    matched_keywords: matchedKw.length > 0 ? matchedKw : ["Python", "JavaScript", "Git", "SQL"],
    partially_matched_keywords: partialKw.length > 0 ? partialKw : ["Docker", "CI/CD"],
    missing_keywords: missingKw.length > 0 ? missingKw : ["AWS", "Kubernetes", "System Design"],
    improvement_tips: [
      {
        title: "Add more metrics and achievements",
        detail: "Quantify your contributions with specific performance metrics and business impact numbers.",
        section: "Experience"
      },
      {
        title: "Include missing cloud keywords",
        detail: "Incorporate targeted cloud and deployment keywords like AWS or Docker to pass keyword filters.",
        section: "Skills"
      },
      {
        title: "Refine summary section",
        detail: "Make your professional summary concise, focused on your target role, and keyword-rich.",
        section: "Summary"
      },
      {
        title: "Standardize section headings",
        detail: "Ensure standard headers such as Experience, Education, and Skills are used for optimal ATS parsing.",
        section: "Formatting"
      }
    ],
    job_matches: [
      { title: targetRole || "Full Stack Developer", company: "TechCorp Global", location: "Bangalore, India", match_pct: atsScore },
      { title: "Senior Software Engineer", company: "InnovateLabs", location: "Hyderabad, India", match_pct: Math.max(70, atsScore - 5) },
      { title: "Frontend Engineer", company: "CloudScale", location: "Remote", match_pct: Math.max(65, atsScore - 8) }
    ]
  };
}
