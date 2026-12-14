import { ScrollView, View } from 'react-native'
import type { PropsWithChildren, ReactNode } from 'react'
import { cn } from 'heroui-native/utils'

import { SprayColors } from '@/features/shell/ui/shell-ui-components'

type ShellUiPageProps = PropsWithChildren<{
  centered?: boolean
  contentClassName?: string
  contentContainerClassName?: string
  header?: ReactNode
}>

export function ShellUiPage({
  centered,
  contentClassName,
  contentContainerClassName,
  header,
  children,
}: ShellUiPageProps) {
  return (
    <View className="flex-1" style={{ backgroundColor: SprayColors.background }}>
      {header}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1 }}
        contentContainerClassName={cn(
          'gap-6 px-4 py-2',
          {
            'flex-grow justify-center ': centered,
          },
          contentContainerClassName,
        )}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View className={cn('gap-6', contentClassName)}>{children}</View>
      </ScrollView>
    </View>
  )
}
