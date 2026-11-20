const COLLECTED = '0xf96e77bc177ae8e2ff25185e7c6d85f8ba97c8bdd9d46933aac70a7a33edf6c0';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const WORD = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]*)$/i;

function normalise(value, pattern, label) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new TypeError(`Invalid ${label}.`);
  return value.toLowerCase();
}

function addressTopic(address) {
  return `0x${address.slice(2).padStart(64, '0')}`;
}

function quantity(value, label) {
  return BigInt(normalise(value, QUANTITY, label));
}

export function verifyCollectionReceipt(expected, observed) {
  if (observed.chainId !== 11155111) throw new Error('Expected Ethereum Sepolia chain ID 11155111.');
  if (typeof expected.amount !== 'bigint' || expected.amount <= 0n) {
    throw new TypeError('Expected a positive token amount in base units.');
  }
  const txHash = normalise(expected.txHash, WORD, 'expected transaction hash');
  const escrow = normalise(expected.escrowContract, ADDRESS, 'escrow contract address');
  const token = normalise(expected.token, ADDRESS, 'token address');
  const beneficiary = normalise(expected.beneficiary, ADDRESS, 'beneficiary address');
  const escrowUid = normalise(expected.escrowUid, WORD, 'escrow UID');
  const fulfilmentUid = normalise(expected.fulfilmentUid, WORD, 'fulfilment UID');
  const { receipt, finalizedBlock } = observed;

  if (!receipt || receipt.status !== '0x1' || receipt.transactionHash?.toLowerCase() !== txHash) {
    throw new Error('A successful receipt for the expected transaction is required.');
  }
  const blockNumber = quantity(receipt.blockNumber, 'receipt block number');
  if (blockNumber > quantity(finalizedBlock?.number, 'finalized block number')) {
    throw new Error('Collection transaction is still pending finality.');
  }
  const blockHash = normalise(receipt.blockHash, WORD, 'receipt block hash');
  if (observed.canonicalBlock?.hash?.toLowerCase() !== blockHash
      || quantity(observed.canonicalBlock?.number, 'canonical block number') !== blockNumber) {
    throw new Error('Receipt block does not match the canonical chain.');
  }

  const collection = selectLogs(receipt.logs, escrow, [COLLECTED, escrowUid, fulfilmentUid, addressTopic(beneficiary)]);
  if (collection.length !== 1 || collection[0].data !== '0x') {
    throw new Error('Expected one collection event with the exact escrow and fulfilment binding.');
  }
  const transfers = selectLogs(receipt.logs, token, [TRANSFER, addressTopic(escrow), addressTopic(beneficiary)]);
  if (transfers.length !== 1 || BigInt(normalise(transfers[0].data, WORD, 'ERC-20 transfer amount')) !== expected.amount) {
    throw new Error('Expected one token transfer for the exact amount and beneficiary.');
  }

  return { txHash, blockNumber: blockNumber.toString(), escrowUid, fulfilmentUid, token, beneficiary,
    amount: expected.amount.toString() };
}

function selectLogs(logs, address, topics) {
  if (!Array.isArray(logs)) throw new TypeError('Receipt logs are missing.');
  return logs.filter(log => log.removed !== true && log.address?.toLowerCase() === address
    && log.topics?.length === topics.length
    && topics.every((topic, index) => topic === log.topics[index]?.toLowerCase()));
}
