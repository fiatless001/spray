import { createSolanaDevnet, useMobileWallet } from '@wallet-ui/react-native-kit'
import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import { createMMKV } from 'react-native-mmkv'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  useWindowDimensions,
  type ViewInstance,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { PartyUiPartyScreen } from '@/features/party/ui/party-ui-party-screen'
import { PartyUiRecentActivity } from '@/features/party/ui/party-ui-recent-activity'
import { hasSeenHowItWorks, markHowItWorksSeen, PartyUiHowItWorks } from '@/features/party/ui/party-ui-how-it-works'
import { PartyUiQrCode } from '@/features/party/ui/party-ui-qr-code'
import {
  confirmPayment,
  createPaymentQuote,
  createParty,
  endParty,
  getLatestParty,
  getParty,
  getPartyLeaderboard,
  joinParty,
  MINIMUM_SPRAY_AMOUNT_NGN,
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
import { useGetBalance } from '@/features/wallet/data-access/use-get-balance'
import { LAMPORTS_PER_SOL, WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'

const C = {
  bg: SprayColors.background,
  ink: SprayColors.text,
  mute: SprayColors.muted,
  green: SprayColors.green,
  gold: SprayColors.gold,
}

const SPRAY_FEE_BUFFER_LAMPORTS = 10_000_000n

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

const partySessionStorage = createMMKV({ id: 'party-session' })
const SAVED_JOINED_PARTY_KEY = 'saved-joined-party'

interface SavedJoinedParty {
  walletAddress: string
  party: JoinedParty
}

function readSavedJoinedParty(): SavedJoinedParty | null {
  const saved = partySessionStorage.getString(SAVED_JOINED_PARTY_KEY)
  if (!saved) return null

  try {
    const parsed: unknown = JSON.parse(saved)
    if (
      parsed &&
      typeof parsed === 'object' &&
      'walletAddress' in parsed &&
      typeof parsed.walletAddress === 'string' &&
      'party' in parsed &&
      parsed.party &&
      typeof parsed.party === 'object' &&
      'code' in parsed.party &&
      typeof parsed.party.code === 'string' &&
      'celebrant_wallet' in parsed.party &&
      typeof parsed.party.celebrant_wallet === 'string' &&
      'created_at' in parsed.party &&
      typeof parsed.party.created_at === 'string' &&
      'display_name' in parsed.party &&
      typeof parsed.party.display_name === 'string' &&
      'joined_at' in parsed.party &&
      typeof parsed.party.joined_at === 'string'
    ) {
      return { walletAddress: parsed.walletAddress, party: parsed.party as JoinedParty }
    }
  } catch (error) {
    console.warn('Could not read the saved joined party:', error)
  }

  partySessionStorage.remove(SAVED_JOINED_PARTY_KEY)
  return null
}

function partyCodeFromQr(data: string) {
  const match = data.trim().match(/(?:^|\/)join\/([^/?#]+)/i)
  const code = match?.[1]?.toUpperCase()
  return code && /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/.test(code) ? code : null
}

function HomeContent({
  connected,
  connect,
  walletAddress,
  onViewAllActivity,
  onCreate,
  onJoin,
  party,
  onShareParty,
  onOpenParty,
  partyRole,
  recentActivityLimit,
  compact,
}: {
  connected: boolean
  connect: () => Promise<unknown>
  walletAddress: string | null
  onViewAllActivity: () => void
  onCreate: () => void
  onJoin: () => void
  party: Party | JoinedParty | null
  onShareParty: () => void
  onOpenParty: () => void
  partyRole: 'Hosting' | 'Joined' | null
  recentActivityLimit: number
  compact: boolean
}) {
  return (
    <View style={{ flex: 1, gap: compact ? 10 : 12 }}>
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
        <View
          style={{
            backgroundColor: SprayColors.dark,
            borderRadius: 22,
            flex: 1,
            height: compact ? 148 : 176,
            overflow: 'hidden',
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
          <Pressable
            accessibilityRole="button"
            onPress={partyRole === 'Hosting' ? onOpenParty : onCreate}
            style={{
              flex: 1,
              justifyContent: 'space-between',
              padding: compact ? 14 : 18,
            }}
          >
            <Ionicons color={C.gold} name="sparkles-outline" size={28} />
            <View style={{ gap: 5 }}>
              {partyRole === 'Hosting' ? (
                <Text
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: '#1C704B',
                    borderRadius: 10,
                    color: '#E9F4EC',
                    fontSize: 10,
                    fontWeight: '800',
                    overflow: 'hidden',
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                  }}
                >
                  Live
                </Text>
              ) : null}
              <Text
                style={{
                  color: SprayColors.white,
                  fontSize: partyRole === 'Hosting' ? 13 : 18,
                  fontWeight: '900',
                  lineHeight: partyRole === 'Hosting' ? 16 : undefined,
                }}
              >
                {partyRole === 'Hosting' ? "You're hosting" : 'Host a party'}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: '#D6E8DD',
                  fontSize: partyRole === 'Hosting' ? 19 : 12,
                  fontWeight: partyRole === 'Hosting' ? '900' : '400',
                  lineHeight: partyRole === 'Hosting' ? 23 : 17,
                }}
              >
                {partyRole === 'Hosting' && party ? party.party_name || party.code : 'Create a celebration'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Ionicons color="#D6E8DD" name="arrow-forward" size={18} />
            </View>
          </Pressable>
          {partyRole === 'Hosting' ? (
            <Pressable
              accessibilityLabel="Share party"
              accessibilityRole="button"
              onPress={onShareParty}
              style={{
                alignItems: 'center',
                backgroundColor: '#1C704B',
                borderRadius: 18,
                height: 36,
                justifyContent: 'center',
                position: 'absolute',
                right: 12,
                top: 12,
                width: 36,
                zIndex: 1,
              }}
            >
              <Ionicons color={SprayColors.white} name="share-outline" size={17} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={partyRole === 'Joined' ? onOpenParty : onJoin}
          style={{
            backgroundColor: '#F6E3A1',
            borderRadius: 22,
            flex: 1,
            height: compact ? 148 : 176,
            justifyContent: 'space-between',
            overflow: 'hidden',
            padding: compact ? 14 : 18,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              backgroundColor: SprayColors.green,
              borderRadius: 22,
              height: 44,
              justifyContent: 'center',
              width: 44,
            }}
          >
            <Ionicons color={SprayColors.white} name="people-outline" size={24} />
          </View>
          <View style={{ gap: 5 }}>
            <Text style={{ color: SprayColors.dark, fontSize: 18, fontWeight: '900' }}>
              {partyRole === 'Joined' ? "You're at" : 'Join a party'}
            </Text>
            <Text numberOfLines={1} style={{ color: SprayColors.dark, fontSize: 12, lineHeight: 17 }}>
              {partyRole === 'Joined' && party ? party.party_name || party.code : 'Enter a party code'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Ionicons color={SprayColors.dark} name="arrow-forward" size={18} />
          </View>
        </Pressable>
      </View>
      <PartyUiRecentActivity
        compact={compact}
        limit={recentActivityLimit}
        onViewAll={onViewAllActivity}
        walletAddress={walletAddress}
      />
      <Text style={{ color: C.mute, fontSize: 11, paddingBottom: 4, textAlign: 'center' }}>
        Market data by CoinGecko
      </Text>
    </View>
  )
}

export function PartyFeatureEntry({ initialCode, joinOnly = false }: { initialCode?: string; joinOnly?: boolean }) {
  const wallet = useMobileWallet()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { height: windowHeight } = useWindowDimensions()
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
  const [guestRank, setGuestRank] = useState<{ rank: number | null; totalNaira: number } | null>(null)
  const [guestRankError, setGuestRankError] = useState<string | null>(null)
  const [savedJoinedParty, setSavedJoinedParty] = useState<SavedJoinedParty | null>(() => readSavedJoinedParty())
  const [partyCode, setPartyCode] = useState(initialCode ?? '')
  const [displayName, setDisplayName] = useState('')
  const [hostName, setHostName] = useState('')
  const [partyName, setPartyName] = useState('')
  const [amountNaira, setAmountNaira] = useState('')
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null)
  const [pendingSignature, setPendingSignature] = useState<string | null>(null)
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'confirmed' | null>(null)
  const [sprayModalDismissed, setSprayModalDismissed] = useState(false)
  const [partyJoinSession, setPartyJoinSession] = useState(0)
  const [feedback, setFeedback] = useState<{ message: string; kind: 'error' | 'success' } | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isEnding, setIsEnding] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [isQuoting, setIsQuoting] = useState(false)
  const [isSendingPayment, setIsSendingPayment] = useState(false)
  const [isCheckingPayment, setIsCheckingPayment] = useState(false)
  const [isAddressCopied, setIsAddressCopied] = useState(false)
  const [isHowItWorksVisible, setIsHowItWorksVisible] = useState(false)
  const checkedWalletAddresses = useRef(new Set<string>())
  const howItWorksButtonRef = useRef<ViewInstance | null>(null)
  const copiedAddressTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const walletAddress = wallet.account?.address
  const [mode, setMode] = useState<'create' | 'join' | null>(initialCode || joinOnly ? 'join' : null)
  const compactHome = windowHeight < 700
  const recentActivityLimit = compactHome ? 2 : 3

  useEffect(() => {
    void retryPendingPayments()
  }, [])

  useEffect(
    () => () => {
      if (copiedAddressTimeout.current) clearTimeout(copiedAddressTimeout.current)
    },
    [],
  )

  useEffect(() => {
    let active = true

    if (!walletAddress) return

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
  }, [walletAddress])

  const party = walletAddress && hostedPartyState?.walletAddress === walletAddress ? hostedPartyState.party : null
  const guestParty = walletAddress && savedJoinedParty?.walletAddress === walletAddress ? savedJoinedParty.party : null
  const guestPartyCode = guestParty?.code
  const isPartyLoading = Boolean(walletAddress && !joinOnly && hostedPartyState?.walletAddress !== walletAddress)
  const isJoiningOwnParty = party?.code === partyCode.trim().toUpperCase()
  const joinUrl = useMemo(() => (party ? Linking.createURL(`/join/${party.code}`) : ''), [party])

  async function handleCreateParty() {
    if (!walletAddress || isCreating) return

    const normalizedHostName = hostName.trim()
    const normalizedPartyName = partyName.trim()
    if (!normalizedHostName || !normalizedPartyName) {
      setFeedback({ message: 'Enter your name and a party name.', kind: 'error' })
      return
    }

    setIsCreating(true)
    setFeedback(null)
    try {
      const createdParty = await createParty(walletAddress, normalizedHostName, normalizedPartyName)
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

  async function confirmEndParty() {
    if (!party || !walletAddress || isEnding) return

    setIsEnding(true)
    setFeedback(null)
    try {
      await endParty(party.code, walletAddress)
      setHostedPartyState({ walletAddress, party: null })
      setWatchingCode(null)
      setMode(null)
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not end the party.',
        kind: 'error',
      })
    } finally {
      setIsEnding(false)
    }
  }

  function handleEndParty() {
    Alert.alert('End party?', 'Guests will no longer be able to join or spray at this party.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End party', style: 'destructive', onPress: () => void confirmEndParty() },
    ])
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

  async function handleShareTv(code: string) {
    const url = `https://spray-kxxs.onrender.com/tv/${code}`
    try {
      await Share.share({ message: url, title: 'Show party on TV', url })
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not share the TV link.',
        kind: 'error',
      })
    }
  }

  async function handleCopyTvLink(code: string) {
    try {
      await Clipboard.setStringAsync(`https://spray-kxxs.onrender.com/tv/${code}`)
      setFeedback({ message: 'TV link copied.', kind: 'success' })
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not copy the TV link.',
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
    const joiningWalletAddress = wallet.account?.address
    if (party?.code === normalizedCode) {
      setFeedback({ message: "You're the host of this party", kind: 'error' })
      return
    }
    if (!joiningWalletAddress) {
      setFeedback({ message: 'Connect a wallet before joining a party.', kind: 'error' })
      return
    }
    if (!normalizedCode || !normalizedName || isJoining) {
      setFeedback({ message: 'Enter the party code and your display name.', kind: 'error' })
      return
    }

    setIsJoining(true)
    setFeedback(null)
    try {
      const result = await joinParty(normalizedCode, normalizedName, joiningWalletAddress)
      const saved = { walletAddress: joiningWalletAddress, party: result }
      partySessionStorage.set(SAVED_JOINED_PARTY_KEY, JSON.stringify(saved))
      setSavedJoinedParty(saved)
      setPaymentQuote(null)
      setPendingSignature(null)
      setPaymentStatus(null)
      setPartyJoinSession((current) => current + 1)
      setJoinedParty(result)
      setGuestRank(null)
      setGuestRankError(null)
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

  const joinedPartyCode = joinedParty?.code
  const loadGuestRank = useCallback(
    () =>
      joinedPartyCode && walletAddress ? getPartyLeaderboard(joinedPartyCode, walletAddress) : Promise.resolve(null),
    [joinedPartyCode, walletAddress],
  )
  const updateGuestRank = useCallback((result: NonNullable<Awaited<ReturnType<typeof loadGuestRank>>>) => {
    setGuestRank({ rank: result.wallet_rank, totalNaira: result.wallet_total_naira ?? 0 })
    setGuestRankError(null)
  }, [])
  const refreshGuestRank = useCallback(async () => {
    try {
      const result = await loadGuestRank()
      if (result) updateGuestRank(result)
    } catch (error) {
      setGuestRankError(error instanceof Error ? error.message : 'Could not load your leaderboard rank.')
    }
  }, [loadGuestRank, updateGuestRank])

  useEffect(() => {
    if (!joinedPartyCode || !walletAddress) return
    let active = true
    void loadGuestRank()
      .then((result) => {
        if (active && result) updateGuestRank(result)
      })
      .catch((error: unknown) => {
        if (active) setGuestRankError(error instanceof Error ? error.message : 'Could not load your leaderboard rank.')
      })

    return () => {
      active = false
    }
  }, [joinedPartyCode, loadGuestRank, updateGuestRank, walletAddress])

  async function handleCheckPayment(signature: string) {
    if (!paymentQuote || isCheckingPayment) return

    setIsCheckingPayment(true)
    setFeedback(null)
    try {
      const confirmation = await confirmPayment(paymentQuote.quote_id, signature)
      if (confirmation.status === 'confirmed') {
        setPaymentStatus('confirmed')
        setSprayModalDismissed(false)
        await refreshGuestRank()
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
    setIsQuoting(false)
    setAmountNaira('')
    setFeedback(null)
    setPartyJoinSession((current) => current + 1)
  }

  const leaveParty = useCallback(
    (message?: string) => {
      partySessionStorage.remove(SAVED_JOINED_PARTY_KEY)
      setSavedJoinedParty(null)
      setJoinedParty(null)
      setWatchingCode(null)
      setPartyCode('')
      setDisplayName('')
      setAmountNaira('')
      setPaymentQuote(null)
      setPendingSignature(null)
      setPaymentStatus(null)
      setFeedback(message ? { message, kind: 'success' } : null)
      setPartyJoinSession((current) => current + 1)
      if (joinOnly) router.replace('/')
      else setMode(null)
    },
    [joinOnly, router],
  )

  useEffect(() => {
    if (!guestPartyCode) return

    const code = guestPartyCode
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    async function checkPartyStatus() {
      try {
        const latestParty = await getParty(code)
        if (!active) return
        if (latestParty.ended_at) {
          leaveParty('This party has ended')
          return
        }
      } catch (error) {
        if (active) {
          setFeedback({
            message: error instanceof Error ? error.message : 'Could not check the party status.',
            kind: 'error',
          })
        }
      }

      if (active) timer = setTimeout(() => void checkPartyStatus(), 3000)
    }

    void checkPartyStatus()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [guestPartyCode, leaveParty])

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

  async function copyWalletAddress() {
    if (!walletAddress) return
    try {
      await Clipboard.setStringAsync(walletAddress)
      setIsAddressCopied(true)
      if (copiedAddressTimeout.current) clearTimeout(copiedAddressTimeout.current)
      copiedAddressTimeout.current = setTimeout(() => setIsAddressCopied(false), 2000)
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not copy the wallet address.',
        kind: 'error',
      })
    }
  }

  const locked = Boolean(pendingSignature) || paymentStatus === 'confirmed'
  const onDevnet = cluster.id === 'solana:devnet'
  const payerWallet = wallet.account?.address
  const isHome = mode === null && !joinOnly

  useEffect(() => {
    if (!isHome || !walletAddress || checkedWalletAddresses.current.has(walletAddress)) return

    let active = true

    void hasSeenHowItWorks(walletAddress)
      .then((hasSeen) => {
        if (active) {
          checkedWalletAddresses.current.add(walletAddress)
          if (!hasSeen) setIsHowItWorksVisible(true)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          checkedWalletAddresses.current.add(walletAddress)
          setIsHowItWorksVisible(true)
          Alert.alert(
            'Could not load guide status',
            error instanceof Error ? error.message : 'The how-it-works guide will still be shown.',
          )
        }
      })

    return () => {
      active = false
    }
  }, [isHome, walletAddress])

  function dismissHowItWorks() {
    setIsHowItWorksVisible(false)
    if (!walletAddress) return

    void markHowItWorksSeen(walletAddress).catch((error: unknown) => {
      Alert.alert(
        'Could not save guide status',
        error instanceof Error ? error.message : 'The guide may appear again next time.',
      )
    })
  }

  const solNgnRate = useGetSolNgnRate((isHome && Boolean(walletAddress)) || Boolean(joinedParty))
  const guestBalance = useGetBalance(joinedParty ? walletAddress : undefined, devnet)
  const rateForBalance = solNgnRate.isError ? undefined : solNgnRate.data
  const minimumSprayLamportsValue =
    rateForBalance !== undefined && Number.isFinite(rateForBalance) && rateForBalance > 0
      ? Math.ceil((MINIMUM_SPRAY_AMOUNT_NGN / rateForBalance) * Number(LAMPORTS_PER_SOL))
      : Number.NaN
  const minimumSprayLamports = Number.isSafeInteger(minimumSprayLamportsValue)
    ? BigInt(minimumSprayLamportsValue) + SPRAY_FEE_BUFFER_LAMPORTS
    : undefined
  const balanceLamports = guestBalance.data?.value
  const hasFundingData = balanceLamports !== undefined && minimumSprayLamports !== undefined
  const canSpray =
    balanceLamports !== undefined && minimumSprayLamports !== undefined && balanceLamports >= minimumSprayLamports
  const isUnderfunded = hasFundingData && !canSpray
  const isFundingCheckError = !hasFundingData && (guestBalance.isError || solNgnRate.isError)
  const activeParty = party ?? guestParty
  const partyRole = party ? 'Hosting' : guestParty ? 'Joined' : null
  const quoteAmount = Number(amountNaira)
  const canRequestQuote = Boolean(
    joinedParty &&
    payerWallet &&
    onDevnet &&
    !locked &&
    canSpray &&
    /^\d+$/.test(amountNaira) &&
    Number.isSafeInteger(quoteAmount) &&
    quoteAmount >= MINIMUM_SPRAY_AMOUNT_NGN,
  )

  useEffect(() => {
    let active = true

    if (!canRequestQuote || !joinedParty || !payerWallet) {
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
        amountNgn: quoteAmount,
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
  }, [canRequestQuote, joinedParty, payerWallet, quoteAmount])

  function handleBack() {
    if (joinOnly) {
      router.back()
      return
    }
    if (joinedParty) {
      setMode(null)
      setFeedback(null)
      return
    }
    setMode(null)
    setFeedback(null)
  }

  const screenTitle =
    mode === 'create' ? 'Celebrant' : mode === 'join' ? (joinedParty ? 'Spray a gift' : 'Join party') : 'Spray'
  const homeHeader = isHome ? (
    <View
      style={{
        backgroundColor: SprayColors.dark,
        overflow: 'hidden',
        paddingHorizontal: 20,
        paddingBottom: compactHome ? 14 : 20,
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
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <Text style={{ color: '#C4D9CD', fontSize: 12 }}>
              {wallet.account ? shortAddress(wallet.account.address) : 'Connect a wallet'}
            </Text>
            {wallet.account ? (
              <>
                <Pressable
                  accessibilityLabel="Copy wallet address"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => void copyWalletAddress()}
                >
                  <Ionicons color="#D6E8DD" name="copy-outline" size={15} />
                </Pressable>
                {isAddressCopied ? (
                  <Text style={{ color: SprayColors.gold, fontSize: 11, fontWeight: '700' }}>Copied</Text>
                ) : null}
              </>
            ) : null}
          </View>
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
        <View collapsable={false} ref={howItWorksButtonRef}>
          <Pressable
            accessibilityLabel="How it works"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setIsHowItWorksVisible(true)}
            style={{
              alignItems: 'center',
              backgroundColor: '#1C704B',
              borderColor: '#4B8669',
              borderRadius: 18,
              borderWidth: 1,
              height: 36,
              justifyContent: 'center',
              width: 36,
            }}
          >
            <Ionicons color={SprayColors.white} name="help" size={20} />
          </Pressable>
        </View>
      </View>
      <View style={{ marginTop: compactHome ? 14 : 24 }}>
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
  ) : null

  return (
    <View style={{ backgroundColor: C.bg, flex: 1 }}>
      {!isHome ? (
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
      ) : null}

      <ScrollView
        alwaysBounceVertical={!isHome}
        bounces={!isHome}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!isHome}
        showsVerticalScrollIndicator={!isHome}
        style={{ backgroundColor: C.bg, flex: 1 }}
        contentContainerStyle={{
          backgroundColor: C.bg,
          flexGrow: 1,
          gap: 18,
          paddingBottom: isHome ? 0 : 28,
        }}
        overScrollMode={isHome ? 'never' : 'always'}
      >
        {isHome ? (
          <View
            pointerEvents="none"
            style={{
              backgroundColor: SprayColors.dark,
              height: 300,
              left: 0,
              position: 'absolute',
              right: 0,
              top: -300,
            }}
          />
        ) : null}
        {homeHeader}
        <View
          style={
            isHome
              ? {
                  backgroundColor: SprayColors.background,
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  flex: 1,
                  gap: compactHome ? 10 : 12,
                  overflow: 'hidden',
                  paddingHorizontal: 20,
                  paddingBottom: compactHome ? 6 : 10,
                  paddingTop: compactHome ? 16 : 26,
                }
              : { gap: 16, paddingHorizontal: 18 }
          }
        >
          {isHome ? (
            <HomeContent
              connected={Boolean(wallet.account)}
              connect={wallet.connect}
              onViewAllActivity={() => router.navigate('/activity')}
              walletAddress={wallet.account?.address ?? null}
              onCreate={() => setMode('create')}
              onJoin={() => {
                setJoinedParty(null)
                setMode('join')
              }}
              onOpenParty={() => {
                if (party) {
                  setMode('create')
                } else if (guestParty) {
                  setJoinedParty(guestParty)
                  setPartyCode(guestParty.code)
                  setDisplayName(guestParty.display_name)
                  setMode('join')
                } else {
                  setMode('create')
                }
              }}
              onShareParty={() => {
                if (activeParty) void handleShareCode(activeParty.code)
              }}
              party={activeParty}
              partyRole={partyRole}
              recentActivityLimit={recentActivityLimit}
              compact={compactHome}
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
                  <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
                    <View style={{ flex: 1 }}>
                      <Btn label="Show on TV" onPress={() => void handleShareTv(party.code)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Btn label="Copy TV link" onPress={() => void handleCopyTvLink(party.code)} quiet />
                    </View>
                  </View>
                  <Text style={{ color: C.mute, fontSize: 13 }}>
                    Gifts go to {shortAddress(party.celebrant_wallet)}
                  </Text>
                </Card>
                <Btn
                  label={watchingCode === party.code ? 'Hide party screen' : 'Watch party screen'}
                  onPress={() => setWatchingCode((current) => (current === party.code ? null : party.code))}
                  quiet={watchingCode !== party.code}
                />
                <Btn disabled={isEnding} label={isEnding ? 'Ending…' : 'End party'} onPress={handleEndParty} quiet />
                {watchingCode === party.code ? <PartyUiPartyScreen key={party.code} code={party.code} /> : null}
              </>
            ) : (
              <Card>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800' }}>Start your party</Text>
                <Text style={{ color: C.mute, fontSize: 14, lineHeight: 20 }}>
                  Wallet {shortAddress(wallet.account.address)}
                </Text>
                <Input
                  autoCapitalize="words"
                  autoCorrect={false}
                  maxLength={40}
                  onChangeText={setHostName}
                  placeholder="Your name"
                  value={hostName}
                />
                <Input
                  autoCapitalize="words"
                  autoCorrect={false}
                  maxLength={40}
                  onChangeText={setPartyName}
                  placeholder="Party name"
                  value={partyName}
                />
                <Btn
                  disabled={isCreating || isPartyLoading || !hostName.trim() || !partyName.trim()}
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
                disabled={isJoining || isJoiningOwnParty}
                label={isJoining ? 'Joining…' : 'Join party'}
                onPress={() => void handleJoinParty()}
              />
              {isJoiningOwnParty ? (
                <Text style={{ color: '#A12A25', fontSize: 13, textAlign: 'center' }}>
                  {"You're the host of this party"}
                </Text>
              ) : null}
            </Card>
          ) : (
            <>
              {!locked && !canSpray ? (
                <Card style={{ alignItems: 'center', backgroundColor: '#FFF8E5', borderColor: '#F0D88F' }}>
                  <Text style={{ color: C.ink, fontSize: 15, fontWeight: '800', textAlign: 'center' }}>
                    {isFundingCheckError
                      ? 'Unable to check your wallet balance'
                      : isUnderfunded
                        ? 'Fund your wallet to spray'
                        : 'Checking your wallet balance...'}
                  </Text>
                  {isUnderfunded ? (
                    <Text style={{ color: C.mute, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
                      Your wallet needs enough SOL to send at least ₦{MINIMUM_SPRAY_AMOUNT_NGN.toLocaleString('en-NG')}{' '}
                      plus network fees.
                    </Text>
                  ) : isFundingCheckError ? (
                    <Text style={{ color: '#A12A25', fontSize: 13, textAlign: 'center' }}>
                      {guestBalance.isError ? 'Could not load your SOL balance.' : 'Could not load the SOL/NGN rate.'}
                    </Text>
                  ) : null}
                  <PrimaryButton
                    icon="copy-outline"
                    label={isAddressCopied ? 'Copied' : 'Copy wallet address'}
                    onPress={() => void copyWalletAddress()}
                    variant="soft"
                  />
                  <PrimaryButton
                    disabled={guestBalance.isFetching || solNgnRate.isFetching}
                    icon="refresh-outline"
                    label={guestBalance.isFetching || solNgnRate.isFetching ? 'Refreshing...' : 'Refresh balance'}
                    onPress={() => void Promise.all([guestBalance.refetch(), solNgnRate.refetch()])}
                    variant="soft"
                  />
                </Card>
              ) : null}
              <Card>
                <Text style={{ color: C.ink, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
                  Spraying {joinedParty.host_name || joinedParty.code}
                </Text>
                <Text style={{ color: C.mute, fontSize: 13, textAlign: 'center' }}>Party {joinedParty.code}</Text>
                <View
                  style={{
                    alignSelf: 'center',
                    backgroundColor: '#E8F1EB',
                    borderRadius: 20,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                  }}
                >
                  <Text style={{ color: C.green, fontSize: 12, fontWeight: '800' }}>
                    {guestRank
                      ? guestRank.rank
                        ? `You're #${guestRank.rank} · ₦${guestRank.totalNaira.toLocaleString('en-NG')}`
                        : `You're not ranked · ₦${guestRank.totalNaira.toLocaleString('en-NG')}`
                      : 'Loading your rank…'}
                  </Text>
                </View>
                {guestRankError ? (
                  <Text style={{ color: '#A12A25', fontSize: 12, textAlign: 'center' }}>{guestRankError}</Text>
                ) : null}
                {!locked && canSpray ? (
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
                        setIsQuoting(false)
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
                              setIsQuoting(false)
                            }}
                          />
                        </View>
                      ))}
                    </View>
                    <Text
                      style={{
                        color: amountNaira && Number(amountNaira) < MINIMUM_SPRAY_AMOUNT_NGN ? '#A12A25' : C.mute,
                        fontSize: 12,
                        textAlign: 'center',
                      }}
                    >
                      Minimum spray is ₦{MINIMUM_SPRAY_AMOUNT_NGN.toLocaleString('en-NG')}.
                    </Text>
                  </>
                ) : null}
              </Card>

              <PartyUiPartyScreen key={joinedParty.code} code={joinedParty.code} />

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
                      disabled={
                        !canSpray ||
                        isSendingPayment ||
                        !onDevnet ||
                        paymentQuote.payer_wallet !== wallet.account.address
                      }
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

              {!locked && !paymentQuote && canRequestQuote && isQuoting ? (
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
              <Btn label="Leave party" onPress={() => leaveParty()} quiet />
            </>
          )}

          {feedback ? (
            <Text style={{ color: feedback.kind === 'error' ? '#A12A25' : C.green, textAlign: 'center' }}>
              {feedback.message}
            </Text>
          ) : null}
          {!isHome ? (
            <Text style={{ color: C.mute, fontSize: 11, textAlign: 'center' }}>
              {mode === 'create' && party && watchingCode === party.code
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
      <PartyUiHowItWorks onDismiss={dismissHowItWorks} targetRef={howItWorksButtonRef} visible={isHowItWorksVisible} />
    </View>
  )
}
