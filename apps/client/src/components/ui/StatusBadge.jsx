import {
  STATUS_BADGE_CONFIG,
  resolveStatusBadgeMeta,
} from './status-badge-meta.js';

export { STATUS_BADGE_CONFIG, resolveStatusBadgeMeta };

const SIZE_CLASSES = Object.freeze({
  sm: 'px-2 py-0.5 text-[11px] leading-4 gap-1.5',
  md: 'px-2.5 py-1 text-xs leading-4 gap-1.5',
});

export function StatusBadge({
  status = 'upcoming',
  label,
  size = 'sm',
  showDot = false,
  className = '',
  title,
}) {
  const meta = resolveStatusBadgeMeta(status, label);
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  return (
    <span
      title={title || meta.label}
      className={`inline-flex items-center whitespace-nowrap rounded-full border font-medium tabular-nums ${sizeClass} ${meta.classes} ${className}`.trim()}
    >
      {showDot ? (
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClasses}`} aria-hidden="true" />
      ) : null}
      <span>{meta.label}</span>
    </span>
  );
}

export default StatusBadge;
