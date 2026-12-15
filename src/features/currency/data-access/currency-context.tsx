import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { View } from 'react-native'

import { setCurrencySymbols, type CurrencyOption } from '@/features/currency/data-access/format-money'

const STORAGE_KEY = 'spray-currency'
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000'

const FALLBACK_CURRENCIES: CurrencyOption[] = [
  { code: 'ngn', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'usd', name: 'United States Dollar', symbol: '$' },
  { code: 'eur', name: 'Euro', symbol: '€' },
  { code: 'gbp', name: 'British Pound Sterling', symbol: '£' },
  { code: 'ghs', name: 'Ghanaian Cedi', symbol: 'GH₵' },
  { code: 'kes', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'zar', name: 'South African Rand', symbol: 'R' },
]

interface CurrencyContextValue {
  currencyCode: string
  setCurrencyCode: (currencyCode: string) => Promise<void>
  currencies: CurrencyOption[]
  loadCurrencies: () => Promise<CurrencyOption[]>
  isLoadingCurrencies: boolean
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null)
let cachedCurrencies: CurrencyOption[] | null = null
let currencyRequest: Promise<CurrencyOption[]> | null = null

function normalizeCurrencies(currencies: CurrencyOption[]) {
  return currencies.map((currency) => ({
    ...currency,
    code: currency.code.toLowerCase(),
  }))
}

async function requestCurrencies() {
  const response = await fetch(`${API_URL}/api/currencies`)
  if (!response.ok) throw new Error(`Could not load currencies (${response.status}).`)

  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) throw new Error('The currency service returned an invalid list.')

  const currencies = payload.filter(
    (currency): currency is CurrencyOption =>
      currency !== null &&
      typeof currency === 'object' &&
      'code' in currency &&
      'name' in currency &&
      'symbol' in currency &&
      typeof currency.code === 'string' &&
      typeof currency.name === 'string' &&
      typeof currency.symbol === 'string',
  )
  if (currencies.length === 0) throw new Error('The currency service returned an empty list.')
  return normalizeCurrencies(currencies)
}

export function CurrencyProvider({ children }: PropsWithChildren) {
  const [currencyCode, setCurrency] = useState('NGN')
  const [isReady, setIsReady] = useState(false)
  const [currencies, setCurrencies] = useState<CurrencyOption[]>(() => cachedCurrencies ?? FALLBACK_CURRENCIES)
  const [isLoadingCurrencies, setIsLoadingCurrencies] = useState(false)

  useEffect(() => {
    let active = true
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((storedCode) => {
        if (active && storedCode && /^[a-z]{3}$/i.test(storedCode)) setCurrency(storedCode.toUpperCase())
      })
      .catch((error: unknown) => {
        console.error('Could not load the saved currency preference.', error)
      })
      .finally(() => {
        if (active) setIsReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  const setCurrencyCode = useCallback(async (nextCode: string) => {
    const normalizedCode = nextCode.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(normalizedCode)) throw new Error('Choose a valid currency.')
    await AsyncStorage.setItem(STORAGE_KEY, normalizedCode)
    setCurrency(normalizedCode)
  }, [])

  const loadCurrencies = useCallback(async () => {
    if (cachedCurrencies) {
      setCurrencies(cachedCurrencies)
      return cachedCurrencies
    }
    if (!currencyRequest) {
      currencyRequest = requestCurrencies()
        .then((result) => {
          cachedCurrencies = result
          setCurrencySymbols(result)
          return result
        })
        .catch(() => {
          cachedCurrencies = FALLBACK_CURRENCIES
          setCurrencySymbols(FALLBACK_CURRENCIES)
          return FALLBACK_CURRENCIES
        })
        .finally(() => {
          currencyRequest = null
        })
    }
    setIsLoadingCurrencies(true)
    try {
      const result = await currencyRequest
      setCurrencies(result)
      return result
    } finally {
      setIsLoadingCurrencies(false)
    }
  }, [])

  useEffect(() => {
    const timeout = setTimeout(() => void loadCurrencies(), 0)
    return () => clearTimeout(timeout)
  }, [loadCurrencies])

  const value = useMemo(
    () => ({ currencyCode, setCurrencyCode, currencies, loadCurrencies, isLoadingCurrencies }),
    [currencyCode, setCurrencyCode, currencies, loadCurrencies, isLoadingCurrencies],
  )

  if (!isReady) return <View style={{ flex: 1 }} />
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
}

export function useCurrency() {
  const context = useContext(CurrencyContext)
  if (!context) throw new Error('useCurrency must be used within a CurrencyProvider.')
  return context
}
