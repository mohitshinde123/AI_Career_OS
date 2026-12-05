import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { InlineError, PageLoader } from '../../components/Feedback.jsx';
import { apiRequest } from '../../lib/api.js';
import {
  getLiveIndustryCount,
  getPublishedRoleCount,
} from '../career-directory/catalog-display.js';

const INDUSTRY_GLYPHS = {
  code: '</>',
  database: '▤',
  brain: '✧',
  shield: '⬟',
  cloud: '☁',
  infinity: '∞',
  product: '◇',
  design: '✎',
};

const WHY_ITEMS = [
  { icon: '↗', tone: 'cyan', title: 'Understand industry scope', description: 'See which disciplines have live published tracks today.' },
  { icon: '◇', tone: 'violet', title: 'Discover published roles', description: 'Explore reviewed roles and their required skill trees.' },
  { icon: '◎', tone: 'blue', title: 'Make informed decisions', description: 'Compare directions before activating a career goal.' },
  { icon: '☆', tone: 'gold', title: 'Build verified readiness', description: 'Connect your claimed skills to evidenced roadmap milestones.' },
];

const TREND_TYPES = [
  { key: 'growth', title: 'Industry growth', icon: '↗' },
  { key: 'compensation', title: 'Compensation outlook', icon: '◇' },
  { key: 'skills', title: 'Skills in demand', icon: '◎' },
];

function IndustryGlyph({ iconKey }) {
  return (
    <span className={`tb-industry-glyph tb-industry-glyph-${iconKey || 'code'}`} aria-hidden="true">
      {INDUSTRY_GLYPHS[iconKey] || '◇'}
    </span>
  );
}

function WhyExplorePanel() {
  return (
    <aside className="tb-industry-why-panel" aria-labelledby="why-industries-heading">
      <h2 id="why-industries-heading">Why Explore Industries?</h2>
      <div className="tb-industry-why-list">
        {WHY_ITEMS.map((item) => (
          <div className="tb-industry-why-item" key={item.title}>
            <span className={`tb-industry-why-icon ${item.tone}`} aria-hidden="true">{item.icon}</span>
            <span>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export default function IndustryLibraryPage() {
  const { getToken } = useAuth();
  const [industries, setIndustries] = useState([]);
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async (signal, search = '') => {
    try {
      const token = await getToken();
      const suffix = new URLSearchParams({ page: '1', limit: '24', ...(search ? { q: search } : {}) });
      const [result, trendResult] = await Promise.all([
        apiRequest(`/industries?${suffix.toString()}`, { token, signal }),
        apiRequest('/industry-trends?limit=6', { token, signal }),
      ]);
      setIndustries(result.items || []);
      setTrends(trendResult.items || []);
      setError('');
    } catch (requestError) {
      if (requestError.name !== 'AbortError') setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal);
    return () => controller.abort();
  }, [load, reloadKey]);

  const sortedIndustries = useMemo(
    () =>
      [...industries].sort((a, b) => {
        const aLive = getPublishedRoleCount(a) > 0 ? 1 : 0;
        const bLive = getPublishedRoleCount(b) > 0 ? 1 : 0;
        if (bLive !== aLive) return bLive - aLive;
        return 0;
      }),
    [industries],
  );

  const liveIndustryCount = useMemo(
    () => getLiveIndustryCount(industries),
    [industries],
  );
  const upcomingIndustryCount = Math.max(0, industries.length - liveIndustryCount);

  async function searchIndustries(event) {
    event.preventDefault();
    setLoading(true);
    await load(undefined, query.trim());
  }

  if (loading) return <PageLoader label="Loading the industry library" />;

  return (
    <div className="tb-industry-page mx-auto w-full max-w-[1440px]">
      <div className="tb-industry-breadcrumb">
        <Link to="/dashboard">Workspace</Link>
        <span>›</span>
        <strong>Industry Library</strong>
      </div>
      <div className="tb-industry-top-grid">
        <div className="tb-industry-main-column">
          <header className="tb-industry-heading">
            <h1>Industry Library</h1>
            <p>
              Explore career disciplines and see which industries currently have
              published role tracks ready for roadmap activation.
            </p>
          </header>

          <section className="tb-industry-feature" aria-labelledby="industry-feature-heading">
            <div className="tb-industry-feature-copy">
              <span className="tb-industry-feature-tag">CATALOGUE STATUS</span>
              <h2 id="industry-feature-heading">Discover Your Future Industry</h2>
              <p>
                {liveIndustryCount > 0 && upcomingIndustryCount === 0
                  ? `All ${industries.length} industries currently have live published career tracks ready for roadmap activation.`
                  : liveIndustryCount > 0
                    ? `${liveIndustryCount} of ${industries.length} industries currently have live published role tracks. Additional tracks are being reviewed and published sequentially.`
                    : 'Explore industry areas as published role tracks become available.'}
              </p>
              <a className="tb-industry-feature-button" href="#industry-catalogue">
                Browse Industries <span aria-hidden="true">→</span>
              </a>
            </div>
            <img
              src="/assets/industry-library/industry-future-illustration.png"
              alt="A person exploring a city of technology and industry symbols"
            />
          </section>

          <section className="tb-industry-catalogue" id="industry-catalogue" aria-labelledby="industry-catalogue-heading">
            <div className="tb-industry-section-heading">
              <h2 id="industry-catalogue-heading">Industries</h2>
              <span className="tabular-nums">
                {upcomingIndustryCount > 0
                  ? `${liveIndustryCount} live · ${upcomingIndustryCount} coming soon`
                  : `${liveIndustryCount} live`}
              </span>
            </div>
            {error ? (
              <InlineError
                message={error}
                onRetry={() => {
                  setLoading(true);
                  setReloadKey((value) => value + 1);
                }}
              />
            ) : null}
            <form className="tb-industry-search" onSubmit={searchIndustries}>
              <span aria-hidden="true">⌕</span>
              <input
                className="bg-[var(--input-bg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search industries..."
                aria-label="Search industries"
              />
              <button type="submit">Search</button>
            </form>
            {sortedIndustries.length ? (
              <div className="tb-industry-card-grid">
                {sortedIndustries.map((industry) => {
                  const publishedCount = getPublishedRoleCount(industry);
                  const hasLiveRoles = publishedCount > 0;
                  return hasLiveRoles ? (
                    <Link
                      className="tb-industry-card"
                      to={`/roles?industryId=${encodeURIComponent(industry.industryId)}`}
                      key={industry.industryId}
                    >
                      <IndustryGlyph iconKey={industry.iconKey} />
                      <h3>{industry.name}</h3>
                      <p>{industry.summary}</p>
                      <span className="tb-industry-card-link">
                        <span className="font-semibold text-[var(--color-primary)]">
                          {publishedCount} live {publishedCount === 1 ? 'track' : 'tracks'}
                        </span>
                        <i aria-hidden="true">→</i>
                      </span>
                    </Link>
                  ) : (
                    <article
                      className="tb-industry-card opacity-80"
                      key={industry.industryId}
                      aria-label={`${industry.name} — coming soon`}
                    >
                      <IndustryGlyph iconKey={industry.iconKey} />
                      <h3>{industry.name}</h3>
                      <p>{industry.summary}</p>
                      <span className="tb-industry-card-link">
                        <span className="text-[var(--text-secondary)]">Coming soon · 0 published tracks</span>
                      </span>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="tb-industry-empty">No published industries match this search. Try another term.</div>
            )}
          </section>

          <section className="tb-industry-trends" aria-labelledby="industry-trends-heading">
            <div className="tb-industry-section-heading">
              <h2 id="industry-trends-heading">Industry Trends</h2>
              <span>Reviewed information only</span>
            </div>
            <div className="tb-industry-trend-grid">
              {trends.length ? trends.map((item, index) => (
                <article className="tb-industry-trend-card" key={`${item.industryId}-${item.trendType}-${item.checkedAt}`}>
                  <span className={`tb-industry-trend-icon tone-${(index % 3) + 1}`} aria-hidden="true">
                    {TREND_TYPES.find((trend) => trend.key === item.trendType)?.icon || '↗'}
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <span className="tb-industry-trend-status">{item.industryName} · Source reviewed</span>
                </article>
              )) : TREND_TYPES.map((item, index) => (
                <article className="tb-industry-trend-card" key={item.key}>
                  <span className={`tb-industry-trend-icon tone-${index + 1}`} aria-hidden="true">{item.icon}</span>
                  <h3>{item.title}</h3>
                  <p>No reviewed trend snapshot is currently published. Verified source-backed information will appear here when available.</p>
                  <span className="tb-industry-trend-status">Awaiting reviewed data</span>
                </article>
              ))}
            </div>
          </section>
        </div>
        <WhyExplorePanel />
      </div>

      <section className="tb-industry-next-step">
        <span className="tb-industry-next-icon" aria-hidden="true">◎</span>
        <div>
          <h2>Ready to activate a live role track?</h2>
          <p>Open the Role Marketplace to preview published skill requirements and initialize your roadmap.</p>
        </div>
        <Link to="/roles">
          Go to Role Marketplace <span aria-hidden="true">→</span>
        </Link>
      </section>
    </div>
  );
}
