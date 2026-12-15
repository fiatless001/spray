import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useCurrency } from '@/features/currency/data-access/currency-context'
import { formatMoney } from '@/features/currency/data-access/format-money'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { Card, Input, ScreenHeader, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { WalletFeatureAccount, WalletFeatureDisconnectButton } from '@/features/wallet/wallet-feature-account'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

const DEVNET_RPC_URL = 'https://api.devnet.solana.com'

export function WalletFeatureProfile() {
  const wallet = useMobileWallet()
  const router = useRouter()
  const { clusters } = useAppCluster()
  const { currencyCode, setCurrencyCode, currencies, loadCurrencies, isLoadingCurrencies } = useCurrency()
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false)
  const [currencySearch, setCurrencySearch] = useState('')
  const [currencyError, setCurrencyError] = useState<string | null>(null)
  const selectedCurrency = currencies.find((currency) => currency.code.toUpperCase() === currencyCode) ?? {
    code: currencyCode.toLowerCase(),
    name: currencyCode,
    symbol: formatMoney(0, currencyCode).replace(/[\d.,\s]/g, ''),
  }
  const filteredCurrencies = currencies.filter((currency) =>
    `${currency.code} ${currency.name}`.toLowerCase().includes(currencySearch.trim().toLowerCase()),
  )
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
    <ShellUiPage header={<ScreenHeader title="Profile" subtitle="Your Spray wallet" onBack={() => router.navigate('/')} />} scrollMode="content">
      {wallet.account ? (
        <>
          <WalletFeatureAccount account={wallet.account} disconnect={wallet.disconnect} profileLayout />
          <WalletFeatureBalance account={wallet.account} cluster={devnet} />
          <Card style={{ gap: 0, padding: 0 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setCurrencyError(null)
                setCurrencySearch('')
                setIsCurrencySheetOpen(true)
                void loadCurrencies()
              }}
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                gap: 12,
                minHeight: 64,
                paddingHorizontal: 16,
              }}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: SprayColors.text, fontSize: 15, fontWeight: '800' }}>Currency</Text>
                <Text style={{ color: SprayColors.muted, fontSize: 13 }}>
                  {currencyCode} - {selectedCurrency.symbol}
                </Text>
              </View>
              <Ionicons color={SprayColors.muted} name="chevron-forward" size={20} />
            </Pressable>
          </Card>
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
      <Modal
        animationType="slide"
        onRequestClose={() => setIsCurrencySheetOpen(false)}
        statusBarTranslucent
        transparent
        visible={isCurrencySheetOpen}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityLabel="Close"
            onPress={() => setIsCurrencySheetOpen(false)}
            style={{
              backgroundColor: 'rgba(10,61,39,0.45)',
              bottom: 0,
              left: 0,
              position: 'absolute',
              right: 0,
              top: 0,
            }}
          />
          <View
            style={{
              backgroundColor: SprayColors.background,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              height: '75%',
              paddingTop: 10,
            }}
          >
            <View
              style={{
                alignSelf: 'center',
                backgroundColor: '#CBD8CF',
                borderRadius: 3,
                height: 5,
                marginBottom: 12,
                width: 44,
              }}
            />
            <View style={{ alignItems: 'center', flexDirection: 'row', paddingHorizontal: 20, paddingBottom: 14 }}>
              <Text style={{ color: SprayColors.text, flex: 1, fontSize: 20, fontWeight: '900' }}>Choose currency</Text>
              <Pressable
                accessibilityLabel="Close"
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => setIsCurrencySheetOpen(false)}
              >
                <Ionicons color={SprayColors.muted} name="close" size={25} />
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
              <Input
                accessibilityLabel="Search currencies"
                onChangeText={setCurrencySearch}
                placeholder="Search by name or code"
                value={currencySearch}
              />
            </View>
            {currencyError ? (
              <Text style={{ color: '#A12A2A', paddingHorizontal: 20, paddingBottom: 8 }}>{currencyError}</Text>
            ) : null}
            <ScrollView
              contentContainerStyle={{ gap: 8, paddingBottom: 28, paddingHorizontal: 20 }}
              keyboardShouldPersistTaps="handled"
            >
              {isLoadingCurrencies && currencies.length === 0 ? (
                <Text style={{ color: SprayColors.muted, paddingVertical: 16 }}>Loading currencies...</Text>
              ) : filteredCurrencies.length ? (
                filteredCurrencies.map((currency) => {
                  const selected = currency.code.toUpperCase() === currencyCode
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={currency.code}
                      onPress={() => {
                        void setCurrencyCode(currency.code)
                          .then(() => setIsCurrencySheetOpen(false))
                          .catch((error: unknown) =>
                            setCurrencyError(error instanceof Error ? error.message : 'Could not save your currency.'),
                          )
                      }}
                      style={{
                        alignItems: 'center',
                        backgroundColor: selected ? '#FFF8E5' : SprayColors.white,
                        borderColor: selected ? '#F0D88F' : '#E5ECE7',
                        borderRadius: 14,
                        borderWidth: 1,
                        flexDirection: 'row',
                        gap: 12,
                        minHeight: 60,
                        paddingHorizontal: 14,
                      }}
                    >
                      <Text style={{ color: SprayColors.green, fontSize: 18, fontWeight: '900', width: 52 }}>
                        {currency.symbol}
                      </Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: SprayColors.text, fontSize: 14, fontWeight: '800' }}>
                          {currency.code.toUpperCase()}
                        </Text>
                        <Text style={{ color: SprayColors.muted, fontSize: 12 }}>{currency.name}</Text>
                      </View>
                      {selected ? <Ionicons color={SprayColors.green} name="checkmark-circle" size={21} /> : null}
                    </Pressable>
                  )
                })
              ) : (
                <Text style={{ color: SprayColors.muted, paddingVertical: 16 }}>No matching currencies.</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ShellUiPage>
  )
}
