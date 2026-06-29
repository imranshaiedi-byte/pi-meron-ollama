# pi-meron-ollama

A [pi](https://pi.dev) extension (the `pi-meron-ollama` package) that registers the **Ollama Cloud** provider, with its model list sourced live from [models.dev](https://models.dev/api.json) (the `ollama-cloud` entry).

The extension fetches `https://models.dev/api.json`, extracts the `ollama-cloud` provider, and maps each model into a pi provider registration. It does **not** hardcode a model list — it follows models.dev.

## What it registers

- **Provider id:** `ollama-cloud` (so existing settings like `enabledModels`, `defaultProvider: "ollama-cloud"`, and `defaultModel: "glm-5.2"` keep working).
- **Endpoint:** `https://ollama.com/v1` (OpenAI-compatible, per models.dev).
- **Auth:** `$OLLAMA_API_KEY` env var, sent as `Authorization: Bearer <key>`. Set it with `export OLLAMA_API_KEY=...` or via `/login`.
- **API type:** `openai-completions`.

## Model field mapping (models.dev → pi)

| models.dev | pi model field |
|---|---|
| `id` | `id` |
| `name` | `name` (`+ " (deprecated)"` when `status: "deprecated"`) |
| `reasoning` | `reasoning` |
| `modalities.input` contains `image` | `input: ["text", "image"]` (video is dropped; pi has no video input) |
| `limit.context` | `contextWindow` |
| `limit.output` | `maxTokens` |
| — (models.dev has no Ollama Cloud pricing) | `cost: { 0, 0, 0, 0 }` |

### Reasoning / thinking levels

Ollama's OpenAI-compatible endpoint accepts `reasoning_effort` with values `low` | `medium` | `high` | `max` | `none` (`none` disables thinking). pi thinking levels (ascending) are `off, minimal, low, medium, high, xhigh`. This extension maps them based on each model's `reasoning_options` from models.dev:

- **Effort-controlled** (e.g. `glm-5.2` → efforts `high`, `max`): one visible pi level per distinct effort, matched by magnitude — `high → "high"`, `xhigh → "max"`. Redundant levels are hidden so the selector reflects the model's real effort granularity. If a toggle is also present, `off → "none"` (disablable); otherwise `off` is hidden (always-on).
- **Toggle-only** (e.g. `deepseek-v3.2`, `kimi-k2.7-code`): on/off only — shows `off` and a single `on` level.
- **Always-on** (empty `reasoning_options`, e.g. `minimax-m2.5`): the model always reasons and cannot be controlled — `off` is hidden and `reasoning_effort` is not sent.
- **Non-reasoning** (`reasoning: false`): pi exposes only `off`.

Note: pi's `xhigh` level is opt-in (only shown when explicitly mapped), so it appears only for models that expose a `max` effort.

## Caching & refresh

- The ollama-cloud provider data is cached at `~/.pi/agent/cache/pi-meron-ollama/provider.json`.
- On startup, the cache is used when fresh (< 24h); otherwise models.dev is fetched (12s timeout) and the cache is updated. If the fetch fails, a stale cache is used.
- Run `/ollama-cloud-refresh` to re-fetch from models.dev and re-register immediately.
- `/reload` re-runs the extension factory, so it also picks up fresh data when the cache is stale.

## Install

### From git (recommended)

```bash
pi install git:github.com/imranshaiedi-byte/pi-meron-ollama@v0.1.0
```

or add it directly to `~/.pi/agent/settings.json`:

```json
{
  "packages": [
    "git:github.com/imranshaiedi-byte/pi-meron-ollama@v0.1.0"
  ]
}
```

If you are replacing a previous `ollama-cloud` package, remove that entry first so two extensions don't both register the provider.

To move to a newer release, bump the pinned ref (e.g. `@v0.2.0`) or run `pi install git:github.com/imranshaiedi-byte/pi-meron-ollama@v0.2.0`.

### Local development

Add the local path to `packages` (paths are loaded without copying, so edits are picked up by `/reload`):

```json
{ "packages": ["/Users/imran_syafi/projects/pi-meron-ollama"] }
```

Optional type checking (not required at runtime — pi resolves the pi core packages for extensions):

```bash
cd /Users/imran_syafi/projects/pi-meron-ollama
npm install
npm run typecheck
```

## Notes

- `cost` is zero across the board because models.dev does not publish Ollama Cloud pricing; token usage is still reported, just without a dollar cost.
- `compat` is set per model for the Ollama endpoint: `system` role (not `developer`), `max_tokens` (not `max_completion_tokens`), no `strict` on tools, no `store`.
- Deprecated models are still registered (models.dev still lists them) but flagged with `(deprecated)` in the picker. Use `enabledModels` to hide ones you don't want.