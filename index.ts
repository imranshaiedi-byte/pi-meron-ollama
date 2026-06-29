/**
 * pi extension: registers the "ollama-cloud" provider with models sourced from
 * https://models.dev/api.json (the "ollama-cloud" entry).
 *
 * On startup it loads the ollama-cloud model list from a local cache when fresh
 * (default 24h), otherwise fetches models.dev (with a timeout) and updates the
 * cache. If the fetch fails, a stale cache is used. Run `/ollama-cloud-refresh`
 * to re-fetch and re-register immediately.
 *
 * Provider id is "ollama-cloud" so existing settings (enabledModels,
 * defaultProvider, defaultModel) keep working. Auth uses the OLLAMA_API_KEY env
 * var via pi's env interpolation ("$OLLAMA_API_KEY"); the OpenAI-compatible
 * client sends it as `Authorization: Bearer <key>`.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildProviderConfig } from "./mapping.js";
import type { OllamaCloudProvider } from "./types.js";

const PROVIDER_ID = "ollama-cloud";
const MODELS_DEV_URL = "https://models.dev/api.json";
const CACHE_DIR = join(homedir(), ".pi", "agent", "cache", "pi-meron-ollama");
const CACHE_FILE = join(CACHE_DIR, "provider.json");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // refresh from models.dev at most daily
const FETCH_TIMEOUT_MS = 12_000;

interface CachePayload {
  fetchedAt: number;
  provider: OllamaCloudProvider;
}

async function fetchProviderFromModelsDev(signal?: AbortSignal): Promise<OllamaCloudProvider | undefined> {
  const res = await fetch(MODELS_DEV_URL, { signal });
  if (!res.ok) throw new Error(`models.dev responded ${res.status} ${res.statusText}`);
  const api = (await res.json()) as Record<string, unknown>;
  const provider = api["ollama-cloud"];
  if (!provider || typeof provider !== "object") return undefined;
  return provider as OllamaCloudProvider;
}

async function readCache(): Promise<CachePayload | undefined> {
  try {
    return JSON.parse(await readFile(CACHE_FILE, "utf8")) as CachePayload;
  } catch {
    return undefined;
  }
}

async function writeCache(payload: CachePayload): Promise<void> {
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(CACHE_FILE, JSON.stringify(payload));
  } catch {
    // Best-effort: cache failures must not break startup.
  }
}

function withTimeout(ms: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timer) };
}

export default async function ollamaCloudExtension(pi: ExtensionAPI): Promise<void> {
  // Always register the manual refresh command, even if the initial load has no data.
  pi.registerCommand("ollama-cloud-refresh", {
    description: "Refresh Ollama Cloud models from models.dev",
    handler: async (_args, ctx) => {
      try {
        const { signal, cancel } = withTimeout(FETCH_TIMEOUT_MS);
        const provider = await fetchProviderFromModelsDev(signal);
        cancel();
        if (!provider) {
          ctx.ui.notify("models.dev has no ollama-cloud data", "warning");
          return;
        }
        await writeCache({ fetchedAt: Date.now(), provider });
        pi.unregisterProvider(PROVIDER_ID);
        pi.registerProvider(PROVIDER_ID, buildProviderConfig(provider));
        ctx.ui.notify(`Refreshed ${Object.keys(provider.models).length} Ollama Cloud models`, "info");
      } catch (error) {
        ctx.ui.notify(`Refresh failed: ${(error as Error).message}`, "error");
      }
    },
  });

  const cache = await readCache();
  const cacheFresh = !!cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS;

  let provider: OllamaCloudProvider | undefined = cacheFresh ? cache?.provider : undefined;

  if (!provider) {
    try {
      const { signal, cancel } = withTimeout(FETCH_TIMEOUT_MS);
      const fresh = await fetchProviderFromModelsDev(signal);
      cancel();
      if (fresh) {
        provider = fresh;
        await writeCache({ fetchedAt: Date.now(), provider: fresh });
      } else if (cache) {
        provider = cache.provider; // fall back to stale cache
      }
    } catch (error) {
      if (cache) provider = cache.provider; // fall back to stale cache
      console.warn(`[pi-ollama-cloud] could not reach models.dev: ${(error as Error).message}`);
    }
  }

  if (!provider?.models || Object.keys(provider.models).length === 0) {
    console.warn(
      "[pi-ollama-cloud] no model data available; run /ollama-cloud-refresh once you are online.",
    );
    return;
  }

  pi.registerProvider(PROVIDER_ID, buildProviderConfig(provider));
}