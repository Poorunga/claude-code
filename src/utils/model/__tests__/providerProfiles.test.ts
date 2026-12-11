import { describe, expect, test } from 'bun:test'
import {
  ANTHROPIC_PROFILE_NAME,
  anthropicProfileFromEnv,
  anthropicProfileToEnv,
  decodeProfileModelValue,
  encodeProfileModelValue,
  openAIProfileFromEnv,
  openAIProfileToEnv,
  profileModelForTier,
  profileModelsByTier,
  saveNamedOpenAIProfile,
  upsertOpenAIProfile,
} from '../providerProfiles.js'

describe('encodeProfileModelValue / decodeProfileModelValue', () => {
  test('round-trips an openai profile whose name is a URL', () => {
    const value = encodeProfileModelValue({
      kind: 'openai',
      name: 'https://api.deepseek.com/v1',
      tier: 'sonnet',
    })
    expect(decodeProfileModelValue(value)).toEqual({
      kind: 'openai',
      name: 'https://api.deepseek.com/v1',
      tier: 'sonnet',
    })
  })

  test('round-trips the anthropic profile name', () => {
    const value = encodeProfileModelValue({
      kind: 'anthropic',
      name: ANTHROPIC_PROFILE_NAME,
      tier: 'opus',
    })
    expect(decodeProfileModelValue(value)).toEqual({
      kind: 'anthropic',
      name: ANTHROPIC_PROFILE_NAME,
      tier: 'opus',
    })
  })

  test('preserves unicode names', () => {
    const value = encodeProfileModelValue({
      kind: 'openai',
      name: '智谱 GLM',
      tier: 'haiku',
    })
    expect(decodeProfileModelValue(value)?.name).toBe('智谱 GLM')
  })

  test('returns null for plain model ids', () => {
    expect(decodeProfileModelValue('claude-opus-5-5')).toBeNull()
    expect(decodeProfileModelValue('sonnet')).toBeNull()
    expect(decodeProfileModelValue(null)).toBeNull()
    expect(decodeProfileModelValue(undefined)).toBeNull()
  })

  test('returns null for malformed values', () => {
    expect(decodeProfileModelValue('__provider_profile__:openai')).toBeNull()
    expect(
      decodeProfileModelValue('__provider_profile__:openai:sonnet'),
    ).toBeNull()
    expect(
      decodeProfileModelValue('__provider_profile__:bedrock:sonnet:x'),
    ).toBeNull()
    expect(
      decodeProfileModelValue('__provider_profile__:openai:giant:x'),
    ).toBeNull()
  })
})

describe('upsertOpenAIProfile', () => {
  test('appends a new profile without dropping existing ones', () => {
    const result = upsertOpenAIProfile([{ name: 'a', baseUrl: 'a' }], {
      name: 'b',
      baseUrl: 'b',
    })
    expect(result.map(p => p.name)).toEqual(['a', 'b'])
  })

  test('replaces the profile with the same name in place', () => {
    const result = upsertOpenAIProfile(
      [
        { name: 'a', baseUrl: 'a', sonnetModel: 'old' },
        { name: 'b', baseUrl: 'b' },
      ],
      { name: 'a', baseUrl: 'a', sonnetModel: 'new' },
    )
    expect(result).toEqual([
      { name: 'a', baseUrl: 'a', sonnetModel: 'new' },
      { name: 'b', baseUrl: 'b' },
    ])
  })

  test('handles an undefined list', () => {
    expect(upsertOpenAIProfile(undefined, { name: 'a' })).toEqual([
      { name: 'a' },
    ])
  })

  test('does not mutate the input array', () => {
    const input = [{ name: 'a', baseUrl: 'a' }]
    upsertOpenAIProfile(input, { name: 'b', baseUrl: 'b' })
    expect(input.map(p => p.name)).toEqual(['a'])
  })
})

describe('openAIProfileToEnv', () => {
  test('maps every field to its env var', () => {
    expect(
      openAIProfileToEnv({
        name: 'x',
        baseUrl: 'https://x/v1',
        apiKey: 'sk-x',
        haikuModel: 'h',
        sonnetModel: 's',
        opusModel: 'o',
      }),
    ).toEqual({
      OPENAI_BASE_URL: 'https://x/v1',
      OPENAI_API_KEY: 'sk-x',
      OPENAI_DEFAULT_HAIKU_MODEL: 'h',
      OPENAI_DEFAULT_SONNET_MODEL: 's',
      OPENAI_DEFAULT_OPUS_MODEL: 'o',
    })
  })

  test('leaves unset fields undefined', () => {
    const env = openAIProfileToEnv({ name: 'x', baseUrl: 'https://x/v1' })
    expect(env.OPENAI_API_KEY).toBeUndefined()
    expect(env.OPENAI_DEFAULT_SONNET_MODEL).toBeUndefined()
  })
})

describe('anthropicProfileToEnv', () => {
  test('maps the api key to the auth token', () => {
    expect(
      anthropicProfileToEnv({
        baseUrl: 'https://y',
        apiKey: 'sk-y',
        sonnetModel: 's',
      }),
    ).toEqual({
      ANTHROPIC_BASE_URL: 'https://y',
      ANTHROPIC_AUTH_TOKEN: 'sk-y',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: undefined,
      ANTHROPIC_DEFAULT_SONNET_MODEL: 's',
      ANTHROPIC_DEFAULT_OPUS_MODEL: undefined,
    })
  })
})

describe('profileModelsByTier / profileModelForTier', () => {
  test('lists set tiers in sonnet/opus/haiku order', () => {
    const profile = {
      haikuModel: 'h',
      sonnetModel: 's',
      opusModel: 'o',
    }
    expect(profileModelsByTier(profile)).toEqual([
      { tier: 'sonnet', model: 's' },
      { tier: 'opus', model: 'o' },
      { tier: 'haiku', model: 'h' },
    ])
    expect(profileModelForTier(profile, 'haiku')).toBe('h')
  })

  test('skips unset tiers', () => {
    expect(profileModelsByTier({ sonnetModel: 's' })).toEqual([
      { tier: 'sonnet', model: 's' },
    ])
    expect(profileModelForTier({ sonnetModel: 's' }, 'opus')).toBeUndefined()
  })
})

describe('anthropicProfileFromEnv', () => {
  test('builds a profile from a custom endpoint', () => {
    const profile = anthropicProfileFromEnv({
      ANTHROPIC_BASE_URL: 'https://api-slb.example.com',
      ANTHROPIC_AUTH_TOKEN: 'sk-1',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-5-5',
    } as NodeJS.ProcessEnv)
    expect(profile).toEqual({
      baseUrl: 'https://api-slb.example.com',
      apiKey: 'sk-1',
      haikuModel: undefined,
      sonnetModel: 'claude-sonnet-5-5',
      opusModel: undefined,
    })
  })

  test('ignores the first-party endpoint', () => {
    expect(
      anthropicProfileFromEnv({
        ANTHROPIC_BASE_URL: 'https://api.anthropic.com',
        ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-5-5',
      } as NodeJS.ProcessEnv),
    ).toBeUndefined()
  })

  test('ignores configs without per-tier models', () => {
    expect(
      anthropicProfileFromEnv({
        ANTHROPIC_BASE_URL: 'https://api-slb.example.com',
      } as NodeJS.ProcessEnv),
    ).toBeUndefined()
  })

  test('ignores an unset base URL', () => {
    expect(
      anthropicProfileFromEnv({
        ANTHROPIC_DEFAULT_SONNET_MODEL: 's',
      } as NodeJS.ProcessEnv),
    ).toBeUndefined()
  })
})

describe('openAIProfileFromEnv', () => {
  test('materializes the active endpoint under its name', () => {
    expect(
      openAIProfileFromEnv('https://api.deepseek.com/v1', {
        OPENAI_BASE_URL: 'https://api.deepseek.com/v1',
        OPENAI_API_KEY: 'sk-d',
        OPENAI_DEFAULT_SONNET_MODEL: 'deepseek-v4.1-flash-1017',
      } as NodeJS.ProcessEnv),
    ).toEqual({
      name: 'https://api.deepseek.com/v1',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-d',
      haikuModel: undefined,
      sonnetModel: 'deepseek-v4.1-flash-1017',
      opusModel: undefined,
    })
  })

  test('returns undefined when the name is not the active endpoint', () => {
    expect(
      openAIProfileFromEnv('https://api.deepseek.com/v1', {
        OPENAI_BASE_URL: 'https://open.bigmodel.cn/api/paas/v4',
      } as NodeJS.ProcessEnv),
    ).toBeUndefined()
  })
})

describe('saveNamedOpenAIProfile', () => {
  const baseUrl = 'https://example.com/v2'
  const legacy = { name: baseUrl, baseUrl, apiKey: 'first', sonnetModel: 'glm' }
  const second = {
    name: '千帆-DeepSeek',
    baseUrl,
    apiKey: 'second',
    sonnetModel: 'deepseek',
  }

  test('adds a second name at the same URL and renames the legacy entry in place', () => {
    const added = saveNamedOpenAIProfile([legacy], second)
    if ('error' in added) throw new Error(added.error)
    const renamed = saveNamedOpenAIProfile(
      added.profiles,
      { ...legacy, name: ' 千帆-GLM ' },
      baseUrl,
    )
    if ('error' in renamed) throw new Error(renamed.error)
    expect(renamed.profiles).toEqual([{ ...legacy, name: '千帆-GLM' }, second])
    expect(
      renamed.profiles.map(p => openAIProfileToEnv(p).OPENAI_API_KEY),
    ).toEqual(['first', 'second'])
  })

  test('rejects blank names and collisions on create or rename', () => {
    const profiles = [legacy, second]
    expect(
      saveNamedOpenAIProfile(profiles, { ...legacy, name: '  ' }),
    ).toHaveProperty('error')
    expect(saveNamedOpenAIProfile(profiles, second)).toHaveProperty('error')
    expect(
      saveNamedOpenAIProfile(profiles, second, legacy.name),
    ).toHaveProperty('error')
    expect(profiles).toEqual([legacy, second])
  })
})
