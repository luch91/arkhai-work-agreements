import { readFile } from 'node:fs/promises';
import { createClient } from 'genlayer-js';
import { studioDevnet } from 'genlayer-js/chains';
import { CHAIN_ID, RPC_URL, verifyStudioNext } from './network.mjs';

try {
  const fees = await verifyStudioNext();
  const client = createClient({ chain: studioDevnet });
  const quote = await client.estimateTransactionFees();
  console.log(JSON.stringify({ chainId: CHAIN_ID, rpc: RPC_URL, feesEnabled: fees.enabled,
    defaultFeeValue: quote.feeValue.toString() }));
  for (const name of ['counsel_supervisor', 'dissensus_oracle', 'escalating_verdict']) {
    try {
      const code = await readFile(new URL(`./contracts/${name}.py`, import.meta.url), 'utf8');
      const schema = await client.getContractSchemaForCode(code);
      if (!schema?.methods || !Object.keys(schema.methods).length) throw new Error('Contract methods are missing.');
      console.log(JSON.stringify({ contract: name, methods: Object.keys(schema.methods) }));
    } catch (error) {
      console.error(`${name}: ${error.shortMessage ?? error.message}`);
      process.exitCode = 1;
    }
  }
} catch (error) {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
}
