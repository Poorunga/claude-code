/**
 * Provider profile helpers.
 *
 * Settings can hold several named provider configurations at once:
 *  - `openaiProfiles`: list of OpenAI-compatible endpoints (Ollama, DeepSeek,
 *    vLLM, One API, ...), each with its own base URL, key and per-tier models.
 *  - `anthropicProfile`: a single Anthropic-compatible custom endpoint.
 *
 * `modelType` + `env` still describe the *active* provider, so nothing
 * downstream has to change. These helpers only translate between the profile
 * records and the flat env vars, and encode picker values that carry the
 * profile identity.
 */

export type ProviderProfileKind = 'anthropic' | 'openai'

/**
 * Settings only hold one Anthropic-compatible endpoint, so it always uses this
 * synthetic profile name in picker values.
 */
export const ANTHROPIC_PROFILE_NAME = 'anthropic-compatible'

export type ProfileTier = 'sonnet' | 'opus' | 'haiku'

export type OpenAIProfile = {
  name: string
  baseUrl?: string
  apiKey?: string
  haikuModel?: string
  sonnetModel?: string
  opusModel?: string
}

export type AnthropicProfile = {
  baseUrl?: string
  apiKey?: string
  haikuModel?: string
  sonnetModel?: string
  opusModel?: string
}

/**
 * Prefix for model-picker values that belong to a saved profile. Kept out of
 * the model-name namespace so `parseUserSpecifiedModel` never sees it.
 */
export const PROFILE_MODEL_VALUE_PREFIX = '__provider_profile__:'

export type ProfileModelSelection = {
  kind: ProviderProfileKind
  name: string
  tier: ProfileTier
}

export function encodeProfileModelValue(
  selection: ProfileModelSelection,
): string {
  // btoa is not available for arbitrary unicode in older runtimes; names are
  // base URLs / short labels, so encodeURIComponent is enough and reversible.
  return `${PROFILE_MODEL_VALUE_PREFIX}${selection.kind}:${selection.tier}:${encodeURIComponent(selection.name)}`
}

export function decodeProfileModelValue(
  value: string | null | undefined,
): ProfileModelSelection | null {
  if (!value || !value.startsWith(PROFILE_MODEL_VALUE_PREFIX)) return null
  const rest = value.slice(PROFILE_MODEL_VALUE_PREFIX.length)
  const parts = rest.split(':')
  if (parts.length < 3) return null
  const [kind, tier, ...nameParts] = parts
  if (kind !== 'anthropic' && kind !== 'openai') return null
  if (tier !== 'sonnet' && tier !== 'opus' && tier !== 'haiku') return null
  const name = nameParts.join(':')
  if (!name) return null
  try {
    return { kind, tier, name: decodeURIComponent(name) }
  } catch {
    return null
  }
}

/** Env vars for an OpenAI-compatible profile. */
export function openAIProfileToEnv(
  profile: OpenAIProfile,
): Record<string, string | undefined> {
  return {
    OPENAI_BASE_URL: profile.baseUrl,
    OPENAI_API_KEY: profile.apiKey,
    OPENAI_DEFAULT_HAIKU_MODEL: profile.haikuModel,
    OPENAI_DEFAULT_SONNET_MODEL: profile.sonnetModel,
    OPENAI_DEFAULT_OPUS_MODEL: profile.opusModel,
  }
}

/** Env vars for the Anthropic-compatible profile. */
export function anthropicProfileToEnv(
  profile: AnthropicProfile,
): Record<string, string | undefined> {
  return {
    ANTHROPIC_BASE_URL: profile.baseUrl,
    // The custom endpoint authenticates with a bearer token, not an OAuth
    // session. Mirrors what the login wizard writes for this path.
    ANTHROPIC_AUTH_TOKEN: profile.apiKey,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: profile.haikuModel,
    ANTHROPIC_DEFAULT_SONNET_MODEL: profile.sonnetModel,
    ANTHROPIC_DEFAULT_OPUS_MODEL: profile.opusModel,
  }
}

/**
 * Insert `profile` into the existing list, replacing the entry with the same
 * name. Returns a new array (settings writes replace arrays wholesale).
 */
export function upsertOpenAIProfile(
  existing: OpenAIProfile[] | undefined,
  profile: OpenAIProfile,
): OpenAIProfile[] {
  const list = existing ?? []
  const idx = list.findIndex(p => p.name === profile.name)
  if (idx === -1) return [...list, profile]
  return list.map((p, i) => (i === idx ? profile : p))
}

/** Apply a login form edit without overwriting another named profile. */
export function saveNamedOpenAIProfile(
  existing: OpenAIProfile[],
  draft: OpenAIProfile,
  originalName?: string,
): { profile: OpenAIProfile; profiles: OpenAIProfile[] } | { error: string } {
  const name = draft.name.trim()
  if (!name) return { error: 'Enter a name for this endpoint.' }
  if (name !== originalName && existing.some(p => p.name === name)) {
    return { error: 'An endpoint with this name already exists.' }
  }
  const profile = { ...draft, name }
  if (originalName === undefined)
    return { profile, profiles: [...existing, profile] }
  if (!existing.some(p => p.name === originalName)) {
    return { error: 'The endpoint being edited no longer exists.' }
  }
  return {
    profile,
    profiles: existing.map(p => (p.name === originalName ? profile : p)),
  }
}

/** Model ids a profile contributes to the picker, by tier. */
export function profileModelsByTier(
  profile: OpenAIProfile | AnthropicProfile,
): Array<{ tier: ProfileTier; model: string }> {
  const tiers: Array<[ProfileTier, string | undefined]> = [
    ['sonnet', profile.sonnetModel],
    ['opus', profile.opusModel],
    ['haiku', profile.haikuModel],
  ]
  return tiers
    .filter((entry): entry is [ProfileTier, string] => !!entry[1])
    .map(([tier, model]) => ({ tier, model }))
}

/** Resolve the model id a profile assigns to a tier. */
export function profileModelForTier(
  profile: OpenAIProfile | AnthropicProfile,
  tier: ProfileTier,
): string | undefined {
  if (tier === 'sonnet') return profile.sonnetModel
  if (tier === 'opus') return profile.opusModel
  return profile.haikuModel
}

/**
 * Build an Anthropic-compatible profile from the current env. Covers configs
 * saved by older versions (or by hand in settings.env) that predate profiles,
 * so they still show up in /model.
 */
export function anthropicProfileFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): AnthropicProfile | undefined {
  const baseUrl = env.ANTHROPIC_BASE_URL
  if (!baseUrl || baseUrl.includes('api.anthropic.com')) return undefined
  const profile: AnthropicProfile = {
    baseUrl,
    apiKey: env.ANTHROPIC_AUTH_TOKEN ?? env.ANTHROPIC_API_KEY,
    haikuModel: env.ANTHROPIC_DEFAULT_HAIKU_MODEL,
    sonnetModel: env.ANTHROPIC_DEFAULT_SONNET_MODEL,
    opusModel: env.ANTHROPIC_DEFAULT_OPUS_MODEL,
  }
  return profileModelsByTier(profile).length > 0 ? profile : undefined
}

/**
 * Build an OpenAI-compatible profile with the given name (usually its base
 * URL) from the current env. Returns undefined when the name doesn't match the
 * endpoint that is currently configured.
 */
export function openAIProfileFromEnv(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): OpenAIProfile | undefined {
  if (env.OPENAI_BASE_URL !== name) return undefined
  return {
    name,
    baseUrl: name,
    apiKey: env.OPENAI_API_KEY,
    haikuModel: env.OPENAI_DEFAULT_HAIKU_MODEL,
    sonnetModel: env.OPENAI_DEFAULT_SONNET_MODEL,
    opusModel: env.OPENAI_DEFAULT_OPUS_MODEL,
  }
}
