import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Paywall shadow meter queries (publisher direction 2026-12-14).
 *
 * meter_views (migration 059) records DISTINCT articles per anonymous reader
 * (`ssp_reader` cookie) per EASTERN calendar month. Measurement only — no
 * reader is ever blocked. This powers the "Paywall Shadow Meter" card on
 * Traffic Stats: the articles-per-reader distribution and how many readers
 * would exhaust a 3/4/5 free-article meter.
 */

export type MeterBucket = { label: string; readers: number };

export type MeterOverLimit = {
  /** The hypothetical free-article allowance. */
  freeLimit: number;
  /** Readers who opened MORE than freeLimit distinct articles this month. */
  readers: number;
  /** Share of all metered readers, 0–100. */
  pct: number;
};

export type MeterSummary = {
  /** e.g. "December 2026" */
  monthLabel: string;
  totalReaders: number;
  /** Distribution: 1, 2, 3, 4, 5, 6-9, 10+ distinct articles. */
  buckets: MeterBucket[];
  /** Who would hit the wall at a 3 / 4 / 5 free-article limit. */
  overLimit: MeterOverLimit[];
};

export async function getMeterSummary(): Promise<MeterSummary | null> {
  const admin = createAdminClient();
  // Current ET calendar month, as its first day (en-CA formats YYYY-MM-DD).
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const monthFirst = `${ymd.slice(0, 7)}-01`;

  const { data, error } = await admin.rpc('meter_distribution', { p_month: monthFirst });
  if (error) {
    // Expected until migration 059 is applied — the card shows a setup note.
    console.error('[getMeterSummary]', error);
    return null;
  }

  const rows = (data ?? []) as Array<{ articles: number | string; readers: number | string }>;
  const dist = rows.map((r) => ({ articles: Number(r.articles), readers: Number(r.readers) }));
  const totalReaders = dist.reduce((s, r) => s + r.readers, 0);

  const bucketDefs: Array<{ label: string; has: (n: number) => boolean }> = [
    { label: '1 article', has: (n) => n === 1 },
    { label: '2 articles', has: (n) => n === 2 },
    { label: '3 articles', has: (n) => n === 3 },
    { label: '4 articles', has: (n) => n === 4 },
    { label: '5 articles', has: (n) => n === 5 },
    { label: '6-9 articles', has: (n) => n >= 6 && n <= 9 },
    { label: '10+ articles', has: (n) => n >= 10 },
  ];
  const buckets = bucketDefs.map((b) => ({
    label: b.label,
    readers: dist.filter((r) => b.has(r.articles)).reduce((s, r) => s + r.readers, 0),
  }));

  const overLimit = [3, 4, 5].map((freeLimit) => {
    const readers = dist.filter((r) => r.articles > freeLimit).reduce((s, r) => s + r.readers, 0);
    return {
      freeLimit,
      readers,
      pct: totalReaders > 0 ? (readers / totalReaders) * 100 : 0,
    };
  });

  const monthLabel = new Date(`${monthFirst}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return { monthLabel, totalReaders, buckets, overLimit };
}
