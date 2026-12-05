import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { CAREER_GOAL_OPTIONS } from "@talentbridge/contracts";
import { InlineError, PageLoader } from "../../components/Feedback.jsx";
import { TalentBridgeLogo } from "../../components/ui/TalentBridgeLogo.jsx";
import { ThemeToggle } from "../../context/ThemeContext.jsx";
import { apiRequest } from "../../lib/api.js";
import { useCareerState } from "../../lib/career-state.jsx";
import {
  resolveIndustryForRole,
  resolveInitialCareerSelection,
} from "../../lib/career-selection-helpers.js";

const GOAL_DESCRIPTIONS = {
  senior_growth: {
    description: "Level up your skills, scope, and impact.",
    icon: "↗",
  },
  next_opportunity: {
    description: "Discover a role that better fits your ambitions.",
    icon: "▱",
  },
  career_direction: {
    description: "Find where your strengths could take you next.",
    icon: "⇄",
  },
};

function ShieldIcon() {
  return (
    <svg
      className="h-4 w-4 text-[var(--color-primary)]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3 5 6v6c0 5 3.5 8 7 9 3.5-1 7-4 7-9V6l-7-3Z" />
      <path d="m9.5 12 1.8 1.8 3.7-3.8" />
    </svg>
  );
}

export default function CareerSelectionPage() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshCareerState } = useCareerState();

  const requestedRoleId = searchParams.get("roleId") || "";
  const requestedIndustryId = searchParams.get("industryId") || "";

  const [roles, setRoles] = useState([]);
  const [profile, setProfile] = useState(null);
  const [goalType, setGoalType] = useState("");
  const [roleId, setRoleId] = useState("");
  const [industryId, setIndustryId] = useState("");
  const [targetTimeline, setTargetTimeline] = useState("");
  const [workPreferences, setWorkPreferences] = useState([]);
  const [handoffApplied, setHandoffApplied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(
    async (signal) => {
      try {
        const token = await getToken();

        const [roleResult, profileResult, goalResult] = await Promise.all([
          apiRequest("/roles?page=1&limit=24", { token, signal }),
          apiRequest("/profile", { token, signal }),
          apiRequest("/career-goals/current", { token, signal }),
        ]);

        if (!profileResult.onboardingCompleted) {
          navigate("/onboarding", { replace: true });
          return;
        }

        const availableRoles = roleResult.items || [];
        const activeGoal = goalResult.goal ?? null;
        const currentProfile = profileResult.profile || null;

        setRoles(availableRoles);
        setProfile(currentProfile);

        setGoalType(
          activeGoal?.goalType || currentProfile?.mainGoal || "",
        );

        setTargetTimeline(
          activeGoal?.targetTimeline ||
            currentProfile?.targetTimeline ||
            "",
        );

        setWorkPreferences(
          Array.isArray(currentProfile?.workPreferences)
            ? currentProfile.workPreferences
            : [],
        );

        const resolved = resolveInitialCareerSelection({
          availableRoles,
          activeGoal,
          requestedRoleId,
          requestedIndustryId,
        });

        setRoleId(resolved.roleId);
        setIndustryId(resolved.industryId);
        setHandoffApplied(resolved.source === "marketplace_handoff");

        setError("");
      } catch (requestError) {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken, navigate, requestedIndustryId, requestedRoleId],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const selectedRole = useMemo(
    () => roles.find((role) => role.roleId === roleId) || null,
    [roles, roleId],
  );

  const displayName =
    profile?.preferredName || user?.firstName || "there";

  function handleRoleChange(nextRoleId) {
    setRoleId(nextRoleId);
    setHandoffApplied(false);

    const nextRole = roles.find((role) => role.roleId === nextRoleId) || null;
    setIndustryId(resolveIndustryForRole(nextRole));
  }

  async function submit(event) {
    event.preventDefault();

    setError("");
    setNotice("");

    if (!goalType || !selectedRole) {
      setError("Choose your main goal and a published role to continue.");
      return;
    }

    const effectiveIndustryId =
      industryId || resolveIndustryForRole(selectedRole);

    if (
      !effectiveIndustryId ||
      !selectedRole.industries?.some(
        (industry) => industry.industryId === effectiveIndustryId,
      )
    ) {
      setError("Choose the industry you want to associate with this role.");
      return;
    }

    setSaving(true);

    let careerGoalSaved = false;

    try {
      const token = await getToken();

      const pathResult = await apiRequest(
        `/roles/${encodeURIComponent(selectedRole.roleId)}/path`,
        { token },
      );

      if (!pathResult.path?.rolePathVersionId) {
        throw new Error(
          "This role does not have a complete published career path reference yet.",
        );
      }

      await apiRequest("/career-goals/current", {
        token,
        method: "PUT",
        body: {
          industryId: effectiveIndustryId,
          roleId: selectedRole.roleId,
          rolePathVersionId: pathResult.path.rolePathVersionId,
          goalType,
          targetTimeline: targetTimeline.trim(),
          workPreferences,
          selectionSource: handoffApplied
            ? "career_directory"
            : "career_selection",
        },
      });

      careerGoalSaved = true;

      setNotice(
        "Career direction saved. Syncing your role tree and next best action…",
      );

      const roadmapResult = await apiRequest("/roadmaps/current", {
        token,
        method: "POST",
      });

      if (!roadmapResult?.roadmap?.id) {
        throw new Error(
          "The roadmap service did not return a valid personalized roadmap. Please retry from Career Roadmap.",
        );
      }

      await refreshCareerState().catch(() => {});

      navigate("/roadmap", {
        replace: true,
        state: {
          careerSelectionCompleted: true,
        },
      });
    } catch (requestError) {
      if (requestError.name === "AbortError") {
        return;
      }

      if (careerGoalSaved) {
        setError(
          `Your career direction was saved, but roadmap creation did not finish: ${requestError.message} You can retry by submitting this selection again or opening Career Roadmap.`,
        );
      } else {
        setError(requestError.message);
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading career selection" />;
  }

  const singleIndustry =
    selectedRole?.industries?.length === 1 ? selectedRole.industries[0] : null;

  return (
    <main className="tb-onboarding-page tb-career-selection-page">
      <aside className="tb-onboarding-aside">
        <TalentBridgeLogo variant="dark" size="lg" className="w-max" />

        <div className="tb-onboarding-aside-copy">
          <div className="tb-onboard-aside-eyebrow">
            CAREER DIRECTION
          </div>

          <h2>
            Choose or switch your active role track, {displayName}.
          </h2>

          <p>
            Your saved onboarding preferences are already filled in. Confirm a
            published role track to activate or switch your Role Tree, Skill Gap
            Engine, and Next Best Action.
          </p>
        </div>

        <div className="tb-onboarding-privacy">
          <ShieldIcon />
          <strong>Your career. Your data. Your choice.</strong>
          <p>
            You can switch role tracks later. Your previous selections remain
            safely recorded in your career history.
          </p>
        </div>
      </aside>

      <section className="tb-onboarding-main">
        <div className="tb-onboarding-topline">
          <span>Career selection</span>
          <div className="flex items-center gap-4">
            <Link to="/roles">Browse roles</Link>
            <Link to="/dashboard">Back to workspace</Link>
            <ThemeToggle className="h-9 w-9" />
          </div>
        </div>

        <div className="tb-onboarding-progress">
          <span style={{ width: "100%" }} />
        </div>

        <form className="tb-onboarding-content" onSubmit={submit}>
          <div className="tb-onboard-heading">
            <div className="tb-onboard-eyebrow">ACTIVE ROLE TRACK</div>

            <h1>Confirm your target direction, {displayName}</h1>

            <p>
              {handoffApplied && selectedRole
                ? `${selectedRole.title} has been pre-selected from the Role Marketplace. Review your goal and timeline, then save to initialize your roadmap.`
                : "Choose a published role track from the TalentBridge catalogue. Your goal and timeline stay synced with your profile."}
            </p>
          </div>

          <div className="tb-onboard-field-label">
            What&apos;s your main goal right now?
          </div>

          <div
            className="tb-onboard-goals"
            role="radiogroup"
            aria-label="Main career goal"
          >
            {CAREER_GOAL_OPTIONS.map(([value, title]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={goalType === value}
                className={`tb-onboard-goal ${
                  goalType === value ? "selected" : ""
                }`}
                onClick={() => setGoalType(value)}
              >
                <span className="tb-onboard-goal-icon">
                  {GOAL_DESCRIPTIONS[value]?.icon || "◇"}
                </span>

                <span>
                  <strong>{title}</strong>
                  <small>
                    {GOAL_DESCRIPTIONS[value]?.description}
                  </small>
                </span>

                <span className="tb-onboard-radio" />
              </button>
            ))}
          </div>

          <div className="tb-onboard-grid tb-onboard-direction-fields">
            <label
              className="field tb-onboard-field tb-onboard-span"
              htmlFor="careerSelectionRole"
            >
              <span>Published role track *</span>

              <select
                id="careerSelectionRole"
                className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                value={roleId}
                required
                onChange={(event) =>
                  handleRoleChange(event.target.value)
                }
                disabled={!roles.length}
              >
                <option value="">
                  {roles.length
                    ? "Choose a published role"
                    : "No published roles available yet"}
                </option>

                {roles.map((role) => (
                  <option key={role.roleId} value={role.roleId}>
                    {role.title} —{" "}
                    {role.industries
                      .map((industry) => industry.name)
                      .join(", ")}
                  </option>
                ))}
              </select>

              {selectedRole ? (
                <small className="tb-career-selection-role-summary">
                  {selectedRole.summary}
                </small>
              ) : null}
            </label>

            {singleIndustry ? (
              <div className="tb-onboard-span rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                Industry automatically linked:{" "}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {singleIndustry.name}
                </strong>
              </div>
            ) : (
              <label
                className="field tb-onboard-field tb-onboard-span"
                htmlFor="careerSelectionIndustry"
              >
                <span>Which industry best describes this direction? *</span>

                <select
                  id="careerSelectionIndustry"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  value={industryId}
                  required
                  onChange={(event) => setIndustryId(event.target.value)}
                  disabled={!selectedRole?.industries?.length}
                >
                  <option value="">
                    {selectedRole
                      ? selectedRole.industries.length
                        ? "Choose an industry"
                        : "No published industry available"
                      : "Choose a role first"}
                  </option>

                  {(selectedRole?.industries || []).map((industry) => (
                    <option
                      key={industry.industryId}
                      value={industry.industryId}
                    >
                      {industry.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label
              className="field tb-onboard-field tb-onboard-span"
              htmlFor="careerSelectionTimeline"
            >
              <span>Target timeline</span>

              <input
                id="careerSelectionTimeline"
                className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                value={targetTimeline}
                maxLength="80"
                onChange={(event) =>
                  setTargetTimeline(event.target.value)
                }
                placeholder="For example: In the next 3–6 months"
              />
            </label>
          </div>

          {!roles.length ? (
            <div className="tb-career-selection-catalogue-note">
              <strong>Role catalogue preparation is in progress.</strong>

              <span>
                Only roles with reviewed source information and a published
                career path can be selected. Browse the Industry Library while
                the catalogue is being curated.
              </span>

              <Link to="/industries">Explore industries →</Link>
            </div>
          ) : null}

          <InlineError message={error} />

          {notice ? (
            <div className="form-success" role="status">
              {notice}
            </div>
          ) : null}

          <div className="tb-onboarding-actions">
            <Link className="tb-onboarding-back" to="/roles">
              ← Back to roles
            </Link>

            <button
              className="tb-onboarding-primary"
              type="submit"
              disabled={saving || !roles.length}
            >
              {saving ? "Saving & building roadmap…" : "Activate role track"}{" "}
              <span>→</span>
            </button>
          </div>

          <p className="tb-onboarding-bottom-note">
            Role information is based on published catalogue content.
            Availability and hiring outcomes are not guaranteed.
          </p>
        </form>
      </section>
    </main>
  );
}
