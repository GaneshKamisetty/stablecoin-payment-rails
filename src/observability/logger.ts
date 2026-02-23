import { PaymentEvent } from "../utils/types";

/**
 * Structured JSON logger for payment events.
 * In production this would pipe to Datadog, CloudWatch, or similar.
 */
export function logEvent(event: PaymentEvent): void {
  const output = {
    ...event,
    timestamp: new Date(event.timestamp).toISOString(),
    // Serialize BigInt fields for JSON
    payment: {
      ...event.payment,
      amount: event.payment.amount.toString(),
    },
  };
  console.log(JSON.stringify(output));
}

export function logError(context: string, error: unknown, meta?: Record<string, unknown>): void {
  console.error(JSON.stringify({
    type: "error",
    context,
    message: error instanceof Error ? error.message : String(error),
    timestamp: new Date().toISOString(),
    ...meta,
  }));
}

export function logInfo(message: string, meta?: Record<string, unknown>): void {
  console.log(JSON.stringify({
    type: "info",
    message,
    timestamp: new Date().toISOString(),
    ...meta,
  }));
}
