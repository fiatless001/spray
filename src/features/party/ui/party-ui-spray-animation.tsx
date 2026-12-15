import { useAudioPlayer } from 'expo-audio'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useRef, useState } from 'react'
import { Animated, Modal, Pressable, Text, Vibration, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PartyUiSprayNote } from '@/features/party/ui/party-ui-spray-note'
import { formatMoney } from '@/features/currency/data-access/format-money'

const BACKGROUND = '#0A3D27'
const NOTE_COUNT = 20

interface FlyingNote {
  key: string
  progress: Animated.Value
  drift: Animated.Value
  rotation: Animated.Value
  driftAmount: number
  rotationDegrees: number
  sizeScale: number
  duration: number
  startX: number
  startY: number
  direction: 'up' | 'down'
  variant: number
  delay: number
}

export function PartyUiSprayAnimation({
  amount,
  currencyCode,
  onDone,
  onSprayAgain,
}: {
  amount: number
  currencyCode: string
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
  const amountSprayed = notesThrown === NOTE_COUNT ? amount : (amount * notesThrown) / NOTE_COUNT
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
          progress: new Animated.Value(0),
          drift: new Animated.Value(0),
          rotation: new Animated.Value(0),
          driftAmount: isSingle ? (Math.random() - 0.5) * 110 : (Math.random() - 0.5) * 100,
          rotationDegrees: (Math.random() < 0.5 ? -1 : 1) * (isSingle ? 1080 : 360 + Math.random() * 360),
          sizeScale: 0.72 + Math.random() * 0.48,
          duration: 1100 + Math.random() * 800,
          startX: isSingle
            ? Math.max(0, (width - 180) / 2 + (Math.random() - 0.5) * 50)
            : Math.random() * Math.max(0, width - 180),
          startY: isSingle ? height - 130 : -110,
          direction: isSingle ? ('up' as const) : ('down' as const),
          variant: id % 3,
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
              duration: note.duration,
              useNativeDriver: true,
            }),
            Animated.timing(note.drift, {
              toValue: note.driftAmount,
              duration: note.duration,
              useNativeDriver: true,
            }),
            Animated.timing(note.rotation, {
              toValue: 1,
              duration: note.duration,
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
          const scale = note.progress.interpolate({
            inputRange: [0, 0.12, 1],
            outputRange: [note.sizeScale * 0.65, note.sizeScale, note.sizeScale * 0.8],
          })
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
                zIndex: 1,
                transform: [{ translateX: note.drift }, { translateY }, { rotate }, { scale }],
              }}
            >
              <PartyUiSprayNote currencyCode={currencyCode} value={amount / NOTE_COUNT} variant={note.variant} />
            </Animated.View>
          )
        })}

        <View pointerEvents="none" style={{ alignItems: 'center', gap: 10, zIndex: 2 }}>
          <Text style={{ color: '#D6E8DD', fontSize: 13, fontWeight: '800', letterSpacing: 1.5 }}>YOUR SPRAY</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 30, fontWeight: '900', textAlign: 'center' }}>
            {formatMoney(amountSprayed, currencyCode)} sprayed of {formatMoney(amount, currencyCode)}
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
          {!finished && flyingNotes.length === 0 ? (
            <Text style={{ color: '#D6E8DD', fontSize: 14, textAlign: 'center' }}>Swipe up to throw a note</Text>
          ) : null}
        </View>

        <View style={{ alignItems: 'center', gap: 14, zIndex: 2 }}>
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
