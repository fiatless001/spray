import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Linking from 'expo-linking'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'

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
import { PartyUiSprayAnimation } from '@/features/party/ui/party-ui-spray-animation'
import { executePartyPayment } from '@/features/party/util/execute-party-payment'
import { retryPendingPayments, savePendingPayment } from '@/features/party/util/pending-payment'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

const C = { bg: '#F5F7F4', ink: '#10231A', mute: '#66756C', green: '#0F5C3A', gold: '#F2C14E', line: '#E1E8E2' }
const card = { backgroundColor: '#FFFFFF', borderColor: C.line, borderRadius: 20, borderWidth: 1, gap: 12, padding: 18 }
const input = { borderColor: C.line, borderRadius: 14, borderWidth: 1, color: C.ink, fontSize: 16, padding: 14 }
const h = { color: C.ink, fontSize: 22, fontWeight: '800' as const }
const sub = { color: C.mute, fontSize: 14, lineHeight: 20 }

function Btn({ label, onPress, disabled, quiet }: { label: string; onPress: () => void; disabled?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ alignItems: 'center', backgroundColor: quiet ? '#E8F0EA' : C.green, borderRadius: 14, opacity: disabled ? 0.5 : 1, padding: 16 }}
    >
      <Text style={{ color: quiet ? C.green : '#FFFFFF', fontSize: 16, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  )
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-6)}`
}

export function PartyFeatureEntry({ initialCode, joinOnly = false }: { initialCode?: string; joinOnly?: boolean }) {
  const wallet = useMobileWallet()
  const [watchingCode, setWatchingCode] = useState<string | null>(null)
  const { client, cluster } = useAppCluster()
  const [hostedPartyState, setHostedPartyState] = useState<{ walletAddress: string; party: Party | null } | null>(null)
  const [joinedParty, setJoinedParty] = useState<JoinedParty | null>(null)
  const [partyCode, setPartyCode] = useState(initialCode ?? '')
  const [displayName, setDisplayName] = useState('')
  const [amountNaira, setAmountNaira] = useState('')
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null)
  const [pendingSignature, setPendingSignature] = useState<string | null>(null)
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'confirmed' | null>(null)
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
    setAmountNaira('')
    setFeedback(null)
    setPartyJoinSession((current) => current + 1)
  }

  function leaveParty() {
    setJoinedParty(null)
    setWatchingCode(null)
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

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: C.bg }}
      contentContainerStyle={{ gap: 16, padding: 18, paddingBottom: 40 }}
    >
      <View style={{ backgroundColor: C.green, borderRadius: 24, gap: 6, padding: 22 }}>
        <Text style={{ color: C.gold, fontSize: 34, fontWeight: '900' }}>₦ Spray</Text>
        <Text style={{ color: '#FFFFFF', fontSize: 15 }}>Celebrate together. Make it rain.</Text>
      </View>

      {mode && !joinOnly ? (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => { setMode(null); setFeedback(null) }}>
          <Text style={{ color: C.green, fontWeight: '800' }}>‹ Back</Text>
        </Pressable>
      ) : null}

      {!wallet.account ? (
        <View style={card}>
          <Text style={h}>Welcome to Spray</Text>
          <Text style={sub}>Connect your wallet to create a party or join the celebration.</Text>
          <WalletUiConnectButton connect={wallet.connect} size="lg">
            Connect Wallet
          </WalletUiConnectButton>
        </View>
      ) : !mode ? (
        <>
          <View style={card}>
            <Text style={h}>I’m celebrating</Text>
            <Text style={sub}>Create a party, show the QR and watch the money rain.</Text>
            <Btn label="Create a party" onPress={() => setMode('create')} />
          </View>
          <View style={card}>
            <Text style={h}>I’m a guest</Text>
            <Text style={sub}>Join with a code and spray the celebrant in naira.</Text>
            <Btn quiet label="Join a party" onPress={() => setMode('join')} />
          </View>
        </>
      ) : mode === 'create' ? (
        party ? (
          <>
            <View style={[card, { alignItems: 'center' }]}>
              <Text style={sub}>Guests scan this or type the code</Text>
              <PartyUiQrCode value={joinUrl} />
              <Text selectable style={{ color: C.green, fontSize: 36, fontWeight: '900', letterSpacing: 6 }}>
                {party.code}
              </Text>
              <Text style={sub}>Gifts go to {shortAddress(party.celebrant_wallet)}</Text>
            </View>
            <PartyUiPartyScreen key={party.code} code={party.code} />
          </>
        ) : (
          <View style={card}>
            <Text style={h}>Start your party</Text>
            <Text style={sub}>Wallet {shortAddress(wallet.account.address)}</Text>
            <Btn
              disabled={isCreating || isPartyLoading}
              label={isPartyLoading ? 'Loading…' : isCreating ? 'Creating…' : 'Create party'}
              onPress={() => void handleCreateParty()}
            />
          </View>
        )
      ) : !joinedParty ? (
        <View style={card}>
          <Text style={h}>Join a party</Text>
          <TextInput autoCapitalize="characters" autoCorrect={false} maxLength={6} onChangeText={setPartyCode}
            placeholder="Party code" placeholderTextColor={C.mute} style={input} value={partyCode} />
          <TextInput autoCapitalize="words" autoCorrect={false} maxLength={40} onChangeText={setDisplayName}
            placeholder="Your name" placeholderTextColor={C.mute} style={input} value={displayName} />
          <Btn disabled={isJoining} label={isJoining ? 'Joining…' : 'Join party'} onPress={() => void handleJoinParty()} />
        </View>
      ) : (
        <>
          <View style={card}>
            <Text style={h}>Spray money, {joinedParty.display_name}</Text>
            <Text style={sub}>Party {joinedParty.code} · to {shortAddress(joinedParty.celebrant_wallet)}</Text>
            {!locked ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[1000, 5000, 10000].map((value) => (
                    <View key={value} style={{ flex: 1 }}>
                      <Btn quiet label={`₦${value.toLocaleString('en-NG')}`}
                        onPress={() => { setAmountNaira(String(value)); setPaymentQuote(null) }} />
                    </View>
                  ))}
                </View>
                <TextInput keyboardType="number-pad" maxLength={16} placeholder="Amount in naira"
                  placeholderTextColor={C.mute} style={input} value={amountNaira}
                  onChangeText={(value) => { setAmountNaira(value); setPaymentQuote(null) }} />
                <Text style={{ color: C.mute, fontSize: 13 }}>Minimum spray is ₦500.</Text>
              </>
            ) : null}
            {paymentQuote ? (
              <View style={{ backgroundColor: C.bg, borderRadius: 14, gap: 4, padding: 14 }}>
                <Text style={h}>₦{paymentQuote.amount_ngn.toLocaleString('en-NG')}</Text>
                <Text style={sub}>
                  {paymentQuote.sol_amount} SOL at ₦{Number(paymentQuote.rate_ngn_per_sol).toLocaleString('en-NG')} per SOL
                </Text>
                <Text style={sub}>Live rate by CoinGecko</Text>
              </View>
            ) : null}
            {!locked && !paymentQuote && isQuoting ? <Text style={sub}>Getting live rate…</Text> : null}
            {!locked && paymentQuote ? (
              <Btn disabled={isSendingPayment || !onDevnet || paymentQuote.payer_wallet !== wallet.account.address}
                label={isSendingPayment ? 'Waiting for wallet…' : `Pay ${paymentQuote.sol_amount} SOL`}
                onPress={() => void handleSendPayment()} />
            ) : null}
            {pendingSignature && paymentStatus !== 'confirmed' ? (
              <Btn disabled={isCheckingPayment} label={isCheckingPayment ? 'Checking…' : 'Check payment again'}
                onPress={() => void handleCheckPayment(pendingSignature)} />
            ) : null}
            {!onDevnet ? <Text style={{ color: '#A12A25' }}>Choose Devnet in Settings to pay.</Text> : null}
            {paymentStatus === 'confirmed' && paymentQuote ? (
              <>
                <PartyUiSprayAnimation key={`${partyJoinSession}:${pendingSignature ?? paymentQuote.quote_id}`}
                  amountNgn={paymentQuote.amount_ngn} />
                <Btn label="Spray again" onPress={sprayAgain} />
              </>
            ) : null}
          </View>
          <Btn quiet label={watchingCode === joinedParty.code ? 'Hide party screen' : 'Watch party screen'}
            onPress={() => setWatchingCode((current) => (current ? null : joinedParty.code))} />
          {watchingCode === joinedParty.code ? <PartyUiPartyScreen key={joinedParty.code} code={joinedParty.code} /> : null}
          <Btn quiet label="Leave party" onPress={leaveParty} />
        </>
      )}

      {feedback ? (
        <Text style={{ color: feedback.kind === 'error' ? '#A12A25' : C.green, textAlign: 'center' }}>{feedback.message}</Text>
      ) : null}
      <Text style={[sub, { fontSize: 12, textAlign: 'center' }]}>Solana devnet · Market data by CoinGecko</Text>
    </ScrollView>
  )
}
