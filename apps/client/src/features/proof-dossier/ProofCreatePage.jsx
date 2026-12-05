import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import {
  DEFAULT_DEFENSE_PROMPTS,
  formatShortDate,
  isSafeExternalUrl,
  sanitizeHandleInput,
} from './proof-dossier-helpers.js';

const WORK_MODE_OPTIONS = [
  { id: 'remote', label: 'Remote' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'onsite', label: 'On-site' },
];

function buildInitialDefenseQAs(existing) {
  if (Array.isArray(existing) && existing.length === 3) {
    return existing.map((qa, index) => ({
      questionId: qa.questionId || DEFAULT_DEFENSE_PROMPTS[index].questionId,
      category: qa.category || DEFAULT_DEFENSE_PROMPTS[index].category,
      question: qa.question || DEFAULT_DEFENSE_PROMPTS[index].question,
      answer: qa.answer || '',
    }));
  }
  return DEFAULT_DEFENSE_PROMPTS.map((item) => ({ ...item }));
}

export default function ProofCreatePage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnJobId = (searchParams.get('returnJobId') || '').trim();
  const { state: careerState } = useCareerState();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifyingRepo, setVerifyingRepo] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [existingDossier, setExistingDossier] = useState(null);

  const [repoInput, setRepoInput] = useState({ repoUrl: '', liveDemoUrl: '' });

  const [form, setForm] = useState({
    handle: '',
    displayName: '',
    headline: '',
    targetRole: '',
    summary: '',
    email: '',
    githubUrl: '',
    linkedinUrl: '',
    portfolioUrl: '',
    verifiedSkillsText: '',
    repoReceipts: [],
    expectedCtcLpa: '',
    minCtcLpa: '',
    noticePeriodDays: '30',
    location: '',
    preferredWorkModes: ['remote', 'hybrid'],
    openToRelocation: false,
    defenseQAs: buildInitialDefenseQAs(null),
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const token = await getToken();
        const data = await apiRequest('/proof-dossiers/me', { token, signal: controller.signal });
        if (!active) return;
        const dossier = data?.dossier || null;
        setExistingDossier(dossier);

        if (dossier) {
          setForm({
            handle: dossier.handle || '',
            displayName: dossier.displayName || '',
            headline: dossier.headline || '',
            targetRole: dossier.targetRole || '',
            summary: dossier.summary || '',
            email: dossier.email || '',
            githubUrl: dossier.githubUrl || '',
            linkedinUrl: dossier.linkedinUrl || '',
            portfolioUrl: dossier.portfolioUrl || '',
            verifiedSkillsText: (dossier.verifiedSkills || []).join(', '),
            repoReceipts: Array.isArray(dossier.repoReceipts) ? dossier.repoReceipts : [],
            expectedCtcLpa: dossier.commercialProfile?.expectedCtcLpa ?? '',
            minCtcLpa: dossier.commercialProfile?.minCtcLpa ?? '',
            noticePeriodDays: String(dossier.commercialProfile?.noticePeriodDays ?? 30),
            location: dossier.commercialProfile?.location || '',
            preferredWorkModes: dossier.commercialProfile?.preferredWorkModes?.length
              ? dossier.commercialProfile.preferredWorkModes
              : ['remote', 'hybrid'],
            openToRelocation: Boolean(dossier.commercialProfile?.openToRelocation),
            defenseQAs: buildInitialDefenseQAs(dossier.defenseQAs),
          });
        } else {
          const profile = careerState?.profile || {};
          const activeGoal = careerState?.activeGoal || {};
          const defaultName = profile.preferredName || '';
          const suggestedHandle = sanitizeHandleInput(profile.handle || defaultName);
          setForm((prev) => ({
            ...prev,
            handle: prev.handle || suggestedHandle,
            displayName: prev.displayName || defaultName,
            headline: prev.headline || profile.publicProfileHeadline || '',
            targetRole: prev.targetRole || activeGoal.targetRoleTitle || profile.targetRole || '',
            githubUrl: prev.githubUrl || (profile.githubUsername ? `https://github.com/${profile.githubUsername}` : ''),
            location: prev.location || profile.location || '',
          }));
        }
      } catch (error) {
        if (!active || error?.name === 'AbortError') return;
        setErrorMessage(error?.message || 'Could not load your proof dossier.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [getToken, careerState?.profile, careerState?.activeGoal]);

  async function handleVerifyRepo() {
    const repoUrl = repoInput.repoUrl.trim();
    const liveDemoUrl = repoInput.liveDemoUrl.trim();
    if (!repoUrl) {
      toast.error('Enter a public GitHub repository URL first.');
      return;
    }
    if (form.repoReceipts.length >= 5) {
      toast.error('You can attach up to 5 verified repository receipts.');
      return;
    }

    setVerifyingRepo(true);
    setErrorMessage('');
    try {
      const token = await getToken();
      const data = await apiRequest('/proof-dossiers/verify-repo', {
        token,
        method: 'POST',
        body: { repoUrl, liveDemoUrl },
      });
      const receipt = data?.receipt;
      if (receipt) {
        setForm((prev) => ({
          ...prev,
          repoReceipts: [
            ...prev.repoReceipts.filter((r) => r.repoUrl.toLowerCase() !== receipt.repoUrl.toLowerCase()),
            { ...receipt, architectureHighlight: '' },
          ],
        }));
        setRepoInput({ repoUrl: '', liveDemoUrl: '' });
        toast.success(`Verified ${receipt.owner}/${receipt.repoName}.`);
      }
    } catch (error) {
      toast.error(error?.message || 'Could not verify that repository URL.');
    } finally {
      setVerifyingRepo(false);
    }
  }

  function handleRemoveRepo(repoUrl) {
    setForm((prev) => ({
      ...prev,
      repoReceipts: prev.repoReceipts.filter((item) => item.repoUrl !== repoUrl),
    }));
  }

  function handleUpdateRepoField(index, field, value) {
    setForm((prev) => ({
      ...prev,
      repoReceipts: prev.repoReceipts.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    }));
  }

  function handleToggleWorkMode(mode) {
    setForm((prev) => {
      const exists = prev.preferredWorkModes.includes(mode);
      const next = exists
        ? prev.preferredWorkModes.filter((item) => item !== mode)
        : [...prev.preferredWorkModes, mode];
      return { ...prev, preferredWorkModes: next.length ? next : [mode] };
    });
  }

  function handleUpdateDefenseQA(index, field, value) {
    setForm((prev) => ({
      ...prev,
      defenseQAs: prev.defenseQAs.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    }));
  }

  async function handlePublish(event) {
    event.preventDefault();
    setErrorMessage('');

    const normalizedHandle = sanitizeHandleInput(form.handle);
    if (normalizedHandle.length < 3) {
      setErrorMessage('Choose a dossier handle of at least 3 lowercase letters, numbers, or hyphens.');
      return;
    }
    if (form.repoReceipts.length < 1) {
      setErrorMessage('Verify and attach at least 1 public GitHub repository receipt before publishing.');
      return;
    }

    const skills = form.verifiedSkillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 24);

    setSaving(true);
    try {
      const token = await getToken();
      const payload = {
        handle: normalizedHandle,
        displayName: form.displayName.trim(),
        headline: form.headline.trim(),
        targetRole: form.targetRole.trim(),
        summary: form.summary.trim(),
        email: form.email.trim(),
        githubUrl: form.githubUrl.trim(),
        linkedinUrl: form.linkedinUrl.trim(),
        portfolioUrl: form.portfolioUrl.trim(),
        verifiedSkills: skills,
        repoReceipts: form.repoReceipts.map((r) => ({
          repoUrl: r.repoUrl,
          owner: r.owner || '',
          repoName: r.repoName || '',
          title: r.title || '',
          summary: r.summary || '',
          architectureHighlight: r.architectureHighlight || '',
          liveDemoUrl: r.liveDemoUrl || '',
          liveDemoStatus: r.liveDemoStatus ?? null,
          primaryLanguage: r.primaryLanguage || '',
          languages: Array.isArray(r.languages) ? r.languages : [],
          stars: Number(r.stars || 0),
          forks: Number(r.forks || 0),
          defaultBranch: r.defaultBranch || 'main',
          lastPushedAt: r.lastPushedAt || null,
          hasReadme: Boolean(r.hasReadme),
          hasTests: Boolean(r.hasTests),
          recentCommitCount: Number(r.recentCommitCount || 0),
          verifiedAt: r.verifiedAt || null,
          verificationMode: r.verificationMode || 'url_verified',
        })),
        commercialProfile: {
          expectedCtcLpa: form.expectedCtcLpa === '' ? null : Number(form.expectedCtcLpa),
          minCtcLpa: form.minCtcLpa === '' ? null : Number(form.minCtcLpa),
          currency: 'INR',
          noticePeriodDays: form.noticePeriodDays === '' ? 30 : Number(form.noticePeriodDays),
          location: form.location.trim(),
          preferredWorkModes: form.preferredWorkModes,
          openToRelocation: Boolean(form.openToRelocation),
        },
        defenseQAs: form.defenseQAs.map((qa) => ({
          questionId: qa.questionId,
          category: qa.category,
          question: qa.question.trim(),
          answer: qa.answer.trim(),
        })),
        status: 'published',
      };

      const data = await apiRequest('/proof-dossiers', {
        token,
        method: 'POST',
        body: payload,
      });

      setExistingDossier(data?.dossier || null);

      if (returnJobId) {
        toast.success('Verified Proof Dossier published! Completing your Verified Job application...');
        navigate(`/jobs?completeApplyJobId=${encodeURIComponent(returnJobId)}`, { replace: true });
        return;
      }

      toast.success(`Verified Proof Dossier published at /p/${data?.dossier?.handle || normalizedHandle}.`);
    } catch (error) {
      setErrorMessage(error?.message || 'Could not publish your Verified Proof Dossier.');
      toast.error(error?.message || 'Validation failed. Check the highlighted fields.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 py-4" aria-busy="true">
        <div className="h-8 w-72 animate-pulse rounded bg-[var(--bg-elevated)]" />
        <div className="h-64 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-color)] pb-4">
        <div>
          <p className="text-xs font-medium text-[var(--color-primary)]">
            Verified Proof Dossier
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {existingDossier ? 'Update your Verified Proof Dossier' : 'Create your Verified Proof Dossier'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            Replace static resumes with live GitHub repository receipts, salary and notice details, and 3 structured engineering defense Q&amp;As.
          </p>
        </div>

        {existingDossier?.status === 'published' && existingDossier?.handle ? (
          <div className="flex items-center gap-2">
            <Link
              to={`/p/${existingDossier.handle}`}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
            >
              View /p/{existingDossier.handle} ↗
            </Link>
          </div>
        ) : null}
      </div>

      {returnJobId ? (
        <div className="rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-4 py-3 text-sm text-[var(--text-primary)]">
          <p className="font-medium text-[var(--warning)]">Finish publishing your Verified Proof Dossier to apply</p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Once published, we will automatically return you to Verified Jobs and submit your proof dossier with computed CTC and notice-period fit.
          </p>
        </div>
      ) : null}

      <form onSubmit={handlePublish} className="space-y-6">
        {/* 1. Identity & Public Handle */}
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              1. Public Dossier Identity
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Founders can inspect <span className="font-mono">/p/{sanitizeHandleInput(form.handle) || 'your-handle'}</span> without creating an account.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="dossier-handle" className="block text-xs font-medium text-[var(--text-secondary)]">
                Public handle
              </label>
              <div className="mt-1 flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] focus-within:border-[var(--color-primary)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]">
                <span className="pl-3 text-xs text-[var(--text-muted)]">/p/</span>
                <input
                  id="dossier-handle"
                  type="text"
                  required
                  value={form.handle}
                  onChange={(e) => setForm((prev) => ({ ...prev, handle: sanitizeHandleInput(e.target.value) }))}
                  placeholder="aarav-builds"
                  className="w-full bg-transparent px-2 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="dossier-display-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                Full name
              </label>
              <input
                id="dossier-display-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={form.displayName}
                onChange={(e) => setForm((prev) => ({ ...prev, displayName: e.target.value }))}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dossier-headline" className="block text-xs font-medium text-[var(--text-secondary)]">
                Headline
              </label>
              <input
                id="dossier-headline"
                type="text"
                required
                minLength={6}
                maxLength={180}
                value={form.headline}
                onChange={(e) => setForm((prev) => ({ ...prev, headline: e.target.value }))}
                placeholder="Full-Stack Engineer shipping Node.js, React, and MongoDB production systems"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-role" className="block text-xs font-medium text-[var(--text-secondary)]">
                Target role
              </label>
              <input
                id="dossier-role"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={form.targetRole}
                onChange={(e) => setForm((prev) => ({ ...prev, targetRole: e.target.value }))}
                placeholder="Full-Stack Developer"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                Private contact email (optional · never shown publicly)
              </label>
              <input
                id="dossier-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="you@domain.com"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="dossier-summary" className="block text-xs font-medium text-[var(--text-secondary)]">
                Engineering summary
              </label>
              <textarea
                id="dossier-summary"
                rows={2}
                maxLength={1200}
                value={form.summary}
                onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                placeholder="Concise summary of systems shipped, production ownership, and impact."
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-github" className="block text-xs font-medium text-[var(--text-secondary)]">
                GitHub profile URL
              </label>
              <input
                id="dossier-github"
                type="url"
                value={form.githubUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, githubUrl: e.target.value }))}
                placeholder="https://github.com/username"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-linkedin" className="block text-xs font-medium text-[var(--text-secondary)]">
                LinkedIn URL
              </label>
              <input
                id="dossier-linkedin"
                type="url"
                value={form.linkedinUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, linkedinUrl: e.target.value }))}
                placeholder="https://linkedin.com/in/username"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-portfolio" className="block text-xs font-medium text-[var(--text-secondary)]">
                Portfolio / Website URL
              </label>
              <input
                id="dossier-portfolio"
                type="url"
                value={form.portfolioUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, portfolioUrl: e.target.value }))}
                placeholder="https://your-site.dev"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="dossier-skills" className="block text-xs font-medium text-[var(--text-secondary)]">
                Verified skills (comma-separated)
              </label>
              <input
                id="dossier-skills"
                type="text"
                value={form.verifiedSkillsText}
                onChange={(e) => setForm((prev) => ({ ...prev, verifiedSkillsText: e.target.value }))}
                placeholder="React, Node.js, Express, MongoDB, Tailwind CSS"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          </div>
        </section>

        {/* 2. Live Repository Receipts */}
        <section className="space-y-4 border-t border-[var(--border-color)] pt-6">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              2. Live Repository Receipts ({form.repoReceipts.length}/5)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Paste a public GitHub repository URL to verify commits, languages, README, and test structure live.
            </p>
          </div>

          <div className="grid gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="verify-repo-url" className="block text-xs font-medium text-[var(--text-secondary)]">
                GitHub repository URL
              </label>
              <input
                id="verify-repo-url"
                type="url"
                value={repoInput.repoUrl}
                onChange={(e) => setRepoInput((prev) => ({ ...prev, repoUrl: e.target.value }))}
                placeholder="https://github.com/owner/repository"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="verify-demo-url" className="block text-xs font-medium text-[var(--text-secondary)]">
                Live demo URL (optional)
              </label>
              <input
                id="verify-demo-url"
                type="url"
                value={repoInput.liveDemoUrl}
                onChange={(e) => setRepoInput((prev) => ({ ...prev, liveDemoUrl: e.target.value }))}
                placeholder="https://demo.example.com"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
            <div className="flex items-end sm:col-span-3">
              <button
                type="button"
                onClick={handleVerifyRepo}
                disabled={verifyingRepo}
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
              >
                {verifyingRepo ? 'Verifying...' : 'Verify repo receipt'}
              </button>
            </div>
          </div>

          {form.repoReceipts.length > 0 ? (
            <div className="divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
              {form.repoReceipts.map((receipt, index) => (
                <div key={receipt.repoUrl} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {receipt.owner}/{receipt.repoName}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        {[
                          receipt.verificationMode === 'github_live' ? 'Live GitHub verified' : 'Verified URL',
                          receipt.primaryLanguage || null,
                          `${receipt.stars || 0} stars`,
                          receipt.hasReadme ? 'README' : null,
                          receipt.hasTests ? 'Tests' : null,
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {isSafeExternalUrl(receipt.repoUrl) ? (
                        <a
                          href={receipt.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
                        >
                          Open repo ↗
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleRemoveRepo(receipt.repoUrl)}
                        className="text-xs font-medium text-[var(--danger)] hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Project display title
                      </label>
                      <input
                        type="text"
                        value={receipt.title || ''}
                        onChange={(e) => handleUpdateRepoField(index, 'title', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Architecture highlight
                      </label>
                      <input
                        type="text"
                        value={receipt.architectureHighlight || ''}
                        onChange={(e) => handleUpdateRepoField(index, 'architectureHighlight', e.target.value)}
                        placeholder="Key system design decision or measurable outcome"
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              No repository receipts attached yet. Verify at least 1 public GitHub repo to publish.
            </p>
          )}
        </section>

        {/* 3. Salary & Notice Period */}
        <section className="space-y-4 border-t border-[var(--border-color)] pt-6">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              3. Salary &amp; Notice Period (Auto-Computed Job Fit)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Used to auto-compute CTC fit and notice-period fit when you apply to Verified Jobs.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="expected-ctc" className="block text-xs font-medium text-[var(--text-secondary)]">
                Expected CTC (LPA)
              </label>
              <input
                id="expected-ctc"
                type="number"
                min="0"
                max="500"
                step="0.5"
                value={form.expectedCtcLpa}
                onChange={(e) => setForm((prev) => ({ ...prev, expectedCtcLpa: e.target.value }))}
                placeholder="18"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="min-ctc" className="block text-xs font-medium text-[var(--text-secondary)]">
                Minimum CTC (LPA)
              </label>
              <input
                id="min-ctc"
                type="number"
                min="0"
                max="500"
                step="0.5"
                value={form.minCtcLpa}
                onChange={(e) => setForm((prev) => ({ ...prev, minCtcLpa: e.target.value }))}
                placeholder="15"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="notice-days" className="block text-xs font-medium text-[var(--text-secondary)]">
                Notice period (days)
              </label>
              <input
                id="notice-days"
                type="number"
                min="0"
                max="365"
                value={form.noticePeriodDays}
                onChange={(e) => setForm((prev) => ({ ...prev, noticePeriodDays: e.target.value }))}
                placeholder="30"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>

            <div>
              <label htmlFor="commercial-location" className="block text-xs font-medium text-[var(--text-secondary)]">
                Location
              </label>
              <input
                id="commercial-location"
                type="text"
                maxLength={120}
                value={form.location}
                onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="Bengaluru, IN"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Work modes:</span>
              {WORK_MODE_OPTIONS.map((opt) => {
                const checked = form.preferredWorkModes.includes(opt.id);
                return (
                  <label key={opt.id} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleWorkMode(opt.id)}
                      className="rounded border-[var(--border-color)] accent-[var(--color-primary)]"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={form.openToRelocation}
                onChange={(e) => setForm((prev) => ({ ...prev, openToRelocation: e.target.checked }))}
                className="rounded border-[var(--border-color)] accent-[var(--color-primary)]"
              />
              Open to relocation
            </label>
          </div>
        </section>

        {/* 4. Three Engineering Defense Q&As */}
        <section className="space-y-4 border-t border-[var(--border-color)] pt-6">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              4. Engineering Defense Q&amp;As (3 required)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Hiring managers review these 3 defenses directly inside the Verified Jobs applicant console alongside your repo receipts.
            </p>
          </div>

          <div className="space-y-5">
            {form.defenseQAs.map((qa, index) => (
              <div key={qa.questionId} className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                <p className="font-mono text-xs font-medium capitalize text-[var(--text-secondary)]">
                  Defense 0{index + 1} · {qa.category}
                </p>
                <input
                  type="text"
                  required
                  minLength={10}
                  maxLength={300}
                  value={qa.question}
                  onChange={(e) => handleUpdateDefenseQA(index, 'question', e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
                <textarea
                  required
                  minLength={20}
                  maxLength={2000}
                  rows={3}
                  value={qa.answer}
                  onChange={(e) => handleUpdateDefenseQA(index, 'answer', e.target.value)}
                  placeholder="Write a specific, evidence-backed engineering answer (at least 20 characters)..."
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
            ))}
          </div>
        </section>

        {errorMessage ? (
          <p className="text-sm font-medium text-[var(--danger)]" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-color)] pt-5">
          <p className="text-xs text-[var(--text-secondary)]">
            Your private email is never included in public API responses or on <span className="font-mono">/p/:handle</span>.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
          >
            {saving
              ? 'Publishing...'
              : returnJobId
                ? 'Publish dossier & complete job application'
                : existingDossier
                  ? 'Save & publish proof dossier'
                  : 'Publish Verified Proof Dossier'}
          </button>
        </div>
      </form>

      {/* Private TalentBridge Dossier Inbox */}
      {existingDossier?.founderInquiries?.length > 0 ? (
        <section className="space-y-4 border-t border-[var(--border-color)] pt-6">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              TalentBridge Dossier Inbox ({existingDossier.founderInquiries.length})
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Private inbox for zero-login founder Fast-Track and Clarify outreach submitted from your public dossier.
            </p>
          </div>
          <div className="divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
            {existingDossier.founderInquiries.map((inq) => {
              const intentLabel = inq.actionType === 'fast_track'
                ? 'Fast-Track'
                : inq.actionType === 'clarify'
                  ? 'Clarify'
                  : 'Interview Request';
              return (
                <div key={inq.id || `${inq.founderEmail}-${inq.createdAt}`} className="space-y-1.5 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {inq.founderName} · {inq.companyName}
                      <span className="ml-2 font-mono text-xs font-medium text-[var(--text-secondary)]">
                        / {intentLabel}
                      </span>
                    </p>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {formatShortDate(inq.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {inq.roleTitle ? `${inq.roleTitle} · ` : ''}Reply to: <span className="font-mono">{inq.founderEmail}</span>
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">{inq.message}</p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
