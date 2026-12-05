import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import {
  ArrowRight,
  Check,
  Compass,
  Info,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { InlineError, PageLoader } from '../../components/Feedback.jsx';
import { StatusBadge } from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { pluralize } from '../../utils/formatters.js';
import {
  ROLE_SORT_OPTIONS,
  SENIORITY_OPTIONS,
  buildMarketplaceRoles,
  collectUserSkillSet,
  extractRequirementSkillKey,
  extractRequirementSkillLabel,
  getMatchScoreTone,
  getPublishedRoleCount,
  getUpcomingIndustries,
  sortAndFilterMarketplaceRoles,
} from './catalog-display.js';

const MAX_VISIBLE_SKILLS = 5;

const CONTROL_INPUT_CLASS =
  'h-10 w-full rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40';

function RoleRubricDrawer({
  role,
  pathDetails,
  loadingPath,
  onClose,
  onRequestSwitch,
}) {
  useEffect(() => {
    if (!role) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [role, onClose]);

  if (!role) return null;

  const { breakdown } = role;
  const tone = getMatchScoreTone(breakdown.weightedMatchPercent);
  const matchedSkills = breakdown.skills.filter((s) => s.matched);
  const missingSkills = breakdown.skills.filter((s) => !s.matched);
  const targetOutcomes = Array.isArray(pathDetails?.targetOutcomes) ? pathDetails.targetOutcomes : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#151C17]/55 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-rubric-drawer-title"
        className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>{role.industries?.map((i) => i.name).join(' · ') || 'Published Track'}</span>
              <span aria-hidden="true">·</span>
              <span>{role.seniorityLabel}</span>
            </div>
            <h2
              id="role-rubric-drawer-title"
              className="mt-1 truncate text-lg font-bold tracking-tight text-[var(--text-primary)]"
            >
              {role.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close role preview drawer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="mb-0 text-sm leading-relaxed text-[var(--text-secondary)]">
            {role.summary}
          </p>

          {/* Match Summary & Salary Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
              <p className="mb-0 text-[11px] font-medium text-[var(--text-secondary)]">Weighted Match</p>
              <p className={`mt-1 mb-0 font-mono text-xl font-bold tabular-nums ${tone.textClass}`}>
                {breakdown.weightedMatchPercent}%
              </p>
              <p className="mt-0.5 mb-0 text-[10px] text-[var(--text-muted)]">
                Raw: {breakdown.matchedCount}/{breakdown.totalCount} skills
              </p>
            </div>
            <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
              <p className="mb-0 text-[11px] font-medium text-[var(--text-secondary)]">Gaps Left</p>
              <p className="mt-1 mb-0 font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
                {breakdown.gapsLeft}
              </p>
              <p className="mt-0.5 mb-0 text-[10px] text-[var(--text-muted)]">
                To full rubric
              </p>
            </div>
            <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
              <p className="mb-0 text-[11px] font-medium text-[var(--text-secondary)]">Typical Comp</p>
              <p className="mt-1 mb-0 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                {role.salaryRange}
              </p>
              <p className="mt-0.5 mb-0 text-[10px] text-[var(--text-muted)]">
                {role.seniorityLabel}
              </p>
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <strong className="font-semibold text-[var(--text-primary)]">How Weighted Match works:</strong>{' '}
            Core skills carry 3× weight, Important skills 2×, and Optional skills 1× — so closing core gaps moves your readiness score fastest.
          </div>

          {/* Matched Skills */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
              <span>Verified &amp; Matched Skills ({matchedSkills.length})</span>
              <span className="font-mono text-[11px] font-normal text-[var(--success)]">
                Already credited
              </span>
            </div>
            {matchedSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {matchedSkills.map((skill) => (
                  <span
                    key={skill.key}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 text-xs font-medium text-[var(--success)]"
                  >
                    <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{skill.label}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mb-0 text-xs text-[var(--text-muted)]">
                No verified skills matched to this track yet. Log a project proof or complete a skill check to credit skills automatically.
              </p>
            )}
          </div>

          {/* Missing Gaps Rubric */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
              <span>Remaining Skill Gaps ({missingSkills.length})</span>
              <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">
                Ordered by priority
              </span>
            </div>
            {missingSkills.length > 0 ? (
              <ul className="m-0 list-none divide-y divide-[var(--border-color)] rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-0">
                {missingSkills.map((skill) => (
                  <li key={skill.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="block truncate font-medium text-[var(--text-primary)]">
                        {skill.label}
                      </span>
                      {skill.evidenceExpectation ? (
                        <span className="block truncate text-[11px] text-[var(--text-muted)]">
                          {skill.evidenceExpectation}
                        </span>
                      ) : null}
                    </div>
                    <span className="shrink-0 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold capitalize text-[var(--text-secondary)]">
                      {skill.requirementType}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-[10px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] p-3 text-xs font-medium text-[var(--success)]">
                All rubric skills for this track are matched.
              </div>
            )}
          </div>

          {/* Published Path Details */}
          {loadingPath ? (
            <p className="text-xs text-[var(--text-muted)]">Loading full published rubric details…</p>
          ) : targetOutcomes.length > 0 ? (
            <div className="space-y-2">
              <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
                Target Hiring Outcomes
              </p>
              <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                {targetOutcomes.slice(0, 4).map((outcome, idx) => (
                  <li key={idx}>{outcome}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Drawer Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-main)]"
          >
            Close
          </button>
          {role.isActiveRole ? (
            <Link
              to="/roadmap"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              <span>Open Active Roadmap</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => onRequestSwitch(role)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              <span>Switch Role</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

function SwitchRoleConfirmationModal({
  role,
  activeRoleTitle,
  activating,
  onCancel,
  onConfirm,
}) {
  useEffect(() => {
    if (!role) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape' && !activating) onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [role, activating, onCancel]);

  if (!role) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/60 p-4 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !activating) onCancel();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="switch-role-modal-title"
        className="w-full max-w-md overflow-hidden rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="border-b border-[var(--border-color)] px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-primary)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Safe Role Switch</span>
          </div>
          <h3
            id="switch-role-modal-title"
            className="mt-1 mb-0 text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            Switch target role to {role.title}?
          </h3>
        </div>

        <div className="space-y-3 px-6 py-5 text-sm text-[var(--text-secondary)]">
          <div className="rounded-[10px] border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-primary)]">
            Your current roadmap progress is saved. You can switch back anytime without losing completed proofs or assessments.
          </div>
          {activeRoleTitle ? (
            <p className="mb-0 text-xs">
              Switching from <strong className="text-[var(--text-primary)]">{activeRoleTitle}</strong> to{' '}
              <strong className="text-[var(--text-primary)]">{role.title}</strong> ({role.breakdown.weightedMatchPercent}% weighted match · {pluralize(role.breakdown.gapsLeft, 'gap', 'gaps')} left).
            </p>
          ) : (
            <p className="mb-0 text-xs">
              Activating <strong className="text-[var(--text-primary)]">{role.title}</strong> initializes your 6-stage Role Tree, Skill Gaps, and Next Best Action automatically.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-6 py-3.5">
          <button
            type="button"
            disabled={activating}
            onClick={onCancel}
            className="inline-flex h-10 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-main)] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={activating}
            onClick={() => onConfirm(role)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
          >
            <span>{activating ? 'Switching…' : 'Confirm Switch'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}

export default function RoleMarketplacePage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { account, controlCenter, skillGapState, refreshCareerState } = useCareerState();
  const activeIndustry = searchParams.get('industryId') || '';
  const activeQuery = searchParams.get('q') || '';

  const [industries, setIndustries] = useState([]);
  const [roles, setRoles] = useState([]);
  const [query, setQuery] = useState(activeQuery);
  const [industryId, setIndustryId] = useState(activeIndustry);
  const [seniority, setSeniority] = useState('all');
  const [sortBy, setSortBy] = useState('best_match');
  const [loading, setLoading] = useState(true);
  const [filtering, setFiltering] = useState(false);
  const [activatingRoleId, setActivatingRoleId] = useState('');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Inline expanded skill pills keyed by roleId
  const [expandedSkillsByRole, setExpandedSkillsByRole] = useState({});

  // Slide-over Role Rubric & Gap Drawer + Safe Switch Modal
  const [previewRole, setPreviewRole] = useState(null);
  const [switchConfirmRole, setSwitchConfirmRole] = useState(null);
  const [rolePathsById, setRolePathsById] = useState({});
  const [loadingPathRoleId, setLoadingPathRoleId] = useState('');

  useEffect(() => {
    setQuery(activeQuery);
    setIndustryId(activeIndustry);
  }, [activeQuery, activeIndustry]);

  const load = useCallback(async (signal, nextQuery, nextIndustry) => {
    try {
      const token = await getToken();
      const [industryResult, roleResult] = await Promise.all([
        apiRequest('/industries?page=1&limit=24', { token, signal }),
        apiRequest(
          `/roles?${new URLSearchParams({
            page: '1',
            limit: '24',
            ...(nextQuery.trim() ? { q: nextQuery.trim() } : {}),
            ...(nextIndustry ? { industryId: nextIndustry } : {}),
          })}`,
          { token, signal },
        ),
      ]);
      setIndustries(industryResult.items || []);
      setRoles(roleResult.items || []);
      setError('');
    } catch (requestError) {
      if (requestError.name !== 'AbortError') setError(requestError.message);
    } finally {
      setLoading(false);
      setFiltering(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    setFiltering(true);
    load(controller.signal, activeQuery, activeIndustry);
    return () => controller.abort();
  }, [load, activeQuery, activeIndustry, reloadKey]);

  const activeGoal = controlCenter?.currentGoal;
  const hasCanonicalGoal = Boolean(activeGoal?.hasCanonicalGoal);
  const activeRoleId = activeGoal?.roleId || '';
  const upcomingIndustries = useMemo(
    () => getUpcomingIndustries(industries),
    [industries],
  );

  const userSkillSet = useMemo(
    () => collectUserSkillSet({ controlCenter, skillGapState, account }),
    [controlCenter, skillGapState, account],
  );

  const enrichedRoles = useMemo(
    () =>
      buildMarketplaceRoles({
        serverRoles: roles,
        userSkillSet,
        activeRoleId,
        activeIndustryId: industryId,
      }),
    [roles, userSkillSet, activeRoleId, industryId],
  );

  const displayedRoles = useMemo(
    () =>
      sortAndFilterMarketplaceRoles(enrichedRoles, {
        seniority,
        sortBy,
        query,
      }),
    [enrichedRoles, seniority, sortBy, query],
  );

  function syncUrlParams(nextQuery, nextIndustry) {
    const trimmed = nextQuery.trim();
    const nextParams = {
      ...(trimmed ? { q: trimmed } : {}),
      ...(nextIndustry ? { industryId: nextIndustry } : {}),
    };
    const sameQuery = trimmed === activeQuery;
    const sameIndustry = (nextIndustry || '') === activeIndustry;
    if (sameQuery && sameIndustry) {
      setReloadKey((value) => value + 1);
      return;
    }
    setSearchParams(nextParams);
  }

  function applyFilters(event) {
    event.preventDefault();
    syncUrlParams(query, industryId);
  }

  function handleIndustryChange(nextIndustry) {
    setIndustryId(nextIndustry);
    syncUrlParams(query, nextIndustry);
  }

  function toggleExpandedSkills(roleId) {
    setExpandedSkillsByRole((prev) => ({
      ...prev,
      [roleId]: !prev[roleId],
    }));
  }

  async function openRolePreviewDrawer(role) {
    setPreviewRole(role);
    const lookupRoleId = role.canonicalRoleId || role.roleId;
    if (rolePathsById[lookupRoleId]) return;

    setLoadingPathRoleId(lookupRoleId);
    try {
      const token = await getToken();
      const result = await apiRequest(`/roles/${encodeURIComponent(lookupRoleId)}/path`, { token });
      setRolePathsById((prev) => ({ ...prev, [lookupRoleId]: result.path || null }));
    } catch {
      setRolePathsById((prev) => ({ ...prev, [lookupRoleId]: null }));
    } finally {
      setLoadingPathRoleId('');
    }
  }

  async function confirmSwitchRole(role) {
    const targetRoleId = role?.canonicalRoleId || role?.roleId;
    const targetIndustryId =
      industryId
      || role?.industries?.[0]?.industryId
      || role?.industryIds?.[0]
      || '';

    if (!targetRoleId || !targetIndustryId) {
      setSwitchConfirmRole(null);
      navigate(`/career-selection?roleId=${encodeURIComponent(targetRoleId || '')}`);
      return;
    }

    setActivatingRoleId(role.roleId);
    setError('');
    try {
      const token = await getToken();
      const [pathResult, profileResult] = await Promise.all([
        apiRequest(`/roles/${encodeURIComponent(targetRoleId)}/path`, { token }),
        apiRequest('/profile', { token }).catch(() => ({ profile: null })),
      ]);

      if (!pathResult?.path?.rolePathVersionId) {
        throw new Error('This role does not have a complete published career path reference yet.');
      }

      const savedProfile = profileResult?.profile || {};
      await apiRequest('/career-goals/current', {
        token,
        method: 'PUT',
        body: {
          industryId: targetIndustryId,
          roleId: targetRoleId,
          rolePathVersionId: pathResult.path.rolePathVersionId,
          goalType: savedProfile.mainGoal || 'next_opportunity',
          targetTimeline: savedProfile.targetTimeline || '',
          workPreferences: Array.isArray(savedProfile.workPreferences)
            ? savedProfile.workPreferences
            : [],
          selectionSource: 'career_directory',
        },
      });

      await apiRequest('/roadmaps/current', {
        token,
        method: 'POST',
      });

      await refreshCareerState().catch(() => {});
      setSwitchConfirmRole(null);
      setPreviewRole(null);
      toast.success(`Switched target role to ${role.title}. Previous roadmap progress is saved.`);
      navigate('/roadmap');
    } catch (requestError) {
      setError(requestError.message || 'Unable to switch to this role track right now.');
      toast.error(requestError.message || 'Unable to switch to this role track.');
    } finally {
      setActivatingRoleId('');
    }
  }

  if (loading) return <PageLoader label="Loading the role marketplace" />;

  const previewLookupId = previewRole ? (previewRole.canonicalRoleId || previewRole.roleId) : '';

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Link to="/dashboard" className="hover:text-[var(--color-primary)]">
              Workspace
            </Link>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-[var(--text-primary)]">Role Marketplace</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Role Marketplace
          </h1>
          <p className="mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Compare published 6-stage career tracks against your verified skills. Matched skills appear first so you can evaluate real gap effort before switching.
          </p>
        </div>

        <Link
          to="/career-selection"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
          Goal &amp; timeline settings
        </Link>
      </header>

      {/* Active Target Strip */}
      <section
        className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        aria-label="Current active role track"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
            <span>{hasCanonicalGoal ? 'Active Target Role' : 'No active role track'}</span>
            {hasCanonicalGoal ? <StatusBadge status="active" showDot /> : null}
          </div>
          {hasCanonicalGoal ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <strong className="text-sm font-semibold text-[var(--text-primary)]">
                {activeGoal.roleTitle}
              </strong>
              {typeof controlCenter?.whereYouAre?.readinessScore === 'number' ? (
                <span className="font-mono text-xs tabular-nums text-[var(--color-primary)]">
                  · {controlCenter.whereYouAre.readinessScore}% verified readiness
                </span>
              ) : null}
              <span className="text-xs text-[var(--text-muted)]">
                · {pluralize(userSkillSet.size > 0 ? (controlCenter?.whatIsMissing?.evidencedSkillCount || 0) : 0, 'verified skill', 'verified skills')} synced
              </span>
            </div>
          ) : (
            <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
              Preview any track below and switch safely — your progress stays preserved if you explore multiple roles.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {hasCanonicalGoal ? (
            <Link
              to="/roadmap"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
            >
              <span>Open Roadmap</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to="/career-selection"
              className="inline-flex h-9 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
            >
              Configure manually
            </Link>
          )}
        </div>
      </section>

      {/* Filters & Sort Bar */}
      <form
        onSubmit={applyFilters}
        className="space-y-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search roles, skills, or domains…"
              aria-label="Search roles"
              className={`${CONTROL_INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={industryId}
              onChange={(event) => handleIndustryChange(event.target.value)}
              aria-label="Filter by industry"
              className={CONTROL_INPUT_CLASS}
            >
              <option value="">All industries</option>
              {industries.map((industry) => {
                const liveCount = getPublishedRoleCount(industry);
                return (
                  <option key={industry.industryId} value={industry.industryId}>
                    {industry.name} ({liveCount > 0 ? `${liveCount} live` : 'Coming soon'})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              aria-label="Sort roles"
              className={CONTROL_INPUT_CLASS}
            >
              {ROLE_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={filtering}
              className="inline-flex h-10 w-full items-center justify-center rounded-[8px] border border-[var(--color-secondary)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-secondary-soft)] disabled:opacity-60"
            >
              {filtering ? 'Searching…' : 'Search'}
            </button>
          </div>
        </div>

        {/* Seniority Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by seniority">
            <span className="mr-1 text-xs font-medium text-[var(--text-secondary)]">Seniority:</span>
            {SENIORITY_OPTIONS.map((option) => {
              const active = seniority === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSeniority(option.value)}
                  className={`rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {pluralize(displayedRoles.length, 'role track', 'role tracks')}
          </span>
        </div>
      </form>

      {error ? (
        <InlineError
          message={error}
          onRetry={() => {
            setLoading(true);
            setReloadKey((value) => value + 1);
          }}
        />
      ) : null}

      {/* Role Cards Grid */}
      {displayedRoles.length > 0 ? (
        <section aria-labelledby="role-results-heading">
          <h2 id="role-results-heading" className="sr-only">
            Published role tracks
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {displayedRoles.map((role) => {
              const { breakdown, isActiveRole } = role;
              const tone = getMatchScoreTone(breakdown.weightedMatchPercent);
              const isExpanded = Boolean(expandedSkillsByRole[role.roleId]);
              const visibleSkills = isExpanded
                ? breakdown.skills
                : breakdown.skills.slice(0, MAX_VISIBLE_SKILLS);
              const hiddenCount = Math.max(0, breakdown.skills.length - MAX_VISIBLE_SKILLS);

              return (
                <article
                  key={role.roleId}
                  className={`flex flex-col rounded-[12px] border bg-[var(--bg-surface)] p-4 sm:p-5 transition-colors ${
                    isActiveRole
                      ? 'border-[var(--color-primary)] ring-1 ring-[var(--color-soft-green)]/50'
                      : 'border-[var(--border-color)] hover:border-[var(--color-soft-green)]'
                  }`}
                >
                  {/* Top Row: Industry + Seniority & Weighted Match Score */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                        <span className="truncate">
                          {role.industries?.map((i) => i.name).join(' · ') || 'Career Track'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{role.seniorityLabel}</span>
                      </div>
                      {isActiveRole ? (
                        <div className="mt-1">
                          <StatusBadge status="active" label="Active Target" showDot />
                        </div>
                      ) : null}
                    </div>

                    {/* Weighted Match Score + Tooltip */}
                    <div className="group relative shrink-0">
                      <div
                        tabIndex={0}
                        className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${tone.badgeClass}`}
                        aria-label={`${breakdown.weightedMatchPercent}% weighted match (${breakdown.matchedCount} of ${breakdown.totalCount} skills)`}
                      >
                        <span>{breakdown.weightedMatchPercent}% Match</span>
                        <Info className="h-3 w-3 opacity-75" aria-hidden="true" />
                      </div>
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute top-full right-0 z-30 mt-1.5 hidden w-56 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)] shadow-md group-hover:block group-focus-within:block"
                      >
                        <strong className="block text-[var(--text-primary)]">Weighted Match vs. Raw Skills</strong>
                        Core skills weigh 3×, Important 2×, Optional 1×. Raw overlap: {breakdown.matchedCount}/{breakdown.totalCount} skills ({breakdown.rawMatchPercent}%).
                      </div>
                    </div>
                  </div>

                  {/* Aligned Title & Description */}
                  <h3 className="mt-3 mb-1 truncate text-base font-bold tracking-tight text-[var(--text-primary)]" title={role.title}>
                    {role.title}
                  </h3>
                  <p className="mb-3 line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed text-[var(--text-secondary)]">
                    {role.summary}
                  </p>

                  {/* Skill Coverage Counter + Matched-First Skill Pills */}
                  <div className="mb-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span className="font-mono tabular-nums font-medium">
                        {breakdown.matchedCount}/{breakdown.totalCount} skills matched
                      </span>
                      <span className="font-mono tabular-nums text-[var(--text-muted)]">
                        {role.salaryRange.split('·')[0].trim()}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {visibleSkills.map((skill) => (
                        <span
                          key={skill.key}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            skill.matched
                              ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {skill.matched ? (
                            <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : null}
                          <span className="truncate max-w-[140px]">{skill.label}</span>
                        </span>
                      ))}

                      {hiddenCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => toggleExpandedSkills(role.roleId)}
                          className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-active-nav)]"
                        >
                          {isExpanded ? 'Show less' : `+${hiddenCount} more`}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Card Footer: Gaps Left + Split Controls */}
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
                    <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                      {breakdown.gapsLeft === 0
                        ? '0 gaps left'
                        : `${pluralize(breakdown.gapsLeft, 'gap', 'gaps')} left`}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRolePreviewDrawer(role)}
                        className="inline-flex h-8 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        Preview
                      </button>

                      {isActiveRole ? (
                        <Link
                          to="/roadmap"
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-[8px] bg-[var(--color-primary)] px-3 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
                        >
                          <span>Roadmap</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(activatingRoleId)}
                          onClick={() => setSwitchConfirmRole(role)}
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-[8px] border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-3 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)] hover:text-[var(--color-primary-fg)] disabled:opacity-50 whitespace-nowrap"
                        >
                          <span>Switch Role</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Dashed Create Custom Target Role Card (fills orphan bottom slot cleanly) */}
            <Link
              to="/career-selection"
              className="flex min-h-[250px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-6 text-center transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--bg-active-nav)]/45"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--color-primary)]">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3 mb-1 text-sm font-bold text-[var(--text-primary)]">
                + Create Custom Target Role
              </h3>
              <p className="mb-0 max-w-[220px] text-xs leading-relaxed text-[var(--text-secondary)]">
                Tailor a custom goal, timeline, or hybrid specialization in Career Selection.
              </p>
            </Link>
          </div>
        </section>
      ) : (
        <div className="rounded-[12px] border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center space-y-3">
          <Compass className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
          <h3 className="mb-0 text-base font-semibold text-[var(--text-primary)]">
            No role tracks match these filters
          </h3>
          <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
            Try clearing your search, seniority, or industry filter to explore all live published career tracks.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setIndustryId('');
              setSeniority('all');
              setSortBy('best_match');
              setSearchParams({});
            }}
            className="inline-flex h-9 items-center justify-center rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
          >
            Reset all filters
          </button>
        </div>
      )}

      {/* Upcoming Industries */}
      {upcomingIndustries.length > 0 ? (
        <section
          className="rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
          aria-labelledby="upcoming-industries-heading"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="upcoming-industries-heading" className="mb-0 text-sm font-semibold text-[var(--text-primary)]">
                Upcoming industry tracks
              </h2>
              <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                Additional industries are in content authoring and review before publishing their Role Trees.
              </p>
            </div>
            <Link
              to="/industries"
              className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
            >
              View Industry Library →
            </Link>
          </div>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {upcomingIndustries.map((industry) => (
              <div
                key={industry.industryId}
                className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">{industry.name}</div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">Authoring in progress</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Role Rubric & Gap Slide-Over Drawer */}
      <RoleRubricDrawer
        role={previewRole}
        pathDetails={previewLookupId ? rolePathsById[previewLookupId] : null}
        loadingPath={Boolean(previewLookupId && loadingPathRoleId === previewLookupId)}
        onClose={() => setPreviewRole(null)}
        onRequestSwitch={(roleToSwitch) => {
          setSwitchConfirmRole(roleToSwitch);
        }}
      />

      {/* Safe Switch Role Confirmation Modal */}
      <SwitchRoleConfirmationModal
        role={switchConfirmRole}
        activeRoleTitle={hasCanonicalGoal ? activeGoal.roleTitle : ''}
        activating={Boolean(activatingRoleId)}
        onCancel={() => setSwitchConfirmRole(null)}
        onConfirm={confirmSwitchRole}
      />
    </div>
  );
}
