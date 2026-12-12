import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Notifications from 'expo-notifications'
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useEffect, useState } from 'react'

import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

type AlertRule = {
  id: string
  coinId: string
  name: string
  targetPrice: number
  direction: 'above' | 'below'
  lastPrice: number
}

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export default function Wallet() {
  const wallet = useMobileWallet()
  const [rules, setRules] = useState<AlertRule[]>([])
  const [coinId, setCoinId] = useState('solana')
  const [targetPrice, setTargetPrice] = useState('')
  const [direction, setDirection] = useState<'above' | 'below'>('above')
  const [status, setStatus] = useState('Loading CoinGecko market data...')

  useEffect(() => {
    Notifications.requestPermissionsAsync()
  }, [])

  useEffect(() => {
    let active = true

    const checkAlerts = async () => {
      try {
        const ids = [...new Set([coinId, ...rules.map((rule) => rule.coinId)])].join(',')
        const response = await fetch(`${API_URL}/api/coins/markets?ids=${encodeURIComponent(ids)}&vs_currency=usd`)
        if (!response.ok) throw new Error(`Market request failed (${response.status})`)
        const coins = (await response.json()) as { id: string; name: string; current_price: number }[]

        if (!active) return
        const solana = coins.find((coin) => coin.id === coinId)
        setStatus(
          solana
            ? `${solana.name}: $${solana.current_price.toLocaleString()}`
            : 'CoinGecko market data is ready',
        )

        for (const rule of rules) {
          const coin = coins.find((item) => item.id === rule.coinId)
          if (!coin) continue
          const crossed =
            rule.direction === 'above'
              ? rule.lastPrice < rule.targetPrice && coin.current_price >= rule.targetPrice
              : rule.lastPrice > rule.targetPrice && coin.current_price <= rule.targetPrice

          if (crossed) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `${rule.name} alert`,
                body: `${rule.name} moved ${rule.direction} $${rule.targetPrice.toLocaleString()}. Tap to open swap.`,
              },
              trigger: null,
            })
            setRules((current) => current.filter((item) => item.id !== rule.id))
          } else {
            setRules((current) =>
              current.map((item) => (item.id === rule.id ? { ...item, lastPrice: coin.current_price } : item)),
            )
          }
        }
      } catch (error) {
        if (active) setStatus(error instanceof Error ? error.message : 'Could not reach market data')
      }
    }

    void checkAlerts()
    const interval = setInterval(checkAlerts, 30_000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [coinId, rules])

  const addAlert = async () => {
    const price = Number(targetPrice)
    if (!Number.isFinite(price) || price <= 0) {
      setStatus('Enter a valid target price')
      return
    }

    try {
      const response = await fetch(`${API_URL}/api/coins/markets?ids=${encodeURIComponent(coinId)}&vs_currency=usd`)
      if (!response.ok) throw new Error(`Market request failed (${response.status})`)
      const coins = (await response.json()) as { id: string; name: string; current_price: number }[]
      const coin = coins.find((item) => item.id === coinId)
      if (!coin) throw new Error('Coin not found')

      setRules((current) => [
        ...current,
        {
          id: `${coin.id}-${Date.now()}`,
          coinId: coin.id,
          name: coin.name,
          targetPrice: price,
          direction,
          lastPrice: coin.current_price,
        },
      ])
      setTargetPrice('')
      setStatus(`Alert added for ${coin.name}`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not add alert')
    }
  }

  const openJupiter = () => Linking.openURL('https://jup.ag/swap/SOL-USDC')

  return (
    <ScrollView contentContainerStyle={{ gap: 16, padding: 20 }}>
      {!wallet.account ? (
        <View style={{ gap: 12 }}>
          <Text style={{ fontSize: 28, fontWeight: '800' }}>Long Tail Alerts</Text>
          <Text style={{ color: '#64748B' }}>Track CoinGecko prices and open a Solana swap when an alert fires.</Text>
          <WalletUiConnectButton connect={wallet.connect} size="lg">
            Connect Wallet
          </WalletUiConnectButton>
        </View>
      ) : (
        <Text style={{ color: '#16A34A', fontWeight: '700' }}>Wallet connected</Text>
      )}

      <Text style={{ fontSize: 18, fontWeight: '800' }}>Market alert</Text>
      <Text style={{ color: '#64748B' }}>{status}</Text>
      <TextInput
        value={coinId}
        onChangeText={setCoinId}
        placeholder="CoinGecko coin id (for example solana)"
        autoCapitalize="none"
        style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, padding: 14 }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['above', 'below'] as const).map((value) => (
          <Pressable
            key={value}
            onPress={() => setDirection(value)}
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: direction === value ? '#7C3AED' : '#CBD5E1',
              borderRadius: 12,
              padding: 12,
            }}
          >
            <Text style={{ textAlign: 'center', fontWeight: '700' }}>Move {value}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={targetPrice}
        onChangeText={setTargetPrice}
        placeholder="Target USD price"
        keyboardType="decimal-pad"
        style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, padding: 14 }}
      />
      <Pressable onPress={addAlert} style={{ backgroundColor: '#7C3AED', borderRadius: 12, padding: 16 }}>
        <Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>Add alert</Text>
      </Pressable>

      {rules.map((rule) => (
        <View key={rule.id} style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, gap: 8, padding: 14 }}>
          <Text style={{ fontWeight: '800' }}>{rule.name}</Text>
          <Text>
            {rule.direction} ${rule.targetPrice.toLocaleString()}
          </Text>
          <Pressable onPress={openJupiter} style={{ backgroundColor: '#0F172A', borderRadius: 10, padding: 12 }}>
            <Text style={{ color: 'white', textAlign: 'center', fontWeight: '700' }}>Open swap</Text>
          </Pressable>
        </View>
      ))}

      <Text style={{ color: '#64748B', fontSize: 12, marginTop: 8 }}>Market data by CoinGecko</Text>
    </ScrollView>
  )
}
