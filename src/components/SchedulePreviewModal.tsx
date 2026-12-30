import { useEffect, useState } from 'react';
import { Download, FileText, Loader2, X } from 'lucide-react';
import type { ScheduleAttachment } from '../types/exam';
import {
  dataUrlToObjectUrl,
  formatFileSize,
  isImageMime,
  isPdfMime,
  resolveAttachmentDataUrl,
} from '../services/announcementStorage';

interface SchedulePreviewModalProps {
  title: string;
  attachment: ScheduleAttachment;
  onClose: () => void;
}

export function SchedulePreviewModal({
  title,
  attachment,
  onClose,
}: SchedulePreviewModalProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(attachment.dataUrl ?? null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(!attachment.dataUrl);

  useEffect(() => {
    let active = true;
    if (!attachment.dataUrl) {
      setLoading(true);
      void resolveAttachmentDataUrl(attachment).then((resolved) => {
        if (!active) return;
        setDataUrl(resolved);
        setLoading(false);
      });
    }
    return () => {
      active = false;
    };
  }, [attachment]);

  useEffect(() => {
    if (!dataUrl || !isPdfMime(attachment.mimeType, attachment.name)) {
      setBlobUrl(null);
      return;
    }
    const url = dataUrlToObjectUrl(dataUrl);
    setBlobUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [dataUrl, attachment.mimeType, attachment.name]);

  const isImage = isImageMime(attachment.mimeType, attachment.name);
  const isPdf = isPdfMime(attachment.mimeType, attachment.name);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden math-card-shadow border border-sky-100 animate-soft-enter">
        <div className="h-1 w-full math-rainbow-bar shrink-0" aria-hidden="true" />
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {title}
            </h3>
            <div className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
              {attachment.name} · {formatFileSize(attachment.size)}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {dataUrl && (
              <a
                href={dataUrl}
                download={attachment.name}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white math-btn-primary rounded-xl whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Tải về</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-50/80 p-4 sm:p-6 flex items-center justify-center min-h-[260px]">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
              <span>Đang tải file lịch học...</span>
            </div>
          ) : !dataUrl ? (
            <div className="text-center space-y-2 max-w-sm py-8">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">
                Không tìm thấy nội dung file trên thiết bị này.
              </p>
              <p className="text-xs text-slate-500">
                File lịch học dung lượng lớn chỉ lưu trên thiết bị đã tải lên. Thầy/Cô có thể mở lại từ trang Quản trị hoặc dán thêm link Google Drive.
              </p>
            </div>
          ) : isImage ? (
            <img
              src={dataUrl}
              alt={attachment.name}
              className="max-w-full max-h-[70vh] rounded-xl border border-slate-200 bg-white shadow-sm object-contain"
            />
          ) : isPdf && blobUrl ? (
            <iframe
              src={blobUrl}
              title={attachment.name}
              className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="text-center space-y-4 py-10 max-w-sm">
              <div className="w-14 h-14 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center mx-auto">
                <FileText className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 break-words">
                  {attachment.name}
                </p>
                <p className="text-xs text-slate-500">
                  Định dạng này không xem trước trực tiếp trên trình duyệt. Hãy bấm nút tải về để mở xem.
                </p>
              </div>
              <a
                href={dataUrl}
                download={attachment.name}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white math-btn-primary rounded-xl"
              >
                <Download className="w-4 h-4" />
                <span>Tải file lịch học ({formatFileSize(attachment.size)})</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
