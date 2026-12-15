import { Text, View } from 'react-native'

import { formatMoney } from '@/features/currency/data-access/format-money'

const NOTE_VARIANTS = [
  { backgroundColor: '#0F5C3A', foregroundColor: '#F2C14E' },
  { backgroundColor: '#F2C14E', foregroundColor: '#0F5C3A' },
  { backgroundColor: '#FFF6DC', foregroundColor: '#0F5C3A' },
]

function NoteOrnament({ foregroundColor, side }: { foregroundColor: string; side: 'left' | 'right' }) {
  return (
    <View
      pointerEvents="none"
      style={{
        height: 52,
        left: side === 'left' ? 10 : undefined,
        position: 'absolute',
        right: side === 'right' ? 10 : undefined,
        top: 19,
        width: 52,
      }}
    >
      {[52, 40, 28, 16, 5].map((size) => (
        <View
          key={size}
          style={{
            alignSelf: 'center',
            borderColor: foregroundColor,
            borderRadius: size / 2,
            borderWidth: 1,
            height: size,
            opacity: 0.65,
            position: 'absolute',
            top: (52 - size) / 2,
            width: size,
          }}
        />
      ))}
    </View>
  )
}

export function PartyUiSprayNote({
  value,
  currencyCode,
  variant,
}: {
  value: number
  currencyCode: string
  variant: number
}) {
  const colors = NOTE_VARIANTS[variant % NOTE_VARIANTS.length]

  return (
    <View
      style={{
        backgroundColor: colors.backgroundColor,
        borderRadius: 10,
        elevation: 5,
        height: 90,
        shadowColor: '#000000',
        shadowOffset: { height: 3, width: 0 },
        shadowOpacity: 0.24,
        shadowRadius: 5,
        width: 180,
      }}
    >
      <View
        pointerEvents="none"
        style={{
          borderColor: colors.foregroundColor,
          borderRadius: 7,
          borderWidth: 1,
          bottom: 4,
          left: 4,
          opacity: 0.8,
          position: 'absolute',
          right: 4,
          top: 4,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          borderColor: colors.foregroundColor,
          borderRadius: 5,
          borderWidth: 1,
          bottom: 8,
          left: 8,
          opacity: 0.65,
          position: 'absolute',
          right: 8,
          top: 8,
        }}
      />
      <NoteOrnament foregroundColor={colors.foregroundColor} side="left" />
      <NoteOrnament foregroundColor={colors.foregroundColor} side="right" />
      <View
        style={{
          alignItems: 'center',
          bottom: 13,
          justifyContent: 'center',
          left: 0,
          position: 'absolute',
          right: 0,
          top: 13,
        }}
      >
        <Text style={{ color: colors.foregroundColor, fontSize: 8, fontWeight: '900', letterSpacing: 2 }}>SPRAY</Text>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={{ color: colors.foregroundColor, fontSize: 24, fontWeight: '900', maxWidth: 145 }}
        >
          {formatMoney(value, currencyCode)}
        </Text>
        <Text style={{ color: colors.foregroundColor, fontSize: 8, fontWeight: '900', letterSpacing: 2 }}>OWAMBE</Text>
      </View>
    </View>
  )
}
