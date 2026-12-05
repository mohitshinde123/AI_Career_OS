import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, CalendarDays, ListTree } from 'lucide-react';
import { PublicTopBar } from '../../layouts/PublicLayout.jsx';
import { PublicFooter } from '../../layouts/PublicFooter.jsx';

export function LegalCallout({ title, tone = 'primary', children }) {
  const toneClasses =
    tone === 'warning'
      ? 'border-[var(--color-accent)]/55 bg-[var(--color-secondary-soft)] text-[var(--text-primary)]'
      : 'border-[var(--color-soft-green)]/80 bg-[var(--bg-active-nav)] text-[var(--text-primary)]';

  const titleClasses =
    tone === 'warning' ? 'text-[var(--color-secondary)]' : 'text-[var(--color-primary)]';

  return (
    <div className={`rounded-xl border p-4 sm:p-5 ${toneClasses}`}>
      {title ? (
        <p className={`text-sm font-semibold ${titleClasses}`}>{title}</p>
      ) : null}
      <div className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
        {children}
      </div>
    </div>
  );
}

export function LegalPageLayout({
  title,
  lastUpdated = 'Last Updated: December 2026',
  summary,
  sections = [],
  relatedLink,
  children,
}) {
  const { pathname, hash } = useLocation();
  const [activeId, setActiveId] = useState(() => sections[0]?.id || '');

  // Scroll to #hash target when present, otherwise scroll cleanly to top on mount / route change
  useEffect(() => {
    const rawId = hash ? hash.replace(/^#/, '') : '';
    if (rawId) {
      setActiveId(rawId);
      const frameId = window.requestAnimationFrame(() => {
        const target = document.getElementById(rawId);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      return () => window.cancelAnimationFrame(frameId);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
    setActiveId(sections[0]?.id || '');
    return undefined;
  }, [pathname, hash, sections]);

  // Highlight whichever legal section is currently closest to the viewport reading zone
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window) || sections.length === 0) {
      return undefined;
    }

    const elements = sections
      .map((section) => document.getElementById(section.id))
      .filter(Boolean);

    if (elements.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: '-96px 0px -65% 0px',
        threshold: 0.05,
      },
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [sections]);

  const handleTocClick = (event, sectionId) => {
    const target = document.getElementById(sectionId);
    if (target) {
      event.preventDefault();
      setActiveId(sectionId);
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `${pathname}#${sectionId}`);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-main)] text-[var(--text-primary)]">
      <PublicTopBar isLandingPage={false} />

      <main className="flex-1">
        {/* Nature Theme Document Header */}
        <section className="border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-10 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                to="/"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Back to Home</span>
              </Link>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
                <CalendarDays className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                <span>{lastUpdated}</span>
              </span>
            </div>

            <div className="mt-5 max-w-3xl space-y-4">
              <h1 className="font-display text-3xl font-bold tracking-tight text-balance text-[var(--text-primary)] sm:text-4xl">
                {title}
              </h1>

              {summary ? (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                      Plain-English Summary
                    </p>
                    {relatedLink ? (
                      <Link
                        to={relatedLink.to}
                        className="text-xs font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
                      >
                        {relatedLink.label}
                      </Link>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
                    {summary}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* Two-Column Content + Sticky Table of Contents */}
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 md:py-12 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left Sticky Table of Contents */}
            <aside className="lg:col-span-4 xl:col-span-3" aria-label="Table of contents">
              <nav className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 lg:sticky lg:top-24">
                <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
                  <ListTree className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    On this page
                  </h2>
                </div>
                <ul className="mt-3 space-y-1">
                  {sections.map((section) => {
                    const isActive = activeId === section.id;
                    return (
                      <li key={section.id}>
                        <a
                          href={`#${section.id}`}
                          onClick={(event) => handleTocClick(event, section.id)}
                          aria-current={isActive ? 'location' : undefined}
                          className={`block rounded-lg px-2.5 py-2 text-xs leading-snug transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-active-nav)] font-semibold text-[var(--color-primary)]'
                              : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {section.title}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>

            {/* Right Legal Document Body */}
            <div className="lg:col-span-8 xl:col-span-9">
              <article className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 sm:p-8">
                <div className="space-y-8">{children}</div>
              </article>
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}

export default LegalPageLayout;
