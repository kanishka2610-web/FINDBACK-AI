import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Plus, Trash2, Sparkles, AlertCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { ReportAuthGate } from '@/components/auth/ReportAuthGate';
import { ImageUploader } from '@/components/items/ImageUploader';
import { LocationPicker } from '@/components/items/LocationPicker';
import { DEFAULT_MAP_CENTER, ITEM_CATEGORIES } from '@/config/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { itemsService } from '@/services/itemsService';
import type { LocationData } from '@/types/common';
import type { ItemCategory, PrivateSecretClue } from '@/types/item';

export function ReportLostPage() {
  useDocumentTitle('Report Lost Item');
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [publicDescription, setPublicDescription] = useState('');
  const [identifyingMarks, setIdentifyingMarks] = useState('');
  const [eventTimestamp, setEventTimestamp] = useState(
    new Date(Date.now() - 3600000).toISOString().slice(0, 16)
  );
  const [location, setLocation] = useState<LocationData>({
    ...DEFAULT_MAP_CENTER,
    addressLabel: 'Civic Center / Main Library',
  });
  const [images, setImages] = useState<string[]>([]);
  const [privateClues, setPrivateClues] = useState<PrivateSecretClue[]>([
    { id: 'clue-1', label: 'Hidden engraving, sticker, or serial tail', value: '' },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const addClueRow = () => {
    setPrivateClues((prev) => [
      ...prev,
      { id: `clue-${Date.now()}`, label: 'Additional private clue', value: '' },
    ]);
  };

  const updateClue = (id: string, field: 'label' | 'value', next: string) => {
    setPrivateClues((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: next } : c)));
  };

  const removeClue = (id: string) => {
    if (privateClues.length <= 1) return;
    setPrivateClues((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!user) {
      setFormError('Sign in to continue before submitting a lost item report.');
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDesc = publicDescription.trim();
    const cleanedClues = privateClues
      .map((c) => ({ ...c, label: c.label.trim(), value: c.value.trim() }))
      .filter((c) => c.label.length >= 2 && c.value.length >= 2);

    if (trimmedTitle.length < 3) {
      setFormError('Item name must be at least 3 characters.');
      return;
    }
    if (trimmedDesc.length < 10) {
      setFormError('Public description must be at least 10 characters.');
      return;
    }
    if (location.addressLabel.trim().length < 2) {
      setFormError('Please specify an approximate location label or select a pin on the map.');
      return;
    }
    if (cleanedClues.length === 0) {
      setFormError('Please provide at least one private ownership clue for verification.');
      return;
    }

    setSubmitting(true);
    try {
      await itemsService.createReport(
        {
          type: 'lost',
          title: trimmedTitle,
          category,
          publicDescription: trimmedDesc,
          identifyingMarks: identifyingMarks.trim(),
          eventTimestamp: new Date(eventTimestamp).toISOString(),
          location: {
            lat: location.lat,
            lng: location.lng,
            addressLabel: location.addressLabel.trim(),
          },
          imageUrls: images,
          privateClues: cleanedClues,
        },
        {
          uid: user.uid,
          displayName: user.displayName || 'Community Member',
        }
      );
      showToast(
        'Lost report submitted',
        'Your report is saved with private clues isolated from public listings.',
        'success'
      );
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please check all fields and retry.';
      setFormError(msg);
      showToast('Failed to submit report', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ReportAuthGate reportLabel="Report Lost Item">
      <AppShell>
      <div className="mx-auto max-w-3xl px-3.5 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Report a Lost Item
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Provide visual details and private ownership clues. Private clues and exact coordinates are never published.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          <section className="surface-card space-y-5 rounded-2xl p-4 sm:p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              1. Item Photos &amp; Public Details
            </h2>

            <ImageUploader
              images={images}
              onChange={setImages}
              reportType="lost"
              label="Reference Photos (optional but boosts CLIP match precision)"
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="lost-title"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Item Name *
                </label>
                <input
                  id="lost-title"
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Sony WH-1000XM5 Headphones"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="lost-category"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Category *
                </label>
                <select
                  id="lost-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {ITEM_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="lost-description"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Public Description *
              </label>
              <textarea
                id="lost-description"
                required
                minLength={10}
                rows={3}
                value={publicDescription}
                onChange={(e) => setPublicDescription(e.target.value)}
                placeholder="Describe brand, color, material, and visible accessories. Avoid pasting sensitive IDs or home addresses."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="lost-marks"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Additional Identifying Characteristics
              </label>
              <input
                id="lost-marks"
                type="text"
                value={identifyingMarks}
                onChange={(e) => setIdentifyingMarks(e.target.value)}
                placeholder="e.g. Fine silver scratch near left hinge, frayed zipper strap"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </section>

          <section className="surface-card space-y-5 rounded-2xl p-4 sm:p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              2. Last-Seen Time &amp; Location
            </h2>

            <div>
              <label
                htmlFor="lost-datetime"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Approximate Date &amp; Time Lost *
              </label>
              <input
                id="lost-datetime"
                type="datetime-local"
                required
                value={eventTimestamp}
                onChange={(e) => setEventTimestamp(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <LocationPicker value={location} onChange={setLocation} />
          </section>

          <section className="surface-card space-y-4 rounded-2xl border-emerald-200/80 p-6 dark:border-emerald-900/60">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                  <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  3. Private Ownership Verification Clues *
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Stored in an isolated secret subcollection. Never displayed on public pages.
                </p>
              </div>
              <button
                type="button"
                onClick={addClueRow}
                className="min-h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Clue
              </button>
            </div>

            <div className="space-y-3">
              {privateClues.map((clue, index) => (
                <div key={clue.id} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                  <input
                    type="text"
                    required
                    aria-label={`Private clue label ${index + 1}`}
                    value={clue.label}
                    onChange={(e) => updateClue(clue.id, 'label', e.target.value)}
                    placeholder="Clue type (e.g. Inside pocket)"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    aria-label={`Private clue answer ${index + 1}`}
                    value={clue.value}
                    onChange={(e) => updateClue(clue.id, 'value', e.target.value)}
                    placeholder="Exact detail only you know"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={privateClues.length <= 1}
                    onClick={() => removeClue(clue.id)}
                    aria-label="Remove private clue"
                    className="flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Submitting & Indexing...' : 'Submit Lost Report'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
    </ReportAuthGate>
  );
}
