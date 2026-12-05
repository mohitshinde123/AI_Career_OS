import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ResponsiveDrawer from '../../../components/ResponsiveDrawer.jsx';
import SkillTagInput from '../../../components/ui/SkillTagInput.jsx';
import { apiRequest } from '../../../lib/api.js';
import VerificationLadder from './VerificationLadder.jsx';
import {
  getTierMeta,
  isSafeHttpsUrl,
  makeEvidenceIdempotencyKey,
} from './evidence-helpers.js';

export default function FastTrackProjectDrawer({
  open,
  onClose,
  getToken,
  profileGithubUsername = '',
  roadmapSkills = [],
  onSuccess,
}) {
  const [step, setStep] = useState(1);
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [preview, setPreview] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [roleContribution, setRoleContribution] = useState('');
  const [selectedSkills, setSelectedSkills] = useState([]);

  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState(null);

  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(focusTimer);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setGithubRepoUrl('');
      setLiveUrl('');
      setPreview(null);
      setTitle('');
      setDescription('');
      setRoleContribution('');
      setSelectedSkills([]);
      setError('');
      setCreatedResult(null);
      setAnalyzing(false);
      setSubmitting(false);
    }
  }, [open]);

  async function handleAnalyze(event) {
    event.preventDefault();
    setError('');

    const trimmedRepo = githubRepoUrl.trim();
    const trimmedLive = liveUrl.trim();
    if (!trimmedRepo) {
      setError('Enter a public GitHub repository URL to inspect.');
      return;
    }
    if (!isSafeHttpsUrl(trimmedRepo)) {
      setError('Use a valid HTTPS GitHub repository URL (https://github.com/owner/repo).');
      return;
    }
    if (trimmedLive && !isSafeHttpsUrl(trimmedLive)) {
      setError('Live demo URL must start with https://.');
      return;
    }

    setAnalyzing(true);
    try {
      const token = await getToken();
      const result = await apiRequest('/evidence/fast-track/preview', {
        token,
        method: 'POST',
        body: {
          githubRepoUrl: trimmedRepo,
          ...(trimmedLive ? { liveUrl: trimmedLive } : {}),
        },
      });
      setPreview(result);

      if (result?.repo?.repo) {
        const prettyName = result.repo.repo
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (char) => char.toUpperCase());
        setTitle((prev) => prev || prettyName);
      }
      if (result?.repo?.description) {
        setDescription((prev) => prev || result.repo.description);
      }
      if (Array.isArray(result?.matchedSkills) && result.matchedSkills.length > 0) {
        setSelectedSkills(
          result.matchedSkills
            .map((s) => s.skillName || s.skillId)
            .filter(Boolean)
            .slice(0, 10),
        );
      }
      setStep(2);
    } catch (requestError) {
      setError(requestError?.message || 'Unable to inspect that GitHub repository right now.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleVerifyAndCredit(event) {
    event.preventDefault();
    setError('');

    if (title.trim().length < 3) {
      setError('Provide a project title (at least 3 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setError('Summarize what this project does (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getToken();
      const skillIdLookup = new Map(
        (roadmapSkills || []).map((skill) => [
          String(skill.label || skill.name || skill).toLowerCase(),
          skill.id || skill.skillId || skill.label || skill,
        ]),
      );
      const linkedSkillIds = selectedSkills
        .map((label) => String(skillIdLookup.get(label.toLowerCase()) || label).trim())
        .filter((val) => val.length > 0 && val.length <= 80)
        .slice(0, 20);

      const response = await apiRequest('/evidence', {
        token,
        method: 'POST',
        body: {
          evidenceType: 'project_proof',
          sourceFlow: 'fast_track_project',
          title: title.trim(),
          description: description.trim(),
          roleContribution: roleContribution.trim(),
          githubRepoUrl: githubRepoUrl.trim(),
          ...(liveUrl.trim() ? { liveUrl: liveUrl.trim() } : {}),
          ...(linkedSkillIds.length > 0 ? { linkedSkillIds } : {}),
          applyFastTrack: true,
          idempotencyKey: makeEvidenceIdempotencyKey('ft'),
        },
      });

      setCreatedResult(response);
      setStep(4);
      if (onSuccess) {
        await onSuccess(response);
      }
    } catch (requestError) {
      setError(requestError?.message || 'Unable to save verified project evidence.');
    } finally {
      setSubmitting(false);
    }
  }

  const previewTier = preview?.verificationPreview?.tier || 'artifact_submitted';
  const tierMeta = getTierMeta(previewTier);
  const creditedPreviewNodes = preview?.fastTrackEligibility?.creditedNodes || [];
  const skippedReasons = preview?.fastTrackEligibility?.skippedReasons || [];
  const matchedSkills = preview?.matchedSkills || [];
  const signals = preview?.verificationPreview?.signals || [];

  const inputClass =
    'h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';
  const textareaClass =
    'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';
  const secondaryButtonClass =
    'inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

  return (
    <ResponsiveDrawer
      open={open}
      onClose={onClose}
      kicker="Evidence Fast-Track · Stages 1–4"
      title="Fast-Track a GitHub Project"
      description="Inspect a public repository to verify real engineering proof and credit up to 6 matched skill nodes."
      maxWidthClass="max-w-xl"
    >
      {/* Step Indicator */}
      {step < 4 ? (
        <div className="mb-4 grid grid-cols-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
          {[
            { id: 1, label: '1. Repository URL' },
            { id: 2, label: '2. Inspection Signals' },
            { id: 3, label: '3. Confirm & Credit' },
          ].map((item) => (
            <div
              key={item.id}
              className={`font-medium ${
                step === item.id
                  ? 'font-semibold text-[var(--color-primary)]'
                  : step > item.id
                    ? 'text-[var(--success)]'
                    : 'text-[var(--text-muted)]'
              }`}
            >
              {step > item.id ? '✓ ' : ''}
              {item.label}
            </div>
          ))}
        </div>
      ) : null}

      <div className="space-y-4">
        {error ? (
          <div
            className="mb-4 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {/* STEP 1: Repository & Live URL */}
        {step === 1 ? (
          <form id="fast-track-step-1" onSubmit={handleAnalyze} className="space-y-4">
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-semibold text-[var(--text-primary)]">How Fast-Track works:</strong>{' '}
              TalentBridge checks public GitHub metadata (commits, README, languages, and dependencies). Projects that reach{' '}
              <strong className="font-semibold text-[var(--success)]">System Verified</strong> can credit up to{' '}
              <strong className="font-semibold text-[var(--text-primary)]">6 skill/technology nodes across Stages 1–4</strong>. Capstone projects and interview milestones are never skipped.
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ftGithubRepoUrl" className="block text-xs font-semibold text-[var(--text-primary)]">
                Public GitHub repository URL <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                ref={inputRef}
                id="ftGithubRepoUrl"
                type="url"
                required
                value={githubRepoUrl}
                onChange={(event) => setGithubRepoUrl(event.target.value)}
                placeholder="https://github.com/username/project-name"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ftLiveUrl" className="block text-xs font-semibold text-[var(--text-primary)]">
                Live deployment URL <span className="font-normal text-[var(--text-muted)]">(optional, adds +5% Portfolio Readiness)</span>
              </label>
              <input
                id="ftLiveUrl"
                type="url"
                value={liveUrl}
                onChange={(event) => setLiveUrl(event.target.value)}
                placeholder="https://your-project.vercel.app"
                className={inputClass}
              />
            </div>

            {!profileGithubUsername ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                <span>
                  Tip: Add your GitHub username in Profile to corroborate commit authorship automatically.
                </span>
                <Link
                  to="/profile"
                  onClick={onClose}
                  className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
                >
                  Set username →
                </Link>
              </div>
            ) : (
              <p className="mb-0 text-xs text-[var(--text-secondary)]">
                Authorship corroboration enabled for GitHub handle{' '}
                <strong className="font-mono text-[var(--text-primary)]">@{profileGithubUsername}</strong>.
              </p>
            )}
          </form>
        ) : null}

        {/* STEP 2: Inspection Signals & Eligible Fast-Track Nodes */}
        {step === 2 && preview ? (
          <div className="space-y-5">
            {/* Verification Result Summary */}
            <div className={`rounded-xl border bg-[var(--bg-surface)] p-4 ${tierMeta.borderClass}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[var(--text-secondary)]">Projected verification tier</div>
                  <div className={`mt-0.5 text-base font-bold ${tierMeta.textClass}`}>
                    {preview.verificationPreview?.tierLabel || tierMeta.label}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    {preview.verificationPreview?.score ?? 0}/100
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {preview.verificationPreview?.passesFastTrackGate
                      ? 'Eligible for Fast-Track'
                      : 'Saved as Evidence Submitted'}
                  </div>
                </div>
              </div>
              <div className="mt-3">
                <VerificationLadder currentTier={previewTier} compact />
              </div>
            </div>

            {/* Repository Metadata */}
            {preview.repo?.repo ? (
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {preview.repo.owner}/{preview.repo.repo}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    {preview.repo.commitCountChecked || 0} commits checked
                  </span>
                </div>
                {preview.repo.detectedLanguages?.length ? (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-muted)]">Stack:</span>
                    {preview.repo.detectedLanguages.map((lang) => (
                      <span key={lang} className="font-medium text-[var(--text-primary)]">
                        {lang}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 p-3.5 text-xs text-[var(--text-primary)]">
                {preview.repo?.error || 'Repository metadata could not be verified automatically. You can still submit this link as Evidence Submitted and re-verify later.'}
              </div>
            )}

            {/* Verification Rubric Signals */}
            {signals.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Deterministic inspection signals
                </h3>
                <ul className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                  {signals.map((sig) => (
                    <li key={sig.key} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`mt-0.5 font-mono font-bold ${
                            sig.passed ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                          }`}
                          aria-hidden="true"
                        >
                          {sig.passed ? '✓' : '○'}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)]">{sig.label}</div>
                          {sig.detail ? (
                            <div className="text-[11px] text-[var(--text-secondary)]">{sig.detail}</div>
                          ) : null}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {sig.points}/{sig.maxPoints}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Matched Canonical Skills */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                Detected role skills ({matchedSkills.length})
              </h3>
              {matchedSkills.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {matchedSkills.map((skill) => (
                    <span
                      key={skill.skillId}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <span>{skill.skillName}</span>
                      {skill.inRoleTrack ? (
                        <span className="text-[10px] font-semibold text-[var(--success)]">Role</span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mb-0 text-xs text-[var(--text-secondary)]">
                  No canonical role skills matched automatically from languages or package manifests.
                </p>
              )}
            </div>

            {/* Eligible Fast-Track Nodes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Roadmap nodes eligible for Fast-Track ({creditedPreviewNodes.length}/{preview.fastTrackEligibility?.cap ?? 6})
                </h3>
                <span className="text-[11px] text-[var(--text-muted)]">Stages 1–4 skill/tech nodes only</span>
              </div>

              {creditedPreviewNodes.length > 0 && preview.verificationPreview?.passesFastTrackGate ? (
                <ul className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10">
                  {creditedPreviewNodes.map((node) => (
                    <li key={node.nodeId} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[var(--text-primary)]">{node.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Stage {node.stageNumber} · Will upgrade to System Verified
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[var(--success)] whitespace-nowrap">
                        Fast-Track ✓
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-0 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
                  {!preview.roadmapInitialized
                    ? 'Initialize your roadmap to credit matching skill nodes automatically. This project will still be saved to your Evidence Ledger.'
                    : !preview.verificationPreview?.passesFastTrackGate
                      ? 'This repository did not yet meet the System Verified threshold (public repo, 3+ commits, README, and stack match). You can still save it as Evidence Submitted and re-verify after updating the repo.'
                      : 'All matching Stages 1–4 skill nodes are already verified, or no Stages 1–4 skill nodes matched this stack.'}
                </p>
              )}

              {skippedReasons.length > 0 ? (
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
                  <strong className="font-semibold text-[var(--text-primary)]">Protected milestones not skipped:</strong>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {skippedReasons.slice(0, 4).map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* STEP 3: Context & Role Contribution */}
        {step === 3 ? (
          <form id="fast-track-step-3" onSubmit={handleVerifyAndCredit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ftProjectTitle" className="block text-xs font-semibold text-[var(--text-primary)]">
                Project title <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                id="ftProjectTitle"
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g., Full-Stack Expense Tracker API & Dashboard"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ftProjectDescription" className="block text-xs font-semibold text-[var(--text-primary)]">
                What you built &amp; architecture summary <span className="text-[var(--danger)]">*</span>
              </label>
              <textarea
                id="ftProjectDescription"
                required
                rows={4}
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the problem solved, core stack, data modeling, and key engineering decisions…"
                className={textareaClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ftRoleContribution" className="block text-xs font-semibold text-[var(--text-primary)]">
                Your direct contribution <span className="font-normal text-[var(--text-muted)]">(recommended for team repos)</span>
              </label>
              <textarea
                id="ftRoleContribution"
                rows={3}
                maxLength={800}
                value={roleContribution}
                onChange={(event) => setRoleContribution(event.target.value)}
                placeholder="e.g., Sole developer — built the Express REST API, MongoDB schemas, JWT auth, and React UI."
                className={textareaClass}
              />
            </div>

            <SkillTagInput
              id="ftProjectSkills"
              label="Skills Demonstrated"
              value={selectedSkills}
              onChange={setSelectedSkills}
              roadmapSkills={roadmapSkills}
              helperText="Matched skills from your repository are pre-selected. Add or remove tags before verifying."
            />

            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-3 text-xs text-[var(--text-secondary)]">
              <strong className="font-semibold text-[var(--text-primary)]">Ready to persist:</strong>{' '}
              Saving will record this proof in your Evidence Ledger, recalculate Portfolio Readiness, update Skill Gap Engine readiness, and credit{' '}
              <strong className="font-mono text-[var(--text-primary)]">
                {preview?.verificationPreview?.passesFastTrackGate ? creditedPreviewNodes.length : 0}
              </strong>{' '}
              eligible roadmap node(s).
            </div>
          </form>
        ) : null}

        {/* STEP 4: Confirmation */}
        {step === 4 && createdResult?.item ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 p-5">
              <div className="text-xs font-semibold text-[var(--success)]">
                Proof recorded &amp; synced
              </div>
              <h3 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                {createdResult.item.title}
              </h3>
              <p className="mb-0 mt-1 text-xs text-[var(--text-secondary)]">
                Tier: <strong className="text-[var(--text-primary)]">{createdResult.item.verification?.tierLabel}</strong> ({createdResult.item.verification?.score}/100)
                {createdResult.portfolioReadiness
                  ? ` · Portfolio Readiness is now ${createdResult.portfolioReadiness.overallScore}% (${createdResult.portfolioReadiness.bandLabel}).`
                  : ''}
              </p>
            </div>

            {createdResult.item.fastTrack?.creditedNodes?.length > 0 ? (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                  Fast-tracked roadmap nodes ({createdResult.item.fastTrack.creditedNodes.length})
                </h4>
                <ul className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                  {createdResult.item.fastTrack.creditedNodes.map((node) => (
                    <li key={node.nodeId} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">{node.title}</span>
                      <Link
                        to={`/roadmap?node=${encodeURIComponent(node.nodeId)}`}
                        onClick={onClose}
                        className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
                      >
                        View node →
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Drawer Footer */}
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--border-color)] pt-4">
        {step === 1 ? (
          <>
            <button
              type="button"
              onClick={onClose}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="fast-track-step-1"
              disabled={analyzing || !githubRepoUrl.trim()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {analyzing ? 'Inspecting repository…' : 'Analyze Repository →'}
            </button>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <button
              type="button"
              onClick={() => setStep(1)}
              className={secondaryButtonClass}
            >
              ← Change URL
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Continue to Confirm →
            </button>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={secondaryButtonClass}
            >
              ← Back
            </button>
            <button
              type="submit"
              form="fast-track-step-3"
              disabled={submitting || title.trim().length < 3 || description.trim().length < 10}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Verifying & crediting…' : 'Verify & Credit Roadmap'}
            </button>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Link
              to="/roadmap"
              onClick={onClose}
              className={secondaryButtonClass}
            >
              Open Career Roadmap
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Done
            </button>
          </>
        ) : null}
      </div>
    </ResponsiveDrawer>
  );
}
