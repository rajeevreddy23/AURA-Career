export type TeacherId = 'professor' | 'friend' | 'simplifier' | 'coach' | 'expert';

export interface TeacherProfile {
  id: TeacherId;
  name: string;
  initial: string;
  gender: 'female' | 'male';
  role: string;
  color: string;
  skin: string;
  hair: string;
  hairstyle: 'long' | 'ponytail' | 'bob' | 'short' | 'swept';
  voice: string;
  browserVoices: string[];
  pitch: number;
  rate: number;
  approach: string;
  look: TeacherLook;
}

/** Appearance used by the 3D avatar — matched to /teachers/reference-portrait.png */
export interface TeacherLook {
  skin: string;
  hair: string;
  hairStyle: 'long-wavy' | 'bun' | 'long-side' | 'curly-short' | 'curly-glasses';
  overshirt: string;
  tee: string;
  letter: string;
  letterColor: string;
  pants: string;
  shoes: string;
  glasses?: boolean;
  watch?: boolean;
  necklace?: boolean;
  earrings?: boolean;
  lip: string;
  eye: string;
}

export const TEACHERS: TeacherProfile[] = [
  { id: 'professor', name: 'Pravalika', initial: 'P', gender: 'female', role: 'Professor', color: '#818cf8', skin: '#c98b68', hair: '#241713', hairstyle: 'long', voice: 'en-US-Neural2-F', browserVoices: ['Zira', 'Samantha', 'Jenny'], pitch: 1.02, rate: 0.94, approach: 'Build understanding with clear definitions, a worked example, and a thoughtful check for understanding.', look: { skin: '#f6c9a8', hair: '#2a1712', hairStyle: 'long-wavy', overshirt: '#ef9fc0', tee: '#fbf6ee', letter: 'P', letterColor: '#e0287a', pants: '#a9c0dd', shoes: '#f4f4f4', necklace: true, earrings: true, lip: '#d9726f', eye: '#3a2416' } },
  { id: 'friend', name: 'Navya', initial: 'N', gender: 'female', role: 'Friend', color: '#f472b6', skin: '#dfaa82', hair: '#3c241d', hairstyle: 'ponytail', voice: 'en-US-Neural2-C', browserVoices: ['Aria', 'Susan', 'Zira'], pitch: 1.12, rate: 1, approach: 'Learn together through everyday analogies, patient explanations, and friendly encouragement.', look: { skin: '#f6c6a2', hair: '#24140f', hairStyle: 'bun', overshirt: '#b9a2e6', tee: '#fbf8f2', letter: 'N', letterColor: '#7f35c4', pants: '#232326', shoes: '#f4f4f4', necklace: true, earrings: false, lip: '#d87570', eye: '#3a2416' } },
  { id: 'simplifier', name: 'Srihita', initial: 'S', gender: 'female', role: 'Simplifier', color: '#2dd4bf', skin: '#b87955', hair: '#1c171b', hairstyle: 'bob', voice: 'en-GB-Neural2-A', browserVoices: ['Hazel', 'Sonia', 'Karen', 'Zira'], pitch: 1.06, rate: 0.87, approach: 'One idea at a time, visual steps, simple language, and small experiments.', look: { skin: '#f3c3a0', hair: '#2b1812', hairStyle: 'long-side', overshirt: '#9fc7ab', tee: '#fbf6ee', letter: 'S', letterColor: '#d22b2b', pants: '#efe8d8', shoes: '#f4f4f4', necklace: true, earrings: true, lip: '#d57369', eye: '#3a2416' } },
  { id: 'coach', name: 'Madhu', initial: 'M', gender: 'male', role: 'Coach', color: '#fbbf24', skin: '#bc825c', hair: '#2a1b15', hairstyle: 'short', voice: 'en-US-Neural2-D', browserVoices: ['David', 'Guy', 'Alex'], pitch: 0.95, rate: 1.08, approach: 'Practice with focused challenges, useful hints, and feedback on each attempt.', look: { skin: '#f1bf98', hair: '#1c1310', hairStyle: 'curly-short', overshirt: '#2f56a6', tee: '#ffffff', letter: 'M', letterColor: '#141414', pants: '#1f1f22', shoes: '#f4f4f4', watch: true, lip: '#c77a68', eye: '#3a2416' } },
  { id: 'expert', name: 'Rajeev', initial: 'R', gender: 'male', role: 'Expert', color: '#a78bfa', skin: '#d19a73', hair: '#17181f', hairstyle: 'swept', voice: 'en-GB-Neural2-B', browserVoices: ['George', 'Ryan', 'Daniel', 'David'], pitch: 0.85, rate: 0.97, approach: 'Explore practical engineering decisions, edge cases, and accurate trade-offs.', look: { skin: '#f2c29c', hair: '#18110f', hairStyle: 'curly-glasses', overshirt: '#8b5a2e', tee: '#ffffff', letter: 'R', letterColor: '#1f4fb5', pants: '#dccaa6', shoes: '#f4f4f4', glasses: true, watch: true, lip: '#c77a68', eye: '#3a2416' } },
];

export function getTeacher(style = 'professor'): TeacherProfile {
  const value = style.toLowerCase();
  return TEACHERS.find(t => value.includes(t.id) || value.includes(t.name.toLowerCase())) || TEACHERS[0];
}
