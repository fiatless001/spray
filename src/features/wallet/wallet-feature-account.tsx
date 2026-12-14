import Ionicons from '@expo/vector-icons/Ionicons'
import { Account } from '@wallet-ui/react-native-kit'
import { Chip } from 'heroui-native/chip'
import { useToast } from 'heroui-native/toast'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Card, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { formatError } from '@/features/wallet/util/format-error'

const WALLET_DISCONNECT_TOAST_ID = 'wallet-disconnect-error'

export function WalletFeatureAccount({
  account,
  disconnect,
  showFullAddress = false,
  showDisconnectLabel = false,
}: {
  account: Account
  disconnect: () => Promise<void>
  showFullAddress?: boolean
  showDisconnectLabel?: boolean
}) {
  const label = account.label ?? 'Mobile wallet'
  const { toast } = useToast()
  const [isDisconnecting, setIsDisconnecting] = useState(false)
  const { data: skrDomain } = useGetPrimarySkrDomain(account.address)
  const { data: isSeekerVerified } = useHasSeekerGenesisToken(account.address)

  async function handleDisconnect() {
    if (isDisconnecting) {
      return
    }

    setIsDisconnecting(true)
    try {
      toast.hide(WALLET_DISCONNECT_TOAST_ID)
      await disconnect()
    } catch (error) {
      toast.show({
        description: formatError(error),
        id: WALLET_DISCONNECT_TOAST_ID,
        label: 'Could not disconnect wallet',
        placement: 'bottom',
        variant: 'danger',
      })
    } finally {
      setIsDisconnecting(false)
    }
  }

  return (
    <Card>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: '#E8F1EB',
            borderRadius: 28,
            height: 56,
            justifyContent: 'center',
            width: 56,
          }}
        >
          <Ionicons color={SprayColors.green} name="person" size={25} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: SprayColors.text, fontSize: 18, fontWeight: '800' }}>{label}</Text>
          <Text selectable style={{ color: SprayColors.muted, fontSize: 12, lineHeight: 18 }}>
            {showFullAddress
              ? skrDomain
                ? `${skrDomain} · ${account.address}`
                : account.address
              : skrDomain
                ? `${skrDomain} · ${ellipsify(account.address)}`
                : ellipsify(account.address)}
          </Text>
        </View>
        <Pressable
          accessibilityLabel="Disconnect wallet"
          accessibilityRole="button"
          disabled={isDisconnecting}
          onPress={() => void handleDisconnect()}
          style={{ alignItems: 'center', gap: 5, opacity: isDisconnecting ? 0.6 : 1 }}
        >
          {showDisconnectLabel ? (
            <Text style={{ color: '#A12A25', fontSize: 12, fontWeight: '700' }}>
              {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
            </Text>
          ) : null}
          <Ionicons color={SprayColors.green} name="power" size={20} />
        </Pressable>
      </View>
      {isSeekerVerified ? (
        <Chip className="self-start" color="success" size="sm" variant="soft">
          Seeker verified
        </Chip>
      ) : null}
    </Card>
  )
}
