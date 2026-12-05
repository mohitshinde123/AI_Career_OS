import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth, useUser } from '@clerk/react';
import { InlineError } from '../../components/Feedback.jsx';
import { DashboardSkeleton } from '../../components/Skeletons.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { selectDashboardViewModel } from '../../lib/career-state-selectors.js';
import { FADE_UP_SUBTLE, m, useReducedMotion } from '../../lib/motion.js';
import BentoControlHeaderAndKpis from './components/BentoControlHeaderAndKpis.jsx';
import DashboardBentoGrid from './components/DashboardBentoGrid.jsx';

function dashboardDate(date) {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function DashboardPage() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const {
    account,
    roadmapState,
    resumes,
    skillGapState,
    nextBestActionState,
    evidenceState,
    controlCenter,
    loading,
    error,
    refreshCareerState,
    recalculateSkillGaps,
    refreshNextBestAction,
    dismissNextBestAction,
  } = useCareerState();

  const [proofDossier, setProofDossier] = useState(null);
  const [verifiedApplications, setVerifiedApplications] = useState([]);

  useEffect(() => {
    if (!account?.onboardingCompleted) return undefined;

    const controller = new AbortController();
    let active = true;

    async function loadDashboardExtensions() {
      try {
        const token = await getToken();
        if (!token || !active) return;

        const [dossierRes, applicationsRes] = await Promise.allSettled([
          apiRequest('/proof-dossiers/me', { token, signal: controller.signal }),
          apiRequest('/verified-jobs/my-applications', { token, signal: controller.signal }),
        ]);

        if (!active) return;

        if (dossierRes.status === 'fulfilled') {
          setProofDossier(dossierRes.value?.dossier || null);
        }
        if (applicationsRes.status === 'fulfilled') {
          setVerifiedApplications(
            Array.isArray(applicationsRes.value?.items) ? applicationsRes.value.items : [],
          );
        }
      } catch {
        // Keep Dashboard resilient if secondary panels fail or abort.
      }
    }

    loadDashboardExtensions();
    return () => {
      active = false;
      controller.abort();
    };
  }, [account?.onboardingCompleted, getToken]);

  const viewModel = useMemo(
    () => selectDashboardViewModel({
      account,
      roadmapState,
      resumes,
      skillGapState,
      nextBestActionState,
      evidenceState,
      controlCenter,
      proofDossier,
      verifiedApplications,
    }),
    [
      account,
      roadmapState,
      resumes,
      skillGapState,
      nextBestActionState,
      evidenceState,
      controlCenter,
      proofDossier,
      verifiedApplications,
    ],
  );

  if (loading && !account) {
    return <DashboardSkeleton />;
  }

  if (!account) {
    return (
      <div className="mx-auto w-full max-w-[1440px] space-y-4">
        <InlineError
          message={error || 'Your career workspace could not be loaded.'}
          onRetry={() => refreshCareerState()}
        />
      </div>
    );
  }

  if (!account.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  const profile = account.profile || {};
  const displayName = profile.preferredName || user?.firstName || 'there';
  const now = new Date();
  const isTrackUnavailable =
    roadmapState?.status === 'career_path_unavailable'
    || roadmapState?.status === 'graph_not_published';

  return (
    <m.div
      initial={prefersReducedMotion ? false : FADE_UP_SUBTLE.initial}
      animate={FADE_UP_SUBTLE.animate}
      transition={FADE_UP_SUBTLE.transition}
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Compact Header & 4 Uniform-Height KPI Cards */}
      <BentoControlHeaderAndKpis
        displayName={displayName}
        dateLabel={dashboardDate(now)}
        viewModel={viewModel}
        evidenceState={evidenceState}
      />

      {error ? (
        <InlineError message={error} onRetry={() => refreshCareerState()} />
      ) : null}

      {isTrackUnavailable ? (
        <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Roadmap track unavailable
            </h2>
            <p className="mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
              {roadmapState?.message
                || 'A roadmap is not published for this role yet. Explore other published tracks in the Role Marketplace.'}
            </p>
          </div>
          <Link
            to="/roles"
            className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            Explore roles →
          </Link>
        </section>
      ) : null}

      {/* Balanced 8/4 Bento Grid: Left (Priority Action -> Evidence Ledger -> Top Skill Gaps) | Right (Active Roadmap -> Proof Dossier) */}
      <DashboardBentoGrid
        viewModel={viewModel}
        skillGapState={skillGapState}
        evidenceState={evidenceState}
        onRefreshNextBestAction={() => refreshNextBestAction('manual_refresh')}
        onDismissNextBestAction={dismissNextBestAction}
        onRefreshGaps={() => recalculateSkillGaps().catch(() => refreshCareerState())}
        refreshingGaps={loading}
      />
    </m.div>
  );
}
