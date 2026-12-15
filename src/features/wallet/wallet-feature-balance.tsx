import Ionicons from '@expo/vector-icons/Ionicons'
import type { Lamports } from '@solana/kit'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { Account } from '@wallet-ui/react-native-kit'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Card as SprayCard, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { formatMoney } from '@/features/currency/data-access/format-money'
import { useGetBalance } from '@/features/wallet/data-access/use-get-balance'
import { formatError } from './util/format-error'
import { WalletUiStatusAlert } from './ui/wallet-ui-status-alert'

export const LAMPORTS_PER_SOL = 1_000_000_000n
function formatLamports(lamports: Lamports) {
  const fractional = lamports % LAMPORTS_PER_SOL
  const whole = lamports / LAMPORTS_PER_SOL

  if (fractional === 0n) {
    return `${whole.toLocaleString()} SOL`
  }

  const fractionalDisplay = fractional.toString().padStart(9, '0').replace(/0+$/, '')
  return `${whole.toLocaleString()}.${fractionalDisplay} SOL`
}

export function WalletFeatureBalance({
  account,
  cluster,
  ratePerSol,
  currencyCode = 'NGN',
  rateLoading = false,
  rateUnavailable = false,
  onRetryRate,
  variant = 'card',
}: {
  account: Account
  cluster?: SolanaCluster
  ratePerSol?: number
  currencyCode?: string
  rateLoading?: boolean
  rateUnavailable?: boolean
  onRetryRate?: () => void
  variant?: 'card' | 'hero' | 'compact' | 'header'
}) {
  const balance = useGetBalance(account.address, cluster)
  const value = balance.data?.value
  const balanceText = value !== undefined ? formatLamports(value) : balance.isError ? 'Unable to load' : 'Loading...'
  // A failed refetch keeps the last value, so say so rather than passing it off as current.
  const isStale = value !== undefined && balance.isError
  const isHero = variant === 'hero'
  const isCompact = variant === 'compact'
  const isHeader = variant === 'header'
  const [isBalanceVisible, setIsBalanceVisible] = useState(true)
  const foreground = isHero ? SprayColors.white : SprayColors.text
  const secondary = isHero ? '#D6E8DD' : SprayColors.muted
  const fiatValue =
    value !== undefined && ratePerSol !== undefined && Number.isFinite(ratePerSol) && ratePerSol > 0
      ? (Number(value) / Number(LAMPORTS_PER_SOL)) * ratePerSol
      : undefined
  const fiatBalanceText =
    fiatValue !== undefined && Number.isFinite(fiatValue)
      ? `≈ ${formatMoney(fiatValue >= 100 ? Math.round(fiatValue) : fiatValue, currencyCode)}`
      : undefined

  if (isHeader) {
    return (
      <>
        <View style={{ gap: 5 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Text style={{ color: '#D6E8DD', fontSize: 14, fontWeight: '700' }}>Your balance</Text>
            <Pressable
              accessibilityLabel={isBalanceVisible ? 'Hide balance' : 'Show balance'}
              accessibilityRole="button"
              onPress={() => setIsBalanceVisible((visible) => !visible)}
              style={{ padding: 4 }}
            >
              <Ionicons color="#D6E8DD" name={isBalanceVisible ? 'eye-off-outline' : 'eye-outline'} size={18} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable
              accessibilityLabel="Refresh balance"
              accessibilityRole="button"
              disabled={balance.isFetching}
              onPress={() => void balance.refetch()}
              style={{ opacity: balance.isFetching ? 0.55 : 1, padding: 4 }}
            >
              <Ionicons
                color={SprayColors.white}
                name={balance.isFetching ? 'sync-outline' : 'refresh-outline'}
                size={20}
              />
            </Pressable>
          </View>
          {balance.isPending ? (
            <View
              accessibilityLabel="Loading balance"
              accessible
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.18)', borderRadius: 7, height: 40, width: 154 }}
            />
          ) : (
            <Text style={{ color: SprayColors.white, fontSize: 34, fontWeight: '900' }}>
              {isBalanceVisible ? balanceText : '••••'}
            </Text>
          )}
          {!balance.isPending && fiatBalanceText ? (
            <Text style={{ color: '#D6E8DD', fontSize: 14, fontWeight: '600' }}>
              {isBalanceVisible ? fiatBalanceText : '≈ ••••'}
            </Text>
          ) : null}
          {!balance.isPending && !fiatBalanceText && rateLoading ? (
            <Text style={{ color: '#D6E8DD', fontSize: 13 }}>Loading rate…</Text>
          ) : null}
          {!balance.isPending && !fiatBalanceText && rateUnavailable ? (
            <Pressable accessibilityRole="button" onPress={onRetryRate}>
              <Text style={{ color: '#F2C14E', fontSize: 13, fontWeight: '700' }}>Rates unavailable, try again</Text>
            </Pressable>
          ) : null}
          {isStale ? <Text style={{ color: secondary, fontSize: 12 }}>Last known value; refresh failed</Text> : null}
        </View>
        {balance.isError ? (
          <WalletUiStatusAlert description={formatError(balance.error)} status="danger" title="Balance error" />
        ) : null}
      </>
    )
  }

  if (isCompact) {
    return (
      <>
        <View
          style={{
            backgroundColor: SprayColors.white,
            borderColor: '#E5ECE7',
            borderRadius: 14,
            borderWidth: 1,
            paddingHorizontal: 14,
            paddingVertical: 12,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            <Text style={{ color: SprayColors.muted, fontSize: 13 }}>Devnet balance</Text>
            <View style={{ flex: 1 }} />
            {balance.isPending ? (
              <View
                accessibilityLabel="Loading balance"
                accessible
                style={{ backgroundColor: '#E8F1EB', borderRadius: 4, height: 14, width: 76 }}
              />
            ) : (
              <Text style={{ color: SprayColors.text, fontSize: 14, fontWeight: '700' }}>{balanceText}</Text>
            )}
            <Pressable
              accessibilityLabel="Refresh balance"
              accessibilityRole="button"
              disabled={balance.isFetching}
              onPress={() => void balance.refetch()}
              style={{ opacity: balance.isFetching ? 0.55 : 1, paddingVertical: 4 }}
            >
              <Text style={{ color: SprayColors.green, fontSize: 13, fontWeight: '700' }}>
                {balance.isFetching ? 'Refreshing' : 'Refresh'}
              </Text>
            </Pressable>
          </View>
          {isStale ? (
            <Text style={{ color: SprayColors.muted, fontSize: 11, marginTop: 4 }}>
              Last known value; refresh failed
            </Text>
          ) : null}
        </View>
        {balance.isError ? (
          <WalletUiStatusAlert description={formatError(balance.error)} status="danger" title="Balance error" />
        ) : null}
      </>
    )
  }

  return (
    <>
      <SprayCard
        style={
          isHero
            ? {
                backgroundColor: SprayColors.dark,
                borderRadius: 24,
                padding: 22,
              }
            : undefined
        }
      >
        <View className="gap-1">
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Ionicons color={isHero ? SprayColors.gold : SprayColors.green} name="wallet-outline" size={20} />
            <Text style={{ color: foreground, flex: 1, fontSize: 15, fontWeight: '700' }}>
              {cluster?.id === 'solana:devnet' ? 'Devnet SOL balance' : 'Balance'}
            </Text>
            <Pressable
              accessibilityLabel="Refresh balance"
              disabled={balance.isFetching}
              onPress={() => void balance.refetch()}
            >
              <Ionicons
                color={isHero ? SprayColors.gold : SprayColors.green}
                name={balance.isFetching ? 'sync-outline' : 'refresh-outline'}
                size={20}
              />
            </Pressable>
          </View>
        </View>
        <View className="gap-1">
          {balance.isPending ? (
            <View
              accessibilityLabel="Loading balance"
              accessible
              style={{
                backgroundColor: isHero ? 'rgba(255, 255, 255, 0.18)' : '#E8F1EB',
                borderRadius: 5,
                height: isHero ? 36 : 29,
                width: isHero ? 154 : 124,
              }}
            />
          ) : (
            <Text style={{ color: foreground, fontSize: isHero ? 30 : 24, fontWeight: '900' }}>{balanceText}</Text>
          )}
          {isStale ? <Text style={{ color: secondary, fontSize: 12 }}>Last known value; refresh failed</Text> : null}
        </View>
      </SprayCard>
      {balance.isError ? (
        <WalletUiStatusAlert description={formatError(balance.error)} status="danger" title="Balance error" />
      ) : null}
    </>
  )
}
