import { ethers } from "ethers";
import { ReconciliationEntry } from "../utils/types";
import { getProvider } from "../utils/provider";
import { logInfo, logError } from "../observability/logger";
import ERC20_ABI from "../../abi/ERC20.json";

const RECONCILIATION_WINDOW_HOURS = parseInt(
  process.env.RECONCILIATION_WINDOW_HOURS ?? "24"
);

/**
 * On-chain reconciliation engine.
 *
 * Legacy bank reconciliation is batch-based and runs end-of-day.
 * This compares your internal ledger's expected balance against
 * the actual on-chain balance for a given address and token,
 * flagging any discrepancy for investigation.
 *
 * A discrepancy could indicate:
 * - A failed payment that your ledger counted as successful
 * - An unexpected inbound transfer
 * - A chain reorg that reversed a settled payment
 */
export async function reconcile(params: {
  address: string;
  token: string;
  expectedBalance: bigint;
}): Promise<ReconciliationEntry> {
  const provider = getProvider();
  const contract = new ethers.Contract(params.token, ERC20_ABI, provider);
  const windowMs = RECONCILIATION_WINDOW_HOURS * 60 * 60 * 1000;
  const windowStart = Date.now() - windowMs;
  const windowEnd = Date.now();

  logInfo("Starting reconciliation", {
    address: params.address,
    token: params.token,
    windowHours: RECONCILIATION_WINDOW_HOURS,
  });

  try {
    // Current on-chain balance
    const onChainBalance: bigint = await contract.balanceOf(params.address);

    // Pull Transfer events for this address over the window
    // Filter for inbound and outbound transfers separately
    const inboundFilter = contract.filters.Transfer(null, params.address);
    const outboundFilter = contract.filters.Transfer(params.address, null);

    const currentBlock = await provider.getBlockNumber();
    // Approximate blocks in window (assumes ~12s block time for Ethereum; adjust per network)
    const blocksInWindow = Math.floor(windowMs / 12_000);
    const fromBlock = Math.max(0, currentBlock - blocksInWindow);

    const [inboundEvents, outboundEvents] = await Promise.all([
      contract.queryFilter(inboundFilter, fromBlock, currentBlock),
      contract.queryFilter(outboundFilter, fromBlock, currentBlock),
    ]);

    const transfersIn = (inboundEvents as ethers.EventLog[]).reduce(
      (sum, e) => sum + BigInt(e.args[2]),
      0n
    );
    const transfersOut = (outboundEvents as ethers.EventLog[]).reduce(
      (sum, e) => sum + BigInt(e.args[2]),
      0n
    );

    const discrepancy = onChainBalance - params.expectedBalance;
    const status = discrepancy === 0n ? "matched" : "discrepancy";

    const entry: ReconciliationEntry = {
      address: params.address,
      token: params.token,
      windowStart,
      windowEnd,
      expectedBalance: params.expectedBalance,
      onChainBalance,
      transfersIn,
      transfersOut,
      discrepancy,
      status,
    };

    logInfo("Reconciliation complete", {
      address: params.address,
      status,
      discrepancy: discrepancy.toString(),
      transfersIn: transfersIn.toString(),
      transfersOut: transfersOut.toString(),
    });

    if (status === "discrepancy") {
      logError("reconciliation.discrepancy", "Balance mismatch detected", {
        address: params.address,
        expected: params.expectedBalance.toString(),
        onChain: onChainBalance.toString(),
        delta: discrepancy.toString(),
      });
    }

    return entry;

  } catch (err) {
    logError("reconcile", err, { address: params.address, token: params.token });
    throw err;
  }
}
