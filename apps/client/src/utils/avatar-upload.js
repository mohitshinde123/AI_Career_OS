export const AVATAR_ACCEPTED_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const AVATAR_ACCEPT_ATTR = 'image/jpeg,image/png,image/webp';
export const MAX_AVATAR_RAW_FILE_BYTES = 5 * 1024 * 1024;
export const TARGET_AVATAR_DIMENSION = 256;
export const TARGET_AVATAR_SOFT_BYTES = 100 * 1024;
export const MAX_AVATAR_DATA_URL_BYTES = 290 * 1024;

const SAFE_AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isRenderableAvatarUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return false;
  if (SAFE_AVATAR_DATA_URL_REGEX.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return false;
}

export function getAvatarInitials(preferredName = '', fallbackName = '', email = '') {
  const candidate = String(preferredName || '').trim() || String(fallbackName || '').trim();
  if (candidate) {
    const parts = candidate.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
    }
    const word = parts[0] || '';
    if (word.length >= 2) {
      return word.slice(0, 2).toUpperCase();
    }
    if (word.length === 1) {
      return word.toUpperCase();
    }
  }

  const cleanEmail = String(email || '').trim();
  if (cleanEmail) {
    const localPart = cleanEmail.split('@')[0] || '';
    const emailTokens = localPart.split(/[._-]+/).filter(Boolean);
    if (emailTokens.length >= 2) {
      return `${emailTokens[0].charAt(0)}${emailTokens[1].charAt(0)}`.toUpperCase();
    }
    if (localPart.length >= 1) {
      return localPart.slice(0, 2).toUpperCase();
    }
  }

  return 'TB';
}

export function validateAvatarFileMeta(file) {
  if (!file) {
    return { valid: false, error: 'Please select an image file to upload.' };
  }

  const mimeType = String(file.type || '').toLowerCase();
  if (!AVATAR_ACCEPTED_MIME_TYPES.includes(mimeType)) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPEG, PNG, or WebP photo.',
    };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: 'Selected image file appears empty. Please choose another photo.',
    };
  }

  if (size > MAX_AVATAR_RAW_FILE_BYTES) {
    return {
      valid: false,
      error: 'Image file is larger than 5MB. Please choose a smaller photo.',
    };
  }

  return { valid: true, error: '' };
}

export function computeSquareCenterCrop(width, height) {
  const safeWidth = Number(width);
  const safeHeight = Number(height);
  if (!Number.isFinite(safeWidth) || !Number.isFinite(safeHeight) || safeWidth <= 0 || safeHeight <= 0) {
    return { sx: 0, sy: 0, sSize: 0 };
  }
  const sSize = Math.min(safeWidth, safeHeight);
  const sx = Math.floor((safeWidth - sSize) / 2);
  const sy = Math.floor((safeHeight - sSize) / 2);
  return { sx, sy, sSize };
}

async function decodeImageForCanvas(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close?.(),
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image. Please try another JPEG, PNG, or WebP file.'));
    };
    img.src = objectUrl;
  });
}

function encodeCanvasAvatarDataUrl(canvas) {
  const qualities = [0.85, 0.78, 0.68, 0.56];
  const webpTest = canvas.toDataURL('image/webp', 0.85);
  const supportsWebp = webpTest.startsWith('data:image/webp;base64,');
  const preferredMime = supportsWebp ? 'image/webp' : 'image/jpeg';

  let best = supportsWebp ? webpTest : canvas.toDataURL('image/jpeg', 0.85);
  if (best.length <= TARGET_AVATAR_SOFT_BYTES) {
    return best;
  }

  for (const quality of qualities) {
    const candidate = canvas.toDataURL(preferredMime, quality);
    best = candidate;
    if (candidate.length <= TARGET_AVATAR_SOFT_BYTES) {
      return candidate;
    }
  }

  if (preferredMime === 'image/webp') {
    for (const quality of [0.82, 0.7, 0.58]) {
      const jpegCandidate = canvas.toDataURL('image/jpeg', quality);
      if (jpegCandidate.length < best.length) {
        best = jpegCandidate;
      }
      if (jpegCandidate.length <= TARGET_AVATAR_SOFT_BYTES) {
        return jpegCandidate;
      }
    }
  }

  return best;
}

export async function resizeAndCompressAvatarFile(file) {
  const metaCheck = validateAvatarFileMeta(file);
  if (!metaCheck.valid) {
    throw new Error(metaCheck.error);
  }

  const decoded = await decodeImageForCanvas(file);
  try {
    const { sx, sy, sSize } = computeSquareCenterCrop(decoded.width, decoded.height);
    if (sSize <= 0) {
      throw new Error('Could not read image dimensions.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_AVATAR_DIMENSION;
    canvas.height = TARGET_AVATAR_DIMENSION;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      decoded.source,
      sx,
      sy,
      sSize,
      sSize,
      0,
      0,
      TARGET_AVATAR_DIMENSION,
      TARGET_AVATAR_DIMENSION,
    );

    const dataUrl = encodeCanvasAvatarDataUrl(canvas);
    if (!isRenderableAvatarUrl(dataUrl) || dataUrl.length > MAX_AVATAR_DATA_URL_BYTES) {
      throw new Error('Processed photo is still too large. Please try a simpler image.');
    }

    return dataUrl;
  } finally {
    decoded.cleanup();
  }
}
