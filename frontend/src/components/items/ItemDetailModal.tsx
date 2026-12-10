import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Edit3, MapPin, ShieldCheck, Tag, Trash2, User as UserIcon, X } from 'lucide-react';
import { LocationPicker } from '@/components/items/LocationPicker';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/context/ToastContext';
import { itemsService } from '@/services/itemsService';
import type { ItemReport } from '@/types/item';

interface ItemDetailModalProps {
  item: ItemReport | null;
  onClose: () => void;
  onUpdated?: (updated: ItemReport) => void;
  onDeleted?: (deletedId: string) => void;
}

export function ItemDetailModal({
  item,
  onClose,
  onUpdated,
  onDeleted,
}: ItemDetailModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [publicDescription, setPublicDescription] = useState('');
  const [identifyingMarks, setIdentifyingMarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!item) return;
    setActivePhotoIndex(0);
    setEditing(false);
    setTitle(item.title);
    setPublicDescription(item.publicDescription);
    setIdentifyingMarks(item.identifyingMarks);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, confirmDeleteOpen, onClose]);

  if (!item) return null;

  const canManage = Boolean(user && (user.uid === item.reporterId || user.role === 'admin'));
  const activePhoto = item.imageUrls[activePhotoIndex] ?? item.imageUrls[0] ?? null;

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await itemsService.updateReport(item.id, {
        title: title.trim(),
        publicDescription: publicDescription.trim(),
        identifyingMarks: identifyingMarks.trim(),
      });
      showToast('Report updated', 'Public report details saved.', 'success');
      setEditing(false);
      onUpdated?.(updated);
    } catch (err) {
      showToast(
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update report.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await itemsService.deleteReport(item.id);
      showToast('Report deleted', `"${item.title}" has been removed.`, 'info');
      setConfirmDeleteOpen(false);
      onDeleted?.(item.id);
      onClose();
    } catch (err) {
      showToast(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete report.',
        'error'
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="surface-card flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={item.type} />
            <StatusBadge status={item.status} />
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 capitalize dark:text-slate-400">
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              {item.category.replace('_', ' ')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto p-6">
          {/* Photos */}
          <div className="space-y-2.5">
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={item.title}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  No photograph uploaded
                </div>
              )}
            </div>
            {item.imageUrls.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {item.imageUrls.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    aria-label={`View photo ${idx + 1}`}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${
                      idx === activePhotoIndex
                        ? 'border-blue-600'
                        : 'border-slate-200 opacity-75 hover:opacity-100 dark:border-slate-700'
                    }`}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {editing ? (
            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-report-title"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Item Title
                </label>
                <input
                  id="edit-report-title"
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-report-desc"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Public Description
                </label>
                <textarea
                  id="edit-report-desc"
                  required
                  minLength={10}
                  rows={3}
                  value={publicDescription}
                  onChange={(e) => setPublicDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-report-marks"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Identifying Marks
                </label>
                <input
                  id="edit-report-marks"
                  type="text"
                  value={identifyingMarks}
                  onChange={(e) => setIdentifyingMarks(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-10 rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 id="item-detail-title" className="text-xl font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {item.publicDescription}
                </p>
                {item.identifyingMarks && (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Visible features:
                    </span>{' '}
                    {item.identifyingMarks}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <MapPin className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>{item.location.addressLabel}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>{new Date(item.eventTimestamp).toLocaleString()}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <UserIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>Reported by {item.reporterDisplayName}</span>
                </div>
              </div>

              {item.hasPrivateClues && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Private ownership verification clues are securely isolated and never shown publicly.
                  </span>
                </div>
              )}

              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Approximate Public Area ({item.location.fuzzyRadiusMeters ?? 150}m radius)
                </h3>
                <LocationPicker
                  readonly
                  heightClassName="h-[200px] sm:h-[240px]"
                  value={item.location}
                  markers={[
                    {
                      id: item.id,
                      title: item.title,
                      lat: item.location.lat,
                      lng: item.location.lng,
                      type: item.type,
                      addressLabel: item.location.addressLabel,
                      fuzzyRadiusMeters: item.location.fuzzyRadiusMeters ?? 150,
                    },
                  ]}
                />
              </div>
            </div>
          )}
        </div>

        {canManage && !editing && (
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Report
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Report
            </button>
          </div>
        )}
      </div>

      <ConfirmationModal
        open={confirmDeleteOpen}
        title="Delete this report?"
        description={`"${item.title}" will be permanently deleted.`}
        confirmLabel="Delete Report"
        tone="danger"
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
