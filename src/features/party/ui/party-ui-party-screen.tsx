import { useAudioPlayer } from 'expo-audio'
import * as Linking from 'expo-linking'
import * as Speech from 'expo-speech'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Modal, Text, Vibration, View, useWindowDimensions } from 'react-native'

import { getGifts, type Gift } from '@/features/party/data-access/party-api'
import { Card, ListRow, SprayColors } from '@/features/shell/ui/shell-ui-components'
import { PartyUiSprayNote } from '@/features/party/ui/party-ui-spray-note'

const NOTE_COUNT = 24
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

function RainNote({
  height,
  index,
  valueNgn,
  width,
}: {
  height: number
  index: number
  valueNgn: number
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
      <PartyUiSprayNote valueNgn={valueNgn} variant={index % 3} />
    </Animated.View>
  )
}

export function PartyUiPartyScreen({ code }: { code: string }) {
  const cheer = useAudioPlayer(require('../../../../assets/sounds/spray-all.wav'))
  const { height, width } = useWindowDimensions()
  const [gifts, setGifts] = useState<Gift[]>([])
  const [headline, setHeadline] = useState('Waiting for the first spray...')
  const [burst, setBurst] = useState(0)
  const [rainAmountNgn, setRainAmountNgn] = useState(0)
  const [offline, setOffline] = useState(false)
  const seen = useRef<Set<string> | null>(null)
  const leader = useRef<string | null>(null)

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
          const top = leaderboard(latest)[0]
          const newLeader = leader.current !== null && leader.current !== top.name
          leader.current = top.name

          const newest = fresh[fresh.length - 1]
          setRainAmountNgn(newest.amount_ngn)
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
  const rankedGuests = leaderboard(gifts)

  return (
    <>
      <View style={{ gap: 10 }}>
        <View style={{ backgroundColor: SprayColors.dark, borderRadius: 24, height: 260, overflow: 'hidden' }}>
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', padding: 16 }}>
            <Text style={{ color: '#D6E8DD', fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
              TOTAL SPRAYED
            </Text>
            <Text style={{ color: SprayColors.gold, fontSize: 40, fontWeight: '900', marginTop: 8 }}>
              {naira(total)}
            </Text>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700', marginTop: 12, textAlign: 'center' }}>
              {headline}
            </Text>
          </View>
        </View>

        {offline ? <Text style={{ color: '#A12A25' }}>Cannot reach the party service. Retrying...</Text> : null}

        {rankedGuests.length > 0 ? (
          <Card>
            <Text style={{ color: SprayColors.text, fontSize: 18, fontWeight: '800' }}>Top supporters</Text>
            {rankedGuests.slice(0, 3).map((guest, index) => (
              <ListRow
                amount={naira(guest.total)}
                highlighted
                icon="trophy-outline"
                key={guest.name}
                subtitle={`#${index + 1} · ${partyTitle(guest.total)}`}
                title={guest.name}
              />
            ))}
          </Card>
        ) : null}

        {gifts.length > 0 ? (
          <Card>
            <Text style={{ color: SprayColors.text, fontSize: 18, fontWeight: '800' }}>Gift Book</Text>
            {[...gifts].reverse().map((gift) => (
              <ListRow
                amount={naira(gift.amount_ngn)}
                initial={gift.display_name.slice(0, 1)}
                key={gift.signature}
                onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${gift.signature}?cluster=devnet`)}
                subtitle={`${Number(gift.sol_amount).toFixed(4)} SOL · View on Solana`}
                title={gift.display_name}
              />
            ))}
          </Card>
        ) : null}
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
                  valueNgn={rainAmountNgn}
                  width={width}
                />
              ))
            : null}
        </View>
      </Modal>
    </>
  )
}
