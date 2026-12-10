import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, EyeOff, Plus, ShieldCheck, Trash2 } from 'lucide-react';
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

export function ReportFoundPage() {
  useDocumentTitle('Report Found Item');
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [publicDescription, setPublicDescription] = useState('');
  const [publicVisibleDetails, setPublicVisibleDetails] = useState('');
  const [eventTimestamp, setEventTimestamp] = useState(new Date().toISOString().slice(0, 16));
  const [location, setLocation] = useState<LocationData>({
    ...DEFAULT_MAP_CENTER,
    addressLabel: 'UN Plaza / Transit Entrance',
  });
  const [images, setImages] = useState<string[]>([]);
  const [finderSecrets, setFinderSecrets] = useState<PrivateSecretClue[]>([
    { id: 'fsec-1', label: 'Hidden detail (only real owner knows)', value: '' },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const addSecretRow = () => {
    setFinderSecrets((prev) => [
      ...prev,
      { id: `fsec-${Date.now()}`, label: 'Contents / engraving / sticker', value: '' },
    ]);
  };

  const updateSecret = (id: string, field: 'label' | 'value', next: string) => {
    setFinderSecrets((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: next } : s)));
  };

  const removeSecret = (id: string) => {
    if (finderSecrets.length <= 1) return;
    setFinderSecrets((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!user) {
      setFormError('Sign in to continue before submitting a found item report.');
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDesc = publicDescription.trim();
    const cleanedSecrets = finderSecrets
      .map((s) => ({ ...s, label: s.label.trim(), value: s.value.trim() }))
      .filter((s) => s.label.length >= 2 && s.value.length >= 2);

    if (trimmedTitle.length < 3) {
      setFormError('Item name must be at least 3 characters.');
      return;
    }
    if (trimmedDesc.length < 10) {
      setFormError('Item description must be at least 10 characters.');
      return;
    }
    if (location.addressLabel.trim().length < 2) {
      setFormError('Please specify an approximate found location label.');
      return;
    }
    if (cleanedSecrets.length === 0) {
      setFormError('Please provide at least one private detail for ownership verification.');
      return;
    }

    setSubmitting(true);
    try {
      await itemsService.createReport(
        {
          type: 'found',
          title: trimmedTitle,
          category,
          publicDescription: trimmedDesc,
          identifyingMarks: publicVisibleDetails.trim(),
          eventTimestamp: new Date(eventTimestamp).toISOString(),
          location: {
            lat: location.lat,
            lng: location.lng,
            addressLabel: location.addressLabel.trim(),
          },
          imageUrls: images,
          privateClues: cleanedSecrets,
        },
        {
          uid: user.uid,
          displayName: user.displayName || 'Community Finder',
        }
      );
      showToast(
        'Found item logged',
        'Your private verification details are isolated from public listings.',
        'success'
      );
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setFormError(msg);
      showToast('Failed to publish found report', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ReportAuthGate reportLabel="Report Found Item">
      <AppShell>
      <div className="mx-auto max-w-3xl px-3.5 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Report a Found Item
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Share safe public clues so the owner can recognize the item, while keeping secret details hidden for verification.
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
              1. Found Item Photos &amp; Public Summary
            </h2>

            <ImageUploader
              images={images}
              onChange={setImages}
              reportType="found"
              label="Found Item Photos"
              helperText="Avoid photographing sensitive IDs, credit card digits, or private inner contents directly."
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="found-title"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Item Name *
                </label>
                <input
                  id="found-title"
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Black Over-Ear Headphones in Gray Case"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="found-category"
                  className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                  Category *
                </label>
                <select
                  id="found-category"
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
                htmlFor="found-description"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Item Description *
              </label>
              <textarea
                id="found-description"
                required
                minLength={10}
                rows={3}
                value={publicDescription}
                onChange={(e) => setPublicDescription(e.target.value)}
                placeholder="Describe general appearance, where it was turned in, and safe pickup notes."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="found-public-details"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Visible Characteristics
              </label>
              <input
                id="found-public-details"
                type="text"
                value={publicVisibleDetails}
                onChange={(e) => setPublicVisibleDetails(e.target.value)}
                placeholder="e.g. Outer shell intact, zipper pull working"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </section>

          <section className="surface-card space-y-5 rounded-2xl p-4 sm:p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              2. Found Date, Time &amp; Location
            </h2>

            <div>
              <label
                htmlFor="found-datetime"
                className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Found Date &amp; Time *
              </label>
              <input
                id="found-datetime"
                type="datetime-local"
                required
                value={eventTimestamp}
                onChange={(e) => setEventTimestamp(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <LocationPicker value={location} onChange={setLocation} />
          </section>

          <section className="surface-card space-y-4 rounded-2xl border-violet-200/80 p-6 dark:border-violet-900/60">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                  <EyeOff className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  3. Private Details Known Only to You (For Verification) *
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Never shown in public listings. Our AI Agent converts these into non-leading verification questions for claimants.
                </p>
              </div>
              <button
                type="button"
                onClick={addSecretRow}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Detail
              </button>
            </div>

            <div className="space-y-3">
              {finderSecrets.map((secret, index) => (
                <div key={secret.id} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                  <input
                    type="text"
                    required
                    aria-label={`Private detail category ${index + 1}`}
                    value={secret.label}
                    onChange={(e) => updateSecret(secret.id, 'label', e.target.value)}
                    placeholder="Category (e.g. Case pocket contents)"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    aria-label={`Private detail value ${index + 1}`}
                    value={secret.value}
                    onChange={(e) => updateSecret(secret.id, 'value', e.target.value)}
                    placeholder="Secret detail (e.g. Blue mountain sticker + gold jack adapter)"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={finderSecrets.length <= 1}
                    onClick={() => removeSecret(secret.id)}
                    aria-label="Remove private detail"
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
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-700 px-6 text-sm font-semibold text-white shadow-sm hover:bg-cyan-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Securing & Indexing...' : 'Submit Found Report'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
    </ReportAuthGate>
  );
}
