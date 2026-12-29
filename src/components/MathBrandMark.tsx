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
      className="shrink-0"
    >
      <defs>
        <linearGradient id="tbctGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#tbctGrad)" />
      <path d="M10 29H30" stroke="#E0F2FE" strokeWidth="1.25" strokeOpacity="0.65" />
      <path d="M13 10V30" stroke="#E0F2FE" strokeWidth="1.25" strokeOpacity="0.65" />
      <path
        d="M13 29L13 22C16.5 16 20 14 23 19C25 22.2 27.5 18 29 13L29 29H13Z"
        fill="#FFFFFF"
        fillOpacity="0.22"
      />
      <path
        d="M10.5 25C14 19 18 13.5 22.5 18.5C25.2 21.5 27.5 18 29.5 12"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18.2" cy="16.2" r="2.3" fill="#FDE047" />
    </svg>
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
