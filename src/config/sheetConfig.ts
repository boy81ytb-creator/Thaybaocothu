export const BRAND_NAME = 'Học Toán Thầy Bảo - Cô Thu';
export const CONTACT_LABEL = 'Thầy Bảo';
export const CONTACT_PHONE = '0918551887';
export const CONTACT_ZALO_URL = 'https://zalo.me/0918551887';
export const HERO_MATH_IMAGE = '/src/assets/images/math_academy_hero_1798592903147.jpg';

export const GOOGLE_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbw2XsATcRnMcCqlPijk2hD0WSMwHtJ1lp3HgiHSYlnmY8A4khGY1mlJZjEdWMG0MjFZ/exec';

export const GOOGLE_SHEET_LINK =
  'https://docs.google.com/spreadsheets/d/10_FXBI1PtsdvWh9zXp72D6GBXgbORfdXOcqWS23iGjE/edit?usp=drivesdk';

export const DEFAULT_GRADES = ['Toán 12', 'Toán 11', 'Toán 10'];

export interface ScoringPreset {
  id: string;
  label: string;
  summary: string;
  part1Total: number;
  part2PerItem: number;
  part3Total: number;
}

export const SCORING_PRESETS: ScoringPreset[] = [
  {
    id: 'preset_1',
    label: 'Mẫu 1',
    summary: 'P1: 4,5đ | P2: 0,25đ/ý | P3: 1,5đ',
    part1Total: 4.5,
    part2PerItem: 0.25,
    part3Total: 1.5,
  },
  {
    id: 'preset_2',
    label: 'Mẫu 2',
    summary: 'P1: 6,0đ | P2: 0,25đ/ý | P3: 2,0đ',
    part1Total: 6.0,
    part2PerItem: 0.25,
    part3Total: 2.0,
  },
  {
    id: 'preset_3',
    label: 'Mẫu 3 (Chuẩn Toán THPT)',
    summary: 'P1: 3,0đ | P2: 0,25đ/ý | P3: 3,0đ',
    part1Total: 3.0,
    part2PerItem: 0.25,
    part3Total: 3.0,
  },
];

export const DEFAULT_BANK_COUNTS = {
  part1Count: 18,
  part2Count: 2,
  part3Count: 4,
};

export const DEFAULT_DURATION_MINUTES = 45;

export const SHOW_TRIAL_ENDED_NOTICE = true;
export const TRIAL_ENDED_MESSAGE =
  'Sever thử nghiệm đã kết thúc, quý khách vui lòng liên hệ Admin để nâng cấp. Trân trọng!';
