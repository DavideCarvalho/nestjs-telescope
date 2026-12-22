import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useLayoutEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PageBody } from '../aviary-kit/shell/app-shell';
import { notifyHashUrl } from '../aviary-kit/url-state/hash-url';
import { NuqsHashAdapter } from '../aviary-kit/url-state/nuqs-hash-adapter';
import { TelescopeProvider } from '../react/index.js';
import { AccessGate } from './access-denied.js';
import { DashboardLayout } from './dashboard-layout.js';
import { RowsSkeleton } from './page-chrome.js';
import { QueuesShell } from './pages/queues-shell.js';
import { ThemeProvider } from './theme-context.js';

// Each page is its own chunk, so opening the console loads the page shown and not all of them (the
// charts are most of the bundle, and the entry lists use none).
const AiPage = lazy(() => import('./pages/ai-page.js').then((m) => ({ default: m.AiPage })));
const EntriesPage = lazy(() =>
  import('./pages/entries-page.js').then((m) => ({ default: m.EntriesPage })),
);
const EntryPage = lazy(() =>
  import('./pages/entry-page.js').then((m) => ({ default: m.EntryPage })),
);
const ExportsPage = lazy(() =>
  import('./pages/exports-page.js').then((m) => ({ default: m.ExportsPage })),
);
const ExtensionDashboardPage = lazy(() =>
  import('./pages/extension-dashboard-page.js').then((m) => ({
    default: m.ExtensionDashboardPage,
  })),
);
const FleetPage = lazy(() =>
  import('./pages/fleet-page.js').then((m) => ({ default: m.FleetPage })),
);
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage.js').then((m) => ({ default: m.OverviewPage })),
);
const ProfilesPage = lazy(() =>
  import('./pages/profiles-page.js').then((m) => ({ default: m.ProfilesPage })),
);
const PrunesPage = lazy(() =>
  import('./pages/prunes-page.js').then((m) => ({ default: m.PrunesPage })),
);
const PulsePage = lazy(() =>
  import('./pages/pulse-page.js').then((m) => ({ default: m.PulsePage })),
);
const QueueManagerPage = lazy(() =>
  import('./pages/QueueManagerPage.js').then((m) => ({ default: m.QueueManagerPage })),
);
const QueuesPage = lazy(() =>
  import('./pages/queues-page.js').then((m) => ({ default: m.QueuesPage })),
);
const SchedulesPage = lazy(() =>
  import('./pages/schedules-page.js').then((m) => ({ default: m.SchedulesPage })),
);
const TracePage = lazy(() =>
  import('./pages/trace-page.js').then((m) => ({ default: m.TracePage })),
);
const TracesPage = lazy(() =>
  import('./pages/traces-page.js').then((m) => ({ default: m.TracesPage })),
);

function PageSkeleton(): React.JSX.Element {
  return (
    <PageBody>
      <RowsSkeleton rows={10} />
    </PageBody>
  );
}

const queryClient = new QueryClient();

/**
 * react-router's `HashRouter` navigates with `history.pushState`, which fires no event, so after
 * each of its navigations tell the kit's URL state: a page's filters follow a link like
 * `#/entries/query?familyHash=…` even when the page stays mounted.
 */
function RouterUrlSync(): null {
  const location = useLocation();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per navigation
  useLayoutEffect(() => notifyHashUrl(), [location]);
  return null;
}

/**
 * Routing is react-router's `HashRouter` (`#/entries/query`); a page's view state (filters,
 * search, tab, time window, selected queue/profile/run) is the hash's query
 * (`#/entries?tag=user:42&q=orders`), read and written with nuqs through the kit's
 * `NuqsHashAdapter`, so a filtered view is a link.
 */
function Dashboard(): React.JSX.Element {
  return (
    <HashRouter>
      <RouterUrlSync />
      <NuqsHashAdapter>
        <DashboardLayout>
          <Suspense fallback={<PageSkeleton />}>
            <Routes>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/entries" element={<EntriesPage />} />
              <Route path="/entries/view/:id" element={<EntryPage />} />
              <Route path="/entries/:type" element={<EntriesPage />} />
              <Route path="/traces" element={<TracesPage />} />
              <Route path="/traces/:traceId" element={<TracePage />} />
              <Route path="/pulse" element={<PulsePage />} />
              <Route path="/fleet" element={<FleetPage />} />
              <Route path="/ai" element={<AiPage />} />
              <Route path="/queues" element={<QueuesShell />}>
                <Route index element={<QueueManagerPage />} />
                <Route path="metrics" element={<QueuesPage />} />
              </Route>
              <Route path="/schedules" element={<SchedulesPage />} />
              <Route path="/prunes" element={<PrunesPage />} />
              <Route path="/exports" element={<ExportsPage />} />
              <Route path="/profiles" element={<ProfilesPage />} />
              <Route path="/ext/:dashboardId" element={<ExtensionDashboardPage />} />
            </Routes>
          </Suspense>
        </DashboardLayout>
      </NuqsHashAdapter>
    </HashRouter>
  );
}

export function App(): React.JSX.Element {
  return (
    <ThemeProvider>
      <TelescopeProvider>
        <QueryClientProvider client={queryClient}>
          <AccessGate>
            <Dashboard />
          </AccessGate>
        </QueryClientProvider>
      </TelescopeProvider>
    </ThemeProvider>
  );
}
