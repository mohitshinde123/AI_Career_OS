import { useEffect, useState } from 'react';
import { getAvatarInitials, isRenderableAvatarUrl } from '../../utils/avatar-upload.js';

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-20 w-20 text-xl sm:h-24 sm:w-24 sm:text-2xl',
};

export default function UserAvatar({
  avatarUrl = '',
  name = '',
  fallbackName = '',
  email = '',
  size = 'md',
  className = '',
  alt = '',
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const initials = getAvatarInitials(name, fallbackName, email);
  const displayAlt = alt || String(name || fallbackName || 'Profile avatar').trim();
  const canRenderImage = isRenderableAvatarUrl(avatarUrl) && !imgError;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-color)] bg-[var(--bg-active-nav)] font-semibold text-[var(--color-primary)] select-none ${sizeClass} ${className}`}
    >
      {canRenderImage ? (
        <img
          src={avatarUrl}
          alt={displayAlt}
          onError={() => setImgError(true)}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
