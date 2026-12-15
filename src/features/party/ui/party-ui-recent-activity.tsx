import Ionicons from '@expo/vector-icons/Ionicons'
import * as Linking from 'expo-linking'
import { Pressable, Text, View } from 'react-native'

import { useGetWalletActivity } from '@/features/party/data-access/use-get-wallet-activity'
import type { WalletActivity } from '@/features/party/data-access/party-api'
import { useCurrency } from '@/features/currency/data-access/currency-context'
import { formatMoney } from '@/features/currency/data-access/format-money'
import { Card, SprayColors } from '@/features/shell/ui/shell-ui-components'

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  month: 'short',
})

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
})

function activityTitle(type: WalletActivity['type']) {
  switch (type) {
    case 'spray_sent':
      return 'Spray sent'
    case 'spray_received':
      return 'Spray received'
    case 'party_hosted':
      return 'Party hosted'
    case 'party_joined':
      return 'Party joined'
  }
}

function activityIcon(type: WalletActivity['type']): 'arrow-up' | 'arrow-down' | 'sparkles' | 'people' {
  switch (type) {
    case 'spray_sent':
      return 'arrow-up'
    case 'spray_received':
      return 'arrow-down'
    case 'party_hosted':
      return 'sparkles'
    case 'party_joined':
      return 'people'
  }
}

function ActivityItem({ item, compact = false }: { item: WalletActivity; compact?: boolean }) {
  useCurrency()
  const partyName = item.party_name || item.party_code
  const signature = item.signature
  const hasAmount =
    (item.type === 'spray_sent' || item.type === 'spray_received') &&
    item.amount_ngn !== null &&
    item.sol_amount !== null
  const amountPrefix = item.type === 'spray_sent' ? '-' : '+'
  const amountColor = item.type === 'spray_received' ? SprayColors.green : SprayColors.text
  const timestampDate = new Date(item.timestamp)
  const timestamp = Number.isNaN(timestampDate.getTime()) ? 'Unknown date' : dateTimeFormatter.format(timestampDate)

  return (
    <View
      style={{
        backgroundColor: '#F4F7F5',
        borderRadius: 14,
        minHeight: compact ? 48 : 64,
        paddingHorizontal: 10,
        paddingVertical: compact ? 6 : 10,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: compact ? 36 : 42 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: '#E8F1EB',
            borderRadius: 18,
            height: compact ? 32 : 36,
            justifyContent: 'center',
            width: compact ? 32 : 36,
          }}
        >
          <Ionicons color={SprayColors.green} name={activityIcon(item.type)} size={compact ? 16 : 18} />
        </View>
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: SprayColors.text, fontSize: 15, fontWeight: '600' }}>
            {activityTitle(item.type)}
          </Text>
          <Text numberOfLines={1} style={{ color: SprayColors.muted, fontSize: 12 }}>
            {partyName ? `${partyName} - ${timestamp}` : timestamp}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          {hasAmount ? (
            <>
              <Text
                numberOfLines={1}
                style={{ color: amountColor, fontSize: 15, fontWeight: '600', textAlign: 'right' }}
              >
                {amountPrefix}
                {formatMoney(item.fiat_amount ?? item.amount_ngn ?? 0, item.currency ?? 'NGN')}
              </Text>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                <Text numberOfLines={1} style={{ color: SprayColors.muted, fontSize: 12 }}>
                  {Number(item.sol_amount).toFixed(4)} SOL
                </Text>
                {signature ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="Verify transaction"
                    onPress={() =>
                      void Linking.openURL(
                        `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`,
                      )
                    }
                    hitSlop={4}
                    style={{
                      alignItems: 'center',
                      backgroundColor: '#E8F1EB',
                      borderRadius: 12,
                      flexDirection: 'row',
                      gap: 3,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                    }}
                  >
                    <Ionicons color={SprayColors.green} name="open-outline" size={11} />
                    <Text style={{ color: SprayColors.green, fontSize: 10, fontWeight: '700' }}>Verify</Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : null}
          {!hasAmount && signature ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Verify transaction"
              onPress={() =>
                void Linking.openURL(`https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`)
              }
              hitSlop={4}
              style={{
                alignItems: 'center',
                backgroundColor: '#E8F1EB',
                borderRadius: 12,
                flexDirection: 'row',
                gap: 3,
                paddingHorizontal: 7,
                paddingVertical: 3,
              }}
            >
              <Ionicons color={SprayColors.green} name="open-outline" size={12} />
              <Text style={{ color: SprayColors.green, fontSize: 10, fontWeight: '700' }}>Verify</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  )
}

function getActivityDateKey(timestamp: string) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return 'unknown'

  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function groupActivityByDate(items: WalletActivity[]) {
  const groups = new Map<string, WalletActivity[]>()

  for (const item of items) {
    const key = getActivityDateKey(item.timestamp)
    const group = groups.get(key)
    if (group) {
      group.push(item)
    } else {
      groups.set(key, [item])
    }
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)

  return Array.from(groups, ([key, groupItems]) => {
    if (key === 'unknown') return { dateKey: key, items: groupItems, title: 'Unknown date' }

    const date = new Date(groupItems[0].timestamp)
    const day = new Date(date)
    day.setHours(0, 0, 0, 0)
    const title =
      day.getTime() === today.getTime()
        ? 'Today'
        : day.getTime() === yesterday.getTime()
          ? 'Yesterday'
          : dateFormatter.format(date)

    return { dateKey: key, items: groupItems, title }
  })
}

export function PartyUiActivityItems({ items, compact = false }: { items: WalletActivity[]; compact?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      {items.map((item, index) => (
        <ActivityItem
          compact={compact}
          key={`${item.type}-${item.signature ?? item.party_code}-${item.timestamp}-${index}`}
          item={item}
        />
      ))}
    </View>
  )
}

export function PartyUiActivitySkeletonList({ count = 3, compact = false }: { count?: number; compact?: boolean }) {
  return (
    <View accessibilityLabel="Loading activity" accessible style={{ gap: compact ? 6 : 8 }}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={{
            backgroundColor: '#F4F7F5',
            borderRadius: 14,
            flexDirection: 'row',
            gap: 10,
            minHeight: compact ? 48 : 64,
            padding: compact ? 6 : 10,
          }}
        >
          <View
            style={{
              backgroundColor: '#E8F1EB',
              borderRadius: 18,
              height: compact ? 32 : 36,
              width: compact ? 32 : 36,
            }}
          />
          <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
            <View style={{ backgroundColor: '#E5ECE7', borderRadius: 4, height: 12, width: '58%' }} />
            <View style={{ backgroundColor: '#E5ECE7', borderRadius: 4, height: 10, width: '78%' }} />
          </View>
          <View style={{ alignSelf: 'center', backgroundColor: '#E5ECE7', borderRadius: 4, height: 12, width: 54 }} />
        </View>
      ))}
    </View>
  )
}

export function PartyUiEmptyActivity({ large = false }: { large?: boolean }) {
  if (large) {
    return (
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 36 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: '#E8F1EB',
            borderRadius: 36,
            height: 72,
            justifyContent: 'center',
            width: 72,
          }}
        >
          <Ionicons color={SprayColors.green} name="sparkles-outline" size={32} />
        </View>
        <Text style={{ color: SprayColors.text, fontSize: 17, fontWeight: '800' }}>No sprays yet</Text>
        <Text style={{ color: SprayColors.muted, fontSize: 13, textAlign: 'center' }}>
          Host or join a party to get started
        </Text>
      </View>
    )
  }

  return (
    <View style={{ alignItems: 'center', gap: 6, paddingVertical: 10 }}>
      <Ionicons color={SprayColors.green} name="sparkles-outline" size={20} />
      <Text style={{ color: SprayColors.text, fontSize: 14, fontWeight: '700' }}>No sprays yet</Text>
      <Text style={{ color: SprayColors.muted, fontSize: 12, textAlign: 'center' }}>
        Host or join a party to get started
      </Text>
    </View>
  )
}

export function PartyUiGroupedActivityItems({ items }: { items: WalletActivity[] }) {
  const groups = groupActivityByDate(items)

  return (
    <View style={{ gap: 18 }}>
      {groups.map((group) => (
        <View key={group.dateKey} style={{ gap: 8 }}>
          <Text style={{ color: SprayColors.muted, fontSize: 13, fontWeight: '800' }}>{group.title}</Text>
          <PartyUiActivityItems items={group.items} />
        </View>
      ))}
    </View>
  )
}

export function PartyUiRecentActivity({
  walletAddress,
  onViewAll,
  limit = 3,
  compact = false,
}: {
  walletAddress: string | null
  onViewAll: () => void
  limit?: number
  compact?: boolean
}) {
  const activity = useGetWalletActivity(walletAddress, limit)

  return (
    <Card
      style={{
        flex: 1,
        gap: compact ? 8 : 12,
        minHeight: 0,
        padding: compact ? 12 : 18,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: SprayColors.text, fontSize: 18, fontWeight: '900' }}>Recent activity</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onViewAll}
          style={{
            backgroundColor: '#E8F1EB',
            borderRadius: 18,
            paddingHorizontal: 13,
            paddingVertical: 9,
          }}
        >
          <Text style={{ color: SprayColors.green, fontSize: 13, fontWeight: '800' }}>View all</Text>
        </Pressable>
      </View>
      {activity.isLoading ? (
        <PartyUiActivitySkeletonList compact={compact} count={limit} />
      ) : activity.isError ? (
        <Text style={{ color: '#A12A2A', fontSize: 13 }}>
          {activity.error instanceof Error ? activity.error.message : 'Could not load recent activity.'}
        </Text>
      ) : activity.data?.length ? (
        <PartyUiActivityItems compact={compact} items={activity.data.slice(0, limit)} />
      ) : (
        <PartyUiEmptyActivity />
      )}
    </Card>
  )
}
