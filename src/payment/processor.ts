import { ethers } from "ethers";
import { Payment, PaymentStatus } from "../utils/types";
import { getSigner } from "../utils/provider";
import { logEvent, logError } from "../observability/logger";
import ERC20_ABI from "../../abi/ERC20.json";

// In-memory store — replace with a database in production
const paymentStore = new Map<string, Payment>();

/**
 * Initiates a stablecoin payment.
 *
 * Uses an idempotency key (payment.id) to prevent double-spends —
 * the same pattern used in legacy payment processors like Stripe.
 * If a payment with the same ID is already in-flight or settled,
 * it returns the existing record rather than submitting again.
 */
export async function initiatePayment(params: {
  id: string;
  to: string;
  amount: bigint;
  token: string;
}): Promise<Payment> {
  // Idempotency check
  const existing = paymentStore.get(params.id);
  if (existing) {
    logEvent({ type: "payment.initiated", payment: existing, timestamp: Date.now(),
      meta: { idempotent: true } });
    return existing;
  }

  const signer = getSigner();
  const payment: Payment = {
    id: params.id,
    from: await signer.getAddress(),
    to: params.to,
    amount: params.amount,
    token: params.token,
    status: "initiated",
    initiatedAt: Date.now(),
  };

  paymentStore.set(params.id, payment);
  logEvent({ type: "payment.initiated", payment, timestamp: Date.now() });

  try {
    const contract = new ethers.Contract(params.token, ERC20_ABI, signer);

    // Validate sender has sufficient balance before submitting
    const balance: bigint = await contract.balanceOf(payment.from);
    if (balance < params.amount) {
      throw new Error(
        `Insufficient balance: have ${balance}, need ${params.amount}`
      );
    }

    const tx: ethers.TransactionResponse = await contract.transfer(
      params.to,
      params.amount
    );

    payment.txHash = tx.hash;
    payment.status = "pending";
    paymentStore.set(params.id, payment);

    logEvent({
      type: "payment.pending",
      payment,
      timestamp: Date.now(),
      latencyMs: Date.now() - payment.initiatedAt,
    });

  } catch (err) {
    payment.status = "failed";
    payment.error = err instanceof Error ? err.message : String(err);
    paymentStore.set(params.id, payment);

    logEvent({
      type: "payment.failed",
      payment,
      timestamp: Date.now(),
      latencyMs: Date.now() - payment.initiatedAt,
    });

    logError("initiatePayment", err, { paymentId: params.id });
  }

  return payment;
}

export function getPayment(id: string): Payment | undefined {
  return paymentStore.get(id);
}

export function getAllPayments(): Payment[] {
  return Array.from(paymentStore.values());
}

export function getSettledPayments(): Payment[] {
  return getAllPayments().filter((p) => p.status === "settled");
}

export function updatePayment(payment: Payment): void {
  paymentStore.set(payment.id, payment);
}
