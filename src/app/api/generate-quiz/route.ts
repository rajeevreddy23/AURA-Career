import { NextRequest, NextResponse } from 'next/server';
import { generateStructuredJSON } from '@/lib/ai/llm';

export const maxDuration = 60;

export interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface GenerateQuizPayload {
  topic?: string;
  courseTitle?: string;
  chatHistory?: Array<{ title?: string; explanation?: string }>;
  count?: number;
  lessonContext?: string;
}

interface QuizResponse {
  quizTitle: string;
  questions: QuizQuestion[];
}

export async function POST(req: NextRequest) {
  try {
    const body: GenerateQuizPayload = await req.json();
    const topic = body.topic || 'Computer Science & Software Engineering';
    const courseTitle = body.courseTitle || 'Masterclass';
    const count = Math.max(3, Math.min(20, Number(body.count) || 20));
    const lessonContext = (body.lessonContext || '').slice(0, 2500);
    const historyText = (body.chatHistory || [])
      .map((h, i) => `Concept ${i + 1}: ${h.title || ''} - ${h.explanation?.slice(0, 150) || ''}`)
      .join('\n');

    const systemPrompt = `You are Professor AURA. Generate a comprehensive ${count}-question multiple-choice diagnostic quiz based on the user's current classroom lesson on "${topic}" (Course: "${courseTitle}").

Recent classroom discussions and topics covered:
${historyText || topic}
${lessonContext ? `\nLesson content on the board right now:\n${lessonContext}\n` : ''}
CRITICAL RULES:
1. Generate EXACTLY ${count} distinct, high-quality multiple choice questions (numbered 1 to ${count}).
2. Each question MUST have exactly 4 options labeled A, B, C, D.
3. Provide the zero-based index of the correct answer (0 for A, 1 for B, 2 for C, 3 for D).
4. Include a concise 1-sentence explanation for why that answer is correct.
5. Base the questions directly on the lesson concepts provided.

Respond ONLY as valid JSON in this exact structure:
{
  "quizTitle": "Comprehensive Diagnostic Quiz on ${topic}",
  "questions": [
    {
      "id": 1,
      "question": "Clear, precise technical question 1?",
      "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4"],
      "correctIndex": 0,
      "explanation": "Detailed reason why Option A is correct."
    }
  ]
}`;

    const userPrompt = `Generate a ${count}-question quiz for "${topic}". Ensure there are ${count} questions in the "questions" array.`;

    const quizData = await generateStructuredJSON<QuizResponse>(
      systemPrompt,
      userPrompt,
      () => { throw new Error("AI_UNAVAILABLE"); },
      { requiredKeys: ['questions'] }
    );

    if (!(quizData?.questions && quizData.questions.length >= Math.min(count, 10))) {
      return NextResponse.json({ success: false, error: 'The AI service did not return a valid quiz. Please try again.' }, { status: 503 });
    }
    // models sometimes send the right answer as "2" or as a 1-based number, which marked every answer wrong
    const validQuestions = quizData.questions
      .map((q: any) => {
        const opts = Array.isArray(q?.options) ? q.options : [];
        let idx = Number(q?.correctIndex);
        if (!Number.isInteger(idx) && typeof q?.correctIndex === 'string') idx = 'ABCD'.indexOf(q.correctIndex.trim().toUpperCase()[0]);
        if (Number.isInteger(idx) && idx === opts.length) idx = opts.length - 1; // 1-based answer on the last option
        return { ...q, options: opts, correctIndex: idx };
      })
      .filter((q: any) => q.question && q.options.length >= 2 && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length)
      .slice(0, count);
    if (validQuestions.length === 0) {
      return NextResponse.json({ success: false, error: 'The AI service did not return a valid quiz. Please try again.' }, { status: 503 });
    }

    return NextResponse.json({
      success: true,
      quizTitle: quizData?.quizTitle || `Diagnostic Quiz: ${topic}`,
      questions: validQuestions,
    });

  } catch (error: any) {
    console.error('Quiz generation error:', error);
    return NextResponse.json({ success: false, error: 'Quiz generation failed. Please try again.' }, { status: 503 });
  }
}
