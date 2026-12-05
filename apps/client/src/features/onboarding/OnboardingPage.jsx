import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth, useUser } from "@clerk/react";
import { useNavigate } from "react-router-dom";
import {
  CURRENT_STATUS_OPTIONS,
  EDUCATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  CAREER_GOAL_OPTIONS,
} from "@talentbridge/contracts";
import { InlineError, PageLoader } from "../../components/Feedback.jsx";
import { TalentBridgeLogo } from "../../components/ui/TalentBridgeLogo.jsx";
import { ThemeToggle } from "../../context/ThemeContext.jsx";
import { apiRequest } from "../../lib/api.js";
import { useCareerState } from "../../lib/career-state.jsx";
import {
  matchPublishedRoleByTitleOrId,
  resolveIndustryForRole,
} from "../../lib/career-selection-helpers.js";
import { extractRequirementSkillLabel } from "../career-directory/catalog-display.js";

const GOAL_DETAILS = {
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

const MAIN_GOALS = CAREER_GOAL_OPTIONS.map(([value, title]) => ({
  value,
  title,
  ...GOAL_DETAILS[value],
}));

const STEP_META = [
  { title: "Your starting point", subtitle: "Experience & background" },
  { title: "Your direction", subtitle: "Goal & published track" },
  { title: "Your skills", subtitle: "Claimed skills & pace" },
  { title: "Activate workspace", subtitle: "Review & initialize" },
];

const CUSTOM_ROLE_SENTINEL = "__custom__";

const initialForm = {
  preferredName: "",
  currentStatus: "",
  highestEducation: "",
  experienceLevel: "",
  location: "",
  mainGoal: "",
  targetRole: "",
  targetTimeline: "",
  workPreferences: [],
  strengths: [],
  strengthsNotes: "",
  targetInterest: "",
  constraints: "",
  weeklyAvailabilityHours: "",
  careerPreferences: "",
  profilePersonalizationConsent: false,
};

function editableProfile(profile = {}) {
  return {
    ...initialForm,
    preferredName: profile.preferredName || "",
    currentStatus: profile.currentStatus || "",
    highestEducation: profile.highestEducation || "",
    experienceLevel: profile.experienceLevel || "",
    location: profile.location || "",
    mainGoal: profile.mainGoal || "",
    targetRole: profile.targetRole || "",
    targetTimeline: profile.targetTimeline || "",
    workPreferences: Array.isArray(profile.workPreferences)
      ? profile.workPreferences
      : [],
    strengths: Array.isArray(profile.strengths) ? profile.strengths : [],
    strengthsNotes: profile.strengthsNotes || "",
    targetInterest: profile.targetInterest || "",
    constraints: profile.constraints || "",
    weeklyAvailabilityHours: profile.weeklyAvailabilityHours ?? "",
    careerPreferences: profile.careerPreferences || "",
    profilePersonalizationConsent: Boolean(
      profile.profilePersonalizationConsent,
    ),
  };
}

function ShieldIcon({ className = "h-4 w-4 shrink-0 text-[var(--color-primary)]" }) {
  return (
    <svg
      className={className}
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

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  required = false,
}) {
  return (
    <label className="field tb-onboard-field" htmlFor={id}>
      <span>
        {label}
        {required ? <i> *</i> : null}
      </span>
      <select
        id={id}
        className="bg-[var(--input-bg)] text-[var(--text-primary)]"
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Choose an option</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

function StepHeading({ eyebrow, title, description }) {
  return (
    <div className="tb-onboard-heading">
      <div className="tb-onboard-eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

function FormStep({ number, title, description, children }) {
  return (
    <section className="tb-onboard-section">
      <div className="tb-onboard-section-head">
        <span className="tb-onboard-section-number">{number}</span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function formatOption(value, options) {
  return options.find(([key]) => key === value)?.[1] || value || "";
}

export default function OnboardingPage() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const navigate = useNavigate();
  const { refreshCareerState } = useCareerState();

  const [form, setForm] = useState({
    ...initialForm,
    preferredName: user?.firstName || "",
  });
  const [publishedRoles, setPublishedRoles] = useState([]);
  const [selectedRoleChoice, setSelectedRoleChoice] = useState("");
  const [selectedIndustryId, setSelectedIndustryId] = useState("");
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [starterSkillsByRoleId, setStarterSkillsByRoleId] = useState({});

  const load = useCallback(
    async (signal) => {
      try {
        const token = await getToken();
        const [meResult, rolesResult] = await Promise.all([
          apiRequest("/me", { token, signal }),
          apiRequest("/roles?page=1&limit=24", { token, signal }).catch(() => ({
            items: [],
          })),
        ]);

        if (meResult.onboardingCompleted) {
          navigate("/dashboard", { replace: true });
          return;
        }

        const availableRoles = rolesResult?.items || [];
        setPublishedRoles(availableRoles);

        if (meResult.profile) {
          const nextForm = editableProfile(meResult.profile);
          setForm(nextForm);
          const savedStep = Number(meResult.profile.onboardingStep || 1);
          setStep(Math.min(4, Math.max(1, savedStep)));

          const matched = matchPublishedRoleByTitleOrId(availableRoles, {
            selectedRoleId: meResult.profile.selectedRoleId,
            targetRole: nextForm.targetRole,
          });
          if (matched) {
            setSelectedRoleChoice(matched.roleId);
            setSelectedIndustryId(
              resolveIndustryForRole(matched, meResult.profile.selectedIndustryId),
            );
          } else if (nextForm.targetRole.trim()) {
            setSelectedRoleChoice(CUSTOM_ROLE_SENTINEL);
            setSelectedIndustryId("");
          } else if (availableRoles.length === 1) {
            // Single live track available: pre-highlight it cleanly so new users avoid friction
            const soleRole = availableRoles[0];
            setSelectedRoleChoice(soleRole.roleId);
            setSelectedIndustryId(resolveIndustryForRole(soleRole));
            setForm((prev) => ({ ...prev, targetRole: soleRole.title }));
          }
        } else if (availableRoles.length === 1) {
          const soleRole = availableRoles[0];
          setSelectedRoleChoice(soleRole.roleId);
          setSelectedIndustryId(resolveIndustryForRole(soleRole));
          setForm((prev) => ({
            ...prev,
            preferredName: prev.preferredName || user?.firstName || "",
            targetRole: soleRole.title,
          }));
        }
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        setLoading(false);
      }
    },
    [getToken, navigate, user?.firstName],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const selectedPublishedRole = useMemo(
    () =>
      selectedRoleChoice && selectedRoleChoice !== CUSTOM_ROLE_SENTINEL
        ? publishedRoles.find((role) => role.roleId === selectedRoleChoice) || null
        : null,
    [publishedRoles, selectedRoleChoice],
  );

  // Load canonical starter skills for the selected published role so users can
  // add recognized role skills in 1 tap on Step 3 without guessing skill names.
  useEffect(() => {
    const roleId = selectedPublishedRole?.roleId;
    if (!roleId || starterSkillsByRoleId[roleId]) return undefined;

    const controller = new AbortController();
    let active = true;

    (async () => {
      try {
        const token = await getToken();
        const result = await apiRequest(
          `/roles/${encodeURIComponent(roleId)}/path`,
          { token, signal: controller.signal },
        );
        if (!active) return;
        const rawSkills = Array.isArray(result?.path?.skills)
          ? result.path.skills
          : [];
        const uniqueNames = [];
        const seen = new Set();
        for (const item of rawSkills) {
          const name = extractRequirementSkillLabel(item);
          const key = name.toLowerCase();
          if (name && !seen.has(key)) {
            seen.add(key);
            uniqueNames.push(name);
          }
          if (uniqueNames.length >= 10) break;
        }
        setStarterSkillsByRoleId((prev) => ({ ...prev, [roleId]: uniqueNames }));
      } catch {
        // Starter skill chips are optional enhancement; fail silently
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [getToken, selectedPublishedRole?.roleId, starterSkillsByRoleId]);

  const availableStarterSkills = useMemo(() => {
    const roleId = selectedPublishedRole?.roleId;
    if (!roleId) return [];
    const list = starterSkillsByRoleId[roleId] || [];
    const addedSet = new Set(form.strengths.map((item) => item.toLowerCase()));
    return list.filter((skill) => !addedSet.has(skill.toLowerCase()));
  }, [form.strengths, selectedPublishedRole?.roleId, starterSkillsByRoleId]);

  const displayName = useMemo(
    () => form.preferredName.trim() || user?.firstName || "there",
    [form.preferredName, user?.firstName],
  );

  function update(key, value) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function handleRoleTrackSelection(choiceValue) {
    setSelectedRoleChoice(choiceValue);
    setError("");
    if (choiceValue === CUSTOM_ROLE_SENTINEL) {
      setSelectedIndustryId("");
      update("targetRole", "");
      return;
    }

    const matched = publishedRoles.find((role) => role.roleId === choiceValue);
    if (matched) {
      update("targetRole", matched.title);
      setSelectedIndustryId(resolveIndustryForRole(matched));
    } else {
      setSelectedIndustryId("");
    }
  }

  function addSkillValue(rawValue) {
    const value = String(rawValue || "").trim().replace(/,$/, "");
    if (!value) return false;
    if (value.length > 60) {
      setError("Each skill must be 60 characters or fewer.");
      return false;
    }
    if (
      form.strengths.some((item) => item.toLowerCase() === value.toLowerCase())
    ) {
      return true;
    }
    if (form.strengths.length >= 30) {
      setError("You can add up to 30 skills.");
      return false;
    }
    update("strengths", [...form.strengths, value]);
    setError("");
    return true;
  }

  function addSkill(event) {
    event?.preventDefault();
    if (addSkillValue(skillInput)) {
      setSkillInput("");
    }
  }

  function removeSkill(value) {
    update(
      "strengths",
      form.strengths.filter((item) => item !== value),
    );
  }

  function validateStep() {
    if (step === 1) {
      if (
        !form.currentStatus ||
        !form.highestEducation ||
        !form.experienceLevel
      ) {
        setError(
          "Complete your current situation, education and experience to continue.",
        );
        return false;
      }
    }
    if (step === 2) {
      if (!form.mainGoal) {
        setError("Choose your main career goal to continue.");
        return false;
      }
      if (selectedPublishedRole) {
        const effectiveIndustry =
          selectedIndustryId || resolveIndustryForRole(selectedPublishedRole);
        if (!effectiveIndustry) {
          setError("Choose the industry for your selected role track.");
          return false;
        }
      } else if (!form.targetRole.trim()) {
        setError("Select a published role track or enter a custom target role to continue.");
        return false;
      }
    }
    setError("");
    return true;
  }

  function buildPayload(nextStep) {
    return {
      ...form,
      targetRole: selectedPublishedRole
        ? selectedPublishedRole.title
        : form.targetRole.trim(),
      weeklyAvailabilityHours:
        form.weeklyAvailabilityHours === ""
          ? undefined
          : Number(form.weeklyAvailabilityHours),
      onboardingStep: nextStep,
    };
  }

  async function persistDraft(nextStep) {
    const token = await getToken();
    await apiRequest("/profile", {
      token,
      method: "PUT",
      body: buildPayload(nextStep),
    });
  }

  async function continueStep(event) {
    event.preventDefault();
    if (!validateStep()) return;
    setSaving(true);
    try {
      await persistDraft(Math.min(4, step + 1));
      setStep((current) => Math.min(4, current + 1));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveAndExit() {
    setSaving(true);
    setError("");
    try {
      await persistDraft(step);
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function completeOnboarding(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setStatusMessage("Saving your career profile…");
    try {
      const token = await getToken();
      const payload = buildPayload(4);
      await apiRequest("/onboarding", { token, method: "PUT", body: payload });

      // Coherent one-pass activation: if the user selected a published role track,
      // persist their canonical CareerGoal AND initialize their Role Tree immediately
      // so they never have to re-enter goals on /career-selection.
      if (selectedPublishedRole) {
        const effectiveIndustryId =
          selectedIndustryId || resolveIndustryForRole(selectedPublishedRole);

        if (effectiveIndustryId) {
          setStatusMessage(`Activating ${selectedPublishedRole.title} role tree & skill gaps…`);
          const pathResult = await apiRequest(
            `/roles/${encodeURIComponent(selectedPublishedRole.roleId)}/path`,
            { token },
          );

          if (pathResult?.path?.rolePathVersionId) {
            await apiRequest("/career-goals/current", {
              token,
              method: "PUT",
              body: {
                industryId: effectiveIndustryId,
                roleId: selectedPublishedRole.roleId,
                rolePathVersionId: pathResult.path.rolePathVersionId,
                goalType: form.mainGoal,
                targetTimeline: form.targetTimeline.trim(),
                workPreferences: form.workPreferences,
                selectionSource: "onboarding",
              },
            });

            await apiRequest("/roadmaps/current", {
              token,
              method: "POST",
            }).catch(() => null);
          }
        }
      }

      await refreshCareerState().catch(() => {});
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
      setStatusMessage("");
    }
  }

  if (loading) return <PageLoader label="Preparing your career workspace" />;

  return (
    <main className="tb-onboarding-page">
      <aside className="tb-onboarding-aside">
        <TalentBridgeLogo variant="dark" size="lg" className="w-max" />
        <div className="tb-onboarding-aside-copy">
          <div className="tb-onboard-aside-eyebrow">
            CAREER OPERATING SYSTEM SETUP
          </div>
          <h2>Set your direction once. Activate your workspace.</h2>
          <p>
            Choose your starting point, target role track, and claimed skills to
            generate your Role Tree, Skill Gaps, and Next Best Action in one pass.
          </p>
        </div>
        <nav className="tb-onboarding-steps" aria-label="Onboarding progress">
          {STEP_META.map((item, index) => {
            const number = index + 1;
            const state =
              number < step
                ? "complete"
                : number === step
                  ? "current"
                  : "upcoming";
            return (
              <button
                key={item.title}
                type="button"
                className={`tb-onboarding-step ${state}`}
                onClick={() => number < step && setStep(number)}
                disabled={number > step}
                aria-current={number === step ? "step" : undefined}
              >
                <span className="tb-onboarding-step-number">
                  {state === "complete" ? "✓" : number}
                </span>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </span>
              </button>
            );
          })}
        </nav>
        <div className="tb-onboarding-privacy">
          <ShieldIcon />
          <strong>Your career. Your data. Your choice.</strong>
          <p>
            Your profile stays private to your signed-in account. You can update
            your details or switch tracks anytime.
          </p>
        </div>
      </aside>

      <section className="tb-onboarding-main">
        <div className="tb-onboarding-topline">
          <span>
            Step {step} of 4 ·{" "}
            {step === 1
              ? "About 2 minutes"
              : step === 2
                ? "Direction & role track"
                : step === 3
                  ? "Claimed skills"
                  : "Ready to launch"}
          </span>
          <div className="flex items-center gap-3">
            <button type="button" onClick={saveAndExit} disabled={saving}>
              Save &amp; exit
            </button>
            <ThemeToggle className="h-9 w-9" />
          </div>
        </div>
        <div
          className="tb-onboarding-progress"
          aria-label={`Step ${step} of 4`}
        >
          <span style={{ width: `${step * 25}%` }} />
        </div>

        {step === 1 && (
          <form className="tb-onboarding-content" onSubmit={continueStep}>
            <StepHeading
              eyebrow="YOUR STARTING POINT"
              title={`Let's start with you, ${displayName}`}
              description="A little context helps anchor your Shared Career State. You can update these details anytime."
            />
            <div className="tb-onboard-grid">
              <label
                className="field tb-onboard-field"
                htmlFor="onboardPreferredName"
              >
                <span>What should we call you?</span>
                <input
                  id="onboardPreferredName"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  autoComplete="given-name"
                  maxLength="80"
                  value={form.preferredName}
                  onChange={(event) =>
                    update("preferredName", event.target.value)
                  }
                  placeholder="Your preferred name"
                />
              </label>
              <label
                className="field tb-onboard-field"
                htmlFor="onboardLocation"
              >
                <span>
                  Where are you based? <small>(optional)</small>
                </span>
                <input
                  id="onboardLocation"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  autoComplete="address-level2"
                  maxLength="120"
                  value={form.location}
                  onChange={(event) => update("location", event.target.value)}
                  placeholder="City or region"
                />
              </label>
              <SelectField
                id="onboardCurrentStatus"
                label="Which best describes you today?"
                value={form.currentStatus}
                options={CURRENT_STATUS_OPTIONS}
                onChange={(value) => update("currentStatus", value)}
                required
              />
              <SelectField
                id="onboardEducation"
                label="What is your highest education level?"
                value={form.highestEducation}
                options={EDUCATION_OPTIONS}
                onChange={(value) => update("highestEducation", value)}
                required
              />
              <div className="tb-onboard-span">
                <SelectField
                  id="onboardExperience"
                  label="How much professional experience do you have?"
                  value={form.experienceLevel}
                  options={EXPERIENCE_OPTIONS}
                  onChange={(value) => update("experienceLevel", value)}
                  required
                />
              </div>
            </div>
            <InlineError message={error} />
            <div className="tb-onboarding-actions">
              <span>* Required fields</span>
              <button
                className="tb-onboarding-primary"
                type="submit"
                disabled={saving}
              >
                {saving ? "Saving…" : "Continue to your direction"}{" "}
                <span>→</span>
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form className="tb-onboarding-content" onSubmit={continueStep}>
            <StepHeading
              eyebrow="YOUR DIRECTION"
              title={`Where would you like to go, ${displayName}?`}
              description="Pick your main career goal and activate a published role track now — no need to enter this twice."
            />
            <div className="tb-onboard-field-label">
              What&apos;s your main goal right now? *
            </div>
            <div
              className="tb-onboard-goals"
              role="radiogroup"
              aria-label="Main career goal"
            >
              {MAIN_GOALS.map((goal) => (
                <button
                  key={goal.value}
                  type="button"
                  role="radio"
                  aria-checked={form.mainGoal === goal.value}
                  className={`tb-onboard-goal ${form.mainGoal === goal.value ? "selected" : ""}`}
                  onClick={() => update("mainGoal", goal.value)}
                >
                  <span className="tb-onboard-goal-icon">{goal.icon}</span>
                  <span>
                    <strong>{goal.title}</strong>
                    <small>{goal.description}</small>
                  </span>
                  <span className="tb-onboard-radio" />
                </button>
              ))}
            </div>

            <div className="tb-onboard-grid tb-onboard-direction-fields">
              <div className="tb-onboard-span space-y-2">
                <label className="field tb-onboard-field" htmlFor="onboardRoleTrack">
                  <span>Target role track *</span>
                  <select
                    id="onboardRoleTrack"
                    className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                    value={selectedRoleChoice}
                    required
                    onChange={(event) => handleRoleTrackSelection(event.target.value)}
                  >
                    <option value="">Choose a role track</option>
                    {publishedRoles.map((role) => (
                      <option key={role.roleId} value={role.roleId}>
                        {role.title} — {role.industries.map((i) => i.name).join(", ")} (Live track)
                      </option>
                    ))}
                    <option value={CUSTOM_ROLE_SENTINEL}>
                      Other role (not published yet — enter custom focus)
                    </option>
                  </select>
                </label>

                {selectedPublishedRole ? (
                  <div className="rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                    <div className="font-semibold text-[var(--color-primary)]">
                      Live track selected · {selectedPublishedRole.title}
                    </div>
                    <p className="mt-0.5 mb-0 text-[var(--text-secondary)]">
                      {selectedPublishedRole.summary} Completing onboarding will automatically
                      initialize your Role Tree, Skill Gaps, and first Next Best Action.
                    </p>
                  </div>
                ) : null}

                {selectedPublishedRole && selectedPublishedRole.industries.length > 1 ? (
                  <label className="field tb-onboard-field" htmlFor="onboardIndustrySelect">
                    <span>Associated industry *</span>
                    <select
                      id="onboardIndustrySelect"
                      className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                      value={selectedIndustryId}
                      required
                      onChange={(event) => setSelectedIndustryId(event.target.value)}
                    >
                      <option value="">Choose an industry</option>
                      {selectedPublishedRole.industries.map((industry) => (
                        <option key={industry.industryId} value={industry.industryId}>
                          {industry.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                {selectedRoleChoice === CUSTOM_ROLE_SENTINEL ? (
                  <label className="field tb-onboard-field" htmlFor="targetRole">
                    <span>Custom target role focus *</span>
                    <input
                      id="targetRole"
                      className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                      maxLength="120"
                      value={form.targetRole}
                      onChange={(event) => update("targetRole", event.target.value)}
                      placeholder="e.g., Data Scientist, Product Manager"
                      required
                    />
                    <small className="text-[var(--text-secondary)]">
                      Custom roles save to your profile preference. You can activate a published
                      Role Tree track anytime from Career Selection.
                    </small>
                  </label>
                ) : null}
              </div>

              <label
                className="field tb-onboard-field tb-onboard-span"
                htmlFor="targetTimeline"
              >
                <span>Your timeline</span>
                <input
                  id="targetTimeline"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  maxLength="80"
                  value={form.targetTimeline}
                  onChange={(event) =>
                    update("targetTimeline", event.target.value)
                  }
                  placeholder="e.g. In the next 3–6 months"
                />
              </label>
            </div>

            <InlineError message={error} />
            <div className="tb-onboarding-actions">
              <button
                className="tb-onboarding-back"
                type="button"
                onClick={() => setStep(1)}
              >
                ← <span>Back</span>
              </button>
              <button
                className="tb-onboarding-primary"
                type="submit"
                disabled={saving}
              >
                {saving ? "Saving…" : "Continue to your skills"}{" "}
                <span>→</span>
              </button>
            </div>
            <p className="tb-onboarding-bottom-note">
              You can update your goal or switch published role tracks anytime.
            </p>
          </form>
        )}

        {step === 3 && (
          <form className="tb-onboarding-content" onSubmit={continueStep}>
            <StepHeading
              eyebrow="YOUR SKILLS"
              title={`What skills do you already bring, ${displayName}?`}
              description="Add skills you claim today so the Skill Gap Engine can distinguish self-reported coverage from verified roadmap proof."
            />
            <FormStep
              number="01"
              title="Your claimed skills"
              description="Tap quick-add track skills below or type any skill you already know. These stay self-reported until evidenced on your roadmap."
            >
              <div className="tb-onboard-skill-entry">
                <input
                  aria-label="Add a skill"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  value={skillInput}
                  maxLength="60"
                  onChange={(event) => setSkillInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") addSkill(event);
                  }}
                  placeholder="Type a skill and press Enter (e.g. JavaScript, SQL, React)"
                />
                <button
                  type="button"
                  onClick={() => addSkill()}
                  disabled={!skillInput.trim()}
                >
                  Add skill
                </button>
              </div>
              {availableStarterSkills.length > 0 ? (
                <div className="mt-3">
                  <div className="mb-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    Quick-add skills from {selectedPublishedRole?.title}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableStarterSkills.map((skill) => (
                      <button
                        key={skill}
                        type="button"
                        onClick={() => addSkillValue(skill)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)]"
                      >
                        <span aria-hidden="true">+</span>
                        <span>{skill}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {form.strengths.length > 0 ? (
                <div
                  className="tb-onboard-skill-list"
                  aria-label="Added skills"
                >
                  {form.strengths.map((skill) => (
                    <span key={skill} className="tb-onboard-skill-chip">
                      {skill}
                      <button
                        type="button"
                        aria-label={`Remove ${skill}`}
                        onClick={() => removeSkill(skill)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="tb-onboard-skill-empty">
                  Your added skills will appear here. You can also import a resume inside your workspace to extract skills automatically.
                </div>
              )}
            </FormStep>
            <div className="tb-onboard-resume-note">
              <span aria-hidden="true">▤</span>
              <div>
                <strong>Have a resume ready? Import it right after launch</strong>
                <p>
                  Upload a PDF or DOCX in Resume Studio anytime after setup to
                  extract skills automatically and keep your claimed coverage up
                  to date.
                </p>
              </div>
            </div>
            <FormStep
              number="02"
              title="Weekly learning pace"
              description="Optional — helps frame your target timeline and roadmap cadence. You can add additional context anytime in My Profile."
            >
              <label
                className="field tb-onboard-field"
                htmlFor="weeklyAvailabilityHours"
              >
                <span>
                  Hours per week for career development <small>(optional)</small>
                </span>
                <input
                  id="weeklyAvailabilityHours"
                  className="bg-[var(--input-bg)] text-[var(--text-primary)]"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="168"
                  step="1"
                  value={form.weeklyAvailabilityHours}
                  onChange={(event) =>
                    update("weeklyAvailabilityHours", event.target.value)
                  }
                  placeholder="e.g. 8"
                />
              </label>
            </FormStep>
            <InlineError message={error} />
            <div className="tb-onboarding-actions">
              <button
                className="tb-onboarding-back"
                type="button"
                onClick={() => setStep(2)}
              >
                ← <span>Back</span>
              </button>
              <button
                className="tb-onboarding-primary"
                type="submit"
                disabled={saving}
              >
                {saving ? "Saving…" : "Review & activate workspace"}{" "}
                <span>→</span>
              </button>
            </div>
          </form>
        )}

        {step === 4 && (
          <form className="tb-onboarding-content" onSubmit={completeOnboarding}>
            <StepHeading
              eyebrow="ACTIVATE WORKSPACE"
              title={`Ready to launch your Career OS, ${displayName}.`}
              description={
                selectedPublishedRole
                  ? `Confirming below saves your profile, activates the ${selectedPublishedRole.title} role tree, and computes your initial skill gaps and Next Best Action.`
                  : "Confirming below saves your career profile so you can explore the workspace and activate a published role track whenever you are ready."
              }
            />
            <div className="tb-onboard-plan-card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="tb-onboard-plan-kicker">YOUR STARTING POINT</div>
                  <h2>{displayName}</h2>
                  <p>
                    {formatOption(form.currentStatus, CURRENT_STATUS_OPTIONS)}
                    {form.highestEducation
                      ? ` · ${formatOption(form.highestEducation, EDUCATION_OPTIONS)}`
                      : ""}
                    {form.experienceLevel
                      ? ` · ${formatOption(form.experienceLevel, EXPERIENCE_OPTIONS)}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 cursor-pointer rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)]"
                  onClick={() => setStep(1)}
                >
                  Edit
                </button>
              </div>
              <div className="tb-onboard-plan-target">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span>
                      {selectedPublishedRole ? "PUBLISHED ROLE TRACK" : "TARGET FOCUS"}
                    </span>
                    <strong>
                      {selectedPublishedRole
                        ? selectedPublishedRole.title
                        : form.targetRole || "No target role added"}
                    </strong>
                    <small>
                      {MAIN_GOALS.find((goal) => goal.value === form.mainGoal)
                        ?.title || "No main goal selected"}
                      {form.targetTimeline ? ` · ${form.targetTimeline}` : ""}
                      {selectedPublishedRole
                        ? " · Roadmap initializes automatically"
                        : " · Custom preference"}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 cursor-pointer rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)]"
                    onClick={() => setStep(2)}
                  >
                    Edit
                  </button>
                </div>
              </div>
              <div className="tb-onboard-plan-skills">
                <div className="flex items-center justify-between gap-3 w-full">
                  <span>
                    CLAIMED SKILLS
                    {form.weeklyAvailabilityHours
                      ? ` · ${form.weeklyAvailabilityHours} HRS/WEEK`
                      : ""}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 cursor-pointer rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)]"
                    onClick={() => setStep(3)}
                  >
                    Edit
                  </button>
                </div>
                {form.strengths.length ? (
                  form.strengths.map((skill) => <i key={skill}>{skill}</i>)
                ) : (
                  <small>No skills added yet (you can add them or import a resume anytime)</small>
                )}
              </div>
            </div>
            <label
              className="tb-onboard-consent"
              htmlFor="profilePersonalizationConsent"
            >
              <input
                id="profilePersonalizationConsent"
                type="checkbox"
                checked={form.profilePersonalizationConsent}
                onChange={(event) =>
                  update("profilePersonalizationConsent", event.target.checked)
                }
              />
              <span>
                <strong>
                  Personalize my career workspace <small>(optional)</small>
                </strong>
                <small>
                  Allow TalentBridge to use the career context I provided to
                  tailor roadmap and skill-gap guidance. You can change this
                  choice anytime in My Profile.
                </small>
              </span>
            </label>
            <div className="tb-onboard-privacy-note">
              <ShieldIcon className="h-4 w-4 shrink-0 text-[var(--color-primary)]" />
              <p>
                Your information remains private in your personal workspace.
                Nothing is shared externally.
              </p>
            </div>
            <InlineError message={error} />
            <div className="tb-onboarding-actions">
              <button
                className="tb-onboarding-back"
                type="button"
                onClick={() => setStep(3)}
              >
                ← <span>Back</span>
              </button>
              <button
                className="tb-onboarding-primary"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? statusMessage || "Setting up your workspace…"
                  : selectedPublishedRole
                    ? "Activate workspace & roadmap"
                    : "Complete onboarding"}{" "}
                <span>→</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
