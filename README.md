# Spray

Digital "money spraying" for parties, Nigerian owambe style, on Solana. Built for the Long Tail hackathon (Solana Mobile track).

At a Nigerian owambe, guests spray cash on the celebrant while the music plays. Spray brings that moment to your phone. A host opens a party, guests join with a QR code or short code, and every spray is a real Solana devnet payment to the celebrant, shown live on a leaderboard and a TV screen.

It works in any currency. A guest picks their own currency (naira, US dollars and more), sees a live CoinGecko quote, and the backend confirms the payment on-chain before it counts.

- Demo video: https://drive.google.com/drive/folders/1YXMKNCWDmfaGcsJZhOnSW-zBezYzO0JA?usp=sharing
- Download the Android APK: https://github.com/fiatless001/spray/releases/download/v1.0.0/app-release.apk
- Live backend: https://spray-kxxs.onrender.com
  
- - Note: the backend runs on a free Render plan. If the first request is slow, wait about a minute while it wakes up.

## Screenshots

<img width="410" height="880" alt="6-gift-book" src="https://github.com/user-attachments/assets/9eab87f7-7672-4d0c-be0f-abd914fe6fb9" />
<img width="410" height="880" alt="5-spray-done" src="https://github.com/user-attachments/assets/7c8c7f61-d38f-4620-95cd-3f6f2b4f9f3b" />
<img width="410" height="880" alt="4-spray-animation" src="https://github.com/user-attachments/assets/1e899359-66b0-4ba5-bb16-04d379f0251e" />
<img width="410" height="880" alt="3-join-party" src="https://github.com/user-attachments/assets/b06b8385-9800-402a-be93-59c23cfae93d" />
<img width="560" height="980" alt="2-party-code-qr" src="https://github.com/user-attachments/assets/ade23587-6ff9-4cd3-bd33-77de8e432260" />
<img width="560" height="980" alt="1-create-party" src="https://github.com/user-attachments/assets/1a46c3e4-86f5-4790-be08-7f04b2a96982" />

## What you can do

- Connect a Solana mobile wallet (Mobile Wallet Adapter) and sign in.
- **Host** a party: get a party code and a QR code, share it, and show the party on a TV.
- **Join** a party as a guest by scanning the QR code or typing the code.
- **Spray** the celebrant: swipe up to throw notes, or tap **Spray All**. Each spray is a real SOL transfer on devnet.
- Pay in any currency. The amount is converted with a live CoinGecko SOL quote, and the backend checks the confirmed transaction before it counts.
- Recover a payment if confirmation is delayed, without paying twice.
- Watch the **leaderboard** and the **Gift Book** on the Party screen.
- Open the **TV view** (`/tv/{code}`) so everyone at the party sees the sprays live.
- **End party** (host) and **Leave party** (guest).
- **Activity** tab with a Verify link for every payment (opens Solana Explorer).
- **Profile** tab with your wallet address (copy button), balance and currency picker.
- A "How it works" guide inside the app.

Guests with less than 500 naira (or the equivalent) can still join a party, but they cannot spray until they fund their wallet. The app shows a "fund your wallet" message with a copy button for their address. The host cannot join their own party.

## How it works

1. The host connects a wallet and creates a party. The backend gives it a short code.
2. Guests join with the code or QR and a display name.
3. A guest enters an amount in their currency and sees the live quote in SOL.
4. The guest approves one SOL transfer to the celebrant in their wallet.
5. The backend checks the confirmed transaction on Solana devnet. Each transaction signature and quote can only count once, so retrying cannot double count a payment.
6. The spray appears on the leaderboard, the Gift Book and the TV view.

The payment is a normal SOL transfer on **devnet**, not a custom program. No mainnet funds are used.

## Tech stack

**App**
- [Expo](https://expo.dev) React Native (development client), Expo Router
- [HeroUI Native](https://heroui.com/docs/native) and [Uniwind](https://uniwind.dev/) (Tailwind CSS for React Native)
- [@solana/kit](https://www.solanakit.com/) and [@wallet-ui/react-native-kit](https://wallet-ui.dev/) for Mobile Wallet Adapter

**Backend**
- FastAPI (`backend/main.py`, `backend/db.py`)
- Neon Postgres for parties, quotes and confirmed payments
- CoinGecko for SOL prices in many currencies
- Hosted on Render: https://spray-kxxs.onrender.com

Note: the backend runs on Render's free plan, so the very first request after a quiet period can take a little while to wake up.

## Run it yourself

### 1. Backend

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --env-file .env
```

Put your secrets in `backend/.env`. Never commit them.

- `COINGECKO_API_KEY` and `COINGECKO_HOST` for prices
- the Postgres connection string (see `backend/db.py` for the exact variable name)

### 2. App

1. Install dependencies.

   ```bash
   npm install
   ```

2. Create a `.env` file in the project root and point the app at a backend.

   ```
   EXPO_PUBLIC_API_URL=https://spray-kxxs.onrender.com
   ```

   For a local backend on an Android emulator, use `http://10.0.2.2:8000`.

3. Build and run the Android development client.

   ```bash
   npm run android
   ```

This project uses native modules and `expo-dev-client`, so use a development build instead of Expo Go.

### 3. Build a release APK

Windows, low memory friendly:

```bash
cd android
gradlew clean
gradlew assembleRelease --max-workers=1
```

The APK is created in `android/app/build/outputs/apk/release/`.

## Test a payment on devnet

1. Install a Solana mobile wallet on your phone, or use the Mock MWA wallet on an emulator.
2. Switch the wallet to **Devnet** and fund it with devnet SOL from a Solana devnet faucet.
3. Connect the host wallet in Spray and create a party.
4. On a second device (or second wallet), connect, join with the code or QR, and spray.
5. Approve the transfer in the wallet. If confirmation is slow, use the recovery option. Do not send a second payment.
6. Tap **Verify** in the Activity tab to see the transaction on Solana Explorer.

The host and guest must use different wallet addresses.

## Project structure

- `src/app`: Expo Router routes (tabs: Spray, Activity, Profile)
- `src/features/party`: host, join, spray, party screen, activity
- `src/features/wallet`: wallet connection, profile, balance
- `src/features/currency`: currency list, formatting and picker data
- `src/features/shell`: shared UI (header, cards, buttons, theme)
- `backend`: FastAPI server

## License

Built for the Long Tail hackathon.
