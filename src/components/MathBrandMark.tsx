import { MessageCircle, Phone } from 'lucide-react';
import { CONTACT_LABEL, CONTACT_PHONE, CONTACT_ZALO_URL } from '../config/sheetConfig';

export function MathBrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_3px_8px_rgba(29,78,216,0.32)]"
    >
      <defs>
        <linearGradient id="tbctGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="52%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <linearGradient id="tbctArea" x1="12" y1="12" x2="29" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#5EEAD4" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#tbctGrad)" />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="10.25"
        stroke="#FFFFFF"
        strokeOpacity="0.32"
        strokeWidth="1.5"
      />
      <path d="M9.5 29H30.5" stroke="#E0F2FE" strokeWidth="1.2" strokeOpacity="0.7" />
      <path d="M12.5 9.5V30.5" stroke="#E0F2FE" strokeWidth="1.2" strokeOpacity="0.7" />
      <path
        d="M12.5 29L12.5 22C16 15.8 19.8 13.8 22.8 18.8C24.8 22 27.4 17.8 29 12.5L29 29H12.5Z"
        fill="url(#tbctArea)"
      />
      <path
        d="M10 25.2C13.6 18.8 17.8 13.4 22.4 18.5C25.2 21.6 27.4 17.8 29.6 11.8"
        stroke="#FFFFFF"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18.1" cy="16.1" r="2.7" fill="#FDE047" stroke="#1E3A8A" strokeWidth="0.95" />
      <circle cx="29.4" cy="12.2" r="2.1" fill="#FB7185" stroke="#FFFFFF" strokeWidth="0.85" />
    </svg>
  );
}

const GOOGLE_BRAND_COLORS = [
  '#1A73E8', // Blue
  '#EA4335', // Red
  '#F59E0B', // Yellow-Amber
  '#1A73E8', // Blue
  '#1E8E3E', // Green
  '#EA4335', // Red
];

interface ColorfulBrandNameProps {
  text: string;
  className?: string;
}

export function ColorfulBrandName({ text, className = '' }: ColorfulBrandNameProps) {
  let colorIndex = 0;
  return (
    <span
      className={`font-sans font-extrabold tracking-[-0.025em] ${className}`}
      aria-label={text}
    >
      {Array.from(text).map((char, i) => {
        if (char === ' ') {
          return (
            <span key={i} aria-hidden="true">
              {' '}
            </span>
          );
        }
        if (char === '-' || char === '–') {
          return (
            <span key={i} aria-hidden="true" style={{ color: '#64748B' }}>
              {char}
            </span>
          );
        }
        const color = GOOGLE_BRAND_COLORS[colorIndex % GOOGLE_BRAND_COLORS.length];
        colorIndex += 1;
        return (
          <span key={i} aria-hidden="true" style={{ color }}>
            {char}
          </span>
        );
      })}
    </span>
  );
}

interface ContactCardProps {
  compact?: boolean;
}

export function TeacherContact({ compact = false }: ContactCardProps) {
  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-3 gap-y-1 text-xs text-slate-600">
        <span>
          Liên hệ: <strong className="text-slate-900">{CONTACT_LABEL}</strong> · SĐT/Zalo:{' '}
          <a
            href={`tel:${CONTACT_PHONE}`}
            className="font-mono font-semibold text-sky-700 hover:text-sky-900 underline decoration-sky-200 underline-offset-2 tabular-nums"
          >
            {CONTACT_PHONE}
          </a>
        </span>
        <a
          href={CONTACT_ZALO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Nhắn Zalo</span>
        </a>
      </div>
    );
  }

  return (
    <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-0.5">
        <div className="text-xs font-medium text-sky-800">Hỗ trợ học sinh & phụ huynh</div>
        <div className="text-sm text-slate-800">
          Liên hệ: <strong className="text-slate-950">{CONTACT_LABEL}</strong> · SĐT/Zalo:{' '}
          <span className="font-mono font-semibold text-sky-800 tabular-nums">{CONTACT_PHONE}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <a
          href={`tel:${CONTACT_PHONE}`}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200 bg-white hover:bg-sky-50 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors"
        >
          <Phone className="w-3.5 h-3.5 text-sky-600" />
          <span>Gọi điện</span>
        </a>
        <a
          href={CONTACT_ZALO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-xs font-semibold text-white whitespace-nowrap transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Zalo</span>
        </a>
      </div>
    </div>
  );
}
