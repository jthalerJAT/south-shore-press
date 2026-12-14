'use client';

/**
 * TrafficDashboard - the Traffic Stats tile's page (2026-10-09).
 * Top: four stat cards (Today / Trailing Week / Trailing Month / YTD), each
 * with sequential growth (vs the preceding period of equal length) and
 * year-over-year growth. "-" means the comparison window has no recorded
 * traffic yet (full-site counting began 2026-10-09; earlier history is
 * article views only, and YoY needs a year of data).
 * Bottom: top content by views with a timeframe dropdown, defaulting to
 * This Month.
 */
import { useState } from 'react';
import type { TrafficStat, TopContentFrame } from '@/lib/queries/traffic';
import type { MeterSummary } from '@/lib/queries/meter';
import type { VisitorStat, ReferrerRow, SourceRow } from '@/lib/vercel-analytics';

/** Friendly names for the utm_source tags our own share links set. */
const SOURCE_LABELS: Record<string, string> = {
  x: 'X (tagged links)',
  email: 'Email shares',
};

/** Footnote for the shadow-meter card. Lives here (not lib/queries/meter.ts)
 *  because that module imports the server-only admin client and this file is
 *  a client component — only the TYPE may cross that boundary. */
const METER_COLLECTION_NOTE =
  'Distinct articles per reader (anonymous ssp_reader cookie, one browser = one reader) per Eastern ' +
  'calendar month. Collection began Dec 14, 2026 - measurement only, no reader is ever blocked. ' +
  'The 1-article bucket includes search/social drive-bys and any bots that run JavaScript.';

function GrowthChip({ value, label }: { value: number | null; label: string }) {
  if (value === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
        <span className="font-semibold">-</span> {label}
      </span>
    );
  }
  const pct = value * 100;
  const up = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${up ? 'text-emerald-700' : 'text-red-600'}`}
    >
      <span>{up ? '▲' : '▼'}</span>
      {Math.abs(pct) >= 100 ? Math.round(Math.abs(pct)) : Math.abs(pct).toFixed(1)}%
      <span className="font-normal text-zinc-500">{label}</span>
    </span>
  );
}

export function TrafficDashboard({
  stats,
  frames,
  visitorStats,
  referrers,
  sources,
  vercelConfigured,
  meter,
}: {
  stats: TrafficStat[];
  frames: TopContentFrame[];
  /** Unique visitors from Vercel Web Analytics; null = token not set / API down. */
  visitorStats: VisitorStat[] | null;
  referrers: ReferrerRow[] | null;
  sources: SourceRow[] | null;
  vercelConfigured: boolean;
  /** Paywall shadow meter (migration 059); null until the migration is applied. */
  meter: MeterSummary | null;
}) {
  const [frameKey, setFrameKey] = useState<TopContentFrame['key']>('month');
  const frame = frames.find((f) => f.key === frameKey) ?? frames[0];
  const visitorsByKey = new Map((visitorStats ?? []).map((v) => [v.key, v]));

  return (
    <div className="space-y-8">
      {/* ── Stat cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.key} className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="flex items-baseline justify-between">
              <div className="text-xs font-bold uppercase tracking-widest text-zinc-500">
                {s.label}
              </div>
              <div className="text-[11px] text-zinc-400">{s.rangeLabel}</div>
            </div>
            <div className="mt-2 text-3xl font-bold text-zinc-900 tabular-nums">
              {s.views.toLocaleString()}
            </div>
            <div className="mt-2 flex flex-col gap-0.5">
              <GrowthChip value={s.seqGrowth} label="vs prior period" />
              <GrowthChip value={s.yoyGrowth} label="vs last year" />
            </div>
            {visitorsByKey.has(s.key) ? (
              <div className="mt-3 pt-2 border-t border-zinc-100">
                <div className="text-lg font-semibold text-zinc-900 tabular-nums">
                  {visitorsByKey.get(s.key)!.visitors.toLocaleString()}
                  <span className="ml-1.5 text-xs font-normal text-zinc-500">
                    unique visitors
                    {visitorsByKey.get(s.key)!.partial ? ' (since Oct 9)' : ''}
                  </span>
                </div>
                {visitorsByKey.get(s.key)!.partial ? (
                  <div className="mt-0.5 text-[11px] text-amber-700">
                    Partial - visitor counting began Oct 9, 2026
                  </div>
                ) : (
                  <div className="mt-1 flex flex-col gap-0.5">
                    <GrowthChip value={visitorsByKey.get(s.key)!.seqGrowth} label="vs prior period" />
                    <GrowthChip value={visitorsByKey.get(s.key)!.yoyGrowth} label="vs last year" />
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {!vercelConfigured ? (
        <div className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">Unique visitors not connected.</span> Create a Vercel
          account token (Account Settings → Tokens, scope: JAT Capital) and add it to the
          south-shore-press project as the <code className="font-mono">VERCEL_ANALYTICS_TOKEN</code>{' '}
          environment variable, then redeploy - visitor counts and referrers will appear here.
        </div>
      ) : null}

      <p className="text-xs text-zinc-400">
        Page views - days roll over at midnight Eastern. Full-site counting began Oct 9, 2026 - earlier history
        reflects article views only, so growth rates straddling that date run low. &ldquo;-&rdquo;
        means the comparison window has no recorded traffic yet. For unique visitors, referrers,
        and devices, see{' '}
        <a
          href="https://vercel.com/jat-capital/south-shore-press/analytics"
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand-red hover:underline"
        >
          Vercel Web Analytics ↗
        </a>{' '}
        (Vercel login required).
      </p>

      {/* ── Paywall shadow meter (migration 059, 2026-12-14) ── */}
      <div>
        <h2 className="text-xs uppercase tracking-widest font-bold text-zinc-500 mb-3">
          Paywall Shadow Meter{meter ? ` - ${meter.monthLabel}` : ''}
        </h2>
        {!meter ? (
          <div className="rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Not collecting yet.</span> Apply migration{' '}
            <code className="font-mono">059_meter_views.sql</code> in the Supabase SQL editor -
            the distribution will start filling in from the next page view.
          </div>
        ) : meter.totalReaders === 0 ? (
          <div className="rounded border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-500 italic">
            Collecting - no metered views recorded yet this month.
          </div>
        ) : (
          <div className="rounded border border-zinc-200 bg-white p-4 space-y-4">
            {/* Would-hit-the-wall callouts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {meter.overLimit.map((o) => (
                <div key={o.freeLimit} className="rounded bg-zinc-50 border border-zinc-100 p-3">
                  <div className="text-[11px] uppercase tracking-widest font-bold text-zinc-500">
                    {o.freeLimit} free articles
                  </div>
                  <div className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">
                    {o.readers.toLocaleString()}
                  </div>
                  <div className="text-xs text-zinc-500">
                    readers would hit the wall ({o.pct < 0.1 && o.readers > 0 ? '<0.1' : o.pct.toFixed(1)}%)
                  </div>
                </div>
              ))}
            </div>

            {/* Distribution */}
            <div>
              <div className="flex items-baseline justify-between mb-2">
                <div className="text-[11px] uppercase tracking-widest font-bold text-zinc-500">
                  Distinct articles read per reader
                </div>
                <div className="text-xs text-zinc-500 tabular-nums">
                  {meter.totalReaders.toLocaleString()} readers tracked
                </div>
              </div>
              <ul className="space-y-1.5">
                {meter.buckets.map((b) => {
                  const max = Math.max(...meter.buckets.map((x) => x.readers), 1);
                  const pct = meter.totalReaders > 0 ? (b.readers / meter.totalReaders) * 100 : 0;
                  return (
                    <li key={b.label} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-2">
                      <span className="text-sm text-zinc-700">{b.label}</span>
                      <div className="h-4 rounded bg-zinc-100 overflow-hidden">
                        <div
                          className="h-full rounded bg-brand-red/80"
                          style={{ width: `${Math.max((b.readers / max) * 100, b.readers > 0 ? 1.5 : 0)}%` }}
                        />
                      </div>
                      <span className="text-sm font-semibold text-zinc-900 tabular-nums text-right w-28">
                        {b.readers.toLocaleString()}
                        <span className="ml-1 text-xs font-normal text-zinc-400">
                          {pct.toFixed(1)}%
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-400">{METER_COLLECTION_NOTE}</p>
      </div>

      {/* ── Top referrers (Vercel Web Analytics, trailing 30 days) ── */}
      {referrers && referrers.length > 0 ? (
        <div>
          <h2 className="text-xs uppercase tracking-widest font-bold text-zinc-500 mb-3">
            Top Referrers - Trailing 30 Days
          </h2>
          <div className="overflow-hidden rounded border border-zinc-200">
            <ul className="divide-y divide-zinc-100">
              {referrers.map((r) => (
                <li key={r.hostname} className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm text-zinc-900 truncate">{r.hostname}</span>
                  <span className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {r.visitors.toLocaleString()}
                    <span className="ml-1 text-xs font-normal text-zinc-400">visitors</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {/* ── Top sources (utm_source on links we post/share) ── */}
      {sources && sources.length > 0 ? (
        <div>
          <h2 className="text-xs uppercase tracking-widest font-bold text-zinc-500 mb-3">
            Top Sources - Trailing 30 Days
          </h2>
          <div className="overflow-hidden rounded border border-zinc-200">
            <ul className="divide-y divide-zinc-100">
              {sources.map((r) => (
                <li key={r.source} className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm text-zinc-900 truncate">
                    {SOURCE_LABELS[r.source] ?? r.source}
                  </span>
                  <span className="text-sm font-semibold text-zinc-900 tabular-nums">
                    {r.visitors.toLocaleString()}
                    <span className="ml-1 text-xs font-normal text-zinc-400">visitors</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            Counts visits from links we tag (X posts from the Social board, the article Post/Email
            share buttons). The X app strips referrers, so X traffic never shows in Top Referrers -
            it shows here instead, starting from links posted after Oct 30, 2026.
          </p>
        </div>
      ) : null}

      {/* ── Top content ────────────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs uppercase tracking-widest font-bold text-zinc-500">
            Top Content by Views
          </h2>
          <select
            value={frameKey}
            onChange={(e) => setFrameKey(e.target.value as TopContentFrame['key'])}
            className="rounded border border-zinc-300 px-2 py-1.5 text-sm focus:border-brand-red focus:outline-none"
          >
            {frames.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-hidden rounded border border-zinc-200">
          <div className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 px-3 py-2 bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase tracking-widest font-bold text-zinc-500">
            <div>#</div>
            <div>Story</div>
            <div className="text-right">Views</div>
          </div>
          {frame && frame.rows.length > 0 ? (
            <ul className="divide-y divide-zinc-100">
              {frame.rows.map((r, i) => (
                <li
                  key={r.id}
                  className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 px-3 py-2.5"
                >
                  <div className="text-sm font-bold text-zinc-400 tabular-nums">{i + 1}</div>
                  <a
                    href={r.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-zinc-900 hover:text-brand-red hover:underline truncate"
                  >
                    {r.headline}
                  </a>
                  <div className="text-sm font-semibold text-zinc-900 tabular-nums text-right">
                    {r.views.toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-sm text-zinc-400 italic">
              No recorded views in this timeframe yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
