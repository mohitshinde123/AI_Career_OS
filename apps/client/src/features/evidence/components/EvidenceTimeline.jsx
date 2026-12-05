import { Link } from 'react-router-dom';
import { ArtifactTypeBadge } from '../../../components/ui/ArtifactTypeIcon.jsx';
import StatusBadge from '../../../components/ui/StatusBadge.jsx';
import { getSemanticScoreTone } from '../../../utils/formatters.js';
import {
  formatShortTime,
  getTierMeta,
  groupTimelineByDate,
  isSafeHttpsUrl,
} from './evidence-helpers.js';

const EVENT_TYPE_LABEL = {
  assessment_verified: 'Assessment Verified',
  fast_track_project_verified: 'Fast-Track Project Verified',
  evidence_submitted: 'Evidence Recorded',
  verification_recheck: 'Verification Re-check',
};

export default function EvidenceTimeline({ timeline = [] }) {
  if (!timeline.length) {
    return (
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          No timeline events yet
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-secondary)]">
          Every roadmap proof, GitHub Fast-Track verification, and re-check will appear here in chronological order.
        </p>
      </div>
    );
  }

  const groups = groupTimelineByDate(timeline);

  return (
    <div className="space-y-5" aria-label="Chronological evidence timeline">
      {groups.map((group) => (
        <section key={group.key} className="space-y-3">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap">
              {group.heading}
            </h3>
            <div className="h-px flex-1 bg-[var(--border-color)]" aria-hidden="true" />
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
              {group.entries.length} {group.entries.length === 1 ? 'event' : 'events'}
            </span>
          </div>

          <ol className="relative ml-2 space-y-3 border-l border-[var(--border-color)] pl-5">
            {group.entries.map((entry) => {
              const tierMeta = getTierMeta(entry.tier);
              const eventLabel = EVENT_TYPE_LABEL[entry.eventType] || 'Evidence Update';
              const isVerified =
                entry.tier === 'system_verified' || entry.tier === 'externally_validated';
              const scoreTone = getSemanticScoreTone(entry.score);

              return (
                <li
                  key={entry.eventId}
                  className="relative rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5"
                >
                  <span
                    className={`absolute -left-[25px] top-5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-main)] ${tierMeta.dotClass}`}
                    aria-hidden="true"
                  />

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <StatusBadge
                          status={
                            isVerified
                              ? 'verified'
                              : entry.tier === 'artifact_submitted'
                                ? 'in_review'
                                : 'completed'
                          }
                          label={isVerified ? 'Verified' : entry.tierLabel || tierMeta.label}
                          showDot
                        />
                        <span className="font-semibold text-[var(--text-primary)]">
                          {eventLabel}
                        </span>
                        {Number.isFinite(entry.score) && entry.score > 0 ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${scoreTone.badgeClass}`}
                          >
                            {entry.score}/100
                          </span>
                        ) : null}
                      </div>

                      <h4 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                        {entry.title}
                      </h4>

                      {entry.summary ? (
                        <p className="mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {entry.summary}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                      <ArtifactTypeBadge type={entry.evidenceType} />
                      <time className="font-mono tabular-nums" dateTime={entry.occurredAt}>
                        {formatShortTime(entry.occurredAt)}
                      </time>
                    </div>
                  </div>

                  {(entry.creditedNodes?.length > 0 ||
                    entry.linkedNodes?.length > 0 ||
                    isSafeHttpsUrl(entry.githubRepoUrl) ||
                    isSafeHttpsUrl(entry.liveUrl)) ? (
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--border-color)] pt-2.5 text-xs">
                      {entry.creditedNodes?.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-[var(--success)]">
                          <span className="font-semibold">Fast-tracked:</span>
                          {entry.creditedNodes.map((node) => (
                            <Link
                              key={node.nodeId}
                              to={`/roadmap?node=${encodeURIComponent(node.nodeId)}`}
                              className="underline decoration-[var(--color-soft-green)] underline-offset-2 hover:text-[var(--color-primary-hover)]"
                            >
                              {node.title}
                            </Link>
                          ))}
                        </div>
                      ) : entry.linkedNodes?.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-[var(--text-secondary)]">
                          <span className="font-medium">Linked:</span>
                          {entry.linkedNodes.slice(0, 4).map((node) => (
                            <Link
                              key={node.nodeId}
                              to={`/roadmap?node=${encodeURIComponent(node.nodeId)}`}
                              className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                            >
                              {node.title}
                            </Link>
                          ))}
                        </div>
                      ) : null}

                      {isSafeHttpsUrl(entry.githubRepoUrl) ? (
                        <a
                          href={entry.githubRepoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--color-primary)]"
                        >
                          GitHub repo ↗
                        </a>
                      ) : null}

                      {isSafeHttpsUrl(entry.liveUrl) ? (
                        <a
                          href={entry.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          Live demo ↗
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
