/**
 * Maps an Ollama Cloud provider entry from models.dev into a pi provider config.
 *
 * Reference for the reasoning wire format:
 *   https://docs.ollama.com/api/openai-compatibility
 * Ollama's OpenAI-compatible /v1/chat/completions accepts `reasoning_effort`
 * with values "low" | "medium" | "high" | "max" | "none" ("none" disables thinking).
 *
 * pi thinking levels (ascending): off, minimal, low, medium, high, xhigh.
 * pi sends `reasoning_effort = thinkingLevelMap[level]` when reasoning is on, and
 * `reasoning_effort = thinkingLevelMap.off` (if a string) when off. A level mapped
 * to `null` is hidden from the thinking selector; `xhigh` is additionally opt-in
 * (only shown when explicitly set to a string).
 */

import type { ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import type { OllamaCloudModel, OllamaCloudProvider } from "./types.js";

/** Ollama reasoning_effort value -> the pi thinking level it best matches. */
const EFFORT_TO_PI_LEVEL = {
  low: "low",
  medium: "medium",
  high: "high",
  max: "xhigh",
} as const;

type ThinkingLevelMap = NonNullable<ProviderModelConfig["thinkingLevelMap"]>;

/**
 * OpenAI-compat settings shared by every Ollama Cloud model. Ollama's
 * OpenAI-compatible endpoint uses the "system" role (not "developer"),
 * `max_tokens` (not `max_completion_tokens`), tool schemas without `strict`,
 * and has no conversation `store` field.
 */
const BASE_COMPAT = {
  supportsDeveloperRole: false,
  maxTokensField: "max_tokens",
  supportsStrictMode: false,
  supportsStore: false,
} as const;

function buildThinking(model: OllamaCloudModel): {
  thinkingLevelMap: ThinkingLevelMap | undefined;
  /** Whether to send reasoning_effort for this model. False for always-on models. */
  supportsReasoningEffort: boolean;
} {
  // Non-reasoning model: pi exposes only "off"; no reasoning_effort is ever sent.
  if (!model.reasoning) {
    return { thinkingLevelMap: undefined, supportsReasoningEffort: true };
  }

  const options = model.reasoning_options ?? [];
  const hasToggle = options.some((o) => o.type === "toggle");
  const effortValues =
    options
      .find((o) => o.type === "effort")
      ?.values?.filter((v): v is keyof typeof EFFORT_TO_PI_LEVEL => v in EFFORT_TO_PI_LEVEL) ?? [];

  // Start fully hidden, then enable exactly the levels the model supports.
  const map: ThinkingLevelMap = {
    off: hasToggle ? "none" : null, // toggle present => can disable; otherwise always-on
    minimal: null,
    low: null,
    medium: null,
    high: null,
    xhigh: null,
  };

  if (effortValues.length > 0) {
    // Effort-controlled: one visible pi level per available effort, matched by
    // magnitude (low->low, medium->medium, high->high, max->xhigh). No redundant
    // levels, so the selector reflects the model's real effort granularity.
    for (const effort of effortValues) {
      map[EFFORT_TO_PI_LEVEL[effort]] = effort;
    }
    return { thinkingLevelMap: map, supportsReasoningEffort: true };
  }

  if (hasToggle) {
    // Toggle-only (on/off, no effort control): a single "on" level enables thinking.
    map.high = "high";
    return { thinkingLevelMap: map, supportsReasoningEffort: true };
  }

  // Always-on (no toggle, no effort): the model always reasons and cannot be
  // controlled. Don't emit reasoning_effort at all; show a single "on" level.
  map.high = "high";
  return { thinkingLevelMap: map, supportsReasoningEffort: false };
}

export function mapModel(model: OllamaCloudModel): ProviderModelConfig {
  const { thinkingLevelMap, supportsReasoningEffort } = buildThinking(model);
  const supportsImage = model.modalities?.input?.includes("image") === true;

  return {
    id: model.id,
    // Flag deprecated models in the picker so users avoid retired models.
    name: model.status === "deprecated" ? `${model.name} (deprecated)` : model.name,
    reasoning: model.reasoning,
    thinkingLevelMap,
    // pi only supports text and image input; "video" (if present) is dropped.
    input: supportsImage ? ["text", "image"] : ["text"],
    // models.dev does not publish Ollama Cloud pricing, so cost tracking is zero.
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: model.limit?.context ?? 128000,
    maxTokens: model.limit?.output ?? 16384,
    compat: { ...BASE_COMPAT, supportsReasoningEffort },
  };
}

/** Build the pi provider config from a models.dev ollama-cloud provider entry. */
export function buildProviderConfig(provider: OllamaCloudProvider) {
  const models = Object.values(provider.models)
    .map(mapModel)
    .sort((a, b) => a.id.localeCompare(b.id));

  return {
    name: provider.name ?? "Ollama Cloud",
    baseUrl: provider.api,
    apiKey: "$OLLAMA_API_KEY",
    api: "openai-completions",
    models,
  };
}