import type { Address } from '@solana/kit'
import type { SolanaCluster } from '@wallet-ui/react-native-kit'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { createSolanaClient } from '@/features/cluster/data-access/create-solana-client'

export function useGetBalance(address: Address | undefined, targetCluster?: SolanaCluster) {
  const { client, cluster } = useAppCluster()
  const balanceCluster = targetCluster ?? cluster
  const balanceClient = useMemo(
    () => (targetCluster ? createSolanaClient(targetCluster) : client),
    [client, targetCluster],
  )

  return useQuery({
    enabled: Boolean(address),
    queryFn: async () => {
      if (!address) throw new Error('A wallet address is required to load the balance.')
      return await balanceClient.rpc.getBalance(address, { commitment: 'confirmed' }).send()
    },
    queryKey: ['get-balance', balanceCluster.id, balanceCluster.url, address],
  })
}
