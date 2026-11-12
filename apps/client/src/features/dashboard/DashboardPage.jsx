import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { InlineError, PageLoader } from "../../components/Feedback.jsx";
import { apiRequest } from "../../lib/api.js";
import "./DashboardAnalytics.css";

function greetingForHour(hour) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function dashboardDate(date) {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function displayState(state) {
  const labels = {
    locked: "Locked",
    unlocked: "Available",
    available: "Available",
    in_progress: "In progress",
    completed: "Completed",
    verified: "Verified",
  };

  return labels[state] || "Not started";
}

function StatePill({ state }) {
  return (
    <span className={`tb-dashboard-state tb-dashboard-state-${state}`}>
      {displayState(state)}
    </span>
  );
}

function DashboardEmpty({ children }) {
  return <div className="tb-dashboard-empty">{children}</div>;
}

function ProgressRing({ value }) {
  const percent = Math.max(0, Math.min(100, value || 0));

  return (
    <div
      className="tb-dashboard-progress-ring"
      style={{ "--progress-value": `${percent}%` }}
      role="img"
      aria-label={`${percent}% of roadmap activities completed`}
    >
      <div>
        <strong>{percent}%</strong>
        <span>completed</span>
      </div>
    </div>
  );
}

function MetricCard({ label, value, note }) {
  return (
    <article className="tb-dashboard-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function ActivityHistory({ history }) {
  if (!Array.isArray(history)) return null;

  const maximum = Math.max(0, ...history.map((week) => week.totalEvents || 0));

  const totalEvents = history.reduce(
    (sum, week) => sum + (week.totalEvents || 0),
    0,
  );

  const started = history.reduce((sum, week) => sum + week.startedCount, 0);

  const evidenceSubmitted = history.reduce(
    (sum, week) => sum + week.evidenceSubmittedCount,
    0,
  );

  const completed = history.reduce((sum, week) => sum + week.completedCount, 0);

  return (
    <section className="tb-dashboard-panel">
      <div className="tb-dashboard-section-heading">
        <div>
          <span className="tb-dashboard-eyebrow">RECORDED ACTIVITY</span>
          <h2>Career momentum</h2>
          <p>Activity events recorded during the last six calendar weeks.</p>
        </div>

        <strong className="tb-dashboard-total">{totalEvents} events</strong>
      </div>

      {totalEvents > 0 ? (
        <>
          <div
            className="tb-dashboard-activity-chart"
            role="list"
            aria-label="Weekly roadmap activity"
          >
            {history.map((week) => {
              const count = week.totalEvents || 0;

              const height = maximum ? Math.max(5, (count / maximum) * 100) : 0;

              return (
                <div
                  className="tb-dashboard-activity-week"
                  key={week.weekStart}
                  role="listitem"
                  aria-label={`${week.label}: ${count} events`}
                  title={`${week.label}: ${count} events`}
                >
                  <span className="tb-dashboard-activity-count">
                    {count || ""}
                  </span>

                  <div className="tb-dashboard-activity-bar-track">
                    <span style={{ height: `${height}%` }} />
                  </div>

                  <small>{week.label}</small>
                </div>
              );
            })}
          </div>

          <div className="tb-dashboard-activity-legend">
            <span>Started: {started}</span>
            <span>Evidence submitted: {evidenceSubmitted}</span>
            <span>Completed: {completed}</span>
          </div>
        </>
      ) : (
        <DashboardEmpty>
          No roadmap activity has been recorded in this period yet. Starting an
          activity or submitting evidence will appear here.
        </DashboardEmpty>
      )}
    </section>
  );
}

function NextActionPanel({ action }) {
  const reasonLabels = {
    continue_in_progress_activity:
      "You already started this activity. Continue from where you left off.",
    next_eligible_activity:
      "This activity is available and its required prerequisites are satisfied.",
  };

  return (
    <section className="tb-dashboard-panel tb-dashboard-next-action">
      <div className="tb-dashboard-section-heading">
        <div>
          <span className="tb-dashboard-eyebrow">RECOMMENDED NEXT ACTION</span>
          <h2>Your next step</h2>
        </div>
      </div>

      {action ? (
        <>
          <div className="tb-dashboard-action-label">
            {action.action === "continue"
              ? "Continue where you left off"
              : "Ready to start"}
          </div>

          <h3>{action.title}</h3>

          {action.actionLabel ? <p>{action.actionLabel}</p> : null}

          <small>
            {reasonLabels[action.reason] ||
              "Based on your current roadmap progress."}
          </small>

          <Link className="tb-dashboard-primary-link" to="/roadmap">
            Open career roadmap →
          </Link>
        </>
      ) : (
        <DashboardEmpty>
          There is no currently available activity to recommend. Your roadmap
          may be complete, or all remaining activities may still have unmet
          prerequisites.
          <Link to="/roadmap">Review your roadmap →</Link>
        </DashboardEmpty>
      )}
    </section>
  );
}

function SkillProgressPanel({ skills }) {
  if (!skills) return null;

  return (
    <section className="tb-dashboard-panel">
      <div className="tb-dashboard-section-heading">
        <div>
          <span className="tb-dashboard-eyebrow">PUBLISHED ROLE SKILLS</span>
          <h2>Skill progress</h2>
          <p>
            Progress is derived from roadmap nodes linked to published skills.
          </p>
        </div>

        <strong className="tb-dashboard-total">
          {skills.completed}/{skills.total}
        </strong>
      </div>

      {!skills.items?.length ? (
        <DashboardEmpty>
          No published skills are currently linked to this roadmap's nodes.
        </DashboardEmpty>
      ) : (
        <div className="tb-dashboard-skill-list">
          {skills.items.map((skill) => (
            <article className="tb-dashboard-skill-item" key={skill.skillId}>
              <div className="tb-dashboard-skill-heading">
                <div>
                  <strong>{skill.name}</strong>
                  <small>{skill.category}</small>
                </div>

                <StatePill state={skill.status} />
              </div>

              <div
                className="tb-dashboard-skill-track"
                role="progressbar"
                aria-label={`${skill.name} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={skill.progressPercentage}
              >
                <span
                  style={{
                    width: `${skill.progressPercentage}%`,
                  }}
                />
              </div>

              <small className="tb-dashboard-skill-count">
                {skill.completedActivityCount} of {skill.linkedActivityCount}{" "}
                linked activities completed
              </small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ProjectProgressPanel({ projects }) {
  if (!projects) return null;

  const capstone =
    projects.items?.find((project) => project.isCapstone) || null;

  return (
    <section className="tb-dashboard-panel">
      <div className="tb-dashboard-section-heading">
        <div>
          <span className="tb-dashboard-eyebrow">BUILD AND DEMONSTRATE</span>
          <h2>Projects and capstone</h2>
          <p>Status of project activities in your accepted roadmap.</p>
        </div>

        <strong className="tb-dashboard-total">
          {projects.completed}/{projects.total}
        </strong>
      </div>

      {projects.items?.length ? (
        <div className="tb-dashboard-project-list">
          {projects.items.map((project) => (
            <article className="tb-dashboard-project-card" key={project.nodeId}>
              <div>
                <span className="tb-dashboard-project-type">
                  {project.isCapstone ? "CAPSTONE PROJECT" : "PROJECT"}
                </span>

                <h3>{project.title}</h3>
                <p>{project.description}</p>
              </div>

              <StatePill state={project.state} />
            </article>
          ))}
        </div>
      ) : (
        <DashboardEmpty>
          No project-type activities are currently included in this roadmap.
        </DashboardEmpty>
      )}

      {capstone ? (
        <div className="tb-dashboard-capstone">
          <div>
            <span className="tb-dashboard-eyebrow">CAPSTONE MILESTONE</span>

            <h3>{capstone.title}</h3>
            <p>{capstone.description}</p>
          </div>

          <StatePill state={capstone.state} />
        </div>
      ) : null}
    </section>
  );
}

function MilestonePanel({ milestones }) {
  if (!milestones) return null;

  return (
    <section className="tb-dashboard-panel">
      <div className="tb-dashboard-section-heading">
        <div>
          <span className="tb-dashboard-eyebrow">CAREER CHECKPOINTS</span>
          <h2>Milestone progress</h2>
          <p>Assessments, interview readiness and job-readiness activities.</p>
        </div>

        <strong className="tb-dashboard-total">
          {milestones.completed}/{milestones.total}
        </strong>
      </div>

      {milestones.items?.length ? (
        <div className="tb-dashboard-milestone-list">
          {milestones.items.map((milestone) => (
            <article className="tb-dashboard-milestone" key={milestone.nodeId}>
              <div>
                <strong>{milestone.title}</strong>
                <small>{milestone.nodeType.replaceAll("_", " ")}</small>
              </div>

              <StatePill state={milestone.state} />
            </article>
          ))}
        </div>
      ) : (
        <DashboardEmpty>
          No assessment or career-readiness milestones were returned for this
          roadmap.
        </DashboardEmpty>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { getToken } = useAuth();
  const { user } = useUser();

  const [account, setAccount] = useState(null);
  const [roadmapState, setRoadmapState] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [roadmapError, setRoadmapError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(
    async (signal) => {
      setLoading(true);
      setError("");
      setRoadmapError("");
      setAnalytics(null);
      setRoadmapState(null);

      try {
        const token = await getToken();

        if (!token) {
          throw new Error(
            "Your signed-in session is not ready. Please try again.",
          );
        }

        const accountResult = await apiRequest("/me", {
          token,
          signal,
        });

        setAccount(accountResult);

        const currentRoadmap = await apiRequest("/roadmaps/current", {
          token,
          signal,
        });

        setRoadmapState(currentRoadmap);

        // Analytics are already included in the persisted roadmap summary.
        setAnalytics(currentRoadmap?.roadmap?.progress?.analytics || null);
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

  if (loading) {
    return <PageLoader label="Loading your career workspace" />;
  }

  if (!account) {
    return (
      <div className="tb-dashboard-error">
        <InlineError
          message={error || "Your career workspace could not be loaded."}
        />

        <button
          className="tb-dashboard-primary-link"
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!account.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  const profile = account.profile || {};
  const displayName = profile.preferredName || user?.firstName || "there";

  const careerDirection =
    roadmapState?.role?.title ||
    profile.targetRole?.trim() ||
    profile.targetInterest?.trim() ||
    "No career direction selected";

  const progress = roadmapState?.roadmap?.progress;

  const completionPercent = progress?.completionPercentage ?? 0;

  const completedActivities = progress?.completedNodeCount || 0;
  const totalActivities = progress?.totalNodeCount || 0;

  const skills = analytics?.skills;
  const projects = analytics?.projects;
  const milestones = analytics?.milestones;

  const now = new Date();

  return (
    <div className="tb-dashboard-page">
      <header className="tb-dashboard-header">
        <div>
          <span className="tb-dashboard-date">{dashboardDate(now)}</span>
          <h1>
            {greetingForHour(now.getHours())}, {displayName}
          </h1>
          <p>
            Your career direction and progress, based on your saved roadmap.
          </p>
        </div>

        <Link className="tb-dashboard-header-link" to="/roadmap">
          Open career roadmap
          <span aria-hidden="true">→</span>
        </Link>
      </header>

      {error ? (
        <InlineError
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : null}

      {roadmapError ? (
        <InlineError
          message={`Some roadmap analytics could not be loaded: ${roadmapError}`}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : null}

      {roadmapState?.status === "no_active_goal" ? (
        <section className="tb-dashboard-no-roadmap">
          <span className="tb-dashboard-eyebrow">GET STARTED</span>
          <h2>Choose your career direction</h2>
          <p>
            Select a published role to connect a career goal and create your
            personalized roadmap.
          </p>
          <Link className="tb-dashboard-primary-link" to="/career-selection">
            Choose career direction →
          </Link>
        </section>
      ) : null}

      {roadmapState?.status === "ready_to_create" ? (
        <section className="tb-dashboard-no-roadmap">
          <span className="tb-dashboard-eyebrow">ROLE SELECTED</span>
          <h2>Your roadmap is ready to create</h2>
          <p>
            Your selected career direction is {careerDirection}. Create your
            personalized roadmap to start tracking progress.
          </p>
          <Link className="tb-dashboard-primary-link" to="/roadmap">
            Create my roadmap →
          </Link>
        </section>
      ) : null}

      {roadmapState?.status === "career_path_unavailable" ||
      roadmapState?.status === "graph_not_published" ? (
        <section className="tb-dashboard-no-roadmap">
          <span className="tb-dashboard-eyebrow">ROADMAP UNAVAILABLE</span>
          <h2>Your current roadmap cannot be created</h2>
          <p>
            {roadmapState.message ||
              "The saved career path is not currently available."}
          </p>
          <Link className="tb-dashboard-primary-link" to="/roles">
            Explore roles →
          </Link>
        </section>
      ) : null}

      {roadmapState?.status === "ready" && progress ? (
        <>
          <section className="tb-dashboard-progress-hero">
            <div className="tb-dashboard-progress-main">
              <div>
                <span className="tb-dashboard-eyebrow">
                  YOUR CAREER ROADMAP
                </span>
                <h2>{careerDirection}</h2>
                <p>
                  {completedActivities} of {totalActivities} roadmap activities
                  completed.
                </p>
              </div>

              <ProgressRing value={completionPercent} />
            </div>

            <div className="tb-dashboard-metric-grid">
              <MetricCard
                label="Activities completed"
                value={`${completedActivities}/${totalActivities}`}
                note={`${progress.inProgressNodeCount || 0} currently in progress`}
              />

              <MetricCard
                label="Skills completed"
                value={`${skills?.completed ?? 0}/${skills?.total ?? 0}`}
                note={`${skills?.inProgress ?? 0} in progress`}
              />

              <MetricCard
                label="Projects completed"
                value={`${projects?.completed ?? 0}/${projects?.total ?? 0}`}
                note="Based on roadmap project nodes"
              />

              <MetricCard
                label="Milestones completed"
                value={`${milestones?.completed ?? 0}/${milestones?.total ?? 0}`}
                note="Assessment and career milestones"
              />
            </div>
          </section>

          {analytics?.nextRecommendedAction ? (
            <NextActionPanel action={analytics.nextRecommendedAction} />
          ) : (
            <NextActionPanel action={null} />
          )}

          {analytics ? (
            <div className="tb-dashboard-analytics-grid">
              <ActivityHistory history={analytics.activityHistory} />
              <MilestonePanel milestones={milestones} />
              <SkillProgressPanel skills={skills} />
              <ProjectProgressPanel projects={projects} />
            </div>
          ) : (
            <section className="tb-dashboard-panel">
              <DashboardEmpty>
                Your roadmap progress summary is available. Detailed skill,
                project and activity analytics could not be loaded. Use the
                retry control above to reload.
              </DashboardEmpty>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
