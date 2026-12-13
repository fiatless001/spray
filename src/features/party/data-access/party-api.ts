export interface Party {
  code: string
  celebrant_wallet: string
  created_at: string
}

export interface JoinedParty extends Party {
  display_name: string
  joined_at: string
}

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000'

async function readResponse<T>(response: Response): Promise<T> {
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error(`The party service returned an invalid response (${response.status}).`)
  }

  if (!response.ok) {
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload ? String(payload.detail) : 'The request failed.'
    throw new Error(detail)
  }

  return payload as T
}

export async function createParty(celebrantWallet: string): Promise<Party> {
  const response = await fetch(`${API_URL}/api/parties`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ celebrant_wallet: celebrantWallet }),
  })
  return readResponse<Party>(response)
}

export async function getLatestParty(celebrantWallet: string): Promise<Party | null> {
  const response = await fetch(`${API_URL}/api/parties/by-wallet/${encodeURIComponent(celebrantWallet)}`)
  if (response.status === 404) return null
  return readResponse<Party>(response)
}

export async function joinParty(code: string, displayName: string): Promise<JoinedParty> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/guests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name: displayName }),
  })
  return readResponse<JoinedParty>(response)
}
