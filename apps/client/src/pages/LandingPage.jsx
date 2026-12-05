import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarCheck2,
  Check,
  ChevronDown,
  Compass,
  FileCheck2,
  Kanban,
  MessageSquareText,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAuthStatus } from '../lib/auth-context.js';

const HIGHLIGHT_PILLARS = [
  {
    label: 'Deep ATS & STAR Rewrites',
    icon: FileCheck2,
  },
  {
    label: '25+ Global & Indian Companies',
    icon: Building2,
  },
  {
    label: '0–1 to 5+ Yrs Experience Matching',
    icon: Compass,
  },
  {
    label: 'Week-by-Week Company Prep Plans',
    icon: CalendarCheck2,
  },
];

const CORE_FEATURES = [
  {
    title: 'Resume Studio & Deep ATS Audit',
    tag: 'Resume AI',
    description:
      '4-factor ATS scoring, section audit, missing keywords, and one-click STAR bullet rewrites.',
    icon: FileCheck2,
  },
  {
    title: 'Experience-Aware AI Job Matcher',
    tag: 'Band Matching',
    description:
      'Evaluates skills, projects, and your exact experience band (0–1, 1–3, 3–5, 5+) against any JD with fit badges and tailoring checklists.',
    icon: Target,
  },
  {
    title: 'Company Directory & Culture Insights',
    tag: '25+ Companies',
    description:
      'Browse verified global and Indian companies with tech stacks, salary bands, culture ratings, open roles, and resume match scores.',
    icon: Building2,
  },
  {
    title: 'Company-Specific Prep Plans',
    tag: '2–6 Week Roadmaps',
    description:
      'Generate 2–6 week interactive roadmaps tailored to your target company and track (Fresher vs Job Switcher) with checkable progress.',
    icon: CalendarCheck2,
  },
  {
    title: 'Application Tracker',
    tag: 'Job Pipeline',
    description:
      'Track every job from Saved to Offer in one visual pipeline with status history and follow-ups.',
    icon: Kanban,
  },
  {
    title: 'AI Career Coach & Interview Prep',
    tag: 'Mock & Feedback',
    description:
      'Practice role-specific behavioral and technical questions with structured AI feedback.',
    icon: MessageSquareText,
  },
];

const WORKFLOW_LOOP_STEPS = [
  {
    title: 'ATS fixes & STAR rewrites',
    detail: 'Audit every resume bullet across 4 ATS dimensions and apply impact-first STAR rewrites in one click.',
  },
  {
    title: 'Experience-band company matching',
    detail: 'Extracted skills, tools, and years (0–1 to 5+ yrs) rank companies and open roles built for your level.',
  },
  {
    title: 'Tailored prep & tracker sync',
    detail: 'Launch a 2–6 week company roadmap, rehearse with AI Coach, and track applications to offer.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Upload Resume & Set Experience Band',
    description:
      'Add your resume and choose Fresher (0–1 yrs) or Job Switcher (1–5+ yrs) to unlock deep ATS scoring and STAR bullet rewrites.',
    icon: FileCheck2,
  },
  {
    step: '02',
    title: 'Discover Best-Fit Companies & Roles',
    description:
      'View ranked company suggestions, tech stack overlap, salary insights, and roles matching your exact experience level.',
    icon: Building2,
  },
  {
    step: '03',
    title: 'Execute Your Company Prep Plan & Track',
    description:
      'Follow your week-by-week company checklist, practice with AI Coach, and track applications to offer.',
    icon: CalendarCheck2,
  },
];

const FAQS = [
  {
    question: 'Is TalentBridge free to use?',
    answer:
      'Yes. You can create a free account with no credit card required to upload your resume, run your Deep ATS Audit, explore the Company Directory, see experience-band matches, and start your initial prep roadmap.',
  },
  {
    question: 'How does Experience-Aware Matching work for Freshers (0–1 yrs) vs Job Switchers (1–5+ yrs)?',
    answer:
      'During onboarding or on your profile, you choose your experience band (0–1, 1–3, 3–5, or 5+ years) and track. Freshers are matched against entry-level openings, project signals, and core foundations, while Job Switchers are evaluated on production ownership, architecture depth, and mid-to-senior role fit.',
  },
  {
    question: 'How are Company Suggestions and Prep Plans generated?',
    answer:
      'Our matching engine extracts skills, tools, project domains, and target roles from your resume and compares them against each company’s tech stack, culture profile, and open roles. Once you pick a company, TalentBridge generates a 2–6 week interactive prep plan focused on your highest-priority gaps.',
  },
  {
    question: 'What does the Deep Resume Audit check?',
    answer:
      'The Deep Resume Audit scores your resume across four pillars—keyword coverage, measurable impact, section completeness, and role alignment—then surfaces missing skills and concrete before-and-after STAR bullet rewrites.',
  },
  {
    question: 'Can I track all my job applications in one place?',
    answer:
      'Yes. The Application Tracker lets you organize roles from Saved and Applied through Interviews and Offers in one pipeline, complete with status history, follow-up notes, and the resume version used for each application.',
  },
  {
    question: 'Is my resume and profile data private and secure?',
    answerPrefix:
      'Yes. Your workspace, uploaded resumes, practice scores, and application pipeline are private by default and protected behind authenticated sessions. We never publish your personal contact details or share your data with employers without explicit action. ',
    privacyLinkLabel: 'Read our Privacy Policy',
  },
];

export default function LandingPage() {
  const { isLoaded, isSignedIn } = useAuthStatus();
  const { hash } = useLocation();
  const signedIn = Boolean(isLoaded && isSignedIn);
  const startPath = signedIn ? '/dashboard' : '/sign-up';

  useEffect(() => {
    if (!hash) return undefined;
    const targetId = hash.replace(/^#/, '');
    if (!targetId) return undefined;

    const frameId = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [hash]);

  const handleHowItWorksClick = (event) => {
    const target = document.getElementById('how-it-works');
    if (target) {
      event.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <main className="bg-[var(--bg-main)] text-[var(--text-primary)]">
      {/* Hero Section + Live Product Preview Card */}
      <section
        id="live-example"
        className="scroll-mt-16 bg-[var(--bg-main)]"
        aria-labelledby="landing-title"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 pt-8 pb-10 sm:px-6 md:pt-12 md:pb-14 lg:grid-cols-12 lg:gap-10 lg:px-8">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] px-3 py-1 text-[11px] font-semibold tracking-wider uppercase text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
              <span>AI Career Workspace for Freshers &amp; Job Switchers</span>
            </div>

            <h1
              id="landing-title"
              className="font-display text-3xl font-bold leading-[1.1] tracking-tight text-balance text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem]"
            >
              Match the right companies, fix your resume, and{' '}
              <span className="text-[var(--color-primary)]">prep to get hired.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
              Audit your resume with 4-factor ATS scoring and STAR bullet rewrites, match companies
              hiring for your exact experience band (0–1 to 5+ yrs), and follow a tailored
              company-specific interview prep plan.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={startPath}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[8px] bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <span>Get Started Free</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="#how-it-works"
                onClick={handleHowItWorksClick}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                How It Works
              </a>
            </div>

            <div className="flex flex-col gap-1.5 pt-0.5 text-xs font-medium text-[var(--text-secondary)] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3.5">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Free to start</span>
              </span>
              <span className="hidden text-[var(--border-color)] sm:inline" aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Built for 0–1 yrs Freshers &amp; Switchers</span>
              </span>
              <span className="hidden text-[var(--border-color)] sm:inline" aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span>Company-specific prep plans</span>
              </span>
            </div>
          </div>

          {/* Right Column: Live Product Preview Card */}
          <div className="lg:col-span-6" aria-label="TalentBridge live career workspace preview">
            <article className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-sm">
              {/* Top Workspace Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Career Readiness Snapshot
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Full-Stack Developer · Shared Career State
                  </p>
                </div>
                <span className="inline-flex items-center rounded-full border border-[var(--color-soft-green)]/75 bg-[var(--bg-active-nav)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                  0–1 yrs • Fresher Fit
                </span>
              </div>

              <div className="space-y-3.5 p-5">
                {/* 1. ATS Resume Score */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        ATS Resume Score
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        Keywords · Impact · Structure · Role Alignment
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[var(--text-primary)]">
                        92
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        /100
                      </span>
                      <p className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--success)]">
                        +18 pts after STAR rewrite
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)]"
                      style={{ width: '92%' }}
                    />
                  </div>
                </div>

                {/* 2. Top Company Match Card */}
                <div className="rounded-xl border border-[var(--color-primary)]/45 bg-[var(--bg-surface)] p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] font-mono text-xs font-bold text-[var(--color-primary)]"
                        aria-hidden="true"
                      >
                        RZ
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          Razorpay
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          Fintech · Bengaluru / Hybrid
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--color-soft-green)]/75 bg-[var(--bg-active-nav)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--success)]">
                      89% Match
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2.5 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      3 Open Roles for 0–1 yrs
                    </span>
                    <span className="font-mono">React · Node.js · PostgreSQL</span>
                  </div>
                </div>

                {/* 3. Mini Prep Plan Progress Bar */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Razorpay Company Prep Plan
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--color-primary)]">
                      Week 2 of 4 • 65% Ready
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)]"
                      style={{ width: '65%' }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                    Next milestone: Payments webhook reliability &amp; STAR system defense
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-2.5 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Synced across Resume, Matcher &amp; Prep Plan
                </span>
                <Link
                  to={startPath}
                  className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                >
                  <span>Try free</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Compact 4-Pillar Highlight Strip */}
      <section
        aria-label="Key platform capabilities"
        className="border-y border-[var(--border-color)] bg-[var(--bg-surface)]"
      >
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {HIGHLIGHT_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.label} className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="text-[13px] font-semibold leading-snug text-[var(--text-primary)] xl:text-sm">
                    {pillar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6-Card Features Grid */}
      <section
        id="features"
        className="scroll-mt-16 border-b border-[var(--border-color)] bg-[var(--bg-main)] py-12 md:py-16"
        aria-labelledby="features-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-2xl space-y-2 md:mb-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Core Platform
            </p>
            <h2
              id="features-heading"
              className="font-display text-2xl font-bold tracking-tight text-balance text-[var(--text-primary)] sm:text-3xl"
            >
              Six connected workspaces built around one shared career state.
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every resume rewrite, job match, company plan, and interview session feeds directly
              into your readiness score—so you always know where you stand and what to do next.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
            {CORE_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--color-primary)]/45"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                      {feature.tag}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {feature.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Workflow Split: Turn resume edits into interviews */}
      <section
        id="workflow"
        aria-labelledby="workflow-heading"
        className="scroll-mt-16 border-b border-[var(--border-color)] bg-[var(--bg-surface)] py-12 md:py-16"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="space-y-5 lg:col-span-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Connected Workflow
            </p>
            <h2
              id="workflow-heading"
              className="font-display text-2xl font-bold tracking-tight text-balance text-[var(--text-primary)] sm:text-3xl"
            >
              Turn resume edits into interviews
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every update to your resume automatically recalculates your ATS score, refreshes
              company recommendations for your experience band, and adjusts your interview prep
              roadmap in one continuous loop.
            </p>

            <ul className="space-y-3 border-t border-[var(--border-color)] pt-4">
              {WORKFLOW_LOOP_STEPS.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Column: Career Readiness Snapshot */}
          <div className="lg:col-span-6">
            <article
              aria-label="Career Readiness Snapshot workflow preview"
              className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Career Readiness Snapshot
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Synced from Resume Studio · 0–1 yrs Fresher Track
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-soft-green)]/75 bg-[var(--bg-active-nav)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>STAR Rewrite applied</span>
                </span>
              </div>

              <div className="space-y-3.5 p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">ATS Score</p>
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                      <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                        92
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        /100
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] font-semibold text-[var(--success)]">
                      +18 pts after bullet audit
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Top Company Match
                    </p>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-[var(--color-primary)]">
                        89%
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Razorpay
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      3 open 0–1 yrs roles matched
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Next Recommended Action
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--color-primary)]">
                      High Impact
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Complete Week 2 of your Razorpay Prep Plan and run a 15-minute mock defense in
                    AI Career Coach before submitting.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3">
                <span className="text-xs text-[var(--text-secondary)]">
                  Resume, Matcher &amp; Prep Plan connected
                </span>
                <Link
                  to={startPath}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <span>Open Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* How It Works: 3 Tight Steps */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="scroll-mt-16 border-b border-[var(--border-color)] bg-[var(--bg-main)] py-12 md:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-2xl space-y-2 md:mb-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              How It Works
            </p>
            <h2
              id="how-it-works-heading"
              className="font-display text-2xl font-bold tracking-tight text-balance text-[var(--text-primary)] sm:text-3xl"
            >
              Three steps from resume audit to offer.
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Built to remove guesswork so you always know where you stand, what is missing, and
              which action moves you closest to an interview.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
            {HOW_IT_WORKS_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.step}
                  className="flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 md:p-6"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 items-center rounded-md border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] px-2.5 font-mono text-xs font-bold tabular-nums text-[var(--color-primary)]">
                      {item.step}
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ: 6 Crisp Accordion Items */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="scroll-mt-16 border-b border-[var(--border-color)] bg-[var(--bg-surface)] py-12 md:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl">
            <div className="mb-8 space-y-2 text-left sm:text-center md:mb-10">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                FAQ
              </p>
              <h2
                id="faq-heading"
                className="font-display text-2xl font-bold tracking-tight text-balance text-[var(--text-primary)] sm:text-3xl"
              >
                Common questions before you start.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Everything you need to know about pricing, experience bands, resume scoring, and
                privacy.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)]">
              {FAQS.map((faq, index) => (
                <details key={faq.question} open={index === 0} className="group p-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-[var(--text-primary)]">
                    <span>{faq.question}</span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {faq.privacyLinkLabel ? (
                      <>
                        {faq.answerPrefix}
                        <Link
                          to="/privacy-policy"
                          className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
                        >
                          {faq.privacyLinkLabel}
                        </Link>
                        .
                      </>
                    ) : (
                      faq.answer
                    )}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Compact Bottom Dark CTA Banner */}
      <section className="bg-[var(--bg-main)] py-10 md:py-12" aria-labelledby="bottom-cta-heading">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[var(--color-primary)]/40 bg-[var(--color-primary-hover)] px-6 py-8 text-[var(--color-primary-fg)] shadow-sm md:flex-row md:items-center md:px-10 md:py-10 dark:border-[var(--color-primary)]/45 dark:bg-[var(--bg-elevated)] dark:text-[var(--text-primary)]">
            <div className="max-w-xl space-y-2">
              <h2
                id="bottom-cta-heading"
                className="font-display text-2xl font-bold tracking-tight text-balance text-[var(--color-primary-fg)] sm:text-3xl dark:text-[var(--text-primary)]"
              >
                Stop guessing. Start interviewing with clarity.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--color-primary-fg)]/95 dark:text-[var(--text-secondary)]">
                Audit your resume, match companies hiring for your experience band, and follow a
                prep plan built for your target role.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to={signedIn ? '/dashboard' : '/sign-up'}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[8px] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] dark:bg-[var(--color-primary)] dark:text-[var(--color-primary-fg)] dark:hover:bg-[var(--color-primary-hover)]"
              >
                <span>{signedIn ? 'Open Dashboard' : 'Create Free Account'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={signedIn ? '/profile' : '/sign-in'}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] border border-[var(--color-primary-fg)]/45 bg-transparent px-5 py-2.5 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] dark:border-[var(--border-color)] dark:bg-[var(--bg-surface)] dark:text-[var(--text-primary)] dark:hover:bg-[var(--bg-main)]"
              >
                <span>{signedIn ? 'My Profile' : 'Sign In'}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
