import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router/js-tabs'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { SprayColors } from '@/features/shell/ui/shell-ui-components'

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

function AppTabs() {
  const { backgroundColor, isDark, mutedColor, tintColor } = useTheme()
  const insets = useSafeAreaInsets()

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor },
        tabBarActiveBackgroundColor: isDark ? '#1B3A2A' : '#E8F1EB',
        tabBarActiveTintColor: isDark ? tintColor : SprayColors.green,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: mutedColor,
        tabBarItemStyle: {
          borderRadius: 20,
          marginHorizontal: 8,
          marginVertical: 6,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        tabBarStyle: {
          backgroundColor,
          borderTopColor: isDark ? '#1F2937' : '#E5E7EB',
          height: 64 + insets.bottom,
          paddingBottom: insets.bottom + 4,
          paddingTop: 4,
        },
      }}
    >
      <Tabs.Screen
        name="(wallet)"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'wallet' : 'wallet-outline'} size={size} />
          ),
          title: 'Spray',
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'time' : 'time-outline'} size={size} />
          ),
          title: 'Activity',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'person' : 'person-outline'} size={size} />
          ),
          title: 'Profile',
        }}
      />
      <Tabs.Screen
        name="tools"
        options={{
          href: null,
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'construct' : 'construct-outline'} size={size} />
          ),
          title: 'Tools',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          href: null,
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons color={color as string} name={focused ? 'settings' : 'settings-outline'} size={size} />
          ),
          title: 'Settings',
        }}
      />
    </Tabs>
  )
}
