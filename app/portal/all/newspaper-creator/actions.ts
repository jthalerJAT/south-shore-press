'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStoryForEdit } from '@/lib/queries/editor-stories';
import {
  DEFAULT_PAGES,
  ELECTION_DEFAULT_PAGES,
  templateFor,
  isOpenKind,
  isMaster,
  pageMode,
  templateId,
  type NpKind,
} from '@/lib/newspaper-templates';
import {
  NEWSPAPER_ADS_BUCKET,
  getActiveVariant,
  pageInVariant,
  type IssueVariant,
} from '@/lib/queries/newspaper';
import { NEWSPAPER_IMAGES_BUCKET } from '@/lib/newspaper-images';
import { defaultStoryLayout, defaultAdLayout, type AdSizeValue } from '@/lib/newspaper/layout-engine';
import { normalizeCover, fillSlotFromStory } from '@/lib/newspaper/section-cover';
import { normalizeOpEd, fillOpEdFromStory, fillOpEdAd } from '@/lib/newspaper/oped';
import { normalizePageFour, fillPageFourFromStory, fillPageFourAd } from '@/lib/newspaper/page-four';
import { fillFullAdFromAd, normalizeFullAd } from '@/lib/newspaper/full-ad';
import { normalizeClassifiedPage, fillClassifiedFromRecord } from '@/lib/newspaper/classified';
import { CLASSIFIEDS_BUCKET } from '@/lib/queries/classifieds';
import { legalNoticeLabel } from '@/lib/newspaper/legal-page';

const EDITOR_ROLES = ['editor', 'admin', 'master admin'] as const;
// Journalists can upload photos for stories they're working on (but not manage
// the issue) - used to gate the shared image-upload action below.
const CONTRIBUTOR_ROLES = ['journalist', 'editor', 'admin', 'master admin'] as const;
const BASE = '/portal/all/newspaper-creator';

type Result = { ok: boolean; error?: string };

/** Coerce an arbitrary stored copy size to a valid ad size (default quarter). */
function normalizeAdSize(size?: string | null): AdSizeValue {
  return size === 'full' || size === 'half' || size === 'third' || size === 'quarter'
    ? size
    : 'quarter';
}

/** Skeleton rows for a fresh issue of the given variant. */
function lineupRows(variant: IssueVariant) {
  const lineup = variant === 'election' ? ELECTION_DEFAULT_PAGES : DEFAULT_PAGES;
  return lineup.map((p, i) => ({
    page_order: i + 1,
    kind: p.kind,
    title: p.title,
    section_name: p.section ?? null,
    template_data: p.colophon ? { show_colophon: true } : {},
    status: 'tbd',
    variant,
  }));
}

/** Ids of the pages belonging to one variant (filtered in JS so the read
 *  works before migration 050; absent variant counts as 'standard'). */
async function variantPageIds(
  supabase: ReturnType<typeof createClient>,
  variant: IssueVariant
): Promise<string[]> {
  const { data } = await supabase
    .from('np_pages')
    .select('*')
    .order('page_order', { ascending: true });
  return ((data ?? []) as Array<{ id: string; variant?: string | null }>)
    .filter((p) => pageInVariant(p, variant))
    .map((p) => p.id);
}

/** Seed the default pages once, on first visit (idempotent - no-op if the
 *  standard issue already has pages). */
export async function seedDefaultPages(): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const existing = await variantPageIds(supabase, 'standard');
  if (existing.length > 0) return { ok: true };

  const { error } = await supabase.from('np_pages').insert(lineupRows('standard'));
  if (error) {
    console.error('[seedDefaultPages]', error);
    return { ok: false, error: 'Could not seed pages.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Rebuild the ACTIVE issue - DESTRUCTIVE for that issue only: deletes its
 *  pages and content and re-seeds its blank skeleton (standard lineup, or the
 *  election lineup when the Election Issue is active). The OTHER issue is
 *  untouched - the two coexist and the board toggle switches between them. */
export async function reseedPages(): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const variant = await getActiveVariant();

  const ids = await variantPageIds(supabase, variant);
  if (ids.length > 0) {
    const { error: delErr } = await supabase.from('np_pages').delete().in('id', ids);
    if (delErr) {
      console.error('[reseedPages] delete', delErr);
      return { ok: false, error: 'Could not clear the existing pages.' };
    }
  }

  const { error } = await supabase.from('np_pages').insert(lineupRows(variant));
  if (error) {
    console.error('[reseedPages] insert', error);
    return { ok: false, error: 'Could not rebuild the pages. Is migration 050 applied?' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** The board's "Election Issue" toggle: switch which issue is ACTIVE -
 *  NON-destructive. Both issues keep their pages and content; the first time
 *  a variant is activated its blank skeleton is seeded. Everything downstream
 *  (board, editors, View File, Reset Content, Rebuild Pages, press export)
 *  follows the active variant. */
export async function setActiveVariant(variant: IssueVariant): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const ids = await variantPageIds(supabase, variant);
  if (ids.length === 0) {
    const { error: seedErr } = await supabase.from('np_pages').insert(lineupRows(variant));
    if (seedErr) {
      console.error('[setActiveVariant] seed', seedErr);
      return { ok: false, error: 'Could not create the issue skeleton. Is migration 050 applied?' };
    }
  }

  const { error } = await supabase
    .from('np_settings')
    .upsert({ key: 'active_variant', value: variant, updated_at: new Date().toISOString() });
  if (error) {
    console.error('[setActiveVariant]', error);
    return { ok: false, error: 'Could not switch issues. Is migration 050 applied?' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Board drag: add an INDEPENDENT print snapshot of a website story to a
 *  page (next empty named slot, or appended for open pages). */
export async function addStoryToPage(
  pageId: string,
  sourceStoryId: string
): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: page } = await supabase
    .from('np_pages')
    .select('id, kind, template_data')
    .eq('id', pageId)
    .maybeSingle();
  if (!page) return { ok: false, error: 'Page not found.' };

  const story = await getStoryForEdit(sourceStoryId);
  if (!story) return { ok: false, error: 'Story not found.' };

  // Template pages don't take np_items - dropping a story fills the next empty
  // template slot (cover hero/tiles, or the OpEd Main/2nd story).
  if (pageMode(page.kind) === 'template') {
    const tid = templateId(page.kind);
    if (tid === 'fun') {
      return {
        ok: false,
        error: 'Fun Stuff pages are generated by their app - open the page and click “Pull from app.”',
      };
    }
    const data =
      tid === 'oped'
        ? fillOpEdFromStory(normalizeOpEd(page.template_data), story)
        : tid === 'page_four'
        ? fillPageFourFromStory(normalizePageFour(page.template_data), story)
        : fillSlotFromStory(normalizeCover(page.template_data, page.kind), story);
    const { error } = await supabase
      .from('np_pages')
      .update({ template_data: data, status: 'draft', updated_at: new Date().toISOString() })
      .eq('id', pageId);
    if (error) {
      console.error('[addStoryToPage:template]', error);
      return { ok: false, error: 'Could not add story to the page.' };
    }
    revalidatePath(BASE);
    revalidatePath(`${BASE}/${pageId}`);
    return { ok: true };
  }

  const { data: items } = await supabase
    .from('np_items')
    .select('slot_key, item_order')
    .eq('page_id', pageId);
  const existing = items ?? [];
  const maxOrder = existing.reduce(
    (m, r) => Math.max(m, (r as { item_order: number }).item_order),
    -1
  );

  // Pick the next empty named slot, or null for open pages.
  let slotKey: string | null = null;
  if (!isOpenKind(page.kind as NpKind)) {
    const used = new Set(
      existing.map((r) => (r as { slot_key: string | null }).slot_key)
    );
    const tmpl = templateFor(page.kind);
    if (Array.isArray(tmpl.slots)) {
      const open = tmpl.slots.find((s) => !used.has(s.key));
      slotKey = open?.key ?? null;
    }
  }

  const bandIndex = maxOrder + 1;
  const { error } = await supabase.from('np_items').insert({
    page_id: pageId,
    slot_key: slotKey,
    item_order: bandIndex,
    type: 'story',
    source_story_id: sourceStoryId,
    data: {
      headline: story.headline ?? '',
      subline: story.subline ?? '',
      byline: story.byline ?? '',
      body: story.body ?? '',
      hero_photo_url: story.hero_photo_url ?? '',
      extra_photo_urls: story.extra_photo_urls ?? [],
      sponsored: Boolean(story.sponsored),
    },
    // Seed a sensible default layout so the story renders in the visual
    // editor before it's touched: 4 columns, photo top-aligned in cols 2–3
    // (only if the story actually has a hero photo).
    layout: defaultStoryLayout(bandIndex, Boolean(story.hero_photo_url)),
  });
  if (error) {
    console.error('[addStoryToPage]', error);
    return { ok: false, error: 'Could not add story.' };
  }

  await supabase
    .from('np_pages')
    .update({ status: 'draft', updated_at: new Date().toISOString() })
    .eq('id', pageId)
    .eq('status', 'tbd');

  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Board drag: add an ad block (a client's copy file from the Ad Database)
 *  to a flow page. `adId` is an ad_files id of kind 'copy' (migration 039). */
export async function addAdToPage(pageId: string, adId: string): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: page } = await supabase
    .from('np_pages')
    .select('id, kind, template_data')
    .eq('id', pageId)
    .maybeSingle();
  if (!page) return { ok: false, error: 'Page not found.' };

  const { data: copyRow } = await supabase
    .from('ad_files')
    .select(
      'storage_path, file_name, copy_size, client:ad_clients!ad_files_client_id_fkey(business_name, contact_name, contact_phone, contact_email)'
    )
    .eq('id', adId)
    .eq('kind', 'copy')
    .maybeSingle();
  if (!copyRow) return { ok: false, error: 'Ad copy not found.' };
  // postgrest types the FK join as an array; runtime is one object (HANDOFF).
  const client = (copyRow as { client?: unknown }).client as {
    business_name?: string | null;
    contact_name?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
  } | null;
  const ad = {
    business_name: client?.business_name ?? null,
    contact_name: client?.contact_name ?? null,
    contact_phone: client?.contact_phone ?? null,
    contact_email: client?.contact_email ?? null,
    copy_storage_path: (copyRow as { storage_path: string }).storage_path,
    copy_file_name: (copyRow as { file_name: string | null }).file_name,
    copy_size: (copyRow as { copy_size: string | null }).copy_size,
  };

  // The ad's own Copy Size drives how big it lands on the page (default
  // quarter when unset). Editors can still override per-placement.
  const adSize = normalizeAdSize((ad as { copy_size?: string }).copy_size);

  // Template pages take the ad into their template_data, not np_items.
  if (pageMode(page.kind) === 'template') {
    const tid = templateId(page.kind);
    let data: Record<string, unknown> | null = null;
    if (tid === 'oped') {
      data = fillOpEdAd(normalizeOpEd(page.template_data), {
        id: adId,
        copy_storage_path: ad.copy_storage_path,
        copy_file_name: ad.copy_file_name,
      }) as unknown as Record<string, unknown>;
    } else if (tid === 'page_four') {
      data = fillPageFourAd(normalizePageFour(page.template_data), {
        id: adId,
        copy_storage_path: ad.copy_storage_path,
        copy_file_name: ad.copy_file_name,
      }) as unknown as Record<string, unknown>;
    } else if (tid === 'full_ad') {
      const a = ad as {
        business_name?: string | null;
        contact_name?: string | null;
        contact_phone?: string | null;
        contact_email?: string | null;
        copy_storage_path?: string | null;
        copy_file_name?: string | null;
        copy_size?: string | null;
      };
      data = fillFullAdFromAd(normalizeFullAd(page.template_data), {
        id: adId,
        business_name: a.business_name,
        contact_name: a.contact_name,
        contact_phone: a.contact_phone,
        contact_email: a.contact_email,
        copy_storage_path: a.copy_storage_path,
        copy_file_name: a.copy_file_name,
        copy_size: a.copy_size,
      }) as unknown as Record<string, unknown>;
    } else {
      return { ok: false, error: 'This template page has no ad slot.' };
    }
    const { error } = await supabase
      .from('np_pages')
      .update({ template_data: data, status: 'draft', updated_at: new Date().toISOString() })
      .eq('id', pageId);
    if (error) {
      console.error('[addAdToPage:template]', error);
      return { ok: false, error: 'Could not add the ad.' };
    }
    revalidatePath(BASE);
    revalidatePath(`${BASE}/${pageId}`);
    return { ok: true };
  }

  const { data: items } = await supabase
    .from('np_items')
    .select('item_order')
    .eq('page_id', pageId);
  const maxOrder = (items ?? []).reduce(
    (m, r) => Math.max(m, (r as { item_order: number }).item_order),
    -1
  );
  const bandIndex = maxOrder + 1;

  const { error } = await supabase.from('np_items').insert({
    page_id: pageId,
    slot_key: null,
    item_order: bandIndex,
    type: 'ad',
    source_story_id: null,
    data: {
      ad_size: adSize,
      storage_path: ad.copy_storage_path ?? '',
      file_name: ad.copy_file_name ?? '',
      ad_id: adId,
    },
    layout: defaultAdLayout(bandIndex, adSize),
  });
  if (error) {
    console.error('[addAdToPage]', error);
    return { ok: false, error: 'Could not add the ad.' };
  }

  await supabase
    .from('np_pages')
    .update({ status: 'draft', updated_at: new Date().toISOString() })
    .eq('id', pageId)
    .eq('status', 'tbd');

  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Insert a new generic ("Page N") page into the front-matter run - after
 *  the last front-matter page (front/page2/generic), before the first
 *  themed section. */
export async function addPage(): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const variant = await getActiveVariant();
  const { data: pages } = await supabase
    .from('np_pages')
    .select('*')
    .order('page_order', { ascending: true });

  const frontMatter = new Set<NpKind>(['front', 'page2', 'generic']);
  const list = ((pages ?? []) as Array<{ id: string; kind: NpKind; page_order: number; variant?: string | null }>).filter(
    (p) => pageInVariant(p, variant)
  );
  const firstThemed = list.find((p) => !frontMatter.has(p.kind));
  const insertOrder = firstThemed ? firstThemed.page_order : list.length + 1;

  // Shift everything at/after the insertion point down by one.
  for (const p of list) {
    if (p.page_order >= insertOrder) {
      await supabase
        .from('np_pages')
        .update({ page_order: p.page_order + 1 })
        .eq('id', p.id);
    }
  }

  const { error } = await supabase.from('np_pages').insert({
    page_order: insertOrder,
    kind: 'generic',
    title: 'Page',
    status: 'tbd',
    variant,
  });
  if (error) {
    console.error('[addPage]', error);
    return { ok: false, error: 'Could not add page.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Web browsers can't decode HEIC/HEIF (iPhone photos) - a placed file would
 *  paint a blank where the image should be. Reject at upload with guidance. */
function rejectHeic(ext: string): string | null {
  if (ext === '.heic' || ext === '.heif') {
    return 'HEIC/HEIF (iPhone photo format) can’t be displayed by web browsers - export it as JPG or PNG and upload that instead.';
  }
  return null;
}

/** Editor-gated signed upload URL for an ad creative (browser → Storage). */
export async function requestAdUploadUrl(
  fileName: string
): Promise<{ ok: boolean; error?: string; path?: string; token?: string }> {
  await requireRole([...EDITOR_ROLES], BASE);
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'Uploads are not configured on this deployment.' };
  }
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
  const heicErr = rejectHeic(ext);
  if (heicErr) return { ok: false, error: heicErr };
  const path = `${randomUUID()}${ext}`;
  const { data, error } = await admin.storage
    .from(NEWSPAPER_ADS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error('[requestAdUploadUrl]', error);
    return { ok: false, error: 'Could not start the upload. Is the `newspaper-ads` bucket created?' };
  }
  return { ok: true, path, token: data.token };
}

/** Editor-gated signed upload URL for a CROPPED classified-ad PNG (browser →
 *  `classifieds` bucket). The editor extracts the artwork from the advertiser's
 *  PDF client-side and uploads the resulting image here. */
export async function requestClassifiedAdUploadUrl(): Promise<{
  ok: boolean;
  error?: string;
  path?: string;
  token?: string;
}> {
  await requireRole([...EDITOR_ROLES], BASE);
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'Uploads are not configured on this deployment.' };
  }
  const path = `np-ads/${randomUUID()}.png`;
  const { data, error } = await admin.storage
    .from(CLASSIFIEDS_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error('[requestClassifiedAdUploadUrl]', error);
    return { ok: false, error: 'Could not start the upload. Is the `classifieds` bucket created?' };
  }
  return { ok: true, path, token: data.token };
}

/** File an uploaded classified-ad image into the reuse library (migration
 *  057) so future weeks can place it from the dropdown instead of
 *  re-uploading. Called by the editor right after each upload; failures are
 *  non-fatal (the ad still lands on the page). */
export async function addClassifiedToLibrary(input: {
  storage_path: string;
  file_name?: string | null;
}): Promise<{ ok: boolean }> {
  await requireRole([...EDITOR_ROLES], BASE);
  const path = (input.storage_path ?? '').trim();
  if (!path || !path.startsWith('np-ads/')) return { ok: false };
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('classified_ad_library').upsert(
      {
        storage_path: path,
        file_name: input.file_name?.trim() || null,
      },
      { onConflict: 'storage_path' }
    );
    if (error) console.error('[addClassifiedToLibrary]', error);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export type SavedItem = {
  type: 'story' | 'ad';
  slot_key: string | null;
  source_story_id: string | null;
  data: Record<string, unknown>;
  /** Phase 2 visual-layout geometry. Sent by both editors; omitted for a new
   *  or re-filled item, which then gets the default layout. */
  layout?: Record<string, unknown>;
};

/** Save (replace) all content for a page and LOCK it. The editor manages the
 *  full item list locally and sends it whole - simplest, race-free persistence.
 *  Delete is scoped to non-continuation rows so a future multi-page story
 *  (Phase 2B) isn't orphaned by saving one of its pages. */
export async function savePage(
  pageId: string,
  sectionName: string,
  items: SavedItem[]
): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: page } = await supabase
    .from('np_pages')
    .select('id')
    .eq('id', pageId)
    .maybeSingle();
  if (!page) return { ok: false, error: 'Page not found.' };

  const { error: delErr } = await supabase
    .from('np_items')
    .delete()
    .eq('page_id', pageId)
    .is('continuation_group', null);
  if (delErr) {
    console.error('[savePage] delete', delErr);
    return { ok: false, error: 'Could not save (clearing old content).' };
  }

  if (items.length > 0) {
    const rows = items.map((it, i) => ({
      page_id: pageId,
      slot_key: it.slot_key ?? null,
      item_order: i,
      type: it.type,
      source_story_id: it.source_story_id ?? null,
      data: it.data ?? {},
      layout: it.layout ?? {},
    }));
    const { error: insErr } = await supabase.from('np_items').insert(rows);
    if (insErr) {
      console.error('[savePage] insert', insErr);
      return { ok: false, error: 'Could not save the page content.' };
    }
  }

  const status = items.length > 0 ? 'locked' : 'tbd';
  const { error: pErr } = await supabase
    .from('np_pages')
    .update({
      section_name: sectionName.trim() || null,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pageId);
  if (pErr) {
    console.error('[savePage] page', pErr);
    return { ok: false, error: 'Saved content, but could not lock the page.' };
  }

  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a template page's section-cover fields and lock it. */
export async function saveCover(
  pageId: string,
  data: Record<string, unknown>
): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveCover]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Toggle the standing publication-info rail (colophon) on a flow page. Stored
 *  in the page's template_data so flow pages need no extra column. */
export async function setColophonRail(pageId: string, show: boolean): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { data: page } = await supabase
    .from('np_pages')
    .select('template_data')
    .eq('id', pageId)
    .maybeSingle();
  const td = { ...((page?.template_data as Record<string, unknown>) ?? {}), show_colophon: show };
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: td, updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[setColophonRail]', error);
    return { ok: false, error: 'Could not update the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a flow page's "fit" levers (photo size / spacing / column count)
 *  into template_data, alongside show_colophon. The proof + preview read these
 *  to render the page. No extra column needed. */
export async function setPageFit(
  pageId: string,
  fit: { photo_scale?: number; space_scale?: number; columns?: number | null }
): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { data: page } = await supabase
    .from('np_pages')
    .select('template_data')
    .eq('id', pageId)
    .maybeSingle();
  const td = { ...((page?.template_data as Record<string, unknown>) ?? {}), ...fit };
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: td, updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[setPageFit]', error);
    return { ok: false, error: 'Could not save the layout settings.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Toggle whether a page is included in the printed issue. */
export async function setPageIncluded(pageId: string, included: boolean): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ include_in_paper: included, updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[setPageIncluded]', error);
    return { ok: false, error: 'Could not update the page.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Signed upload URL for an editorial photo (browser → Storage, newspaper-images
 *  bucket). Available to journalists too - they add photos to their own stories. */
export async function requestImageUploadUrl(
  fileName: string
): Promise<{ ok: boolean; error?: string; path?: string; token?: string }> {
  await requireRole([...CONTRIBUTOR_ROLES], BASE);
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: 'Uploads are not configured on this deployment.' };
  }
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
  const heicErr = rejectHeic(ext);
  if (heicErr) return { ok: false, error: heicErr };
  const path = `${randomUUID()}${ext}`;
  const { data, error } = await admin.storage
    .from(NEWSPAPER_IMAGES_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error('[requestImageUploadUrl]', error);
    return { ok: false, error: 'Could not start the upload. Is the `newspaper-images` bucket created?' };
  }
  return { ok: true, path, token: data.token };
}

/** Fetch a story's full detail (incl. body) so an editor picker can fill all
 *  fields - the board-side story list omits the body for payload size. */
export async function fetchStoryDetail(
  id: string
): Promise<{
  headline: string;
  byline: string;
  body: string;
  hero_photo_url: string;
  photo_caption: string;
  photo_credit: string;
  sponsored: boolean;
} | null> {
  await requireRole([...EDITOR_ROLES], BASE);
  const s = await getStoryForEdit(id);
  if (!s) return null;
  return {
    headline: s.headline ?? '',
    byline: s.byline ?? '',
    body: s.body ?? '',
    hero_photo_url: s.hero_photo_url ?? '',
    photo_caption: s.photo_caption ?? '',
    photo_credit: s.photo_credit ?? '',
    sponsored: Boolean(s.sponsored),
  };
}

/** Persist a full-page-ad template page's fields and lock it. */
export async function saveFullAd(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveFullAd]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a classifieds template page's assigned file and lock it. */
export async function saveClassifiedPage(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveClassifiedPage]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a Fun Stuff page's pulled snapshot (HTML/CSS from the source app). */
export async function saveFunPage(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  // Pulled content is either inline html (legacy) or a Storage snapshot ref.
  const hasContent =
    (typeof data.html === 'string' && (data.html as string).length > 0) ||
    (typeof data.snapshot_path === 'string' && (data.snapshot_path as string).length > 0);
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: hasContent ? 'locked' : 'tbd', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveFunPage]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Board drag: assign an uploaded classified to a classifieds template page. */
export async function addClassifiedToPage(pageId: string, classifiedId: string): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: page } = await supabase
    .from('np_pages')
    .select('id, kind, template_data')
    .eq('id', pageId)
    .maybeSingle();
  if (!page) return { ok: false, error: 'Page not found.' };
  if (templateId(page.kind) !== 'classified') {
    return { ok: false, error: 'Drop a classified onto a classifieds page.' };
  }

  const { data: rec } = await supabase
    .from('classifieds')
    .select('id, storage_path, file_name')
    .eq('id', classifiedId)
    .maybeSingle();
  if (!rec) return { ok: false, error: 'Classified not found.' };

  const r = rec as { id: string; storage_path?: string | null; file_name?: string | null };
  const data = fillClassifiedFromRecord(normalizeClassifiedPage(page.template_data), {
    id: r.id,
    storage_path: r.storage_path,
    file_name: r.file_name,
  }) as unknown as Record<string, unknown>;

  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'draft', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[addClassifiedToPage]', error);
    return { ok: false, error: 'Could not add the classified.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a Page 4 (Op-Ed Page) template page's fields and lock it. */
export async function savePageFour(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[savePageFour]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Save typed legal-notice copy into the Legal Notices database (reusable -
 *  publication notices run multiple consecutive weeks). */
export async function createLegalNotice(
  body: string,
  header?: string
): Promise<{ ok: boolean; error?: string; id?: string }> {
  await requireRole([...EDITOR_ROLES], BASE);
  const trimmed = (body ?? '').trim();
  if (!trimmed) return { ok: false, error: 'The notice copy is empty.' };
  const headerTrimmed = (header ?? '').trim();
  const supabase = createClient();
  let { data, error } = await supabase
    .from('legal_notices')
    .insert({
      label: legalNoticeLabel(trimmed),
      header: headerTrimmed || null,
      body: trimmed,
    })
    .select('id')
    .single();
  if (error) {
    // Pre-migration-035 fallback: save without the header column. The header
    // still prints (it's carried on the page's template_data) - it just won't
    // be restored when this notice is re-picked until 035 is applied.
    const retry = await supabase
      .from('legal_notices')
      .insert({ label: legalNoticeLabel(trimmed), body: trimmed })
      .select('id')
      .single();
    data = retry.data;
    error = retry.error;
  }
  if (error || !data) {
    console.error('[createLegalNotice]', error);
    return { ok: false, error: 'Could not save the notice. Are migrations 034 + 035 applied?' };
  }
  revalidatePath(BASE);
  return { ok: true, id: (data as { id: string }).id };
}

/** Persist a Legal Notices template page's placed notices and lock it. */
export async function saveLegalPage(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveLegalPage]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a "Tom's Picks" page (header, bio, both pick columns, disclaimer)
 *  and lock it. */
export async function saveTomsPicks(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveTomsPicks]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist the Election Issue SECTION (intro + race tiles) and lock its pages.
 *  The section data lives on the FIRST election page's template_data; the
 *  other election pages render their computed slice of the same tile list, so
 *  they only get their status bumped.
 *
 *  AUTO-GROW (publisher direction 2026-10-12): `pagesNeeded` is how many
 *  pages the editor measured the tiles to require. When that exceeds the
 *  issue's election pages, new Election Coverage pages are inserted directly
 *  after the last one (later pages shift back) so the section is always as
 *  big as the ballot needs - the paper simply gets longer. Shrinking is a
 *  human call: election pages stay individually deletable from the board. */
export async function saveElectionSection(
  firstPageId: string,
  data: Record<string, unknown>,
  otherPageIds: string[],
  pagesNeeded = 1
): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: now })
    .eq('id', firstPageId);
  if (error) {
    console.error('[saveElectionSection]', error);
    return { ok: false, error: 'Could not save the election section.' };
  }
  if (otherPageIds.length > 0) {
    const { error: othersErr } = await supabase
      .from('np_pages')
      .update({ status: 'locked', updated_at: now })
      .in('id', otherPageIds);
    if (othersErr) console.error('[saveElectionSection] others', othersErr);
  }

  // Auto-grow: add election pages until the section can hold every tile.
  const { data: first } = await supabase
    .from('np_pages')
    .select('*')
    .eq('id', firstPageId)
    .maybeSingle();
  if (first) {
    const variant: IssueVariant =
      ((first as { variant?: string | null }).variant ?? 'standard') === 'election'
        ? 'election'
        : 'standard';
    const { data: allRows } = await supabase
      .from('np_pages')
      .select('*')
      .order('page_order', { ascending: true });
    const issuePages = ((allRows ?? []) as Array<{
      id: string;
      kind: string;
      page_order: number;
      variant?: string | null;
    }>).filter((p) => pageInVariant(p, variant));
    const electionPages = issuePages.filter((p) => p.kind === 'election');
    const toAdd = Math.max(0, Math.min(pagesNeeded, 40) - electionPages.length);
    if (toAdd > 0 && electionPages.length > 0) {
      const lastOrder = electionPages[electionPages.length - 1].page_order;
      // Shift later pages back (descending so renumbering never collides).
      const after = issuePages.filter((p) => p.page_order > lastOrder).reverse();
      for (const p of after) {
        await supabase
          .from('np_pages')
          .update({ page_order: p.page_order + toAdd })
          .eq('id', p.id);
      }
      const firstRow = first as { title?: string | null; section_name?: string | null };
      const { error: insErr } = await supabase.from('np_pages').insert(
        Array.from({ length: toAdd }, (_, i) => ({
          page_order: lastOrder + 1 + i,
          kind: 'election',
          title: firstRow.title ?? 'Election Coverage',
          section_name: firstRow.section_name ?? 'ELECTION 2026',
          template_data: {},
          status: 'locked',
          variant,
        }))
      );
      if (insErr) {
        console.error('[saveElectionSection] grow', insErr);
        return {
          ok: false,
          error: `Saved, but could not add the ${toAdd} extra election page(s).`,
        };
      }
    }
  }

  revalidatePath(BASE);
  revalidatePath(`${BASE}/${firstPageId}`);
  return { ok: true };
}

/** Change a page's template kind (e.g. convert a blank flow page into the
 *  Op-Ed Page template). Resets the page to 'tbd' since the new renderer reads
 *  a different content shape; existing content rows are left in place but
 *  unused by the new template. */
export async function setPageKind(pageId: string, kind: NpKind): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  // The one-off covers anchor the issue and converting one is almost surely
  // an accident - it also strips the page's delete protection (the
  // convert-to-blank-then-delete path is how the Back Page was lost,
  // 2026-07-19). Rebuild Pages is the only way to change these.
  const { data: current } = await supabase
    .from('np_pages')
    .select('kind')
    .eq('id', pageId)
    .maybeSingle();
  if (current && (current.kind === 'front' || current.kind === 'back')) {
    return {
      ok: false,
      error: 'The Front Page and Back Page can’t be converted to another page type.',
    };
  }
  const { error } = await supabase
    .from('np_pages')
    // Retitle to the new kind's label so the board reflects the conversion
    // (e.g. an "Ad" page converted to the Back Page reads "Back Page").
    .update({ kind, title: templateFor(kind).label, status: 'tbd', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[setPageKind]', error);
    return { ok: false, error: 'Could not change the page type.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Persist a Page 2 (OpEd) template page's fields and lock it. */
export async function saveOpEd(pageId: string, data: Record<string, unknown>): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const { error } = await supabase
    .from('np_pages')
    .update({ template_data: data, status: 'locked', updated_at: new Date().toISOString() })
    .eq('id', pageId);
  if (error) {
    console.error('[saveOpEd]', error);
    return { ok: false, error: 'Could not save the page.' };
  }
  revalidatePath(BASE);
  revalidatePath(`${BASE}/${pageId}`);
  return { ok: true };
}

/** Reorder the issue's pages to the given id order (1-based page_order). */
export async function reorderPages(orderedIds: string[]): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  await Promise.all(
    orderedIds.map((id, i) =>
      supabase.from('np_pages').update({ page_order: i + 1 }).eq('id', id)
    )
  );
  revalidatePath(BASE);
  return { ok: true };
}

/** Delete a page (and its content, via FK cascade). Refused for master pages. */
export async function deletePage(pageId: string): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: page } = await supabase
    .from('np_pages')
    .select('*')
    .eq('id', pageId)
    .maybeSingle();
  if (!page) return { ok: false, error: 'Page not found.' };
  const variant: IssueVariant =
    ((page as { variant?: string | null }).variant ?? 'standard') === 'election'
      ? 'election'
      : 'standard';
  if (isMaster(page.kind)) {
    // Exception: EXTRA Legal Notices pages (added via the board's + button for
    // heavy weeks) are deletable as long as the standard two remain.
    if (page.kind === 'legals') {
      const { data: legalRows } = await supabase.from('np_pages').select('*').eq('kind', 'legals');
      const count = ((legalRows ?? []) as Array<{ variant?: string | null }>).filter((p) =>
        pageInVariant(p, variant)
      ).length;
      if (count <= 2) {
        return { ok: false, error: 'The standard two Legal Notices pages can’t be deleted.' };
      }
    } else {
      return { ok: false, error: 'This is a master page and can’t be deleted.' };
    }
  }

  const { error } = await supabase.from('np_pages').delete().eq('id', pageId);
  if (error) {
    console.error('[deletePage]', error);
    return { ok: false, error: 'Could not delete the page.' };
  }

  // Renumber this issue's remaining pages so page_order stays contiguous
  // (the other issue variant keeps its own numbering).
  const rest = await variantPageIds(supabase, variant);
  await Promise.all(
    rest.map((id, i) => supabase.from('np_pages').update({ page_order: i + 1 }).eq('id', id))
  );
  revalidatePath(BASE);
  return { ok: true };
}

/** Clear all content + template fields for every page OF THE ACTIVE ISSUE,
 *  keeping its page list and order intact (the "Reset Content" button). The
 *  other issue variant is untouched. */
export async function resetIssueContent(): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();
  const variant = await getActiveVariant();
  const ids = await variantPageIds(supabase, variant);
  if (ids.length === 0) return { ok: true };

  // Remove flow content (leave any continuation rows for Phase 2B alone).
  const { error: delErr } = await supabase
    .from('np_items')
    .delete()
    .is('continuation_group', null)
    .in('page_id', ids);
  if (delErr) {
    console.error('[resetIssueContent] items', delErr);
    return { ok: false, error: 'Could not clear page content.' };
  }

  const { error: pErr } = await supabase
    .from('np_pages')
    .update({ template_data: {}, section_name: null, status: 'tbd', updated_at: new Date().toISOString() })
    .in('id', ids);
  if (pErr) {
    console.error('[resetIssueContent] pages', pErr);
    return { ok: false, error: 'Cleared content, but could not reset page status.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Insert an additional Legal Notices page directly AFTER the given legals
 *  page (the board's + button, for weeks when notices overflow two pages).
 *  Same template as the standard legals pages; later pages shift down one. */
export async function addLegalPageAfter(pageId: string): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  const supabase = createClient();

  const { data: target } = await supabase
    .from('np_pages')
    .select('*')
    .eq('id', pageId)
    .maybeSingle();
  if (!target) return { ok: false, error: 'Page not found.' };
  if (target.kind !== 'legals') {
    return { ok: false, error: 'Additional pages can only be added after a Legal Notices page.' };
  }
  const variant: IssueVariant =
    ((target as { variant?: string | null }).variant ?? 'standard') === 'election'
      ? 'election'
      : 'standard';

  // Shift this issue's pages after the target down one slot (descending order
  // so the renumber never collides), then insert the new page in the gap.
  const { data: after } = await supabase
    .from('np_pages')
    .select('*')
    .gt('page_order', target.page_order)
    .order('page_order', { ascending: false });
  for (const p of (after ?? []) as Array<{ id: string; page_order: number; variant?: string | null }>) {
    if (!pageInVariant(p, variant)) continue;
    await supabase
      .from('np_pages')
      .update({ page_order: p.page_order + 1 })
      .eq('id', p.id);
  }

  const { error } = await supabase.from('np_pages').insert({
    page_order: target.page_order + 1,
    kind: 'legals',
    title: target.title ?? 'Legal Notices',
    status: 'tbd',
    template_data: {},
    variant,
  });
  if (error) {
    console.error('[addLegalPageAfter]', error);
    return { ok: false, error: 'Could not add the page.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}

/** Insert a standard template page (e.g. a Sports Cover) at the end. */
export async function addStandardPage(kind: NpKind): Promise<Result> {
  await requireRole([...EDITOR_ROLES], BASE);
  if (pageMode(kind) !== 'template') {
    return { ok: false, error: 'Not an addable standard page.' };
  }
  const supabase = createClient();
  const variant = await getActiveVariant();
  const { data: pages } = await supabase
    .from('np_pages')
    .select('*')
    .order('page_order', { ascending: false });
  const top = ((pages ?? []) as Array<{ page_order: number; variant?: string | null }>).find((p) =>
    pageInVariant(p, variant)
  );
  const nextOrder = (top?.page_order ?? 0) + 1;

  const { error } = await supabase.from('np_pages').insert({
    page_order: nextOrder,
    kind,
    title: templateFor(kind).label,
    status: 'tbd',
    variant,
  });
  if (error) {
    console.error('[addStandardPage]', error);
    return { ok: false, error: 'Could not add the page.' };
  }
  revalidatePath(BASE);
  return { ok: true };
}
