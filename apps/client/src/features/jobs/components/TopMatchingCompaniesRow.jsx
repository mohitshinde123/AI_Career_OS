import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Briefcase, Building2, Check, Compass } from 'lucide-react';
import { sanitizeHexAccent } from '../../companies/company-helpers.js';
import { clampPercent, getScoreColorVar } from '../../resumes/resume-analysis-helpers.js';

export default function TopMatchingCompaniesRow({
  recommendations = [],
  loading = false,
  resumeUsed = null,
}) {
  if (!loading && recommendations.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Top matching companies for this resume"
      className="space-y-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
            <Building2 className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <span>Top Matching Companies for This Resume</span>
          </span>
          {resumeUsed?.title ? (
            <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {resumeUsed.title}
            </span>
          ) : null}
        </div>

        <Link
          to="/companies"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
        >
          <span>Explore all companies</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading && recommendations.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-28 animate-pulse rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)]"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {recommendations.slice(0, 3).map((rec) => {
            const accentColor = sanitizeHexAccent(rec.logoAccent);
            const score = clampPercent(rec.matchScore);
            const matched = Array.isArray(rec.matchedSkills) ? rec.matchedSkills : [];
            const topRole = Array.isArray(rec.bestFitRoles) ? rec.bestFitRoles[0] : null;
            const prepUrl = `/companies?company=${encodeURIComponent(rec.slug)}&tab=prep${
              topRole?.title ? `&role=${encodeURIComponent(topRole.title)}` : ''
            }`;

            return (
              <div
                key={rec.slug}
                className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 transition-colors hover:border-[var(--color-primary)]"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                        style={{ backgroundColor: accentColor }}
                        aria-hidden="true"
                      >
                        {rec.logoText || rec.name?.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {rec.name}
                          </span>
                          {rec.verified ? (
                            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[var(--info)]" aria-hidden="true" />
                          ) : null}
                        </div>
                        <p className="m-0 truncate text-[11px] text-[var(--text-muted)]">
                          {rec.industry}
                        </p>
                      </div>
                    </div>

                    <span
                      className="shrink-0 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums"
                      style={{ color: getScoreColorVar(score) }}
                    >
                      {score}% Match
                    </span>
                  </div>

                  {(rec.fresherFriendly || Number(rec.matchingRolesCount) > 0) ? (
                    <div className="flex flex-wrap gap-1">
                      {rec.fresherFriendly ? (
                        <span className="rounded border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                          Fresher Friendly
                        </span>
                      ) : null}
                      {rec.experienceBand && Number(rec.matchingRolesCount) > 0 ? (
                        <span className="rounded border border-[var(--info)]/35 bg-[var(--info)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--info)]">
                          {rec.matchingRolesCount} roles ({rec.experienceBand} yrs)
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {matched.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {matched.slice(0, 3).map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 rounded border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--success)]"
                        >
                          <Check className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{skill}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="m-0 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                      {rec.matchReason}
                    </p>
                  )}

                  {topRole ? (
                    <p className="m-0 flex items-center gap-1 truncate text-[11px] text-[var(--text-secondary)]">
                      <Briefcase className="h-3 w-3 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                      <span className="truncate">{topRole.title}</span>
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2 text-[11px]">
                  <Link
                    to={prepUrl}
                    className="inline-flex items-center gap-1 rounded border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-2 py-0.5 font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-surface)]"
                  >
                    <Compass className="h-3 w-3" aria-hidden="true" />
                    <span>Prep Plan</span>
                  </Link>
                  <Link
                    to={`/companies?company=${encodeURIComponent(rec.slug)}`}
                    className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    <span>View Profile</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
