import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import ResponsiveDrawer from '../../../components/ResponsiveDrawer.jsx';
import SkillTagInput from '../../../components/ui/SkillTagInput.jsx';
import { apiRequest } from '../../../lib/api.js';
import {
  isSafeHttpsUrl,
  makeEvidenceIdempotencyKey,
  parseGitHubOwnerRepo,
} from './evidence-helpers.js';

const EVIDENCE_TYPE_TABS = [
  { id: 'github_repo', label: 'GitHub Repository' },
  { id: 'deployment_link', label: 'Live Deployment' },
  { id: 'artifact_link', label: 'Artifact Link' },
  { id: 'learning_note', label: 'Learning Note' },
];

function prettifyRepoName(repoName = '') {
  return String(repoName)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

export default function LogEvidenceDrawer({
  open,
  onClose,
  getToken,
  onSuccess,
  editingItem = null,
  prefill = null,
  roadmapNodes = [],
  roadmapSkills = [],
}) {
  const isEditMode = Boolean(editingItem?.id);

  const [evidenceType, setEvidenceType] = useState('github_repo');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [roleContribution, setRoleContribution] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState('');
  const [selectedSkills, setSelectedSkills] = useState([]);

  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillMessage, setAutoFillMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setEvidenceType('github_repo');
      setTitle('');
      setDescription('');
      setRoleContribution('');
      setReferenceUrl('');
      setLiveUrl('');
      setGithubRepoUrl('');
      setSelectedNodeId('');
      setSelectedSkills([]);
      setAutoFilling(false);
      setAutoFillMessage('');
      setError('');
      setSaving(false);
      return;
    }

    if (editingItem) {
      const normalizedType =
        editingItem.evidenceType === 'project_proof'
          ? 'github_repo'
          : EVIDENCE_TYPE_TABS.some((t) => t.id === editingItem.evidenceType)
            ? editingItem.evidenceType
            : 'artifact_link';
      setEvidenceType(normalizedType);
      setTitle(editingItem.title || '');
      setDescription(editingItem.description || '');
      setRoleContribution(editingItem.roleContribution || '');
      setGithubRepoUrl(editingItem.artifacts?.github?.repoUrl || '');
      setLiveUrl(editingItem.artifacts?.liveUrl || '');
      setReferenceUrl(editingItem.artifacts?.referenceUrl || '');
      setSelectedNodeId(editingItem.linkedNodes?.[0]?.nodeId || '');
      setSelectedSkills(
        (editingItem.linkedSkills || [])
          .map((skill) => (typeof skill === 'string' ? skill : skill?.skillName || skill?.name || skill?.skillId))
          .filter(Boolean),
      );
      setError('');
      setAutoFillMessage('');
      return;
    }

    if (prefill) {
      const normalizedType = EVIDENCE_TYPE_TABS.some((t) => t.id === prefill.prefillType)
        ? prefill.prefillType
        : 'github_repo';
      setEvidenceType(normalizedType);
      setTitle(prefill.prefillTitle || '');
      setDescription(prefill.prefillDescription || '');
      setSelectedNodeId(prefill.nodeId || '');
      setSelectedSkills(Array.isArray(prefill.skills) ? prefill.skills : []);
      setError('');
      setAutoFillMessage('');
    }
  }, [open, editingItem, prefill]);

  async function handleAutoFillFromGitHub() {
    setError('');
    setAutoFillMessage('');
    const parsed = parseGitHubOwnerRepo(githubRepoUrl);
    if (!parsed) {
      setError('Enter a valid public GitHub repository URL first (https://github.com/owner/repo).');
      return;
    }

    setAutoFilling(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('Repository not found or private. Check the URL or fill details manually.');
        }
        if (response.status === 403) {
          throw new Error('GitHub public API rate limit reached. You can still enter details manually.');
        }
        throw new Error('Unable to fetch repository metadata right now.');
      }

      const data = await response.json();
      const suggestedTitle = prettifyRepoName(data.name || parsed.repo);
      if (suggestedTitle) {
        setTitle((prev) => prev.trim() || suggestedTitle);
      }

      if (data.description) {
        setDescription((prev) => prev.trim() || String(data.description).trim());
      }

      if (data.homepage && isSafeHttpsUrl(data.homepage)) {
        setLiveUrl((prev) => prev.trim() || String(data.homepage).trim());
      }

      const detectedSkills = [];
      if (data.language) detectedSkills.push(String(data.language).trim());
      if (Array.isArray(data.topics)) {
        for (const topic of data.topics.slice(0, 5)) {
          const pretty = String(topic || '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
            .trim();
          if (pretty) detectedSkills.push(pretty);
        }
      }

      if (detectedSkills.length > 0) {
        setSelectedSkills((prev) => {
          const existingKeys = new Set(prev.map((s) => s.toLowerCase()));
          const merged = [...prev];
          for (const skill of detectedSkills) {
            if (!existingKeys.has(skill.toLowerCase()) && merged.length < 12) {
              existingKeys.add(skill.toLowerCase());
              merged.push(skill);
            }
          }
          return merged;
        });
      }

      setAutoFillMessage(
        `Auto-filled from ${parsed.owner}/${parsed.repo}${data.language ? ` (${data.language})` : ''}.`,
      );
    } catch (fetchError) {
      if (fetchError?.name === 'AbortError') {
        setError('GitHub lookup timed out. You can fill in the fields manually.');
      } else {
        setError(fetchError?.message || 'Unable to fetch GitHub metadata.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setAutoFilling(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (title.trim().length < 3) {
      setError('Provide a title (at least 3 characters).');
      return;
    }
    if (description.trim().length < 10) {
      setError('Describe what this proof demonstrates (at least 10 characters).');
      return;
    }

    if (evidenceType === 'github_repo' && !isSafeHttpsUrl(githubRepoUrl)) {
      setError('Provide a valid public HTTPS GitHub repository URL.');
      return;
    }
    if (evidenceType === 'deployment_link' && !isSafeHttpsUrl(liveUrl)) {
      setError('Provide a valid public HTTPS deployment URL.');
      return;
    }
    if (evidenceType === 'artifact_link' && !isSafeHttpsUrl(referenceUrl)) {
      setError('Provide a valid public HTTPS artifact URL.');
      return;
    }
    if (liveUrl.trim() && !isSafeHttpsUrl(liveUrl)) {
      setError('Live demo URL must start with https://.');
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();

      // Map selected skills to canonical IDs when known, or trimmed strings accepted by backend Zod
      const roadmapSkillLookup = new Map(
        (roadmapSkills || []).map((skill) => [
          String(skill.label || skill.name || skill).toLowerCase(),
          skill.id || skill.skillId || skill.label || skill,
        ]),
      );
      const linkedSkillIds = selectedSkills
        .map((label) => String(roadmapSkillLookup.get(label.toLowerCase()) || label).trim())
        .filter((val) => val.length > 0 && val.length <= 80)
        .slice(0, 20);

      if (isEditMode) {
        const patchBody = {
          title: title.trim(),
          description: description.trim(),
          roleContribution: roleContribution.trim(),
          ...(githubRepoUrl.trim() ? { githubRepoUrl: githubRepoUrl.trim() } : {}),
          ...(liveUrl.trim() ? { liveUrl: liveUrl.trim() } : {}),
          ...(referenceUrl.trim() ? { referenceUrl: referenceUrl.trim() } : {}),
          ...(linkedSkillIds.length > 0 ? { linkedSkillIds } : {}),
        };

        const response = await apiRequest(`/evidence/${encodeURIComponent(editingItem.id)}`, {
          token,
          method: 'PATCH',
          body: patchBody,
        });

        if (onSuccess) {
          await onSuccess(response, { isEdit: true });
        }
        onClose();
        return;
      }

      const body = {
        evidenceType,
        sourceFlow: 'evidence_ledger',
        title: title.trim(),
        description: description.trim(),
        ...(roleContribution.trim() ? { roleContribution: roleContribution.trim() } : {}),
        ...(selectedNodeId ? { linkedNodeIds: [selectedNodeId] } : {}),
        ...(linkedSkillIds.length > 0 ? { linkedSkillIds } : {}),
        idempotencyKey: makeEvidenceIdempotencyKey('log'),
      };

      if (evidenceType === 'github_repo') {
        body.githubRepoUrl = githubRepoUrl.trim();
        if (liveUrl.trim()) body.liveUrl = liveUrl.trim();
      } else if (evidenceType === 'deployment_link') {
        body.liveUrl = liveUrl.trim();
      } else if (evidenceType === 'artifact_link') {
        body.referenceUrl = referenceUrl.trim();
        if (liveUrl.trim()) body.liveUrl = liveUrl.trim();
      } else if (liveUrl.trim()) {
        body.liveUrl = liveUrl.trim();
      }

      const response = await apiRequest('/evidence', {
        token,
        method: 'POST',
        body,
      });

      if (onSuccess) {
        await onSuccess(response, { isEdit: false });
      }
      onClose();
    } catch (requestError) {
      setError(requestError?.message || 'Unable to save proof right now.');
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

  const canAutoFill = Boolean(parseGitHubOwnerRepo(githubRepoUrl)) && !autoFilling;

  return (
    <ResponsiveDrawer
      open={open}
      onClose={onClose}
      kicker={isEditMode ? 'Edit Proof Artifact' : 'Evidence Ledger'}
      title={isEditMode ? 'Edit Proof Details' : 'Log Proof Artifact'}
      description={
        isEditMode
          ? 'Update your proof title, links, architecture summary, or demonstrated skills.'
          : 'Record a verified repository, live deployment, or technical artifact in your Evidence Ledger.'
      }
      maxWidthClass="max-w-lg"
    >
      <form id="log-evidence-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div
            className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {autoFillMessage ? (
          <div
            className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-3.5 py-2 text-xs font-medium text-[var(--success)]"
            role="status"
          >
            ✓ {autoFillMessage}
          </div>
        ) : null}

        {!isEditMode ? (
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Proof format
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[var(--bg-elevated)] p-1">
              {EVIDENCE_TYPE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setEvidenceType(tab.id);
                    setError('');
                  }}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    evidenceType === tab.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* GitHub URL + 1-Click Auto-fill from GitHub */}
        {evidenceType === 'github_repo' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="logEvidenceGithub"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Public GitHub Repository URL <span className="text-[var(--danger)]">*</span>
              </label>
              <button
                type="button"
                disabled={!canAutoFill}
                onClick={handleAutoFillFromGitHub}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {autoFilling ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3 text-[var(--color-primary)]" aria-hidden="true" />
                )}
                <span>{autoFilling ? 'Fetching…' : 'Auto-fill from GitHub'}</span>
              </button>
            </div>
            <input
              id="logEvidenceGithub"
              type="url"
              required
              value={githubRepoUrl}
              onChange={(event) => setGithubRepoUrl(event.target.value)}
              placeholder="https://github.com/username/repo"
              className={inputClass}
            />
          </div>
        ) : null}

        {evidenceType === 'artifact_link' ? (
          <div className="space-y-1.5">
            <label
              htmlFor="logEvidenceRefUrl"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Public HTTPS Artifact URL <span className="text-[var(--danger)]">*</span>
            </label>
            <input
              id="logEvidenceRefUrl"
              type="url"
              required
              value={referenceUrl}
              onChange={(event) => setReferenceUrl(event.target.value)}
              placeholder="https://..."
              className={inputClass}
            />
          </div>
        ) : null}

        {/* Live Demo URL (Required for deployment_link, Optional for all others) */}
        <div className="space-y-1.5">
          <label
            htmlFor="logEvidenceLiveUrl"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Live Demo URL{' '}
            {evidenceType === 'deployment_link' ? (
              <span className="text-[var(--danger)]">*</span>
            ) : (
              <span className="font-normal text-[var(--text-secondary)]">(Optional)</span>
            )}
          </label>
          <input
            id="logEvidenceLiveUrl"
            type="url"
            required={evidenceType === 'deployment_link'}
            value={liveUrl}
            onChange={(event) => setLiveUrl(event.target.value)}
            placeholder="https://your-live-app.vercel.app"
            className={inputClass}
          />
        </div>

        {/* Title */}
        <div className="space-y-1.5">
          <label
            htmlFor="logEvidenceTitle"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Proof Title <span className="text-[var(--danger)]">*</span>
          </label>
          <input
            id="logEvidenceTitle"
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g., Multi-Tenant REST API with Rate Limiting"
            className={inputClass}
          />
        </div>

        {/* Link to Roadmap Milestone Dropdown */}
        {!isEditMode && roadmapNodes.length > 0 ? (
          <div className="space-y-1.5">
            <label
              htmlFor="logEvidenceMilestone"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Link to Roadmap Milestone{' '}
              <span className="font-normal text-[var(--text-secondary)]">(Optional)</span>
            </label>
            <select
              id="logEvidenceMilestone"
              value={selectedNodeId}
              onChange={(event) => setSelectedNodeId(event.target.value)}
              className={inputClass}
            >
              <option value="">Auto-match from repository stack</option>
              {roadmapNodes.map((node) => (
                <option key={node.nodeId} value={node.nodeId}>
                  {node.stageNumber ? `Phase ${node.stageNumber} · ` : ''}
                  {node.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Multi-Select Skill Tag Input (Replaces comma-separated text input) */}
        <SkillTagInput
          id="logEvidenceSkills"
          label="Skills Demonstrated"
          value={selectedSkills}
          onChange={setSelectedSkills}
          roadmapSkills={roadmapSkills}
          helperText="Select from your active roadmap skills or press Enter to add custom technologies."
        />

        {/* Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="logEvidenceDesc"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Technical Summary <span className="text-[var(--danger)]">*</span>
          </label>
          <textarea
            id="logEvidenceDesc"
            required
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Summarize what you built, architecture decisions, and measurable engineering outcomes…"
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
          />
        </div>

        {/* Footer: Strict Neutral Outline Cancel + Single Primary CTA */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || title.trim().length < 3 || description.trim().length < 10}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving
              ? 'Saving…'
              : isEditMode
                ? 'Save Changes'
                : 'Save to Evidence Ledger'}
          </button>
        </div>
      </form>
    </ResponsiveDrawer>
  );
}
