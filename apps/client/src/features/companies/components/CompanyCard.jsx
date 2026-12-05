import { ArrowRight, BadgeCheck, Briefcase, MapPin, Star, Users } from 'lucide-react';
import { formatCompactNumber, sanitizeHexAccent } from '../company-helpers.js';

export default function CompanyCard({ company, isSelected, activeExperienceBand = '', onSelect }) {
  const techStack = Array.isArray(company.techStack) ? company.techStack : [];
  const visibleTech = techStack.slice(0, 3);
  const extraTechCount = Math.max(0, techStack.length - visibleTech.length);
  const accentColor = sanitizeHexAccent(company.logoAccent);
  const matchingRolesCount = Number(company.matchingRolesCount ?? 0);

  return (
    <article
      data-testid={`company-card-${company.slug}`}
      onClick={() => onSelect(company.slug)}
      className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-4 sm:p-5 transition-all ${
        isSelected
          ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)]/45 ring-1 ring-[var(--color-primary)]/30 shadow-xs'
          : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]/45'
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold tracking-tight text-white shadow-xs"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            >
              {company.logoText || company.name?.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="m-0 truncate text-[15px] font-semibold text-[var(--text-primary)]">
                  {company.name}
                </h2>
                {company.verified ? (
                  <BadgeCheck
                    className="h-4 w-4 shrink-0 text-[var(--info)]"
                    aria-label="Verified employer"
                  />
                ) : null}
              </div>
              <p className="m-0 mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                {company.industry}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]">
              <Star
                className="h-3.5 w-3.5 fill-[var(--warning)] text-[var(--warning)]"
                aria-hidden="true"
              />
              <span className="font-mono tabular-nums">{Number(company.rating || 0).toFixed(1)}</span>
              <span className="text-[var(--text-muted)]">
                ({formatCompactNumber(company.reviewCount)})
              </span>
            </div>
            {Number.isFinite(company.matchScore) ? (
              <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[var(--success)]">
                {company.matchScore}% Match
              </span>
            ) : null}
          </div>
        </div>

        <p className="m-0 mt-3.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {company.tagline}
        </p>

        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-muted)]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{company.headquarters}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{company.sizeLabel}</span>
          </span>
        </div>

        {/* Experience-Aware Badges */}
        {(company.fresherFriendly || (activeExperienceBand && matchingRolesCount > 0)) ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {company.fresherFriendly ? (
              <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                Fresher Friendly
              </span>
            ) : null}
            {activeExperienceBand && matchingRolesCount > 0 ? (
              <span className="rounded-md border border-[var(--info)]/35 bg-[var(--info)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--info)]">
                {matchingRolesCount} {matchingRolesCount === 1 ? 'role' : 'roles'} for {activeExperienceBand} yrs
              </span>
            ) : null}
          </div>
        ) : null}

        {visibleTech.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {visibleTech.map((tech) => (
              <span
                key={tech}
                className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {tech}
              </span>
            ))}
            {extraTechCount > 0 ? (
              <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-main)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                +{extraTechCount}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--border-color)] pt-3.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <Briefcase className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
          <span className="tabular-nums">
            {company.openRolesCount} open {company.openRolesCount === 1 ? 'role' : 'roles'}
          </span>
        </span>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onSelect(company.slug);
          }}
          aria-pressed={isSelected}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
            isSelected
              ? 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
              : 'text-[var(--color-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <span>{isSelected ? 'Viewing Profile' : 'View Profile'}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
