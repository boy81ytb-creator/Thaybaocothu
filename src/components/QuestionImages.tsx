import { useEffect, useState } from 'react';
import { Trash2, X, ZoomIn } from 'lucide-react';

interface QuestionImagesProps {
  images?: string[];
  altPrefix?: string;
  onDelete?: (index: number) => void;
  compact?: boolean;
}

export function QuestionImages({
  images,
  altPrefix = 'Hình minh họa',
  onDelete,
  compact = false,
}: QuestionImagesProps) {
  const [zoomedSrc, setZoomedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!zoomedSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedSrc]);

  if (!images || images.length === 0) return null;

  return (
    <>
      <div
        className={`flex flex-wrap items-center justify-center gap-3 ${compact ? 'mt-2' : 'my-3'}`}
      >
        {images.map((src, idx) => (
          <div
            key={`${idx}_${src.slice(-18)}`}
            className="relative group inline-flex flex-col items-center rounded-xl border border-slate-200 bg-white p-2 shadow-[0_1px_4px_rgba(15,23,42,0.05)] max-w-full"
          >
            <button
              type="button"
              onClick={() => setZoomedSrc(src)}
              title="Bấm để phóng to hình"
              className="relative block overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <img
                src={src}
                alt={`${altPrefix} ${idx + 1}`}
                referrerPolicy="no-referrer"
                className={`${compact ? 'max-h-40' : 'max-h-[380px]'} w-auto max-w-full object-contain bg-white`}
              />
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-slate-900/75 text-white text-[11px] font-medium px-2 py-0.5">
                <ZoomIn className="w-3 h-3" />
                <span>Phóng to</span>
              </span>
            </button>

            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(idx);
                }}
                title="Xóa ảnh này"
                aria-label="Xóa ảnh"
                className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-sm flex items-center justify-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {zoomedSrc && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedSrc(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
        >
          <button
            type="button"
            onClick={() => setZoomedSrc(null)}
            aria-label="Đóng xem ảnh"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedSrc}
            alt="Ảnh phóng to"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-[94vw] max-h-[88vh] object-contain rounded-xl bg-white p-2 shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
