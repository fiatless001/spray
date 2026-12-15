import { useQuery } from '@tanstack/react-query'

import { getWalletActivity } from '@/features/party/data-access/party-api'

export function useGetWalletActivity(walletAddress: string | null, limit?: number) {
  return useQuery({
    enabled: walletAddress !== null,
    queryFn: () => {
      if (walletAddress === null) {
        throw new Error('Connect a wallet to load activity.')
      }
      return getWalletActivity(walletAddress, limit)
    },
    queryKey: ['wallet-activity', walletAddress, limit],
  })
}
