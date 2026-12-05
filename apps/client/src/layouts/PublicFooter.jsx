import { Link, useLocation } from 'react-router-dom';
import { TalentBridgeLogo } from '../components/ui/TalentBridgeLogo.jsx';
import { useAuthStatus } from '../lib/auth-context.js';

export function PublicFooter() {
  const { isLoaded, isSignedIn, isConfigured } = useAuthStatus();
  const { pathname } = useLocation();
  const signedIn = Boolean(isConfigured && isLoaded && isSignedIn);
  const startPath = signedIn ? '/dashboard' : '/sign-up';
  const currentYear = new Date().getFullYear();

  const footerLinkClass =
    'rounded text-sm text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

  const handleLandingHashClick = (event, sectionId) => {
    if (pathname !== '/') return;
    const target = document.getElementById(sectionId);
    if (target) {
      event.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `/#${sectionId}`);
    }
  };

  return (
    <footer className="border-t border-[var(--border-color)] bg-[var(--bg-surface)] pt-12 pb-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand Summary */}
          <div className="space-y-3 sm:col-span-2 lg:col-span-4">
            <TalentBridgeLogo size="md" />
            <p className="max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
              The AI-powered career workspace for freshers and job switchers to audit resumes,
              match best-fit companies, and prepare with structured clarity.
            </p>
          </div>

          {/* Product */}
          <div className="space-y-3 lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Product
            </h3>
            <ul className="space-y-2">
              <li>
                <Link to="/resumes" className={footerLinkClass}>
                  Resume Studio
                </Link>
              </li>
              <li>
                <Link to="/jobs" className={footerLinkClass}>
                  AI Job Matcher
                </Link>
              </li>
              <li>
                <Link to="/companies" className={footerLinkClass}>
                  Company Directory
                </Link>
              </li>
              <li>
                <Link to="/outcomes" className={footerLinkClass}>
                  Application Tracker
                </Link>
              </li>
              <li>
                <Link to="/coach" className={footerLinkClass}>
                  AI Career Coach
                </Link>
              </li>
            </ul>
          </div>

          {/* Resources */}
          <div className="space-y-3 lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Resources
            </h3>
            <ul className="space-y-2">
              <li>
                <Link
                  to="/#features"
                  onClick={(event) => handleLandingHashClick(event, 'features')}
                  className={footerLinkClass}
                >
                  Features
                </Link>
              </li>
              <li>
                <Link
                  to="/#how-it-works"
                  onClick={(event) => handleLandingHashClick(event, 'how-it-works')}
                  className={footerLinkClass}
                >
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  to="/#faq"
                  onClick={(event) => handleLandingHashClick(event, 'faq')}
                  className={footerLinkClass}
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link to={startPath} className={footerLinkClass}>
                  Get Started
                </Link>
              </li>
            </ul>
          </div>

          {/* Account */}
          <div className="space-y-3 lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Account
            </h3>
            <ul className="space-y-2">
              {signedIn ? (
                <>
                  <li>
                    <Link to="/dashboard" className={footerLinkClass}>
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/profile" className={footerLinkClass}>
                      My Profile
                    </Link>
                  </li>
                  <li>
                    <Link to="/roadmap" className={footerLinkClass}>
                      Career Roadmap
                    </Link>
                  </li>
                  <li>
                    <Link to="/roles" className={footerLinkClass}>
                      Role Marketplace
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to="/sign-in" className={footerLinkClass}>
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link to="/sign-up" className={footerLinkClass}>
                      Create Account
                    </Link>
                  </li>
                  <li>
                    <Link to="/dashboard" className={footerLinkClass}>
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/profile" className={footerLinkClass}>
                      My Profile
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Legal */}
          <div className="space-y-3 lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Legal
            </h3>
            <ul className="space-y-2">
              <li>
                <Link to="/privacy-policy" className={footerLinkClass}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className={footerLinkClass}>
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy#ai-processing" className={footerLinkClass}>
                  AI &amp; Data Transparency
                </Link>
              </li>
              <li>
                <a href="mailto:support@talentbridge.app" className={footerLinkClass}>
                  Contact Support
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-10 flex flex-col gap-3 border-t border-[var(--border-color)] pt-6 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
          <span>&copy; {currentYear} TalentBridge. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              to="/privacy-policy"
              className="transition-colors hover:text-[var(--color-primary)]"
            >
              Privacy Policy
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              to="/terms"
              className="transition-colors hover:text-[var(--color-primary)]"
            >
              Terms &amp; Conditions
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default PublicFooter;
