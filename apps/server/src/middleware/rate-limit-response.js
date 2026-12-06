export function retryAfterSecondsForReset(resetTime, fallbackWindowMs, nowMs = Date.now()) {
  const parsedResetAtMs = resetTime instanceof Date
    ? resetTime.getTime()
    : Date.parse(resetTime);
  const resetAtMs = Number.isFinite(parsedResetAtMs)
    ? parsedResetAtMs
    : nowMs + fallbackWindowMs;
  return Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
}

export function setRetryAfterHeader(req, res, fallbackWindowMs) {
  const retryAfterSeconds = retryAfterSecondsForReset(
    req.rateLimit?.resetTime,
    fallbackWindowMs,
  );
  res.setHeader('Retry-After', String(retryAfterSeconds));
  return retryAfterSeconds;
}
