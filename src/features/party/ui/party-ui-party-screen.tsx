import { useAudioPlayer } from 'expo-audio'
import * as Linking from 'expo-linking'
import * as Speech from 'expo-speech'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Pressable, Text, Vibration, View } from 'react-native'

import { getGifts, type Gift } from '@/features/party/data-access/party-api'

const NOTE_COLORS = ['#F3C65D', '#67D4B5', '#FF9B72', '#A9A2F5']
const NOTE_COUNT = 24
const STAGE_HEIGHT = 300
const POLL_MS = 3000

function naira(value: number) {
  return `₦${value.toLocaleString('en-NG')}`
}

function partyTitle(total: number) {
  if (total >= 50000) return 'Odogwu'
  if (total >= 10000) return 'Chairman'
  return 'Big Boss'
}

function leaderboard(gifts: Gift[]) {
  const totals = new Map<string, { name: string; total: number }>()
  for (const gift of gifts) {
    const id = gift.display_name.toLowerCase()
    const total = (totals.get(id)?.total ?? 0) + gift.amount_ngn
    totals.set(id, { name: gift.display_name, total })
  }
  return [...totals.values()].sort((a, b) => b.total - a.total)
}

function RainNote({ index }: { index: number }) {
  const [fall] = useState(() => new Animated.Value(0))

  useEffect(() => {
    const animation = Animated.timing(fall, {
      toValue: 1,
      delay: (index % 12) * 160,
      duration: 1700 + (index % 5) * 220,
      easing: Easing.linear,
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [fall, index])

  const translateY = fall.interpolate({ inputRange: [0, 1], outputRange: [-50, STAGE_HEIGHT + 20] })
  const rotate = fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', index % 2 ? '220deg' : '-220deg'] })

  return (
    <Animated.View
      style={{
        alignItems: 'center',
        backgroundColor: NOTE_COLORS[index % NOTE_COLORS.length],
        borderColor: '#FFF5D5',
        borderRadius: 6,
        borderWidth: 2,
        height: 32,
        justifyContent: 'center',
        left: `${(index * 37) % 84}%`,
        position: 'absolute',
        top: 0,
        transform: [{ translateY }, { rotate }],
        width: 58,
      }}
    >
      <Text style={{ color: '#183B35', fontSize: 9, fontWeight: '900' }}>SPRAY</Text>
    </Animated.View>
  )
}

export function PartyUiPartyScreen({ code }: { code: string }) {
  const cheer = useAudioPlayer(require('../../../../assets/sounds/spray-all.wav'))
  const [gifts, setGifts] = useState<Gift[]>([])
  const [headline, setHeadline] = useState('Waiting for the first spray...')
  const [burst, setBurst] = useState(0)
  const [offline, setOffline] = useState(false)
  const seen = useRef<Set<string> | null>(null)
  const leader = useRef<string | null>(null)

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
          const top = leaderboard(latest)[0]
          const newLeader = leader.current !== null && leader.current !== top.name
          leader.current = top.name

          const newest = fresh[fresh.length - 1]
          setHeadline(
            newLeader
              ? `New Odogwu in the building: ${top.name}!`
              : `${newest.display_name} just sprayed ${naira(newest.amount_ngn)}!`,
          )
          setBurst((current) => current + 1)
          Vibration.vibrate([0, 80, 60, 80])
          void cheer
            .seekTo(0)
            .then(() => cheer.play())
            .catch(() => undefined)
          for (const gift of fresh) {
            Speech.speak(`${gift.display_name} just sprayed ${gift.amount_ngn} naira!`)
          }
          if (newLeader) Speech.speak(`New Odogwu in the building! ${top.name}!`)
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
  }, [cheer, code])

  const total = gifts.reduce((sum, gift) => sum + gift.amount_ngn, 0)

  return (
    <View style={{ gap: 10 }}>
      <View style={{ backgroundColor: '#0F2A1F', borderRadius: 16, height: STAGE_HEIGHT, overflow: 'hidden' }}>
        {burst > 0
          ? Array.from({ length: NOTE_COUNT }, (_, index) => <RainNote key={`${burst}-${index}`} index={index} />)
          : null}
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', padding: 16 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>{headline}</Text>
          <Text style={{ color: '#F3C65D', fontSize: 34, fontWeight: '900', marginTop: 12 }}>{naira(total)}</Text>
          <Text style={{ color: '#CDE5D8' }}>sprayed so far</Text>
        </View>
      </View>

      {offline ? <Text style={{ color: '#A12A25' }}>Cannot reach the party service. Retrying...</Text> : null}

      {leaderboard(gifts)
        .slice(0, 3)
        .map((guest, index) => (
          <Text key={guest.name} style={{ color: '#12241C', fontWeight: '800' }}>
            {index + 1}. {partyTitle(guest.total)} {guest.name}: {naira(guest.total)}
          </Text>
        ))}

      {gifts.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: '#12241C', fontSize: 18, fontWeight: '800' }}>Gift Book</Text>
          {[...gifts].reverse().map((gift) => (
            <Pressable
              key={gift.signature}
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${gift.signature}?cluster=devnet`)}
              style={{ backgroundColor: '#F4F7F4', borderRadius: 10, padding: 10 }}
            >
              <Text style={{ color: '#12241C', fontWeight: '700' }}>
                {gift.display_name}: {naira(gift.amount_ngn)} ({gift.sol_amount} SOL)
              </Text>
              <Text style={{ color: '#617067', fontSize: 12 }}>
                Worth now: {gift.value_now_ngn === null ? 'unavailable' : naira(gift.value_now_ngn)} · View on Solana
              </Text>
            </Pressable>
          ))}
          <Text style={{ color: '#617067', fontSize: 12 }}>Market data by CoinGecko</Text>
        </View>
      ) : null}
    </View>
  )
}
