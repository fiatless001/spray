export interface CurrencyOption {
  code: string
  name: string
  symbol: string
}

const BUILT_IN_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  EUR: '€',
  GBP: '£',
  GHS: 'GH₵',
  INR: '₹',
  JPY: '¥',
  KES: 'KSh',
  NGN: '₦',
  USD: '$',
  ZAR: 'R',
}

const ZERO_DECIMAL_CURRENCIES = new Set(['IDR', 'JPY', 'KRW', 'VND'])
let currencySymbols: Record<string, string> = {}

export function setCurrencySymbols(currencies: CurrencyOption[]) {
  currencySymbols = Object.fromEntries(
    currencies
      .map((currency) => [currency.code.toUpperCase(), currency.symbol])
      .filter(([, symbol]) => Boolean(symbol)),
  )
}

function formatNumber(amount: number, currencyCode: string) {
  const maximumFractionDigits = ZERO_DECIMAL_CURRENCIES.has(currencyCode) ? 0 : 2
  return new Intl.NumberFormat('en-US', { maximumFractionDigits, minimumFractionDigits: 0 }).format(amount)
}

export function formatMoney(amount: number, currencyCode: string) {
  const code = currencyCode.toUpperCase()
  const safeAmount = Number.isFinite(amount) ? amount : 0

  try {
    const formattedAmount = formatNumber(safeAmount, code)
    const symbol = BUILT_IN_SYMBOLS[code] ?? currencySymbols[code]
    if (symbol) return `${symbol}${formattedAmount}`
  } catch {
    // Let Intl's currency formatter try the code before using the stable fallback.
  }

  try {
    return new Intl.NumberFormat('en-US', {
      currency: code,
      maximumFractionDigits: ZERO_DECIMAL_CURRENCIES.has(code) ? 0 : 2,
      minimumFractionDigits: 0,
      style: 'currency',
    }).format(safeAmount)
  } catch {
    return `${code} ${safeAmount.toLocaleString('en-US', {
      maximumFractionDigits: ZERO_DECIMAL_CURRENCIES.has(code) ? 0 : 2,
      minimumFractionDigits: ZERO_DECIMAL_CURRENCIES.has(code) ? 0 : 2,
    })}`
  }
}
