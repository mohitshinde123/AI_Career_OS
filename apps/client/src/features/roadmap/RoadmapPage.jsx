import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@clerk/react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./RoadmapJourney.css";

import { InlineError, PageLoader } from "../../components/Feedback.jsx";
import { apiRequest } from "../../lib/api.js";
import { FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS } from "@talentbridge/contracts/roadmap-stages";

const STATE_LABELS = {
  locked: "Locked",
  unlocked: "Unlocked",
  in_progress: "In Progress",
  completed: "Completed",
  verified: "Verified",
};

const TYPE_LABELS = {
  skill: "Skill",
  technology: "Technology",
  project: "Project",
  assessment: "Assessment",
  interview_readiness: "Interview readiness",
  job_readiness: "Job readiness",
};

const JOURNEY_STAGES = [
  {
    id: "web-foundations",
    title: "Understand the Web",
    description:
      "Learn how websites are structured and presented in a browser.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[0],
    outcome:
      "Build a semantic, responsive web page and understand the browser foundations behind it.",
  },
  {
    id: "javascript-foundations",
    title: "Learn JavaScript",
    description:
      "Develop the programming foundations used throughout a MERN application.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[1],
    outcome:
      "Write JavaScript logic, handle asynchronous work, use Git and approach coding problems systematically.",
  },
  {
    id: "backend-development",
    title: "Build the Backend",
    description:
      "Learn how applications expose APIs and work with persistent data.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[2],
    outcome:
      "Create server-side APIs and work with MongoDB data through application models.",
  },
  {
    id: "frontend-development",
    title: "Create the Frontend",
    description: "Build interactive user interfaces with React.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[3],
    outcome:
      "Organize a React interface into reusable components and build a working frontend application.",
  },
  {
    id: "fullstack-engineering",
    title: "Connect and Deliver MERN",
    description:
      "Bring the frontend and backend together and prepare the application for real use.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[4],
    outcome:
      "Integrate a MERN application, address security and quality concerns, and deploy the application.",
  },
  {
    id: "engineering-practice",
    title: "Demonstrate Engineering Skills",
    description:
      "Apply your knowledge in a substantial project and communicate your technical decisions.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[5],
    outcome:
      "Demonstrate a full-stack project, explain its design and communicate the engineering choices behind it.",
  },
  {
    id: "employment-preparation",
    title: "Prepare for Employment",
    description:
      "Work on the technical and career activities represented in the published path.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[6],
    outcome:
      "Prepare to explain your technical work in interviews and demonstrate job-readiness activities.",
  },
];

const CAREER_MILESTONES = [
  {
    nodeId: "NODE_MERN_CAPSTONE",
    eyebrow: "PROJECT MILESTONE",
  },
  {
    nodeId: "NODE_CAPSTONE_REVIEW",
    eyebrow: "ASSESSMENT CHECKPOINT",
  },
  {
    nodeId: "NODE_INTERVIEW_READINESS",
    eyebrow: "CAREER MILESTONE",
  },
  {
    nodeId: "NODE_JOB_READINESS",
    eyebrow: "CAREER MILESTONE",
  },
];

function makeIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `tb-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function isNodeComplete(node) {
  return node?.state === "completed" || node?.state === "verified";
}

function formatEffort(effort) {
  if (!effort || effort.status !== "known" || !effort.unit) {
    return "Not estimated";
  }

  return `${effort.min}–${effort.max} ${effort.unit}`;
}

function getStageEffort(nodes) {
  if (!nodes.length) {
    return "No activities available";
  }

  const known = nodes
    .map((node) => node.effortEstimate)
    .filter(
      (effort) =>
        effort?.status === "known" &&
        Number.isFinite(Number(effort.min)) &&
        Number.isFinite(Number(effort.max)) &&
        effort.unit,
    );

  if (!known.length) {
    return "Not estimated";
  }

  if (known.length !== nodes.length) {
    return `Partial estimate · ${known.length} of ${nodes.length} activities`;
  }

  const units = [...new Set(known.map((effort) => effort.unit))];

  if (units.length !== 1) {
    return `Different units · ${known.length} activities`;
  }

  const minimum = known.reduce(
    (total, effort) => total + Number(effort.min),
    0,
  );

  const maximum = known.reduce(
    (total, effort) => total + Number(effort.max),
    0,
  );

  return `${minimum}–${maximum} ${units[0]} total`;
}

function RoadmapNodeCard({ data, selected }) {
  return (
    <div
      className={`tb-roadmap-node tb-roadmap-node-${data.state}${
        selected ? " is-selected" : ""
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="tb-roadmap-handle"
      />

      <div className="tb-roadmap-node-topline">
        <span className="tb-roadmap-node-type">
          {TYPE_LABELS[data.nodeType] || "Roadmap node"}
        </span>

        <span
          className={`tb-roadmap-state-pill tb-roadmap-state-${data.state}`}
        >
          {STATE_LABELS[data.state] || data.state}
        </span>
      </div>

      <strong>{data.title}</strong>

      {data.availability !== "available" ? (
        <small className="tb-roadmap-node-availability">
          {data.availability === "later_phase"
            ? "Planned for a later phase"
            : "Currently unavailable"}
        </small>
      ) : null}

      <Handle
        type="source"
        position={Position.Right}
        className="tb-roadmap-handle"
      />
    </div>
  );
}

const nodeTypes = {
  roadmapNode: RoadmapNodeCard,
};

function ProgressSummary({ progress }) {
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
        <strong>{(counts.verified || 0) + (counts.completed || 0)}</strong>{" "}
        completed
      </span>

      <span>
        <strong>{counts.in_progress || 0}</strong> in progress
      </span>

      <span>
        <strong>{counts.unlocked || 0}</strong> ready to start
      </span>

      <span>
        <strong>{counts.locked || 0}</strong> locked
      </span>
    </div>
  );
}

function RoadmapEmptyState({ title, children, action }) {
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

function RoadmapNodeDetails({ node, roadmapId, getToken, onChanged, onError }) {
  const [evidenceText, setEvidenceText] = useState("");
  const [evidenceType, setEvidenceType] = useState("self_report");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    const requiredTypes = (node?.requiredEvidence || [])
      .filter((item) => item.required !== false)
      .map((item) => item.evidenceType)
      .filter((type) => ["self_report", "artifact_reference"].includes(type));

    setEvidenceText("");
    setEvidenceType(requiredTypes[0] || "self_report");
    setReferenceUrl("");
    setLocalError("");
  }, [node?.nodeId]);

  if (!node) {
    return (
      <aside className="tb-roadmap-details tb-roadmap-details-empty">
        <span className="tb-roadmap-details-kicker">NODE DETAILS</span>
        <h2>Select a roadmap activity</h2>
        <p>
          Choose an activity to see its description, prerequisites, current
          state and evidence requirements.
        </p>
      </aside>
    );
  }

  const blockers = node.blockedBy || [];
  const isAvailable = node.availability === "available";
  const canStart = isAvailable && node.state === "unlocked";
  const canSubmitEvidence = isAvailable && node.state === "in_progress";

  const validatorReady =
    node.completionValidator?.status === "configured" &&
    node.completionValidator?.validatorKey === "evidence_submission" &&
    (node.requiredEvidence || [])
      .filter((item) => item.required !== false)
      .every((item) =>
        ["self_report", "artifact_reference"].includes(item.evidenceType),
      );

  const supportedEvidenceTypes = [
    ...new Set(
      (node.requiredEvidence || [])
        .filter((item) => item.required !== false)
        .map((item) => item.evidenceType)
        .filter((type) => ["self_report", "artifact_reference"].includes(type)),
    ),
  ];

  const evidenceTypeOptions = supportedEvidenceTypes.length
    ? supportedEvidenceTypes
    : ["self_report"];

  async function runAction(path, body, successMessage) {
    setSaving(true);
    setLocalError("");

    try {
      const token = await getToken();

      await apiRequest(path, {
        token,
        method: "POST",
        body,
      });

      setEvidenceText("");
      setReferenceUrl("");

      await onChanged(successMessage);
    } catch (error) {
      setLocalError(error.message);
      onError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside className="tb-roadmap-details" aria-live="polite">
      <span className="tb-roadmap-details-kicker">
        {TYPE_LABELS[node.nodeType] || "ROADMAP ACTIVITY"}
      </span>

      <div className="tb-roadmap-details-heading">
        <h2>{node.title}</h2>

        <span
          className={`tb-roadmap-state-pill tb-roadmap-state-${node.state}`}
        >
          {STATE_LABELS[node.state] || node.state}
        </span>
      </div>

      <p>{node.description}</p>

      {node.specialization === "optional-extension" ? (
        <div className="tb-roadmap-capability-note">
          <strong>Optional extension</strong>
          <p>
            This is marked as an optional specialization in the published
            curriculum.
          </p>
        </div>
      ) : null}

      <div className="tb-roadmap-detail-facts">
        <div>
          <span>Effort</span>
          <strong>{formatEffort(node.effortEstimate)}</strong>
        </div>

        {node.specialization ? (
          <div>
            <span>Specialization</span>
            <strong>{node.specialization}</strong>
          </div>
        ) : null}

        <div>
          <span>Submitted evidence</span>
          <strong>{node.evidenceCount || 0}</strong>
        </div>
      </div>

      {blockers.length ? (
        <div className="tb-roadmap-blocker-panel">
          <strong>Required prerequisites not yet satisfied</strong>
          <ul>
            {blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {node.stageUnlocked === false &&
      !["in_progress", "completed", "verified"].includes(node.state) ? (
        <div className="tb-roadmap-capability-note">
          <strong>Stage locked</strong>
          <p>
            Complete every activity in Stage {Math.max(1, node.stageNumber - 1)}
            before starting this activity. Any activity already in progress
            remains accessible.
          </p>
        </div>
      ) : null}

      {node.availability === "later_phase" ? (
        <div className="tb-roadmap-capability-note">
          <strong>Planned for a later phase</strong>
          <p>
            The supporting TalentBridge capability is not available yet. This
            activity cannot be started or submitted.
          </p>
        </div>
      ) : null}

      {node.availability === "unavailable" ? (
        <div className="tb-roadmap-capability-note">
          <strong>Not currently available</strong>
          <p>
            This roadmap activity is not available in the current published
            product scope.
          </p>
        </div>
      ) : null}

      {node.state === "completed" ? (
        <div className="tb-roadmap-capability-note">
          <strong>Completion recorded</strong>
          <p>
            Verification is separate. This activity has not been independently
            verified.
          </p>
        </div>
      ) : null}

      {node.state === "verified" ? (
        <div className="tb-roadmap-verified-note">
          <strong>Verified</strong>
          <p>The configured verification policy has been satisfied.</p>
        </div>
      ) : null}

      {Array.isArray(node.requiredEvidence) && node.requiredEvidence.length ? (
        <div className="tb-roadmap-evidence-requirements">
          <strong>Evidence requirements</strong>
          <ul>
            {node.requiredEvidence.map((item, index) => (
              <li key={`${item.evidenceType}-${index}`}>{item.description}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="tb-roadmap-capability-note">
          <strong>Evidence policy pending</strong>
          <p>
            Node-specific evidence criteria are not available in this response.
          </p>
        </div>
      )}

      {canStart ? (
        <button
          className="tb-roadmap-primary-button"
          type="button"
          disabled={saving}
          onClick={() =>
            runAction(
              `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(
                node.nodeId,
              )}/start`,
              {
                idempotencyKey: makeIdempotencyKey(),
              },
              "Activity started.",
            )
          }
        >
          {saving ? "Starting…" : "Start this activity"}
        </button>
      ) : null}

      {canSubmitEvidence ? (
        <form
          className="tb-roadmap-evidence-form"
          onSubmit={(event) => {
            event.preventDefault();

            if (evidenceText.trim().length < 12) {
              setLocalError(
                "Add a little more detail so your evidence can be understood.",
              );
              return;
            }

            if (evidenceType === "artifact_reference" && !referenceUrl.trim()) {
              setLocalError(
                "Add the HTTPS URL for the artifact you are referencing.",
              );
              return;
            }

            runAction(
              `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(
                node.nodeId,
              )}/evidence`,
              {
                idempotencyKey: makeIdempotencyKey(),
                evidenceType,
                description: evidenceText.trim(),
                ...(evidenceType === "artifact_reference"
                  ? { referenceUrl: referenceUrl.trim() }
                  : {}),
              },
              evidenceType === "self_report"
                ? "Evidence submitted as self-reported information."
                : "Artifact reference submitted for review.",
            );
          }}
        >
          <label htmlFor="roadmapEvidenceType">Evidence type</label>

          <select
            id="roadmapEvidenceType"
            value={evidenceType}
            onChange={(event) => setEvidenceType(event.target.value)}
          >
            {evidenceTypeOptions.map((type) => (
              <option key={type} value={type}>
                {type === "self_report"
                  ? "Self-reported"
                  : "Artifact reference"}
              </option>
            ))}
          </select>

          <label htmlFor="roadmapEvidenceText">
            Describe what you completed
          </label>

          <textarea
            id="roadmapEvidenceText"
            value={evidenceText}
            maxLength={1600}
            rows={4}
            onChange={(event) => setEvidenceText(event.target.value)}
            placeholder="Describe the work or learning activity you completed…"
          />

          {evidenceType === "artifact_reference" ? (
            <label htmlFor="roadmapEvidenceUrl">
              Artifact URL (HTTPS)
              <input
                id="roadmapEvidenceUrl"
                type="url"
                value={referenceUrl}
                onChange={(event) => setReferenceUrl(event.target.value)}
                maxLength={1000}
                placeholder="https://..."
                required
              />
            </label>
          ) : null}

          <button
            className="tb-roadmap-primary-button"
            type="submit"
            disabled={
              saving ||
              evidenceText.trim().length < 12 ||
              (evidenceType === "artifact_reference" && !referenceUrl.trim())
            }
          >
            {saving ? "Submitting…" : "Submit evidence"}
          </button>

          <small>
            {evidenceType === "self_report"
              ? "Self-reported evidence is not independently verified."
              : "TalentBridge stores this URL as a reference; it does not fetch or verify the linked artifact."}
          </small>
        </form>
      ) : null}

      {node.state === "in_progress" && !validatorReady ? (
        <div className="tb-roadmap-capability-note">
          <strong>Completion validator unavailable</strong>
          <p>
            You can record supported evidence, but this activity cannot be
            marked Completed until its approved validator and evidence
            requirements are supported by this release.
          </p>
        </div>
      ) : null}

      {node.state === "in_progress" && validatorReady ? (
        <button
          className="tb-roadmap-secondary-button"
          type="button"
          disabled={saving || (node.evidenceCount || 0) < 1}
          onClick={() =>
            runAction(
              `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(
                node.nodeId,
              )}/complete`,
              {
                idempotencyKey: makeIdempotencyKey(),
              },
              "Activity completion recorded. Verification remains separate.",
            )
          }
        >
          {saving ? "Checking…" : "Check completion requirements"}
        </button>
      ) : null}

      {localError ? (
        <div className="tb-roadmap-inline-error" role="alert">
          {localError}
        </div>
      ) : null}
    </aside>
  );
}

function JourneyProgressBar({ value, label }) {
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


function JourneyStageCard({ stage, index, onSelectNode }) {
  const nodes = stage.nodes;

  // Stage completion follows the approved rule: every activity must be
  // explicitly completed. A verified state is preserved but is not a substitute.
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

  // Not Started = 0%, In Progress = 50%, Completed = 100%.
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
        <div className="tb-journey-stage-number" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </div>

        <div className="tb-journey-stage-title">
          <span className="tb-roadmap-eyebrow">
            CAREER STAGE {index + 1}
          </span>

          <h3>{stage.title}</h3>
          <p>{stage.description}</p>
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
        <span className="tb-journey-stage-fraction">
          Completed {completedCount}/{nodes.length}
        </span>
      </div>

      {/* Stage progress */}
      <div className="tb-journey-stage-progress">
        <div className="tb-journey-stage-progress-label">
          <span>Stage Progress</span>
          <strong>{progressPercent}%</strong>
        </div>

        <JourneyProgressBar
          value={progressPercent}
          label={`Stage ${index + 1} progress`}
        />
      </div>

      {/* Activity status counts */}
      <div
        className="tb-journey-stage-status-counts"
        aria-label="Activity status counts"
      >
        <div className="tb-journey-status-item not-started">
          <span>Not Started</span>
          <strong>{notStartedCount}</strong>
        </div>

        <div className="tb-journey-status-item in-progress">
          <span>In Progress</span>
          <strong>{inProgressCount}</strong>
        </div>

        <div className="tb-journey-status-item completed">
          <span>Completed</span>
          <strong>{completedCount}</strong>
        </div>

        {verifiedCount ? (
          <div className="tb-journey-status-item verified">
            <span>Verified</span>
            <strong>{verifiedCount}</strong>
          </div>
        ) : null}
      </div>

      {/* Existing stage statistics */}
      <div className="tb-journey-stage-stats">
        <div>
          <span>Estimated effort</span>
          <strong>{getStageEffort(nodes)}</strong>
        </div>

        <div>
          <span>Skills mapped</span>
          <strong>{skillCount || "—"}</strong>
        </div>

        <div>
          <span>Projects</span>
          <strong>{projectCount}</strong>
        </div>
      </div>

      {/* Existing activities */}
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

      {/* Existing stage outcome */}
      <div className="tb-journey-stage-outcome">
        <span>WHAT THIS STAGE BUILDS TOWARD</span>
        <p>{stage.outcome}</p>
      </div>
    </article>
  );
}

function CareerDirectionPanel() {
  return (
    <section className="tb-journey-career-direction">
      <div>
        <span className="tb-roadmap-eyebrow">UNDERSTAND THIS CAREER PATH</span>

        <h2>What does a full-stack developer work on?</h2>

        <p>
          This JavaScript/MERN path moves from browser foundations to React
          interfaces, server-side APIs, database work, application integration,
          deployment and a full-stack project.
        </p>
      </div>

      <div className="tb-journey-fit-columns">
        <div>
          <h3>This path may suit you if you want to</h3>

          <ul>
            <li>Build the user-facing parts of web applications.</li>
            <li>Develop server APIs and work with application data.</li>
            <li>
              Understand how the frontend, backend and database fit together.
            </li>
            <li>Build and explain complete web application projects.</li>
          </ul>
        </div>

        <div>
          <h3>Consider your preferences</h3>

          <ul>
            <li>
              This path covers several layers of web development, not only UI
              design.
            </li>
            <li>
              It involves programming, debugging, data handling and deployment.
            </li>
            <li>
              A more specialized frontend, backend, data or infrastructure path
              may fit different interests.
            </li>
          </ul>
        </div>
      </div>

      <p className="tb-journey-scope-note">
        The curriculum was scoped for entry-level to early-career learners.
        Completing roadmap activities does not guarantee employment.
      </p>
    </section>
  );
}

function CareerMilestoneCards({ nodesById, onSelectNode }) {
  const milestones = CAREER_MILESTONES.map((milestone) => ({
    ...milestone,
    node: nodesById.get(milestone.nodeId),
  })).filter((milestone) => milestone.node);

  if (!milestones.length) {
    return null;
  }

  return (
    <section className="tb-journey-section">
      <div className="tb-journey-section-heading">
        <div>
          <span className="tb-roadmap-eyebrow">KEY CHECKPOINTS</span>
          <h2>Career milestones</h2>
          <p>
            Project, assessment and employment-preparation activities from this
            roadmap.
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

function JobReadinessPanel({ nodes }) {
  if (!nodes.length) {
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
            Progress is based only on the interview-readiness and job-readiness
            activities included in this published path.
          </p>
        </div>

        <strong className="tb-journey-job-count">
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
        probability, placement guarantee or independently validated
        employability score.
      </p>
    </section>
  );
}

export default function RoadmapPage() {
  const { getToken } = useAuth();

  const [current, setCurrent] = useState(null);
  const [tree, setTree] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [viewMode, setViewMode] = useState("journey");

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(
    async (signal) => {
      setLoading(true);

      try {
        const token = await getToken();

        const nextCurrent = await apiRequest("/roadmaps/current", {
          token,
          signal,
        });

        setCurrent(nextCurrent);
        setTree(null);

        if (nextCurrent.status === "ready" && nextCurrent.roadmap?.id) {
          const nextTree = await apiRequest(
            `/roadmaps/${nextCurrent.roadmap.id}/tree`,
            {
              token,
              signal,
            },
          );

          setTree(nextTree);

          setSelectedNodeId((previous) =>
            nextTree.graph.nodes.some((node) => node.nodeId === previous)
              ? previous
              : nextTree.graph.nodes[0]?.nodeId || "",
          );
        } else {
          setSelectedNodeId("");
        }

        setError("");
      } catch (requestError) {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken],
  );

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal);

    return () => controller.abort();
  }, [load, reloadKey]);

  const selectedNode = useMemo(
    () =>
      tree?.graph.nodes.find((node) => node.nodeId === selectedNodeId) || null,
    [tree, selectedNodeId],
  );

  const journeyData = useMemo(() => {
    const graphNodes = tree?.graph?.nodes || [];

    const nodesById = new Map(graphNodes.map((node) => [node.nodeId, node]));

    const stages = JOURNEY_STAGES.map((stage) => ({
      ...stage,
      nodes: stage.nodeIds
        .map((nodeId) => nodesById.get(nodeId))
        .filter(Boolean),
    }));

    const assignedIds = new Set(
      JOURNEY_STAGES.flatMap((stage) => stage.nodeIds),
    );

    const ungroupedNodes = graphNodes.filter(
      (node) => !assignedIds.has(node.nodeId),
    );

    const jobReadinessNodes = [
      nodesById.get("NODE_INTERVIEW_READINESS"),
      nodesById.get("NODE_JOB_READINESS"),
    ].filter(Boolean);

    return {
      nodesById,
      stages,
      ungroupedNodes,
      jobReadinessNodes,
    };
  }, [tree]);

  const flowNodes = useMemo(
    () =>
      (tree?.graph.nodes || []).map((node) => ({
        id: node.nodeId,
        type: "roadmapNode",
        position: node.position,
        data: {
          title: node.title,
          nodeType: node.nodeType,
          state: node.state,
          availability: node.availability,
        },
        selected: node.nodeId === selectedNodeId,
      })),
    [tree, selectedNodeId],
  );

  const flowEdges = useMemo(
    () =>
      (tree?.graph.edges || []).map((edge) => ({
        id: edge.edgeId,
        source: edge.source,
        target: edge.target,
        type: "smoothstep",
        label:
          edge.edgeType === "required_prerequisite"
            ? "Required"
            : edge.edgeType === "recommended_dependency"
              ? "Recommended"
              : edge.edgeType === "produces_evidence"
                ? "Produces evidence"
                : "Sequence",
        markerEnd: {
          type: MarkerType.ArrowClosed,
        },
        animated: false,
        selectable: false,
        style:
          edge.edgeType === "required_prerequisite"
            ? { strokeWidth: 2 }
            : { strokeDasharray: "5 4", strokeWidth: 1.5 },
      })),
    [tree],
  );

  async function createRoadmap() {
    setCreating(true);
    setError("");
    setNotice("");

    try {
      const token = await getToken();

      await apiRequest("/roadmaps/current", {
        token,
        method: "POST",
      });

      setNotice("Your roadmap has been created from the published role path.");

      setReloadKey((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreating(false);
    }
  }

  async function refreshAfterAction(successMessage) {
    setNotice(successMessage);
    setReloadKey((value) => value + 1);
  }

  if (loading) {
    return <PageLoader label="Loading your career roadmap" />;
  }

  return (
    <div className="tb-roadmap-page">
      <header className="tb-roadmap-page-header">
        <div>
          <span className="tb-roadmap-eyebrow">YOUR CAREER PATH</span>

          <h1>Career Roadmap</h1>

          <p>
            A versioned path built from your selected role, reviewed
            requirements and evidence.
          </p>
        </div>

        <Link className="tb-roadmap-back-link" to="/career-selection">
          Review career direction
        </Link>
      </header>

      {error ? (
        <InlineError
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : null}

      {notice ? (
        <div className="tb-roadmap-notice" role="status">
          {notice}
        </div>
      ) : null}

      {current?.status === "no_active_goal" ? (
        <RoadmapEmptyState
          title="Choose your career direction first"
          action={
            <Link className="tb-roadmap-primary-link" to="/career-selection">
              Choose a career direction
            </Link>
          }
        >
          Your roadmap will be connected to the published role path selected in
          Career Selection. No role or learning path has been assumed.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === "career_path_unavailable" ? (
        <RoadmapEmptyState
          title="Your selected career path is unavailable"
          action={
            <Link className="tb-roadmap-secondary-link" to="/roles">
              Browse published roles
            </Link>
          }
        >
          {current.message} Your saved career goal and its history have not been
          deleted.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === "graph_not_published" ? (
        <RoadmapEmptyState
          title="Your roadmap content is being reviewed"
          action={
            <Link className="tb-roadmap-secondary-link" to="/roles">
              Explore the role catalogue
            </Link>
          }
        >
          {current.message} TalentBridge will not generate or display an
          invented roadmap while reviewed graph content is unavailable.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === "ready_to_create" ? (
        <section className="tb-roadmap-create-panel">
          <div className="tb-roadmap-create-icon" aria-hidden="true">
            ◇
          </div>

          <span className="tb-roadmap-eyebrow">
            PUBLISHED ROLE PATH AVAILABLE
          </span>

          <h2>Build your roadmap for {current.role?.title}</h2>

          <p>
            This will create your personal roadmap using global graph version{" "}
            {current.graph?.graphVersion}, pinned to your currently selected
            career goal.
          </p>

          <button
            className="tb-roadmap-primary-button"
            type="button"
            onClick={createRoadmap}
            disabled={creating}
          >
            {creating ? "Creating roadmap…" : "Create my roadmap"}
          </button>
        </section>
      ) : null}

      {current?.status === "ready" && tree ? (
        <>
          <section className="tb-roadmap-overview-card">
            <div className="tb-roadmap-overview-copy">
              <span className="tb-roadmap-eyebrow">YOUR SELECTED ROLE</span>

              <h2>{current.role?.title || current.roadmap.roleId}</h2>

              <p>
                Global role path · Graph version {tree.roadmap.graphVersion}
                {" · "}
                Your plan version {tree.roadmap.roadmapVersion}
              </p>
            </div>

            <ProgressSummary progress={tree.roadmap.progress} />
          </section>

          <div className="tb-roadmap-view-switch">
            <div>
              <span className="tb-roadmap-eyebrow">CHOOSE HOW TO EXPLORE</span>

              <h2>Your learning journey</h2>
            </div>

            <div
              className="tb-roadmap-view-toggle"
              role="group"
              aria-label="Roadmap view"
            >
              <button
                type="button"
                className={viewMode === "journey" ? "is-active" : ""}
                aria-pressed={viewMode === "journey"}
                onClick={() => setViewMode("journey")}
              >
                Journey View
              </button>

              <button
                type="button"
                className={viewMode === "graph" ? "is-active" : ""}
                aria-pressed={viewMode === "graph"}
                onClick={() => setViewMode("graph")}
              >
                Graph View
              </button>
            </div>
          </div>

          {viewMode === "journey" ? (
            <div className="tb-journey-layout">
              <div className="tb-journey-main">
                <CareerDirectionPanel />

                <section className="tb-journey-section">
                  <div className="tb-journey-section-heading">
                    <div>
                      <span className="tb-roadmap-eyebrow">
                        YOUR LEARNING ROADMAP
                      </span>

                      <h2>From foundations to job readiness</h2>

                      <p>
                        Follow the stages in order. Each activity shows its
                        current progress and can be opened for details and
                        evidence requirements.
                      </p>
                    </div>

                    <span className="tb-journey-stage-total">
                      {journeyData.stages.length} stages
                    </span>
                  </div>

                  <div className="tb-journey-stage-list">
                    {journeyData.stages.map((stage, index) => (
                      <JourneyStageCard
                        key={stage.id}
                        stage={stage}
                        index={index}
                        onSelectNode={setSelectedNodeId}
                      />
                    ))}
                  </div>
                </section>

                {journeyData.ungroupedNodes.length ? (
                  <section className="tb-journey-section tb-journey-unmapped">
                    <div className="tb-journey-section-heading">
                      <div>
                        <span className="tb-roadmap-eyebrow">
                          ADDITIONAL ACTIVITIES
                        </span>

                        <h2>Unassigned roadmap activities</h2>

                        <p>
                          These activities exist in the published graph but are
                          not part of the current seven-stage presentation.
                        </p>
                      </div>
                    </div>

                    <div className="tb-journey-activity-list">
                      {journeyData.ungroupedNodes.map((node) => (
                        <button
                          type="button"
                          key={node.nodeId}
                          className={`tb-journey-activity state-${node.state}`}
                          onClick={() => setSelectedNodeId(node.nodeId)}
                        >
                          <span
                            className={`tb-journey-activity-indicator state-${node.state}`}
                            aria-hidden="true"
                          />

                          <span className="tb-journey-activity-copy">
                            <strong>{node.title}</strong>
                            <small>
                              {TYPE_LABELS[node.nodeType]}
                              {" · "}
                              {STATE_LABELS[node.state]}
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
                  </section>
                ) : null}

                <CareerMilestoneCards
                  nodesById={journeyData.nodesById}
                  onSelectNode={setSelectedNodeId}
                />

                <JobReadinessPanel nodes={journeyData.jobReadinessNodes} />
              </div>

              <div className="tb-journey-details-column">
                <RoadmapNodeDetails
                  node={selectedNode}
                  roadmapId={tree.roadmap.id}
                  getToken={getToken}
                  onChanged={refreshAfterAction}
                  onError={setError}
                />
              </div>
            </div>
          ) : (
            <div className="tb-roadmap-workspace">
              <section
                className="tb-roadmap-graph-section"
                aria-label="Interactive career roadmap graph"
              >
                <div className="tb-roadmap-section-heading">
                  <div>
                    <h2>Roadmap graph</h2>

                    <p>
                      Explore the relationships between roadmap activities.
                      Required prerequisite edges determine blocking.
                    </p>
                  </div>
                </div>

                <div className="tb-roadmap-graph-canvas">
                  <ReactFlow
                    nodes={flowNodes}
                    edges={flowEdges}
                    nodeTypes={nodeTypes}
                    fitView
                    fitViewOptions={{
                      padding: 0.18,
                      minZoom: 0.35,
                      maxZoom: 0.9,
                    }}
                    minZoom={0.25}
                    maxZoom={1.25}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable
                    edgesReconnectable={false}
                    onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
                    proOptions={{ hideAttribution: false }}
                  >
                    <Background
                      variant={BackgroundVariant.Dots}
                      gap={24}
                      size={1}
                    />

                    <Controls showInteractive={false} />
                    <MiniMap pannable zoomable nodeStrokeWidth={3} />
                  </ReactFlow>
                </div>

                <div
                  className="tb-roadmap-mobile-node-list"
                  aria-label="Roadmap nodes"
                >
                  {(tree.graph.nodes || []).map((node) => (
                    <button
                      key={node.nodeId}
                      type="button"
                      className={`tb-roadmap-mobile-node${
                        selectedNodeId === node.nodeId ? " is-selected" : ""
                      }`}
                      onClick={() => setSelectedNodeId(node.nodeId)}
                    >
                      <span
                        className={`tb-roadmap-mobile-node-indicator state-${node.state}`}
                        aria-hidden="true"
                      />

                      <span>
                        <strong>{node.title}</strong>

                        <small>
                          {TYPE_LABELS[node.nodeType]}
                          {" · "}
                          {STATE_LABELS[node.state]}
                          {node.availability !== "available"
                            ? " · Planned"
                            : ""}
                        </small>
                      </span>

                      <span aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              </section>

              <RoadmapNodeDetails
                node={selectedNode}
                roadmapId={tree.roadmap.id}
                getToken={getToken}
                onChanged={refreshAfterAction}
                onError={setError}
              />
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
