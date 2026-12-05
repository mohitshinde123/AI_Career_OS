export const A4_PAPER_WIDTH_PX = 794;
export const A4_PAPER_MIN_HEIGHT_PX = 1123;
export const MIN_PREVIEW_SCALE = 0.35;
export const MAX_FIT_SCALE = 1;
export const MIN_MANUAL_ZOOM_PERCENT = 35;
export const MAX_MANUAL_ZOOM_PERCENT = 120;
export const DEFAULT_PREVIEW_PADDING_PX = 32;

export function computeFitScale(
  stageWidth,
  paddingPx = DEFAULT_PREVIEW_PADDING_PX,
) {
  const numericWidth = Number(stageWidth);

  if (!Number.isFinite(numericWidth) || numericWidth <= 0) {
    return 0.55;
  }

  const availableWidth = Math.max(0, numericWidth - paddingPx);
  const rawScale = availableWidth / A4_PAPER_WIDTH_PX;

  return Math.min(MAX_FIT_SCALE, Math.max(MIN_PREVIEW_SCALE, rawScale));
}

export function clampManualZoomPercent(zoomPercent) {
  const numericZoom = Number(zoomPercent);

  if (!Number.isFinite(numericZoom)) {
    return 80;
  }

  return Math.round(
    Math.min(
      MAX_MANUAL_ZOOM_PERCENT,
      Math.max(MIN_MANUAL_ZOOM_PERCENT, numericZoom),
    ),
  );
}

export function resolvePreviewScale({
  zoomMode = "fit",
  fitScale = 0.55,
  manualZoomPercent = 80,
} = {}) {
  if (zoomMode === "fit") {
    const numericFit = Number(fitScale);
    if (!Number.isFinite(numericFit) || numericFit <= 0) {
      return 0.55;
    }
    return Math.min(MAX_FIT_SCALE, Math.max(MIN_PREVIEW_SCALE, numericFit));
  }

  return clampManualZoomPercent(manualZoomPercent) / 100;
}

export function computeScaledFrameDimensions(
  scale,
  paperHeight = A4_PAPER_MIN_HEIGHT_PX,
) {
  const safeScale = Math.min(
    MAX_MANUAL_ZOOM_PERCENT / 100,
    Math.max(MIN_PREVIEW_SCALE, Number(scale) || 0.55),
  );
  const effectiveHeight = Math.max(
    A4_PAPER_MIN_HEIGHT_PX,
    Number(paperHeight) || A4_PAPER_MIN_HEIGHT_PX,
  );

  return {
    width: Math.round(A4_PAPER_WIDTH_PX * safeScale),
    height: Math.round(effectiveHeight * safeScale),
  };
}
