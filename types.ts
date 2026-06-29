/**
 * Shapes for the "ollama-cloud" entry in https://models.dev/api.json.
 *
 * Only the fields this extension actually reads are typed. models.dev is the
 * source of truth for which models exist and how reasoning is configured; this
 * file deliberately stays permissive so upstream additions don't break loading.
 *
 * Note on naming: in models.dev a provider's `api` field is the base URL
 * (e.g. "https://ollama.com/v1") and `npm` is the AI SDK package name. Don't
 * confuse `api` here with pi's per-model `api` type ("openai-completions", ...).
 */

export interface OllamaCloudReasoningOption {
  /** "toggle" = thinking can be turned on/off; "effort" = an effort level can be chosen. */
  type: "toggle" | "effort";
  /** Present when type === "effort"; the accepted effort values, e.g. ["low","medium","high","max"]. */
  values?: string[];
}

export interface OllamaCloudModel {
  id: string;
  name: string;
  family?: string;
  /** Whether the model accepts image/file attachments. Mirrors modalities.input containing "image". */
  attachment?: boolean;
  /** Whether the model is a reasoning/thinking model. */
  reasoning: boolean;
  /** Describes the reasoning controls the model exposes. Empty array or null = always-on, no control. */
  reasoning_options?: OllamaCloudReasoningOption[] | null;
  tool_call?: boolean;
  /** Whether the model accepts a temperature parameter. Ignored by this extension. */
  temperature?: boolean;
  knowledge?: string;
  release_date?: string;
  last_updated?: string;
  modalities: {
    input: string[]; // e.g. ["text"] | ["text","image"] | ["text","image","video"]
    output: string[];
  };
  open_weights?: boolean;
  limit: {
    context: number;
    output: number;
  };
  /** "deprecated" marks models slated for retirement. */
  status?: "deprecated";
  structured_output?: boolean;
  interleaved?: unknown;
}

export interface OllamaCloudProvider {
  id: string;
  name: string;
  /** Environment variable(s) holding the API key, e.g. ["OLLAMA_API_KEY"]. */
  env: string[];
  /** AI SDK package name, e.g. "@ai-sdk/openai-compatible". */
  npm: string;
  /** Base URL of the OpenAI-compatible endpoint, e.g. "https://ollama.com/v1". */
  api: string;
  /** Documentation URL. */
  doc: string;
  models: Record<string, OllamaCloudModel>;
}