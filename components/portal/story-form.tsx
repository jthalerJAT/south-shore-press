'use client';

import { useState } from 'react';
import { FormatTextarea } from '@/components/portal/format-textarea';
import { useFormState, useFormStatus } from 'react-dom';
import Link from 'next/link';
import { Plus, X, ChevronUp, ChevronDown } from 'lucide-react';
import { createStoryAction, updateStoryAction, deleteStoryAction } from '@/app/portal/actions';
import {
  SITE_SECTIONS,
  SPORTS_SUBCATEGORIES,
  PRINT_ONLY_SLUG,
  PRINT_ONLY_LABEL,
} from '@/lib/site-config';
import { StatusBadge } from './status-badge';
import { PhotoUrlField } from '@/app/portal/all/newspaper-creator/photo-url-field';
import { cn } from '@/lib/utils';

type StoryDefaults = {
  id?: string;
  headline?: string | null;
  subline?: string | null;
  byline?: string | null;
  body?: string | null;
  hero_photo_url?: string | null;
  photo_caption?: string | null;
  photo_credit?: string | null;
  extra_photo_urls?: string[] | null;
  extra_photo_captions?: string[] | null;
  extra_photo_credits?: string[] | null;
  categories?: string[] | null;
  sponsored?: boolean | null;
  status?: 'draft' | 'submitted' | 'published' | 'unpublished';
  published_at?: string | null;
};

type Props = {
  mode: 'create' | 'edit';
  role: import('@/lib/auth').UserRole;
  defaults?: StoryDefaults;
  /** Read-only banner content shown above the form, e.g. saved confirmation. */
  flash?: string | null;
  /** Author id (for journalists looking at someone else's story this is
   *  the original author; pass user.id for create mode). */
  authorId?: string;
  /** True iff the current user can act on this story (editor/admin OR
   *  journalist who owns it). When false, form is disabled. */
  canEdit: boolean;
};

/**
 * Shared create + edit form. Renders all story fields plus a row of
 * workflow buttons that vary by role and current status.
 *
 * Workflow rules (matches v1, per the role matrix surfaced during Phase 5
 * planning):
 *   Journalist on own story:
 *     draft     → Save, Submit, Delete
 *     submitted → Save, Delete       (no re-submit; editor will publish)
 *     published → read-only          (can't edit after publish)
 *     unpublished → read-only        (editor must downgrade first)
 *   Editor / Admin on any story:
 *     draft     → Save, Publish, Delete
 *     submitted → Save, Publish, Downgrade, Delete
 *     published → Save, Unpublish, Downgrade, Delete
 *     unpublished → Save, Publish, Downgrade, Delete
 */
export function StoryForm({ mode, role, defaults, flash, canEdit }: Props) {
  const action = mode === 'create' ? createStoryAction : updateStoryAction;
  const [state, formAction] = useFormState(action, { error: null });

  const status = defaults?.status ?? 'draft';
  // 'master admin' is treated as an editor-tier role too - see
  // canManageAllStories in lib/auth.ts. Anyone NOT in that set is a
  // journalist (or an unknown role, which we treat as journalist).
  const isEditor =
    role === 'editor' || role === 'admin' || role === 'master admin';
  const isJournalist = !isEditor;

  // Journalists now publish/manage their OWN stories, so the only read-only
  // case is editing a story you don't own (canEdit is false then; the server
  // also rejects the write).
  const disabled = !canEdit;

  // Backdate control (editor-tier only) - for cherry-picked archive content
  // that should sort/display with its original date instead of "today".
  const [showBackdate, setShowBackdate] = useState(false);
  const existingDate = defaults?.published_at ? defaults.published_at.slice(0, 10) : '';

  // Hero media is controlled so the "+ Upload Photo" button can set the URL.
  const [heroUrl, setHeroUrl] = useState(defaults?.hero_photo_url ?? '');

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {/* Hidden fields */}
      {mode === 'edit' && defaults?.id ? (
        <input type="hidden" name="id" value={defaults.id} />
      ) : null}

      {flash ? (
        <div
          role="status"
          className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2"
        >
          {flash}
        </div>
      ) : null}

      {state?.error ? (
        <div
          role="alert"
          className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2"
        >
          {state?.error}
        </div>
      ) : null}

      {disabled && status !== 'draft' ? (
        <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 flex items-center gap-3">
          <StatusBadge status={status} />
          <span>
            {isJournalist
              ? 'Read-only: you can only edit your own stories.'
              : 'Read-only.'}
          </span>
        </div>
      ) : null}

      {/* Headline */}
      <Field label="Headline" htmlFor="headline" required>
        <input
          id="headline"
          name="headline"
          type="text"
          defaultValue={defaults?.headline ?? ''}
          required
          disabled={disabled}
          maxLength={200}
          className="block w-full rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
        />
      </Field>

      {/* Subline */}
      <Field label="Subline / Deck" htmlFor="subline" hint="Optional. One sentence under the headline.">
        <input
          id="subline"
          name="subline"
          type="text"
          defaultValue={defaults?.subline ?? ''}
          disabled={disabled}
          maxLength={300}
          className="block w-full rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
        />
      </Field>

      {/* Byline */}
      <Field label="Byline" htmlFor="byline" hint="Defaults to your display name on first save.">
        <input
          id="byline"
          name="byline"
          type="text"
          defaultValue={defaults?.byline ?? ''}
          disabled={disabled}
          maxLength={120}
          className="block w-full rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
        />
      </Field>

      {/* Categories */}
      <Field label="Sections" hint="Pick one or more. The first checked is the canonical section.">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {SITE_SECTIONS.map((section) => {
            const checked = defaults?.categories?.includes(section.slug) ?? false;
            return (
              <label
                key={section.slug}
                className={cn(
                  'flex items-center gap-2 px-3 py-2 border rounded cursor-pointer text-sm',
                  checked
                    ? 'border-brand-red bg-red-50 text-brand-red font-medium'
                    : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50',
                  disabled && 'opacity-60 cursor-not-allowed'
                )}
              >
                <input
                  type="checkbox"
                  name="categories"
                  value={section.slug}
                  defaultChecked={checked}
                  disabled={disabled}
                  className="accent-brand-red"
                />
                {section.label}
              </label>
            );
          })}
        </div>
      </Field>

      {/* Print Edition Only - saves the story and keeps it in every editor
          list + the Newspaper Creator story bank, but excludes it from the
          public website entirely. */}
      <Field
        label="Print edition"
        hint="Keeps the story OUT of the website, but available in the Newspaper Creator."
      >
        <label
          className={cn(
            'inline-flex items-center gap-2 px-3 py-2 border rounded cursor-pointer text-sm',
            (defaults?.categories?.includes(PRINT_ONLY_SLUG) ?? false)
              ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium'
              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50',
            disabled && 'opacity-60 cursor-not-allowed'
          )}
        >
          <input
            type="checkbox"
            name="categories"
            value={PRINT_ONLY_SLUG}
            defaultChecked={defaults?.categories?.includes(PRINT_ONLY_SLUG) ?? false}
            disabled={disabled}
            className="accent-blue-600"
          />
          {PRINT_ONLY_LABEL}
        </label>
      </Field>

      {/* Sponsored story - byline renders as "Sponsored Story by ..." on the
          website and in the Newspaper Creator. */}
      <Field
        label="Sponsored story"
        hint='Paid placement. The byline reads "Sponsored Story by ..." on the website and in print.'
      >
        <label
          className={cn(
            'inline-flex items-center gap-2 px-3 py-2 border rounded cursor-pointer text-sm',
            (defaults?.sponsored ?? false)
              ? 'border-amber-600 bg-amber-50 text-amber-700 font-medium'
              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50',
            disabled && 'opacity-60 cursor-not-allowed'
          )}
        >
          <input
            type="checkbox"
            name="sponsored"
            value="1"
            defaultChecked={defaults?.sponsored ?? false}
            disabled={disabled}
            className="accent-amber-600"
          />
          Tag as Sponsored Story
        </label>
      </Field>

      {/* Sports sub-categories. These auto-imply 'Sports' on save (the
          server action will add it if any sub-cat is checked), so the
          editor only needs to pick the finest-grained tag. */}
      <Field
        label="Sports sub-category"
        hint="Picking any of these automatically tags the story as Sports too."
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {SPORTS_SUBCATEGORIES.map((sub) => {
            const checked = defaults?.categories?.includes(sub.slug) ?? false;
            return (
              <label
                key={sub.slug}
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1.5 border rounded cursor-pointer text-sm',
                  checked
                    ? 'border-brand-red bg-red-50 text-brand-red font-medium'
                    : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50',
                  disabled && 'opacity-60 cursor-not-allowed'
                )}
              >
                <input
                  type="checkbox"
                  name="categories"
                  value={sub.slug}
                  defaultChecked={checked}
                  disabled={disabled}
                  className="accent-brand-red"
                />
                {sub.label}
              </label>
            );
          })}
        </div>
      </Field>

      {/* Hero media */}
      <Field
        label="Hero media URL"
        htmlFor="hero_photo_url"
        hint="Paste an image URL or a YouTube link (watch / shorts / youtu.be all work)."
      >
        <PhotoUrlField
          name="hero_photo_url"
          value={heroUrl}
          onChange={setHeroUrl}
          disabled={disabled}
          placeholder="Paste an image or YouTube URL, or upload →"
        />
      </Field>

      {/* Photo caption + credit - both optional */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <Field label="Photo caption" htmlFor="photo_caption" hint="Optional. Shown under the hero photo.">
          <input
            id="photo_caption"
            name="photo_caption"
            type="text"
            defaultValue={defaults?.photo_caption ?? ''}
            disabled={disabled}
            className="block w-full rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
          />
        </Field>
        <Field label="Photo credit" htmlFor="photo_credit" hint="Optional. e.g. the photographer or source.">
          <input
            id="photo_credit"
            name="photo_credit"
            type="text"
            defaultValue={defaults?.photo_credit ?? ''}
            disabled={disabled}
            className="block w-full rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
          />
        </Field>
      </div>

      {/* Body */}
      <Field label="Body" htmlFor="body" hint="Plain text. Blank lines separate paragraphs.">
        <FormatTextarea
          id="body"
          name="body"
          defaultValue={defaults?.body ?? ''}
          disabled={disabled}
          rows={16}
          className="block w-full rounded border border-zinc-300 px-3 py-2 text-base font-serif focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red disabled:bg-zinc-50 disabled:text-zinc-500"
        />
      </Field>

      {/* Extra photos - dynamic list of URL inputs. Optional, unlimited. */}
      <Field
        label="Additional photos"
        hint="Optional. These run through the body of the story, in the order listed here — use the arrows to reorder. Image or YouTube URLs both work. Caption and credit are per photo."
      >
        <ExtraPhotosField
          defaultUrls={defaults?.extra_photo_urls ?? []}
          defaultCaptions={defaults?.extra_photo_captions ?? []}
          defaultCredits={defaults?.extra_photo_credits ?? []}
          disabled={disabled}
        />
      </Field>

      {/* Backdate (editor-tier only): publish older archive content with its
          original date so it sorts + displays correctly. */}
      {isEditor && !disabled ? (
        <div className="pt-4 border-t border-zinc-200">
          {!showBackdate ? (
            <button
              type="button"
              onClick={() => setShowBackdate(true)}
              className="text-sm font-medium text-brand-red hover:underline"
            >
              Backdate article
            </button>
          ) : (
            <div className="rounded border border-amber-200 bg-amber-50/60 p-3">
              <label htmlFor="published_at_override" className="block text-sm font-medium text-zinc-800">
                Publish date{' '}
                <span className="font-normal text-zinc-500">- sets the date this article sorts &amp; displays by</span>
              </label>
              <div className="mt-1 flex items-center gap-3">
                <input
                  id="published_at_override"
                  name="published_at_override"
                  type="date"
                  defaultValue={existingDate}
                  max={new Date().toISOString().slice(0, 10)}
                  className="rounded border border-zinc-300 px-3 py-2 text-base focus:border-brand-red focus:outline-none focus:ring-1 focus:ring-brand-red"
                />
                <button
                  type="button"
                  onClick={() => setShowBackdate(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-800"
                >
                  Cancel - use today
                </button>
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                Applied when you Publish (or re-save a published story). Leave the backdate closed to use today.
              </p>
            </div>
          )}
        </div>
      ) : null}

      {/* Workflow buttons */}
      {!disabled ? (
        <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-zinc-200">
          <SubmitBtn intent="save" variant="primary">
            {status === 'draft' || mode === 'create' ? 'Save Draft' : 'Save Changes'}
          </SubmitBtn>

          {/* Publish - available to editors AND journalists (journalists for
              their own stories only; the form is disabled otherwise). Covers
              first-publish AND re-publish of an unpublished story. */}
          {status !== 'published' ? (
            <SubmitBtn intent="publish" variant="secondary">
              Publish Story
            </SubmitBtn>
          ) : null}

          {/* Unpublish */}
          {status === 'published' ? (
            <SubmitBtn intent="unpublish" variant="warning">
              Unpublish
            </SubmitBtn>
          ) : null}

          {/* Downgrade to Draft */}
          {status !== 'draft' ? (
            <SubmitBtn intent="downgrade" variant="ghost">
              Downgrade to Draft
            </SubmitBtn>
          ) : null}

          {/* Delete on edit mode only. Uses `formAction` to override the
              parent form's action with the delete server action - keeps
              the markup as a single form (no invalid nesting). */}
          {mode === 'edit' && defaults?.id ? (
            <div className="ml-auto">
              <DeleteButton headline={defaults.headline ?? '(untitled)'} />
            </div>
          ) : null}

          <Link
            href="/portal"
            className="text-sm text-zinc-500 hover:text-zinc-700 px-3 py-1.5"
          >
            Cancel
          </Link>
        </div>
      ) : (
        <div className="pt-4 border-t border-zinc-200">
          <Link
            href="/portal"
            className="text-sm text-zinc-500 hover:text-zinc-700"
          >
            ← Back to portal
          </Link>
        </div>
      )}
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-zinc-800"
      >
        {label}
        {required ? <span className="text-brand-red ml-0.5">*</span> : null}
      </label>
      {hint ? (
        <div className="mt-0.5 text-xs text-zinc-500">{hint}</div>
      ) : null}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

const BTN_VARIANTS = {
  primary:
    'bg-brand-red hover:bg-brand-red-dark text-white border-brand-red',
  secondary:
    'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-900',
  warning:
    'bg-amber-600 hover:bg-amber-700 text-white border-amber-600',
  ghost:
    'bg-white hover:bg-zinc-50 text-zinc-700 border-zinc-300',
} as const;

function SubmitBtn({
  intent,
  variant,
  children,
}: {
  intent: 'save' | 'submit' | 'publish' | 'unpublish' | 'downgrade';
  variant: keyof typeof BTN_VARIANTS;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className={cn(
        'px-4 py-2 text-sm font-medium uppercase tracking-wide border rounded transition-colors disabled:opacity-60 disabled:cursor-not-allowed',
        BTN_VARIANTS[variant]
      )}
    >
      {pending ? 'Working…' : children}
    </button>
  );
}

/** Confirm-before-delete button. Sits inside the same <form> as the
 *  workflow buttons but uses `formAction` to dispatch to the delete
 *  server action instead of the parent's save action. The hidden id
 *  field comes from the parent form. */
function DeleteButton({ headline }: { headline: string }) {
  return (
    <button
      type="submit"
      formAction={deleteStoryAction}
      onClick={(e) => {
        if (!confirm(`Delete "${headline}"? This can't be undone.`)) {
          e.preventDefault();
        }
      }}
      className="px-4 py-2 text-sm font-medium uppercase tracking-wide border border-red-300 text-red-700 bg-white hover:bg-red-50 rounded transition-colors"
    >
      Delete
    </button>
  );
}

/**
 * Dynamic list of additional-photo rows. Each row submits three inputs —
 * `extra_photo_url`, `extra_photo_caption`, `extra_photo_credit` — and all
 * three are ALWAYS rendered, even when blank, so the server's
 * FormData.getAll() lists stay index-aligned. The action zips them and
 * drops rows with no URL (zipPhotoRows), which is why a caption typed
 * against a blank URL row disappears with it.
 *
 * Row order is editorial order: planStoryPhotos() spreads these through
 * the article body in the order they appear here, so the up/down arrows
 * are how a reporter decides which photo a reader meets first.
 *
 * Pre-fills from the three parallel columns. Captions/credits may be
 * shorter than the URL list on a story saved before migration 060, so
 * they're read positionally with a blank fallback.
 */
type PhotoRow = { url: string; caption: string; credit: string };

function ExtraPhotosField({
  defaultUrls,
  defaultCaptions,
  defaultCredits,
  disabled,
}: {
  defaultUrls: string[];
  defaultCaptions: string[];
  defaultCredits: string[];
  disabled: boolean;
}) {
  const [rows, setRows] = useState<PhotoRow[]>(() =>
    defaultUrls.length > 0
      ? defaultUrls.map((url, i) => ({
          url,
          caption: defaultCaptions[i] ?? '',
          credit: defaultCredits[i] ?? '',
        }))
      : [{ url: '', caption: '', credit: '' }]
  );

  function addRow() {
    setRows((prev) => [...prev, { url: '', caption: '', credit: '' }]);
  }
  function removeRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }
  function patchRow(idx: number, patch: Partial<PhotoRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  /** Swap a row with its neighbour. `delta` is -1 (up) or +1 (down). */
  function moveRow(idx: number, delta: number) {
    setRows((prev) => {
      const to = idx + delta;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[to]] = [next[to], next[idx]];
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, idx) => (
        <div
          key={idx}
          className="rounded border border-zinc-200 bg-zinc-50/60 p-2.5 flex flex-col gap-2"
        >
          <div className="flex items-start gap-2">
            <span className="mt-2 text-[11px] font-bold uppercase tracking-widest text-zinc-400 w-10 shrink-0">
              {`No. ${idx + 1}`}
            </span>
            <div className="flex-1">
              <PhotoUrlField
                name="extra_photo_url"
                value={row.url}
                onChange={(v) => patchRow(idx, { url: v })}
                disabled={disabled}
              />
            </div>
            {/* Reorder arrows — row order decides where each photo lands in
                the body, so they're only useful once there's a second row. */}
            {rows.length > 1 ? (
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => moveRow(idx, -1)}
                  disabled={disabled || idx === 0}
                  aria-label={`Move photo ${idx + 1} earlier`}
                  className="px-1 text-zinc-500 hover:text-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => moveRow(idx, 1)}
                  disabled={disabled || idx === rows.length - 1}
                  aria-label={`Move photo ${idx + 1} later`}
                  className="px-1 text-zinc-500 hover:text-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            ) : null}
            {/* Only show Remove if there's more than one row OR the row has
                content; otherwise the lone empty row stays as a paste target. */}
            {rows.length > 1 || row.url || row.caption || row.credit ? (
              <button
                type="button"
                onClick={() => removeRow(idx)}
                disabled={disabled}
                aria-label={`Remove photo ${idx + 1}`}
                className="p-2 text-zinc-500 hover:text-red-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <span className="w-8" aria-hidden="true" />
            )}
          </div>

          {/* Caption + credit for THIS photo. Always submitted, blank or
              not, so the server can zip them against the URL above. */}
          <div className="flex flex-col sm:flex-row gap-2 sm:pl-12">
            <input
              type="text"
              name="extra_photo_caption"
              value={row.caption}
              onChange={(e) => patchRow(idx, { caption: e.target.value })}
              disabled={disabled}
              aria-label={`Caption for photo ${idx + 1}`}
              placeholder="Caption (optional)"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-zinc-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-red/40 disabled:bg-zinc-100 disabled:cursor-not-allowed"
            />
            <input
              type="text"
              name="extra_photo_credit"
              value={row.credit}
              onChange={(e) => patchRow(idx, { credit: e.target.value })}
              disabled={disabled}
              aria-label={`Credit for photo ${idx + 1}`}
              placeholder="Credit (optional)"
              className="sm:w-56 px-2.5 py-1.5 text-sm border border-zinc-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-red/40 disabled:bg-zinc-100 disabled:cursor-not-allowed"
            />
          </div>
        </div>
      ))}
      <div>
        <button
          type="button"
          onClick={addRow}
          disabled={disabled}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-brand-red border border-brand-red hover:bg-brand-red hover:text-white disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
        >
          <Plus className="w-3 h-3" /> Add another photo
        </button>
      </div>
    </div>
  );
}
