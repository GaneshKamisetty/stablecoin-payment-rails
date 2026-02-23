import "dotenv/config";
import { ethers } from "ethers";
import { initiatePayment, getSettledPayments } from "./payment/processor";
import { awaitSettlement } from "./payment/settlement";
import { reconcile } from "./payment/reconciliation";
import { startReorgMonitor, startBlockMonitor } from "./observability/monitor";
import { logInfo, logError } from "./observability/logger";

/**
 * Demo flow — simulates a full payment lifecycle:
 * initiate → settle → reconcile → monitor for reorgs
 *
 * Run with: npm run dev
 * Requires: RPC_URL, WALLET_PRIVATE_KEY, STABLECOIN_ADDRESS in .env
 */
async function main() {
  const tokenAddress = process.env.STABLECOIN_ADDRESS;
  if (!tokenAddress) throw new Error("STABLECOIN_ADDRESS not set");

  logInfo("Starting stablecoin payment rails demo");

  // Start background monitors
  const stopBlockMonitor = startBlockMonitor();
  const stopReorgMonitor = startReorgMonitor(
    getSettledPayments,
    (payment) => {
      logError("reorg.payment_affected", "A settled payment was reorged", {
        paymentId: payment.id,
        txHash: payment.txHash,
      });
      // In production: mark payment as pending, re-verify, notify downstream systems
    }
  );

  try {
    // 1. Initiate a payment (6 decimals = USDC standard)
    const recipient = "0xRecipientAddressHere";
    const amount = ethers.parseUnits("10.00", 6); // $10 USDC

    logInfo("Initiating payment", { to: recipient, amount: amount.toString() });

    const payment = await initiatePayment({
      id: `pay_${Date.now()}`,   // Idempotency key
      to: recipient,
      amount,
      token: tokenAddress,
    });

    if (payment.status === "failed") {
      logError("main", "Payment initiation failed", { error: payment.error });
      return;
    }

    // 2. Await on-chain settlement
    logInfo("Awaiting on-chain settlement...", { txHash: payment.txHash });
    const settled = await awaitSettlement(payment.id);

    if (!settled || settled.status !== "settled") {
      logError("main", "Settlement failed", { paymentId: payment.id });
      return;
    }

    logInfo("Payment settled", {
      paymentId: settled.id,
      latencyMs: settled.settledAt! - settled.initiatedAt,
      blockNumber: settled.blockNumber,
    });

    // 3. Reconcile — compare internal ledger against on-chain state
    // In production, expectedBalance would come from your database
    const senderAddress = payment.from;
    const expectedBalance = ethers.parseUnits("90.00", 6); // what your ledger expects post-send

    logInfo("Running reconciliation", { address: senderAddress });
    const reconciliation = await reconcile({
      address: senderAddress,
      token: tokenAddress,
      expectedBalance,
    });

    if (reconciliation.status === "discrepancy") {
      logError("main", "Reconciliation discrepancy detected — investigate before proceeding", {
        discrepancy: reconciliation.discrepancy.toString(),
      });
    } else {
      logInfo("Reconciliation clean — balances match");
    }

  } finally {
    stopBlockMonitor();
    stopReorgMonitor();
  }
}

main().catch((err) => {
  logError("main", err);
  process.exit(1);
});
