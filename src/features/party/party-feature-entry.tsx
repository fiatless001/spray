import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera'
import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Image, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { PartyUiPartyScreen } from '@/features/party/ui/party-ui-party-screen'
import { PartyUiQrCode } from '@/features/party/ui/party-ui-qr-code'
import {
  confirmPayment,
  createPaymentQuote,
  createParty,
  getLatestParty,
  joinParty,
  type JoinedParty,
  type PaymentQuote,
  type Party,
} from '@/features/party/data-access/party-api'
import { useGetSolNgnRate } from '@/features/party/data-access/use-get-sol-ngn-rate'
import { PartyUiSprayAnimation } from '@/features/party/ui/party-ui-spray-animation'
import { executePartyPayment } from '@/features/party/util/execute-party-payment'
import { retryPendingPayments, savePendingPayment } from '@/features/party/util/pending-payment'
import { Card, Input, PrimaryButton, ScreenHeader, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'

const C = {
  bg: SprayColors.background,
  ink: SprayColors.text,
  mute: SprayColors.muted,
  green: SprayColors.green,
  gold: SprayColors.gold,
}

function Btn({
  label,
  onPress,
  disabled,
  quiet,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  quiet?: boolean
}) {
  return <PrimaryButton disabled={disabled} label={label} onPress={onPress} variant={quiet ? 'soft' : 'primary'} />
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-6)}`
}

function partyCodeFromQr(data: string) {
  const match = data.trim().match(/(?:^|\/)join\/([^/?#]+)/i)
  const code = match?.[1]?.toUpperCase()
  return code && /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/.test(code) ? code : null
}

function HomeContent({
  connected,
  connect,
  onCreate,
  onJoin,
  party,
  onShareParty,
  onOpenParty,
}: {
  connected: boolean
  connect: () => Promise<unknown>
  onCreate: () => void
  onJoin: () => void
  party: Party | null
  onShareParty: () => void
  onOpenParty: () => void
}) {
  return (
    <>
      {!connected ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: '#F1F6F2',
            borderColor: '#E3ECE6',
            borderRadius: 18,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            padding: 14,
          }}
        >
          <Ionicons color={SprayColors.green} name="wallet-outline" size={22} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: C.ink, fontSize: 14, fontWeight: '800' }}>Connect your wallet</Text>
            <Text style={{ color: C.mute, fontSize: 12 }}>Get started with your Spray account.</Text>
          </View>
          <WalletUiConnectButton connect={connect} size="sm">
            Connect
          </WalletUiConnectButton>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable
          accessibilityRole="button"
          onPress={onCreate}
          style={{
            backgroundColor: SprayColors.dark,
            borderRadius: 22,
            flex: 1,
            gap: 16,
            justifyContent: 'space-between',
            minHeight: 176,
            overflow: 'hidden',
            padding: 18,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              backgroundColor: C.gold,
              borderRadius: 90,
              height: 180,
              opacity: 0.16,
              position: 'absolute',
              right: -94,
              top: -92,
              width: 180,
            }}
          />
          <Ionicons color={C.gold} name="sparkles-outline" size={28} />
          <View style={{ gap: 5 }}>
            <Text style={{ color: SprayColors.white, fontSize: 18, fontWeight: '900' }}>Host a party</Text>
            <Text style={{ color: '#D6E8DD', fontSize: 12, lineHeight: 17 }}>Create a celebration</Text>
          </View>
          <Ionicons color="#D6E8DD" name="arrow-forward" size={18} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onJoin}
          style={{
            backgroundColor: SprayColors.white,
            borderColor: '#E8EEE9',
            borderRadius: 22,
            borderWidth: 1,
            flex: 1,
            gap: 16,
            justifyContent: 'space-between',
            minHeight: 176,
            overflow: 'hidden',
            padding: 18,
          }}
        >
          <View
            pointerEvents="none"
            style={{
              backgroundColor: C.gold,
              borderBottomLeftRadius: 30,
              height: 94,
              opacity: 0.62,
              position: 'absolute',
              right: -28,
              top: -36,
              transform: [{ rotate: '30deg' }],
              width: 76,
            }}
          />
          <Ionicons color={SprayColors.green} name="people-outline" size={28} />
          <View style={{ gap: 5 }}>
            <Text style={{ color: C.ink, fontSize: 18, fontWeight: '900' }}>Join a party</Text>
            <Text style={{ color: C.mute, fontSize: 12, lineHeight: 17 }}>Enter a party code</Text>
          </View>
          <Ionicons color={SprayColors.green} name="arrow-forward" size={18} />
        </Pressable>
      </View>
      {party ? (
        <View
          style={{
            backgroundColor: SprayColors.white,
            borderColor: '#E5ECE7',
            borderRadius: 20,
            borderWidth: 1,
            gap: 16,
            padding: 18,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: '#E8F1EB',
                borderRadius: 23,
                height: 46,
                justifyContent: 'center',
                width: 46,
              }}
            >
              <Ionicons color={SprayColors.green} name="people-outline" size={22} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: C.ink, fontSize: 17, fontWeight: '900' }}>Your party</Text>
              <Text style={{ color: C.mute, fontSize: 12 }}>Party code</Text>
            </View>
            <Text style={{ color: C.green, fontSize: 18, fontWeight: '900', letterSpacing: 2 }}>{party.code}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              onPress={onShareParty}
              style={{
                alignItems: 'center',
                borderColor: '#C9D8CE',
                borderRadius: 13,
                borderWidth: 1,
                flex: 1,
                flexDirection: 'row',
                gap: 7,
                justifyContent: 'center',
                minHeight: 46,
              }}
            >
              <Ionicons color={SprayColors.green} name="share-outline" size={18} />
              <Text style={{ color: C.green, fontSize: 14, fontWeight: '800' }}>Share</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenParty}
              style={{
                alignItems: 'center',
                backgroundColor: SprayColors.green,
                borderRadius: 13,
                flex: 1,
                flexDirection: 'row',
                gap: 7,
                justifyContent: 'center',
                minHeight: 46,
              }}
            >
              <Text style={{ color: SprayColors.white, fontSize: 14, fontWeight: '800' }}>Open</Text>
              <Ionicons color={SprayColors.white} name="arrow-forward" size={17} />
            </Pressable>
          </View>
        </View>
      ) : null}
      <Text style={{ color: C.mute, fontSize: 11, paddingBottom: 4, textAlign: 'center' }}>
        Market data by CoinGecko
      </Text>
    </>
  )
}

export function PartyFeatureEntry({ initialCode, joinOnly = false }: { initialCode?: string; joinOnly?: boolean }) {
  const wallet = useMobileWallet()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [cameraPermission, requestCameraPermission] = useCameraPermissions()
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false)
  const qrScanHandled = useRef(false)
  const [watchingCode, setWatchingCode] = useState<string | null>(null)
  const { client, cluster, clusters } = useAppCluster()
  const devnetConfig = clusters.find((item) => item.id === 'solana:devnet')
  const devnet = useMemo(
    () =>
      createSolanaDevnet({
        label: devnetConfig?.label ?? 'Devnet',
        url: devnetConfig?.url || 'https://api.devnet.solana.com',
      }),
    [devnetConfig?.label, devnetConfig?.url],
  )
  const [hostedPartyState, setHostedPartyState] = useState<{ walletAddress: string; party: Party | null } | null>(null)
  const [joinedParty, setJoinedParty] = useState<JoinedParty | null>(null)
  const [partyCode, setPartyCode] = useState(initialCode ?? '')
  const [displayName, setDisplayName] = useState('')
  const [amountNaira, setAmountNaira] = useState('')
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null)
  const [pendingSignature, setPendingSignature] = useState<string | null>(null)
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'confirmed' | null>(null)
  const [sprayModalDismissed, setSprayModalDismissed] = useState(false)
  const [partyJoinSession, setPartyJoinSession] = useState(0)
  const [feedback, setFeedback] = useState<{ message: string; kind: 'error' | 'success' } | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [isQuoting, setIsQuoting] = useState(false)
  const [isSendingPayment, setIsSendingPayment] = useState(false)
  const [isCheckingPayment, setIsCheckingPayment] = useState(false)
  const walletAddress = wallet.account?.address
  const [mode, setMode] = useState<'create' | 'join' | null>(initialCode || joinOnly ? 'join' : null)

  useEffect(() => {
    void retryPendingPayments()
  }, [])

  useEffect(() => {
    let active = true

    if (!walletAddress || joinOnly) return

    void getLatestParty(walletAddress)
      .then((latestParty) => {
        if (active) setHostedPartyState({ walletAddress, party: latestParty })
      })
      .catch((error: unknown) => {
        if (active) {
          setHostedPartyState({ walletAddress, party: null })
          setFeedback({
            message: error instanceof Error ? error.message : 'Could not load your party.',
            kind: 'error',
          })
        }
      })

    return () => {
      active = false
    }
  }, [joinOnly, walletAddress])

  const party = walletAddress && hostedPartyState?.walletAddress === walletAddress ? hostedPartyState.party : null
  const isPartyLoading = Boolean(walletAddress && !joinOnly && hostedPartyState?.walletAddress !== walletAddress)
  const joinUrl = useMemo(() => (party ? Linking.createURL(`/join/${party.code}`) : ''), [party])

  async function handleCreateParty() {
    if (!walletAddress || isCreating) return

    setIsCreating(true)
    setFeedback(null)
    try {
      const createdParty = await createParty(walletAddress)
      setHostedPartyState({ walletAddress, party: createdParty })
      setFeedback({ message: 'Your party is ready. Share the QR or short code with your guests.', kind: 'success' })
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not create the party.',
        kind: 'error',
      })
    } finally {
      setIsCreating(false)
    }
  }

  async function handleShareCode(code: string) {
    try {
      await Share.share({ message: `Join my party on Spray. Code: ${code}` })
    } catch (error: unknown) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not share the party code.',
        kind: 'error',
      })
    }
  }

  async function handleOpenQrScanner() {
    setFeedback(null)
    try {
      const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission()
      if (!permission.granted) {
        setFeedback({
          message: permission.canAskAgain
            ? 'Allow camera access to scan a party QR code.'
            : 'Camera access is disabled. Enable it in your device settings to scan a party QR code.',
          kind: 'error',
        })
        return
      }

      qrScanHandled.current = false
      setIsQrScannerOpen(true)
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not request camera permission.',
        kind: 'error',
      })
    }
  }

  function handleQrScan({ data }: BarcodeScanningResult) {
    if (qrScanHandled.current) return
    qrScanHandled.current = true
    setIsQrScannerOpen(false)

    const code = partyCodeFromQr(data)
    if (!code) {
      setFeedback({ message: 'This QR code is not a valid Spray party invite.', kind: 'error' })
      return
    }

    setPartyCode(code)
    setFeedback({ message: 'Party code scanned. Enter your name to continue.', kind: 'success' })
  }

  async function handleJoinParty() {
    const normalizedCode = partyCode.trim().toUpperCase()
    const normalizedName = displayName.trim()
    if (!normalizedCode || !normalizedName || isJoining) {
      setFeedback({ message: 'Enter the party code and your display name.', kind: 'error' })
      return
    }

    setIsJoining(true)
    setFeedback(null)
    try {
      const result = await joinParty(normalizedCode, normalizedName)
      setPaymentQuote(null)
      setPendingSignature(null)
      setPaymentStatus(null)
      setPartyJoinSession((current) => current + 1)
      setJoinedParty(result)
      setPartyCode(result.code)
      setDisplayName(result.display_name)
      setFeedback(null)
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not join the party.',
        kind: 'error',
      })
    } finally {
      setIsJoining(false)
    }
  }

  async function handleCheckPayment(signature: string) {
    if (!paymentQuote || isCheckingPayment) return

    setIsCheckingPayment(true)
    setFeedback(null)
    try {
      const confirmation = await confirmPayment(paymentQuote.quote_id, signature)
      if (confirmation.status === 'confirmed') {
        setPaymentStatus('confirmed')
        setSprayModalDismissed(false)
        setFeedback({ message: 'Payment confirmed on Solana devnet.', kind: 'success' })
      } else {
        setPaymentStatus('pending')
        setFeedback({
          message: 'The transaction is still confirming. Check again in a moment; do not send another payment.',
          kind: 'success',
        })
      }
    } catch (error) {
      setPaymentStatus('pending')
      setFeedback({
        message: `Could not confirm the transaction yet. Check again here; do not send another payment. ${
          error instanceof Error ? error.message : ''
        }`,
        kind: 'error',
      })
    } finally {
      setIsCheckingPayment(false)
    }
  }

  function sprayAgain() {
    setPaymentQuote(null)
    setPendingSignature(null)
    setPaymentStatus(null)
    setSprayModalDismissed(false)
    setAmountNaira('')
    setFeedback(null)
    setPartyJoinSession((current) => current + 1)
  }

  function leaveParty() {
    setJoinedParty(null)
    setWatchingCode(null)
    setPartyCode('')
    setDisplayName('')
    setAmountNaira('')
    setPaymentQuote(null)
    setPendingSignature(null)
    setPaymentStatus(null)
    setFeedback(null)
    setPartyJoinSession((current) => current + 1)
  }

  async function handleSendPayment() {
    if (!joinedParty || !wallet.account || !paymentQuote || isSendingPayment || pendingSignature) return
    if (cluster.id !== 'solana:devnet') {
      setFeedback({ message: 'Select Solana Devnet before sending this payment.', kind: 'error' })
      return
    }
    if (paymentQuote.payer_wallet !== wallet.account.address) {
      setFeedback({ message: 'Reconnect the guest wallet used to request this quote.', kind: 'error' })
      return
    }
    if (Date.parse(paymentQuote.expires_at) <= Date.now()) {
      setPaymentQuote(null)
      setFeedback({ message: 'This quote expired. Request a fresh quote before paying.', kind: 'error' })
      return
    }

    setIsSendingPayment(true)
    setFeedback(null)
    try {
      const signature = await executePartyPayment({
        account: wallet.account,
        amountLamports: paymentQuote.amount_lamports,
        celebrantWallet: paymentQuote.celebrant_wallet,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
      })
      savePendingPayment(paymentQuote.quote_id, signature)
      setPendingSignature(signature)
      setPaymentStatus('pending')
      await handleCheckPayment(signature)
    } catch (error) {
      setFeedback({
        message: `${
          error instanceof Error ? error.message : 'The wallet could not send the payment.'
        } Check wallet activity before trying again.`,
        kind: 'error',
      })
    } finally {
      setIsSendingPayment(false)
    }
  }

  const locked = Boolean(pendingSignature) || paymentStatus === 'confirmed'
  const onDevnet = cluster.id === 'solana:devnet'
  const payerWallet = wallet.account?.address
  const isHome = mode === null && !joinOnly
  const solNgnRate = useGetSolNgnRate(isHome && Boolean(walletAddress))

  useEffect(() => {
    let active = true
    const amount = Number(amountNaira)
    setIsQuoting(false)

    if (
      !joinedParty ||
      !payerWallet ||
      !onDevnet ||
      locked ||
      !/^\d+$/.test(amountNaira) ||
      !Number.isSafeInteger(amount) ||
      amount < 500
    ) {
      return () => {
        active = false
      }
    }

    const timeout = setTimeout(() => {
      setIsQuoting(true)
      setFeedback(null)
      void createPaymentQuote(joinedParty.code, {
        displayName: joinedParty.display_name,
        payerWallet,
        amountNgn: amount,
      })
        .then((quote) => {
          if (active) setPaymentQuote(quote)
        })
        .catch((error: unknown) => {
          if (active) {
            setFeedback({
              message: error instanceof Error ? error.message : 'Could not get a payment quote.',
              kind: 'error',
            })
          }
        })
        .finally(() => {
          if (active) setIsQuoting(false)
        })
    }, 700)

    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [amountNaira, joinedParty, locked, onDevnet, payerWallet])

  function handleBack() {
    if (joinOnly) {
      router.back()
      return
    }
    if (joinedParty) {
      leaveParty()
      return
    }
    setMode(null)
    setFeedback(null)
  }

  const screenTitle =
    mode === 'create' ? 'Celebrant' : mode === 'join' ? (joinedParty ? 'Spray a gift' : 'Join party') : 'Spray'

  return (
    <View style={{ backgroundColor: isHome ? SprayColors.dark : C.bg, flex: 1 }}>
      {isHome ? (
        <View
          style={{
            backgroundColor: SprayColors.dark,
            overflow: 'hidden',
            paddingHorizontal: 20,
            paddingBottom: 48,
            paddingTop: Math.max(16, insets.top + 10),
          }}
        >
          <View
            pointerEvents="none"
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 120,
              height: 240,
              opacity: 0.045,
              position: 'absolute',
              right: -85,
              top: -105,
              width: 240,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              borderColor: '#FFFFFF',
              borderRadius: 90,
              borderWidth: 1,
              height: 180,
              opacity: 0.07,
              position: 'absolute',
              right: 68,
              top: 76,
              width: 180,
            }}
          />
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 11 }}>
            <Image
              accessibilityLabel="Spray"
              resizeMode="cover"
              source={require('../../../assets/spray-icon.png')}
              style={{ borderColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, height: 46, width: 46 }}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: SprayColors.white, fontSize: 14, fontWeight: '800' }}>Spray wallet</Text>
              <Text style={{ color: '#C4D9CD', fontSize: 12 }}>
                {wallet.account ? shortAddress(wallet.account.address) : 'Connect a wallet'}
              </Text>
            </View>
            <Text
              style={{
                backgroundColor: '#1C704B',
                borderRadius: 20,
                color: '#E9F4EC',
                fontSize: 10,
                fontWeight: '800',
                letterSpacing: 0.8,
                overflow: 'hidden',
                paddingHorizontal: 10,
                paddingVertical: 6,
              }}
            >
              DEVNET
            </Text>
          </View>
          <View style={{ marginTop: 24 }}>
            {wallet.account ? (
              <WalletFeatureBalance
                account={wallet.account}
                cluster={devnet}
                rateNgnPerSol={solNgnRate.isError ? undefined : solNgnRate.data}
                variant="header"
              />
            ) : (
              <View style={{ gap: 5 }}>
                <Text style={{ color: '#D6E8DD', fontSize: 14, fontWeight: '700' }}>Your balance</Text>
                <Text style={{ color: SprayColors.white, fontSize: 20, fontWeight: '800' }}>
                  Connect a wallet to view SOL
                </Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        <ScreenHeader
          title={screenTitle}
          subtitle={wallet.account ? shortAddress(wallet.account.address) : 'Celebrate together. Make it rain.'}
          onBack={mode || joinOnly ? handleBack : undefined}
          right={
            <View
              style={{
                alignItems: 'center',
                backgroundColor: '#1C704B',
                borderRadius: 14,
                paddingHorizontal: 10,
                paddingVertical: 6,
              }}
            >
              <Text style={{ color: C.gold, fontSize: 11, fontWeight: '800' }}>DEVNET</Text>
            </View>
          }
        />
      )}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, marginTop: isHome ? -28 : 0 }}
        contentContainerStyle={{ flexGrow: isHome ? 1 : undefined, gap: 18, paddingBottom: isHome ? 0 : 28 }}
      >
        <View
          style={
            isHome
              ? {
                  backgroundColor: SprayColors.white,
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  flexGrow: 1,
                  gap: 22,
                  overflow: 'hidden',
                  paddingHorizontal: 20,
                  paddingBottom: 28,
                  paddingTop: 26,
                }
              : { gap: 16, paddingHorizontal: 18 }
          }
        >
          {isHome ? (
            <HomeContent
              connected={Boolean(wallet.account)}
              connect={wallet.connect}
              onCreate={() => setMode('create')}
              onJoin={() => setMode('join')}
              onOpenParty={() => setMode('create')}
              onShareParty={() => {
                if (party) void handleShareCode(party.code)
              }}
              party={party}
            />
          ) : !wallet.account ? (
            <Card>
              <Image
                resizeMode="contain"
                source={require('../../../assets/spray-logo.png')}
                style={{ alignSelf: 'center', borderRadius: 18, height: 210, width: 210 }}
              />
              <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800' }}>Welcome to Spray</Text>
              <Text style={{ color: C.mute, fontSize: 14, lineHeight: 20 }}>
                Connect your wallet to create a party or join the celebration.
              </Text>
              <WalletUiConnectButton connect={wallet.connect} size="lg">
                Connect Wallet
              </WalletUiConnectButton>
            </Card>
          ) : mode === 'create' ? (
            party ? (
              <>
                <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
                  <Text style={{ color: C.mute, fontSize: 14 }}>Guests scan this or type the party code</Text>
                  <PartyUiQrCode value={joinUrl} />
                  <Text selectable style={{ color: C.green, fontSize: 38, fontWeight: '900', letterSpacing: 7 }}>
                    {party.code}
                  </Text>
                  <Btn label="Share code" onPress={() => void handleShareCode(party.code)} quiet />
                  <Text style={{ color: C.mute, fontSize: 13 }}>
                    Gifts go to {shortAddress(party.celebrant_wallet)}
                  </Text>
                </Card>
                <PartyUiPartyScreen key={party.code} code={party.code} />
              </>
            ) : (
              <Card>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800' }}>Start your party</Text>
                <Text style={{ color: C.mute, fontSize: 14, lineHeight: 20 }}>
                  Wallet {shortAddress(wallet.account.address)}
                </Text>
                <Btn
                  disabled={isCreating || isPartyLoading}
                  label={isPartyLoading ? 'Loading…' : isCreating ? 'Creating…' : 'Create party'}
                  onPress={() => void handleCreateParty()}
                />
              </Card>
            )
          ) : !joinedParty ? (
            <Card>
              <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800' }}>Join a party</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleOpenQrScanner()}
                style={{
                  alignItems: 'center',
                  backgroundColor: '#E8F1EB',
                  borderRadius: 16,
                  flexDirection: 'row',
                  gap: 8,
                  justifyContent: 'center',
                  minHeight: 48,
                }}
              >
                <Ionicons color={C.green} name="scan-outline" size={20} />
                <Text style={{ color: C.green, fontSize: 15, fontWeight: '800' }}>Scan QR</Text>
              </Pressable>
              <Input
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={6}
                onChangeText={setPartyCode}
                placeholder="Party code"
                value={partyCode}
              />
              <Input
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={40}
                onChangeText={setDisplayName}
                placeholder="Your name"
                value={displayName}
              />
              <Btn
                disabled={isJoining}
                label={isJoining ? 'Joining…' : 'Join party'}
                onPress={() => void handleJoinParty()}
              />
            </Card>
          ) : (
            <>
              <Card>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
                  To: {shortAddress(joinedParty.celebrant_wallet)}
                </Text>
                <Text style={{ color: C.mute, fontSize: 13, textAlign: 'center' }}>Party {joinedParty.code}</Text>
                {!locked ? (
                  <>
                    <Text style={{ color: C.mute, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
                      Choose or enter an amount
                    </Text>
                    <Input
                      accessibilityLabel="Amount in naira"
                      keyboardType="number-pad"
                      maxLength={16}
                      onChangeText={(value) => {
                        setAmountNaira(value)
                        setPaymentQuote(null)
                      }}
                      placeholder="₦ 0"
                      style={{ fontSize: 34, fontWeight: '900', minHeight: 84, textAlign: 'center' }}
                      value={amountNaira}
                    />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {[1000, 5000, 10000].map((value) => (
                        <View key={value} style={{ flex: 1 }}>
                          <Btn
                            quiet
                            label={`₦${value.toLocaleString('en-NG')}`}
                            onPress={() => {
                              setAmountNaira(String(value))
                              setPaymentQuote(null)
                            }}
                          />
                        </View>
                      ))}
                    </View>
                    <Text
                      style={{
                        color: amountNaira && Number(amountNaira) < 500 ? '#A12A25' : C.mute,
                        fontSize: 12,
                        textAlign: 'center',
                      }}
                    >
                      Minimum spray is ₦500.
                    </Text>
                  </>
                ) : null}
              </Card>

              {paymentQuote ? (
                <Card>
                  <Text style={{ color: C.mute, fontSize: 13, fontWeight: '700' }}>Payment summary</Text>
                  <Text style={{ color: C.green, fontSize: 28, fontWeight: '900' }}>
                    ₦{paymentQuote.amount_ngn.toLocaleString('en-NG')}
                  </Text>
                  <Text style={{ color: C.ink, fontSize: 14 }}>
                    {Number(paymentQuote.sol_amount).toFixed(4)} SOL at ₦
                    {Number(paymentQuote.rate_ngn_per_sol).toLocaleString('en-NG')} per SOL
                  </Text>
                  {!locked ? (
                    <PrimaryButton
                      disabled={isSendingPayment || !onDevnet || paymentQuote.payer_wallet !== wallet.account.address}
                      label={
                        isSendingPayment
                          ? 'Waiting for wallet…'
                          : `Pay ${Number(paymentQuote.sol_amount).toFixed(4)} SOL`
                      }
                      onPress={() => void handleSendPayment()}
                    />
                  ) : null}
                </Card>
              ) : null}

              {!locked && !paymentQuote && isQuoting ? (
                <Text style={{ color: C.mute, textAlign: 'center' }}>Getting live rate…</Text>
              ) : null}
              {pendingSignature && paymentStatus !== 'confirmed' ? (
                <PrimaryButton
                  disabled={isCheckingPayment}
                  label={isCheckingPayment ? 'Checking…' : 'Check payment again'}
                  onPress={() => void handleCheckPayment(pendingSignature)}
                  variant="soft"
                />
              ) : null}
              {!onDevnet ? (
                <Text style={{ color: '#A12A25', textAlign: 'center' }}>Choose Devnet in Settings to pay.</Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 24, justifyContent: 'center' }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setWatchingCode((current) => (current ? null : joinedParty.code))}
                  style={{ paddingVertical: 8 }}
                >
                  <Text style={{ color: C.green, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' }}>
                    {watchingCode === joinedParty.code ? 'Hide party screen' : 'Watch party screen'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={leaveParty} style={{ paddingVertical: 8 }}>
                  <Text style={{ color: C.green, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' }}>
                    Leave party
                  </Text>
                </Pressable>
              </View>
              {watchingCode === joinedParty.code ? (
                <PartyUiPartyScreen key={joinedParty.code} code={joinedParty.code} />
              ) : null}
            </>
          )}

          {feedback ? (
            <Text style={{ color: feedback.kind === 'error' ? '#A12A25' : C.green, textAlign: 'center' }}>
              {feedback.message}
            </Text>
          ) : null}
          {!isHome ? (
            <Text style={{ color: C.mute, fontSize: 11, textAlign: 'center' }}>
              {(watchingCode && joinedParty?.code === watchingCode) || (mode === 'create' && party)
                ? 'Solana devnet'
                : 'Solana devnet · Market data by CoinGecko'}
            </Text>
          ) : null}
        </View>
      </ScrollView>
      {paymentStatus === 'confirmed' && paymentQuote && !sprayModalDismissed ? (
        <PartyUiSprayAnimation
          amountNgn={paymentQuote.amount_ngn}
          key={`${partyJoinSession}:${pendingSignature ?? paymentQuote.quote_id}`}
          onDone={() => setSprayModalDismissed(true)}
          onSprayAgain={sprayAgain}
        />
      ) : null}
      {isQrScannerOpen ? (
        <Modal animationType="slide" onRequestClose={() => setIsQrScannerOpen(false)} statusBarTranslucent visible>
          <View style={{ backgroundColor: '#000000', flex: 1 }}>
            <CameraView
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleQrScan}
              style={{ flex: 1 }}
            />
            <View
              pointerEvents="box-none"
              style={{
                bottom: 0,
                justifyContent: 'space-between',
                left: 0,
                paddingBottom: 36,
                paddingHorizontal: 24,
                paddingTop: Math.max(insets.top, 24),
                position: 'absolute',
                right: 0,
                top: 0,
              }}
            >
              <Pressable
                accessibilityLabel="Close QR scanner"
                accessibilityRole="button"
                onPress={() => setIsQrScannerOpen(false)}
                style={{
                  alignItems: 'center',
                  alignSelf: 'flex-end',
                  backgroundColor: 'rgba(0, 0, 0, 0.5)',
                  borderRadius: 22,
                  height: 44,
                  justifyContent: 'center',
                  width: 44,
                }}
              >
                <Ionicons color={SprayColors.white} name="close" size={26} />
              </Pressable>
              <View style={{ alignItems: 'center', gap: 16 }}>
                <View
                  pointerEvents="none"
                  style={{
                    borderColor: SprayColors.white,
                    borderRadius: 24,
                    borderWidth: 3,
                    height: 250,
                    width: 250,
                  }}
                />
                <Text style={{ color: SprayColors.white, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>
                  Align the party QR code within the frame
                </Text>
              </View>
              <View />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  )
}
