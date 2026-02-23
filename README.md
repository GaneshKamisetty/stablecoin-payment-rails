# stablecoin-payment-rails

A proof-of-concept TypeScript implementation demonstrating how stablecoin infrastructure can replace legacy correspondent banking for payment processing, settlement, and reconciliation.

Built to explore the intersection of traditional financial systems and on-chain payment rails — EVM-compatible, works on Ethereum, Polygon, Base, or any EVM network.

## What it does

- **Payment processor** — Initiates and tracks USDC/USDT transfers on-chain with idempotency keys, mirroring how legacy payment systems handle transaction uniqueness
- **Settlement engine** — Monitors transaction finality and emits settlement confirmations once a configurable block confirmation threshold is met
- **Reconciliation tracker** — Compares expected vs. on-chain transfers for a given address over a time window, flagging discrepancies — the on-chain equivalent of end-of-day bank reconciliation
- **Observability layer** — Structured JSON logging for every payment event (initiated, pending, settled, failed), with latency tracking and chain reorg detection

## Why this matters

Legacy correspondent banking settlement is batch-based, slow (T+1 to T+3), and expensive. Stablecoin rails settle in seconds with full on-chain auditability. This project demonstrates how those two worlds can be bridged — the same reliability guarantees, but on decentralized infrastructure.

## Stack

- **TypeScript** — strict mode, fully typed
- **Ethers.js v6** — wallet management, contract interaction, event listening
- **EVM-compatible** — configure any RPC endpoint (Ethereum, Polygon, Base, etc.)

## Getting started

```bash
git clone https://github.com/ganeshvsk01/stablecoin-payment-rails
cd stablecoin-payment-rails
npm install
cp .env.example .env
# Add your RPC_URL and WALLET_PRIVATE_KEY to .env
npm run dev
```

## Project structure

```
src/
  payment/
    processor.ts       # Core payment initiation and idempotency
    settlement.ts      # Block confirmation tracking and finality
    reconciliation.ts  # Expected vs. on-chain balance reconciliation
  observability/
    logger.ts          # Structured event logging
    monitor.ts         # Chain reorg detection and tx health monitoring
  utils/
    provider.ts        # RPC provider setup and connection handling
    types.ts           # Shared TypeScript types
  index.ts             # Entry point — runs a demo payment flow
abi/
  ERC20.json           # Standard ERC20 ABI for USDC/USDT interaction
.env.example
```

## Configuration

| Variable | Description |
|---|---|
| `RPC_URL` | Your EVM RPC endpoint (Infura, Alchemy, or local) |
| `WALLET_PRIVATE_KEY` | Sender wallet private key (use a testnet wallet) |
| `STABLECOIN_ADDRESS` | USDC or USDT contract address for your network |
| `CONFIRMATIONS_REQUIRED` | Blocks to wait before marking a payment settled (default: 3) |
| `RECONCILIATION_WINDOW_HOURS` | Lookback window for reconciliation checks (default: 24) |

## Running on testnet

Use Polygon Mumbai or Base Sepolia for free testing:
- Get test USDC from the [Circle faucet](https://faucet.circle.com/)
- Get test ETH/MATIC from public faucets for gas

## Notes

This is a proof-of-concept — not production-ready. Production would add: database persistence, retry logic with exponential backoff, a REST API layer, and integration with a core banking system for dual-entry reconciliation.
