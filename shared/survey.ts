export type QuestionType = 'radio' | 'checkbox';

export type QuestionId =
  | 'q1'
  | 'q2'
  | 'q3'
  | 'q4'
  | 'q5'
  | 'q6'
  | 'q7'
  | 'q8'
  | 'q9'
  | 'q10'
  | 'q11';

export interface SurveyQuestion {
  id: QuestionId;
  number: number;
  title: string;
  type: QuestionType;
  required: boolean;
  helperText?: string;
  options: readonly string[];
}

export const SURVEY_TITLE = 'Ceiling Fan Customer Requirements Survey';
export const SURVEY_DESCRIPTION =
  'Help us understand your expectations and preferences for a modern ceiling fan. Your feedback will help us develop a better, smarter and more efficient product.';

export const SURVEY_QUESTIONS: readonly SurveyQuestion[] = [
  {
    id: 'q1',
    number: 1,
    title: 'What is your primary requirement when purchasing a ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'High airflow',
      'Energy efficiency',
      'Low-noise operation',
      'Attractive design',
      'Affordable price',
      'Durability and long service life',
    ],
  },
  {
    id: 'q2',
    number: 2,
    title: 'What is the biggest problem you experience with your current ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Insufficient airflow',
      'Excessive noise',
      'High electricity consumption',
      'Difficult to clean and maintain',
      'Excessive vibration',
      'Outdated design',
      'Limited speed-control options',
    ],
  },
  {
    id: 'q3',
    number: 3,
    title: 'Which type of ceiling fan design would you prefer?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Traditional three-blade design',
      'Modern aerodynamic design',
      'Fan with integrated LED lighting',
      'Theme-based design',
      'Easily customizable design',
      'Minimalist premium design',
      'Compact space-saving design',
    ],
  },
  {
    id: 'q4',
    number: 4,
    title: 'Which smart or additional features would you like your ceiling fan to include?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Mobile application control',
      'Voice control',
      'Gesture-based control',
      'Motion detection for automatic ON/OFF operation',
      'Automatic temperature detection and speed regulation',
      'Built-in speaker with customizable sound effects',
      'Remote control',
      'Adjustable speed settings',
      'Timer and sleep mode',
      'Integrated LED lighting with brightness control',
      'Reverse rotation',
    ],
  },
  {
    id: 'q5',
    number: 5,
    title: 'Which blade material would you prefer for your ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'ABS plastic',
      'Aluminium',
      'Wooden finish',
      'Fibre-reinforced composite',
      'No specific material preference',
    ],
  },
  {
    id: 'q6',
    number: 6,
    title: 'Which surface finish would you prefer for your ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Matte finish',
      'Glossy / lacquer finish',
      'Metallic finish',
      'Wooden texture finish',
      'Customizable colour and finish',
    ],
  },
  {
    id: 'q7',
    number: 7,
    title: 'Which factor is most important for your overall comfort?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Large airflow',
      'Silent operation',
      'Uniform air distribution',
      'Low maintenance',
      'Energy saving',
      'Smooth and vibration-free operation',
    ],
  },
  {
    id: 'q8',
    number: 8,
    title: 'What energy-efficiency rating would you prefer when purchasing a ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      '1-star rating',
      '2-star rating',
      '3-star rating',
      '4-star rating',
      '5-star rating',
      'No preference',
    ],
  },
  {
    id: 'q9',
    number: 9,
    title: 'What warranty period would you expect from a premium ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: ['1 year', '2 years', '3 years', '4 years', '5 years'],
  },
  {
    id: 'q10',
    number: 10,
    title: 'How important is easy installation when purchasing a ceiling fan?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Very important – should be easy to install without professional assistance',
      'Important – should require minimal installation effort',
      'Moderately important – professional installation is acceptable',
      'Not important – professional installation is expected',
    ],
  },
  {
    id: 'q11',
    number: 11,
    title: 'What is your acceptable budget for a ceiling fan with modern features?',
    type: 'checkbox',
    required: true,
    helperText: 'Select one or more options.',
    options: [
      'Below ₹1,500',
      '₹1,500–₹2,500',
      '₹2,500–₹3,500',
      '₹3,500–₹5,000',
      'Above ₹5,000',
    ],
  },
] as const;

export type LocationSource = 'GPS' | 'IP' | 'Manual';

export interface SurveyLocation {
  city: string;
  state: string;
  country: string;
  source: LocationSource | null;
}

export interface SurveyAnswers {
  q1: string[];
  q2: string[];
  q3: string[];
  q4: string[];
  q5: string[];
  q6: string[];
  q7: string[];
  q8: string[];
  q9: string[];
  q10: string[];
  q11: string[];
}

export interface SurveyResponseRecord extends SurveyAnswers {
  id: string;
  submittedAt: string;
  city: string | null;
  state: string | null;
  country: string | null;
  locationSource: LocationSource | null;
}

export function validateSurveyAnswers(
  raw: unknown
): { valid: true; answers: SurveyAnswers } | { valid: false; errors: Partial<Record<QuestionId, string>> } {
  const errors: Partial<Record<QuestionId, string>> = {};
  if (!raw || typeof raw !== 'object') {
    for (const q of SURVEY_QUESTIONS) {
      errors[q.id] = 'Please select at least one option';
    }
    return { valid: false, errors };
  }

  const input = raw as Record<string, unknown>;
  const cleaned: Partial<SurveyAnswers> = {};

  for (const question of SURVEY_QUESTIONS) {
    const val = input[question.id];
    const arr = Array.isArray(val) ? val : typeof val === 'string' && val ? [val] : null;
    if (!arr) {
      errors[question.id] = 'Please select at least one option';
    } else {
      const selected = Array.from(
        new Set(arr.filter((item): item is string => typeof item === 'string' && question.options.includes(item)))
      );
      if (selected.length === 0) {
        errors[question.id] = 'Please select at least one option';
      } else {
        cleaned[question.id] = selected;
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, answers: cleaned as SurveyAnswers };
}

export function sanitizeLocation(raw: unknown): SurveyLocation {
  if (!raw || typeof raw !== 'object') {
    return { city: '', state: '', country: '', source: null };
  }
  const loc = raw as Record<string, unknown>;
  const cleanStr = (v: unknown) =>
    typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 100) : '';

  const city = cleanStr(loc.city);
  const state = cleanStr(loc.state);
  const country = cleanStr(loc.country);
  const source: LocationSource | null =
    loc.source === 'GPS' || loc.source === 'IP' || loc.source === 'Manual' ? loc.source : null;

  return {
    city,
    state,
    country,
    source: city || state || country ? source : null,
  };
}
