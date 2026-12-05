import { useEffect, useId, useRef, useState } from 'react';

/**
 * Lightweight, keyboard- and touch-accessible explanatory tooltip.
 * Supports hover, focus, click toggle, Escape dismissal, and outside-click close.
 */
export default function InfoTooltip({
  label,
  content,
  align = 'left',
  className = '',
}) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const open = pinned || hovered || focused;
  const tooltipId = useId();
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function closeAll() {
      setPinned(false);
      setHovered(false);
      setFocused(false);
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeAll();
      }
    }

    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeAll();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  const positionClass =
    align === 'right'
      ? 'right-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setPinned((prev) => {
            const next = !prev;
            if (!next) {
              setHovered(false);
              setFocused(false);
            }
            return next;
          });
        }}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!containerRef.current?.contains(event.relatedTarget)) {
            setFocused(false);
          }
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] font-mono text-[10px] font-semibold leading-none text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        ?
      </button>

      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={`absolute top-full z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-[var(--text-primary)] shadow-lg ${positionClass}`}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
