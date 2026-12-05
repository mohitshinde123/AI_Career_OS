import { Link } from 'react-router-dom';
import { LegalCallout, LegalPageLayout } from './LegalPageLayout.jsx';

const TERMS_SECTIONS = [
  { id: 'acceptance', title: '1. Acceptance of Terms & Eligibility' },
  { id: 'services', title: '2. Description of Services' },
  { id: 'ai-disclaimer', title: '3. AI Content & No Employment Guarantee' },
  { id: 'ip-and-content', title: '4. User Content, Reviews & IP' },
  { id: 'acceptable-use', title: '5. Acceptable Use Policy' },
  { id: 'third-party', title: '6. Third-Party Links & Integrations' },
  { id: 'liability', title: '7. Availability, Liability & Termination' },
  { id: 'governing-law', title: '8. Governing Law & Contact' },
];

export default function TermsPage() {
  return (
    <LegalPageLayout
      title="Terms & Conditions"
      lastUpdated="Last Updated: December 2026"
      summary="You retain full ownership of your resumes and career data. TalentBridge provides AI-assisted resume audits, company matching, and interview prep tools as guidance—without guaranteeing job offers—and asks that you use the platform honestly and respectfully."
      sections={TERMS_SECTIONS}
      relatedLink={{ to: '/privacy-policy', label: 'View Privacy Policy' }}
    >
      {/* 1. Acceptance of Terms & Eligibility */}
      <section id="acceptance" className="scroll-mt-24 space-y-3">
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          1. Acceptance of Terms &amp; Eligibility
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          These Terms &amp; Conditions (&ldquo;Terms&rdquo;) form a legally binding agreement between
          you and TalentBridge governing your access to and use of the TalentBridge platform and
          associated features. By registering for an account or using the Services, you agree to
          be bound by these Terms and our{' '}
          <Link
            to="/privacy-policy"
            className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
          >
            Privacy Policy
          </Link>
          .
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          You represent that you are at least 18 years of age (or the age of majority in your
          jurisdiction), have the legal capacity to enter into these Terms, and will provide
          accurate, truthful information in your account and career profile.
        </p>
      </section>

      {/* 2. Description of Services */}
      <section
        id="services"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          2. Description of Services
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          TalentBridge is an AI-powered career operating workspace built for freshers and job
          switchers. The Services include tools for resume creation and 4-factor ATS scoring (Resume
          Studio), STAR bullet rewrites, experience-band job and company matching (AI Job Matcher),
          curated company profiles and culture insights (Company Directory), interactive 2–6 week
          Company Prep Plans, job pipeline management (Application Tracker), and mock interview
          practice (AI Career Coach).
        </p>
      </section>

      {/* 3. AI-Generated Content & No Employment Guarantee */}
      <section
        id="ai-disclaimer"
        className="scroll-mt-24 space-y-4 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          3. AI-Generated Content &amp; No Employment Guarantee
        </h2>
        <LegalCallout title="Informational Career Aid — No Guarantee of Hiring Outcomes" tone="warning">
          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            ATS scores, company match percentages, salary ranges, interview round breakdowns, STAR
            bullet suggestions, and generated prep plans are informational career aids designed to
            improve your preparation. <strong>TalentBridge is not a staffing agency or employer and
            does not guarantee interviews, referrals, salary figures, or job offers</strong>, nor
            does it guarantee the real-time accuracy of third-party company openings or hiring
            practices.
          </p>
        </LegalCallout>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          AI-generated outputs may occasionally contain inaccuracies or omissions. You are solely
          responsible for reviewing and verifying your final resume, application materials, and
          technical claims before submitting them to any employer.
        </p>
      </section>

      {/* 4. User Content, Reviews & Intellectual Property */}
      <section
        id="ip-and-content"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          4. User Content, Reviews &amp; Intellectual Property
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          <strong className="font-semibold text-[var(--text-primary)]">Your Ownership:</strong>{' '}
          You retain 100% ownership and intellectual property rights in the resumes, project
          descriptions, career notes, and personal materials you upload or author on TalentBridge.
          You grant TalentBridge a limited, non-exclusive license strictly to host, parse, analyze,
          and display your content back to you inside your workspace—or to third parties only where
          you explicitly enable sharing features.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          <strong className="font-semibold text-[var(--text-primary)]">
            Company Reviews &amp; Community Standards:
          </strong>{' '}
          When submitting a company review or interview insight in the Company Directory, you
          warrant that your review reflects genuine personal experience and does not contain
          confidential trade secrets, hate speech, harassment, or knowingly defamatory statements.
          We reserve the right to moderate or remove reviews that violate these standards.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          <strong className="font-semibold text-[var(--text-primary)]">
            TalentBridge IP:
          </strong>{' '}
          All software, algorithms, interface designs, curated role frameworks, and branding
          associated with TalentBridge remain the exclusive property of TalentBridge.
        </p>
      </section>

      {/* 5. Acceptable Use Policy */}
      <section
        id="acceptable-use"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          5. Acceptable Use Policy
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          To keep TalentBridge fast, accurate, and safe for every candidate, you agree not to:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <li>
            Use automated bots, scrapers, or crawlers to extract directory data, match outputs, or
            platform content.
          </li>
          <li>
            Abuse API rate limits, share credentials, or bypass authentication and authorization
            controls.
          </li>
          <li>
            Post fake, paid, spam, or coordinated reviews in the Company Directory.
          </li>
          <li>
            Upload malware, executable payloads, or files designed to disrupt server parsing or
            storage systems.
          </li>
          <li>
            Perform unauthorized security probing, vulnerability scanning, or reverse-engineering
            of non-public backend services.
          </li>
        </ul>
      </section>

      {/* 6. Third-Party Links & Integrations */}
      <section
        id="third-party"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          6. Third-Party Links &amp; Integrations
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          Company profiles and job suggestions may include links to external employer career portals
          or engineering blogs, and the platform relies on third-party infrastructure such as Clerk
          for authentication and Google Gemini for AI processing. TalentBridge does not control and
          is not responsible for the content, availability, or privacy practices of external
          websites.
        </p>
      </section>

      {/* 7. Availability, Limitation of Liability & Termination */}
      <section
        id="liability"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          7. Availability, Limitation of Liability &amp; Termination
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          TalentBridge provides the Services on an &ldquo;as-is&rdquo; and
          &ldquo;as-available&rdquo; basis. While we strive for continuous uptime, we do not warrant
          uninterrupted or error-free operation and may update or discontinue features from time to
          time.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          To the fullest extent permitted by applicable law, TalentBridge and its contributors shall
          not be liable for any indirect, incidental, consequential, or loss-of-opportunity damages
          arising from your use of the Services or reliance on AI-generated outputs. We may suspend
          or terminate access if an account violates our Acceptable Use Policy, and you may stop
          using the Services or delete your account at any time.
        </p>
      </section>

      {/* 8. Governing Law & Contact */}
      <section
        id="governing-law"
        className="scroll-mt-24 space-y-3 border-t border-[var(--border-color)] pt-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          8. Governing Law &amp; Contact
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          These Terms are governed by and construed in accordance with the laws of India, without
          regard to conflict-of-law principles. Any disputes arising under or in connection with
          these Terms shall be subject to the competent courts in India.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          For legal notices, questions regarding these Terms, or support inquiries, contact us at{' '}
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
