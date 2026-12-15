export interface Party {
  code: string
  celebrant_wallet: string
  created_at: string
  host_name?: string | null
  party_name?: string | null
  ended_at?: string | null
  currency?: string
  currency_symbol?: string
}

export interface JoinedParty extends Party {
  display_name: string
  joined_at: string
}

export interface PaymentQuote {
  quote_id: string
  party_code: string
  display_name: string
  payer_wallet: string
  celebrant_wallet: string
  amount_ngn: number
  rate_ngn_per_sol: string
  currency: string
  currency_symbol: string
  fiat_amount: number
  party_amount: number
  rate_used: string
  amount_lamports: string
  sol_amount: string
  expires_at: string
}

export interface PaymentConfirmation {
  status: 'pending' | 'confirmed'
  signature: string
}

export interface ConfirmedPayment {
  quote: PaymentQuote
  signature: string
  confirmed_at: string
}

export interface PartyLeaderboardEntry {
  rank: number
  display_name: string
  total_naira: number
  party_amount: number
  spray_count: number
}

export interface PartyLeaderboard {
  leaderboard: PartyLeaderboardEntry[]
  total_sprayed_naira: number
  total_party_amount: number
  currency: string
  currency_symbol: string
  wallet_rank: number | null
  wallet_total_naira: number | null
}

export interface WalletActivity {
  type: 'spray_sent' | 'spray_received' | 'party_hosted' | 'party_joined'
  timestamp: string
  party_code: string
  party_name: string | null
  amount_ngn: number | null
  currency?: string
  currency_symbol?: string
  fiat_amount?: number | null
  sol_amount: string | null
  signature: string | null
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

export async function createParty(
  celebrantWallet: string,
  hostName: string,
  partyName: string,
  currency: string,
): Promise<Party> {
  const response = await fetch(`${API_URL}/api/parties`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      celebrant_wallet: celebrantWallet,
      host_name: hostName,
      party_name: partyName,
      currency: currency.toLowerCase(),
    }),
  })
  return readResponse<Party>(response)
}

export async function getLatestParty(celebrantWallet: string): Promise<Party | null> {
  const response = await fetch(`${API_URL}/api/parties/by-wallet/${encodeURIComponent(celebrantWallet)}`)
  if (response.status === 404) return null
  return readResponse<Party>(response)
}

export async function getParty(code: string): Promise<Party> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}`)
  return readResponse<Party>(response)
}

export async function endParty(code: string, celebrantWallet: string): Promise<Party> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/end`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ celebrant_wallet: celebrantWallet }),
  })
  return readResponse<Party>(response)
}

export interface SolRate {
  currency: string
  currency_symbol: string
  rate: string
  min_amount: number
  min_amount_usd: number
}

export async function getSolRate(currency: string): Promise<SolRate> {
  const response = await fetch(`${API_URL}/api/coins/sol-rate?currency=${encodeURIComponent(currency.toLowerCase())}`)
  const payload = await readResponse<SolRate>(response)
  const rate = Number(payload.rate)
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`The party service returned an invalid SOL/${currency.toUpperCase()} rate.`)
  }
  if (!Number.isFinite(payload.min_amount) || payload.min_amount <= 0) {
    throw new Error(`The party service returned an invalid minimum for ${currency.toUpperCase()}.`)
  }
  return payload
}

export async function joinParty(code: string, displayName: string, walletAddress: string): Promise<JoinedParty> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/guests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name: displayName, wallet_address: walletAddress }),
  })
  return readResponse<JoinedParty>(response)
}

export async function getWalletActivity(walletAddress: string, limit?: number): Promise<WalletActivity[]> {
  const query = limit === undefined ? '' : `?limit=${encodeURIComponent(limit)}`
  const response = await fetch(`${API_URL}/api/activity/${encodeURIComponent(walletAddress)}${query}`)
  return readResponse<WalletActivity[]>(response)
}

export async function createPaymentQuote(
  code: string,
  {
    displayName,
    payerWallet,
    amount,
    currency,
  }: {
    displayName: string
    payerWallet: string
    amount: number
    currency: string
  },
): Promise<PaymentQuote> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/payment-quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      display_name: displayName,
      payer_wallet: payerWallet,
      currency,
      fiat_amount: amount,
    }),
  })
  return readResponse<PaymentQuote>(response)
}

export async function confirmPayment(quoteId: string, signature: string): Promise<PaymentConfirmation> {
  const response = await fetch(`${API_URL}/api/payments/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quote_id: quoteId, signature }),
  })
  return readResponse<PaymentConfirmation>(response)
}

export async function getLatestConfirmedPayment(code: string, payerWallet: string): Promise<ConfirmedPayment | null> {
  const response = await fetch(
    `${API_URL}/api/parties/${encodeURIComponent(code)}/payments/latest?payer_wallet=${encodeURIComponent(
      payerWallet,
    )}`,
  )
  if (response.status === 404) return null
  return readResponse<ConfirmedPayment>(response)
}

export interface Gift {
  signature: string
  display_name: string
  amount_ngn: number
  currency: string
  currency_symbol: string
  fiat_amount: number
  party_amount?: number
  sol_amount: string
  value_now_ngn: number | null
  confirmed_at: string
}

export async function getGifts(code: string): Promise<Gift[]> {
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/gifts`)
  return readResponse<Gift[]>(response)
}

export async function getPartyLeaderboard(code: string, wallet?: string): Promise<PartyLeaderboard> {
  const query = wallet ? `?wallet=${encodeURIComponent(wallet)}` : ''
  const response = await fetch(`${API_URL}/api/parties/${encodeURIComponent(code)}/leaderboard${query}`)
  return readResponse<PartyLeaderboard>(response)
}
