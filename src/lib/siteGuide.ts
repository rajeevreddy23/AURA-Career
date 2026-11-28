/**
 * Plain-language facts about how AuraCareer works. Used by the Help Center FAQ
 * and given to the help assistant so its answers match the real product.
 */
export const SITE_GUIDE = `AuraCareer is an AI learning and career platform (Next.js web app).

Pages:
- /courses — 12 courses (Python, Deep Learning, Full-Stack Web, Data Science, Cybersecurity, Business Strategy, Calculus & Linear Algebra, Cloud & AWS, UI/UX, Financial Modeling, NLP, Physics). Open a course, pick Beginner / Intermediate / Advanced, and it opens the Live Classroom.
- /select-teacher and /classroom — Live Classroom. Five AI teachers, each with a different style: Pravalika (Professor: definitions, worked example, check for understanding), Navya (Friend: everyday analogies), Srihita (Simplifier: one idea at a time, visual steps), Madhu (Coach: practice challenges and hints), Rajeev (Expert: engineering trade-offs and edge cases). Type or speak a question (mic needs Chrome or Edge). Answers stream onto a board and the teacher reads them aloud; mute with the speaker button. You can switch teachers mid-class, run code blocks, take a quiz on what you asked, and download class notes as Markdown.
- /coding-lab — editor that really runs code: Python (in the browser with Pyodide), JavaScript, TypeScript, HTML/CSS live preview, SQL (SQLite in the browser), and Java / C++ / Go / Rust (compiled by the Compiler Explorer service). "AI Explain" explains the code. Practice challenges load starter code. Copy, reset and download buttons are in the toolbar.
- /resume-hub — upload a PDF or DOCX resume (or paste text) for an ATS score and analysis against a target role, build a resume, generate a cover letter, search live jobs, and get a skill improvement plan.
- /roadmap — career roadmaps (Full-Stack, AI/ML, Cloud & DevOps, and more). Mark milestones done; progress is saved.
- /certificates — a certificate is issued automatically when you finish every lesson of a course in the Live Classroom (100% progress). You can set the name printed on it, download it as PDF, print it, and copy its verification ID.
- /dashboard — your study time, streak, XP, quiz scores, resume score history and recent activity.
- /community — start discussions, reply, vote, and create invite links. Posts are saved in your browser.
- /search — search courses, lessons, code examples, roadmaps and your own past questions. Ctrl+K (Cmd+K on Mac) opens quick search from any page.
- /settings — theme (light/dark/system), language, notifications, audio and voice, keyboard shortcuts, storage, privacy.
- /profile — name, bio, location, website.

Accounts: sign up with email and password, or Google / GitHub. Forgot your password? Use "Forgot password?" on the login page (/auth/reset-password) and a reset link is emailed to you.
Data: sign-in uses Firebase Authentication. Learning progress, certificates, notes and settings are stored in your browser (localStorage) for your account, so they do not follow you to another browser or device. Clearing site data removes them.
Courses and AI features are free. AI answers come from large language models and can be wrong; check important facts.
Contact: use the Contact page (/contact).`;

export interface FaqItem { q: string; a: string; category: string }

export const HELP_FAQS: FaqItem[] = [
  { category: 'Getting Started', q: 'How do I start learning?', a: 'Open Explore Courses, choose a course and a level, and it opens the Live Classroom. You can also go straight to the Live Classroom and ask about any topic.' },
  { category: 'Getting Started', q: 'Is AuraCareer free?', a: 'Yes. Courses, the AI teachers, the Coding Lab and the Resume Hub are free to use.' },
  { category: 'Account & Profile', q: 'How do I reset my password?', a: 'On the login page click "Forgot password?", enter your email, and open the reset link we email you.' },
  { category: 'Account & Profile', q: 'Why is my progress missing on another device?', a: 'Progress, certificates and settings are saved in the browser you use. They do not sync between browsers or devices yet, and clearing site data removes them.' },
  { category: 'AI Features', q: 'How do the AI teachers work?', a: 'Each of the five teachers answers with its own style (lecture, analogy, step-by-step, practice, or expert trade-offs). Answers come from large language models, stream onto the board and are read aloud. They can be wrong, so check important facts.' },
  { category: 'AI Features', q: 'Can I ask by voice?', a: 'Yes. Press the microphone in the Live Classroom and speak. Voice input works in Chrome and Edge.' },
  { category: 'AI Features', q: 'The teacher said it could not reach the AI service. What now?', a: 'The AI provider did not answer in time. Wait a few seconds and ask again.' },
  { category: 'Coding Lab', q: 'Which languages can I run?', a: 'Python, JavaScript, TypeScript, HTML/CSS, SQL, Java, C++, Go and Rust. Python and SQL run in your browser; Java, C++, Go and Rust are compiled by the Compiler Explorer service.' },
  { category: 'Coding Lab', q: 'How do I save my code?', a: 'Use the download button in the Coding Lab toolbar to save the file, or the copy button to copy it.' },
  { category: 'Certificates', q: 'How do I get a certificate?', a: 'Finish every lesson of a course in the Live Classroom. When progress reaches 100% the certificate appears on the Certificates page.' },
  { category: 'Certificates', q: 'Can I change the name on my certificate?', a: 'Yes. On the Certificates page click "Edit Name" before downloading or printing.' },
  { category: 'Resume Hub', q: 'Which resume files can I upload?', a: 'PDF and DOCX files, or you can paste the text.' },
  { category: 'Privacy & Security', q: 'Where is my data stored?', a: 'Sign-in is handled by Firebase Authentication. Learning data is stored in your browser. Resume text you analyze is sent to the AI service to produce the analysis.' },
];

export const HELP_CATEGORIES = ['Getting Started', 'Account & Profile', 'AI Features', 'Coding Lab', 'Certificates', 'Resume Hub', 'Privacy & Security'];
