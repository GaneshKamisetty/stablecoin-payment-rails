import { Payment } from "../utils/types";
import { getProvider, waitForConfirmations } from "../utils/provider";
import { getPayment, updatePayment } from "./processor";
import { logEvent, logError, logInfo } from "../observability/logger";

const CONFIRMATIONS_REQUIRED = parseInt(
  process.env.CONFIRMATIONS_REQUIRED ?? "3"
);

/**
 * Waits for a payment to reach finality on-chain.
 *
 * Legacy payment systems have hard settlement windows (e.g. end-of-day ACH).
 * On-chain settlement is probabilistic — more confirmations = more certainty.
 * This engine provides a configurable confirmation threshold before marking
 * a payment as definitively settled.
 */
export async function awaitSettlement(paymentId: string): Promise<Payment | null> {
  const payment = getPayment(paymentId);

  if (!payment) {
    logError("awaitSettlement", `Payment ${paymentId} not found`);
    return null;
  }

  if (!payment.txHash) {
    logError("awaitSettlement", `Payment ${paymentId} has no txHash — not yet submitted`);
    return null;
  }

  if (payment.status === "settled") {
    logInfo("awaitSettlement: already settled", { paymentId });
    return payment;
  }

  logInfo("Awaiting settlement", {
    paymentId,
    txHash: payment.txHash,
    confirmationsRequired: CONFIRMATIONS_REQUIRED,
  });

  try {
    const receipt = await waitForConfirmations(
      payment.txHash,
      CONFIRMATIONS_REQUIRED,
      (confirmations) => {
        logInfo("confirmation_progress", {
          paymentId,
          confirmations,
          required: CONFIRMATIONS_REQUIRED,
        });
      }
    );

    const now = Date.now();
    payment.status = "settled";
    payment.settledAt = now;
    payment.blockNumber = receipt.blockNumber;
    payment.confirmations = CONFIRMATIONS_REQUIRED;

    updatePayment(payment);

    logEvent({
      type: "payment.settled",
      payment,
      timestamp: now,
      latencyMs: now - payment.initiatedAt,
      meta: {
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString(),
        confirmations: CONFIRMATIONS_REQUIRED,
      },
    });

    return payment;

  } catch (err) {
    payment.status = "failed";
    payment.error = err instanceof Error ? err.message : String(err);
    updatePayment(payment);

    logEvent({
      type: "payment.failed",
      payment,
      timestamp: Date.now(),
      latencyMs: Date.now() - payment.initiatedAt,
    });

    logError("awaitSettlement", err, { paymentId });
    return payment;
  }
}

/**
 * Settles a batch of pending payments concurrently.
 * Mirrors how a batch settlement processor would work in traditional finance,
 * but without the end-of-day constraint.
 */
export async function settleBatch(paymentIds: string[]): Promise<Payment[]> {
  logInfo("Starting batch settlement", { count: paymentIds.length });
  const results = await Promise.allSettled(
    paymentIds.map((id) => awaitSettlement(id))
  );

  return results
    .filter((r): r is PromiseFulfilledResult<Payment> => r.status === "fulfilled" && r.value !== null)
    .map((r) => r.value);
}
