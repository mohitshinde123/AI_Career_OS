import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import {
  ArrowRight,
  Briefcase,
  FileText,
  Inbox,
  Loader2,
  MessageSquare,
  Mic,
  Send,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.js';
import { GROUNDED_SOURCE_LABELS } from '../../growth/growth-helpers.js';

function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function GroundedCoachMiniChat({ starterPrompts = [] }) {
  const { getToken } = useAuth();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const endRef = useRef(null);

  async function sendQuestion(rawText) {
    const trimmed = String(rawText || '').trim();
    if (trimmed.length < 2 || asking) return;

    setAsking(true);
    setAskError('');
    try {
      const token = await getToken();
      const result = await apiRequest('/coach/ask', {
        token,
        method: 'POST',
        body: { message: trimmed },
      });

      setMessages((prev) => [
        ...prev,
        result?.userMessage || { id: `u-${Date.now()}`, role: 'user', content: trimmed },
        ...(result?.coachMessage ? [result.coachMessage] : []),
      ]);
      setDraft('');
      requestAnimationFrame(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      setAskError(err?.message || 'Unable to reach Career Coach right now.');
    } finally {
      setAsking(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendQuestion(draft);
  }

  return (
    <section
      className="flex h-full flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="dashboard-coach-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <h2
              id="dashboard-coach-heading"
              className="text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              Career Coach — ask anything about your roadmap or interviews
            </h2>
          </div>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Practical answers based on your active role, missing skills, and verified projects.
          </p>
        </div>

        <Link
          to="/coach"
          className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap text-xs font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
        >
          <span>Full Coach</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Quick Prompt Chips */}
      <div className="border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3">
        <div className="flex flex-wrap gap-2">
          {starterPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={asking}
              onClick={() => sendQuestion(prompt)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Message Stream */}
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 max-h-[320px] min-h-[190px]">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[140px] flex-col items-start justify-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <p className="mb-0 text-sm font-semibold text-[var(--text-primary)]">
              Ask a targeted career question
            </p>
            <p className="mb-0 max-w-lg leading-relaxed">
              Click a quick prompt above or type your own question below. Responses cite your active role track, missing skills, and verified projects without inventing scores.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <article
                key={msg.id}
                className={`rounded-lg border p-3.5 text-sm ${
                  isUser
                    ? 'ml-auto max-w-[85%] border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--text-primary)]'
                    : 'mr-auto max-w-[95%] border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
                  <span>{isUser ? 'You' : 'Career Coach'}</span>
                  {!isUser ? (
                    <span>{msg.aiConsentUsed ? 'AI Grounded' : 'Deterministic'}</span>
                  ) : null}
                </div>

                <p className="mb-0 whitespace-pre-line text-xs leading-relaxed">
                  {String(msg.content || '').replace(/\*\*/g, '')}
                </p>

                {!isUser && Array.isArray(msg.groundedSources) && msg.groundedSources.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--border-color)] pt-2 text-[11px] text-[var(--text-secondary)]">
                    <span>Based on:</span>
                    {msg.groundedSources.map((src, idx) => (
                      <span key={src}>
                        {idx > 0 ? <span className="mr-2 text-[var(--border-color)]" aria-hidden="true">·</span> : null}
                        {GROUNDED_SOURCE_LABELS[src] || src}
                      </span>
                    ))}
                  </div>
                ) : null}

                {!isUser && Array.isArray(msg.suggestedActions) && msg.suggestedActions.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {msg.suggestedActions.slice(0, 2).map((action, idx) => (
                      <Link
                        key={`${action.to}-${idx}`}
                        to={action.to}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-active-nav)]"
                      >
                        <span>{action.label}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
      >
        {askError ? (
          <p className="mb-2 text-xs font-medium text-[var(--danger)]" role="alert">
            {askError}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <label htmlFor="dashboard-coach-input" className="sr-only">
            Ask Career Coach
          </label>
          <input
            id="dashboard-coach-input"
            type="text"
            maxLength={1000}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (askError) setAskError('');
            }}
            placeholder="Ask about your next roadmap step, skill proof, or interview prep..."
            className="min-h-[44px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
          />
          <button
            type="submit"
            disabled={asking || draft.trim().length < 2}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-[colors,transform] duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-45"
          >
            {asking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{asking ? 'Asking…' : 'Ask'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}

function FounderDossierInboxCard({ dossierInbox, loading }) {
  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="founder-inbox-heading"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <h2
              id="founder-inbox-heading"
              className="text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              Founder Dossier Inbox
            </h2>
          </div>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)] tabular-nums">
            {dossierInbox.isPublished ? (
              <>
                Public at <span className="font-mono text-[var(--text-primary)]">/p/{dossierInbox.handle}</span>
                <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
                <span>{dossierInbox.inquiriesCount} inquiries</span>
              </>
            ) : (
              'Publish your zero-login Proof Dossier to receive direct founder outreach.'
            )}
          </p>
        </div>

        <Link
          to="/proof/create"
          className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
        >
          {dossierInbox.isPublished ? 'Manage →' : 'Publish →'}
        </Link>
      </div>

      {loading ? (
        <div className="space-y-2.5 p-5" aria-busy="true">
          <div className="h-4 w-40 rounded bg-[var(--bg-elevated)]" />
          <div className="h-3 w-full rounded bg-[var(--bg-elevated)]" />
        </div>
      ) : !dossierInbox.isPublished ? (
        <div className="space-y-3 p-5">
          <p className="mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
            Attach live GitHub repository receipts, commercial terms, and 3 architecture defense Q&amp;As so founders can Fast-Track or ask clarifying questions without signup friction.
          </p>
          <Link
            to="/proof/create"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <span>Create Proof Dossier</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : dossierInbox.inquiries.length === 0 ? (
        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
            <span>
              <strong className="font-mono font-semibold text-[var(--text-primary)]">
                {dossierInbox.repoCount}
              </strong>{' '}
              verified repos
            </span>
            <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
            <span>0 founder requests yet</span>
          </div>
          <a
            href={`/p/${encodeURIComponent(dossierInbox.handle)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <span>View public /p/{dossierInbox.handle}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-color)]">
          {dossierInbox.inquiries.map((inquiry) => {
            const isFastTrack = inquiry.actionType === 'fast_track';
            const isClarify = inquiry.actionType === 'clarify';
            const badgeClass = isFastTrack
              ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]'
              : isClarify
                ? 'border-[var(--warning)]/30 bg-[var(--warning)]/10 text-[var(--warning)]'
                : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';

            return (
              <li key={inquiry.id} className="space-y-1.5 px-5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 truncate text-xs font-semibold text-[var(--text-primary)]">
                    {inquiry.founderName}
                    {inquiry.companyName ? (
                      <span className="font-normal text-[var(--text-secondary)]">
                        {' '}· {inquiry.companyName}
                      </span>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badgeClass}`}
                  >
                    {inquiry.badgeLabel}
                  </span>
                </div>
                {inquiry.message ? (
                  <p className="mb-0 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {inquiry.message}
                  </p>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                  <span className="truncate">{inquiry.roleTitle || 'Direct inquiry'}</span>
                  <span className="shrink-0">{formatShortDate(inquiry.createdAt)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function QuickActionCards({ quickCards }) {
  const { verifiedJobs, resumeStudio, mockInterview } = quickCards;

  const items = [
    {
      id: 'verified-jobs',
      icon: Briefcase,
      title: 'Verified Jobs',
      metric: `${verifiedJobs.applicationsCount}`,
      metricSuffix: verifiedJobs.applicationsCount === 1 ? 'application' : 'applications',
      detail: verifiedJobs.latestApplication
        ? `Latest: ${verifiedJobs.latestApplication.jobTitle || 'Verified role'} · ${verifiedJobs.shortlistedCount} active`
        : 'Apply directly with your Verified Proof Dossier.',
      to: verifiedJobs.to,
      cta: 'Browse roles',
    },
    {
      id: 'resume-studio',
      icon: FileText,
      title: 'Resume Studio',
      metric: `${resumeStudio.activeCount}`,
      metricSuffix: resumeStudio.activeCount === 1 ? 'active draft' : 'active drafts',
      detail: resumeStudio.latestResume?.title
        ? `Latest: ${resumeStudio.latestResume.title}`
        : 'Import or craft a role-aligned resume.',
      to: resumeStudio.to,
      cta: resumeStudio.activeCount > 0 ? 'Open draft' : 'Create resume',
    },
    {
      id: 'mock-interview',
      icon: Mic,
      title: 'Mock Interview',
      metric: `${mockInterview.readinessScore}%`,
      metricSuffix: 'readiness',
      detail: mockInterview.portfolioScore !== null && mockInterview.portfolioScore !== undefined
        ? `Portfolio score ${mockInterview.portfolioScore}/100 · Practice defense Q&A`
        : 'Rehearse technical defense and behavioral rounds.',
      to: mockInterview.to,
      cta: 'Practice',
    },
  ];

  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-label="Workspace shortcuts"
    >
      <div className="divide-y divide-[var(--border-color)]">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              to={item.to}
              className="flex min-h-[76px] items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </span>
                  <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                    {item.metric}{' '}
                    <span className="font-sans font-normal text-[var(--text-secondary)]">
                      {item.metricSuffix}
                    </span>
                  </span>
                </div>
                <p className="mb-0 truncate text-xs text-[var(--text-secondary)]">
                  {item.detail}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-[var(--text-secondary)]">
                <span>{item.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default function CoachAndActionGrid({
  starterPrompts,
  dossierInbox,
  dossierLoading,
  quickCards,
}) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <GroundedCoachMiniChat starterPrompts={starterPrompts} />
      </div>
      <div className="space-y-6 xl:col-span-5">
        <FounderDossierInboxCard dossierInbox={dossierInbox} loading={dossierLoading} />
        <QuickActionCards quickCards={quickCards} />
      </div>
    </div>
  );
}
