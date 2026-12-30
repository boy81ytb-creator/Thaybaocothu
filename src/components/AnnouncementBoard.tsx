import { useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Megaphone,
  Pin,
} from 'lucide-react';
import type { Announcement, ScheduleAttachment } from '../types/exam';
import {
  formatAnnouncementDate,
  formatFileSize,
  resolveAttachmentDataUrl,
} from '../services/announcementStorage';
import { SchedulePreviewModal } from './SchedulePreviewModal';

interface AnnouncementBoardProps {
  announcements: Announcement[];
}

function typeLabel(type: Announcement['type']): string {
  if (type === 'important') return 'Quan trọng';
  if (type === 'schedule') return 'Lịch học';
  return 'Thông báo';
}

function typeAccentClass(type: Announcement['type']): string {
  if (type === 'important') return 'text-rose-700';
  if (type === 'schedule') return 'text-teal-700';
  return 'text-blue-700';
}

export function AnnouncementBoard({ announcements }: AnnouncementBoardProps) {
  const [expandedAll, setExpandedAll] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<{
    title: string;
    attachment: ScheduleAttachment;
  } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const visibleAnnouncements = announcements.filter((item) => item.active);
  if (visibleAnnouncements.length === 0) return null;

  const shownList = expandedAll ? visibleAnnouncements : visibleAnnouncements.slice(0, 2);
  const hiddenCount = Math.max(0, visibleAnnouncements.length - shownList.length);

  const handleDownload = async (attachment: ScheduleAttachment) => {
    setDownloadingId(attachment.id);
    const dataUrl = await resolveAttachmentDataUrl(attachment);
    setDownloadingId(null);
    if (!dataUrl) {
      setPreviewTarget({ title: attachment.name, attachment });
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = attachment.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <>
      <section
        aria-label="Thông báo và lịch học"
        className="w-full bg-white border border-sky-200/80 rounded-3xl overflow-hidden math-card-soft animate-soft-enter"
      >
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="px-5 sm:px-7 py-4 bg-gradient-to-r from-blue-50/75 via-teal-50/60 to-amber-50/65 border-b border-sky-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-teal-500 text-white flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                Thông báo & Lịch học
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums shrink-0">
              ({visibleAnnouncements.length})
            </span>
          </div>

          {visibleAnnouncements.length > 2 && (
            <button
              type="button"
              onClick={() => setExpandedAll((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:bg-white/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>{expandedAll ? 'Thu gọn' : `Xem thêm (${hiddenCount})`}</span>
              {expandedAll ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {shownList.map((item) => (
            <article key={item.id} className="px-5 sm:px-7 py-4 sm:py-5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                <span className={`font-semibold ${typeAccentClass(item.type)}`}>
                  {typeLabel(item.type)}
                </span>
                {item.pinned && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                      <Pin className="w-3 h-3" />
                      Ghim
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatAnnouncementDate(item.updatedAt || item.createdAt)}</span>
              </div>

              <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                {item.title}
              </h3>

              {item.content.trim() && (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-prose">
                  {item.content}
                </p>
              )}

              {(item.attachment || item.externalUrl) && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {item.attachment && (
                    <div className="flex flex-wrap items-center gap-2 bg-gradient-to-r from-sky-50/90 to-teal-50/80 border border-sky-200/80 rounded-xl px-3 py-2">
                      {item.type === 'schedule' ? (
                        <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                      )}
                      <span className="text-xs font-medium text-slate-800 max-w-[200px] sm:max-w-[280px] truncate">
                        {item.attachment.name}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatFileSize(item.attachment.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({ title: item.title, attachment: item.attachment! })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem lịch</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === item.attachment.id}
                        onClick={() => void handleDownload(item.attachment!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-teal-800 bg-white border border-teal-200 hover:bg-teal-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingId === item.attachment.id ? 'Đang tải...' : 'Tải về'}</span>
                      </button>
                    </div>
                  )}

                  {item.externalUrl && (
                    <a
                      href={item.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Mở link lịch học</span>
                    </a>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {previewTarget && (
        <SchedulePreviewModal
          title={previewTarget.title}
          attachment={previewTarget.attachment}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </>
  );
}
