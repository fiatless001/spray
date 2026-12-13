import { useAudioPlayer } from 'expo-audio'
import { useCallback, useRef, useState } from 'react'
import { Animated, Pressable, Text, View, Vibration } from 'react-native'

const NOTE_COLORS = ['#F3C65D', '#67D4B5', '#FF9B72', '#A9A2F5']
const NOTE_COUNT = 20

interface FlyingNote {
  key: string
  id: number
  progress: Animated.Value
  drift: Animated.Value
  rotation: Animated.Value
  driftAmount: number
  rotationAmount: number
  color: string
  delay: number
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

export function PartyUiSprayAnimation({ amountNgn }: { amountNgn: number }) {
  const noteSound = useAudioPlayer(require('../../../../assets/sounds/note-swish.wav'))
  const sprayAllSound = useAudioPlayer(require('../../../../assets/sounds/spray-all.wav'))
  const [flyingNotes, setFlyingNotes] = useState<FlyingNote[]>([])
  const [notesThrown, setNotesThrown] = useState(0)
  const [soundError, setSoundError] = useState<string | null>(null)
  const notesThrownRef = useRef(0)
  const gestureStart = useRef<{ x: number; y: number } | null>(null)
  const notesRemaining = NOTE_COUNT - notesThrown
  const amountThrown = (amountNgn * notesThrown) / NOTE_COUNT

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
        return {
          key: `${Date.now()}-${Math.random()}-${index}`,
          id,
          progress: new Animated.Value(0),
          drift: new Animated.Value(0),
          rotation: new Animated.Value(0),
          driftAmount: (Math.random() - 0.5) * 150,
          rotationAmount: Math.random() * 2 - 1,
          color: NOTE_COLORS[id % NOTE_COLORS.length],
          delay: sound === 'all' ? index * 75 : 0,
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
              duration: 1050,
              useNativeDriver: true,
            }),
            Animated.timing(note.drift, {
              toValue: note.driftAmount,
              duration: 1050,
              useNativeDriver: true,
            }),
            Animated.timing(note.rotation, {
              toValue: note.rotationAmount,
              duration: 1050,
              useNativeDriver: true,
            }),
          ]),
        ]).start(({ finished }) => {
          if (finished) setFlyingNotes((current) => current.filter((item) => item.key !== note.key))
        })
      })
    },
    [noteSound, sprayAllSound],
  )

  return (
    <View style={{ backgroundColor: '#F6FAF7', borderRadius: 14, gap: 10, padding: 14 }}>
      <Text style={{ color: '#183B35', fontSize: 18, fontWeight: '800' }}>Throw some notes</Text>
      <Text style={{ color: '#617067', fontSize: 13 }}>
        Swipe up to toss one, or tap Spray All. These notes are just animations; no more SOL is sent.
      </Text>
      <View
                       onStartShouldSetResponder={() => true}
        onResponderGrant={(event) => {
          gestureStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }
          return true
        }}
        onResponderRelease={(event) => {
          const start = gestureStart.current
          gestureStart.current = null
          if (!start) return
          const dx = event.nativeEvent.pageX - start.x
          const dy = event.nativeEvent.pageY - start.y
          if (dy < -30 && Math.abs(dy) > Math.abs(dx)) launchNotes(1, 'single')
        }}
        onResponderTerminationRequest={() => false}
        style={{
          backgroundColor: '#E8F2EC',
          borderRadius: 14,
          height: 230,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <Text
          style={{
            color: '#557168',
            fontSize: 12,
            fontWeight: '700',
            position: 'absolute',
            textAlign: 'center',
            top: 16,
            width: '100%',
            zIndex: 1,
          }}
        >
          Swipe up here
        </Text>
        {flyingNotes.map((note) => {
          const translateY = note.progress.interpolate({ inputRange: [0, 1], outputRange: [0, -180] })
          const opacity = note.progress.interpolate({
            inputRange: [0, 0.12, 0.8, 1],
            outputRange: [0, 1, 1, 0],
          })
          const scale = note.progress.interpolate({ inputRange: [0, 0.14, 1], outputRange: [0.65, 1, 0.8] })
          const rotate = note.rotation.interpolate({ inputRange: [-1, 1], outputRange: ['-28deg', '28deg'] })

          return (
            <Animated.View
              key={note.key}
              style={{
                bottom: 4,
                left: '50%',
                opacity,
                position: 'absolute',
                transform: [{ translateX: -70 }, { translateX: note.drift }, { translateY }, { rotate }, { scale }],
              }}
            >
              <SprayNote color={note.color} id={note.id} valueNgn={amountNgn / NOTE_COUNT} />
            </Animated.View>
          )
        })}
      </View>
      <Text style={{ color: '#617067', fontSize: 12 }}>
        ₦{amountThrown.toLocaleString('en-NG', { maximumFractionDigits: 2 })} thrown of ₦
        {amountNgn.toLocaleString('en-NG')}
      </Text>
      <Pressable
        accessibilityLabel={`Spray all remaining ${notesRemaining} notes. This is visual only and will not send another payment.`}
        accessibilityRole="button"
        disabled={notesRemaining === 0}
        onPress={() => launchNotes(notesRemaining, 'all')}
        style={{
          alignItems: 'center',
          backgroundColor: notesRemaining === 0 ? '#7C9085' : '#145C3A',
          borderRadius: 12,
          padding: 15,
        }}
      >
        <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
          {notesRemaining === 0 ? 'All notes sprayed' : 'Spray All'}
        </Text>
      </Pressable>
      {soundError ? <Text style={{ color: '#A12A25', fontSize: 12 }}>Sound unavailable: {soundError}</Text> : null}
    </View>
  )
}
