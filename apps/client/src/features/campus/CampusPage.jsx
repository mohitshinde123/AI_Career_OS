import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Building2,
  Copy,
  Download,
  ExternalLink,
  GraduationCap,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import { PortalWorkspaceSkeleton } from '../../components/Skeletons.jsx';
import { apiDownloadCsv, apiRequest } from '../../lib/api.js';
import { m, STEP_TRANSITION } from '../../lib/motion.js';

export default function CampusPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (signal) => {
    setError(null);
    try {
      const token = await getToken();
      const result = await apiRequest('/campus/overview', { token, signal });
      setData(result);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError({
          status: requestError.status,
          code: requestError.code,
          message: requestError.message,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleCopyCohortCode() {
    const code = data?.organization?.cohortCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied cohort invite code ${code}`);
    } catch {
      toast.error('Could not copy cohort code automatically.');
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const token = await getToken();
      const res = await apiDownloadCsv('/campus/export.csv', {
        token,
        fallbackFilename: `talentbridge-campus-${data?.organization?.slug || 'cohort'}.csv`,
      });
      toast.success(`Exported ${res.filename}`);
    } catch (requestError) {
      toast.error(requestError.message || 'Could not export cohort CSV.');
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return <PortalWorkspaceSkeleton label="Loading campus TPO dashboard" />;
  }

  if (error?.status === 403) {
    return (
      <div className="mx-auto max-w-3xl py-6">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--warning)]/15 text-[var(--warning)]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Institution TPO access required
          </h1>
          <p className="mx-auto max-w-lg text-sm text-[var(--text-secondary)]">
            {error.message || 'This workspace is reserved for verified college placement officers (TPO) linked to an active institution organization.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex items-center rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Return to Overview
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Profile &amp; Cohort Code
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-[1440px] space-y-4">
        <InlineError
          message={error?.message || 'Could not load campus cohort dashboard.'}
          onRetry={() => {
            setLoading(true);
            load();
          }}
        />
      </div>
    );
  }

  const { organization, metrics, skillGapHeatmap = [], students = [], disclaimer } = data;

  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: STEP_TRANSITION }}
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-primary)]">
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
              Institution TPO Portal
            </span>
            {organization.city ? (
              <span className="text-xs text-[var(--text-secondary)]">{organization.city}</span>
            ) : null}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {organization.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)]">
            <span>Cohort Invite Code:</span>
            <code className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
              {organization.cohortCode}
            </code>
            <button
              type="button"
              onClick={handleCopyCohortCode}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              Copy
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Exporting…' : 'Export Cohort CSV'}
          </button>
        </div>
      </header>

      {/* DPDP Consent Boundary Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
        <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
          {disclaimer}
        </p>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Cohort readiness metrics">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Consented Students
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
            {metrics.consentedStudentCount}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Opted in with code {organization.cohortCode}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Avg Verified Readiness
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--color-primary)]">
            {metrics.averageVerifiedReadiness !== null ? `${metrics.averageVerifiedReadiness}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Skill readiness avg: {metrics.averageSkillReadiness !== null ? `${metrics.averageSkillReadiness}%` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Interview Ready
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--success)]">
            {metrics.interviewReadyCount}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Portfolio ≥ 75 or verified readiness ≥ 70%
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Verified Proof Artifacts
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
            {metrics.totalVerifiedArtifacts}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Tier 3 &amp; Tier 4 across cohort
          </p>
        </div>
      </section>

      {/* Main Split: Skill Gap Heatmap + Student Readiness Table */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Cohort Skill Gap Heatmap */}
        <section className="min-w-0 lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div>
            <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
              Curriculum Signal
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              Cohort Skill Gap Heatmap
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Top missing skills aggregated strictly across opted-in students.
            </p>
          </div>

          {skillGapHeatmap.length > 0 ? (
            <div className="space-y-3">
              {skillGapHeatmap.map((item) => (
                <div key={item.skillId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {item.skillName}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                      {item.affectedCount} ({item.affectedPercent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full origin-left rounded-full bg-[var(--warning)] transition-transform duration-300"
                      style={{ transform: `scaleX(${Math.min(1, Math.max(0.04, item.affectedPercent / 100))})` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] p-6 text-center">
              <Building2 className="mx-auto h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-secondary)]">
                No cohort skill gaps yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Share invite code <span className="font-mono font-semibold">{organization.cohortCode}</span> with students and ask them to enable Institution Sharing in Profile.
              </p>
            </div>
          )}
        </section>

        {/* Consented Student Readiness Table */}
        <section className="min-w-0 lg:col-span-7 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                Placement Readiness Roster
              </p>
              <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                Consented Students ({students.length})
              </h2>
            </div>
          </div>

          {students.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-secondary)]">
                    <th className="pb-2.5 pr-4">Student</th>
                    <th className="pb-2.5 pr-4">Target Role</th>
                    <th className="pb-2.5 pr-4 text-right">Verified</th>
                    <th className="pb-2.5 pr-4 text-right">Portfolio</th>
                    <th className="pb-2.5 text-right">Proofs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]/80">
                  {students.map((student) => (
                    <tr key={student.studentId} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[var(--text-primary)]">
                          {student.displayName}
                        </div>
                        {student.handle ? (
                          <Link
                            to={`/u/${student.handle}`}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-primary)] hover:underline"
                          >
                            @{student.handle}
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">Private handle</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[var(--text-secondary)]">
                        {student.targetRole || 'Not selected'}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                        {student.verifiedReadinessScore !== null ? `${student.verifiedReadinessScore}%` : '—'}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {student.portfolioScore !== null ? student.portfolioScore : '—'}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {student.verifiedProofCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-8 text-center space-y-2">
              <Users className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No students have opted into this cohort yet
              </p>
              <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
                Students appear here automatically once they save cohort code{' '}
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {organization.cohortCode}
                </span>{' '}
                and turn on Institution &amp; Placement Cell Sharing in their Profile privacy settings.
              </p>
            </div>
          )}
        </section>
      </div>
    </m.div>
  );
}
