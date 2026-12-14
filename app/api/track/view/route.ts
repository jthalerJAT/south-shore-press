import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const READER_COOKIE_RE =
  /(?:^|;\s*)ssp_reader=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:;|\s|$)/i;

/**
 * POST /api/track/view — story-view beacon. Fire-and-forget from the client;
 * increments the story's daily view bucket. Public by design (it's a page-view
 * counter); the strict UUID check + RPC keep it harmless.
 *
 * Also feeds the paywall shadow meter (migration 059): when the request
 * carries the `ssp_reader` cookie (set by middleware on every browser), the
 * distinct (reader, month, article) is recorded. No cookie — e.g. a crawler
 * that never kept one — means no meter row, which conveniently filters most
 * bots out of the distribution.
 */
export async function POST(req: Request) {
  let id = '';
  try {
    const body = (await req.json()) as { id?: string };
    id = String(body.id ?? '');
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  try {
    const admin = createAdminClient();
    const reader = (req.headers.get('cookie') ?? '').match(READER_COOKIE_RE)?.[1] ?? null;
    const [inc, meter] = await Promise.all([
      admin.rpc('increment_story_view', { p_story_id: id }),
      reader ? admin.rpc('record_meter_view', { p_reader: reader, p_story: id }) : null,
    ]);
    if (inc.error) console.error('[track/view]', inc.error);
    // Fails soft until migration 059 is applied (missing RPC logs here).
    if (meter?.error) console.error('[track/view meter]', meter.error);
  } catch (e) {
    console.error('[track/view]', e);
  }
  // Always 204-style success — the beacon must never surface errors to readers.
  return NextResponse.json({ ok: true });
}
