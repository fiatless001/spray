import Ionicons from '@expo/vector-icons/Ionicons'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState, type RefObject } from 'react'
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native'

import { SprayColors } from '@/features/shell/ui/shell-ui-components'

const HOW_IT_WORKS_STORAGE_KEY = 'how-it-works-seen'

const guideSteps = [
  {
    description: 'Create a party and share its code or QR.',
    icon: 'people-outline',
    title: 'Host a party',
  },
  {
    description: 'Guests scan the QR or enter the code to join.',
    icon: 'qr-code-outline',
    title: 'Guests join',
  },
  {
    description: 'Choose an amount in your currency; we convert it to SOL and send it to the host instantly.',
    icon: 'cash-outline',
    title: 'Spray',
  },
  {
    description: 'Live leaderboard in-app or on TV, with a Solana Verify link for every spray.',
    icon: 'podium-outline',
    title: 'Everyone sees it',
  },
] as const

export async function hasSeenHowItWorks(walletAddress: string) {
  return (await AsyncStorage.getItem(`${HOW_IT_WORKS_STORAGE_KEY}:${walletAddress}`)) === 'true'
}

export async function markHowItWorksSeen(walletAddress: string) {
  await AsyncStorage.setItem(`${HOW_IT_WORKS_STORAGE_KEY}:${walletAddress}`, 'true')
}

export function PartyUiHowItWorks({
  onDismiss,
  targetRef,
  visible,
}: {
  onDismiss: () => void
  targetRef: RefObject<ViewInstance | null>
  visible: boolean
}) {
  const { height: windowHeight, width: windowWidth } = useWindowDimensions()
  const cardWidth = Math.min(windowWidth - 40, 440)
  const cardRef = useRef<ViewInstance | null>(null)
  const isDismissing = useRef(false)
  const scrollRef = useRef<ScrollViewInstance | null>(null)
  const [activeStep, setActiveStep] = useState(0)
  const scale = useSharedValue(1)
  const opacity = useSharedValue(1)
  const translateX = useSharedValue(0)
  const translateY = useSharedValue(0)
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: translateX.get() }, { translateY: translateY.get() }, { scale: scale.get() }],
  }))

  useEffect(() => {
    if (!visible) return
    isDismissing.current = false
    scale.set(1)
    opacity.set(1)
    translateX.set(0)
    translateY.set(0)
  }, [opacity, scale, translateX, translateY, visible])

  function completeDismiss() {
    setActiveStep(0)
    scrollRef.current?.scrollTo({ animated: false, x: 0 })
    isDismissing.current = false
    onDismiss()
  }

  function dismiss() {
    if (isDismissing.current) return
    isDismissing.current = true

    function animateToTarget(cardX: number, cardY: number, cardWidth: number, cardHeight: number) {
      const cardCenterX = cardX + cardWidth / 2
      const cardCenterY = cardY + cardHeight / 2
      const animate = (targetX: number, targetY: number) => {
        scale.set(withTiming(0.12, { duration: 350, easing: Easing.inOut(Easing.ease) }))
        translateX.set(withTiming(targetX - cardCenterX, { duration: 350, easing: Easing.inOut(Easing.ease) }))
        translateY.set(withTiming(targetY - cardCenterY, { duration: 350, easing: Easing.inOut(Easing.ease) }))
        opacity.set(
          withTiming(0, { duration: 350, easing: Easing.inOut(Easing.ease) }, (finished) => {
            if (finished) runOnJS(completeDismiss)()
          }),
        )
      }

      if (targetRef.current) {
        targetRef.current.measureInWindow((targetX, targetY, targetWidth, targetHeight) => {
          animate(targetX + targetWidth / 2, targetY + targetHeight / 2)
        })
      } else {
        animate(windowWidth - 38, 56)
      }
    }

    if (cardRef.current) {
      cardRef.current.measureInWindow(animateToTarget)
    } else {
      animateToTarget(windowWidth / 2 - cardWidth / 2, windowHeight / 2 - 150, cardWidth, 300)
    }
  }

  function handleScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setActiveStep(Math.round(event.nativeEvent.contentOffset.x / cardWidth))
  }

  function goToNextStep() {
    scrollRef.current?.scrollTo({ animated: true, x: cardWidth * (activeStep + 1) })
  }

  return (
    <Modal animationType="none" onRequestClose={dismiss} statusBarTranslucent transparent visible={visible}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: 'rgba(5, 24, 15, 0.72)',
          flex: 1,
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <Animated.View ref={cardRef} style={[{ alignItems: 'center', gap: 12, width: cardWidth }, animatedStyle]}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ color: SprayColors.white, fontSize: 20, fontWeight: '900' }}>How it works</Text>
            <Text style={{ color: '#D6E8DD', fontSize: 14 }}>A quick guide to Spray</Text>
          </View>

          <ScrollView
            horizontal
            pagingEnabled
            ref={scrollRef}
            showsHorizontalScrollIndicator={false}
            style={{ width: cardWidth }}
            onMomentumScrollEnd={handleScrollEnd}
          >
            {guideSteps.map((step) => (
              <View
                key={step.title}
                style={{
                  alignItems: 'center',
                  backgroundColor: SprayColors.white,
                  borderRadius: 20,
                  gap: 12,
                  justifyContent: 'center',
                  minHeight: 190,
                  padding: 20,
                  width: cardWidth,
                }}
              >
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: SprayColors.green,
                    borderRadius: 18,
                    height: 56,
                    justifyContent: 'center',
                    width: 56,
                  }}
                >
                  <Ionicons color={SprayColors.gold} name={step.icon} size={28} />
                </View>
                <Text style={{ color: SprayColors.text, fontSize: 20, fontWeight: '900', textAlign: 'center' }}>
                  {step.title}
                </Text>
                <Text style={{ color: SprayColors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>
                  {step.description}
                </Text>
              </View>
            ))}
          </ScrollView>

          <View accessibilityLabel={`Step ${activeStep + 1} of 4`} style={{ flexDirection: 'row', gap: 8 }}>
            {guideSteps.map((step, index) => (
              <View
                key={step.title}
                style={{
                  backgroundColor: index === activeStep ? SprayColors.gold : 'rgba(255,255,255,0.42)',
                  borderRadius: 4,
                  height: 8,
                  width: index === activeStep ? 22 : 8,
                }}
              />
            ))}
          </View>

          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            {activeStep === guideSteps.length - 1 ? null : (
              <Pressable accessibilityRole="button" onPress={dismiss} style={{ padding: 10 }}>
                <Text style={{ color: SprayColors.white, fontSize: 14, fontWeight: '700' }}>Skip</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={activeStep === guideSteps.length - 1 ? dismiss : goToNextStep}
              style={{
                alignItems: 'center',
                backgroundColor: SprayColors.green,
                borderRadius: 24,
                height: 40,
                justifyContent: 'center',
                paddingHorizontal: 18,
              }}
            >
              <Text style={{ color: SprayColors.white, fontSize: 14, fontWeight: '800' }}>
                {activeStep === guideSteps.length - 1 ? 'Get started' : 'Next'}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  )
}
