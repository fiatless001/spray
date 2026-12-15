import Ionicons from '@expo/vector-icons/Ionicons'
import { Account } from '@wallet-ui/react-native-kit'
import { Chip } from 'heroui-native/chip'
import { useToast } from 'heroui-native/toast'
import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Card, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { formatError } from '@/features/wallet/util/format-error'

const WALLET_DISCONNECT_TOAST_ID = 'wallet-disconnect-error'

function useWalletDisconnect(disconnect: () => Promise<void>) {
  const { toast } = useToast()
  const [isDisconnecting, setIsDisconnecting] = useState(false)

  async function handleDisconnect() {
    if (isDisconnecting) return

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

  return { handleDisconnect, isDisconnecting }
}

export function WalletFeatureAccount({
  account,
  disconnect,
  profileLayout = false,
  showFullAddress = false,
  showDisconnectLabel = false,
}: {
  account: Account
  disconnect: () => Promise<void>
  profileLayout?: boolean
  showFullAddress?: boolean
  showDisconnectLabel?: boolean
}) {
  const label = account.label ?? 'Mobile wallet'
  const { toast } = useToast()
  const { data: skrDomain } = useGetPrimarySkrDomain(account.address)
  const { data: isSeekerVerified } = useHasSeekerGenesisToken(account.address)
  const { handleDisconnect, isDisconnecting } = useWalletDisconnect(disconnect)
  const [copied, setCopied] = useState(false)

  async function handleCopyAddress() {
    try {
      await Clipboard.setStringAsync(account.address)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
      toast.show({ label: 'Address copied', placement: 'bottom', variant: 'success' })
    } catch (error) {
      toast.show({
        description: formatError(error),
        label: 'Could not copy address',
        placement: 'bottom',
        variant: 'danger',
      })
    }
  }

  return (
    <Card>
      <View
        style={{
          alignItems: 'center',
          flexDirection: profileLayout ? 'column' : 'row',
          gap: 14,
        }}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: '#E8F1EB',
            borderRadius: profileLayout ? 40 : 28,
            height: profileLayout ? 80 : 56,
            justifyContent: 'center',
            width: profileLayout ? 80 : 56,
          }}
        >
          <Ionicons color={SprayColors.green} name="person" size={profileLayout ? 36 : 25} />
        </View>
        <View
          style={{ alignItems: profileLayout ? 'center' : 'flex-start', flex: profileLayout ? undefined : 1, gap: 4 }}
        >
          {profileLayout ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <Text selectable style={{ color: SprayColors.text, fontSize: 15, fontWeight: '700' }}>
                {ellipsify(account.address)}
              </Text>
              <Pressable
                accessibilityLabel="Copy wallet address"
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => void handleCopyAddress()}
              >
                <Ionicons
                  color={SprayColors.green}
                  name={copied ? 'checkmark-circle' : 'copy-outline'}
                  size={20}
                />
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={{ color: SprayColors.text, fontSize: 18, fontWeight: '800' }}>{label}</Text>
              <Text selectable style={{ color: SprayColors.muted, fontSize: 12, lineHeight: 18 }}>
                {showFullAddress
                  ? skrDomain
                    ? `${skrDomain} - ${account.address}`
                    : account.address
                  : skrDomain
                    ? `${skrDomain} - ${ellipsify(account.address)}`
                    : ellipsify(account.address)}
              </Text>
            </>
          )}
        </View>
        {!profileLayout ? (
          <Pressable
            accessibilityLabel="Disconnect wallet"
            accessibilityRole="button"
            disabled={isDisconnecting}
            onPress={() => void handleDisconnect()}
            style={{ alignItems: 'center', gap: 5, opacity: isDisconnecting ? 0.6 : 1 }}
          >
            {showDisconnectLabel ? (
              <Text style={{ color: '#A12A25', fontSize: 12, fontWeight: '700' }}>
                {isDisconnecting ? 'Disconnecting...' : 'Disconnect'}
              </Text>
            ) : null}
            <Ionicons color={SprayColors.green} name="power" size={20} />
          </Pressable>
        ) : null}
      </View>
      {isSeekerVerified ? (
        <Chip className="self-start" color="success" size="sm" variant="soft">
          Seeker verified
        </Chip>
      ) : null}
    </Card>
  )
}

export function WalletFeatureDisconnectButton({ disconnect }: { disconnect: () => Promise<void> }) {
  const { handleDisconnect, isDisconnecting } = useWalletDisconnect(disconnect)

  return (
    <Pressable
      accessibilityLabel="Disconnect wallet"
      accessibilityRole="button"
      disabled={isDisconnecting}
      onPress={() => void handleDisconnect()}
      style={{
        alignItems: 'center',
        alignSelf: 'stretch',
        backgroundColor: 'transparent',
        borderColor: '#A12A25',
        borderRadius: 16,
        borderWidth: 1.5,
        justifyContent: 'center',
        minHeight: 52,
        opacity: isDisconnecting ? 0.6 : 1,
      }}
    >
      <Text style={{ color: '#A12A25', fontSize: 15, fontWeight: '800' }}>
        {isDisconnecting ? 'Disconnecting...' : 'Disconnect'}
      </Text>
    </Pressable>
  )
}
