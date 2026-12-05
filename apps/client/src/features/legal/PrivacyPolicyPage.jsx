import { Link } from 'react-router-dom';
import { LegalCallout, LegalPageLayout } from './LegalPageLayout.jsx';

const PRIVACY_SECTIONS = [
  { id: 'overview', title: '1. Overview & Scope' },
  { id: 'data-collected', title: '2. Information We Collect' },
  { id: 'how-we-use', title: '3. How We Use Your Information' },
  { id: 'ai-processing', title: '4. AI Processing & Third-Party Sub-Processors' },
  { id: 'security-retention', title: '5. Data Storage, Security & Retention' },
  { id: 'your-rights', title: '6. Your Privacy Rights (DPDP & Global)' },
  { id: 'cookies', title: '7. Cookies & Local Preferences' },
  { id: 'contact', title: "8. Children's Privacy, Updates & Contact" },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      title="Privacy Policy"
      lastUpdated="Last Updated: December 2026"
      summary="Your career workspace, resumes, job pipeline, and interview practice records stay private to your account. We use your inputs solely to power ATS audits, experience-band company matches, and prep roadmaps—and we never sell your personal data or resume to recruiters or third parties."
      sections={PRIVACY_SECTIONS}
      relatedLink={{ to: '/terms', label: 'View Terms & Conditions' }}
    >
      {/* 1. Overview & Scope */}
      <section id="overview" className="scroll-mt-24 space-y-3">
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          1. Overview &amp; Scope
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          This Privacy Policy describes how TalentBridge (&ldquo;TalentBridge,&rdquo; &ldquo;we,&rdquo;
          &ldquo;our,&rdquo; or &ldquo;us&rdquo;) collects, uses, processes, and safeguards personal
          information when you access or use the TalentBridge web application, including our
          Career Dashboard, Resume Studio, Experience-Aware AI Job Matcher, Company Directory,
          Company-Specific Prep Plans, Application Tracker, and AI Career Coach (collectively, the
          &ldquo;Services&rdquo;).
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          By creating an account or using the Services, you acknowledge the data practices
          described in this policy. Please also review our{' '}
          <Link
            to="/terms"
            className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
          >
            Terms &amp; Conditions
          </Link>
          , which govern your use of TalentBridge.
        </p>
      </section>

      {/* 2. Information We Collect */}
      <section
        id="data-collected"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          2. Information We Collect
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          We collect only the information required to deliver an accurate, personalized career
          operating workspace:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Account &amp; Authentication Identity:
            </strong>{' '}
            Name, primary email address, authentication tokens, and session identifiers managed
            securely through Clerk.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Career Profile &amp; Preferences:
            </strong>{' '}
            Selected target role, experience band (<code className="font-mono text-xs">0–1</code>,{' '}
            <code className="font-mono text-xs">1–3</code>,{' '}
            <code className="font-mono text-xs">3–5</code>, or{' '}
            <code className="font-mono text-xs">5+</code> years), career track (Fresher vs. Job
            Switcher), skills, preferred work mode/locations, and optional profile avatar photo.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Resumes &amp; Job Matching Inputs:
            </strong>{' '}
            Uploaded resume files, structured resume drafts created inside Resume Studio, and job
            descriptions or target role notes you submit to the AI Job Matcher or AI Career Coach.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Workspace Activity &amp; Progress:
            </strong>{' '}
            Saved and tracked applications in your Application Tracker, followed companies,
            submitted company reviews, generated Company Prep Plans, checkable roadmap task
            progress, and practice interview transcripts or scores.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Technical &amp; Security Diagnostics:
            </strong>{' '}
            Standard request metadata (such as browser type, IP-derived rate-limiting signals, and
            error diagnostics) used to keep the platform reliable and protected against abuse.
          </li>
        </ul>
      </section>

      {/* 3. How We Use Your Information */}
      <section
        id="how-we-use"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          3. How We Use Your Information
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          TalentBridge connects your career inputs into one Shared Career State so you do not have
          to re-enter your background across disconnected tools. Specifically, we use your
          information to:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>
            Run 4-factor ATS audits, surface missing keywords, and generate tailored STAR bullet
            rewrites in Resume Studio.
          </li>
          <li>
            Compute experience-band fit scores, highlight skill gaps, and rank relevant companies
            and open roles across the Company Directory and AI Job Matcher.
          </li>
          <li>
            Generate and persist week-by-week Company Prep Plans tailored to your target company
            and track (Fresher vs. Job Switcher).
          </li>
          <li>
            Maintain your Application Tracker pipeline, status history, and personalized AI Career
            Coach guidance.
          </li>
          <li>
            Authenticate sessions, prevent unauthorized access or scraping, and respond to support
            inquiries.
          </li>
        </ul>
      </section>

      {/* 4. AI Processing & Third-Party Sub-Processors */}
      <section
        id="ai-processing"
        className="scroll-mt-24 space-y-4 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          4. AI Processing &amp; Third-Party Sub-Processors
        </h2>
        <LegalCallout title="AI Transparency & Zero Data-Sale Commitment" tone="primary">
          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            When you request an ATS audit, STAR rewrite, JD match, prep roadmap, or AI Career Coach
            response, relevant resume text, career profile context, and job descriptions are
            transmitted securely to our AI model provider (<strong>Google Gemini API</strong>)
            strictly to generate your requested output. <strong>TalentBridge never sells your
            resume, contact details, or personal data to recruiters, advertisers, or data
            brokers.</strong>
          </p>
        </LegalCallout>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          We rely on vetted infrastructure sub-processors strictly to operate TalentBridge:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">Clerk:</strong>{' '}
            Authentication, account verification, and session token management.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">Google Gemini API:</strong>{' '}
            Stateless server-side inference for resume analysis, bullet rewrites, JD matching,
            company prep plan generation, and coaching feedback.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Cloud Database &amp; Media Storage:
            </strong>{' '}
            Encrypted MongoDB Atlas persistence for workspace records and Cloudinary storage for
            user-uploaded media such as profile avatars.
          </li>
        </ul>
      </section>

      {/* 5. Data Storage, Security & Retention */}
      <section
        id="security-retention"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          5. Data Storage, Security &amp; Retention
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          All traffic between your browser, our API server, and third-party processors is encrypted
          in transit using HTTPS/TLS. Every authenticated API endpoint validates your identity and
          scopes database queries strictly to your user ID so other users cannot view or modify
          your private workspace, resumes, or saved prep plans.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          We retain your profile, resumes, saved plans, and tracker records for as long as your
          account remains active. If you delete a resume or close your account, we remove or
          permanently anonymize the associated personal records within a reasonable operational
          window, subject only to minimal legal or security audit obligations.
        </p>
      </section>

      {/* 6. Your Privacy Rights (DPDP & Global Standards) */}
      <section
        id="your-rights"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          6. Your Privacy Rights (DPDP &amp; Global Standards)
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          In alignment with India&apos;s Digital Personal Data Protection (DPDP) Act principles and
          applicable global privacy frameworks, you have the right to:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">Access &amp; Export:</strong>{' '}
            View your stored career state, resumes, and profile details inside your workspace or
            request a copy of your account records.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">Correction:</strong> Update
            your experience band, target role, skills, resume drafts, or profile photo anytime.
          </li>
          <li>
            <strong className="font-semibold text-[var(--text-primary)]">
              Withdraw Consent &amp; Deletion:
            </strong>{' '}
            Remove uploaded resumes, clear saved plans, or request permanent deletion of your
            TalentBridge account and personal data by contacting{' '}
            <a
              href="mailto:support@talentbridge.app"
              className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
            >
              support@talentbridge.app
            </a>
            .
          </li>
        </ul>
      </section>

      {/* 7. Cookies & Local Preferences */}
      <section
        id="cookies"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          7. Cookies &amp; Local Preferences
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          TalentBridge uses strictly necessary authentication cookies (managed by Clerk to keep you
          signed in securely) and browser local storage to remember interface preferences such as
          your Light or Dark theme selection. We do not embed invasive third-party advertising
          trackers or cross-site ad retargeting pixels.
        </p>
      </section>

      {/* 8. Children's Privacy, Policy Updates & Grievance Contact */}
      <section
        id="contact"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          8. Children&apos;s Privacy, Policy Updates &amp; Grievance Contact
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          TalentBridge is intended for university students, graduates, and working professionals
          who are at least 18 years old (or the minimum legal age required to consent to digital
          services in your jurisdiction). We do not knowingly collect personal data from children.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          If we make material changes to this Privacy Policy, we will update the &ldquo;Last
          Updated&rdquo; date at the top of this page and provide appropriate notice within the
          application. For privacy questions, data requests, or grievance redressal, please contact
          our team at{' '}
          <a
            href="mailto:support@talentbridge.app"
            className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
          >
            support@talentbridge.app
          </a>
          .
        </p>
      </section>
    </LegalPageLayout>
  );
}
