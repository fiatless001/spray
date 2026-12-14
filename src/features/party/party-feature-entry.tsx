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

const panelStyle = {
  backgroundColor: '#FFFFFF',
  borderColor: '#DDE5DF',
  borderRadius: 18,
  borderWidth: 1,
  gap: 12,
  padding: 18,
}

const inputStyle = {
  borderColor: '#CDD8D0',
  borderRadius: 12,
  borderWidth: 1,
  color: '#12241C',
  paddingHorizontal: 14,
  paddingVertical: 13,
}

const buttonStyle = {
  alignItems: 'center' as const,
  backgroundColor: '#145C3A',
  borderRadius: 12,
  padding: 15,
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

  async function handleCreateQuote() {
    const amount = Number(amountNaira)
    if (!joinedParty || !wallet.account || isQuoting || pendingSignature || paymentStatus === 'confirmed') return
    if (cluster.id !== 'solana:devnet') {
      setFeedback({ message: 'Select Solana Devnet before requesting a payment quote.', kind: 'error' })
      return
    }
    if (!/^\d+$/.test(amountNaira) || !Number.isSafeInteger(amount) || amount <= 0) {
      setFeedback({ message: 'Enter a whole naira amount greater than zero.', kind: 'error' })
      return
    }

    setIsQuoting(true)
    setFeedback(null)
    setPaymentQuote(null)
    try {
      const quote = await createPaymentQuote(joinedParty.code, {
        displayName: joinedParty.display_name,
        payerWallet: wallet.account.address,
        amountNgn: amount,
      })
      setPaymentQuote(quote)
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'Could not get a payment quote.',
        kind: 'error',
      })
    } finally {
      setIsQuoting(false)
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

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ backgroundColor: '#F4F7F4', gap: 16, padding: 18 }}>
      {!joinOnly ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: '#12241C', fontSize: 28, fontWeight: '800' }}>Spray</Text>
          <Text style={{ color: '#617067', fontSize: 15 }}>Celebrate together. Make it rain.</Text>
        </View>
      ) : null}

      {!joinOnly ? (
        <View style={panelStyle}>
          <Text style={{ color: '#12241C', fontSize: 20, fontWeight: '800' }}>Create a party</Text>
          {wallet.account ? (
            <>
              <Text style={{ color: '#617067' }}>Celebrant wallet: {shortAddress(wallet.account.address)}</Text>
              {party ? (
                <View style={{ alignItems: 'center', gap: 10 }}>
                  <PartyUiQrCode value={joinUrl} />
                  <Text style={{ color: '#617067', textAlign: 'center' }}>
                    Guests can scan this QR or enter the code.
                  </Text>
                  <Text selectable style={{ color: '#145C3A', fontSize: 28, fontWeight: '900', letterSpacing: 4 }}>
                    {party.code}
                  </Text>
                  <View style={{ alignSelf: 'stretch' }}>
                    <PartyUiPartyScreen key={party.code} code={party.code} />
                  </View>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={isCreating || isPartyLoading}
                  onPress={() => void handleCreateParty()}
                  style={[buttonStyle, isCreating || isPartyLoading ? { opacity: 0.6 } : null]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                    {isPartyLoading ? 'Loading party...' : isCreating ? 'Creating party...' : 'Create party'}
                  </Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <Text style={{ color: '#617067' }}>Connect the celebrant wallet to create a party.</Text>
              <WalletUiConnectButton connect={wallet.connect} size="lg">
                Connect wallet
              </WalletUiConnectButton>
            </>
          )}
        </View>
      ) : null}

      <View style={panelStyle}>
        <Text style={{ color: '#12241C', fontSize: 20, fontWeight: '800' }}>Join a party</Text>
        {joinedParty ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: '#145C3A', fontSize: 21, fontWeight: '800' }}>You joined the party!</Text>
            <Text style={{ color: '#12241C' }}>Welcome, {joinedParty.display_name}.</Text>
            <Text style={{ color: '#617067' }}>Party code: {joinedParty.code}</Text>
            <Text style={{ color: '#617067' }}>Celebrant wallet: {shortAddress(joinedParty.celebrant_wallet)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setWatchingCode((current) => (current ? null : joinedParty.code))}
              style={buttonStyle}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                {watchingCode === joinedParty.code ? 'Hide party screen' : 'Watch party screen'}
              </Text>
            </Pressable>
            {watchingCode === joinedParty.code ? (
              <PartyUiPartyScreen key={joinedParty.code} code={joinedParty.code} />
            ) : null}
            <View style={{ borderColor: '#DDE5DF', borderTopWidth: 1, gap: 12, marginTop: 8, paddingTop: 14 }}>
              <Text style={{ color: '#12241C', fontSize: 20, fontWeight: '800' }}>Spray money</Text>
              <Text style={{ color: '#617067' }}>
                Enter a naira amount. Spray will quote SOL from CoinGecko and ask your wallet to approve one devnet
                transfer.
              </Text>
              {wallet.account ? (
                <Text selectable style={{ color: '#617067', fontSize: 12 }}>
                  Guest wallet: {wallet.account.address}
                </Text>
              ) : (
                <WalletUiConnectButton connect={wallet.connect} size="lg">
                  Connect guest wallet
                </WalletUiConnectButton>
              )}
              {wallet.account ? (
                <>
                  <TextInput
                    editable={!pendingSignature && paymentStatus !== 'confirmed'}
                    keyboardType="number-pad"
                    maxLength={16}
                    onChangeText={(value) => {
                      setAmountNaira(value)
                      setPaymentQuote(null)
                    }}
                    placeholder="Amount in naira"
                    style={inputStyle}
                    value={amountNaira}
                  />
                  <Pressable
                    accessibilityRole="button"
                    disabled={
                      isQuoting ||
                      isSendingPayment ||
                      Boolean(pendingSignature) ||
                      paymentStatus === 'confirmed' ||
                      cluster.id !== 'solana:devnet'
                    }
                    onPress={() => void handleCreateQuote()}
                    style={[
                      buttonStyle,
                      isQuoting ||
                      isSendingPayment ||
                      Boolean(pendingSignature) ||
                      paymentStatus === 'confirmed' ||
                      cluster.id !== 'solana:devnet'
                        ? { opacity: 0.6 }
                        : null,
                    ]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                      {isQuoting ? 'Getting live quote...' : paymentQuote ? 'Refresh SOL quote' : 'Get SOL quote'}
                    </Text>
                  </Pressable>
                  {cluster.id !== 'solana:devnet' ? (
                    <Text style={{ color: '#A12A25' }}>Choose Devnet in Settings to use payments.</Text>
                  ) : null}
                </>
              ) : null}
              {paymentQuote ? (
                <View style={{ backgroundColor: '#F4F7F4', borderRadius: 12, gap: 6, padding: 14 }}>
                  <Text style={{ color: '#12241C', fontWeight: '800' }}>
                    ₦{paymentQuote.amount_ngn.toLocaleString('en-NG')} = {paymentQuote.sol_amount} SOL
                  </Text>
                  <Text style={{ color: '#617067' }}>
                    Rate: ₦{Number(paymentQuote.rate_ngn_per_sol).toLocaleString('en-NG')} per SOL
                  </Text>
                  <Text style={{ color: '#617067' }}>
                    To: {shortAddress(paymentQuote.celebrant_wallet)} · Expires{' '}
                    {new Date(paymentQuote.expires_at).toLocaleTimeString()}
                  </Text>
                </View>
              ) : null}
              {paymentQuote && !pendingSignature && paymentStatus !== 'confirmed' ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={
                    isSendingPayment ||
                    paymentQuote.payer_wallet !== wallet.account?.address ||
                    cluster.id !== 'solana:devnet'
                  }
                  onPress={() => void handleSendPayment()}
                  style={[
                    buttonStyle,
                    isSendingPayment ||
                    paymentQuote.payer_wallet !== wallet.account?.address ||
                    cluster.id !== 'solana:devnet'
                      ? { opacity: 0.6 }
                      : null,
                  ]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                    {isSendingPayment ? 'Waiting for wallet...' : `Pay ${paymentQuote.sol_amount} SOL`}
                  </Text>
                </Pressable>
              ) : null}
              {pendingSignature && paymentStatus !== 'confirmed' ? (
                <View style={{ gap: 8 }}>
                  <Text selectable style={{ color: '#617067', fontSize: 12 }}>
                    Transaction signature: {pendingSignature}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isCheckingPayment}
                    onPress={() => void handleCheckPayment(pendingSignature)}
                    style={[buttonStyle, isCheckingPayment ? { opacity: 0.6 } : null]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                      {isCheckingPayment ? 'Checking devnet...' : 'Check payment again'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {paymentStatus === 'confirmed' ? (
                <>
                  <Text style={{ color: '#145C3A', fontWeight: '800' }}>Payment confirmed. Thank you!</Text>
                  {paymentQuote ? (
                    <PartyUiSprayAnimation
                      key={`${partyJoinSession}:${pendingSignature ?? paymentQuote.quote_id}`}
                      amountNgn={paymentQuote.amount_ngn}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          </View>
        ) : (
          <>
            <Text style={{ color: '#617067' }}>
              Type the code or scan the celebrant&apos;s QR, then enter your name.
            </Text>
            <TextInput
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              onChangeText={setPartyCode}
              placeholder="Party code"
              style={inputStyle}
              value={partyCode}
            />
            <TextInput
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={40}
              onChangeText={setDisplayName}
              placeholder="Your display name"
              style={inputStyle}
              value={displayName}
            />
            <Pressable
              accessibilityRole="button"
              disabled={isJoining}
              onPress={() => void handleJoinParty()}
              style={[buttonStyle, isJoining ? { opacity: 0.6 } : null]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                {isJoining ? 'Joining party...' : 'Join party'}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {feedback ? (
        <Text style={{ color: feedback.kind === 'error' ? '#A12A25' : '#145C3A' }}>{feedback.message}</Text>
      ) : null}
      <Text style={{ color: '#617067', fontSize: 12, textAlign: 'center' }}>
        Payments are verified on Solana devnet. Never approve a transfer you did not expect.
      </Text>
    </ScrollView>
  )
}
