import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'

import { useGetWalletActivity } from '@/features/party/data-access/use-get-wallet-activity'
import {
  PartyUiActivitySkeletonList,
  PartyUiEmptyActivity,
  PartyUiGroupedActivityItems,
} from '@/features/party/ui/party-ui-recent-activity'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { Card, ScreenHeader, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

export function PartyFeatureActivity() {
  const wallet = useMobileWallet()
  const router = useRouter()
  const activity = useGetWalletActivity(wallet.account?.address ?? null)

  return (
    <ShellUiPage header={<ScreenHeader title="Activity" subtitle="Your sprays and parties" onBack={() => router.navigate('/')} />} scrollMode="always">
      <Card style={{ gap: 12, padding: 16 }}>
        {!wallet.account ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: SprayColors.muted }}>Connect a wallet to view its recent activity.</Text>
            <WalletUiConnectButton connect={wallet.connect}>Connect Wallet</WalletUiConnectButton>
          </View>
        ) : activity.isLoading ? (
          <PartyUiActivitySkeletonList count={5} />
        ) : activity.isError ? (
          <Text style={{ color: '#A12A2A' }}>
            {activity.error instanceof Error ? activity.error.message : 'Could not load activity.'}
          </Text>
        ) : activity.data?.length ? (
          <PartyUiGroupedActivityItems items={activity.data} />
        ) : (
          <PartyUiEmptyActivity large />
        )}
      </Card>
    </ShellUiPage>
  )
}
