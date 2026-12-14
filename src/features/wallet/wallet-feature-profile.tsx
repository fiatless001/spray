import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import { Card } from 'heroui-native/card'
import { useMemo } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiThemeSwitcher } from '@/features/shell/ui/shell-ui-theme-switcher'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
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
    <ShellUiPage>
      {wallet.account ? (
        <>
          <WalletFeatureAccount
            account={wallet.account}
            disconnect={wallet.disconnect}
            showDisconnectLabel
            showFullAddress
          />
          <WalletFeatureBalance account={wallet.account} cluster={devnet} />
        </>
      ) : (
        <Card className="gap-3 p-5">
          <Card.Title className="text-xl font-bold">Connect a wallet</Card.Title>
          <Text className="text-muted">Connect your wallet to view your address and Devnet SOL balance.</Text>
          <WalletUiConnectButton connect={wallet.connect} size="lg">
            Connect Wallet
          </WalletUiConnectButton>
        </Card>
      )}
      <View className="gap-3">
        <Text className="text-xl font-bold text-neutral-900 dark:text-white">Appearance</Text>
        <ShellUiThemeSwitcher />
      </View>
    </ShellUiPage>
  )
}
