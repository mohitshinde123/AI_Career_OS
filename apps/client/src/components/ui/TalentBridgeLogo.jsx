import { Link } from 'react-router-dom';

const LOGO_SRC = '/assets/talentbridge-logo.png';
const MARK_SRC = '/assets/talentbridge-mark.png';

const SIZE_PRESETS = Object.freeze({
  sm: Object.freeze({
    logoHeight: 'h-8',
    mark: 'h-6 w-6',
  }),
  md: Object.freeze({
    logoHeight: 'h-10',
    mark: 'h-8 w-8',
  }),
  lg: Object.freeze({
    logoHeight: 'h-12',
    mark: 'h-10 w-10',
  }),
});

/**
 * Exact TalentBridge tree-and-swing emblem cropped cleanly from the attached brand logo.
 */
export function TalentBridgeMark({ className = 'h-7 w-7', size, ...props }) {
  const inlineStyle = typeof size === 'number'
    ? { width: size, height: size, ...(props.style || {}) }
    : props.style;

  const { style: _ignoredStyle, ...imgProps } = props;

  return (
    <img
      src={MARK_SRC}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={inlineStyle}
      className={`shrink-0 select-none object-contain ${className}`.trim()}
      {...imgProps}
    />
  );
}

/**
 * Clickable exact TalentBridge brand logo.
 * Always navigates directly to the main Landing Page (`/`) and smoothly scrolls to top.
 */
export function TalentBridgeLogo({
  size = 'md',
  variant = 'light',
  iconOnly = false,
  showWordmark,
  markClassName,
  className = '',
  onClick,
  ariaLabel = 'TalentBridge — Go to landing page',
}) {
  const preset = SIZE_PRESETS[size] || SIZE_PRESETS.md;
  const shouldHideWordmark = iconOnly || showWordmark === false;

  const surfaceClass = variant === 'dark'
    ? 'rounded-lg bg-[#FAF9F5]/95 px-2.5 py-1 ring-1 ring-[#E8E3DA]/40'
    : 'dark:rounded-lg dark:bg-[#FAF9F5]/95 dark:px-2.5 dark:py-1';

  function handleClick(event) {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (typeof onClick === 'function') {
      onClick(event);
    }
  }

  return (
    <Link
      to="/"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md no-underline transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 ${surfaceClass} ${className}`.trim()}
    >
      {shouldHideWordmark ? (
        <TalentBridgeMark className={markClassName || preset.mark} />
      ) : (
        <img
          src={LOGO_SRC}
          alt="TalentBridge"
          draggable={false}
          className={`w-auto select-none object-contain ${markClassName || preset.logoHeight}`.trim()}
        />
      )}
    </Link>
  );
}

export default TalentBridgeLogo;
