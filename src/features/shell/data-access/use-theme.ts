import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind } from 'uniwind'

import { SprayColors } from '@/features/shell/ui/shell-ui-components'

export type Theme = 'dark' | 'light' | 'system'
export type ThemeOption = { label: string; name: Theme }

const ACTIVE_TINT = '#0F5C3A'
const FG_LIGHT = '#10231A'
const MUTED_LIGHT = '#66756C'

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  activeTheme: Theme
  backgroundColor: string
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
}

export function setTheme(_theme: Theme) {
  Uniwind.setTheme('light')
}

export function useTheme(): UseThemeResult {
  const backgroundColor = SprayColors.background
  const foregroundColor = FG_LIGHT
  const mutedColor = MUTED_LIGHT

  useEffect(() => {
    Uniwind.setTheme('light')
    SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined)
  }, [backgroundColor])

  return {
    activeTheme: 'light',
    backgroundColor,
    foregroundColor,
    iconColor: { default: mutedColor, selected: ACTIVE_TINT },
    indicatorColor: '#E8F1EB',
    isDark: false,
    isLight: true,
    mutedColor,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor },
      headerTitleAlign: 'left',
      headerTintColor: ACTIVE_TINT,
      headerTitleStyle: { color: foregroundColor },
    },
    theme: 'light',
    themes,
    tintColor: ACTIVE_TINT,
  }
}
