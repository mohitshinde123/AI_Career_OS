import { useEffect } from 'react';
import { Drawer } from 'vaul';
import { X } from 'lucide-react';
import {
  AnimatePresence,
  DESKTOP_DRAWER_VARIANTS,
  OVERLAY_FADE_TRANSITION,
  m,
} from '../lib/motion.js';
import { useIsMobile } from '../lib/use-media-query.js';

/**
 * ResponsiveDrawer:
 * - Mobile (<768px): swipeable `vaul` bottom sheet with drag handle and safe-area padding.
 * - Desktop (>=768px): GPU-accelerated spring slide-over drawer (transform + opacity only).
 */
export default function ResponsiveDrawer({
  open,
  onClose,
  title,
  description,
  kicker,
  maxWidthClass = 'max-w-xl',
  forceBottomSheet = false,
  children,
}) {
  const isMobile = useIsMobile();
  const useBottomSheet = forceBottomSheet || isMobile;

  useEffect(() => {
    if (!open || useBottomSheet) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, useBottomSheet]);

  if (useBottomSheet) {
    return (
      <Drawer.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose?.();
        }}
        shouldScaleBackground={false}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-[#151C17]/55 backdrop-blur-[2px]" />
          <Drawer.Content
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] flex-col rounded-t-2xl border-t border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl outline-none"
          >
            <div className="mx-auto mt-3 mb-2 h-1.5 w-12 shrink-0 rounded-full bg-[var(--border-color)]" />
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 pb-3.5 pt-1">
              <div className="min-w-0">
                {kicker ? (
                  <p className="mb-1 text-xs font-medium text-[var(--color-primary)]">
                    {kicker}
                  </p>
                ) : null}
                <Drawer.Title className="m-0 text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {title}
                </Drawer.Title>
                {description ? (
                  <Drawer.Description className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
                    {description}
                  </Drawer.Description>
                ) : (
                  <Drawer.Description className="sr-only">{title}</Drawer.Description>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4 pb-6 sm:px-5">
              {children}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <m.div
            key="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: OVERLAY_FADE_TRANSITION }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            className="fixed inset-0 bg-[#151C17]/55 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <m.section
            key="drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            variants={DESKTOP_DRAWER_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`relative z-10 flex h-full w-full ${maxWidthClass} flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl`}
          >
            <header className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] px-5 py-3.5">
              <div className="min-w-0">
                {kicker ? (
                  <p className="mb-1 text-xs font-medium text-[var(--color-primary)]">
                    {kicker}
                  </p>
                ) : null}
                <h2 className="m-0 text-lg font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
                {description ? (
                  <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">{description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {children}
            </div>
          </m.section>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
