import { SignIn, SignUp } from '@clerk/react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TalentBridgeLogo } from '../../components/TalentBridgeLogo.jsx';
import { clerkAuthFormAppearance } from '../../lib/clerk-appearance.js';
import { sanitizeRedirectPath } from '../../lib/url-safety.js';

function AuthWorkflowIllustration() {
  return (
    <svg
      viewBox="0 0 360 156"
      fill="none"
      aria-hidden="true"
      className="w-full max-w-sm text-[var(--text-primary)]"
    >
      {/* Hairline connecting rails */}
      <line x1="98" y1="42" x2="136" y2="42" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
      <line x1="224" y1="42" x2="262" y2="42" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
      <line x1="180" y1="68" x2="180" y2="96" stroke="var(--color-primary)" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="3 3" />

      {/* Node 1: Career State */}
      <rect x="8" y="16" width="90" height="52" rx="8" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
      <text x="20" y="37" fill="currentColor" fillOpacity="0.55" fontSize="9" fontFamily="Geist Mono, monospace">01</text>
      <text x="20" y="53" fill="currentColor" fontSize="11" fontWeight="600" fontFamily="Geist, sans-serif">Career State</text>

      {/* Node 2: Role Tree */}
      <rect x="136" y="16" width="88" height="52" rx="8" stroke="var(--color-primary)" strokeOpacity="0.75" strokeWidth="1.25" />
      <text x="148" y="37" fill="var(--color-primary)" fontSize="9" fontFamily="Geist Mono, monospace">02</text>
      <text x="148" y="53" fill="currentColor" fontSize="11" fontWeight="600" fontFamily="Geist, sans-serif">Role Tree</text>

      {/* Node 3: Proof Dossier */}
      <rect x="262" y="16" width="90" height="52" rx="8" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
      <text x="274" y="37" fill="currentColor" fillOpacity="0.55" fontSize="9" fontFamily="Geist Mono, monospace">03</text>
      <text x="274" y="53" fill="currentColor" fontSize="11" fontWeight="600" fontFamily="Geist, sans-serif">Proof Dossier</text>

      {/* Output node: Next Best Action */}
      <rect x="82" y="96" width="196" height="46" rx="8" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" />
      <text x="96" y="116" fill="currentColor" fillOpacity="0.55" fontSize="9" fontFamily="Geist Mono, monospace">Recommended next step</text>
      <text x="96" y="131" fill="currentColor" fontSize="11" fontWeight="600" fontFamily="Geist, sans-serif">Next Best Action · Gap Fit</text>
    </svg>
  );
}

export default function AuthPage({ mode }) {
  const isSignIn = mode === 'sign-in';
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect_url') || '';
  const defaultDestination = isSignIn ? '/dashboard' : '/onboarding';
  const safeRedirect = rawRedirect
    ? sanitizeRedirectPath(rawRedirect, defaultDestination)
    : defaultDestination;
  const hasExplicitRedirect = Boolean(rawRedirect && safeRedirect !== defaultDestination);

  const authQuerySuffix = hasExplicitRedirect
    ? `?redirect_url=${encodeURIComponent(safeRedirect)}`
    : '';

  return (
    <main className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl grid-cols-1 lg:grid-cols-12">
      {/* Left Narrative Column */}
      <section className="hidden flex-col justify-between border-r border-[var(--border-color)] bg-[var(--bg-elevated)] px-8 py-8 lg:col-span-5 lg:flex">
        <div className="space-y-8">
          <TalentBridgeLogo size="md" />
          <div className="space-y-3">
            <p className="font-mono text-xs font-medium text-[var(--color-primary)]">
              Career Operating System
            </p>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
              A clearer path from where you are to role readiness.
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Build a structured progression around your target role, verified repositories,
              and one clear next step — private by default.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5">
            <AuthWorkflowIllustration />
          </div>

          <ul className="space-y-3 border-t border-[var(--border-color)] pt-6 text-sm text-[var(--text-secondary)]">
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-[var(--color-primary)] tabular-nums pt-0.5">01</span>
              <span>11 published 6-stage role trees across all 8 industries</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-[var(--color-primary)] tabular-nums pt-0.5">02</span>
              <span>Skills added by you vs. verified proof, synced to your profile</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-semibold text-[var(--color-primary)] tabular-nums pt-0.5">03</span>
              <span>Opt-in Verified Proof Dossier with live GitHub repository receipts</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-[var(--text-secondary)]">
          One workspace. Private by default until you opt into sharing.
        </p>
      </section>

      {/* Right Auth Column */}
      <section className="flex flex-col justify-between bg-[var(--bg-main)] px-4 py-6 sm:px-8 lg:col-span-7">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to home
          </Link>
          <div className="lg:hidden">
            <TalentBridgeLogo size="sm" />
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-6">
          <div className="mb-6 space-y-1.5 text-center">
            <p className="font-mono text-xs font-medium text-[var(--color-primary)]">
              {isSignIn ? 'Sign in' : 'Create account'}
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {isSignIn ? 'Welcome back' : 'Start your career plan'}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {isSignIn
                ? 'Sign in to continue building your verified career state.'
                : 'Create your private workspace to map your role tree and next step.'}
            </p>
          </div>

          <div className="flex w-full justify-center">
            {isSignIn ? (
              <SignIn
                routing="path"
                path="/sign-in"
                signUpUrl={`/sign-up${authQuerySuffix}`}
                fallbackRedirectUrl={safeRedirect}
                forceRedirectUrl={hasExplicitRedirect ? safeRedirect : undefined}
                appearance={clerkAuthFormAppearance}
              />
            ) : (
              <SignUp
                routing="path"
                path="/sign-up"
                signInUrl={`/sign-in${authQuerySuffix}`}
                fallbackRedirectUrl={safeRedirect}
                forceRedirectUrl={hasExplicitRedirect ? safeRedirect : undefined}
                appearance={clerkAuthFormAppearance}
              />
            )}
          </div>

          <p className="mt-6 text-center text-xs text-[var(--text-secondary)]">
            Authentication is securely managed by Clerk. TalentBridge never stores your password.
          </p>
        </div>

        <div className="h-4" aria-hidden="true" />
      </section>
    </main>
  );
}
