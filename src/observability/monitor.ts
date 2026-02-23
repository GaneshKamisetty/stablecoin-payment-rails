import { ethers } from "ethers";
import { Payment } from "../utils/types";
import { getProvider } from "../utils/provider";
import { logError, logEvent, logInfo } from "./logger";

/**
 * Monitors settled payments for chain reorgs.
 * A reorg can "un-settle" a payment that appeared confirmed —
 * critical to handle in any production payment system.
 */
export async function detectReorg(payment: Payment): Promise<boolean> {
  if (!payment.txHash || !payment.blockNumber) return false;

  const provider = getProvider();
  try {
    const receipt = await provider.getTransactionReceipt(payment.txHash);

    // Receipt gone or moved to a different block = reorg
    if (!receipt || receipt.blockNumber !== payment.blockNumber) {
      logEvent({
        type: "reorg.detected",
        payment: { ...payment, status: "reorged" },
        timestamp: Date.now(),
        meta: {
          originalBlock: payment.blockNumber,
          currentBlock: receipt?.blockNumber ?? null,
        },
      });
      return true;
    }

    return false;
  } catch (err) {
    logError("detectReorg", err, { txHash: payment.txHash });
    return false;
  }
}

/**
 * Polls a set of settled payments periodically and flags any that were reorged.
 * Run this as a background process alongside your payment processor.
 */
export function startReorgMonitor(
  getSettledPayments: () => Payment[],
  onReorg: (payment: Payment) => void,
  intervalMs = 15_000
): () => void {
  logInfo("Reorg monitor started", { intervalMs });

  const interval = setInterval(async () => {
    const settled = getSettledPayments();
    for (const payment of settled) {
      const reorged = await detectReorg(payment);
      if (reorged) onReorg(payment);
    }
  }, intervalMs);

  // Return a cleanup function
  return () => clearInterval(interval);
}

/**
 * Watches for new blocks and logs chain health metrics.
 * Useful for detecting RPC degradation or network stalls.
 */
export function startBlockMonitor(): () => void {
  const provider = getProvider();
  let lastBlockTime = Date.now();
  let lastBlockNumber = 0;

  const handler = (blockNumber: number) => {
    const now = Date.now();
    const blockTime = now - lastBlockTime;

    logInfo("new_block", {
      blockNumber,
      blockTimeDeltaMs: blockTime,
      // Flag if block time is abnormally high (potential network issue)
      networkStall: blockTime > 60_000,
    });

    lastBlockTime = now;
    lastBlockNumber = blockNumber;
  };

  provider.on("block", handler);
  logInfo("Block monitor started");

  return () => provider.off("block", handler);
}
