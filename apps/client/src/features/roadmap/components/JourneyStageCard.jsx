import {
  STATE_LABELS,
  TYPE_LABELS,
  getStageEffort,
} from "./roadmap-constants.js";

export function JourneyProgressBar({ value, label }) {
  const safeValue = Math.max(0, Math.min(100, value || 0));

  return (
    <div
      className="tb-journey-progress-track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safeValue}
    >
      <span style={{ width: `${safeValue}%` }} />
    </div>
  );
}

export default function JourneyStageCard({ stage, index, onSelectNode }) {
  const nodes = stage.nodes;

  const completedCount = nodes.filter(
    (node) => node.state === "completed",
  ).length;

  const inProgressCount = nodes.filter(
    (node) => node.state === "in_progress",
  ).length;

  const verifiedCount = nodes.filter(
    (node) => node.state === "verified",
  ).length;

  const notStartedCount = Math.max(
    nodes.length - completedCount - inProgressCount - verifiedCount,
    0,
  );

  const stageUnlocked = nodes[0]?.stageUnlocked !== false;
  const stageCompleted = nodes.length > 0 && completedCount === nodes.length;

  const progressPercent = nodes.length
    ? Number(
        (
          ((completedCount + inProgressCount * 0.5) / nodes.length) *
          100
        ).toFixed(2),
      )
    : 0;

  const skillCount = new Set(
    nodes
      .map((node) => node.skillId)
      .filter(Boolean)
      .map(String),
  ).size;

  const projectCount = nodes.filter(
    (node) => node.nodeType === "project",
  ).length;

  return (
    <article className="tb-journey-stage-card">
      <div className="tb-journey-stage-heading">
        <div className="tb-journey-stage-number font-mono tabular-nums" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </div>

        <div className="tb-journey-stage-title">
          <span className="tb-roadmap-eyebrow">
            CAREER STAGE {index + 1}
          </span>

          <h3>{stage.title}</h3>
          {stage.description ? <p>{stage.description}</p> : null}
          {!stageUnlocked ? (
            <p className="tb-journey-stage-lock-note">
              Complete Stage {index} first to unlock this stage. Activities
              already in progress remain accessible.
            </p>
          ) : null}
        </div>

        <span
          className={`tb-roadmap-state-pill ${
            stageCompleted
              ? "tb-roadmap-state-completed"
              : stageUnlocked
                ? "tb-roadmap-state-unlocked"
                : "tb-roadmap-state-locked"
          }`}
        >
          {stageCompleted ? "Completed" : stageUnlocked ? "Available" : "Locked"}
        </span>
        <span className="tb-journey-stage-fraction font-mono tabular-nums">
          Completed {completedCount}/{nodes.length}
        </span>
      </div>

      <div className="tb-journey-stage-progress">
        <div className="tb-journey-stage-progress-label">
          <span>Stage Progress</span>
          <strong className="font-mono tabular-nums">{progressPercent}%</strong>
        </div>

        <JourneyProgressBar
          value={progressPercent}
          label={`Stage ${index + 1} progress`}
        />
      </div>

      <div
        className="tb-journey-stage-status-counts"
        aria-label="Activity status counts"
      >
        <div className="tb-journey-status-item not-started">
          <span>Not Started</span>
          <strong className="font-mono tabular-nums">{notStartedCount}</strong>
        </div>

        <div className="tb-journey-status-item in-progress">
          <span>In Progress</span>
          <strong className="font-mono tabular-nums">{inProgressCount}</strong>
        </div>

        <div className="tb-journey-status-item completed">
          <span>Completed</span>
          <strong className="font-mono tabular-nums">{completedCount}</strong>
        </div>

        {verifiedCount ? (
          <div className="tb-journey-status-item verified">
            <span>Verified</span>
            <strong className="font-mono tabular-nums">{verifiedCount}</strong>
          </div>
        ) : null}
      </div>

      <div className="tb-journey-stage-stats">
        <div>
          <span>Estimated effort</span>
          <strong>{getStageEffort(nodes)}</strong>
        </div>

        <div>
          <span>Skills mapped</span>
          <strong className="font-mono tabular-nums">{skillCount || "—"}</strong>
        </div>

        <div>
          <span>Projects</span>
          <strong className="font-mono tabular-nums">{projectCount}</strong>
        </div>
      </div>

      <div className="tb-journey-activities">
        <h4>Activities in this stage</h4>

        {nodes.length ? (
          <div className="tb-journey-activity-list">
            {nodes.map((node) => (
              <button
                type="button"
                key={node.nodeId}
                className={`tb-journey-activity state-${node.state}`}
                onClick={() => onSelectNode(node.nodeId)}
              >
                <span
                  className={`tb-journey-activity-indicator state-${node.state}`}
                  aria-hidden="true"
                />

                <span className="tb-journey-activity-copy">
                  <strong>{node.title}</strong>

                  <small>
                    {TYPE_LABELS[node.nodeType] || "Activity"}
                    {" · "}
                    {STATE_LABELS[node.state] || node.state}
                    {node.specialization === "optional-extension"
                      ? " · Optional extension"
                      : ""}
                  </small>
                </span>

                <span
                  className="tb-journey-activity-arrow"
                  aria-hidden="true"
                >
                  ›
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="tb-journey-empty-stage">
            No activities from this stage were returned by the roadmap API.
          </p>
        )}
      </div>

      {stage.outcome ? (
        <div className="tb-journey-stage-outcome">
          <span>WHAT THIS STAGE BUILDS TOWARD</span>
          <p>{stage.outcome}</p>
        </div>
      ) : null}
    </article>
  );
}
