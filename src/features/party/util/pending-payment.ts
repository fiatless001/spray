import { createMMKV } from 'react-native-mmkv'

import { confirmPayment } from '@/features/party/data-access/party-api'

const notes = createMMKV({ id: 'pending-payments' })

export function savePendingPayment(quoteId: string, signature: string) {
  notes.set(signature, quoteId)
}

export async function retryPendingPayments() {
  for (const signature of notes.getAllKeys()) {
    const quoteId = notes.getString(signature)
    if (!quoteId) continue
    try {
      const { status } = await confirmPayment(quoteId, signature)
      if (status === 'confirmed') notes.remove(signature)
    } catch {
      // Keep the note and try again next time.
    }
  }
}