import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMemo } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { ScreenHeader, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { WalletFeatureAccount, WalletFeatureDisconnectButton } from '@/features/wallet/wallet-feature-account'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

const DEVNET_RPC_URL = 'https://api.devnet.solana.com'

export function WalletFeatureProfile() {
  const wallet = useMobileWallet()
  const { clusters } = useAppCluster()
  const devnetConfig = clusters.find((cluster) => cluster.id === 'solana:devnet')
  const devnet = useMemo(
    () =>
      createSolanaDevnet({
        label: devnetConfig?.label ?? 'Devnet',
        url: devnetConfig?.url || DEVNET_RPC_URL,
      }),
    [devnetConfig?.label, devnetConfig?.url],
  )

  return (
    <ShellUiPage header={<ScreenHeader title="Profile" subtitle="Your Spray wallet" />} scrollMode="content">
      {wallet.account ? (
        <>
          <WalletFeatureAccount account={wallet.account} disconnect={wallet.disconnect} profileLayout />
          <WalletFeatureBalance account={wallet.account} cluster={devnet} />
          <WalletFeatureDisconnectButton disconnect={wallet.disconnect} />
        </>
      ) : (
        <View style={{ backgroundColor: SprayColors.white, borderRadius: 20, gap: 12, padding: 18 }}>
          <Text style={{ color: SprayColors.text, fontSize: 20, fontWeight: '800' }}>Connect a wallet</Text>
          <Text style={{ color: SprayColors.muted }}>
            Connect your wallet to view your address and Devnet SOL balance.
          </Text>
          <WalletUiConnectButton connect={wallet.connect} size="lg">
            Connect Wallet
          </WalletUiConnectButton>
        </View>
      )}
    </ShellUiPage>
  )
}
