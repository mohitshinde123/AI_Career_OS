import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Lock,
  MessageSquareCheck,
  ShieldCheck,
} from 'lucide-react';
import { PublicProfileSkeleton } from '../../components/Skeletons.jsx';
import { TalentBridgeMark } from '../../components/TalentBridgeLogo.jsx';
import { publicApiRequest } from '../../lib/api.js';
import { m, STAGGER_CONTAINER, STAGGER_ITEM } from '../../lib/motion.js';
import { isSafeExternalUrl } from '../../lib/url-safety.js';
import {
  VERIFICATION_TIER_PUBLIC_META,
  formatInterviewBand,
  formatShortDate,
} from '../growth/growth-helpers.js';

export default function PublicProfilePage() {
  const { handle = '' } = useParams();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | not_found | error
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setData(null);
    setErrorMessage('');

    publicApiRequest(`/public/profiles/${encodeURIComponent(handle)}`, {
      signal: controller.signal,
    })
      .then((payload) => {
        setData(payload);
        setStatus('ready');
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        if (error?.status === 404 || error?.code === 'PUBLIC_PROFILE_NOT_FOUND') {
          setStatus('not_found');
          return;
        }
        setErrorMessage(error?.message || 'Could not load this verified profile.');
        setStatus('error');
      });

    return () => controller.abort();
  }, [handle]);

  if (status === 'loading') {
    return <PublicProfileSkeleton />;
  }

  if (status === 'not_found') {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Profile unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            This TalentBridge verified profile is either private or does not exist. Profiles on TalentBridge remain private by default until a candidate explicitly enables sharing.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Explore TalentBridge
            </Link>
            <Link
              to="/sign-in"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <div className="rounded-xl border border-[var(--danger)]/35 bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">
            Could not load verified profile
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{errorMessage}</p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
          >
            Return home
          </Link>
        </div>
      </div>
    );
  }

  const profile = data?.profile || {};
  const readiness = data?.readiness || {};
  const verifiedSkills = Array.isArray(data?.verifiedSkills) ? data.verifiedSkills : [];
  const verifiedEvidence = Array.isArray(data?.verifiedEvidence) ? data.verifiedEvidence : [];
  const assessments = data?.verifiedSummaries?.assessments || { passedCount: 0, averageScore: null, recentPassed: [] };
  const interviews = data?.verifiedSummaries?.interviews || { completedCount: 0, passedCount: 0, averageScore: null, bestReadinessBand: '' };
  const safeGithubProfileUrl = profile.githubUsername
    ? `https://github.com/${encodeURIComponent(profile.githubUsername)}`
    : '';

  return (
    <m.div
      variants={STAGGER_CONTAINER}
      initial="initial"
      animate="animate"
      className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8"
    >
      {/* Verified Identity Hero */}
      <m.section
        variants={STAGGER_ITEM}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2.5">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-[var(--success)]">
              <TalentBridgeMark className="h-4 w-4" />
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              TalentBridge verified proof profile
            </p>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {profile.displayName}
              </h1>
              <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
                @{profile.handle}
                {profile.targetRole ? ` · Target track: ${profile.targetRole}` : ''}
              </p>
            </div>
            {profile.headline ? (
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                {profile.headline}
              </p>
            ) : null}
            {safeGithubProfileUrl && isSafeExternalUrl(safeGithubProfileUrl) ? (
              <div className="pt-1">
                <a
                  href={safeGithubProfileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 py-2 text-xs font-medium text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
                >
                  <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                  github.com/{profile.githubUsername}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            ) : null}
          </div>

          <div className="shrink-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-4 text-left sm:text-right">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Portfolio readiness
            </p>
            <p className="mt-1 whitespace-nowrap font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {readiness.overallScore !== null && readiness.overallScore !== undefined
                ? `${readiness.overallScore}`
                : '—'}
              <span className="text-sm font-medium text-[var(--text-muted)]">/100</span>
            </p>
            <p className="mt-1 text-xs font-semibold text-[var(--text-secondary)]">
              {readiness.bandLabel || 'Verification in progress'}
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--border-color)] pt-5 sm:grid-cols-4">
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Tier 4 validated</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--success)]">
              {readiness.externallyValidatedCount ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Tier 3 verified</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {readiness.systemVerifiedCount ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Verified projects</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {readiness.verifiedProjectCount ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Passed assessments</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {assessments.passedCount ?? 0}
            </p>
          </div>
        </div>
      </m.section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Left: Verified Proof Artifacts */}
        <m.section
          variants={STAGGER_ITEM}
          className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Verified Proof Ledger
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Only Tier 3 (System Verified) and Tier 4 (Externally Validated) items appear here.
              </p>
            </div>
            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {verifiedEvidence.length} verified
            </span>
          </div>

          {verifiedEvidence.length > 0 ? (
            <ul className="mt-4 divide-y divide-[var(--border-color)]">
              {verifiedEvidence.map((item) => {
                const tierMeta = VERIFICATION_TIER_PUBLIC_META[item.tier] || VERIFICATION_TIER_PUBLIC_META.system_verified;
                const safeRepo = isSafeExternalUrl(item.githubRepoUrl) ? item.githubRepoUrl : '';
                const safeLive = isSafeExternalUrl(item.liveUrl) ? item.liveUrl : '';
                return (
                  <li key={item.id || item.title} className="py-4 first:pt-1 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs capitalize text-[var(--text-secondary)]">
                          {String(item.evidenceType || 'project').replace(/_/g, ' ')}
                          {item.verifiedAt ? ` · Verified ${formatShortDate(item.verifiedAt)}` : ''}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-[var(--success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {tierMeta.shortLabel}
                        {item.score !== null ? ` · ${item.score}` : ''}
                      </span>
                    </div>

                    {item.description ? (
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.description}
                      </p>
                    ) : null}

                    {(item.detectedLanguages?.length > 0 || safeRepo || safeLive) ? (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2">
                        {item.detectedLanguages?.length > 0 ? (
                          <p className="font-mono text-xs text-[var(--text-secondary)]">
                            {item.detectedLanguages.join(' · ')}
                          </p>
                        ) : <span />}
                        <div className="flex items-center gap-4 text-xs font-medium">
                          {safeRepo ? (
                            <a
                              href={safeRepo}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1 py-2 text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
                            >
                              Repository <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : null}
                          {safeLive ? (
                            <a
                              href={safeLive}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1 py-2 text-[var(--success)] transition-opacity hover:opacity-80"
                            >
                              Live demo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed border-[var(--border-color)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                No Tier 3 or Tier 4 proof published yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Unverified self-reported items are strictly excluded from public profiles.
              </p>
            </div>
          )}
        </m.section>

        {/* Right: Verified Skills, Assessments & Interview Readiness Summaries */}
        <m.div variants={STAGGER_ITEM} className="min-w-0 space-y-4 lg:col-span-5">
          <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Verified Skills
              </h2>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {verifiedSkills.length}
              </span>
            </div>
            {verifiedSkills.length > 0 ? (
              <ul className="mt-4 divide-y divide-[var(--border-color)] text-sm">
                {verifiedSkills.map((skill) => (
                  <li
                    key={skill.skillId || skill.skillName}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <span className="font-medium text-[var(--text-primary)]">{skill.skillName}</span>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {skill.verificationTier === 'externally_validated' ? 'Tier 4' : 'Tier 3'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-secondary)]">
                Skills appear here once corroborated by Tier 3 system verification or Tier 4 formative assessments.
              </p>
            )}
          </section>

          <section className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
              <Award className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Verified Assessments
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Passed Checks</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {assessments.passedCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Average Score</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {assessments.averageScore !== null && assessments.averageScore !== undefined
                    ? `${assessments.averageScore}%`
                    : '—'}
                </p>
              </div>
            </div>
            {Array.isArray(assessments.recentPassed) && assessments.recentPassed.length > 0 ? (
              <ul className="divide-y divide-[var(--border-color)] text-xs">
                {assessments.recentPassed.map((item, idx) => (
                  <li key={`${item.targetTitle}-${idx}`} className="flex items-center justify-between gap-2 py-2">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {item.targetTitle}
                    </span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-[var(--success)]">
                      {item.score !== null ? `${item.score}%` : 'Passed'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
              <MessageSquareCheck className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Interview Readiness Summary
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Completed Mocks</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {interviews.completedCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Best Band</p>
                <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                  {interviews.bestReadinessBand ? formatInterviewBand(interviews.bestReadinessBand) : '—'}
                </p>
              </div>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Aggregate formative summary only. Raw interview answers and coaching notes remain strictly private.
            </p>
          </section>
        </m.div>
      </div>

      {/* Formative Trust Disclaimer */}
      <m.footer
        variants={STAGGER_ITEM}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-xs leading-relaxed text-[var(--text-muted)]"
      >
        {data?.disclaimer}
      </m.footer>
    </m.div>
  );
}
