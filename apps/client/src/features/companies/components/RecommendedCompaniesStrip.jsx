import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Check,
  FileText,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { getExperienceBandLabel, sanitizeHexAccent } from '../company-helpers.js';
import { clampPercent, getScoreColorVar } from '../../resumes/resume-analysis-helpers.js';

export default function RecommendedCompaniesStrip({
  recommendations = [],
  loading = false,
  error = '',
  hasResume = true,
  resumeUsed = null,
  candidateExperienceBand = '',
  candidateCareerTrack = '',
  selectedSlug = '',
  onRefresh,
  onSelectCompany,
}) {
  const [expanded, setExpanded] = useState(false);

  const visibleRecommendations = expanded
    ? recommendations.slice(0, 6)
    : recommendations.slice(0, 3);

  return (
    <section
      aria-label="Recommended companies for your resume"
      className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Personalized Employer Fit</span>
            </span>
            {hasResume && resumeUsed?.title ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)]/60 bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
                <FileText className="h-3 w-3" aria-hidden="true" />
                <span>Based on: {resumeUsed.title}</span>
              </span>
            ) : null}
            {candidateExperienceBand ? (
              <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                {getExperienceBandLabel(candidateExperienceBand)} ·{' '}
                {candidateCareerTrack === 'switcher' ? 'Job Switcher' : 'Fresher'}
              </span>
            ) : null}
          </div>
          <h2 className="m-0 text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Recommended for Your Resume
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {recommendations.length > 3 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)]"
            >
              {expanded ? 'Show top 3' : `Show top ${Math.min(6, recommendations.length)}`}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* No Resume Yet Banner */}
      {!loading && !hasResume ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-soft-green)]/60 bg-[var(--bg-active-nav)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="m-0 text-xs font-semibold text-[var(--text-primary)]">
              Add or upload your resume to unlock personalized company match scores
            </p>
            <p className="m-0 text-xs text-[var(--text-secondary)]">
              Right now these suggestions use your Career Profile. Adding a resume unlocks exact tech-stack and role alignment.
            </p>
          </div>
          <Link
            to="/resumes"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
          >
            <span>Open Resume Studio</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {error ? (
        <p className="m-0 text-xs text-[var(--danger)]">{error}</p>
      ) : null}

      {loading && recommendations.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-48 animate-pulse rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
            />
          ))}
        </div>
      ) : visibleRecommendations.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleRecommendations.map((rec) => {
            const accentColor = sanitizeHexAccent(rec.logoAccent);
            const isSelected = rec.slug === selectedSlug;
            const score = clampPercent(rec.matchScore);
            const matchedSkills = Array.isArray(rec.matchedSkills) ? rec.matchedSkills : [];
            const missingSkills = Array.isArray(rec.missingSkills) ? rec.missingSkills : [];
            const topRole = Array.isArray(rec.bestFitRoles) ? rec.bestFitRoles[0] : null;

            return (
              <article
                key={rec.slug}
                data-testid={`recommended-company-${rec.slug}`}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)]/50'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--color-soft-green)]'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Row: Logo + Name + Match % Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-xs"
                        style={{ backgroundColor: accentColor }}
                        aria-hidden="true"
                      >
                        {rec.logoText || rec.name?.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <h3 className="m-0 truncate text-sm font-bold text-[var(--text-primary)]">
                            {rec.name}
                          </h3>
                          {rec.verified ? (
                            <BadgeCheck
                              className="h-3.5 w-3.5 shrink-0 text-[var(--info)]"
                              aria-label="Verified employer"
                            />
                          ) : null}
                        </div>
                        <p className="m-0 truncate text-[11px] text-[var(--text-secondary)]">
                          {rec.industry}
                        </p>
                      </div>
                    </div>

                    <span
                      className="shrink-0 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs font-bold tabular-nums"
                      style={{ color: getScoreColorVar(score) }}
                    >
                      {score}% Match
                    </span>
                  </div>

                  {/* 1-Line Match Reason */}
                  <p className="m-0 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {rec.matchReason}
                  </p>

                  {/* Matched Skills Pills */}
                  {matchedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {matchedSkills.slice(0, 4).map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]"
                        >
                          <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{skill}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {/* Experience Alignment Badges */}
                  {(rec.fresherFriendly || (rec.experienceBand && Number(rec.matchingRolesCount) > 0)) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {rec.fresherFriendly ? (
                        <span className="rounded border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                          Fresher Friendly
                        </span>
                      ) : null}
                      {rec.experienceBand && Number(rec.matchingRolesCount) > 0 ? (
                        <span className="rounded border border-[var(--info)]/35 bg-[var(--info)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--info)]">
                          {rec.matchingRolesCount} {rec.matchingRolesCount === 1 ? 'role' : 'roles'} for {rec.experienceBand} yrs
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Subtle Skill to Add Hint + Best-Fit Open Role */}
                  <div className="space-y-1 text-[11px]">
                    {missingSkills.length > 0 ? (
                      <p className="m-0 text-[var(--text-muted)]">
                        <strong className="font-semibold text-[var(--text-secondary)]">
                          Skill to add:
                        </strong>{' '}
                        {missingSkills.slice(0, 2).join(', ')}
                      </p>
                    ) : null}
                    {topRole ? (
                      <p className="m-0 flex items-center gap-1.5 truncate text-[var(--text-secondary)]">
                        <Briefcase className="h-3 w-3 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {topRole.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--color-primary)]">
                          ({topRole.matchPercent}%)
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Footer Action */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectCompany(rec.slug, 'prep', topRole?.title || '')}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                  >
                    <span>Prep Plan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCompany(rec.slug)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-surface)]"
                  >
                    <span>{isSelected ? 'Viewing Profile' : 'View Profile'}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
