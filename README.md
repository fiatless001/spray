# Spray

## Current step: post-payment spraying

Spray is a native Android party app. A celebrant creates a party linked to their Solana wallet and shares its QR or
short code. A guest joins with a display name, enters a whole-naira amount, sees a CoinGecko SOL/NGN quote, and can
approve one SOL transfer to the celebrant through Mobile Wallet Adapter. The backend checks the confirmed transaction
on Solana devnet before marking it paid.

The backend stores parties, quotes, and confirmed payments in SQLite. The transaction signature and quote each have a
database uniqueness rule, so retrying confirmation cannot count a payment twice. Set `SPRAY_DATABASE_PATH` to a
persistent mounted file path when hosting the backend, so records survive restarts.

### Run the backend

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --env-file .env
```

Keep `COINGECKO_API_KEY` and `COINGECKO_HOST` in `backend/.env`; never place the key in the mobile app or Git. The
CoinGecko Analyst key is sent to the Pro API from the backend. For an Android emulator, the app defaults to
`http://10.0.2.2:8000`. For a hosted backend, set `EXPO_PUBLIC_API_URL` to its HTTPS URL before building the app and
mount `SPRAY_DATABASE_PATH` on persistent storage.

### Test a payment on devnet

1. Start the backend with the `.env` file and start the Expo development client.
2. Connect the celebrant wallet, create a party, and share its code.
3. Connect the guest wallet, switch the app to Devnet, and join the party with a display name.
4. Fund only the guest wallet with devnet SOL from a Solana devnet faucet.
5. Enter a naira amount, review the live quote and recipient, then approve the single transfer in the wallet.
6. Wait for the backend to confirm the transaction. If confirmation is delayed, use **Check payment again**; do not
   send another transfer.

The app and backend never use mainnet for this payment. The payment is a standard SOL transfer, not a custom program.
The celebrant wallet must be a separate address from the guest wallet when testing.

### Throw visual notes

After a payment is confirmed, the guest can swipe up to throw original, fictional Spray notes or tap **Spray All**.
These animations, sounds, and vibrations are local effects only; they never create another payment. Placeholder sound
files live in `assets/sounds/`. Replace them with your own MP3s and update the matching asset paths in
`src/features/party/ui/party-ui-spray-animation.tsx`.

The SDK-matched audio, speech, sensors, and camera packages are installed to avoid another native rebuild for the next
features. Hype voice, shake-to-spray, and camera QR scanning are not part of this step.

This is an [Expo](https://expo.dev) development-client app template for Solana Mobile wallets. It uses
[@solana/kit](https://www.solanakit.com/) and [@wallet-ui/react-native-kit](https://wallet-ui.dev/) to connect to a
mobile wallet, read account state, and run example wallet actions.

## Technologies

- [@solana/kit](https://www.solanakit.com/)
- [@wallet-ui/react-native-kit](https://wallet-ui.dev/)
- [Expo](https://expo.dev)
- [HeroUI Native](https://heroui.com/docs/native)
- [Uniwind](https://uniwind.dev/) (Tailwind CSS for React Native)

## Included wallet flows

- Connect and disconnect a mobile wallet.
- Read the connected account balance and recent activity for the selected cluster.
- Show the connected wallet's primary `.skr` domain and a "Seeker verified" badge when it holds a Seeker Genesis Token.
- Sign a message with the connected account.
- Sign a memo transaction.
- Sign a Solana Sign-In payload.
- Sign and submit a memo transaction after checking the connected account can pay the transaction fee.

## Get started

1. Install dependencies.

   ```bash
   npm install
   ```

2. Build and run the Android development client.

   ```bash
   npm run android
   ```

This template depends on native modules and `expo-dev-client`, so use a development build instead of Expo Go.

You can start developing by editing the files inside the `src` directory. Expo Router routes live in `src/app`, and
feature code lives in `src/features`.

## Wallet and network notes

- Devnet and Testnet have default RPC URLs. Localhost and Mainnet are disabled until you add an RPC URL in
  Settings > Cluster.
- The `.skr` domain and Seeker Genesis Token lookups always read from mainnet through the public
  `https://api.mainnet-beta.solana.com` RPC, whichever cluster is selected.
- The app asks the selected mobile wallet to approve connection, message signing, sign-in, transaction signing, and
  transaction submission requests.
- The sign-and-send demo creates a Memo Program transaction with the text entered in the app. It checks the wallet
  balance for the estimated fee before submitting.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Solana documentation](https://solana.com/docs): Learn how to build on Solana.
- [Solana Kit documentation](https://www.solanakit.com/): Learn how to use the JavaScript SDK for Solana.
- [Uniwind documentation](https://uniwind.dev/): Learn how to style your app with Tailwind CSS.
- [Wallet UI documentation](https://wallet-ui.dev/): Learn how to build wallet-enabled Solana apps on web and mobile.
