import { useQuery } from '@tanstack/react-query'

import { getSolNgnRate } from '@/features/party/data-access/party-api'

const RATE_REFRESH_MS = 5 * 60 * 1000

export function useGetSolNgnRate(enabled = true) {
  return useQuery({
    enabled,
    queryFn: getSolNgnRate,
    queryKey: ['sol-ngn-rate'],
    refetchInterval: RATE_REFRESH_MS,
    staleTime: RATE_REFRESH_MS,
  })
}
