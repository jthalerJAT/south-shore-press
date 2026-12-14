import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth';
import { PortalShell } from '@/components/portal/portal-shell';
import { getTrafficSummary, getTopContent } from '@/lib/queries/traffic';
import { getMeterSummary } from '@/lib/queries/meter';
import { getVisitorStats, getTopReferrers, getTopSources, isVercelAnalyticsConfigured } from '@/lib/vercel-analytics';
import { TrafficDashboard } from './traffic-dashboard';

export const metadata: Metadata = {
  title: 'Traffic Stats - Editor Portal',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function TrafficStatsPage() {
  const user = await requireRole(['editor', 'admin', 'master admin'], '/portal/all/traffic');

  const [stats, frames, visitorStats, referrers, sources, meter] = await Promise.all([
    getTrafficSummary(),
    getTopContent(),
    getVisitorStats(),
    getTopReferrers(),
    getTopSources(),
    getMeterSummary(),
  ]);

  return (
    <PortalShell
      user={user}
      activeTab="all"
      hideTabs
      title="Traffic Stats"
      backLink={{ href: '/portal/all', label: 'Editor Portal' }}
    >
      <TrafficDashboard
        stats={stats}
        frames={frames}
        visitorStats={visitorStats}
        referrers={referrers}
        sources={sources}
        vercelConfigured={isVercelAnalyticsConfigured()}
        meter={meter}
      />
    </PortalShell>
  );
}
