export type PaymentStatus =
  | "initiated"
  | "pending"
  | "settled"
  | "failed"
  | "reorged";

export interface Payment {
  id: string;               // Idempotency key — caller-supplied unique ID
  txHash?: string;          // On-chain transaction hash once submitted
  from: string;             // Sender address
  to: string;               // Recipient address
  amount: bigint;           // Amount in stablecoin base units (e.g. USDC = 6 decimals)
  token: string;            // Stablecoin contract address
  status: PaymentStatus;
  initiatedAt: number;      // Unix ms
  settledAt?: number;       // Unix ms — set when finality confirmed
  blockNumber?: number;     // Block the tx was included in
  confirmations?: number;   // Confirmations at last check
  error?: string;
}

export interface ReconciliationEntry {
  address: string;
  token: string;
  windowStart: number;      // Unix ms
  windowEnd: number;        // Unix ms
  expectedBalance: bigint;  // What your internal ledger expects
  onChainBalance: bigint;   // What the chain reports
  transfersIn: bigint;      // Net inflows during window
  transfersOut: bigint;     // Net outflows during window
  discrepancy: bigint;      // onChainBalance - expectedBalance (0 = clean)
  status: "matched" | "discrepancy";
}

export interface PaymentEvent {
  type: "payment.initiated" | "payment.pending" | "payment.settled" | "payment.failed" | "reorg.detected";
  payment: Payment;
  timestamp: number;
  latencyMs?: number;       // ms from initiation to current event
  meta?: Record<string, unknown>;
}
