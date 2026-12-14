import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react'
import type { TextInputProps, ViewStyle } from 'react-native'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export const SprayColors = {
  background: '#F6F8F7',
  dark: '#0A3D27',
  gold: '#F2C14E',
  green: '#0F5C3A',
  muted: '#66756C',
  text: '#10231A',
  white: '#FFFFFF',
} as const

type IconName = ComponentProps<typeof Ionicons>['name']

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  right?: ReactNode
}) {
  const insets = useSafeAreaInsets()

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: SprayColors.green,
        borderBottomLeftRadius: 28,
        borderBottomRightRadius: 28,
        flexDirection: 'row',
        gap: 12,
        minHeight: 92,
        paddingHorizontal: 20,
        paddingBottom: 18,
        paddingTop: Math.max(18, insets.top + 10),
      }}
    >
      {onBack ? (
        <Pressable accessibilityLabel="Go back" accessibilityRole="button" hitSlop={10} onPress={onBack}>
          <Ionicons color={SprayColors.white} name="arrow-back" size={24} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: SprayColors.white, fontSize: 22, fontWeight: '800' }}>{title}</Text>
        {subtitle ? <Text style={{ color: '#D6E8DD', fontSize: 13 }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  )
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return (
    <View
      style={[
        {
          backgroundColor: SprayColors.white,
          borderRadius: 20,
          elevation: 3,
          gap: 12,
          padding: 18,
          shadowColor: '#0A3D27',
          shadowOffset: { height: 5, width: 0 },
          shadowOpacity: 0.08,
          shadowRadius: 14,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  icon,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  variant?: 'primary' | 'soft' | 'outline'
  icon?: IconName
}) {
  const backgroundColor = variant === 'primary' ? SprayColors.green : variant === 'soft' ? '#E8F1EB' : 'transparent'
  const foregroundColor = variant === 'primary' ? SprayColors.white : SprayColors.green

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor,
        borderColor: variant === 'outline' ? '#C9D8CE' : backgroundColor,
        borderRadius: 28,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        height: 52,
        justifyContent: 'center',
        opacity: disabled ? 0.55 : 1,
        paddingHorizontal: 20,
      }}
    >
      {icon ? <Ionicons color={foregroundColor} name={icon} size={20} /> : null}
      <Text style={{ color: foregroundColor, fontSize: 16, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  )
}

export function Input({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="#849188"
      style={[
        {
          backgroundColor: SprayColors.white,
          borderColor: '#DCE5DF',
          borderRadius: 16,
          borderWidth: 1,
          color: SprayColors.text,
          fontSize: 16,
          minHeight: 52,
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        style,
      ]}
      {...props}
    />
  )
}

export function ListRow({
  title,
  subtitle,
  amount,
  icon,
  initial,
  onPress,
  highlighted = false,
}: {
  title: string
  subtitle?: string
  amount?: string
  icon?: IconName
  initial?: string
  onPress?: () => void
  highlighted?: boolean
}) {
  const content = (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: highlighted ? '#FFF8E5' : SprayColors.white,
        borderColor: highlighted ? '#F0D88F' : '#E5ECE7',
        borderRadius: 18,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 72,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: highlighted ? '#F6E5B6' : '#E8F1EB',
          borderRadius: 22,
          height: 42,
          justifyContent: 'center',
          width: 42,
        }}
      >
        {icon ? (
          <Ionicons color={SprayColors.green} name={icon} size={20} />
        ) : (
          <Text style={{ color: SprayColors.green, fontSize: 15, fontWeight: '800' }}>
            {(initial ?? title.slice(0, 1)).toUpperCase()}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text numberOfLines={1} style={{ color: SprayColors.text, fontSize: 15, fontWeight: '800' }}>
          {title}
        </Text>
        {subtitle ? <Text style={{ color: SprayColors.muted, fontSize: 12, lineHeight: 17 }}>{subtitle}</Text> : null}
      </View>
      {amount ? <Text style={{ color: SprayColors.green, fontSize: 14, fontWeight: '900' }}>{amount}</Text> : null}
    </View>
  )

  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    content
  )
}
