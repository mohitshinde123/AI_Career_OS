import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useSearchParams } from 'react-router-dom';
import { Building2, RotateCcw, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api.js';
import {
  COMPANY_SIZE_OPTIONS,
  COMPANY_SORT_OPTIONS,
  EXPERIENCE_BAND_OPTIONS,
  getExperienceBandLabel,
} from './company-helpers.js';
import CompanyCard from './components/CompanyCard.jsx';
import CompanyDetailSection from './components/CompanyDetailSection.jsx';
import { CompanyDetailSkeleton, CompanyGridSkeleton } from './components/CompanyDirectorySkeleton.jsx';
import RecommendedCompaniesStrip from './components/RecommendedCompaniesStrip.jsx';

export default function CompanyDirectoryPage() {
  const { getToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQueryCompany = searchParams.get('company') || '';
  const initialQueryTab = searchParams.get('tab') || 'overview';
  const initialQueryRole = searchParams.get('role') || '';
  const initialQuerySearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(initialQuerySearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuerySearch.trim());
  const [industryFilter, setIndustryFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [experienceBandFilter, setExperienceBandFilter] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);
  const [sortBy, setSortBy] = useState('top_rated');

  const [companies, setCompanies] = useState([]);
  const [industries, setIndustries] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedSlug, setSelectedSlug] = useState(initialQueryCompany);
  const [detailTab, setDetailTab] = useState(initialQueryTab);
  const [detailRole, setDetailRole] = useState(initialQueryRole);
  const [detailCompany, setDetailCompany] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [candidateExperienceBand, setCandidateExperienceBand] = useState('0-1');
  const [candidateCareerTrack, setCandidateCareerTrack] = useState('fresher');

  const [followPending, setFollowPending] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [recommendations, setRecommendations] = useState([]);
  const [recLoading, setRecLoading] = useState(true);
  const [recError, setRecError] = useState('');
  const [recHasResume, setRecHasResume] = useState(true);
  const [recResumeUsed, setRecResumeUsed] = useState(null);

  const directoryTopRef = useRef(null);
  const detailSectionRef = useRef(null);
  const pendingDeepLinkScrollRef = useRef(initialQueryCompany);

  // Debounce search input cleanly
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const hasActiveFilters = Boolean(
    searchInput.trim()
    || industryFilter
    || sizeFilter
    || experienceBandFilter
    || fresherOnly
    || sortBy !== 'top_rated',
  );

  // Fetch filtered company list
  const fetchCompaniesList = useCallback(
    async (signal) => {
      setListLoading(true);
      setListError('');
      try {
        const token = await getToken();
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (industryFilter) params.set('industry', industryFilter);
        if (sizeFilter) params.set('size', sizeFilter);
        if (experienceBandFilter) params.set('experienceBand', experienceBandFilter);
        if (fresherOnly) params.set('fresherOnly', 'true');
        if (sortBy) params.set('sort', sortBy);

        const queryString = params.toString();
        const data = await apiRequest(`/companies${queryString ? `?${queryString}` : ''}`, {
          token,
          signal,
        });

        const nextCompanies = Array.isArray(data?.companies) ? data.companies : [];
        setCompanies(nextCompanies);
        if (Array.isArray(data?.filters?.industries)) {
          setIndustries(data.filters.industries);
        }
        if (data?.candidateExperienceBand) {
          setCandidateExperienceBand(data.candidateExperienceBand);
        }
        if (data?.candidateCareerTrack) {
          setCandidateCareerTrack(data.candidateCareerTrack);
        }

        setSelectedSlug((prevSlug) => {
          if (nextCompanies.length === 0) return '';
          if (prevSlug && nextCompanies.some((c) => c.slug === prevSlug)) {
            return prevSlug;
          }
          return nextCompanies[0].slug;
        });
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setListError(error?.message || 'Unable to load company directory.');
      } finally {
        if (!signal?.aborted) {
          setListLoading(false);
        }
      }
    },
    [debouncedSearch, getToken, industryFilter, sizeFilter, experienceBandFilter, fresherOnly, sortBy],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchCompaniesList(controller.signal);
    return () => controller.abort();
  }, [fetchCompaniesList]);

  const fetchRecommendations = useCallback(
    async (signal) => {
      setRecLoading(true);
      setRecError('');
      try {
        const token = await getToken();
        const data = await apiRequest('/companies/recommendations?limit=6', {
          token,
          signal,
        });
        setRecommendations(Array.isArray(data?.recommendations) ? data.recommendations : []);
        setRecHasResume(Boolean(data?.hasResume));
        setRecResumeUsed(data?.resumeUsed || null);
        if (data?.candidateExperienceBand) {
          setCandidateExperienceBand(data.candidateExperienceBand);
        }
        if (data?.candidateCareerTrack) {
          setCandidateCareerTrack(data.candidateCareerTrack);
        }
      } catch (error) {
        if (error?.name === 'AbortError') return;
        setRecError(error?.message || 'Unable to load resume-based company matches.');
      } finally {
        if (!signal?.aborted) {
          setRecLoading(false);
        }
      }
    },
    [getToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchRecommendations(controller.signal);
    return () => controller.abort();
  }, [fetchRecommendations]);

  // Keep optional ?company=<slug>&tab=<tab>&role=<role> URL params in sync without changing routes
  useEffect(() => {
    const currentCompany = searchParams.get('company') || '';
    const currentTab = searchParams.get('tab') || '';
    const currentRole = searchParams.get('role') || '';
    const desiredTab = detailTab && detailTab !== 'overview' ? detailTab : '';
    const desiredRole = detailTab === 'prep' && detailRole ? detailRole : '';
    if (selectedSlug !== currentCompany || desiredTab !== currentTab || desiredRole !== currentRole) {
      const next = new URLSearchParams(searchParams);
      if (selectedSlug) next.set('company', selectedSlug);
      else next.delete('company');
      if (desiredTab) next.set('tab', desiredTab);
      else next.delete('tab');
      if (desiredRole) next.set('role', desiredRole);
      else next.delete('role');
      setSearchParams(next, { replace: true });
    }
  }, [selectedSlug, detailTab, detailRole, searchParams, setSearchParams]);

  // Fetch full selected company profile whenever selectedSlug changes
  useEffect(() => {
    if (!selectedSlug) {
      setDetailCompany(null);
      setDetailError('');
      setDetailLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    async function loadCompanyDetail() {
      setDetailLoading(true);
      setDetailError('');
      try {
        const token = await getToken();
        const data = await apiRequest(`/companies/${encodeURIComponent(selectedSlug)}`, {
          token,
          signal: controller.signal,
        });
        if (active) {
          const loaded = data?.company || null;
          setDetailCompany(loaded);
          if (loaded && pendingDeepLinkScrollRef.current && loaded.slug === pendingDeepLinkScrollRef.current) {
            pendingDeepLinkScrollRef.current = '';
            window.requestAnimationFrame(() => {
              detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          }
        }
      } catch (error) {
        if (error?.name === 'AbortError') return;
        if (active) {
          setDetailError(error?.message || 'Unable to load company profile.');
        }
      } finally {
        if (active && !controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    }

    loadCompanyDetail();
    return () => {
      active = false;
      controller.abort();
    };
  }, [getToken, selectedSlug]);

  function handleSelectCompany(slug, nextTab = 'overview', nextRole = '') {
    setSelectedSlug(slug);
    setDetailTab(nextTab || 'overview');
    setDetailRole(nextRole || '');
    window.requestAnimationFrame(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function handleBackToDirectory() {
    directoryTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleToggleMatchMyLevel() {
    if (experienceBandFilter === candidateExperienceBand && sortBy === 'best_match') {
      setExperienceBandFilter('');
      setSortBy('top_rated');
    } else {
      setExperienceBandFilter(candidateExperienceBand || '0-1');
      setSortBy('best_match');
    }
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setIndustryFilter('');
    setSizeFilter('');
    setExperienceBandFilter('');
    setFresherOnly(false);
    setSortBy('top_rated');
  }

  async function handleToggleFollow(slug) {
    if (!detailCompany || detailCompany.slug !== slug || followPending) return;

    const prevFollowing = Boolean(detailCompany.isFollowing);
    const prevFollowers = Number(detailCompany.followerCount ?? 0);
    const optimisticFollowing = !prevFollowing;
    const optimisticCount = Math.max(0, prevFollowers + (optimisticFollowing ? 1 : -1));

    setFollowPending(true);
    setDetailCompany((prev) =>
      prev && prev.slug === slug
        ? { ...prev, isFollowing: optimisticFollowing, followerCount: optimisticCount }
        : prev,
    );
    setCompanies((prev) =>
      prev.map((item) =>
        item.slug === slug
          ? { ...item, isFollowing: optimisticFollowing, followerCount: optimisticCount }
          : item,
      ),
    );

    try {
      const token = await getToken();
      const result = await apiRequest(`/companies/${encodeURIComponent(slug)}/follow`, {
        token,
        method: 'POST',
      });
      const confirmedFollowing = Boolean(result?.isFollowing);
      const confirmedCount = Number(result?.followerCount ?? optimisticCount);

      setDetailCompany((prev) =>
        prev && prev.slug === slug
          ? { ...prev, isFollowing: confirmedFollowing, followerCount: confirmedCount }
          : prev,
      );
      setCompanies((prev) =>
        prev.map((item) =>
          item.slug === slug
            ? { ...item, isFollowing: confirmedFollowing, followerCount: confirmedCount }
            : item,
        ),
      );
      toast.success(
        confirmedFollowing
          ? `Following ${detailCompany.name}`
          : `Unfollowed ${detailCompany.name}`,
      );
    } catch (error) {
      setDetailCompany((prev) =>
        prev && prev.slug === slug
          ? { ...prev, isFollowing: prevFollowing, followerCount: prevFollowers }
          : prev,
      );
      setCompanies((prev) =>
        prev.map((item) =>
          item.slug === slug
            ? { ...item, isFollowing: prevFollowing, followerCount: prevFollowers }
            : item,
        ),
      );
      toast.error(error?.message || 'Could not update follow status.');
    } finally {
      setFollowPending(false);
    }
  }

  async function handleSubmitReview(reviewPayload) {
    if (!detailCompany?.slug || reviewSubmitting) return false;
    setReviewSubmitting(true);
    try {
      const token = await getToken();
      const data = await apiRequest(
        `/companies/${encodeURIComponent(detailCompany.slug)}/reviews`,
        {
          token,
          method: 'POST',
          body: reviewPayload,
        },
      );

      if (data?.company) {
        setDetailCompany(data.company);
        setCompanies((prev) =>
          prev.map((item) =>
            item.slug === data.company.slug
              ? {
                  ...item,
                  rating: data.company.rating,
                  reviewCount: data.company.reviewCount,
                }
              : item,
          ),
        );
      }
      toast.success(`Review published for ${detailCompany.name}.`);
      return true;
    } catch (error) {
      toast.error(error?.message || 'Unable to submit review right now.');
      return false;
    } finally {
      setReviewSubmitting(false);
    }
  }

  const showingLabel = useMemo(() => {
    const count = companies.length;
    return `Showing ${count} ${count === 1 ? 'company' : 'companies'}`;
  }, [companies.length]);

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6">
      {/* SECTION A — Company Directory Grid & Filters */}
      <section ref={directoryTopRef} className="space-y-4 sm:space-y-5 scroll-mt-20">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)]">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Employer Intelligence</span>
            </div>
            <h1 className="m-0 mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
              Company Directory
            </h1>
            <p className="m-0 mt-1 text-sm text-[var(--text-secondary)]">
              Research verified employers, engineering stacks, culture ratings, salary bands, and open roles in one place.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              {showingLabel}
            </span>
          </div>
        </header>

        {/* Resume-Based Company Suggestions */}
        <RecommendedCompaniesStrip
          recommendations={recommendations}
          loading={recLoading}
          error={recError}
          hasResume={recHasResume}
          resumeUsed={recResumeUsed}
          candidateExperienceBand={candidateExperienceBand}
          candidateCareerTrack={candidateCareerTrack}
          selectedSlug={selectedSlug}
          onRefresh={() => fetchRecommendations()}
          onSelectCompany={handleSelectCompany}
        />

        {/* Search & Filter Toolbar */}
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search company, tech stack, hub, or industry…"
                aria-label="Search companies"
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] pr-9 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search query"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="company-industry-filter" className="sr-only">
                Filter by industry
              </label>
              <select
                id="company-industry-filter"
                value={industryFilter}
                onChange={(e) => setIndustryFilter(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              >
                <option value="">All Industries</option>
                {industries.map((industry) => (
                  <option key={industry} value={industry}>
                    {industry}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="company-size-filter" className="sr-only">
                Filter by company size
              </label>
              <select
                id="company-size-filter"
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              >
                <option value="">All Sizes</option>
                {COMPANY_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="company-experience-filter" className="sr-only">
                Filter by experience level
              </label>
              <select
                id="company-experience-filter"
                value={experienceBandFilter}
                onChange={(e) => setExperienceBandFilter(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              >
                {EXPERIENCE_BAND_OPTIONS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="company-sort-select" className="sr-only">
                Sort companies
              </label>
              <div className="relative">
                <SlidersHorizontal
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <select
                  id="company-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] pr-3 pl-8 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
                >
                  {COMPANY_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quick Experience & Fresher Pills */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMatchMyLevel}
                aria-pressed={experienceBandFilter === candidateExperienceBand && sortBy === 'best_match'}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  experienceBandFilter === candidateExperienceBand && sortBy === 'best_match'
                    ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--color-primary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Match My Level ({getExperienceBandLabel(candidateExperienceBand)})</span>
              </button>

              <button
                type="button"
                onClick={() => setFresherOnly((prev) => !prev)}
                aria-pressed={fresherOnly}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  fresherOnly
                    ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Fresher Friendly Only</span>
              </button>
            </div>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Grid State */}
        {listLoading ? (
          <CompanyGridSkeleton />
        ) : listError ? (
          <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--bg-surface)] p-4 sm:p-5 text-center">
            <p className="m-0 text-sm font-semibold text-[var(--danger)]">{listError}</p>
            <button
              type="button"
              onClick={() => fetchCompaniesList()}
              className="mt-3 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Retry
            </button>
          </div>
        ) : companies.length ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {companies.map((company) => (
              <CompanyCard
                key={company.slug}
                company={company}
                isSelected={company.slug === selectedSlug}
                activeExperienceBand={experienceBandFilter || candidateExperienceBand}
                onSelect={handleSelectCompany}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
            <Building2
              className="mx-auto h-9 w-9 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <h2 className="m-0 mt-3 text-base font-semibold text-[var(--text-primary)]">
              No companies match your filters
            </h2>
            <p className="m-0 mt-1 text-sm text-[var(--text-secondary)]">
              Try clearing your search terms or broadening industry and company size filters.
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          </div>
        )}
      </section>

      {/* SECTION B — Inline Selected Company Profile */}
      <section
        ref={detailSectionRef}
        aria-label="Selected company profile"
        className="scroll-mt-20 border-t border-[var(--border-color)] pt-5"
      >
        {detailLoading ? (
          <CompanyDetailSkeleton />
        ) : detailError ? (
          <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--bg-surface)] p-4 sm:p-5 text-center">
            <p className="m-0 text-sm font-semibold text-[var(--danger)]">{detailError}</p>
          </div>
        ) : detailCompany ? (
          <CompanyDetailSection
            company={detailCompany}
            initialTab={detailTab}
            initialRole={detailRole}
            candidateExperienceBand={candidateExperienceBand}
            candidateCareerTrack={candidateCareerTrack}
            onTabChange={(nextTab, nextRole) => {
              setDetailTab(nextTab);
              if (nextRole) setDetailRole(nextRole);
            }}
            onBackToDirectory={handleBackToDirectory}
            onToggleFollow={handleToggleFollow}
            followPending={followPending}
            onSubmitReview={handleSubmitReview}
            reviewSubmitting={reviewSubmitting}
          />
        ) : null}
      </section>
    </div>
  );
}
