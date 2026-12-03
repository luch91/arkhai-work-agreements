import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import worker from '../../app/worker.mjs';
import { append, getAgreement } from '../../app/store.mjs';

// Real API and signatures on an isolated database. No chain payments are sent.
export async function workerFixture(page) {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of ['0001_workflow.sql', '0002_authentication_audit.sql']) sqlite.exec(readFileSync(new URL(`../../app/migrations/${name}`, import.meta.url), 'utf8'));
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return { bind(...args) { return { first: async () => stmt.get(...args) ?? null, all: async () => ({ success: true, results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) }; }, all: async () => ({ success: true, results: stmt.all() }) };
    },
    async batch(statements) { sqlite.exec('BEGIN'); try { const result=await Promise.all(statements.map(s=>s.run()));sqlite.exec('COMMIT');return result; } catch(error){sqlite.exec('ROLLBACK');throw error;} },
  };
  const payer = privateKeyToAccount(generatePrivateKey()), fulfiller = privateKeyToAccount(generatePrivateKey()), oracle = privateKeyToAccount(generatePrivateKey());
  let selected = payer;
  const files = new Map(), background = [];
  const env = { DB: db, SEPOLIA_ORACLE_WALLET: oracle.address, REJECTION_REFUND_ENABLED: 'true', EVIDENCE: {
    async put(key, bytes) { files.set(key, bytes); }, async get(key) { const bytes=files.get(key);return bytes?{arrayBuffer:async()=>bytes.buffer}:null; },
  } };
  await page.exposeFunction('testWalletRequest', async ({ method, params }) => {
    if (method === 'eth_chainId') return '0xaa36a7';
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [selected.address];
    if (method === 'personal_sign') return selected.signMessage({ message: { raw: params[0] } });
    throw Error(`Unexpected wallet method: ${method}`);
  });
  await page.addInitScript(() => { window.ethereum = { request: args => window.testWalletRequest(args) }; });
  await page.route('**/wallet-kit/reown.js', route => route.fulfill({ contentType:'text/javascript', body:`export function createConnector(){return {connect:async()=>({provider:window.ethereum,name:'Isolated test wallet'}),restore:async()=>({provider:window.ethereum,name:'Isolated test wallet'}),disconnect:async()=>{},setTheme:()=>{}}}` }));
  await page.route('**/api/**', async route => {
    const incoming=route.request();
    const response=await worker.fetch(new Request(incoming.url(), {method:incoming.method(),headers:incoming.headers(),...(['GET','HEAD'].includes(incoming.method())?{}:{body:incoming.postData()})}),env,{waitUntil(p){background.push(p);}});
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  return { payer, fulfiller, oracle, select(account){selected=account;},
    get:id=>getAgreement(db,id),
    async verifiedTransition(id, state, patch={}) { const a=await getAgreement(db,id);return append(db,{...a,...patch,state,revision:a.revision+1},'system:test','fixture-verified:'+state,crypto.randomUUID(),'fixture',new Date().toISOString()); },
    async close(){await Promise.allSettled(background);sqlite.close();},
  };
}
