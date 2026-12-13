import type { Account } from '@wallet-ui/react-native-kit'
import {
  address,
  appendTransactionMessageInstruction,
  assertIsTransactionMessageWithSingleSendingSigner,
  compileTransactionMessage,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Decoder,
  getCompiledTransactionMessageEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  type Address,
  type TransactionMessageBytesBase64,
  type TransactionSendingSigner,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'

import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { assertCanPayTransactionFee } from '@/features/wallet/util/assert-can-pay-transaction-fee'

export async function executePartyPayment({
  account,
  amountLamports,
  celebrantWallet,
  client,
  getTransactionSigner,
}: {
  account: Account
  amountLamports: string
  celebrantWallet: string
  client: SolanaClient
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
}): Promise<string> {
  if (!/^[1-9]\d*$/.test(amountLamports)) {
    throw new Error('The quoted payment amount is invalid. Request a fresh quote.')
  }

  const transferLamports = BigInt(amountLamports)
  const {
    context: { slot: minContextSlot },
    value: latestBlockhash,
  } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const transactionSigner = getTransactionSigner(account.address, minContextSlot)
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (transactionMessage) => setTransactionMessageFeePayerSigner(transactionSigner, transactionMessage),
    (transactionMessage) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, transactionMessage),
    (transactionMessage) =>
      appendTransactionMessageInstruction(
        getTransferSolInstruction({
          source: transactionSigner,
          destination: address(celebrantWallet),
          amount: transferLamports,
        }),
        transactionMessage,
      ),
  )

  assertIsTransactionMessageWithSingleSendingSigner(message)
  const encodedMessage = getCompiledTransactionMessageEncoder().encode(compileTransactionMessage(message))
  const [{ value: balance }, { value: fee }] = await Promise.all([
    client.rpc.getBalance(transactionSigner.address, { commitment: 'confirmed' }).send(),
    client.rpc
      .getFeeForMessage(getBase64Decoder().decode(encodedMessage) as TransactionMessageBytesBase64, {
        commitment: 'confirmed',
      })
      .send(),
  ])
  assertCanPayTransactionFee({ balance, fee })

  if (fee === null || balance < fee + transferLamports) {
    throw new Error('Not enough devnet SOL for this payment and the transaction fee.')
  }

  const signatureBytes = await signAndSendTransactionMessageWithSigners(message)
  const signature = getBase58Decoder().decode(signatureBytes)
  if (!signature) {
    throw new Error('The wallet submitted the transaction but returned no signature.')
  }
  return signature
}
