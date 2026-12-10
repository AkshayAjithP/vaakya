import type { ToneDefinition } from '../types/writing';

export const AVAILABLE_TONES: ToneDefinition[] = [
  {
    id: 'natural',
    label: 'Natural',
    description: 'Human-like everyday communication',
  },
  {
    id: 'simple',
    label: 'Simple',
    description: 'Clear and easy-to-understand language',
  },
  {
    id: 'polite',
    label: 'Polite',
    description: 'Respectful and considerate communication',
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Workplace and business communication',
  },
  {
    id: 'formal',
    label: 'Formal',
    description: 'Official and formal communication',
  },
  {
    id: 'casual',
    label: 'Casual',
    description: 'Friendly and relaxed communication',
  },
  {
    id: 'concise',
    label: 'Concise',
    description: 'Short and direct communication',
  },
  {
    id: 'friendly',
    label: 'Friendly',
    description: 'Warm and approachable communication',
  },
];

export const MAX_INPUT_CHARS = 5000;

export const SAMPLE_PROMPTS: { label: string; text: string }[] = [
  {
    label: 'Leave Request',
    text: 'I am not feeling good, can I take a leave tomorrow and Friday?',
  },
  {
    label: 'Project Update',
    text: 'i dont think we can recieve teh final report untill friday, please let me know if thats ok',
  },
  {
    label: 'Client Follow-up',
    text: 'Hi, just checking in on the proposal we sent last week. Let me know your thoughts when you have time.',
  },
];
