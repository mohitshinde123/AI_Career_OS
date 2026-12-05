import { JourneyProgressBar } from "./JourneyStageCard.jsx";
import { STATE_LABELS, isNodeComplete } from "./roadmap-constants.js";

export function ProgressSummary({ progress }) {
  if (!progress?.counts) {
    return null;
  }

  const counts = progress.counts;

  return (
    <div
      className="tb-roadmap-progress-summary"
      aria-label="Roadmap node counts"
    >
      <span>
        <strong className="font-mono tabular-nums">
          {(counts.verified || 0) + (counts.completed || 0)}
        </strong>{" "}
        completed
      </span>

      <span>
        <strong className="font-mono tabular-nums">
          {counts.in_progress || 0}
        </strong>{" "}
        in progress
      </span>

      <span>
        <strong className="font-mono tabular-nums">
          {counts.unlocked || 0}
        </strong>{" "}
        ready to start
      </span>

      <span>
        <strong className="font-mono tabular-nums">
          {counts.locked || 0}
        </strong>{" "}
        locked
      </span>
    </div>
  );
}

export function RoadmapEmptyState({ title, children, action }) {
  return (
    <section className="tb-roadmap-empty-state">
      <div className="tb-roadmap-empty-icon" aria-hidden="true">
        ◇
      </div>

      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </section>
  );
}

export function CareerDirectionPanel({ roleTitle, roleOverview, stages }) {
  const displayRole = roleTitle || "this role";
  const stageTitles = (stages || [])
    .map((stage) => stage.title)
    .filter(Boolean);

  const headline =
    roleOverview?.headline || `What does the ${displayRole} path cover?`;

  const summary =
    roleOverview?.summary ||
    (stageTitles.length
      ? `This structured ${displayRole} roadmap progresses through ${stageTitles.length} sequenced stages: ${stageTitles.join(", ")}.`
      : `This versioned roadmap organizes the skills, checkpoints, and evidence expectations for ${displayRole}.`);

  const goodFitItems =
    Array.isArray(roleOverview?.goodFitItems) && roleOverview.goodFitItems.length
      ? roleOverview.goodFitItems
      : [
          `Build verified foundations aligned with ${displayRole} expectations.`,
          "Progress sequentially through prerequisite-gated capabilities and checkpoints.",
          "Collect concrete project and learning evidence as you complete activities.",
        ];

  const considerations =
    Array.isArray(roleOverview?.considerations) && roleOverview.considerations.length
      ? roleOverview.considerations
      : [
          "Stages unlock sequentially so foundational dependencies are satisfied before advanced work.",
          "Completion records your submitted work; independent verification remains separate.",
          "You can review or switch your target role track anytime in Career Selection.",
        ];

  const scopeNote =
    roleOverview?.scopeNote ||
    "Roadmap activities reflect the published curriculum scope for this role track. Completing activities tracks skill progression and does not guarantee employment.";

  return (
    <section className="tb-journey-career-direction">
      <div>
        <span className="tb-roadmap-eyebrow">UNDERSTAND THIS CAREER PATH</span>

        <h2>{headline}</h2>

        <p>{summary}</p>
      </div>

      <div className="tb-journey-fit-columns">
        <div>
          <h3>This path may suit you if you want to</h3>

          <ul>
            {goodFitItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div>
          <h3>How progression works</h3>

          <ul>
            {considerations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <p className="tb-journey-scope-note">{scopeNote}</p>
    </section>
  );
}

export function CareerMilestoneCards({ milestones, onSelectNode }) {
  if (!milestones?.length) {
    return null;
  }

  return (
    <section className="tb-journey-section">
      <div className="tb-journey-section-heading">
        <div>
          <span className="tb-roadmap-eyebrow">KEY CHECKPOINTS</span>
          <h2>Career milestones</h2>
          <p>
            Project, assessment, and employment-preparation activities defined
            in this role roadmap.
          </p>
        </div>
      </div>

      <div className="tb-journey-milestone-grid">
        {milestones.map(({ node, eyebrow }) => (
          <article className="tb-journey-milestone-card" key={node.nodeId}>
            <span className="tb-roadmap-eyebrow">{eyebrow}</span>

            <h3>{node.title}</h3>
            <p>{node.description}</p>

            <div className="tb-journey-milestone-footer">
              <span
                className={`tb-roadmap-state-pill tb-roadmap-state-${node.state}`}
              >
                {STATE_LABELS[node.state] || node.state}
              </span>

              <button type="button" onClick={() => onSelectNode(node.nodeId)}>
                View details
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function JobReadinessPanel({ nodes }) {
  if (!nodes?.length) {
    return null;
  }

  const completedCount = nodes.filter(isNodeComplete).length;
  const progressPercent = Math.round((completedCount / nodes.length) * 100);

  return (
    <section className="tb-journey-job-readiness">
      <div className="tb-journey-section-heading">
        <div>
          <span className="tb-roadmap-eyebrow">EMPLOYMENT PREPARATION</span>

          <h2>Job-readiness progress</h2>

          <p>
            Progress reflects the interview-readiness and job-readiness
            activities included in this published role path.
          </p>
        </div>

        <strong className="tb-journey-job-count font-mono tabular-nums">
          {completedCount} of {nodes.length}
        </strong>
      </div>

      <JourneyProgressBar
        value={progressPercent}
        label="Job-readiness milestone completion"
      />

      <div className="tb-journey-job-nodes">
        {nodes.map((node) => (
          <div className="tb-journey-job-node" key={node.nodeId}>
            <span
              className={`tb-journey-activity-indicator state-${node.state}`}
              aria-hidden="true"
            />

            <div>
              <strong>{node.title}</strong>
              <small>{STATE_LABELS[node.state] || node.state}</small>
            </div>
          </div>
        ))}
      </div>

      <p className="tb-journey-disclaimer">
        This is a count of completed roadmap milestones, not a hiring
        probability, placement guarantee, or independently validated
        employability score.
      </p>
    </section>
  );
}
