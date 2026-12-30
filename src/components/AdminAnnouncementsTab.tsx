import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  Link2,
  Loader2,
  Megaphone,
  Pencil,
  Pin,
  Trash2,
  X,
} from 'lucide-react';
import type { Announcement, AnnouncementType, ScheduleAttachment } from '../types/exam';
import {
  formatAnnouncementDate,
  formatFileSize,
  prepareScheduleFile,
  sanitizeExternalUrl,
} from '../services/announcementStorage';
import {
  deleteAnnouncementFromSheet,
  saveAnnouncementToSheet,
} from '../services/sheetApi';
import { generateUid } from '../utils/mathFormat';
import { SchedulePreviewModal } from './SchedulePreviewModal';

interface AdminAnnouncementsTabProps {
  adminPass: string;
  announcements: Announcement[];
  onAnnouncementsChanged: (next: Announcement[]) => void;
}

const TYPE_OPTIONS: Array<{ value: AnnouncementType; label: string; activeClass: string }> = [
  {
    value: 'info',
    label: 'Thông báo thường',
    activeClass: 'bg-blue-600 text-white border-blue-600',
  },
  {
    value: 'important',
    label: 'Quan trọng',
    activeClass: 'bg-rose-600 text-white border-rose-600',
  },
  {
    value: 'schedule',
    label: 'Lịch học',
    activeClass: 'bg-teal-600 text-white border-teal-600',
  },
];

export function AdminAnnouncementsTab({
  adminPass,
  announcements,
  onAnnouncementsChanged,
}: AdminAnnouncementsTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<AnnouncementType>('schedule');
  const [pinned, setPinned] = useState(true);
  const [active, setActive] = useState(true);
  const [externalUrl, setExternalUrl] = useState('');
  const [attachment, setAttachment] = useState<ScheduleAttachment | undefined>(undefined);

  const [uploadingFile, setUploadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'hidden'>('all');
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    title: string;
    attachment: ScheduleAttachment;
  } | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setType('schedule');
    setPinned(true);
    setActive(true);
    setExternalUrl('');
    setAttachment(undefined);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingFile(true);
    const res = await prepareScheduleFile(file);
    setUploadingFile(false);
    if (!res.ok) {
      setFormError(res.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setAttachment(res.attachment);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setNotice(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Vui lòng nhập tiêu đề thông báo.');
      return;
    }

    let safeUrl = '';
    if (externalUrl.trim()) {
      safeUrl = sanitizeExternalUrl(externalUrl);
      if (!safeUrl) {
        setFormError('Đường link lịch học không hợp lệ (chỉ hỗ trợ http:// hoặc https://).');
        return;
      }
    }

    const existing = editingId ? announcements.find((a) => a.id === editingId) : undefined;
    const now = new Date().toISOString();

    const payload: Announcement = {
      id: existing?.id ?? generateUid('ann'),
      title: cleanTitle,
      content: content.trim(),
      type,
      pinned,
      active,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      externalUrl: safeUrl || undefined,
      attachment,
    };

    setSaving(true);
    const res = await saveAnnouncementToSheet(adminPass, payload);
    setSaving(false);

    const nextList = [
      res.announcement,
      ...announcements.filter((item) => item.id !== res.announcement.id),
    ].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    onAnnouncementsChanged(nextList);

    if (res.message) {
      setNotice({ type: 'warn', text: res.message });
    } else {
      setNotice({
        type: 'ok',
        text: existing
          ? `Đã cập nhật thông báo "${cleanTitle}" và hiển thị trên web.`
          : `Đã đăng thông báo "${cleanTitle}" — học sinh có thể xem ngay trên trang chủ.`,
      });
    }
    resetForm();
  };

  const handleEdit = (item: Announcement) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setType(item.type);
    setPinned(item.pinned);
    setActive(item.active);
    setExternalUrl(item.externalUrl || '');
    setAttachment(item.attachment);
    setFormError('');
    setNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleField = async (item: Announcement, field: 'pinned' | 'active') => {
    const updated: Announcement = {
      ...item,
      [field]: !item[field],
      updatedAt: new Date().toISOString(),
    };
    const res = await saveAnnouncementToSheet(adminPass, updated);
    const nextList = [
      res.announcement,
      ...announcements.filter((a) => a.id !== res.announcement.id),
    ].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    onAnnouncementsChanged(nextList);
    if (res.message) {
      setNotice({ type: 'warn', text: res.message });
    } else {
      setNotice({
        type: 'ok',
        text:
          field === 'pinned'
            ? updated.pinned
              ? 'Đã ghim thông báo lên đầu.'
              : 'Đã bỏ ghim thông báo.'
            : updated.active
              ? 'Đã bật hiển thị thông báo trên web.'
              : 'Đã tạm ẩn thông báo khỏi trang chủ.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    setDeletingId(target.id);
    const res = await deleteAnnouncementFromSheet(adminPass, target);
    setDeletingId(null);

    onAnnouncementsChanged(announcements.filter((a) => a.id !== target.id));
    if (editingId === target.id) resetForm();

    if (res.message) {
      setNotice({ type: 'warn', text: res.message });
    } else {
      setNotice({ type: 'ok', text: `Đã xóa thông báo "${target.title}".` });
    }
  };

  const filtered = announcements.filter((item) => {
    if (filterMode === 'active') return item.active;
    if (filterMode === 'hidden') return !item.active;
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Quản lý Thông báo & Lịch học
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Đăng thông báo, đính kèm file lịch học (PDF, ảnh, Word, Excel) hoặc dán link Google Drive để hiển thị ngay trên trang chủ.
        </p>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Create / Edit Announcement Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-sky-200/80 rounded-2xl overflow-hidden math-card-soft"
      >
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-teal-500 text-white flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Chỉnh sửa thông báo' : 'Tạo thông báo mới'}
              </h2>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                Hủy sửa
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label
                htmlFor="ann-title"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Tiêu đề thông báo <span className="text-rose-500">*</span>
              </label>
              <input
                id="ann-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Lịch học tuần 12 – Lớp 12A1 & 12A2"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="ann-content"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Nội dung chi tiết
              </label>
              <textarea
                id="ann-content"
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Nhập lời nhắn, thời gian học, phòng học hoặc dặn dò chuẩn bị bài..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 leading-relaxed"
              />
            </div>

            <div>
              <div className="text-sm font-medium text-slate-700 mb-1.5">Phân loại</div>
              <div className="flex flex-wrap gap-1.5">
                {TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setType(opt.value)}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                      type === opt.value
                        ? opt.activeClass
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-5 pb-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Ghim lên đầu</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hiển thị trên web</span>
              </label>
            </div>
          </div>

          {/* Schedule file upload + optional external link */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <div className="text-sm font-medium text-slate-700">
                Đẩy file lịch học (PDF, ảnh, Word, Excel)
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                onChange={(e) => void handleSelectFile(e)}
                className="hidden"
                id="schedule-file-input"
              />
              {!attachment ? (
                <label
                  htmlFor="schedule-file-input"
                  className="flex items-center justify-center gap-2.5 h-20 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50/45 hover:bg-sky-50 text-sky-900 cursor-pointer transition-colors px-4 text-center"
                >
                  {uploadingFile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                      <span className="text-sm font-medium">Đang xử lý file...</span>
                    </>
                  ) : (
                    <>
                      <FileUp className="w-5 h-5 text-sky-600 shrink-0" />
                      <span className="text-xs sm:text-sm font-medium">
                        Bấm chọn file lịch học (tối đa 10 MB)
                      </span>
                    </>
                  )}
                </label>
              ) : (
                <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CalendarDays className="w-5 h-5 text-teal-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                        {attachment.name}
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        {formatFileSize(attachment.size)}
                        {attachment.storedLocallyOnly ? ' · File lớn (nên kèm link Drive)' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewTarget({ title: title || attachment.name, attachment })
                      }
                      className="p-1.5 rounded-lg text-sky-700 hover:bg-white"
                      title="Xem trước"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachment(undefined);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-white"
                      title="Gỡ file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="ann-url"
                className="block text-sm font-medium text-slate-700"
              >
                Hoặc dán link lịch học (Google Drive, Sheet...)
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="ann-url"
                  type="text"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full h-11 pl-9 pr-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                />
              </div>
              <p className="text-xs text-slate-500">
                Mẹo: Ảnh nhỏ và link Google Drive luôn đồng bộ tới mọi máy học sinh.
              </p>
            </div>
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
              >
                Hủy
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 h-10 rounded-xl math-btn-primary text-sm font-semibold text-white"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Đăng thông báo'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Existing announcements list */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Danh sách thông báo ({filtered.length})
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: `Tất cả (${announcements.length})` },
                { id: 'active', label: `Đang hiện (${announcements.filter((a) => a.active).length})` },
                { id: 'hidden', label: `Đã ẩn (${announcements.filter((a) => !a.active).length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                  filterMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-sm text-slate-500">
            Chưa có thông báo nào trong mục này. Hãy tạo thông báo đầu tiên ở phía trên.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 math-card-soft space-y-2.5 ${
                  item.active ? 'border-slate-200' : 'border-slate-200 bg-slate-50/70 opacity-80'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span
                        className={`font-semibold ${
                          item.type === 'important'
                            ? 'text-rose-700'
                            : item.type === 'schedule'
                              ? 'text-teal-700'
                              : 'text-blue-700'
                        }`}
                      >
                        {item.type === 'important'
                          ? 'Quan trọng'
                          : item.type === 'schedule'
                            ? 'Lịch học'
                            : 'Thông báo'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.active ? 'Đang hiện trên web' : 'Đang ẩn'}</span>
                      {item.pinned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">Đã ghim</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatAnnouncementDate(item.updatedAt || item.createdAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={item.syncScope === 'sheet' ? 'text-emerald-700' : 'text-amber-700'}>
                        {item.syncScope === 'sheet' ? 'Đã đồng bộ Sheet' : 'Lưu trên máy này'}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">{item.title}</h3>
                    {item.content && (
                      <p className="text-sm text-slate-600 whitespace-pre-line line-clamp-3">
                        {item.content}
                      </p>
                    )}

                    {(item.attachment || item.externalUrl) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {item.attachment && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({ title: item.title, attachment: item.attachment! })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            <span>
                              {item.attachment.name} ({formatFileSize(item.attachment.size)})
                            </span>
                          </button>
                        )}
                        {item.externalUrl && (
                          <a
                            href={item.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Link lịch học</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleField(item, 'pinned')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        item.pinned
                          ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                      title={item.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>{item.pinned ? 'Bỏ ghim' : 'Ghim'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleField(item, 'active')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      title={item.active ? 'Ẩn khỏi trang chủ' : 'Hiện trên trang chủ'}
                    >
                      {item.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{item.active ? 'Ẩn' : 'Hiện'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>

                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => setConfirmDelete(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setConfirmDelete(null)}
          />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Xóa thông báo?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Thông báo <strong>“{confirmDelete.title}”</strong> và file lịch học đính kèm sẽ bị xóa khỏi web.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 h-10 rounded-lg bg-rose-700 hover:bg-rose-800 text-sm font-semibold text-white"
              >
                Xóa thông báo
              </button>
            </div>
          </div>
        </div>
      )}

      {previewTarget && (
        <SchedulePreviewModal
          title={previewTarget.title}
          attachment={previewTarget.attachment}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
}
