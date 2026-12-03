import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { projectRecords } from '../app/public/records.mjs';
import { publishedCase, applyPublishedCase } from '../app/public/reference-case.mjs';

test('the hosted demo case retains the published signatures binding, findings and exact payment hashes',()=>{
  const p=JSON.parse(readFileSync(new URL('../evidence/reference-orders/47075345145-funded-settlement.json',import.meta.url),'utf8'));
  assert.deepEqual(publishedCase.counsel,p.counsel);
  assert.equal(publishedCase.termsHash,p.termsHash);
  const data=applyPublishedCase({agreements:[{id:p.id,payment:{}}],evidence:[],settlements:[],activity:[]},{});
  const record=data.agreements[0];
  assert.equal(record.payer,p.receipts.fund.payer);
  assert.equal(record.fulfiller,p.balance.beneficiary);
  assert.equal(record.decision.txHash,p.counsel.txHash);
  assert.deepEqual(new Set(data.settlements.map(t=>t.txHash)),new Set([...Object.values(p.receipts).map(r=>r.hash),p.counsel.txHash]));
});

test('console projection keeps unavailable evidence and failed receipts distinct from verification',()=>{
  const agreement={id:'record',state:'draft',payer:'p',fulfiller:'f',oracle:'o',revision:1,version:{number:1,hash:'terms',terms:{task:'Task',payment:{amount:'1000000'},criteria:['Criterion']}},evidence:[{id:'private',visibility:'private',source:'report.txt',verificationStatus:'unavailable'}]};
  const jobs=[{id:'failed',kind:'payment:fund',tx_hash:'bad',status:'blocked',receipt:{reverted:true}},{id:'verified',kind:'payment:fund',tx_hash:'good',status:'verified'}];
  const data=projectRecords([{agreement,jobs,events:[{action:'verified:payment:fund',request_key:'verified:verified',created_at:'2026-12-03T13:00:00.000Z'}]}],{});
  assert.equal(data.agreements[0].status,'draft');
  assert.equal(data.evidence[0].verificationStatus,'unavailable');
  assert.equal(data.evidence[0].content,null);
  assert.equal(data.evidence[0].url,'');
  assert.equal(data.settlements[0].status,'failed');
  assert.equal(data.settlements[0].amount,null);
  assert.equal(data.settlements[1].amount,1);
  assert.equal(data.settlements[1].conf,null);
});
