import { useState } from 'react';
import { toast } from 'sonner';
import { publicApiRequest } from '../../lib/api.js';
import { formatCtcLpa, formatNoticeDays, isSafeExternalUrl } from './proof-dossier-helpers.js';

const ACTION_COPY = {
  fast_track: {
    modalTitle: (name) => `Fast-Track ${name} to an interview`,
    noteLabel: 'Fast-Track interview note',
    placeholder: 'Loved your architecture defense on repo #1. Would you be open to a 30-minute technical chat this week?',
    submitLabel: 'Send Fast-Track invite',
    successHeading: 'Your Fast-Track request has been delivered.',
    toastSuccess: (name) => `Fast-Track request sent to ${name}.`,
  },
  clarify: {
    modalTitle: (name) => `Ask ${name} a clarifying question`,
    noteLabel: 'Question for the candidate',
    placeholder: 'Could you clarify your deployment architecture or notice-period flexibility for our founding engineer role?',
    submitLabel: 'Send question',
    successHeading: 'Your clarifying question has been delivered.',
    toastSuccess: (name) => `Clarifying question sent to ${name}.`,
  },
};

/**
 * Sticky zero-login FounderActionBar for `/p/:handle`.
 * Enforces >=44px mobile touch targets and single-filled-CTA hierarchy:
 * Copy link (subtle hairline), Clarify (secondary outline), Fast-Track (primary filled).
 */
export default function FounderActionBar({ dossier }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [actionType, setActionType] = useState('fast_track');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [form, setForm] = useState({
    founderName: '',
    companyName: '',
    founderEmail: '',
    roleTitle: dossier?.targetRole || '',
    message: '',
  });

  if (!dossier) return null;

  const candidateLabel = (dossier.displayName || '').trim() || (dossier.handle ? `@${dossier.handle}` : 'this candidate');
  const safeGithubUrl = isSafeExternalUrl(dossier.githubUrl) ? dossier.githubUrl : '';
  const ctcLabel = formatCtcLpa(dossier.commercialProfile?.expectedCtcLpa);
  const noticeLabel = formatNoticeDays(dossier.commercialProfile?.noticePeriodDays);
  const activeCopy = ACTION_COPY[actionType] || ACTION_COPY.fast_track;

  function openModal(nextActionType) {
    setActionType(nextActionType);
    setSubmitted(false);
    setErrorMessage('');
    setDrawerOpen(true);
  }

  async function handleCopyLink() {
    const shareUrl = typeof window !== 'undefined'
      ? `${window.location.origin}/p/${dossier.handle}`
      : `/p/${dossier.handle}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Dossier link copied to clipboard.');
    } catch {
      toast.message(`Share link: ${shareUrl}`);
    }
  }

  async function handleSubmitInquiry(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage('');
    try {
      await publicApiRequest(`/proof-dossiers/public/${encodeURIComponent(dossier.handle)}/inquiries`, {
        method: 'POST',
        body: {
          actionType,
          founderName: form.founderName.trim(),
          companyName: form.companyName.trim(),
          founderEmail: form.founderEmail.trim(),
          roleTitle: form.roleTitle.trim(),
          message: form.message.trim(),
        },
      });
      setSubmitted(true);
      toast.success(activeCopy.toastSuccess(candidateLabel));
    } catch (error) {
      setErrorMessage(error?.message || 'Could not send your request. Please check the fields and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md"
        role="region"
        aria-label="Founder actions"
      >
        <div className="mx-auto flex min-h-[64px] max-w-4xl items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6">
          <div className="hidden min-w-0 flex-1 sm:block">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {candidateLabel}
              <span className="ml-2 font-mono text-xs font-normal text-[var(--text-secondary)]">
                @{dossier.handle}
              </span>
            </p>
            <p className="truncate text-xs text-[var(--text-secondary)] tabular-nums">
              {ctcLabel} · Notice: {noticeLabel} · Zero login required
            </p>
          </div>

          <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
            {safeGithubUrl ? (
              <a
                href={safeGithubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden min-h-[44px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] md:inline-flex"
              >
                GitHub
              </a>
            ) : null}
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Copy link
            </button>
            <button
              type="button"
              onClick={() => openModal('clarify')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:flex-none"
            >
              Clarify
            </button>
            <button
              type="button"
              onClick={() => openModal('fast_track')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:flex-none"
            >
              Fast-Track
            </button>
          </div>
        </div>
      </div>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#151C17]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="founder-inquiry-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-t-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 sm:rounded-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] pb-4">
              <div>
                <p className="font-mono text-xs font-medium text-[var(--color-primary)]">
                  {actionType === 'clarify' ? 'Clarify' : 'Fast-Track'}
                </p>
                <h2 id="founder-inquiry-title" className="mt-0.5 text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  {activeCopy.modalTitle(candidateLabel)}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  No account or signup required. Delivered directly to the candidate&apos;s TalentBridge Dossier Inbox.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                Close
              </button>
            </div>

            {submitted ? (
              <div className="space-y-4 pt-5">
                <p className="text-sm font-medium text-[var(--success)]">
                  {activeCopy.successHeading}
                </p>
                <p className="text-sm text-[var(--text-secondary)]">
                  {candidateLabel} will see your company, role, and reply email inside their TalentBridge Dossier Inbox.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitInquiry} className="mt-4 space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="founder-name">
                      Your name
                    </label>
                    <input
                      id="founder-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={form.founderName}
                      onChange={(e) => setForm((prev) => ({ ...prev, founderName: e.target.value }))}
                      placeholder="Rohan Mehta"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="company-name">
                      Company
                    </label>
                    <input
                      id="company-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={form.companyName}
                      onChange={(e) => setForm((prev) => ({ ...prev, companyName: e.target.value }))}
                      placeholder="Acme Labs"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="founder-email">
                      Work email
                    </label>
                    <input
                      id="founder-email"
                      type="email"
                      required
                      value={form.founderEmail}
                      onChange={(e) => setForm((prev) => ({ ...prev, founderEmail: e.target.value }))}
                      placeholder="founder@company.com"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="founder-role">
                      Role title
                    </label>
                    <input
                      id="founder-role"
                      type="text"
                      maxLength={140}
                      value={form.roleTitle}
                      onChange={(e) => setForm((prev) => ({ ...prev, roleTitle: e.target.value }))}
                      placeholder="Founding Full-Stack Engineer"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="founder-message">
                    {activeCopy.noteLabel}
                  </label>
                  <textarea
                    id="founder-message"
                    required
                    minLength={12}
                    maxLength={1200}
                    rows={3}
                    value={form.message}
                    onChange={(e) => setForm((prev) => ({ ...prev, message: e.target.value }))}
                    placeholder={activeCopy.placeholder}
                    className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>

                {errorMessage ? (
                  <p className="text-xs font-medium text-[var(--danger)]" role="alert">
                    {errorMessage}
                  </p>
                ) : null}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
                  >
                    {submitting ? 'Sending...' : activeCopy.submitLabel}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
