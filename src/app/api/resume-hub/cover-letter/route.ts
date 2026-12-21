import { NextRequest, NextResponse } from 'next/server';
import { generateLLMText } from '@/lib/ai/llm';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { resumeText, jobTitle, company, location, jobDescription, tone = 'Professional' } = await req.json();

    if (!resumeText || !jobTitle) {
      return NextResponse.json(
        { success: false, error: 'Resume text and target job title are required.' },
        { status: 400 }
      );
    }


    const prompt = `You are a world-class career strategist and expert executive resume/cover-letter writer.
Write an outstanding, highly tailored, ATS-optimized cover letter for the following job opportunity.

Job Details:
- Role Title: ${jobTitle}
- Company: ${company || 'Target Company'}
- Location: ${location || 'Remote / Not specified'}
- Job Description:
"""
${jobDescription || 'Standard requirements for ' + jobTitle}
"""

Candidate Resume / Background Context:
"""
${resumeText.slice(0, 10000)}
"""

Tone / Style: ${tone}

Formatting & Content Requirements:
1. Include professional header placeholder [Your Name, Email, Phone, Date].
2. Add a compelling opening hook explaining enthusiasm for ${company || 'the team'} and the ${jobTitle} role.
3. Highlight 2-3 achievements and relevant skills that the candidate's resume actually states and that match the key requirements in the job description.
   Use ONLY facts written in the candidate background above. Never invent numbers, percentages, employers, job titles, project names, years of experience or results.
   Use a number only if that exact number appears in the background. If the background is short, write about the listed skills and leave a clearly marked placeholder such as [Add a specific result from your project here] instead of making one up.
4. Express alignment with the company's mission and growth goals.
5. Conclude with a strong, proactive call-to-action requesting an interview.
6. Keep the length concise, impactful, and around 300-450 words.

Return ONLY the complete cover letter text with clean markdown formatting. No conversational meta-commentary before or after.`;

    const coverLetter = await generateLLMText(
      'You are an expert career coach who writes tailored, specific cover letters. You never invent facts, metrics or experience that the candidate did not give you.',
      prompt,
      { temperature: 0.4, maxTokens: 2048, deadlineAt: Date.now() + 40000 }
    ).catch(() => null);
    if (coverLetter && coverLetter.trim()) {
      return NextResponse.json({ success: true, coverLetter: coverLetter.trim(), source: 'ai' });
    }

    return NextResponse.json(
      { success: false, error: 'The AI service is not reachable right now, so no cover letter was written. Please try again in a minute.' },
      { status: 503 }
    );

  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to generate cover letter.' },
      { status: 500 }
    );
  }
}

function generateFallbackCoverLetter(resumeText: string, jobTitle: string, company?: string, tone?: string): string {
  const companyName = company || 'your organization';
  return `[Your Full Name]
[Your Email Address] | [Your Phone Number] | [Your Location]
${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}

Hiring Manager
${companyName}

RE: Application for ${jobTitle} Position

Dear Hiring Manager,

I am writing to express my strong interest in the ${jobTitle} position at ${companyName}. With a strong background demonstrated in my technical work, hands-on project delivery, and commitment to continuous learning, I am eager to contribute to your team's success.

Throughout my experience, I have developed expertise in software development, problem solving, and system design. My background closely aligns with the requirements of the ${jobTitle} role, particularly in delivering high-impact technical solutions, collaborating across functional teams, and maintaining code quality.

Key highlights of what I bring to ${companyName} include:
- Proven ability to write scalable, maintainable code and deliver feature requirements on schedule.
- Experience applying modern development practices, continuous integration, and user-centric design principles.
- Strong analytical skills and dedication to solving complex engineering challenges efficiently.

I admire ${companyName}'s innovation and dedication to technical excellence, and I would welcome the opportunity to bring my skills, drive, and enthusiasm to your team.

Thank you for your time and consideration. I look forward to the possibility of discussing how my experience and qualifications fit your team's needs.

Sincerely,

[Your Full Name]`;
}
