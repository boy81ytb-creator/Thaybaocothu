import { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Loader2, Lock, X } from 'lucide-react';
import { verifyAndFetchAdminData } from '../services/sheetApi';
import type { SubmissionRecord } from '../types/exam';

interface AdminLoginModalProps {
  onClose: () => void;
  onSuccess: (pass: string, results: SubmissionRecord[]) => void;
}

export function AdminLoginModal({ onClose, onSuccess }: AdminLoginModalProps) {
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!password.trim()) {
      setError('Vui lòng nhập mật khẩu quản trị.');
      return;
    }

    setLoading(true);
    const res = await verifyAndFetchAdminData(password);
    setLoading(false);

    if (!res.ok) {
      setError(res.message || 'Mật khẩu không chính xác hoặc lỗi kết nối.');
      return;
    }

    onSuccess(password.trim(), res.results);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Đăng nhập Quản trị</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Xác thực trực tiếp qua Google Sheet của Thầy/Cô
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700 mb-1.5">
            Mật khẩu quản trị
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              placeholder="Nhập mật khẩu..."
              className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:bg-indigo-400 text-sm font-semibold text-white"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{loading ? 'Đang kiểm tra...' : 'Đăng nhập'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
