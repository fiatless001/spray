import { useAudioPlayer } from 'expo-audio'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useRef, useState } from 'react'
import { Animated, Modal, Pressable, Text, Vibration, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const BACKGROUND = '#0A3D27'
const NOTE_COLORS = ['#F3C65D', '#67D4B5', '#FF9B72', '#A9A2F5']
const NOTE_COUNT = 20

interface FlyingNote {
  key: string
  id: number
  progress: Animated.Value
  drift: Animated.Value
  rotation: Animated.Value
  driftAmount: number
  rotationDegrees: number
  startX: number
  startY: number
  direction: 'up' | 'down'
  color: string
  delay: number
}

function naira(value: number) {
  return `₦${value.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
}

function SprayNote({ color, id, valueNgn }: { color: string; id: number; valueNgn: number }) {
  return (
    <View
      style={{
        backgroundColor: color,
        borderColor: '#FFF5D5',
        borderRadius: 12,
        borderWidth: 2,
        height: 72,
        justifyContent: 'space-between',
        padding: 8,
        width: 140,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 7 }}>
        <View
          style={{
            alignItems: 'center',
            borderColor: '#183B35',
            borderRadius: 16,
            borderWidth: 2,
            height: 29,
            justifyContent: 'center',
            width: 29,
          }}
        >
          <Text style={{ color: '#183B35', fontSize: 16, fontWeight: '900' }}>S</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#183B35', fontSize: 12, fontWeight: '900', letterSpacing: 1 }}>SPRAY</Text>
          <Text style={{ color: '#183B35', fontSize: 7, fontWeight: '700', letterSpacing: 0.8 }}>PARTY NOTE</Text>
        </View>
        <Text style={{ color: '#183B35', fontSize: 10, fontWeight: '800' }}>{String(id % 100).padStart(2, '0')}</Text>
      </View>
      <Text style={{ color: '#183B35', fontSize: 10, fontWeight: '900' }}>
        ₦{valueNgn.toLocaleString('en-NG', { maximumFractionDigits: 2 })}
      </Text>
    </View>
  )
}

export function PartyUiSprayAnimation({
  amountNgn,
  onDone,
  onSprayAgain,
}: {
  amountNgn: number
  onDone: () => void
  onSprayAgain: () => void
}) {
  const noteSound = useAudioPlayer(require('../../../../assets/sounds/note-swish.wav'))
  const sprayAllSound = useAudioPlayer(require('../../../../assets/sounds/spray-all.wav'))
  const { height, width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [flyingNotes, setFlyingNotes] = useState<FlyingNote[]>([])
  const [notesThrown, setNotesThrown] = useState(0)
  const [soundError, setSoundError] = useState<string | null>(null)
  const notesThrownRef = useRef(0)
  const amountSprayed = notesThrown === NOTE_COUNT ? amountNgn : (amountNgn * notesThrown) / NOTE_COUNT
  const finished = notesThrown === NOTE_COUNT && flyingNotes.length === 0

  const launchNotes = useCallback(
    (requestedCount: number, sound: 'single' | 'all') => {
      const count = Math.min(requestedCount, NOTE_COUNT - notesThrownRef.current)
      if (count === 0) return

      const player = sound === 'all' ? sprayAllSound : noteSound
      setSoundError(null)
      void player
        .seekTo(0)
        .then(() => player.play())
        .catch((error: unknown) => {
          setSoundError(error instanceof Error ? error.message : 'Could not play the spray sound.')
        })
      Vibration.vibrate(sound === 'all' ? [0, 24, 45, 24] : 24)

      const notes = Array.from({ length: count }, (_, index) => {
        const id = notesThrownRef.current + index + 1
        const isSingle = sound === 'single'
        return {
          key: `${Date.now()}-${Math.random()}-${index}`,
          id,
          progress: new Animated.Value(0),
          drift: new Animated.Value(0),
          rotation: new Animated.Value(0),
          driftAmount: isSingle ? (Math.random() - 0.5) * 110 : (Math.random() - 0.5) * 100,
          rotationDegrees: (Math.random() < 0.5 ? -1 : 1) * (isSingle ? 1080 : 360 + Math.random() * 360),
          startX: isSingle
            ? Math.max(0, (width - 140) / 2 + (Math.random() - 0.5) * 50)
            : Math.random() * Math.max(0, width - 140),
          startY: isSingle ? height - 110 : -90,
          direction: isSingle ? ('up' as const) : ('down' as const),
          color: NOTE_COLORS[id % NOTE_COLORS.length],
          delay: isSingle ? 0 : index * 75,
        }
      })

      notesThrownRef.current += notes.length
      setFlyingNotes((current) => [...current, ...notes])
      setNotesThrown(notesThrownRef.current)

      notes.forEach((note) => {
        Animated.sequence([
          Animated.delay(note.delay),
          Animated.parallel([
            Animated.timing(note.progress, {
              toValue: 1,
              duration: 1400,
              useNativeDriver: true,
            }),
            Animated.timing(note.drift, {
              toValue: note.driftAmount,
              duration: 1400,
              useNativeDriver: true,
            }),
            Animated.timing(note.rotation, {
              toValue: 1,
              duration: 1400,
              useNativeDriver: true,
            }),
          ]),
        ]).start(({ finished: animationFinished }) => {
          if (animationFinished) setFlyingNotes((current) => current.filter((item) => item.key !== note.key))
        })
      })
    },
    [height, noteSound, sprayAllSound, width],
  )

  const gestureStart = useRef<{ x: number; y: number } | null>(null)

  return (
    <Modal animationType="fade" onRequestClose={onDone} presentationStyle="fullScreen" statusBarTranslucent visible>
      <View
        style={{
          backgroundColor: BACKGROUND,
          flex: 1,
          justifyContent: 'space-between',
          overflow: 'hidden',
          paddingBottom: Math.max(24, insets.bottom + 16),
          paddingHorizontal: 22,
          paddingTop: insets.top + 16,
        }}
      >
        <StatusBar style="light" />
        {flyingNotes.map((note) => {
          const travel = note.direction === 'up' ? -(height + 220) : height + 220
          const translateY = note.progress.interpolate({ inputRange: [0, 1], outputRange: [0, travel] })
          const opacity = note.progress.interpolate({
            inputRange: [0, 0.08, 0.88, 1],
            outputRange: [0, 1, 1, 0],
          })
          const scale = note.progress.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0.65, 1, 0.8] })
          const rotate = note.rotation.interpolate({
            inputRange: [0, 1],
            outputRange: ['0deg', `${note.rotationDegrees}deg`],
          })

          return (
            <Animated.View
              key={note.key}
              pointerEvents="none"
              style={{
                left: note.startX,
                opacity,
                position: 'absolute',
                top: note.startY,
                transform: [{ translateX: note.drift }, { translateY }, { rotate }, { scale }],
              }}
            >
              <SprayNote color={note.color} id={note.id} valueNgn={amountNgn / NOTE_COUNT} />
            </Animated.View>
          )
        })}

        <View pointerEvents="none" style={{ alignItems: 'center', gap: 10 }}>
          <Text style={{ color: '#D6E8DD', fontSize: 13, fontWeight: '800', letterSpacing: 1.5 }}>YOUR SPRAY</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 30, fontWeight: '900', textAlign: 'center' }}>
            {naira(amountSprayed)} sprayed of {naira(amountNgn)}
          </Text>
        </View>

        <View
          onTouchEnd={(event) => {
            const start = gestureStart.current
            const touch = event.nativeEvent.changedTouches[0]
            gestureStart.current = null
            if (!start || !touch) return
            const dx = touch.pageX - start.x
            const dy = touch.pageY - start.y
            if (dy < -30 && Math.abs(dy) > Math.abs(dx)) launchNotes(1, 'single')
          }}
          onTouchStart={(event) => {
            const touch = event.nativeEvent.touches[0]
            gestureStart.current = touch ? { x: touch.pageX, y: touch.pageY } : null
          }}
          style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}
        >
          {!finished ? (
            <Text style={{ color: '#D6E8DD', fontSize: 14, textAlign: 'center' }}>Swipe up to throw a note</Text>
          ) : null}
        </View>

        <View style={{ alignItems: 'center', gap: 14 }}>
          {!finished ? (
            <Pressable
              accessibilityLabel={`Spray all remaining ${NOTE_COUNT - notesThrown} notes. This is visual only.`}
              accessibilityRole="button"
              disabled={notesThrown === NOTE_COUNT}
              onPress={() => launchNotes(NOTE_COUNT - notesThrown, 'all')}
              style={{
                alignItems: 'center',
                backgroundColor: '#F2C14E',
                borderRadius: 16,
                minHeight: 56,
                justifyContent: 'center',
                opacity: notesThrown === NOTE_COUNT ? 0.6 : 1,
                width: '100%',
              }}
            >
              <Text style={{ color: BACKGROUND, fontSize: 16, fontWeight: '900' }}>Spray All</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={onDone}
                style={{
                  alignItems: 'center',
                  borderColor: '#D6E8DD',
                  borderRadius: 16,
                  borderWidth: 1,
                  minHeight: 52,
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>Done</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onSprayAgain}
                style={{
                  alignItems: 'center',
                  backgroundColor: '#F2C14E',
                  borderRadius: 16,
                  minHeight: 56,
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <Text style={{ color: BACKGROUND, fontSize: 16, fontWeight: '900' }}>Spray again</Text>
              </Pressable>
            </>
          )}
          {soundError ? (
            <Text style={{ color: '#FFD4CF', fontSize: 12, textAlign: 'center' }}>Sound unavailable: {soundError}</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  )
}
