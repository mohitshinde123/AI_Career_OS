import test from "node:test";
import assert from "node:assert/strict";

import {
  A4_PAPER_MIN_HEIGHT_PX,
  A4_PAPER_WIDTH_PX,
  MIN_PREVIEW_SCALE,
  clampManualZoomPercent,
  computeFitScale,
  computeScaledFrameDimensions,
  resolvePreviewScale,
} from "./previewScale.js";

test("computeFitScale auto-fits A4 width inside available stage width with padding", () => {
  const stageWidth = 540;
  const scale = computeFitScale(stageWidth);
  const expected = (stageWidth - 32) / A4_PAPER_WIDTH_PX;

  assert.equal(scale, expected);
  assert.ok(Math.round(A4_PAPER_WIDTH_PX * scale) <= stageWidth - 32 + 1);
});

test("computeFitScale clamps between 0.35 minimum and 1.0 maximum", () => {
  assert.equal(computeFitScale(180), MIN_PREVIEW_SCALE);
  assert.equal(computeFitScale(1200), 1);
  assert.equal(computeFitScale(0), 0.55);
  assert.equal(computeFitScale(NaN), 0.55);
});

test("resolvePreviewScale switches cleanly between Fit mode and manual zoom percent", () => {
  assert.equal(
    resolvePreviewScale({ zoomMode: "fit", fitScale: 0.64, manualZoomPercent: 95 }),
    0.64,
  );
  assert.equal(
    resolvePreviewScale({ zoomMode: "manual", fitScale: 0.64, manualZoomPercent: 95 }),
    0.95,
  );
  assert.equal(
    resolvePreviewScale({ zoomMode: "manual", fitScale: 0.64, manualZoomPercent: 200 }),
    1.2,
  );
  assert.equal(
    resolvePreviewScale({ zoomMode: "manual", fitScale: 0.64, manualZoomPercent: 10 }),
    0.35,
  );
});

test("clampManualZoomPercent rounds and clamps manual zoom bounds", () => {
  assert.equal(clampManualZoomPercent(74.6), 75);
  assert.equal(clampManualZoomPercent(20), 35);
  assert.equal(clampManualZoomPercent(180), 120);
  assert.equal(clampManualZoomPercent(undefined), 80);
});

test("computeScaledFrameDimensions tracks multi-page natural height without overflow", () => {
  const singlePage = computeScaledFrameDimensions(0.5, A4_PAPER_MIN_HEIGHT_PX);
  assert.deepEqual(singlePage, {
    width: Math.round(A4_PAPER_WIDTH_PX * 0.5),
    height: Math.round(A4_PAPER_MIN_HEIGHT_PX * 0.5),
  });

  const twoPages = computeScaledFrameDimensions(0.6, 2246);
  assert.deepEqual(twoPages, {
    width: Math.round(A4_PAPER_WIDTH_PX * 0.6),
    height: Math.round(2246 * 0.6),
  });
});
