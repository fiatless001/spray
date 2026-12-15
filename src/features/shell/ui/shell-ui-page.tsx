import { ScrollView, View } from 'react-native'
import { useState, type PropsWithChildren, type ReactNode } from 'react'
import { cn } from 'heroui-native/utils'

import { SprayColors } from '@/features/shell/ui/shell-ui-components'

type ScrollMode = 'content' | 'always' | 'default'

type ShellUiPageProps = PropsWithChildren<{
  centered?: boolean
  contentClassName?: string
  contentContainerClassName?: string
  header?: ReactNode
  scrollMode?: ScrollMode
}>

export function ShellUiPage({
  centered,
  contentClassName,
  contentContainerClassName,
  header,
  scrollMode = 'default',
  children,
}: ShellUiPageProps) {
  const [layoutHeight, setLayoutHeight] = useState(0)
  const [contentHeight, setContentHeight] = useState(0)
  const scrollEnabled = scrollMode !== 'content' || contentHeight > layoutHeight

  return (
    <View className="flex-1" style={{ backgroundColor: SprayColors.background }}>
      <ScrollView
        alwaysBounceVertical={scrollMode === 'default'}
        bounces={scrollMode === 'default'}
        className="flex-1"
        onContentSizeChange={(_width, height) => setContentHeight(height)}
        onLayout={(event) => setLayoutHeight(event.nativeEvent.layout.height)}
        overScrollMode={scrollMode === 'default' ? 'always' : 'never'}
        scrollEnabled={scrollEnabled}
        showsVerticalScrollIndicator={scrollMode !== 'content' || scrollEnabled}
        style={{ backgroundColor: SprayColors.background }}
        contentContainerStyle={{ backgroundColor: SprayColors.background, flexGrow: 1, paddingBottom: 20 }}
        contentContainerClassName={cn(
          header ? 'px-4 pb-2' : 'gap-6 px-4 py-2',
          {
            'flex-grow justify-center ': centered,
          },
          contentContainerClassName,
        )}
        contentInsetAdjustmentBehavior="automatic"
      >
        {header ? (
          <>
            <View
              pointerEvents="none"
              style={{
                backgroundColor: SprayColors.green,
                height: 300,
                left: -16,
                position: 'absolute',
                right: -16,
                top: -300,
              }}
            />
            <View style={{ marginHorizontal: -16 }}>{header}</View>
          </>
        ) : null}
        <View className={cn('gap-6', contentClassName)} style={header ? { paddingTop: 8 } : undefined}>
          {children}
        </View>
      </ScrollView>
    </View>
  )
}
