import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Briefcase,
  Building2,
  GraduationCap,
  History,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import ResponsiveDrawer from '../../components/ResponsiveDrawer.jsx';
import { PortalWorkspaceSkeleton } from '../../components/Skeletons.jsx';
import { apiRequest } from '../../lib/api.js';
import { m, STEP_TRANSITION } from '../../lib/motion.js';
import {
  ALL_USER_ROLES,
  AUDIT_ACTION_LABELS,
  EMPLOYER_VERIFICATION_META,
  formatShortDateTime,
  JOB_APPROVAL_META,
  ROLE_LABELS,
  sanitizeCohortInviteCode,
} from '../expansion/expansion-helpers.js';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

const ADMIN_TABS = [
  { id: 'employers', label: 'Employers', icon: Building2 },
  { id: 'jobs', label: 'Job Moderation', icon: Briefcase },
  { id: 'institutions', label: 'Institutions', icon: GraduationCap },
  { id: 'users', label: 'User Roles', icon: Users },
  { id: 'audit', label: 'Audit Logs', icon: History },
];

export default function AdminPage() {
  const { getToken } = useAuth();
  const [overview, setOverview] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('employers');

  // Audit filter
  const [auditActionFilter, setAuditActionFilter] = useState('all');

  // Create Employer Drawer
  const [employerDrawerOpen, setEmployerDrawerOpen] = useState(false);
  const [employerForm, setEmployerForm] = useState({
    name: '',
    slug: '',
    websiteUrl: '',
    industry: '',
    companySize: '',
    adminUserId: '',
  });
  const [savingOrg, setSavingOrg] = useState(false);

  // Create Institution Drawer
  const [institutionDrawerOpen, setInstitutionDrawerOpen] = useState(false);
  const [institutionForm, setInstitutionForm] = useState({
    name: '',
    slug: '',
    cohortCode: '',
    domain: '',
    city: '',
    adminUserId: '',
  });

  // Role edits map: userId -> roles[]
  const [roleDrafts, setRoleDrafts] = useState({});

  const loadAuditLogs = useCallback(async ({ action = auditActionFilter, signal } = {}) => {
    try {
      const token = await getToken();
      const query = action && action !== 'all' ? `?action=${encodeURIComponent(action)}` : '';
      const result = await apiRequest(`/admin/audit-logs${query}`, { token, signal });
      setAuditLogs(Array.isArray(result?.items) ? result.items : []);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        toast.error(requestError.message || 'Could not load audit logs.');
      }
    }
  }, [getToken, auditActionFilter]);

  const loadAll = useCallback(async (signal) => {
    setError(null);
    try {
      const token = await getToken();
      const [ov, logs] = await Promise.all([
        apiRequest('/admin/overview', { token, signal }),
        apiRequest('/admin/audit-logs', { token, signal }),
      ]);
      setOverview(ov);
      setAuditLogs(Array.isArray(logs?.items) ? logs.items : []);
      const drafts = {};
      for (const u of ov?.users || []) {
        drafts[u.id] = Array.isArray(u.roles) ? u.roles : ['candidate'];
      }
      setRoleDrafts(drafts);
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
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  async function handleCreateEmployer(event) {
    event.preventDefault();
    setSavingOrg(true);
    try {
      const token = await getToken();
      await apiRequest('/admin/employers', {
        token,
        method: 'POST',
        body: employerForm,
      });
      toast.success('Employer organization created (pending verification)');
      setEmployerDrawerOpen(false);
      setEmployerForm({ name: '', slug: '', websiteUrl: '', industry: '', companySize: '', adminUserId: '' });
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not create employer organization.');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleCreateInstitution(event) {
    event.preventDefault();
    setSavingOrg(true);
    try {
      const token = await getToken();
      await apiRequest('/admin/institutions', {
        token,
        method: 'POST',
        body: institutionForm,
      });
      toast.success('Institution organization created');
      setInstitutionDrawerOpen(false);
      setInstitutionForm({ name: '', slug: '', cohortCode: '', domain: '', city: '', adminUserId: '' });
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not create institution organization.');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleEmployerVerification(employerId, verificationStatus) {
    try {
      const token = await getToken();
      await apiRequest(`/admin/employers/${employerId}/verification`, {
        token,
        method: 'PATCH',
        body: { verificationStatus },
      });
      toast.success(`Employer status updated to ${verificationStatus}`);
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not update employer verification.');
    }
  }

  async function handleModerateJob(jobId, approvalStatus) {
    try {
      const token = await getToken();
      await apiRequest(`/admin/jobs/${jobId}/moderation`, {
        token,
        method: 'PATCH',
        body: { approvalStatus },
      });
      toast.success(`Job posting marked as ${approvalStatus}`);
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not moderate job posting.');
    }
  }

  function toggleRoleDraft(userId, role) {
    setRoleDrafts((prev) => {
      const current = Array.isArray(prev[userId]) ? prev[userId] : ['candidate'];
      const has = current.includes(role);
      const next = has ? current.filter((r) => r !== role) : [...current, role];
      return {
        ...prev,
        [userId]: next.length > 0 ? next : ['candidate'],
      };
    });
  }

  async function handleSaveUserRoles(userId) {
    const roles = roleDrafts[userId] || ['candidate'];
    try {
      const token = await getToken();
      await apiRequest(`/admin/users/${userId}/roles`, {
        token,
        method: 'PATCH',
        body: { roles },
      });
      toast.success('User roles updated and logged to audit trail');
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not update user roles.');
    }
  }

  if (loading) {
    return <PortalWorkspaceSkeleton label="Loading platform admin console" />;
  }

  if (error?.status === 403) {
    return (
      <div className="mx-auto max-w-3xl py-6">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--danger)]/15 text-[var(--danger)]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Platform Admin clearance required
          </h1>
          <p className="mx-auto max-w-lg text-sm text-[var(--text-secondary)]">
            {error.message || 'Only platform administrators can access organization verification, job moderation, role assignments, and immutable audit logs.'}
          </p>
          <div className="pt-2">
            <Link
              to="/dashboard"
              className="inline-flex items-center rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Return to Overview
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="mx-auto w-full max-w-[1440px]">
        <InlineError
          message={error?.message || 'Could not load platform admin console.'}
          onRetry={() => {
            setLoading(true);
            loadAll();
          }}
        />
      </div>
    );
  }

  const { metrics, employers = [], institutions = [], jobs = [], users = [] } = overview;

  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: STEP_TRANSITION }}
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--color-primary)]">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Platform Governance
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Platform Admin Console
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Verify employer organizations, moderate job postings, provision institution cohorts, and inspect the append-only audit log.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInstitutionDrawerOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Institution
          </button>
          <button
            type="button"
            onClick={() => setEmployerDrawerOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Employer
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadAll();
            }}
            aria-label="Refresh admin overview"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Metrics */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Pending Employers
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--warning)]">
            {metrics.pendingEmployers}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {metrics.verifiedEmployers} verified / {metrics.totalEmployers} total
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Jobs Pending Review
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--color-primary)]">
            {metrics.pendingJobs}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {metrics.publishedJobs} published live
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Institutions
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
            {metrics.totalInstitutions}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Active campus cohorts
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Audit Trail Events
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--success)]">
            {auditLogs.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Append-only immutable log
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-color)] pb-3" role="tablist">
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab: Employers */}
      {activeTab === 'employers' ? (
        <section className="space-y-3">
          {employers.length > 0 ? employers.map((org) => {
            const meta = EMPLOYER_VERIFICATION_META[org.verificationStatus] || EMPLOYER_VERIFICATION_META.pending;
            return (
              <div
                key={org.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">{org.name}</h3>
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.tone}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[var(--text-secondary)]">
                    slug: {org.slug} {org.industry ? `· ${org.industry}` : ''} {org.websiteUrl ? `· ${org.websiteUrl}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleEmployerVerification(org.id, 'verified')}
                    className="rounded-lg bg-[var(--success)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-fg)] hover:opacity-90"
                  >
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEmployerVerification(org.id, 'rejected')}
                    className="rounded-lg border border-[var(--danger)]/35 px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEmployerVerification(org.id, 'suspended')}
                    className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  >
                    Suspend
                  </button>
                </div>
              </div>
            );
          }) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No employer organizations yet</p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab: Job Moderation */}
      {activeTab === 'jobs' ? (
        <section className="space-y-3">
          {jobs.length > 0 ? jobs.map((job) => {
            const meta = JOB_APPROVAL_META[job.approvalStatus] || JOB_APPROVAL_META.pending_review;
            return (
              <div
                key={job.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">{job.title}</h3>
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.tone}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {job.employerName || 'Employer'} · Employer status: <span className="font-mono">{job.employerVerificationStatus || 'unknown'}</span> · Min readiness {job.minReadinessScore}%
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{job.description}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleModerateJob(job.id, 'published')}
                    className="rounded-lg bg-[var(--success)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-fg)] hover:opacity-90"
                  >
                    Approve &amp; Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModerateJob(job.id, 'rejected')}
                    className="rounded-lg border border-[var(--danger)]/35 px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModerateJob(job.id, 'closed')}
                    className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  >
                    Close
                  </button>
                </div>
              </div>
            );
          }) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No job postings in queue</p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab: Institutions */}
      {activeTab === 'institutions' ? (
        <section className="space-y-3">
          {institutions.length > 0 ? institutions.map((inst) => (
            <div
              key={inst.id}
              className="flex flex-col gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">{inst.name}</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  slug: <span className="font-mono">{inst.slug}</span> {inst.city ? `· ${inst.city}` : ''} {inst.domain ? `· ${inst.domain}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--color-primary)]">
                  {inst.cohortCode}
                </span>
              </div>
            </div>
          )) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No institutions created yet</p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab: User Roles */}
      {activeTab === 'users' ? (
        <section className="space-y-3">
          {users.map((user) => {
            const draft = roleDrafts[user.id] || user.roles || ['candidate'];
            return (
              <div
                key={user.id}
                className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="space-y-2">
                  <p className="font-mono text-xs text-[var(--text-secondary)]">
                    User ID: <span className="font-semibold text-[var(--text-primary)]">{user.id}</span> · Status: {user.accountStatus}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_USER_ROLES.map((role) => {
                      const active = draft.includes(role);
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => toggleRoleDraft(user.id, role)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {ROLE_LABELS[role] || role}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveUserRoles(user.id)}
                  className="shrink-0 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
                >
                  Save Roles
                </button>
              </div>
            );
          })}
        </section>
      ) : null}

      {/* Tab: Read-Only Immutable Audit Logs */}
      {activeTab === 'audit' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
              <span>Append-only governance ledger. Audit records cannot be edited or deleted via any API endpoint.</span>
            </div>
            <select
              aria-label="Filter audit logs by action"
              value={auditActionFilter}
              onChange={(e) => {
                setAuditActionFilter(e.target.value);
                loadAuditLogs({ action: e.target.value });
              }}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            >
              <option value="all">All Actions</option>
              {Object.entries(AUDIT_ACTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-color)] bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--text-secondary)]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]/80">
                {auditLogs.length > 0 ? auditLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-3 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                      {formatShortDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                      {AUDIT_ACTION_LABELS[entry.action] || entry.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">
                      {entry.targetType}:{entry.targetId}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-[var(--success)]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--success)]">
                        {entry.outcome}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)] max-w-xs truncate">
                      {JSON.stringify(entry.metadata || {})}
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-secondary)]">
                      No audit events recorded for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Create Employer Drawer */}
      <ResponsiveDrawer
        open={employerDrawerOpen}
        onClose={() => setEmployerDrawerOpen(false)}
        kicker="Platform Governance"
        title="Provision Employer Organization"
        description="New employers start in pending verification status until explicitly approved."
      >
        <form onSubmit={handleCreateEmployer} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Company Name</span>
            <input
              type="text"
              required
              minLength={2}
              value={employerForm.name}
              onChange={(e) => setEmployerForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Acme Systems"
              className={INPUT_CLASS}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Slug</span>
            <input
              type="text"
              required
              value={employerForm.slug}
              onChange={(e) => setEmployerForm((prev) => ({ ...prev, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
              placeholder="acme-systems"
              className={`${INPUT_CLASS} font-mono`}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Industry</span>
              <input
                type="text"
                value={employerForm.industry}
                onChange={(e) => setEmployerForm((prev) => ({ ...prev, industry: e.target.value }))}
                placeholder="Cloud Infrastructure"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Website URL</span>
              <input
                type="url"
                value={employerForm.websiteUrl}
                onChange={(e) => setEmployerForm((prev) => ({ ...prev, websiteUrl: e.target.value }))}
                placeholder="https://acme.example.com"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Initial Admin User ID (optional)</span>
            <input
              type="text"
              value={employerForm.adminUserId}
              onChange={(e) => setEmployerForm((prev) => ({ ...prev, adminUserId: e.target.value }))}
              placeholder="24-char MongoDB User ID"
              className={`${INPUT_CLASS} font-mono`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEmployerDrawerOpen(false)}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingOrg}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              {savingOrg ? 'Creating…' : 'Create Employer'}
            </button>
          </div>
        </form>
      </ResponsiveDrawer>

      {/* Create Institution Drawer */}
      <ResponsiveDrawer
        open={institutionDrawerOpen}
        onClose={() => setInstitutionDrawerOpen(false)}
        kicker="Platform Governance"
        title="Provision Institution Organization"
        description="Assigns a unique Cohort Invite Code students can enter in their Profile privacy settings."
      >
        <form onSubmit={handleCreateInstitution} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Institution Name</span>
            <input
              type="text"
              required
              minLength={2}
              value={institutionForm.name}
              onChange={(e) => setInstitutionForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="National Institute of Technology"
              className={INPUT_CLASS}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Slug</span>
              <input
                type="text"
                required
                value={institutionForm.slug}
                onChange={(e) => setInstitutionForm((prev) => ({ ...prev, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                placeholder="nit-campus"
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Cohort Invite Code</span>
              <input
                type="text"
                required
                value={institutionForm.cohortCode}
                onChange={(e) => setInstitutionForm((prev) => ({ ...prev, cohortCode: sanitizeCohortInviteCode(e.target.value) }))}
                placeholder="NIT-2026"
                className={`${INPUT_CLASS} font-mono uppercase`}
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">City</span>
              <input
                type="text"
                value={institutionForm.city}
                onChange={(e) => setInstitutionForm((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Bengaluru"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Email Domain</span>
              <input
                type="text"
                value={institutionForm.domain}
                onChange={(e) => setInstitutionForm((prev) => ({ ...prev, domain: e.target.value }))}
                placeholder="nit.edu.in"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Initial TPO Admin User ID (optional)</span>
            <input
              type="text"
              value={institutionForm.adminUserId}
              onChange={(e) => setInstitutionForm((prev) => ({ ...prev, adminUserId: e.target.value }))}
              placeholder="24-char MongoDB User ID"
              className={`${INPUT_CLASS} font-mono`}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInstitutionDrawerOpen(false)}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingOrg}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              {savingOrg ? 'Creating…' : 'Create Institution'}
            </button>
          </div>
        </form>
      </ResponsiveDrawer>
    </m.div>
  );
}
