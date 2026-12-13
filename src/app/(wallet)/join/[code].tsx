import { useLocalSearchParams } from 'expo-router'

import { PartyFeatureEntry } from '@/features/party/party-feature-entry'

export default function JoinPartyRoute() {
  const { code } = useLocalSearchParams<{ code?: string | string[] }>()
  const initialCode = Array.isArray(code) ? code[0] : code

  return <PartyFeatureEntry initialCode={initialCode} joinOnly />
}
