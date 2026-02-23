import { ethers } from "ethers";

let _provider: ethers.JsonRpcProvider | null = null;

export function getProvider(): ethers.JsonRpcProvider {
  if (_provider) return _provider;

  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) throw new Error("RPC_URL not set in environment");

  _provider = new ethers.JsonRpcProvider(rpcUrl);
  return _provider;
}

export function getSigner(): ethers.Wallet {
  const privateKey = process.env.WALLET_PRIVATE_KEY;
  if (!privateKey) throw new Error("WALLET_PRIVATE_KEY not set in environment");
  return new ethers.Wallet(privateKey, getProvider());
}

export async function getBlockTimestamp(blockNumber: number): Promise<number> {
  const block = await getProvider().getBlock(blockNumber);
  if (!block) throw new Error(`Block ${blockNumber} not found`);
  return block.timestamp * 1000; // convert to ms
}

export async function waitForConfirmations(
  txHash: string,
  required: number,
  onProgress?: (confirmations: number) => void
): Promise<ethers.TransactionReceipt> {
  const provider = getProvider();
  const receipt = await provider.waitForTransaction(txHash, required);
  if (!receipt) throw new Error(`Transaction ${txHash} not found after waiting`);

  if (onProgress) {
    const current = await provider.getBlockNumber();
    onProgress(current - receipt.blockNumber + 1);
  }

  return receipt;
}
