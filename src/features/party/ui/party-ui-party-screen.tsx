import { useAudioPlayer } from 'expo-audio'
import * as Linking from 'expo-linking'
import * as Speech from 'expo-speech'
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Easing, Modal, Pressable, Text, Vibration, View, useWindowDimensions } from 'react-native'

import {
  getGifts,
  getPartyLeaderboard,
  type Gift,
  type PartyLeaderboardEntry,
} from '@/features/party/data-access/party-api'
import { useCurrency } from '@/features/currency/data-access/currency-context'
import { formatMoney } from '@/features/currency/data-access/format-money'
import { Card, ListRow, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { PartyUiSprayNote } from '@/features/party/ui/party-ui-spray-note'

const NOTE_COUNT = 24
const POLL_MS = 3000
const LEADERBOARD_POLL_MS = 10000
type PartyScreenTab = 'leaderboard' | 'gift-book'

function RainNote({
  height,
  index,
  value,
  currencyCode,
  width,
}: {
  height: number
  index: number
  value: number
  currencyCode: string
  width: number
}) {
  const [fall] = useState(() => new Animated.Value(0))
  const [variation] = useState(() => ({
    duration: 1500 + Math.random() * 1300,
    rotation: (Math.random() < 0.5 ? -1 : 1) * (160 + Math.random() * 300),
    scale: 0.72 + Math.random() * 0.48,
    left: Math.random() * Math.max(0, width - 180),
  }))

  useEffect(() => {
    const animation = Animated.timing(fall, {
      toValue: 1,
      delay: (index % 12) * 160,
      duration: variation.duration,
      easing: Easing.linear,
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [fall, index, variation.duration])

  const translateY = fall.interpolate({ inputRange: [0, 1], outputRange: [-110, height + 120] })
  const rotate = fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${variation.rotation}deg`] })

  return (
    <Animated.View
      style={{
        left: variation.left,
        position: 'absolute',
        top: 0,
        transform: [{ translateY }, { rotate }, { scale: variation.scale }],
      }}
    >
      <PartyUiSprayNote currencyCode={currencyCode} value={value} variant={index % 3} />
    </Animated.View>
  )
}

export function PartyUiPartyScreen({ code }: { code: string }) {
  useCurrency()
  const cheer = useAudioPlayer(require('../../../../assets/sounds/spray-all.wav'))
  const { height, width } = useWindowDimensions()
  const [gifts, setGifts] = useState<Gift[]>([])
  const [leaderboardEntries, setLeaderboardEntries] = useState<PartyLeaderboardEntry[] | null>(null)
  const [partyCurrency, setPartyCurrency] = useState<string | null>(null)
  const [partyTotal, setPartyTotal] = useState<number | null>(null)
  const [leaderboardOffline, setLeaderboardOffline] = useState(false)
  const [selectedTab, setSelectedTab] = useState<PartyScreenTab>('leaderboard')
  const [headline, setHeadline] = useState('Waiting for the first spray...')
  const [burst, setBurst] = useState(0)
  const [rainPayment, setRainPayment] = useState<{ amount: number; currency: string }>({ amount: 0, currency: 'NGN' })
  const [offline, setOffline] = useState(false)
  const seen = useRef<Set<string> | null>(null)
  const leader = useRef<string | null>(null)
  const leaderboardEntriesRef = useRef<PartyLeaderboardEntry[] | null>(null)
  const leaderboardActive = useRef(false)

  const refreshLeaderboard = useCallback(async () => {
    try {
      const result = await getPartyLeaderboard(code)
      if (!leaderboardActive.current) return
      setLeaderboardEntries(result.leaderboard)
      leaderboardEntriesRef.current = result.leaderboard
      setPartyCurrency(result.currency)
      setPartyTotal(result.total_party_amount)
      setLeaderboardOffline(false)
    } catch {
      if (leaderboardActive.current) setLeaderboardOffline(true)
    }
  }, [code])

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined

      leaderboardActive.current = true

      async function pollLeaderboard() {
        await refreshLeaderboard()
        if (leaderboardActive.current) {
          timer = setTimeout(() => void pollLeaderboard(), LEADERBOARD_POLL_MS)
        }
      }

      void pollLeaderboard()
      return () => {
        leaderboardActive.current = false
        if (timer) clearTimeout(timer)
      }
    }, [refreshLeaderboard]),
  )

  useEffect(() => {
    if (burst === 0) return
    const timeout = setTimeout(() => setBurst(0), 3300)
    return () => clearTimeout(timeout)
  }, [burst])

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    async function poll() {
      try {
        const latest = await getGifts(code)
        if (!active) return
        setOffline(false)
        setGifts(latest)

        // On opening, replay only the most recent gift. After that, announce every new one.
        const known = seen.current
        const fresh = known ? latest.filter((gift) => !known.has(gift.signature)) : latest.slice(-1)
        seen.current = new Set(latest.map((gift) => gift.signature))

        if (fresh.length > 0) {
          void refreshLeaderboard()
          const newest = fresh[fresh.length - 1]
          const currentLeader = leaderboardEntriesRef.current?.[0]?.display_name ?? newest.display_name
          const newLeader = leader.current !== null && leader.current !== currentLeader
          leader.current = currentLeader
          setRainPayment({ amount: newest.fiat_amount, currency: newest.currency })
          setHeadline(
            newLeader
              ? `New Odogwu in the building: ${currentLeader}!`
              : `${newest.display_name} just sprayed ${formatMoney(newest.fiat_amount, newest.currency)}!`,
          )
          setBurst((current) => current + 1)
          Vibration.vibrate([0, 80, 60, 80])
          void cheer
            .seekTo(0)
            .then(() => cheer.play())
            .catch(() => undefined)
          for (const gift of fresh) {
            Speech.speak(`${gift.display_name} just sprayed ${formatMoney(gift.fiat_amount, gift.currency)}!`)
          }
          if (newLeader) Speech.speak(`New Odogwu in the building! ${currentLeader}!`)
        }
      } catch {
        if (active) setOffline(true)
      }
      if (active) timer = setTimeout(() => void poll(), POLL_MS)
    }

    void poll()

    return () => {
      active = false
      if (timer) clearTimeout(timer)
      void Speech.stop()
    }
  }, [cheer, code, refreshLeaderboard])

  return (
    <>
      <View style={{ gap: 10 }}>
        <View style={{ backgroundColor: SprayColors.dark, borderRadius: 24, height: 260, overflow: 'hidden' }}>
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', padding: 16 }}>
            <Text style={{ color: '#D6E8DD', fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
              TOTAL SPRAYED
            </Text>
            <Text style={{ color: SprayColors.gold, fontSize: 40, fontWeight: '900', marginTop: 8 }}>
              {partyCurrency && partyTotal !== null ? formatMoney(partyTotal, partyCurrency) : 'Loading…'}
            </Text>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700', marginTop: 12, textAlign: 'center' }}>
              {headline}
            </Text>
          </View>
        </View>

        {offline ? <Text style={{ color: '#A12A25' }}>Cannot reach the party service. Retrying...</Text> : null}

        <Card>
          <View
            style={{
              backgroundColor: '#E8F1EB',
              borderRadius: 16,
              flexDirection: 'row',
              gap: 4,
              padding: 4,
            }}
          >
            {(
              [
                ['leaderboard', 'Leaderboard'],
                ['gift-book', 'Gift Book'],
              ] as const
            ).map(([tab, label]) => {
              const selected = selectedTab === tab
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={tab}
                  onPress={() => setSelectedTab(tab)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: selected ? SprayColors.green : 'transparent',
                    borderRadius: 12,
                    flex: 1,
                    justifyContent: 'center',
                    minHeight: 42,
                    paddingHorizontal: 8,
                  }}
                >
                  <Text
                    style={{
                      color: selected ? SprayColors.gold : SprayColors.green,
                      fontSize: 14,
                      fontWeight: '800',
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
          {selectedTab === 'leaderboard' ? (
            leaderboardEntries === null || partyCurrency === null ? (
              <Text style={{ color: leaderboardOffline ? '#A12A25' : SprayColors.muted, fontSize: 14 }}>
                {leaderboardOffline ? 'Cannot load the leaderboard. Retrying...' : 'Loading leaderboard...'}
              </Text>
            ) : leaderboardEntries.length === 0 ? (
              <Text style={{ color: SprayColors.muted, fontSize: 14 }}>No sprays yet</Text>
            ) : (
              leaderboardEntries.map((guest) => (
                <View
                  key={guest.rank}
                  style={{
                    alignItems: 'center',
                    backgroundColor: SprayColors.white,
                    borderColor: '#E5ECE7',
                    borderRadius: 16,
                    borderWidth: 1,
                    elevation: 2,
                    flexDirection: 'row',
                    gap: 12,
                    minHeight: 68,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    shadowColor: SprayColors.dark,
                    shadowOffset: { height: 3, width: 0 },
                    shadowOpacity: 0.07,
                    shadowRadius: 8,
                  }}
                >
                  <View
                    style={{
                      alignItems: 'center',
                      backgroundColor: guest.rank === 1 ? '#F6E5B6' : '#E8F1EB',
                      borderRadius: 20,
                      height: 38,
                      justifyContent: 'center',
                      width: 38,
                    }}
                  >
                    <Text
                      style={{
                        color: guest.rank === 1 ? '#785A13' : SprayColors.green,
                        fontSize: 14,
                        fontWeight: '900',
                      }}
                    >
                      {guest.rank}
                    </Text>
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text numberOfLines={1} style={{ color: SprayColors.text, fontSize: 15, fontWeight: '800' }}>
                      {guest.display_name}
                    </Text>
                    <Text style={{ color: SprayColors.muted, fontSize: 12 }}>
                      {guest.spray_count} {guest.spray_count === 1 ? 'spray' : 'sprays'}
                    </Text>
                  </View>
                  <Text style={{ color: SprayColors.green, fontSize: 14, fontWeight: '900' }}>
                    {formatMoney(guest.party_amount ?? guest.total_naira, partyCurrency)}
                  </Text>
                </View>
              ))
            )
          ) : gifts.length === 0 ? (
            <Text style={{ color: SprayColors.muted, fontSize: 14 }}>No sprays yet</Text>
          ) : (
            [...gifts]
              .reverse()
              .map((gift) => (
                <ListRow
                  amount={formatMoney(gift.fiat_amount, gift.currency)}
                  initial={gift.display_name.slice(0, 1)}
                  key={gift.signature}
                  onPress={() =>
                    void Linking.openURL(`https://explorer.solana.com/tx/${gift.signature}?cluster=devnet`)
                  }
                  subtitle={`${Number(gift.sol_amount).toFixed(4)} SOL · View on Solana`}
                  title={gift.display_name}
                />
              ))
          )}
        </Card>
        <Text style={{ color: SprayColors.muted, fontSize: 12 }}>Market data by CoinGecko</Text>
      </View>

      <Modal
        animationType="none"
        onRequestClose={() => setBurst(0)}
        statusBarTranslucent
        transparent
        visible={burst > 0}
      >
        <View pointerEvents="none" style={{ flex: 1 }}>
          {burst > 0
            ? Array.from({ length: NOTE_COUNT }, (_, index) => (
                <RainNote
                  height={height}
                  index={index}
                  key={`${burst}-${index}`}
                  currencyCode={rainPayment.currency}
                  value={rainPayment.amount}
                  width={width}
                />
              ))
            : null}
        </View>
      </Modal>
    </>
  )
}
