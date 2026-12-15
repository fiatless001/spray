import { useQuery } from '@tanstack/react-query'

import { getSolRate } from '@/features/party/data-access/party-api'

export function useGetSolRate(currency: string, enabled = true) {
  return useQuery({
    enabled,
    queryFn: () => getSolRate(currency),
    queryKey: ['sol-rate', currency.toLowerCase()],
    refetchInterval: enabled ? 60_000 : false,
    refetchOnMount: 'always',
    staleTime: 0,
  })
}
