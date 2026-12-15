# MemeQuant

**Half the trenches is fake.** In our sample of fresh Pump.fun tokens, about 46% of the buy volume comes from bots, copy traders and wallet clusters run by the same people. In roughly half of all tokens they make up most of the first minute. MemeQuant shows you who they are, how much they hold and what they did last time, in the app and live next to your Axiom chart.

Built for **Long Tail: a CoinGecko API Hackathon on Solana** (Superteam Earn, 1–15 December 2026) · track **Analytics, Data & Media**.

- **Live app:** https://51-20-127-61.sslip.io/ (hosted on AWS, live Solana stream + CoinGecko data; extension download included)
- **Static demo (backup):** https://claude.ai/artifact/EZFiTYCcHycFbf8iaXvXrk (read-only snapshot of real data; Axiom Live replays a recorded token)
- **Demo video (≤3 min):** https://x.com/snoxitrenching/status/2132604623622140170
- **Market data:** [Data by CoinGecko API](https://www.coingecko.com/en/api) · **on-chain data:** Solana RPC

![Landing](docs/screenshots/1-landing.jpg)

## What you can use it for

| | |
|---|---|
| **Research a wallet** | Track record, operator cluster, side wallets, the bots that copy it. Name a wallet once and the name follows it everywhere. |
| **Screen a coin** | A live list of tokens whose first minute was mostly bought by clusters, bots and copy traders, plus a full analysis for any Pump.fun CA: supply held by known wallets and clusters, and how those clusters exited earlier tokens. |
| **Trade with it** | The browser extension hands the token you open on axiom.trade to MemeQuant. Candles turn white or gray when more than half of their volume comes from known wallets, cluster bubbles show who is trading, and an AI badge appears only on strong moves. |

## Product

1. **Wallet database** – 90k+ wallets from 5.5k+ Pump.fun tokens and 1M+ swaps, updated automatically from the live Pump.fun stream. Wallets, raw groups and operator clusters as cards; every address shows its cluster, copy-trader or bot role wherever it appears.
2. **Token analysis** – paste a CA: supply held by known wallets and operator clusters, largest known holder, trades of known wallets on the chart, clusters in the token with likely new members, and how each group exited earlier tokens. Plus the “Heavily manipulated tokens” list.
3. **Axiom Live** – Chrome/Brave extension (`Brave-MemeQuant/`) + live view: Pump.fun/PumpSwap trades streamed from Solana, who is behind the buy volume right now (clusters / likely / copy / bots / independent), candle coloring, order flow, cluster bubbles and the short-term AI signal.

![Wallet database](docs/screenshots/2-wallet-database.jpg)

## How wallet detection works

Grouping wallets that “bought the same tokens” fails in memecoins: everyone buys the same tokens. MemeQuant asks how unlikely it is that two wallets hit the same seconds again and again by chance (`clusters.py`).

1. **Remove noise.** Bots: wallets in more than 250 sampled tokens or linked to more than 1,500 wallets. Copy traders: a wallet that enters 2–60 s after the same leader on ≥80% of shared tokens, with most of its tokens coming from that leader. Directional consistency `D = (ahead − behind) / |S|`.
2. **Chance baseline per token and moment.** `p_m = (c_m + 1) / (n_m + 1)`, where `c_m` is the number of other buyers within ±2 s and `n_m` the buyers of token m. A crowded launch second proves little; the same second in a quiet minute is rare.
3. **Evidence per pair (log-likelihood ratio).**
   - co-entry within ±2 s: `ln(q / p_m)`, q = 0.8
   - shared token without co-entry: `ln((1 − q) / (1 − p_m))`
   - same for first sales (q_x = 0.5)
   - buy-size similarity, d = |ln(size_a / size_b)|: `ln(σ₀/σ₁) − d²/2σ₁² + d²/2σ₀²` (σ₁ = 0.6, σ₀ = 1.6)
4. **Decision.** `P = 1 / (1 + e^−(LLR + ln(π/(1−π))))` with prior π = 0.001. Pairs with P ≥ 0.5 are linked; operator clusters are connected components (oversized ones are split with stricter thresholds). Fresh or low-history wallets are scored against whole clusters and shown as **likely** members – how rotated wallets are caught.

**Temporal validation (no leakage).** The model is fit on the earliest 70% of tokens and evaluated on the newest 30%. When two wallets of the same cluster bought the same unseen token, they entered within ±2 s **85%** of the time, versus **13%** for unrelated linked pairs and **40%** for the usual shared-token overlap rule (latest run; numbers are recomputed on every rebuild and stored in `clusters.sqlite`).

Clusters are statistical evidence, not proof of common ownership.

![Token analysis](docs/screenshots/3-token-analysis.jpg)

## How CoinGecko API is used

CoinGecko's Onchain API (`/onchain/networks/solana/…`) is the core data source:

- `dexes/pump-fun/pools` – discovers Pump.fun pools, base mints, tickers and creation times for the archive (`bulk.py`, `research.py`).
- `pools/{pool}/trades?trading_period=30d` – every archived swap: sender, side, USD volume, price, slot and signature. This drives positions, PnL, wallet pairs, operator clusters and the token analysis (`bulk.py`, `ca_scan.py`).
- `tokens/{mint}` and `tokens/{mint}/pools` – price, market cap and supply for MC/FDV, and pool lookup for any CA a user pastes (`ca_scan.py`, `live.py`).
- `pools/{pool}/ohlcv/minute` – candles for wallet/token charts (`live.py`).
- `tokens/{SOL}` – SOL/USD to value live swaps imported from the stream (`live_ingest.py`).
- `wallets/{address}/pnl` and `/trades` – realized PnL for wallet cards (`research.py`).

Every screen that shows CoinGecko data carries “Data by CoinGecko API”.

## How Solana is used

- **Live trade stream:** `logsSubscribe` on the Pump.fun program (`6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`) and on the selected pool, decoding trade events into wallet, side, SOL, token amount and slot (`neural_live.py`, `monitor.py`).
- **Token balances:** `getMultipleAccounts` on derived associated token accounts to measure how much supply known wallets and clusters hold (`alpha_supply.py`).
- **Bonding-curve mode check:** reads each token's bonding-curve account to exclude Mayhem-mode launches (`mayhem.py`).
- **Slots and signatures** for same-slot evidence and links to Solscan.

## Built during the hackathon

Everything in this repository was built from 1 December 2026; the oldest project files date from 11 December. The live wallet database, operator clustering (`clusters.py`), token analysis, Axiom Live + extension, the AI short-term signal and this landing page are hackathon work.

## Run it

Requirements: macOS or Linux, Python 3.11+ and a CoinGecko API key (Analyst plan or higher for the onchain trades endpoint).

```sh
git clone https://github.com/jonymony53/memequant.git && cd memequant
python3 -m pip install -r requirements.txt
cp .env.example .env            # add your CoinGecko API key
python3 bulk.py 500             # build an initial archive from CoinGecko (takes a while)
python3 ranking.py --force      # build analysis.sqlite
python3 clusters.py             # operator clusters + validation report
python3 start_dashboard.py      # starts the app, live stream, importer and model training
```

Open http://127.0.0.1:8796/ (landing) or http://127.0.0.1:8796/app.

**Extension (works for everyone, no local setup):** download [MemeQuant-extension.zip](https://51-20-127-61.sslip.io/extension.zip) and unzip it (or use the `Brave-MemeQuant/` folder from this repo). Open `chrome://extensions` or `brave://extensions`, enable developer mode, click “Load unpacked” and select the folder. Open [the MemeQuant app](https://51-20-127-61.sslip.io/app#watch) in one tab and any Solana token on axiom.trade in another, and the app follows the token you are looking at. The extension also works with a local instance on `127.0.0.1:8796`.

**Offline demo (no key needed):** `cd docs/demo && python3 -m http.server 8000`, then open http://localhost:8000. This is the same snapshot as the live demo.

Background jobs started by `start_dashboard.py`: `neural_live.py` (Solana stream), `live_ingest.py` (imports settled launches every 10 min, rebuilds the analysis every 30 min), `watch_training.py` (retrains the AI signal hourly and only publishes it if it beats the current model on the newest tokens).

![Axiom Live](docs/screenshots/4-axiom-live.jpg)

## AI signal

A small neural network (`short_model.py`) predicts whether the price moves more than 1% in the next 2–3, 4–6 and 7–10 seconds from the last 10 seconds of trades. The badge appears only when it sees more than 50% odds; on unseen tokens that was right about 60% of the time against a 24–32% base rate, and it fires on roughly 3% of moments. Not financial advice.

## Limitations

The archive samples up to 300 swaps per pool from CoinGecko plus the full live stream since 13 December; transfers and non-Pump.fun venues are not covered. Wallet means transaction signer, not verified owner. Bots are not necessarily malicious. Supply checks cover standard token accounts only.
