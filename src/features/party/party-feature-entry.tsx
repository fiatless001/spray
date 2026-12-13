import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Linking from 'expo-linking'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'

import { PartyUiQrCode } from '@/features/party/ui/party-ui-qr-code'
import {
  createParty,
  getLatestParty,
  joinParty,
  type JoinedParty,
  type Party,
} from '@/features/party/data-access/party-api'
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
  const [hostedPartyState, setHostedPartyState] = useState<{ walletAddress: string; party: Party | null } | null>(null)
  const [joinedParty, setJoinedParty] = useState<JoinedParty | null>(null)
  const [partyCode, setPartyCode] = useState(initialCode ?? '')
  const [displayName, setDisplayName] = useState('')
  const [feedback, setFeedback] = useState<{ message: string; kind: 'error' | 'success' } | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isJoining, setIsJoining] = useState(false)

  useEffect(() => {
    const walletAddress = wallet.account?.address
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
  }, [joinOnly, wallet.account?.address])

  const walletAddress = wallet.account?.address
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

  return (
    <ScrollView contentContainerStyle={{ backgroundColor: '#F4F7F4', gap: 16, padding: 18 }}>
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
      <Text style={{ color: '#617067', fontSize: 12, textAlign: 'center' }}>No payment in this step.</Text>
    </ScrollView>
  )
}
