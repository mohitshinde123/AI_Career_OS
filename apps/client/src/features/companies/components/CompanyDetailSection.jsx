import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  Heart,
  MapPin,
  MessageSquarePlus,
  Star,
  Users,
} from 'lucide-react';
import { isSafeExternalUrl } from '../../../lib/url-safety.js';
import {
  COMPANY_DETAIL_TABS,
  WORK_MODE_FILTER_OPTIONS,
  computeSalaryBarRange,
  filterOpenRolesByWorkMode,
  formatReviewCount,
  formatReviewDate,
  formatSalaryRange,
  formatSalaryValue,
  getCultureRatingEntries,
  getExperienceFitBadgeMeta,
  getWorkModeBadgeClasses,
  sanitizeHexAccent,
} from '../company-helpers.js';
import CompanyPrepPlanTab from './CompanyPrepPlanTab.jsx';

const INITIAL_REVIEW_FORM = {
  rating: 5,
  authorRole: '',
  location: '',
  title: '',
  pros: '',
  cons: '',
};

export default function CompanyDetailSection({
  company,
  initialTab = 'overview',
  initialRole = '',
  candidateExperienceBand = '0-1',
  candidateCareerTrack = 'fresher',
  onTabChange,
  onBackToDirectory,
  onToggleFollow,
  followPending = false,
  onSubmitReview,
  reviewSubmitting = false,
}) {
  const validTabIds = useMemo(() => new Set(COMPANY_DETAIL_TABS.map((t) => t.id)), []);
  const resolvedInitialTab = validTabIds.has(initialTab) ? initialTab : 'overview';

  const [activeTab, setActiveTab] = useState(resolvedInitialTab);
  const [prepTargetRole, setPrepTargetRole] = useState(initialRole || '');
  const [workModeFilter, setWorkModeFilter] = useState('All');
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewForm, setReviewForm] = useState(INITIAL_REVIEW_FORM);
  const [reviewError, setReviewError] = useState('');

  // Reset sub-tab and filters whenever user switches companies or deep-link changes
  useEffect(() => {
    setActiveTab(validTabIds.has(initialTab) ? initialTab : 'overview');
    setPrepTargetRole(initialRole || '');
    setWorkModeFilter('All');
    setReviewFormOpen(false);
    setReviewForm(INITIAL_REVIEW_FORM);
    setReviewError('');
  }, [company?.slug, initialTab, initialRole, validTabIds]);

  function selectTab(nextTab, roleTitle = '') {
    setActiveTab(nextTab);
    if (roleTitle) {
      setPrepTargetRole(roleTitle);
    }
    if (onTabChange) {
      onTabChange(nextTab, roleTitle);
    }
  }

  const cultureEntries = useMemo(
    () => getCultureRatingEntries(company?.cultureRatings),
    [company?.cultureRatings],
  );

  const openRoles = useMemo(
    () => (Array.isArray(company?.openRoles) ? company.openRoles : []),
    [company?.openRoles],
  );

  const filteredRoles = useMemo(
    () => filterOpenRolesByWorkMode(openRoles, workModeFilter),
    [openRoles, workModeFilter],
  );

  const reviews = useMemo(
    () => (Array.isArray(company?.reviews) ? company.reviews : []),
    [company?.reviews],
  );

  const salaryInsights = useMemo(
    () => (Array.isArray(company?.salaryInsights) ? company.salaryInsights : []),
    [company?.salaryInsights],
  );

  const salaryBounds = useMemo(() => {
    if (!salaryInsights.length) return { min: 0, max: 1 };
    let min = Infinity;
    let max = 0;
    for (const row of salaryInsights) {
      if (Number(row.minSalary) < min) min = Number(row.minSalary);
      if (Number(row.maxSalary) > max) max = Number(row.maxSalary);
    }
    if (!Number.isFinite(min)) min = 0;
    const paddedMin = Math.max(0, Math.floor(min * 0.7));
    const paddedMax = Math.max(paddedMin + 1, Math.ceil(max * 1.05));
    return { min: paddedMin, max: paddedMax };
  }, [salaryInsights]);

  if (!company) return null;

  const accentColor = sanitizeHexAccent(company.logoAccent);
  const websiteSafe = isSafeExternalUrl(company.websiteUrl);
  const tabCounts = {
    overview: null,
    roles: openRoles.length,
    reviews: reviews.length,
    salaries: salaryInsights.length,
    prep: null,
  };

  async function handleReviewFormSubmit(event) {
    event.preventDefault();
    setReviewError('');

    const title = reviewForm.title.trim();
    const authorRole = reviewForm.authorRole.trim();
    const pros = reviewForm.pros.trim();
    const cons = reviewForm.cons.trim();

    if (authorRole.length < 2) {
      setReviewError('Please enter your role title (at least 2 characters).');
      return;
    }
    if (title.length < 3) {
      setReviewError('Please add a headline (at least 3 characters).');
      return;
    }
    if (pros.length < 5 || cons.length < 5) {
      setReviewError('Please share at least 5 characters each for pros and cons.');
      return;
    }

    const ok = await onSubmitReview({
      rating: reviewForm.rating,
      authorRole,
      location: reviewForm.location.trim(),
      title,
      pros,
      cons,
    });
    if (ok) {
      setReviewForm(INITIAL_REVIEW_FORM);
      setReviewFormOpen(false);
    }
  }

  return (
    <div className="space-y-5" data-testid="company-detail-section">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToDirectory}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Directory</span>
        </button>

        <span className="text-xs font-medium text-[var(--text-muted)]">
          Company Profile
        </span>
      </div>

      {/* Hero Profile Card */}
      <section className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
        <div className="p-4 sm:p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold tracking-tight text-white shadow-xs"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
              >
                {company.logoText || company.name?.slice(0, 2).toUpperCase()}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                    {company.name}
                  </h2>
                  {company.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--info)]/30 bg-[var(--info)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--info)]">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Verified Employer
                    </span>
                  ) : null}
                  <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                    {company.industry}
                  </span>
                </div>

                <p className="m-0 mt-2 max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  {company.tagline}
                </p>

                <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    <span>{company.headquarters}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    <span>{company.sizeLabel} employees</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    <span>Founded {company.foundedYear}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <Star
                      className="h-3.5 w-3.5 fill-[var(--warning)] text-[var(--warning)]"
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums">
                      {Number(company.rating || 0).toFixed(1)}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      ({formatReviewCount(company.reviewCount)} reviews)
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => selectTab('prep')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Prepare for {company.name}</span>
              </button>

              <button
                type="button"
                disabled={followPending}
                onClick={() => onToggleFollow(company.slug)}
                aria-pressed={Boolean(company.isFollowing)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60 ${
                  company.isFollowing
                    ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--color-primary)]'
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${company.isFollowing ? 'fill-[var(--color-primary)]' : ''}`}
                  aria-hidden="true"
                />
                <span>{company.isFollowing ? 'Following' : 'Follow'}</span>
                <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {company.followerCount ?? 0}
                </span>
              </button>

              {websiteSafe ? (
                <a
                  href={company.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <span>Website</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        </div>

        {/* Interactive Tab Bar */}
        <div
          role="tablist"
          aria-label="Company profile sections"
          className="flex flex-wrap gap-1 border-t border-[var(--border-color)] bg-[var(--bg-elevated)]/45 px-4 py-2 sm:px-6"
        >
          {COMPANY_DETAIL_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const count = tabCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:text-sm ${
                  isActive
                    ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs ring-1 ring-[var(--border-color)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof count === 'number' ? (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      {/* Tab 1 — Overview */}
      {activeTab === 'overview' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5" role="tabpanel">
          <div className="min-w-0 space-y-4 lg:col-span-8">
            <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                About {company.name}
              </h3>
              <p className="m-0 mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                {company.about}
              </p>
            </section>

            <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Benefits &amp; Perks
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(company.benefits || []).map((benefit) => (
                  <div
                    key={benefit}
                    className="flex items-start gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/45 p-3"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-[var(--text-primary)]">{benefit}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Tech Stack &amp; Tools
              </h3>
              <div className="mt-4 flex flex-wrap gap-2">
                {(company.techStack || []).map((tech) => (
                  <span
                    key={tech}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </section>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-4">
            <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                  Culture Ratings
                </h3>
                <span className="font-mono text-sm font-bold text-[var(--color-primary)]">
                  {Number(company.rating || 0).toFixed(1)} / 5.0
                </span>
              </div>

              <div className="mt-4 space-y-4">
                {cultureEntries.map((item) => (
                  <div key={item.key}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">{item.label}</span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                        {item.scoreLabel} / 5.0
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Quick Facts
              </h3>
              <dl className="m-0 mt-4 space-y-3 text-sm">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                  <dt className="text-[var(--text-muted)]">Industry</dt>
                  <dd className="m-0 text-right font-medium text-[var(--text-primary)]">
                    {company.industry}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                  <dt className="text-[var(--text-muted)]">Company Size</dt>
                  <dd className="m-0 text-right font-medium text-[var(--text-primary)]">
                    {company.sizeLabel} ({company.sizeBucket})
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                  <dt className="text-[var(--text-muted)]">Headquarters</dt>
                  <dd className="m-0 text-right font-medium text-[var(--text-primary)]">
                    {company.headquarters}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                  <dt className="text-[var(--text-muted)]">Founded</dt>
                  <dd className="m-0 font-mono font-medium text-[var(--text-primary)]">
                    {company.foundedYear}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                  <dt className="text-[var(--text-muted)]">Open Roles</dt>
                  <dd className="m-0 font-mono font-semibold text-[var(--color-primary)]">
                    {openRoles.length}
                  </dd>
                </div>
                {company.interviewStyle ? (
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-2.5">
                    <dt className="text-[var(--text-muted)]">Interview Style</dt>
                    <dd className="m-0 text-right text-xs font-medium text-[var(--text-primary)]">
                      {company.interviewStyle}
                    </dd>
                  </div>
                ) : null}
                {Array.isArray(company.hiringExperienceBands) && company.hiringExperienceBands.length > 0 ? (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-[var(--text-muted)]">Hiring Bands</dt>
                    <dd className="m-0 text-right font-mono text-xs font-medium text-[var(--text-primary)]">
                      {company.hiringExperienceBands.join(', ')} yrs
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>
          </div>
        </div>
      ) : null}

      {/* Tab 2 — Open Roles */}
      {activeTab === 'roles' ? (
        <section
          role="tabpanel"
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Open Roles at {company.name}
              </h3>
              <p className="m-0 mt-1 text-xs text-[var(--text-secondary)]">
                Filter openings by work mode or head directly to the official careers portal.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter roles by work mode">
              {WORK_MODE_FILTER_OPTIONS.map((mode) => {
                const active = workModeFilter === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setWorkModeFilter(mode)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                      active
                        ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredRoles.length ? (
            <div className="mt-5 space-y-3">
              {filteredRoles.map((role) => {
                const applySafe = isSafeExternalUrl(role.applyUrl);
                const fitMeta = getExperienceFitBadgeMeta(role.experienceFit);
                return (
                  <div
                    key={role.id}
                    className="flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="m-0 text-sm font-semibold text-[var(--text-primary)]">
                          {role.title}
                        </h4>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getWorkModeBadgeClasses(
                            role.workMode,
                          )}`}
                        >
                          {role.workMode}
                        </span>
                        {role.fresherEligible ? (
                          <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                            Fresher Eligible
                          </span>
                        ) : null}
                        {fitMeta ? (
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${fitMeta.badgeClass}`}>
                            {fitMeta.label}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                          {role.department}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                          {role.location}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                          {role.experience}
                        </span>
                        {role.salaryRange ? (
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {role.salaryRange}
                          </span>
                        ) : null}
                        {role.postedAt ? (
                          <span className="text-[var(--text-muted)]">Posted {role.postedAt}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectTab('prep', role.title)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-3 py-2 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                      >
                        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Prepare for Role</span>
                      </button>

                      {applySafe ? (
                        <a
                          href={role.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        >
                          <span>Apply / View Role</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/40 px-4 py-8 text-center">
              <p className="m-0 text-sm font-medium text-[var(--text-primary)]">
                No {workModeFilter === 'All' ? '' : `${workModeFilter} `}roles listed right now.
              </p>
              {workModeFilter !== 'All' ? (
                <button
                  type="button"
                  onClick={() => setWorkModeFilter('All')}
                  className="mt-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  Show all work modes
                </button>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 3 — Culture & Reviews */}
      {activeTab === 'reviews' ? (
        <section role="tabpanel" className="space-y-4">
          <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                  {Number(company.rating || 0).toFixed(1)}
                </span>
                <div className="flex items-center gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((starValue) => (
                    <Star
                      key={starValue}
                      className={`h-4 w-4 ${
                        starValue <= Math.round(Number(company.rating || 0))
                          ? 'fill-[var(--warning)] text-[var(--warning)]'
                          : 'text-[var(--border-color)]'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <p className="m-0 mt-1 text-xs text-[var(--text-secondary)]">
                Based on {formatReviewCount(company.reviewCount)} verified employee &amp; candidate reviews
              </p>
            </div>

            <button
              type="button"
              onClick={() => setReviewFormOpen((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              <span>{reviewFormOpen ? 'Cancel Review' : 'Write a Review'}</span>
            </button>
          </div>

          {reviewFormOpen ? (
            <form
              onSubmit={handleReviewFormSubmit}
              className="rounded-xl border border-[var(--color-primary)]/40 bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
            >
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Share your experience at {company.name}
              </h3>

              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Overall Rating
                </span>
                <div className="mt-2 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setReviewForm((prev) => ({ ...prev, rating: value }))}
                      aria-label={`Rate ${value} out of 5`}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2 transition-colors hover:border-[var(--warning)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          value <= reviewForm.rating
                            ? 'fill-[var(--warning)] text-[var(--warning)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {reviewForm.rating} / 5
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="review-role"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Your Role
                  </label>
                  <input
                    id="review-role"
                    type="text"
                    required
                    maxLength={80}
                    value={reviewForm.authorRole}
                    onChange={(e) => setReviewForm((p) => ({ ...p, authorRole: e.target.value }))}
                    placeholder="e.g., Senior Backend Engineer"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="review-location"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Location (optional)
                  </label>
                  <input
                    id="review-location"
                    type="text"
                    maxLength={80}
                    value={reviewForm.location}
                    onChange={(e) => setReviewForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder="e.g., Bengaluru / Remote"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="review-title"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Review Headline
                </label>
                <input
                  id="review-title"
                  type="text"
                  required
                  maxLength={120}
                  value={reviewForm.title}
                  onChange={(e) => setReviewForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Summarize your experience in one sentence"
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="review-pros"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Pros
                  </label>
                  <textarea
                    id="review-pros"
                    rows={3}
                    required
                    maxLength={600}
                    value={reviewForm.pros}
                    onChange={(e) => setReviewForm((p) => ({ ...p, pros: e.target.value }))}
                    placeholder="What stands out positively?"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="review-cons"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Cons
                  </label>
                  <textarea
                    id="review-cons"
                    rows={3}
                    required
                    maxLength={600}
                    value={reviewForm.cons}
                    onChange={(e) => setReviewForm((p) => ({ ...p, cons: e.target.value }))}
                    placeholder="What could be improved?"
                    className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {reviewError ? (
                <p className="m-0 text-xs font-medium text-[var(--danger)]">{reviewError}</p>
              ) : null}

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setReviewFormOpen(false)}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-main)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
                >
                  {reviewSubmitting ? 'Submitting…' : 'Publish Review'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="space-y-4">
            {reviews.map((review) => (
              <article
                key={review.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="m-0 text-sm font-semibold text-[var(--text-primary)]">
                      {review.title}
                    </h4>
                    <p className="m-0 mt-1 text-xs text-[var(--text-muted)]">
                      {review.authorName} · {review.authorRole}
                      {review.location ? ` · ${review.location}` : ''} ·{' '}
                      {formatReviewDate(review.createdAt)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-1 font-mono text-xs font-semibold text-[var(--text-primary)]">
                    <Star
                      className="h-3.5 w-3.5 fill-[var(--warning)] text-[var(--warning)]"
                      aria-hidden="true"
                    />
                    {Number(review.rating || 5).toFixed(1)}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[var(--color-soft-green)]/40 bg-[var(--bg-active-nav)]/45 p-3">
                    <span className="text-[11px] font-bold tracking-wide text-[var(--success)] uppercase">
                      Pros
                    </span>
                    <p className="m-0 mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                      {review.pros}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/65 p-3">
                    <span className="text-[11px] font-bold tracking-wide text-[var(--warning)] uppercase">
                      Cons
                    </span>
                    <p className="m-0 mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                      {review.cons}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* Tab 4 — Salary Insights */}
      {activeTab === 'salaries' ? (
        <section
          role="tabpanel"
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="m-0 text-base font-semibold text-[var(--text-primary)]">
                Compensation Benchmarks at {company.name}
              </h3>
              <p className="m-0 mt-1 text-xs text-[var(--text-secondary)]">
                Annual total compensation estimates (base + equity/bonus) across engineering &amp; product levels.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {salaryInsights.map((row) => {
              const bar = computeSalaryBarRange(row, salaryBounds.min, salaryBounds.max);
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="m-0 text-sm font-semibold text-[var(--text-primary)]">
                        {row.role}
                      </h4>
                      <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                        {row.level}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Range:{' '}
                        <strong className="font-mono text-[var(--text-primary)]">
                          {formatSalaryRange(row.minSalary, row.maxSalary, row.currency)}
                        </strong>
                      </span>
                      <span className="rounded-md bg-[var(--bg-active-nav)] px-2 py-0.5 font-mono font-semibold text-[var(--color-primary)]">
                        Median {formatSalaryValue(row.medianSalary, row.currency)}
                      </span>
                    </div>
                  </div>

                  {/* Visual min - median - max range bar */}
                  <div className="mt-3.5">
                    <div className="relative h-3 w-full rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="absolute top-0 h-3 rounded-full bg-[var(--color-soft-green)]/75"
                        style={{
                          left: `${bar.leftPercent}%`,
                          width: `${bar.widthPercent}%`,
                        }}
                      />
                      <div
                        className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--color-primary)] shadow-xs"
                        style={{ left: `${bar.medianPercent}%` }}
                        title={`Median: ${formatSalaryValue(row.medianSalary, row.currency)}`}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
                      <span>Min {formatSalaryValue(row.minSalary, row.currency)}</span>
                      <span>Max {formatSalaryValue(row.maxSalary, row.currency)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Tab 5 — Company Prep Plan */}
      {activeTab === 'prep' ? (
        <CompanyPrepPlanTab
          company={company}
          initialRole={prepTargetRole}
          defaultExperienceBand={candidateExperienceBand}
          defaultCareerTrack={candidateCareerTrack}
        />
      ) : null}
    </div>
  );
}
