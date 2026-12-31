import type { Announcement, ScheduleAttachment } from '../types/exam';

const ANNOUNCEMENTS_META_KEY = 'tb_ct_announcements_v1';
const DB_NAME = 'tb_ct_files_db_v1';
const STORE_NAME = 'schedule_attachments';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
];

function openFilesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveAttachmentBlob(id: string, dataUrl: string): Promise<void> {
  try {
    const db = await openFilesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save file'));
    });
    db.close();
  } catch {
    // Fallback ignored if IndexedDB is blocked (private browsing, etc.)
  }
}

export async function getAttachmentBlob(id: string): Promise<string | null> {
  try {
    const db = await openFilesDb();
    const val = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Failed to load file'));
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

export async function deleteAttachmentBlob(id: string): Promise<void> {
  try {
    const db = await openFilesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete file'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return tB - tA;
  });
}

export function loadLocalAnnouncements(): Announcement[] {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENTS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortAnnouncements(
      parsed.filter((item): item is Announcement => Boolean(item && item.id && item.title))
    );
  } catch {
    return [];
  }
}

export function saveLocalAnnouncements(list: Announcement[]): void {
  try {
    // Strip large inline dataUrls from localStorage (they live in IndexedDB)
    const compact = list.map((item) => {
      if (item.attachment?.dataUrl && item.attachment.dataUrl.length > 36000) {
        return {
          ...item,
          attachment: {
            id: item.attachment.id,
            name: item.attachment.name,
            mimeType: item.attachment.mimeType,
            size: item.attachment.size,
            storedLocallyOnly: item.attachment.storedLocallyOnly,
          },
        };
      }
      return item;
    });
    localStorage.setItem(ANNOUNCEMENTS_META_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota errors
  }
}

export function isTombstonedAnnouncement(item: Partial<Announcement> | null | undefined): boolean {
  if (!item) return false;
  return item.deleted === true || item.title === '__DELETED__';
}

export function mergeAnnouncements(
  localList: Announcement[],
  remoteList: Announcement[],
  deletedRemoteIds: Set<string> = new Set()
): Announcement[] {
  const localById = new Map<string, Announcement>();
  for (const item of localList) {
    localById.set(item.id, item);
  }

  const deletedIds = new Set<string>(deletedRemoteIds);
  const remoteIds = new Set<string>();
  const map = new Map<string, Announcement>();

  for (const remote of remoteList) {
    if (isTombstonedAnnouncement(remote)) {
      deletedIds.add(remote.id);
      continue;
    }
    remoteIds.add(remote.id);
    const existing = localById.get(remote.id);
    if (!existing) {
      map.set(remote.id, { ...remote, syncScope: 'sheet' });
      continue;
    }
    const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
    const remoteTime = new Date(remote.updatedAt || remote.createdAt || 0).getTime();
    if (remoteTime >= existingTime) {
      map.set(remote.id, {
        ...remote,
        syncScope: 'sheet',
        attachment: remote.attachment?.dataUrl
          ? remote.attachment
          : remote.attachment
            ? { ...remote.attachment, dataUrl: existing.attachment?.dataUrl }
            : undefined,
      });
    } else {
      map.set(remote.id, { ...existing, syncScope: 'sheet' });
    }
  }

  // Only keep local-only items that were never synced to Google Sheet (and not tombstoned).
  // Any item with syncScope === 'sheet' (or legacy undefined) that is absent from remoteList
  // has been deleted on the server and MUST be removed from this browser as well.
  for (const local of localList) {
    if (remoteIds.has(local.id) || deletedIds.has(local.id)) continue;
    if (local.syncScope === 'local') {
      map.set(local.id, local);
    }
  }

  return sortAnnouncements(Array.from(map.values()));
}

export function sanitizeExternalUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Try adding https:// if user pasted e.g. drive.google.com/...
    if (!/^[a-z]+:/i.test(trimmed) && trimmed.includes('.')) {
      try {
        const parsed = new URL(`https://${trimmed}`);
        if (parsed.protocol === 'https:') return parsed.toString();
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatAnnouncementDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} · ${hours}:${mins}`;
}

export function isImageMime(mimeType: string, name = ''): boolean {
  if (mimeType.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp)$/i.test(name);
}

export function isPdfMime(mimeType: string, name = ''): boolean {
  if (mimeType === 'application/pdf') return true;
  return /\.pdf$/i.test(name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không thể đọc file'));
    };
    reader.onerror = () => reject(new Error('Không thể đọc file'));
    reader.readAsDataURL(file);
  });
}

function compressImageIfNeeded(dataUrl: string, maxWidth = 1400, quality = 0.78): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
      const targetW = Math.max(1, Math.round(img.width * ratio));
      const targetH = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const compressed = canvas.toDataURL('image/jpeg', quality);
      resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function prepareScheduleFile(
  file: File
): Promise<{ ok: true; attachment: ScheduleAttachment } | { ok: false; error: string }> {
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      ok: false,
      error: 'Chỉ hỗ trợ file PDF, ảnh (PNG, JPG, WEBP), Word (.doc/.docx) hoặc Excel (.xls/.xlsx).',
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'Dung lượng file quá lớn (tối đa 10 MB). Thầy/Cô có thể nén file hoặc dán link Google Drive.',
    };
  }

  let dataUrl = await readFileAsDataUrl(file);
  let mimeType = file.type || '';
  if (!mimeType) {
    if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
    else if (lower.endsWith('.png')) mimeType = 'image/png';
    else if (lower.endsWith('.webp')) mimeType = 'image/webp';
    else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (lower.endsWith('.docx'))
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (lower.endsWith('.doc')) mimeType = 'application/msword';
    else if (lower.endsWith('.xlsx'))
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    else if (lower.endsWith('.xls')) mimeType = 'application/vnd.ms-excel';
    else mimeType = 'application/octet-stream';
  }

  if (isImageMime(mimeType, file.name)) {
    const compressed = await compressImageIfNeeded(dataUrl);
    if (compressed !== dataUrl) {
      dataUrl = compressed;
      mimeType = 'image/jpeg';
    }
  }

  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const approxSize = Math.round(((dataUrl.split(',')[1] || '').length * 3) / 4);

  return {
    ok: true,
    attachment: {
      id,
      name: file.name,
      mimeType,
      size: approxSize || file.size,
      dataUrl,
      storedLocallyOnly: dataUrl.length > 34000,
    },
  };
}

export async function resolveAttachmentDataUrl(
  attachment: ScheduleAttachment | undefined
): Promise<string | null> {
  if (!attachment) return null;
  if (attachment.dataUrl) return attachment.dataUrl;
  return getAttachmentBlob(attachment.id);
}

export function dataUrlToObjectUrl(dataUrl: string): string | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
