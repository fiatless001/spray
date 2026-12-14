import Ionicons from '@expo/vector-icons/Ionicons'
import type { Lamports } from '@solana/kit'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { Account } from '@wallet-ui/react-native-kit'
import { Pressable, Text, View } from 'react-native'

import { Card as SprayCard, SprayColors } from '@/features/shell/ui/shell-ui-components'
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
  variant = 'card',
}: {
  account: Account
  cluster?: SolanaCluster
  variant?: 'card' | 'hero'
}) {
  const balance = useGetBalance(account.address, cluster)
  const value = balance.data?.value
  const balanceText = value !== undefined ? formatLamports(value) : balance.isError ? 'Unable to load' : 'Loading...'
  // A failed refetch keeps the last value, so say so rather than passing it off as current.
  const isStale = value !== undefined && balance.isError
  const isHero = variant === 'hero'
  const foreground = isHero ? SprayColors.white : SprayColors.text
  const secondary = isHero ? '#D6E8DD' : SprayColors.muted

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
          <Text style={{ color: foreground, fontSize: isHero ? 30 : 24, fontWeight: '900' }}>{balanceText}</Text>
          {isStale ? <Text style={{ color: secondary, fontSize: 12 }}>Last known value; refresh failed</Text> : null}
        </View>
      </SprayCard>
      {balance.isError ? (
        <WalletUiStatusAlert description={formatError(balance.error)} status="danger" title="Balance error" />
      ) : null}
    </>
  )
}
