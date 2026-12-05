import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");

import { env } from "../../config/env.js";
import { ResumeAIError } from "./resume-ai.errors.js";

/**
 * The primary model can be overridden per environment. The built-in ordered
 * fallback chain is intentionally limited to the two confirmed model IDs.
 */
export const GEMINI_MODEL =
  String(process.env.GEMINI_MODEL || "gemini-4-hydrogen").trim() ||
  "gemini-4-hydrogen";

const FALLBACK_MODELS = Object.freeze([
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
]);

export const GEMINI_MODEL_CANDIDATES = Object.freeze(
  [...new Set([GEMINI_MODEL, ...FALLBACK_MODELS])].filter(Boolean),
);

const PROVIDER_FAILURE_MESSAGE =
  "Gemini could not complete this request. Please retry.";
const PROVIDER_UNAVAILABLE_MESSAGE =
  "Gemini is temporarily unavailable. Your resume data has not been changed. Please retry shortly.";
const MODEL_UNAVAILABLE_MESSAGE =
  "No available Gemini model was found for this API key.";
const NOT_CONFIGURED_MESSAGE =
  "Resume AI is not configured. Add a valid GEMINI_API_KEY in Settings > Secrets and restart the server.";
const INVALID_API_KEY_MESSAGE =
  "Your Gemini API key was rejected or lacks permission. Please check or select a valid GEMINI_API_KEY in Settings > Secrets and try again.";

const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const PERMANENT_CLIENT_STATUSES = new Set([400, 401, 403]);
const ROTATION_WAIT_MS = 2500;
const ROTATION_JITTER_RATIO = 0.2;
const MODEL_DISCOVERY_LIMIT = 300;
const MAX_DISCOVERED_MODELS = 5;

let cachedClient = null;

const JSON_SCHEMA_KEYS = new Set([
  "$id",
  "$defs",
  "$ref",
  "$anchor",
  "type",
  "format",
  "title",
  "description",
  "enum",
  "items",
  "prefixItems",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
  "oneOf",
  "properties",
  "additionalProperties",
  "required",
  "propertyOrdering",
]);

const GEMINI_RESPONSE_SCHEMA_KEYS = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "propertyOrdering",
  "anyOf",
  "default",
  "example",
  "maxProperties",
  "minProperties",
  "pattern",
]);

function cloneSchemaValue(value, allowedKeys) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneSchemaValue(item, allowedKeys));
  }
  if (!value || typeof value !== "object") return value;

  const result = {};
  for (const [key, child] of Object.entries(value)) {
    if (!allowedKeys.has(key)) continue;

    if (
      (key === "properties" || key === "$defs") &&
      child &&
      typeof child === "object" &&
      !Array.isArray(child)
    ) {
      result[key] = Object.fromEntries(
        Object.entries(child).map(([schemaName, schemaValue]) => [
          schemaName,
          cloneSchemaValue(schemaValue, allowedKeys),
        ]),
      );
      continue;
    }
    result[key] = cloneSchemaValue(child, allowedKeys);
  }
  return result;
}

function prepareJsonSchema(schema) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    throw new ResumeAIError(
      "The Gemini JSON response schema must be an object.",
      400,
      "AI_SCHEMA_CONFIG_INVALID",
    );
  }
  return cloneSchemaValue(schema, JSON_SCHEMA_KEYS);
}

function prepareGeminiResponseSchema(schema) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    throw new ResumeAIError(
      "The Gemini response schema must be an object.",
      400,
      "AI_SCHEMA_CONFIG_INVALID",
    );
  }
  return cloneSchemaValue(schema, GEMINI_RESPONSE_SCHEMA_KEYS);
}

export function normalizeEnvSecret(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  const unquoted = trimmed.replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
  if (/^(?:your[_-].*|replace[_-].*|placeholder|changeme|undefined|null)$/i.test(unquoted)) {
    return "";
  }
  return unquoted;
}

function getApiKey() {
  return normalizeEnvSecret(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || "");
}

function redactSensitiveText(value, apiKey = "") {
  let text = String(value ?? "");
  if (apiKey) text = text.split(apiKey).join("[REDACTED_API_KEY]");
  return text.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_GEMINI_API_KEY]");
}

function sanitizeLogValue(value, apiKey = "", seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") return redactSensitiveText(value, apiKey);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value !== "object") return String(value);
  if (depth > 8) return "[MAX_DEPTH]";
  if (seen.has(value)) return "[CIRCULAR]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogValue(item, apiKey, seen, depth + 1));
  }

  const sanitized = {};
  for (const [key, child] of Object.entries(value)) {
    if (/api.?key|authorization|access.?token|refresh.?token|secret/i.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else {
      sanitized[key] = sanitizeLogValue(child, apiKey, seen, depth + 1);
    }
  }
  return sanitized;
}

function tryParseJsonObject(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function getProviderErrorInfo(error) {
  const sdkMessage = String(
    error?.message || error || "Unknown Gemini SDK error",
  );
  const parsedPayload = tryParseJsonObject(sdkMessage);
  const providerPayload = parsedPayload?.error || parsedPayload || {};

  const status =
    error?.status ??
    error?.statusCode ??
    error?.response?.status ??
    providerPayload?.code ??
    providerPayload?.statusCode ??
    null;
  const message = String(
    providerPayload?.message || providerPayload?.error?.message || sdkMessage,
  );
  const errorDetails =
    error?.errorDetails ??
    error?.details ??
    providerPayload?.details ??
    providerPayload?.errorDetails ??
    providerPayload?.error?.details ??
    null;
  const providerStatus =
    providerPayload?.status || providerPayload?.reason || error?.code || null;

  return {
    status,
    message,
    errorDetails,
    providerStatus,
    sdkMessage,
    sdkErrorName: error?.name || "Error",
    cause: error?.cause
      ? {
          name: error.cause.name || null,
          code: error.cause.code || null,
          message: String(error.cause.message || error.cause),
        }
      : null,
  };
}

function normalizedStatus(errorInfo) {
  if (errorInfo?.status === null || errorInfo?.status === undefined || errorInfo?.status === "") {
    return null;
  }
  const value = Number(errorInfo.status);
  return Number.isFinite(value) ? value : null;
}

function providerStatusText(errorInfo) {
  return [errorInfo?.providerStatus, errorInfo?.message, errorInfo?.sdkMessage]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
}

export function isApiKeyOrPermissionError(errorInfo) {
  const status = normalizedStatus(errorInfo);
  if (status === 401 || status === 403) return true;
  const text = [
    errorInfo?.message,
    errorInfo?.sdkMessage,
    errorInfo?.providerStatus,
    JSON.stringify(errorInfo?.errorDetails ?? null),
  ]
    .join(" ")
    .toLowerCase();
  return /api_key_invalid|api key not valid|invalid api key|permission_denied|unauthenticated|api key expired/.test(
    text,
  );
}

function isPermanentClientError(errorInfo) {
  return (
    PERMANENT_CLIENT_STATUSES.has(normalizedStatus(errorInfo)) ||
    isApiKeyOrPermissionError(errorInfo)
  );
}

function isModelNotFound(errorInfo) {
  return (
    normalizedStatus(errorInfo) === 404 ||
    /\bNOT_FOUND\b|\bMODEL_NOT_FOUND\b/.test(providerStatusText(errorInfo))
  );
}

function isTransientProviderError(errorInfo) {
  const networkText = [
    errorInfo?.message,
    errorInfo?.sdkMessage,
    errorInfo?.cause?.code,
    errorInfo?.cause?.message,
    errorInfo?.sdkErrorName,
  ].filter(Boolean).join(" ").toLowerCase();

  return (
    TRANSIENT_HTTP_STATUSES.has(normalizedStatus(errorInfo)) ||
    /\bUNAVAILABLE\b|\bRESOURCE_EXHAUSTED\b/.test(providerStatusText(errorInfo)) ||
    errorInfo?.sdkErrorName === "TypeError" ||
    /fetch failed|econnreset|etimedout|und_err_connect_timeout|network error|socket/.test(networkText)
  );
}

function buildDevelopmentDiagnosticHint(errorInfo, model) {
  const status = normalizedStatus(errorInfo);
  const text = [
    errorInfo?.message,
    errorInfo?.sdkMessage,
    errorInfo?.providerStatus,
    JSON.stringify(errorInfo?.errorDetails ?? null),
  ].join(" ").toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    /api.?key|api_key_invalid|unauthenticated|permission_denied|invalid credential|not authorized/.test(text)
  ) {
    return "API key or permission issue: verify GEMINI_API_KEY and the API permissions for this project.";
  }
  if (
    status === 404 ||
    /model[^.\n]*(not found|unknown|unsupported)|not_found|model_not_found/.test(text)
  ) {
    return `Model issue: ${model} is not available to this API key. The service will discover another Flash/Pro model if available.`;
  }
  if (
    status === 400 ||
    /invalid_argument|responsejsonschema|responseschema|json schema|schema validation|structured output/.test(text)
  ) {
    return "Request/schema issue: inspect the Gemini structured response schema and request fields.";
  }
  if (status === 429 || /resource_exhausted|quota|rate limit/.test(text)) {
    return "Gemini returned a rate-limit or resource-exhaustion response. The service rotates to the next model and retries after a jittered delay.";
  }
  if (/unavailable|high demand|overloaded/.test(text) || [500, 502, 503, 504].includes(status)) {
    return "Temporary Gemini capacity/provider issue. The service rotates models and performs one delayed second pass.";
  }
  if (/enotfound|econnrefused|etimedout|network|fetch failed|socket/.test(text)) {
    return "Network issue: verify outbound HTTPS connectivity to the Gemini Developer API.";
  }
  return "Unclassified Gemini SDK issue. Inspect status, providerStatus and errorDetails; request data and credentials are omitted from logs.";
}

function logGeminiSdkError(error, apiKey, model, options = {}) {
  const info = getProviderErrorInfo(error);
  const diagnosticHint = buildDevelopmentDiagnosticHint(info, model);
  const record = {
    provider: "Google Gemini",
    operation: options.operation || "generateContent",
    model,
    status: info.status,
    message: redactSensitiveText(info.message, apiKey),
    errorDetails: sanitizeLogValue(info.errorDetails, apiKey),
    providerStatus: info.providerStatus,
    sdkErrorName: info.sdkErrorName,
    sdkMessage: redactSensitiveText(info.sdkMessage, apiKey),
    cause: info.cause
      ? {
          name: info.cause.name,
          code: info.cause.code,
          message: redactSensitiveText(info.cause.message, apiKey),
        }
      : null,
    diagnosticHint:
      env.NODE_ENV === "development"
        ? diagnosticHint
        : "Gemini provider request failed. See status and providerStatus; sensitive data was omitted.",
    attempt: options.attempt ?? 1,
    round: options.round ?? 1,
    willRetry: Boolean(options.willRetry),
    willFallback: Boolean(options.willFallback),
  };
  const isRecoverable = Boolean(options.willRetry || options.willFallback);
  if (isRecoverable) {
    console.warn("[ResumeAI] Gemini SDK attempt failed; retrying or rotating model", record);
  } else {
    console.error("[ResumeAI] Gemini SDK request failed", record);
  }
  return { errorInfo: info, diagnosticHint };
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function getJitteredRotationDelay() {
  const min = ROTATION_WAIT_MS * (1 - ROTATION_JITTER_RATIO);
  const max = ROTATION_WAIT_MS * (1 + ROTATION_JITTER_RATIO);
  return Math.round(min + Math.random() * (max - min));
}

async function getGeminiClient() {
  const apiKey = getApiKey();
  if (!apiKey) {
    cachedClient = null;
    throw new ResumeAIError(NOT_CONFIGURED_MESSAGE, 503, "AI_NOT_CONFIGURED");
  }

  if (cachedClient?.apiKey === apiKey) {
    return cachedClient.promise;
  }

  const promise = import("@google/genai").then(({ GoogleGenAI }) => {
    if (typeof GoogleGenAI !== "function") {
      throw new Error("The @google/genai package does not export GoogleGenAI.");
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 60000,
        headers: {
          "User-Agent": "aistudio-build",
        },
        retryOptions: {
          // The service controls model rotation and retry timing itself.
          attempts: 1,
          initialDelay: 0,
          maxDelay: 0,
          jitter: 0,
          httpStatusCodes: [],
        },
      },
    });
  });

  cachedClient = { apiKey, promise };
  try {
    return await promise;
  } catch (error) {
    if (cachedClient?.promise === promise) cachedClient = null;
    const info = getProviderErrorInfo(error);
    const { diagnosticHint } = logGeminiSdkError(error, apiKey, GEMINI_MODEL, {
      operation: "client initialization",
    });
    throw new ResumeAIError(
      "The Gemini client could not be initialized. Check the server Gemini configuration.",
      503,
      "AI_PROVIDER_FAILED",
      env.NODE_ENV === "development" ? { ...info, diagnosticHint } : undefined,
    );
  }
}

function stripMarkdownCodeFence(value) {
  const source = String(value ?? "").trim();
  const fullFence = source.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fullFence) return fullFence[1].trim();
  return source
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

function parseJsonText(text) {
  const unfenced = stripMarkdownCodeFence(text);
  if (!unfenced) {
    throw new ResumeAIError(
      "The AI provider returned an empty response. Please retry.",
      502,
      "AI_OUTPUT_INVALID",
    );
  }
  try {
    return JSON.parse(unfenced);
  } catch {
    throw new ResumeAIError(
      "The AI provider returned invalid structured JSON. Please retry.",
      502,
      "AI_OUTPUT_INVALID",
    );
  }
}

export function createPermanentProviderError(errorInfo, model, apiKey) {
  const isKeyIssue = isApiKeyOrPermissionError(errorInfo);
  const status = isKeyIssue ? 503 : normalizedStatus(errorInfo) || 502;
  const code = isKeyIssue ? "AI_API_KEY_INVALID" : "AI_PROVIDER_FAILED";
  const userMessage = isKeyIssue ? INVALID_API_KEY_MESSAGE : PROVIDER_FAILURE_MESSAGE;
  const diagnosticHint = buildDevelopmentDiagnosticHint(errorInfo, model);
  return new ResumeAIError(
    userMessage,
    status,
    code,
    {
      provider: "Google Gemini",
      model,
      status: errorInfo.status,
      providerStatus: errorInfo.providerStatus,
      message: redactSensitiveText(errorInfo.message, apiKey),
      ...(env.NODE_ENV === "development" ? { diagnosticHint } : {}),
    },
  );
}

function createExhaustedProviderError(failures, apiKey) {
  const attemptedModels = failures.map((failure) => ({
    model: failure.model,
    status: failure.errorInfo.status,
    providerStatus: failure.errorInfo.providerStatus,
    message: redactSensitiveText(failure.errorInfo.message, apiKey),
  }));
  const hasTransientFailure = failures.some((failure) => failure.kind === "transient");
  const allFailuresAreUnavailable = failures.length > 0 && failures.every(
    (failure) => failure.kind === "transient" || failure.kind === "model_not_found",
  );

  if (hasTransientFailure && allFailuresAreUnavailable) {
    return new ResumeAIError(
      PROVIDER_UNAVAILABLE_MESSAGE,
      503,
      "AI_PROVIDER_UNAVAILABLE",
      { attemptedModels },
    );
  }

  if (failures.length > 0 && failures.every((failure) => failure.kind === "model_not_found")) {
    return new ResumeAIError(
      MODEL_UNAVAILABLE_MESSAGE,
      503,
      "AI_MODEL_UNAVAILABLE",
      { attemptedModels },
    );
  }

  return new ResumeAIError(
    PROVIDER_FAILURE_MESSAGE,
    502,
    "AI_PROVIDER_FAILED",
    env.NODE_ENV === "development" ? { attemptedModels } : undefined,
  );
}

function normalizeListedModelName(model) {
  const name = String(model?.name || model?.baseModelId || "").trim();
  if (!name) return "";
  if (name.startsWith("models/")) return name.slice("models/".length);
  return name;
}

function modelSupportsGenerateContent(model) {
  const actions = model?.supportedActions || model?.supportedGenerationMethods || [];
  return Array.isArray(actions) && actions.some(
    (action) => String(action).toLowerCase() === "generatecontent",
  );
}

function isFlashOrProModel(modelName) {
  const name = String(modelName || "").toLowerCase();
  return /(?:^|[-/])(flash|pro)(?:[-./]|$)/i.test(name) || /gemini.*(?:flash|pro)/i.test(name);
}

/**
 * Query ai.models.list() at most once after any configured model returns 404.
 * The SDK returns a Pager implementing AsyncIterable<Model>. Only models that
 * explicitly advertise the generateContent action and have Flash/Pro names
 * are candidates. Configured or already-attempted model IDs are excluded.
 */
async function discoverAvailableFlashOrProModels(client, excludedModels, apiKey) {
  const discovered = [];
  const seen = new Set(excludedModels);
  let inspected = 0;

  try {
    const pager = await client.models.list();
    for await (const model of pager) {
      inspected += 1;
      const modelName = normalizeListedModelName(model);
      if (
        modelName &&
        !seen.has(modelName) &&
        modelSupportsGenerateContent(model) &&
        isFlashOrProModel(modelName)
      ) {
        seen.add(modelName);
        discovered.push({
          model: modelName,
          priority: /flash/i.test(modelName) ? 0 : 1,
        });
      }
      if (inspected >= MODEL_DISCOVERY_LIMIT || discovered.length >= MAX_DISCOVERED_MODELS) {
        break;
      }
    }
  } catch (error) {
    const info = getProviderErrorInfo(error);
    logGeminiSdkError(error, apiKey, "models.list", {
      operation: "models.list",
      willFallback: false,
    });
    if (isPermanentClientError(info)) {
      throw createPermanentProviderError(info, "models.list", apiKey);
    }
    return [];
  }

  return discovered
    .sort((left, right) => left.priority - right.priority || left.model.localeCompare(right.model))
    .map((item) => item.model);
}

export function buildGeminiModelRequest(baseRequest, model) {
  const isGemini4 = /^gemini-4(?:-|$)/i.test(String(model || "").trim());
  const nextConfig = { ...(baseRequest?.config || {}) };
  if (isGemini4) {
    // Gemini 4 models reject deprecated sampling parameters and count thinking
    // tokens toward maxOutputTokens, so omit both on gemini-4-* calls.
    delete nextConfig.temperature;
    delete nextConfig.topP;
    delete nextConfig.topK;
    delete nextConfig.candidateCount;
    delete nextConfig.maxOutputTokens;
  }
  return {
    ...baseRequest,
    model,
    config: nextConfig,
  };
}

async function generateWithModel(client, request, model) {
  const response = await client.models.generateContent(
    buildGeminiModelRequest(request, model),
  );
  return parseJsonText(response?.text);
}

/**
 * Groq is the primary Resume AI provider. Gemini remains the secondary
 * provider and is called only when Groq is not configured or Groq models
 * fail to produce valid structured JSON.
 */
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_API_URL = "https://api.groq.com/openai/v1/models";
const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_TIMEOUT_MS = 30000;
const GROQ_DISCOVERY_TIMEOUT_MS = 15000;
const GROQ_NETWORK_RETRY_LIMIT = 2;
const GROQ_NETWORK_RETRY_DELAY_MS = 1000;
const GROQ_TRANSIENT_HTTP_STATUSES = new Set([
  408,
  409,
  425,
  429,
  500,
  502,
  503,
  504,
]);

const GROQ_MAX_TOKENS_CAP = 4096;
const GROQ_AUTH_COOLDOWN_MS = 10 * 60 * 1000;
let groqAuthFailureCache = null;

function getGroqApiKey() {
  return normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || "");
}

function getGroqPrimaryModel() {
  return String(
    env.GROQ_MODEL || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
  ).trim() || DEFAULT_GROQ_MODEL;
}

export function isGroqAuthCooldownActive(apiKey) {
  if (!apiKey || !groqAuthFailureCache) return false;
  if (groqAuthFailureCache.apiKey !== apiKey) return false;
  if (Date.now() >= groqAuthFailureCache.expiresAt) {
    groqAuthFailureCache = null;
    return false;
  }
  return true;
}

export function markGroqAuthFailed(apiKey) {
  if (!apiKey) return;
  groqAuthFailureCache = {
    apiKey,
    expiresAt: Date.now() + GROQ_AUTH_COOLDOWN_MS,
  };
}

export function resetGroqAuthFailureCache() {
  groqAuthFailureCache = null;
}

export function clampGroqMaxTokens(maxOutputTokens) {
  const numeric = Number(maxOutputTokens);
  if (!Number.isFinite(numeric) || numeric <= 0) return GROQ_MAX_TOKENS_CAP;
  return Math.min(Math.max(256, Math.floor(numeric)), GROQ_MAX_TOKENS_CAP);
}

export function isGeneralGroqChatModel(modelId) {
  const normalized = String(modelId || "").trim().toLowerCase();
  if (!normalized) return false;
  if (
    /(?:^|[-_/.])(whisper|tts|guard|safeguard|embed|orpheus|playai|compound|rerank|moderation)(?:[-_/.]|$)/i.test(
      normalized,
    ) ||
    /(whisper|text-to-speech|embedding|moderation|prompt-guard|vision-preview)/i.test(
      normalized,
    )
  ) {
    return false;
  }
  return true;
}

function scoreGroqChatModel(modelId) {
  const id = String(modelId || "").toLowerCase();
  if (/llama-3\.3-70b/.test(id)) return 0;
  if (/llama-3\.1-8b-instant/.test(id)) return 1;
  if (/llama-4|llama-3\./.test(id)) return 2;
  if (/qwen|mixtral|gemma/.test(id)) return 3;
  return 4;
}

export function isGroqJsonValidationError(errorInfo) {
  const status = Number(errorInfo?.status);
  if (status !== 400) return false;
  const text = [
    errorInfo?.providerStatus,
    errorInfo?.message,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return /json_validate_failed|failed to generate json|response_format|json_object/.test(text);
}

async function discoverGroqChatModel(apiKey, excludedModels = []) {
  if (typeof fetch !== "function") {
    throw new Error("Node.js native fetch is not available in this runtime.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    GROQ_DISCOVERY_TIMEOUT_MS,
  );

  try {
    const response = await fetch(GROQ_MODELS_API_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    });

    const responseText = await response.text();
    const body = tryParseJsonObject(responseText);

    if (!response.ok) {
      const error = new Error(
        body?.error?.message ||
        body?.message ||
        `Groq models endpoint returned HTTP ${response.status}.`,
      );
      error.name = "GroqModelsAPIError";
      error.status = response.status;
      error.providerMessage = error.message;
      throw error;
    }

    const excluded = new Set(
      excludedModels.map((model) => String(model).trim().toLowerCase()),
    );
    const models = Array.isArray(body?.data) ? body.data : [];
    const eligible = models
      .filter((model) => {
        const id = String(model?.id || "").trim();
        return id &&
          !excluded.has(id.toLowerCase()) &&
          model.active !== false &&
          isGeneralGroqChatModel(id);
      })
      .sort((a, b) => scoreGroqChatModel(a.id) - scoreGroqChatModel(b.id));
    const candidate = eligible[0];

    if (!candidate?.id) {
      throw new Error("Groq did not return an available general chat model.");
    }

    console.info("[ResumeAI] Discovered an available Groq chat model", {
      provider: "Groq",
      model: candidate.id,
      availableModelCount: models.length,
    });

    return String(candidate.id);
  } finally {
    clearTimeout(timeout);
  }
}

function createGroqSystemMessage({
  systemInstruction,
  responseJsonSchema,
  responseSchema,
}) {
  const schema = responseJsonSchema ?? responseSchema;
  const schemaText = schema
    ? JSON.stringify(schema, null, 2)
    : "No formal schema was supplied. Return one valid JSON object.";

  return [
    systemInstruction ? String(systemInstruction).trim() : "",
    "You must return the result as valid JSON. JSON mode is enabled. Return only one JSON object, with no Markdown code fences, comments, or explanatory text outside the JSON value.",
    schema
      ? [
          "The following is the exact required output schema in JSON Schema format.",
          "Use the exact property names and value types shown. Include every key listed in the schema's required array. Do not rename, omit, or add keys when the schema disallows additional properties. Follow nested object, array-item, enum, and nullability definitions exactly.",
          "Required output schema (JSON):",
          schemaText,
        ].join("\n\n")
      : schemaText,
  ].filter(Boolean).join("\n\n");
}

function getGroqErrorInfo(error) {
  const message = String(error?.message || error || "Unknown Groq API error");
  const parsedPayload = tryParseJsonObject(message);
  const payload = parsedPayload?.error || parsedPayload || {};
  const status =
    error?.status ??
    error?.statusCode ??
    error?.response?.status ??
    payload?.status ??
    payload?.code ??
    null;

  return {
    status,
    message: String(payload?.message || error?.providerMessage || message),
    providerStatus: payload?.type || payload?.code || error?.code || null,
    errorName: error?.name || "Error",
    cause: error?.cause
      ? {
          name: error.cause.name || null,
          code: error.cause.code || null,
          message: String(error.cause.message || error.cause),
        }
      : null,
  };
}

function isTransientGroqFailure(errorInfo, error) {
  if (error?.code === "AI_OUTPUT_INVALID") return false;
  const status = Number(errorInfo?.status);
  const text = [
    errorInfo?.message,
    errorInfo?.cause?.code,
    errorInfo?.cause?.message,
    error?.message,
    error?.cause?.code,
    error?.cause?.message,
  ].filter(Boolean).join(" ").toLowerCase();

  return (
    GROQ_TRANSIENT_HTTP_STATUSES.has(status) ||
    errorInfo?.errorName === "AbortError" ||
    errorInfo?.errorName === "TypeError" ||
    error?.name === "AbortError" ||
    error?.name === "TypeError" ||
    /fetch failed|network|socket|timed out|timeout|econnreset|etimedout|und_err_connect_timeout|enotfound|eai_again/.test(text)
  );
}

function logGroqFailure(error, apiKey, model, attempt, options = {}) {
  const info = getGroqErrorInfo(error);
  const record = {
    provider: "Groq",
    operation: options.operation || "chat.completions",
    model,
    attempt,
    status: info.status,
    providerStatus: info.providerStatus,
    errorName: info.errorName,
    message: redactSensitiveText(info.message, apiKey),
    cause: info.cause
      ? {
          name: info.cause.name,
          code: info.cause.code,
          message: redactSensitiveText(info.cause.message, apiKey),
        }
      : null,
    willRetry: Boolean(options.willRetry),
    willDiscoverModel: Boolean(options.willDiscoverModel),
    willFallbackToGemini: Boolean(options.willFallbackToGemini),
  };

  if (env.NODE_ENV === "development") {
    record.diagnosticHint = isTransientGroqFailure(info, error)
      ? "Transient Groq network, socket, timeout, rate-limit, or capacity failure."
      : "Groq rejected the request or returned an unusable response.";
  }

  const isRecoverable = Boolean(
    options.willRetry || options.willDiscoverModel || options.willFallbackToGemini,
  );
  if (isRecoverable) {
    console.warn("[ResumeAI] Groq attempt failed; retrying or falling back", record);
  } else {
    console.error("[ResumeAI] Groq request failed", record);
  }
  return info;
}

function createExhaustedGroqError(failures, apiKey) {
  const attemptedModels = failures.map((failure) => ({
    model: failure.model,
    status: failure.errorInfo.status,
    providerStatus: failure.errorInfo.providerStatus,
    message: redactSensitiveText(failure.errorInfo.message, apiKey),
  }));
  const hasAuthFailure = failures.some((failure) => {
    const status = Number(failure.errorInfo?.status);
    return status === 401 || status === 403;
  });

  if (hasAuthFailure) {
    return new ResumeAIError(
      "Your Groq API key was rejected or lacks permission. Please verify GROQ_API_KEY or configure a valid GEMINI_API_KEY in Settings > Secrets.",
      503,
      "AI_API_KEY_INVALID",
      { attemptedModels },
    );
  }

  const allFailuresTransient = failures.length > 0 && failures.every(
    (failure) => failure.kind === "transient",
  );

  if (allFailuresTransient) {
    return new ResumeAIError(
      "Groq is temporarily unavailable. Your resume data has not been changed. Please retry shortly.",
      503,
      "AI_PROVIDER_UNAVAILABLE",
      { attemptedModels },
    );
  }

  return new ResumeAIError(
    "Groq could not complete this request. Please retry.",
    502,
    "AI_PROVIDER_FAILED",
    env.NODE_ENV === "development" ? { attemptedModels } : undefined,
  );
}

async function generateWithGroqModel({
  apiKey,
  model,
  systemMessage,
  prompt,
  maxOutputTokens,
  useJsonObjectMode = true,
}) {
  if (typeof fetch !== "function") {
    throw new Error("Node.js native fetch is not available in this runtime.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);

  try {
    const requestBody = {
      model,
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: String(prompt || "") },
      ],
      temperature: 0.2,
      max_tokens: clampGroqMaxTokens(maxOutputTokens),
      ...(useJsonObjectMode ? { response_format: { type: "json_object" } } : {}),
    };

    const response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const responseText = await response.text();
    const responseBody = tryParseJsonObject(responseText);

    if (!response.ok) {
      const providerMessage =
        responseBody?.error?.message ||
        responseBody?.message ||
        `Groq API returned HTTP ${response.status}.`;
      const error = new Error(String(providerMessage));
      error.name = "GroqAPIError";
      error.status = response.status;
      error.providerMessage = String(providerMessage);
      error.code = responseBody?.error?.code || responseBody?.error?.type || null;
      throw error;
    }

    const content = responseBody?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      const error = new Error("Groq returned an empty or unsupported response body.");
      error.name = "GroqOutputError";
      throw error;
    }

    return parseJsonText(content);
  } finally {
    clearTimeout(timeout);
  }
}

async function generateWithGroq({
  apiKey,
  systemInstruction,
  prompt,
  responseJsonSchema,
  responseSchema,
  maxOutputTokens,
  hasGeminiFallback = false,
}) {
  const systemMessage = createGroqSystemMessage({
    systemInstruction,
    responseJsonSchema,
    responseSchema,
  });
  const primaryModel = getGroqPrimaryModel();
  const failures = [];
  let primaryError = null;
  let useJsonObjectMode = true;

  // Retry the configured primary model up to two additional times for
  // transient network/socket/timeout and transient HTTP failures, plus
  // one automatic fallback without json_object strict mode on HTTP 400 json_validate_failed.
  for (let attempt = 1; attempt <= GROQ_NETWORK_RETRY_LIMIT + 1; attempt += 1) {
    try {
      const value = await generateWithGroqModel({
        apiKey,
        model: primaryModel,
        systemMessage,
        prompt,
        maxOutputTokens,
        useJsonObjectMode,
      });
      return { ok: true, value };
    } catch (error) {
      const errorInfo = getGroqErrorInfo(error);
      const isTransient = isTransientGroqFailure(errorInfo, error);
      const isJsonValidationRetry =
        useJsonObjectMode &&
        attempt <= GROQ_NETWORK_RETRY_LIMIT &&
        isGroqJsonValidationError(errorInfo);
      const isAuthRejected =
        Number(errorInfo.status) === 401 || Number(errorInfo.status) === 403;
      const willRetry =
        isJsonValidationRetry || (isTransient && attempt <= GROQ_NETWORK_RETRY_LIMIT);
      const willDiscoverModel = !willRetry && !isAuthRejected;
      const willFallbackToGemini = !willRetry && !willDiscoverModel && hasGeminiFallback;

      const info = logGroqFailure(error, apiKey, primaryModel, attempt, {
        willRetry,
        willDiscoverModel,
        willFallbackToGemini,
      });

      primaryError = error;
      failures.push({
        model: primaryModel,
        kind: isTransient ? "transient" : "other",
        errorInfo: info,
      });

      if (isAuthRejected) {
        markGroqAuthFailed(apiKey);
        break;
      }

      if (isJsonValidationRetry) {
        useJsonObjectMode = false;
        continue;
      }

      if (!isTransient || attempt > GROQ_NETWORK_RETRY_LIMIT) break;

      await sleep(GROQ_NETWORK_RETRY_DELAY_MS);
    }
  }

  // Skip /models discovery when Groq rejected the API key itself (401/403)
  // so we fall back cleanly to Google Gemini without a redundant GroqModelsAPIError.
  const primaryStatus = Number(getGroqErrorInfo(primaryError)?.status);
  const groqAuthRejected = primaryStatus === 401 || primaryStatus === 403;

  // If the configured model failed (including HTTP 404), ask Groq which
  // general chat models are currently available to this API key.
  let discoveredModel = null;
  if (!groqAuthRejected) {
    try {
      discoveredModel = await discoverGroqChatModel(apiKey, [primaryModel]);
    } catch (error) {
      const info = logGroqFailure(
        error,
        apiKey,
        "models.list",
        1,
        {
          operation: "models.list",
          willFallbackToGemini: hasGeminiFallback,
        },
      );
      failures.push({
        model: "models.list",
        kind: isTransientGroqFailure(info, error) ? "transient" : "other",
        errorInfo: info,
      });
    }
  }

  if (discoveredModel) {
    let discoveredUseJsonObjectMode = true;
    for (let attempt = 1; attempt <= GROQ_NETWORK_RETRY_LIMIT + 1; attempt += 1) {
      try {
        const value = await generateWithGroqModel({
          apiKey,
          model: discoveredModel,
          systemMessage,
          prompt,
          maxOutputTokens,
          useJsonObjectMode: discoveredUseJsonObjectMode,
        });
        return { ok: true, value };
      } catch (error) {
        const errorInfo = getGroqErrorInfo(error);
        const isTransient = isTransientGroqFailure(errorInfo, error);
        const isJsonValidationRetry =
          discoveredUseJsonObjectMode &&
          attempt <= GROQ_NETWORK_RETRY_LIMIT &&
          isGroqJsonValidationError(errorInfo);
        const willRetry =
          isJsonValidationRetry || (isTransient && attempt <= GROQ_NETWORK_RETRY_LIMIT);

        const info = logGroqFailure(error, apiKey, discoveredModel, attempt, {
          willRetry,
          willFallbackToGemini: !willRetry && hasGeminiFallback,
        });
        failures.push({
          model: discoveredModel,
          kind: isTransient ? "transient" : "other",
          errorInfo: info,
        });

        if (isJsonValidationRetry) {
          discoveredUseJsonObjectMode = false;
          continue;
        }
        if (!isTransient || attempt > GROQ_NETWORK_RETRY_LIMIT) break;
        await sleep(GROQ_NETWORK_RETRY_DELAY_MS);
      }
    }
  }

  return {
    ok: false,
    error: createExhaustedGroqError(failures, apiKey),
    primaryError,
  };
}

async function generateWithGemini({
  systemInstruction,
  prompt,
  preparedResponseJsonSchema,
  preparedResponseSchema,
  temperature,
  maxOutputTokens,
}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    cachedClient = null;
    throw new ResumeAIError(
      NOT_CONFIGURED_MESSAGE,
      503,
      "AI_NOT_CONFIGURED",
    );
  }

  const client = await getGeminiClient();
  const config = {
    responseMimeType: "application/json",
    temperature,
    maxOutputTokens,
    systemInstruction: [
      systemInstruction ? String(systemInstruction).trim() : "",
      "Return only valid JSON matching the supplied response schema. Do not use Markdown code fences, comments, or explanatory text outside the JSON value.",
    ].filter(Boolean).join("\n\n"),
  };

  if (preparedResponseJsonSchema !== undefined) {
    config.responseJsonSchema = preparedResponseJsonSchema;
  } else if (preparedResponseSchema !== undefined) {
    config.responseSchema = preparedResponseSchema;
  }

  const request = {
    contents: [
      {
        role: "user",
        parts: [{ text: String(prompt || "") }],
      },
    ],
    config,
  };

  const failures = [];
  const unavailableModels = new Set();
  const attemptedModels = new Set();
  const discoveredModels = [];
  let discoveryAttempted = false;

  for (let round = 1; round <= 2; round += 1) {
    for (const model of GEMINI_MODEL_CANDIDATES) {
      if (unavailableModels.has(model)) continue;
      attemptedModels.add(model);

      try {
        return await generateWithModel(client, request, model);
      } catch (error) {
        if (error instanceof ResumeAIError) throw error;

        const info = getProviderErrorInfo(error);
        if (isPermanentClientError(info)) {
          logGeminiSdkError(error, apiKey, model, {
            round,
            attempt: 1,
            willRetry: false,
            willFallback: false,
          });
          throw createPermanentProviderError(info, model, apiKey);
        }

        if (isModelNotFound(info)) {
          logGeminiSdkError(error, apiKey, model, {
            round,
            attempt: 1,
            willRetry: false,
            willFallback: true,
          });
          unavailableModels.add(model);
          failures.push({ model, kind: "model_not_found", errorInfo: info });

          if (!discoveryAttempted) {
            discoveryAttempted = true;
            const excluded = new Set([
              ...GEMINI_MODEL_CANDIDATES,
              ...attemptedModels,
              ...unavailableModels,
            ]);
            const candidates = await discoverAvailableFlashOrProModels(
              client,
              excluded,
              apiKey,
            );
            for (const candidate of candidates) {
              if (!discoveredModels.includes(candidate)) discoveredModels.push(candidate);
            }
          }
          continue;
        }

        if (isTransientProviderError(info)) {
          logGeminiSdkError(error, apiKey, model, {
            round,
            attempt: 1,
            willRetry: round === 1,
            willFallback: true,
          });
          failures.push({ model, kind: "transient", errorInfo: info });
          continue;
        }

        logGeminiSdkError(error, apiKey, model, {
          round,
          attempt: 1,
          willRetry: false,
          willFallback: false,
        });
        throw new ResumeAIError(
          PROVIDER_FAILURE_MESSAGE,
          502,
          "AI_PROVIDER_FAILED",
          env.NODE_ENV === "development"
            ? {
                provider: "Google Gemini",
                model,
                status: info.status,
                providerStatus: info.providerStatus,
                diagnosticHint: buildDevelopmentDiagnosticHint(info, model),
              }
            : undefined,
        );
      }
    }

    if (round === 1) {
      await sleep(getJitteredRotationDelay());
    }
  }

  // Discovered candidates are new model IDs returned by the API for this key.
  // They are only tried after the ordered configured-model rotation is exhausted.
  for (const model of discoveredModels) {
    if (attemptedModels.has(model)) continue;
    attemptedModels.add(model);
    try {
      return await generateWithModel(client, request, model);
    } catch (error) {
      if (error instanceof ResumeAIError) throw error;
      const info = getProviderErrorInfo(error);
      if (isPermanentClientError(info)) {
        logGeminiSdkError(error, apiKey, model, {
          round: 3,
          attempt: 1,
          willRetry: false,
          willFallback: false,
        });
        throw createPermanentProviderError(info, model, apiKey);
      }
      const kind = isModelNotFound(info)
        ? "model_not_found"
        : isTransientProviderError(info)
          ? "transient"
          : "other";
      logGeminiSdkError(error, apiKey, model, {
        round: 3,
        attempt: 1,
        willRetry: false,
        willFallback: false,
      });
      failures.push({ model, kind, errorInfo: info });
      if (kind === "other") {
        throw new ResumeAIError(
          PROVIDER_FAILURE_MESSAGE,
          502,
          "AI_PROVIDER_FAILED",
          env.NODE_ENV === "development"
            ? {
                provider: "Google Gemini",
                model,
                status: info.status,
                providerStatus: info.providerStatus,
                diagnosticHint: buildDevelopmentDiagnosticHint(info, model),
              }
            : undefined,
        );
      }
    }
  }

  throw createExhaustedProviderError(failures, apiKey);
}

/**
 * Generate validated structured JSON.
 *
 * Provider order:
 * 1. Groq primary model: GROQ_MODEL (default llama-3.3-70b-versatile), with
 *    up to two retries for transient network/socket/timeout failures.
 * 2. First available general chat model discovered from Groq's /models API.
 * 3. Google Gemini secondary provider, when Groq is not configured or the
 *    primary and discovered Groq model both fail.
 *
 * The public function signature and JSON return shape are unchanged.
 */
export async function generateStructuredJson({
  systemInstruction,
  prompt,
  responseJsonSchema,
  responseSchema,
  temperature = 0.15,
  maxOutputTokens = 5000,
} = {}) {
  if (responseJsonSchema !== undefined && responseSchema !== undefined) {
    throw new ResumeAIError(
      "Provide either responseJsonSchema or responseSchema, not both.",
      400,
      "AI_SCHEMA_CONFIG_INVALID",
    );
  }

  const preparedResponseJsonSchema =
    responseJsonSchema !== undefined ? prepareJsonSchema(responseJsonSchema) : undefined;
  const preparedResponseSchema =
    responseSchema !== undefined ? prepareGeminiResponseSchema(responseSchema) : undefined;

  const groqApiKey = getGroqApiKey();
  const hasGeminiFallback = Boolean(getApiKey());
  if (groqApiKey && !(hasGeminiFallback && isGroqAuthCooldownActive(groqApiKey))) {
    const groqResult = await generateWithGroq({
      apiKey: groqApiKey,
      systemInstruction,
      prompt,
      responseJsonSchema: preparedResponseJsonSchema,
      responseSchema: preparedResponseSchema,
      maxOutputTokens,
      hasGeminiFallback,
    });

    if (groqResult?.ok === true) {
      return groqResult.value;
    }

    // The Groq provider has exhausted its primary and discovered-model
    // attempts. Continue to Gemini only when a Gemini key is configured.
    if (!hasGeminiFallback) {
      throw groqResult.error;
    }

    console.warn(
      "[ResumeAI] Groq primary and discovered chat model failed; falling back to Google Gemini.",
    );
  }

  if (!hasGeminiFallback) {
    cachedClient = null;
    throw new ResumeAIError(
      NOT_CONFIGURED_MESSAGE,
      503,
      "AI_NOT_CONFIGURED",
    );
  }

  return generateWithGemini({
    systemInstruction,
    prompt,
    preparedResponseJsonSchema,
    preparedResponseSchema,
    temperature,
    maxOutputTokens,
  });
}