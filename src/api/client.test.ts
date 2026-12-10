import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, AUTH_TOKEN_KEY } from './client'

const fetchMock = vi.fn<typeof fetch>()

describe('API client', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('sessionStorage', {
      getItem: vi.fn((key: string) => key === AUTH_TOKEN_KEY ? 'test-session-token' : null),
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the session token when checking API health', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    await expect(api.health()).resolves.toEqual({ status: 'ok' })
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/health$/), expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: 'Bearer test-session-token',
        'Content-Type': 'application/json',
      }),
    }))
  })

  it('surfaces the API error message when a request fails', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'Database unavailable' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    }))

    await expect(api.health()).rejects.toThrow('Database unavailable')
  })
})
