import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Crop, RotateCcw, X } from 'lucide-react';

interface PdfCropModalProps {
  pdfPages: string[];
  questionLabel: string;
  onConfirmCrop: (dataUrl: string) => void;
  onClose: () => void;
}

interface DragRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function PdfCropModal({
  pdfPages,
  questionLabel,
  onConfirmCrop,
  onClose,
}: PdfCropModalProps) {
  const [pageIdx, setPageIdx] = useState(0);
  const [drag, setDrag] = useState<DragRect | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const currentPageSrc = pdfPages[pageIdx] || '';

  const getRelPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRelPoint(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDrag({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !drag) return;
    const pt = getRelPoint(e.clientX, e.clientY);
    if (!pt) return;
    setDrag({ ...drag, x1: pt.x, y1: pt.y });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const normalizedRect = drag
    ? {
        left: Math.min(drag.x0, drag.x1),
        top: Math.min(drag.y0, drag.y1),
        width: Math.abs(drag.x1 - drag.x0),
        height: Math.abs(drag.y1 - drag.y0),
      }
    : null;

  const canConfirm = Boolean(
    normalizedRect && normalizedRect.width > 0.02 && normalizedRect.height > 0.02
  );

  const handleConfirm = () => {
    if (!canConfirm || !normalizedRect || !imgRef.current) return;
    const img = imgRef.current;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (!natW || !natH) return;

    const sx = Math.floor(normalizedRect.left * natW);
    const sy = Math.floor(normalizedRect.top * natH);
    const sw = Math.max(1, Math.ceil(normalizedRect.width * natW));
    const sh = Math.max(1, Math.ceil(normalizedRect.height * natH));

    const maxWidth = 760;
    const scale = sw > maxWidth ? maxWidth / sw : 1;
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    onConfirmCrop(dataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Crop className="w-4 h-4 text-sky-600" />
              <span className="truncate">Cắt / Chọn hình từ trang PDF — {questionLabel}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Kéo chuột trực tiếp trên trang PDF để khoanh vùng đồ thị, bảng biến thiên hoặc bảng số liệu rồi bấm "Gắn hình vào câu hỏi".
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Page switcher */}
        <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageIdx === 0}
              onClick={() => {
                setPageIdx((p) => Math.max(0, p - 1));
                setDrag(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Trang trước</span>
            </button>
            <span className="text-xs font-semibold text-slate-700 tabular-nums px-1">
              Trang {pageIdx + 1} / {pdfPages.length}
            </span>
            <button
              type="button"
              disabled={pageIdx >= pdfPages.length - 1}
              onClick={() => {
                setPageIdx((p) => Math.min(pdfPages.length - 1, p + 1));
                setDrag(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              <span>Trang sau</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {drag && (
            <button
              type="button"
              onClick={() => setDrag(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khoanh lại</span>
            </button>
          )}
        </div>

        {/* Interactive crop surface */}
        <div className="flex-1 overflow-auto bg-slate-100 p-4 flex justify-center items-start">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative inline-block select-none cursor-crosshair shadow-lg bg-white touch-none"
          >
            <img
              ref={imgRef}
              src={currentPageSrc}
              alt={`Trang PDF ${pageIdx + 1}`}
              draggable={false}
              className="max-w-full h-auto block pointer-events-none"
            />
            {normalizedRect && (
              <div
                className="pointer-events-none absolute border-2 border-sky-600 bg-sky-500/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.28)]"
                style={{
                  left: `${normalizedRect.left * 100}%`,
                  top: `${normalizedRect.top * 100}%`,
                  width: `${normalizedRect.width * 100}%`,
                  height: `${normalizedRect.height * 100}%`,
                }}
              />
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {canConfirm
              ? 'Đã chọn vùng cắt — bấm "Gắn hình vào câu hỏi" để hoàn tất.'
              : 'Nhấn giữ và kéo chuột tạo khung hình chữ nhật quanh hình cần cắt.'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-9 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-sm font-semibold text-white"
            >
              <Crop className="w-4 h-4" />
              <span>Gắn hình vào câu hỏi</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
