import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import { InlineError, PageLoader } from '../../components/Feedback.jsx';
import { ApiError, apiRequest } from '../../lib/api.js';
import './ProjectsPage.css';

const STATUS_OPTIONS = ['all', 'draft', 'published', 'archived'];
const VISIBILITY_OPTIONS = ['private', 'workspace', 'portfolio'];

const TRANSITION_TARGETS = {
  draft: ['published', 'archived'],
  published: ['draft', 'archived'],
  archived: ['draft'],
};

const READINESS_LABELS = {
  title: 'Project title is required',
  description: 'Project description is required',
  httpsProjectUrl: 'At least one valid HTTPS project URL (repo, live, demo, or doc) is required',
  canonicalSkillIds: 'Referenced canonical skills must be published catalog skills',
  targetRoleIds: 'Referenced target roles must be published catalog roles',
  linkedRoadmapNodes: 'Linked roadmap nodes must belong to an owned roadmap and pinned definition',
};

function splitCsv(raw) {
  return String(raw || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseRoadmapLinksInput(rawText) {
  const lines = String(rawText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line) => {
    const parts = line.split(':').map((part) => part.trim());
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      throw new Error(`Invalid roadmap link "${line}". Use roadmapId:roadmapVersionId:nodeId`);
    }
    return {
      roadmapId: parts[0],
      roadmapVersionId: parts[1],
      nodeId: parts[2].toUpperCase(),
    };
  });
}

function formatRoadmapLinksInput(links) {
  if (!Array.isArray(links) || !links.length) return '';
  return links
    .map((item) => `${item.roadmapId}:${item.roadmapVersionId}:${item.nodeId}`)
    .join('\n');
}

function createEmptyDraftForm() {
  return {
    title: '',
    slug: '',
    tagline: '',
    description: '',
    problemStatement: '',
    architectureNotes: '',
    roleInProject: '',
    contributionsCsv: '',
    techStackCsv: '',
    canonicalSkillIdsCsv: '',
    targetRoleIdsCsv: '',
    repoUrl: '',
    liveUrl: '',
    demoVideoUrl: '',
    docUrl: '',
    linkedRoadmapNodesText: '',
    startDate: '',
    endDate: '',
    isOngoing: false,
    visibility: 'private',
  };
}

function buildEditFormFromProject(project) {
  return {
    title: project.title || '',
    slug: project.slug || '',
    tagline: project.tagline || '',
    description: project.description || '',
    problemStatement: project.problemStatement || '',
    architectureNotes: project.architectureNotes || '',
    roleInProject: project.roleInProject || '',
    contributionsCsv: (project.contributions || []).join(', '),
    techStackCsv: (project.techStack || []).join(', '),
    canonicalSkillIdsCsv: (project.canonicalSkillIds || []).join(', '),
    targetRoleIdsCsv: (project.targetRoleIds || []).join(', '),
    repoUrl: project.repoUrl || '',
    liveUrl: project.liveUrl || '',
    demoVideoUrl: project.demoVideoUrl || '',
    docUrl: project.docUrl || '',
    linkedRoadmapNodesText: formatRoadmapLinksInput(project.linkedRoadmapNodes),
    startDate: project.startDate || '',
    endDate: project.endDate || '',
    isOngoing: Boolean(project.isOngoing),
    visibility: project.visibility || 'private',
    expectedRecordVersion: project.recordVersion ?? 0,
  };
}

function buildPayloadFromForm(formState, includeVersion = false) {
  const payload = {
    title: formState.title,
    tagline: formState.tagline,
    description: formState.description,
    problemStatement: formState.problemStatement,
    architectureNotes: formState.architectureNotes,
    roleInProject: formState.roleInProject,
    contributions: splitCsv(formState.contributionsCsv),
    techStack: splitCsv(formState.techStackCsv),
    canonicalSkillIds: splitCsv(formState.canonicalSkillIdsCsv),
    targetRoleIds: splitCsv(formState.targetRoleIdsCsv),
    repoUrl: formState.repoUrl.trim() ? formState.repoUrl.trim() : null,
    liveUrl: formState.liveUrl.trim() ? formState.liveUrl.trim() : null,
    demoVideoUrl: formState.demoVideoUrl.trim() ? formState.demoVideoUrl.trim() : null,
    docUrl: formState.docUrl.trim() ? formState.docUrl.trim() : null,
    linkedRoadmapNodes: parseRoadmapLinksInput(formState.linkedRoadmapNodesText),
    startDate: formState.startDate,
    endDate: formState.endDate,
    isOngoing: Boolean(formState.isOngoing),
    visibility: formState.visibility,
  };

  if (formState.slug && formState.slug.trim()) {
    payload.slug = formState.slug.trim();
  }

  if (includeVersion) {
    payload.expectedRecordVersion = Number(formState.expectedRecordVersion);
  }

  return payload;
}

function ProjectFormFields({ state, onChange, disabled }) {
  const setField = (key, value) => onChange((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="tb-projects-form-grid">
      <label>
        <span>Title</span>
        <input
          type="text"
          value={state.title}
          disabled={disabled}
          onChange={(e) => setField('title', e.target.value)}
          required
        />
      </label>

      <label>
        <span>Slug (optional)</span>
        <input
          type="text"
          value={state.slug}
          disabled={disabled}
          onChange={(e) => setField('slug', e.target.value)}
          placeholder="auto-generated if blank"
        />
      </label>

      <label>
        <span>Tagline</span>
        <input
          type="text"
          value={state.tagline}
          disabled={disabled}
          onChange={(e) => setField('tagline', e.target.value)}
        />
      </label>

      <label>
        <span>Visibility</span>
        <select
          value={state.visibility}
          disabled={disabled}
          onChange={(e) => setField('visibility', e.target.value)}
        >
          {VISIBILITY_OPTIONS.map((vis) => (
            <option key={vis} value={vis}>{vis}</option>
          ))}
        </select>
      </label>

      <label className="tb-projects-span-2">
        <span>Description</span>
        <textarea
          rows={3}
          value={state.description}
          disabled={disabled}
          onChange={(e) => setField('description', e.target.value)}
          required
        />
      </label>

      <label className="tb-projects-span-2">
        <span>Problem statement</span>
        <textarea
          rows={2}
          value={state.problemStatement}
          disabled={disabled}
          onChange={(e) => setField('problemStatement', e.target.value)}
        />
      </label>

      <label className="tb-projects-span-2">
        <span>Architecture notes</span>
        <textarea
          rows={2}
          value={state.architectureNotes}
          disabled={disabled}
          onChange={(e) => setField('architectureNotes', e.target.value)}
        />
      </label>

      <label>
        <span>Role in project</span>
        <input
          type="text"
          value={state.roleInProject}
          disabled={disabled}
          onChange={(e) => setField('roleInProject', e.target.value)}
        />
      </label>

      <label>
        <span>Tech stack (comma-separated)</span>
        <input
          type="text"
          value={state.techStackCsv}
          disabled={disabled}
          onChange={(e) => setField('techStackCsv', e.target.value)}
          placeholder="React, Node.js, MongoDB"
        />
      </label>

      <label className="tb-projects-span-2">
        <span>Contributions (comma-separated)</span>
        <input
          type="text"
          value={state.contributionsCsv}
          disabled={disabled}
          onChange={(e) => setField('contributionsCsv', e.target.value)}
        />
      </label>

      <label>
        <span>Canonical skill IDs (comma-separated)</span>
        <input
          type="text"
          value={state.canonicalSkillIdsCsv}
          disabled={disabled}
          onChange={(e) => setField('canonicalSkillIdsCsv', e.target.value)}
        />
      </label>

      <label>
        <span>Target role IDs (comma-separated)</span>
        <input
          type="text"
          value={state.targetRoleIdsCsv}
          disabled={disabled}
          onChange={(e) => setField('targetRoleIdsCsv', e.target.value)}
        />
      </label>

      <label>
        <span>Repository URL (HTTPS for publish)</span>
        <input
          type="url"
          value={state.repoUrl}
          disabled={disabled}
          onChange={(e) => setField('repoUrl', e.target.value)}
          placeholder="https://github.com/..."
        />
      </label>

      <label>
        <span>Live URL</span>
        <input
          type="url"
          value={state.liveUrl}
          disabled={disabled}
          onChange={(e) => setField('liveUrl', e.target.value)}
          placeholder="https://..."
        />
      </label>

      <label>
        <span>Demo video URL</span>
        <input
          type="url"
          value={state.demoVideoUrl}
          disabled={disabled}
          onChange={(e) => setField('demoVideoUrl', e.target.value)}
        />
      </label>

      <label>
        <span>Documentation URL</span>
        <input
          type="url"
          value={state.docUrl}
          disabled={disabled}
          onChange={(e) => setField('docUrl', e.target.value)}
        />
      </label>

      <label>
        <span>Start date</span>
        <input
          type="text"
          value={state.startDate}
          disabled={disabled}
          onChange={(e) => setField('startDate', e.target.value)}
          placeholder="2026-01"
        />
      </label>

      <label>
        <span>End date</span>
        <input
          type="text"
          value={state.endDate}
          disabled={disabled || state.isOngoing}
          onChange={(e) => setField('endDate', e.target.value)}
          placeholder="2026-05"
        />
      </label>

      <label className="tb-projects-checkbox">
        <input
          type="checkbox"
          checked={Boolean(state.isOngoing)}
          disabled={disabled}
          onChange={(e) => setField('isOngoing', e.target.checked)}
        />
        <span>Ongoing project</span>
      </label>

      <label className="tb-projects-span-2">
        <span>Linked roadmap nodes (one per line: roadmapId:roadmapVersionId:nodeId)</span>
        <textarea
          rows={2}
          value={state.linkedRoadmapNodesText}
          disabled={disabled}
          onChange={(e) => setField('linkedRoadmapNodesText', e.target.value)}
          placeholder="65f...1:65f...2:N1"
        />
      </label>
    </div>
  );
}

export default function ProjectsPage() {
  const { getToken } = useAuth();

  const [projects, setProjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [createForm, setCreateForm] = useState(createEmptyDraftForm);

  const [statusFilter, setStatusFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [missingRequirements, setMissingRequirements] = useState([]);
  const [busyAction, setBusyAction] = useState('');

  const loadProjects = useCallback(async (signal) => {
    setLoading(true);
    setPageError('');
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);
      if (visibilityFilter) params.set('visibility', visibilityFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const qs = params.toString();
      const data = await apiRequest(`/projects${qs ? `?${qs}` : ''}`, {
        token,
        signal,
      });
      const items = Array.isArray(data?.items) ? data.items : [];
      setProjects(items);
      setSelectedId((prev) => {
        if (prev && items.some((item) => item.id === prev)) return prev;
        return items[0]?.id || null;
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setPageError(err?.message || 'Could not load projects.');
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, statusFilter, visibilityFilter, searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    loadProjects(controller.signal);
    return () => controller.abort();
  }, [loadProjects]);

  const selectedProject = useMemo(
    () => projects.find((item) => item.id === selectedId) || null,
    [projects, selectedId],
  );

  useEffect(() => {
    if (selectedProject) {
      setEditForm(buildEditFormFromProject(selectedProject));
      setMissingRequirements([]);
    } else {
      setEditForm(null);
    }
  }, [selectedProject]);

  async function refreshSingleProject(projectId) {
    const token = await getToken();
    const data = await apiRequest(`/projects/${encodeURIComponent(projectId)}`, { token });
    const fresh = data?.project;
    if (fresh) {
      setProjects((prev) => prev.map((item) => (item.id === fresh.id ? fresh : item)));
      setEditForm(buildEditFormFromProject(fresh));
    }
    return fresh;
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    setFeedback(null);
    setMissingRequirements([]);
    setBusyAction('create');
    try {
      const payload = buildPayloadFromForm(createForm, false);
      const token = await getToken();
      const data = await apiRequest('/projects', {
        token,
        method: 'POST',
        body: payload,
      });
      const created = data?.project;
      setCreateForm(createEmptyDraftForm());
      setFeedback({ type: 'success', message: `Created draft project "${created?.title || 'Project'}".` });
      await loadProjects();
      if (created?.id) setSelectedId(created.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        code: err?.code,
        message: err?.message || 'Failed to create project.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleUpdateSubmit(event) {
    event.preventDefault();
    if (!selectedProject || !editForm) return;
    setFeedback(null);
    setMissingRequirements([]);
    setBusyAction('update');
    try {
      const payload = buildPayloadFromForm(editForm, true);
      const token = await getToken();
      const data = await apiRequest(`/projects/${encodeURIComponent(selectedProject.id)}`, {
        token,
        method: 'PATCH',
        body: payload,
      });
      const updated = data?.project;
      if (updated) {
        setProjects((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setEditForm(buildEditFormFromProject(updated));
      }
      setFeedback({
        type: 'success',
        message: `Saved changes (recordVersion ${updated?.recordVersion}).`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PROJECT_VERSION_CONFLICT') {
        setFeedback({
          type: 'conflict',
          code: err.code,
          message: `${err.message} Reload the latest version before saving again.`,
        });
      } else if (err instanceof ApiError && err.code === 'PROJECT_ARCHIVED_READ_ONLY') {
        setFeedback({
          type: 'error',
          code: err.code,
          message: err.message,
        });
        await refreshSingleProject(selectedProject.id).catch(() => {});
      } else {
        setFeedback({
          type: 'error',
          code: err?.code,
          message: err?.message || 'Failed to update project.',
        });
      }
    } finally {
      setBusyAction('');
    }
  }

  async function handleStatusTransition(nextStatus) {
    if (!selectedProject) return;
    setFeedback(null);
    setMissingRequirements([]);
    setBusyAction(`status:${nextStatus}`);
    try {
      const token = await getToken();
      const data = await apiRequest(`/projects/${encodeURIComponent(selectedProject.id)}/status`, {
        token,
        method: 'POST',
        body: {
          status: nextStatus,
          expectedRecordVersion: selectedProject.recordVersion ?? 0,
        },
      });
      const updated = data?.project;
      if (updated) {
        setProjects((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setEditForm(buildEditFormFromProject(updated));
      }
      setFeedback({
        type: 'success',
        message: `Transitioned project to "${updated?.status || nextStatus}".`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PROJECT_NOT_READY_TO_PUBLISH') {
        setFeedback({
          type: 'error',
          code: err.code,
          message: err.message,
        });
      } else {
        setFeedback({
          type: err instanceof ApiError && err.code === 'PROJECT_VERSION_CONFLICT' ? 'conflict' : 'error',
          code: err?.code,
          message: err?.message || 'Status transition failed.',
        });
      }
    } finally {
      setBusyAction('');
    }
  }

  if (loading && !projects.length) {
    return <PageLoader label="Loading projects workspace" />;
  }

  const isArchived = selectedProject?.status === 'archived';
  const allowedNextStatuses = selectedProject ? (TRANSITION_TARGETS[selectedProject.status] || []) : [];

  return (
    <div className="tb-projects-page">
      <header className="tb-projects-header">
        <div>
          <span className="tb-projects-eyebrow">OWNER WORKSPACE</span>
          <h1>Projects</h1>
          <p>Manage draft, published, and archived projects with versioned updates and readiness checks.</p>
        </div>
        <button
          type="button"
          className="tb-projects-btn"
          onClick={() => loadProjects()}
          disabled={Boolean(busyAction)}
        >
          Refresh list
        </button>
      </header>

      {pageError ? <InlineError message={pageError} onRetry={() => loadProjects()} /> : null}

      {feedback ? (
        <div className={`tb-projects-banner tb-projects-banner-${feedback.type}`} role="alert">
          <div>
            {feedback.code ? <strong>[{feedback.code}] </strong> : null}
            <span>{feedback.message}</span>
          </div>
          {feedback.type === 'conflict' && selectedProject ? (
            <button
              type="button"
              className="tb-projects-btn tb-projects-btn-small"
              onClick={() => refreshSingleProject(selectedProject.id)}
            >
              Reload latest version
            </button>
          ) : null}
        </div>
      ) : null}

      {missingRequirements.length > 0 ? (
        <section className="tb-projects-readiness-box" aria-label="Publication missing requirements">
          <h2>Publication readiness requirements</h2>
          <ul>
            {missingRequirements.map((reqKey) => (
              <li key={reqKey}>
                <strong>{reqKey}</strong>: {READINESS_LABELS[reqKey] || reqKey}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="tb-projects-layout">
        <aside className="tb-projects-list-panel">
          <div className="tb-projects-filters">
            <label>
              <span>Status</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>

            <label>
              <span>Visibility</span>
              <select value={visibilityFilter} onChange={(e) => setVisibilityFilter(e.target.value)}>
                <option value="">all</option>
                {VISIBILITY_OPTIONS.map((vis) => (
                  <option key={vis} value={vis}>{vis}</option>
                ))}
              </select>
            </label>

            <label className="tb-projects-span-2">
              <span>Search</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Title, tagline, description, or stack"
              />
            </label>
          </div>

          {!projects.length ? (
            <p className="tb-projects-empty">No projects match the active filter.</p>
          ) : (
            <ul className="tb-projects-cards">
              {projects.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`tb-projects-card${item.id === selectedId ? ' active' : ''}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <div className="tb-projects-card-top">
                      <strong>{item.title}</strong>
                      <span className={`tb-projects-pill tb-status-${item.status}`}>{item.status}</span>
                    </div>
                    <div className="tb-projects-card-meta">
                      <span>visibility: {item.visibility}</span>
                      <span>v{item.recordVersion ?? 0}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="tb-projects-detail-panel">
          {selectedProject && editForm ? (
            <div className="tb-projects-editor">
              <div className="tb-projects-editor-head">
                <div>
                  <h2>{selectedProject.title}</h2>
                  <p className="tb-projects-meta-line">
                    Slug: <code>{selectedProject.slug}</code> · Status: <strong>{selectedProject.status}</strong> ·
                    Visibility: <strong>{selectedProject.visibility}</strong> · Version: <strong>{selectedProject.recordVersion ?? 0}</strong>
                  </p>
                  {selectedProject.publishedAt ? (
                    <p className="tb-projects-meta-line">Published at: {selectedProject.publishedAt}</p>
                  ) : null}
                  {selectedProject.archivedAt ? (
                    <p className="tb-projects-meta-line">Archived at: {selectedProject.archivedAt}</p>
                  ) : null}
                </div>

                <div className="tb-projects-actions">
                  {allowedNextStatuses.map((targetStatus) => (
                    <button
                      key={targetStatus}
                      type="button"
                      className="tb-projects-btn"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleStatusTransition(targetStatus)}
                    >
                      Move to {targetStatus}
                    </button>
                  ))}
                </div>
              </div>

              {isArchived ? (
                <div className="tb-projects-lock-note">
                  This project is archived and read-only. Transition it to <strong>draft</strong> before editing fields.
                </div>
              ) : null}

              <form onSubmit={handleUpdateSubmit}>
                <ProjectFormFields
                  state={editForm}
                  onChange={setEditForm}
                  disabled={isArchived || Boolean(busyAction)}
                />
                <div className="tb-projects-form-footer">
                  <button
                    type="submit"
                    className="tb-projects-btn tb-projects-btn-primary"
                    disabled={isArchived || Boolean(busyAction)}
                  >
                    {busyAction === 'update' ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <p className="tb-projects-empty">Select a project from the list or create a new draft below.</p>
          )}

          <form className="tb-projects-create-form" onSubmit={handleCreateSubmit}>
            <h2>Create new draft project</h2>
            <ProjectFormFields
              state={createForm}
              onChange={setCreateForm}
              disabled={Boolean(busyAction)}
            />
            <div className="tb-projects-form-footer">
              <button
                type="submit"
                className="tb-projects-btn tb-projects-btn-primary"
                disabled={Boolean(busyAction)}
              >
                {busyAction === 'create' ? 'Creating draft...' : 'Create draft project'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}