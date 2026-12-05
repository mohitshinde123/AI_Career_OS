import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { InlineError, PageLoader } from '../../components/Feedback.jsx';
import { apiRequest, deleteResume } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';

const TEMPLATE_LABELS = {
  'classic-ats': 'Classic ATS',
  'modern-engineering': 'Modern Engineering',
  'executive-minimal': 'Executive Minimal',
  'compact-tech': 'Compact Tech',
  'graduate-fresher': 'Graduate / Fresher',
  'accent-sidebar-top': 'Accent Top Banner',
};

function formatDate(value) {
  if (!value) return 'Not saved yet';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not saved yet';
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
  }).format(date);
}

function DeleteConfirmationModal({
  title,
  busy,
  onCancel,
  onConfirm,
}) {
  return (
    <div
      className="tb-resume-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <section
        className="tb-resume-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-delete-title"
      >
        <header>
          <h2 id="resume-delete-title">
            Delete resume permanently?
          </h2>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
          >
            ×
          </button>
        </header>

        <p className="tb-resume-modal-intro">
          Permanently delete this resume and all saved versions? This
          cannot be undone.
        </p>

        <p className="tb-resume-modal-intro">
          <strong>{title}</strong>
        </p>

        <div className="tb-resume-modal-actions">
          <button
            type="button"
            className="tb-resume-secondary-button"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>

          <button
            type="button"
            className="tb-resume-primary-button danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      </section>
    </div>
  );
}

function ArchiveConfirmationModal({
  title,
  busy,
  onCancel,
  onConfirm,
}) {
  return (
    <div
      className="tb-resume-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <section
        className="tb-resume-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-archive-title"
      >
        <header>
          <h2 id="resume-archive-title">Archive resume?</h2>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
          >
            ×
          </button>
        </header>

        <p className="tb-resume-modal-intro">
          Archive this resume? Its version history will be preserved and you can
          still view it under Archived resumes.
        </p>

        <p className="tb-resume-modal-intro">
          <strong>{title}</strong>
        </p>

        <div className="tb-resume-modal-actions">
          <button
            type="button"
            className="tb-resume-secondary-button"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>

          <button
            type="button"
            className="tb-resume-primary-button"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Archiving…' : 'Archive resume'}
          </button>
        </div>
      </section>
    </div>
  );
}

function RenameResumeModal({
  title,
  onTitleChange,
  error,
  busy,
  onCancel,
  onSubmit,
}) {
  return (
    <div
      className="tb-resume-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <section
        className="tb-resume-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-rename-title"
      >
        <header>
          <h2 id="resume-rename-title">Rename resume</h2>

          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
          >
            ×
          </button>
        </header>

        <form onSubmit={onSubmit}>
          <label
            className="tb-resume-modal-intro"
            htmlFor="resume-rename-input"
          >
            Resume name
          </label>

          <input
            id="resume-rename-input"
            className="tb-resume-rename-input"
            type="text"
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            maxLength={120}
            autoFocus
            required
            aria-invalid={Boolean(error)}
            aria-describedby={
              error ? 'resume-rename-error' : undefined
            }
          />

          {error ? (
            <div
              className="tb-resume-alert error"
              id="resume-rename-error"
              role="alert"
              aria-live="assertive"
            >
              {error}
            </div>
          ) : null}

          <div className="tb-resume-modal-actions">
            <button
              type="button"
              className="tb-resume-secondary-button"
              onClick={onCancel}
              disabled={busy}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="tb-resume-primary-button"
              disabled={busy || !title.trim()}
            >
              {busy ? 'Saving…' : 'Save name'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function ResumeListPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const { refreshCareerState } = useCareerState();

  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('active');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [archiveTarget, setArchiveTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState('');

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const token = await getToken();

      const data = await apiRequest(
        `/resumes?status=${status}`,
        {
          token,
          signal,
        },
      );

      setItems(data.items || []);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(
          requestError.message || 'Unable to load your resumes.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, status]);

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal);

    return () => controller.abort();
  }, [load]);

  async function createResume() {
    setError('');
    setNotice('');

    try {
      navigate('/resumes/new');
    } catch (requestError) {
      setError(
        requestError.code === 'CAREER_GOAL_REQUIRED'
          ? 'Choose your target role first, then create a role-specific resume.'
          : requestError.message || 'Unable to create the resume.',
      );
    } finally {
      setWorking(false);
    }
  }

  function openRename(item) {
    setRenameTarget(item);
    setRenameTitle(String(item.title || ''));
    setRenameError('');
    setError('');
    setNotice('');
  }

  function closeRename() {
    if (renameBusy) {
      return;
    }

    setRenameTarget(null);
    setRenameTitle('');
    setRenameError('');
  }

  async function saveRename(event) {
    event.preventDefault();

    if (!renameTarget || renameBusy) {
      return;
    }

    const title = String(renameTitle || '').trim();

    if (!title) {
      setRenameError('Enter a resume name before saving.');
      return;
    }

    if (title.length > 120) {
      setRenameError(
        'Resume names must be 120 characters or fewer.',
      );
      return;
    }

    const originalTitle = String(renameTarget.title || '').trim();

    if (title === originalTitle) {
      closeRename();
      return;
    }

    setRenameBusy(true);
    setRenameError('');
    setError('');
    setNotice('');

    try {
      const token = await getToken();

      const result = await apiRequest(
        `/resumes/${encodeURIComponent(renameTarget.id)}`,
        {
          token,
          method: 'PATCH',
          body: { title },
        },
      );

      const updatedResume =
        result?.resume
        || result?.data?.resume
        || {};

      const updatedAt =
        updatedResume.updatedAt
        || new Date().toISOString();

      const matchingId = String(renameTarget.id);

      // Update the matching card immediately using the server response.
      // This works for the active, archived and all-resumes filters.
      setItems((currentItems) =>
        currentItems.map((item) => {
          if (String(item.id) !== matchingId) {
            return item;
          }

          return {
            ...item,
            ...updatedResume,
            id: item.id,
            title: updatedResume.title || title,
            updatedAt,
          };
        }),
      );

      setNotice('Resume renamed successfully.');

      setRenameTarget(null);
      setRenameTitle('');
      setRenameError('');
    } catch (requestError) {
      const message =
        requestError?.message
        || 'Unable to rename this resume. Please try again.';

      // Keep the modal open and show the error within the modal.
      // This ensures the error remains visible above the backdrop.
      setRenameError(message);
    } finally {
      setRenameBusy(false);
    }
  }

  async function duplicate(item) {
    setWorking(true);
    setError('');
    setNotice('');

    try {
      const token = await getToken();

      const result = await apiRequest(
        `/resumes/${encodeURIComponent(item.id)}/duplicate`,
        {
          token,
          method: 'POST',
          body: {},
        },
      );

      navigate(`/resumes/${result.resume.id}`);
    } catch (requestError) {
      setError(
        requestError.message || 'Unable to duplicate this resume.',
      );
    } finally {
      setWorking(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget) {
      return;
    }

    setWorking(true);
    setError('');
    setNotice('');

    try {
      const token = await getToken();

      await apiRequest(
        `/resumes/${encodeURIComponent(archiveTarget.id)}/archive`,
        {
          token,
          method: 'POST',
          body: {
            expectedRecordVersion: archiveTarget.recordVersion,
          },
        },
      );

      setNotice(
        'Resume archived. Its saved versions are preserved.',
      );

      setArchiveTarget(null);
      await load();
      refreshCareerState().catch(() => {});
    } catch (requestError) {
      setError(
        requestError.message || 'Unable to archive this resume.',
      );
    } finally {
      setWorking(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) {
      return;
    }

    setWorking(true);
    setError('');
    setNotice('');

    try {
      const token = await getToken();

      await deleteResume(deleteTarget.id, { token });

      setItems((currentItems) =>
        currentItems.filter(
          (item) => String(item.id) !== String(deleteTarget.id),
        ),
      );

      setNotice(
        'Resume and all saved versions permanently deleted.',
      );

      setDeleteTarget(null);
      refreshCareerState().catch(() => {});
    } catch (requestError) {
      setError(
        requestError.message || 'Unable to delete this resume.',
      );
    } finally {
      setWorking(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading your resumes" />;
  }

  return (
    <div className="tb-resume-list-page">
      <header className="tb-resume-list-header">
        <div>
          <div className="eyebrow">RESUME STUDIO</div>

          <h1>Your story, beautifully told.</h1>

          <p>
            Create role-specific resumes, keep their versions organized,
            and export a clean A4 document.
          </p>
        </div>

        <button
          className="tb-resume-primary-button"
          type="button"
          onClick={createResume}
          disabled={working}
        >
          {working ? 'Please wait…' : '+ Create resume'}
        </button>
      </header>

      {error ? (
        <div className="tb-resume-alert error" role="alert">
          {error}

          {error.includes('Choose your target role') ? (
            <Link to="/career-selection">
              {' '}Open Career Selection
            </Link>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <div
          className="tb-resume-alert success"
          role="status"
        >
          {notice}
        </div>
      ) : null}

      <div className="tb-resume-list-toolbar">
        <div>
          <strong>
            {status === 'archived'
              ? 'Archived resumes'
              : 'Your resumes'}
          </strong>

          <span>
            {items.length}{' '}
            {items.length === 1 ? 'resume' : 'resumes'}
          </span>
        </div>

        <select
          aria-label="Filter resumes"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All resumes</option>
        </select>
      </div>

      {items.length ? (
        <div className="tb-resume-list-grid">
          {items.map((item) => (
            <article
              className="tb-resume-list-card"
              key={item.id}
            >
              <div
                className="tb-resume-card-sheet"
                aria-hidden="true"
              >
                <span className="sheet-title-line" />
                <span />
                <span />
                <span className="sheet-subtitle-line" />
                <span />
                <span />
                <span className="sheet-subtitle-line" />
                <span />
                <span />
              </div>

              <div className="tb-resume-card-content">
                <div className="tb-resume-card-status">
                  {item.status === 'archived'
                    ? 'Archived'
                    : (
                      TEMPLATE_LABELS[item.templateId]
                      || 'Classic ATS'
                    )}
                </div>

                <h2>{item.title}</h2>

                <p>
                  {item.targetRole?.roleTitle || 'Target role not set'}
                </p>

                <div className="tb-resume-card-meta">
                  <span>
                    {item.currentVersionNumber > 0 ? `Version ${item.currentVersionNumber}` : "Draft"}
                  </span>

                  <span>
                    Updated {formatDate(item.updatedAt)}
                  </span>
                </div>

                <div className="tb-resume-card-actions">
                  <Link
                    className="tb-resume-primary-link"
                    to={`/resumes/${item.id}`}
                  >
                    Open resume
                  </Link>

                  <button
                    type="button"
                    onClick={() => openRename(item)}
                    disabled={working || renameBusy}
                  >
                    Rename
                  </button>

                  <button
                    type="button"
                    onClick={() => duplicate(item)}
                    disabled={working}
                  >
                    Duplicate
                  </button>

                  {item.status === 'active' ? (
                    <button
                      type="button"
                      className="danger"
                      onClick={() => setArchiveTarget(item)}
                      disabled={working}
                    >
                      Archive
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="danger"
                    onClick={() => setDeleteTarget(item)}
                    disabled={working}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="tb-resume-empty-state">
          <div className="empty-icon">◤</div>

          <h2>
            {status === 'archived'
              ? 'No archived resumes'
              : 'Your resume workspace is ready'}
          </h2>

          <p>
            {status === 'archived'
              ? 'Archived resumes will appear here.'
              : 'Create your first resume from your selected career role. Your profile details can be copied in, and you stay in control of every field.'}
          </p>

          {status !== 'archived' ? (
            <button
              className="tb-resume-primary-button"
              type="button"
              onClick={createResume}
              disabled={working}
            >
              Create your first resume
            </button>
          ) : null}
        </div>
      )}

      {renameTarget ? (
        <RenameResumeModal
          title={renameTitle}
          onTitleChange={(value) => {
            setRenameTitle(value);
            setRenameError('');
          }}
          error={renameError}
          busy={renameBusy}
          onCancel={closeRename}
          onSubmit={saveRename}
        />
      ) : null}

      {archiveTarget ? (
        <ArchiveConfirmationModal
          title={archiveTarget.title}
          busy={working}
          onCancel={() => setArchiveTarget(null)}
          onConfirm={confirmArchive}
        />
      ) : null}

      {deleteTarget ? (
        <DeleteConfirmationModal
          title={deleteTarget.title}
          busy={working}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      ) : null}
    </div>
  );
}