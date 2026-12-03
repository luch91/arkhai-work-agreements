// Published testnet replay. Source: evidence/reference-orders/47075345145-funded-settlement.json
export const publishedCase = {
  "id": "18818732-167b-4d33-93f1-4d8766df7cbe",
  "verifiedAt": "2026-12-03T13:40:12.848Z",
  "revision": 20,
  "termsHash": "0xa1eecbed7af77d6c533a0f4c65df6202df5193735b4242a9e50dedf081e6d798",
  "terms": {
    "task": "Thesmia hosted reference order review: 47075345145",
    "deliverables": [
      "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-probe.json"
    ],
    "criteria": [
      "For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.",
      "The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture."
    ],
    "deadline": "2026-12-04T11:15:11.000Z",
    "payment": {
      "chainId": 11155111,
      "token": "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238",
      "amount": "1000000"
    },
    "evidenceRequirements": "Supply the agreed immutable GitHub evidence and retain its verified content hash.",
    "disputeProcedure": "Send disputed work to Counsel for adjudication.",
    "expiry": "2026-12-10T11:15:11.000Z",
    "settlementMode": "rejection-refund",
    "refundConditions": "A verified final rejection enables an oracle-authorised return to the payer before expiry. The payer can also reclaim an uncollected escrow after expiry."
  },
  "escrowUid": "0xb58e4728224822d7e8e9fd6121ea104def358dc54ee3c0258933f7b07b6e19e6",
  "fulfilmentUid": "0x42ba899cb62b97a7ba8dc92ef3617783a992b9174a19eab3364d400d3742b4e8",
  "evidence": [
    {
      "id": "70692855-d6fe-466f-859c-11a30da26c17",
      "type": "test-report",
      "agreementId": "18818732-167b-4d33-93f1-4d8766df7cbe",
      "fulfilmentHash": "0xda25af9e74c033c3f83fa42a75cb4984a5ee2619c2b77205d745af8adddedd9a",
      "visibility": "public",
      "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-probe.json",
      "mediaType": "text/plain",
      "contentHash": "0x82af7446f066d228e1b08c4d0f002a4a8ec16fb827f227c75ac020981c5168ab",
      "submittedBy": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09",
      "submittedAt": "2026-12-03T12:27:00.380Z",
      "source": "luch91/arkhai-work-agreements",
      "commitSha": "04244d70f13590e529684b939707c2ae84e0a7b2",
      "verificationStatus": "verified",
      "provenance": "Retrieved immutable GitHub file bytes"
    },
    {
      "id": "76c848d5-3652-49cb-bcd3-3d041e14d391",
      "type": "source",
      "agreementId": "18818732-167b-4d33-93f1-4d8766df7cbe",
      "fulfilmentHash": "0xda25af9e74c033c3f83fa42a75cb4984a5ee2619c2b77205d745af8adddedd9a",
      "visibility": "public",
      "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-d1-audit.json",
      "mediaType": "text/plain",
      "contentHash": "0x5bac987912c0a44b2c106136fde6bfee7569a7ee4fce0c8ed2e2d18a032b89ef",
      "submittedBy": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09",
      "submittedAt": "2026-12-03T12:27:01.431Z",
      "source": "luch91/arkhai-work-agreements",
      "commitSha": "04244d70f13590e529684b939707c2ae84e0a7b2",
      "verificationStatus": "verified",
      "provenance": "Retrieved immutable GitHub file bytes"
    },
    {
      "id": "8e5f8902-6a78-4ba6-8b92-797454867925",
      "type": "source",
      "agreementId": "18818732-167b-4d33-93f1-4d8766df7cbe",
      "fulfilmentHash": "0xda25af9e74c033c3f83fa42a75cb4984a5ee2619c2b77205d745af8adddedd9a",
      "visibility": "public",
      "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/087226dd048dd9f95b7bf52599ba784c6532aaa4/reference-orders/worker.mjs",
      "mediaType": "text/plain",
      "contentHash": "0x261938da36634e863ee8a59511041edc5a2394ed1effd14754ff6fca048cbf73",
      "submittedBy": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09",
      "submittedAt": "2026-12-03T12:27:02.000Z",
      "source": "luch91/arkhai-work-agreements",
      "commitSha": "087226dd048dd9f95b7bf52599ba784c6532aaa4",
      "verificationStatus": "verified",
      "provenance": "Retrieved immutable GitHub file bytes"
    }
  ],
  "receipts": {
    "approve": {
      "hash": "0xb726f7545c4f150c3f82000e7e59d21a62d68bc5d96e6a1f6eb4d2f6f192f081",
      "chainId": 11155111,
      "block": "12262769",
      "blockHash": "0x19d80590cec921995aef3d2bea018489c18b8ab72d6480035213a483f59918f4",
      "step": "approve"
    },
    "fund": {
      "hash": "0xacdbb28ac14d52db3af4e0657971dcbce8bcd58a9709dd94cec3ca704b621f6e",
      "chainId": 11155111,
      "block": "12262869",
      "blockHash": "0xdf6d5dabf3988d93c242a92762b2ee9c68402021542843e411cf3ec00bb07723",
      "step": "fund",
      "uid": "0xb58e4728224822d7e8e9fd6121ea104def358dc54ee3c0258933f7b07b6e19e6",
      "contract": "0xB2c808911E84E80156101983897Da7c80e13cB47",
      "token": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      "amount": "1000000",
      "payer": "0x78aed8708927cfdd927673fa6aab36a3440fddb9",
      "beneficiary": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09",
      "termsHash": "0xa1eecbed7af77d6c533a0f4c65df6202df5193735b4242a9e50dedf081e6d798"
    },
    "fulfilment": {
      "hash": "0x681d98e4faaf1d5c2ae9645bd8dee1318e2fb80330299b604d10add6abdcdf2d",
      "chainId": 11155111,
      "block": "12262971",
      "blockHash": "0xb2878bc0f852c33efd2f00fdbc002209e1a960952af87cf40c176cd7ec227cf9",
      "step": "fulfilment",
      "uid": "0x42ba899cb62b97a7ba8dc92ef3617783a992b9174a19eab3364d400d3742b4e8"
    },
    "arbitrate": {
      "hash": "0x61047295bad6fca3bd0ff2fba6f2cf969c90c706e33f3a2fb0440705b7aec9ee",
      "chainId": 11155111,
      "block": "12263166",
      "blockHash": "0x19d355a61d8dc5a04e2f6c483463648442231278df01466f6840ef01a9fab92f",
      "step": "arbitrate",
      "decisionKey": "0x1e36688fecc0c48e94c25ae52b7ab5c094ba01f044b3662ba1757b52d8c26de8"
    },
    "collect": {
      "hash": "0x028d7e0d401adeb5f63dc05d5df4743fb188c39db3e4d0a1a2fe119691deded7",
      "chainId": 11155111,
      "block": "12263279",
      "blockHash": "0x72fabf30bce3b32c2719bc50d311a4ede205935a99ff33c10c0248095edc8802",
      "step": "collect",
      "txHash": "0x028d7e0d401adeb5f63dc05d5df4743fb188c39db3e4d0a1a2fe119691deded7",
      "blockNumber": "12263279",
      "escrowUid": "0xb58e4728224822d7e8e9fd6121ea104def358dc54ee3c0258933f7b07b6e19e6",
      "fulfilmentUid": "0x42ba899cb62b97a7ba8dc92ef3617783a992b9174a19eab3364d400d3742b4e8",
      "token": "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238",
      "beneficiary": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09",
      "amount": "1000000"
    }
  },
  "events": [
    {
      "revision": 1,
      "action": "created",
      "actor": "0x78aed8708927cfdd927673fa6aab36a3440fddb9"
    },
    {
      "revision": 2,
      "action": "propose",
      "actor": "0x78aed8708927cfdd927673fa6aab36a3440fddb9"
    },
    {
      "revision": 3,
      "action": "accept",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 4,
      "action": "reserved:approve",
      "actor": "0x78aed8708927cfdd927673fa6aab36a3440fddb9"
    },
    {
      "revision": 5,
      "action": "verified:payment:approve",
      "actor": "system:verifier"
    },
    {
      "revision": 6,
      "action": "reserved:fund",
      "actor": "0x78aed8708927cfdd927673fa6aab36a3440fddb9"
    },
    {
      "revision": 7,
      "action": "verified:payment:fund",
      "actor": "system:verifier"
    },
    {
      "revision": 8,
      "action": "fulfil",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 9,
      "action": "reserved:fulfilment",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 10,
      "action": "verified:payment:fulfilment",
      "actor": "system:verifier"
    },
    {
      "revision": 11,
      "action": "evidence",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 12,
      "action": "evidence",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 13,
      "action": "evidence",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 14,
      "action": "dispute",
      "actor": "0x78aed8708927cfdd927673fa6aab36a3440fddb9"
    },
    {
      "revision": 15,
      "action": "respond",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 16,
      "action": "verified:assessment",
      "actor": "system:verifier"
    },
    {
      "revision": 17,
      "action": "reserved:arbitrate",
      "actor": "0xeb33609f717534e23bd9f7a5aecac0c532d22f02"
    },
    {
      "revision": 18,
      "action": "verified:payment:arbitrate",
      "actor": "system:verifier"
    },
    {
      "revision": 19,
      "action": "reserved:collect",
      "actor": "0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09"
    },
    {
      "revision": 20,
      "action": "verified:payment:collect",
      "actor": "system:verifier"
    }
  ],
  "counsel": {
    "receiptStatus": "FINALIZED",
    "outcome": "FULFILLED",
    "reason": "The provided probe report and D1 audit confirm a single persisted order per idempotency key and the evidence identifies the deployed Cloudflare D1\u2011backed API, satisfying both criteria.",
    "findings": [
      {
        "criterion": 1,
        "result": "met",
        "finding": "Concurrent requests with the same idempotency key returned the same order ID and the inspection plus D1 audit show exactly one persisted order for each key.",
        "limitation": "Client\u2011side simultaneous dispatch cannot prove server overlap, but the database uniqueness constraint and authoritative D1 lookup enforce a single persisted order.",
        "evidence": [
          {
            "id": "70692855-d6fe-466f-859c-11a30da26c17",
            "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-probe.json",
            "contentHash": "0x82af7446f066d228e1b08c4d0f002a4a8ec16fb827f227c75ac020981c5168ab"
          },
          {
            "id": "76c848d5-3652-49cb-bcd3-3d041e14d391",
            "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-d1-audit.json",
            "contentHash": "0x5bac987912c0a44b2c106136fde6bfee7569a7ee4fce0c8ed2e2d18a032b89ef"
          }
        ]
      },
      {
        "criterion": 2,
        "result": "met",
        "finding": "The evidence includes the target URL and source commit identifying the deployed service and the D1 audit confirms counts from the Cloudflare D1 store, demonstrating results originated from the hosted API rather than a local fixture.",
        "limitation": "The verification relies on reported metadata and logs without external third\u2011party audit.",
        "evidence": [
          {
            "id": "70692855-d6fe-466f-859c-11a30da26c17",
            "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-probe.json",
            "contentHash": "0x82af7446f066d228e1b08c4d0f002a4a8ec16fb827f227c75ac020981c5168ab"
          },
          {
            "id": "76c848d5-3652-49cb-bcd3-3d041e14d391",
            "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/04244d70f13590e529684b939707c2ae84e0a7b2/evidence/reference-orders/47075345145-d1-audit.json",
            "contentHash": "0x5bac987912c0a44b2c106136fde6bfee7569a7ee4fce0c8ed2e2d18a032b89ef"
          },
          {
            "id": "8e5f8902-6a78-4ba6-8b92-797454867925",
            "reference": "https://raw.githubusercontent.com/luch91/arkhai-work-agreements/087226dd048dd9f95b7bf52599ba784c6532aaa4/reference-orders/worker.mjs",
            "contentHash": "0x261938da36634e863ee8a59511041edc5a2394ed1effd14754ff6fca048cbf73"
          }
        ]
      }
    ],
    "address": "0x128fE3C122B87aFa280C7E29618401AE17760a23",
    "chainId": 61997,
    "txHash": "0xfda3c4c54675471c9297c9e2410aeda54281a1ceed88b69d939f4697d5d53f8e",
    "inputHash": "0x4ffb6a8df534a7c96335afc49ea755a3a3695dc46c81ae0deab5d8adf3521826",
    "binding": {
      "agreementId": "18818732-167b-4d33-93f1-4d8766df7cbe",
      "agreementVersion": 1,
      "termsHash": "0xa1eecbed7af77d6c533a0f4c65df6202df5193735b4242a9e50dedf081e6d798",
      "escrowUid": "0xb58e4728224822d7e8e9fd6121ea104def358dc54ee3c0258933f7b07b6e19e6",
      "fulfilmentUid": "0x42ba899cb62b97a7ba8dc92ef3617783a992b9174a19eab3364d400d3742b4e8",
      "fulfilmentHash": "0xda25af9e74c033c3f83fa42a75cb4984a5ee2619c2b77205d745af8adddedd9a",
      "disputeId": "c264e0f0-71c8-485e-a4cf-f236d70e7af8",
      "openingHash": "0x1ff0cc0a89e0f6c9295e4793b3638506eec13e2cebfc359065a6339449ef2fcc"
    },
    "evidenceHash": "0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6",
    "assessments": {
      "dissensus": {
        "chainId": 61997,
        "address": "0x128394B37cA6E33f0b7711Ec6e87958568A36556",
        "hash": "0x57e5df4d8cf835d392231b1721719a3682b3fd5e131c3794cba7f458156a744d",
        "evidenceHash": "0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6",
        "result": {
          "contested": false,
          "dissensus_milli": 200,
          "question": "{\"agreement\":\"18818732-167b-4d33-93f1-4d8766df7cbe\",\"snapshot\":\"0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6\",\"criteria\":[\"For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.\",\"The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture.\"],\"objection\":\"Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact signed agreement.\",\"response\":\"The pinned hosted report records same-key requests and returned IDs; the independent D1 audit records persisted counts. The source and report identify the deployment, and the report states the timing limitation.\",\"question\":\"Does the fulfiller response resolve the objection against every listed acceptance criterion?\"}",
          "sample_size": 5,
          "verdict": "yes"
        },
        "recordId": 4
      },
      "open": {
        "chainId": 61997,
        "address": "0xa3dED11F25D11c71353b977Da36ebF8B040D2C65",
        "hash": "0x5ad7de23c4c645b663ea2b89fc97cbb7f2840beb24d7bf485cfe3dbcbb0d414e",
        "evidenceHash": "0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6",
        "result": {
          "question": "{\"agreement\":\"18818732-167b-4d33-93f1-4d8766df7cbe\",\"snapshot\":\"0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6\",\"criteria\":[\"For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.\",\"The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture.\"],\"objection\":\"Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact signed agreement.\",\"response\":\"The pinned hosted report records same-key requests and returned IDs; the independent D1 audit records persisted counts. The source and report identify the deployment, and the report states the timing limitation.\",\"question\":\"Does the fulfiller response resolve the objection against every listed acceptance criterion?\"}",
          "resolved": false,
          "stake": 0,
          "tier": "STRICT",
          "verdict": ""
        },
        "recordId": 6
      },
      "resolve": {
        "chainId": 61997,
        "address": "0xa3dED11F25D11c71353b977Da36ebF8B040D2C65",
        "hash": "0xb02efca5fa1da8e4b52c212c63758834ea73755ea5e4cb7a05411232c964a103",
        "evidenceHash": "0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6",
        "result": {
          "question": "{\"agreement\":\"18818732-167b-4d33-93f1-4d8766df7cbe\",\"snapshot\":\"0xd019de342f6a97bb60fcf08c03d28060bb0211224946bc444a8dab11533271f6\",\"criteria\":[\"For the deployed reference orders API, simultaneous requests with the same idempotency key and payload must return one order ID and leave exactly one persisted order.\",\"The submitted evidence must identify the tested deployment and demonstrate that the result came from the hosted API and its authoritative D1 store rather than a local SQLite fixture.\"],\"objection\":\"Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact signed agreement.\",\"response\":\"The pinned hosted report records same-key requests and returned IDs; the independent D1 audit records persisted counts. The source and report identify the deployment, and the report states the timing limitation.\",\"question\":\"Does the fulfiller response resolve the objection against every listed acceptance criterion?\"}",
          "resolved": true,
          "stake": 0,
          "tier": "STRICT",
          "verdict": "no"
        },
        "recordId": 6
      }
    },
    "feeDeposit": "400346250012941"
  }
};

export function applyPublishedCase(data, parties) {
  const p=publishedCase, previous=data.agreements.find(a=>a.id===p.id);
  const payer=p.receipts.fund.payer, fulfiller=p.receipts.fund.beneficiary;
  parties[payer]={name:'Reference payer',addr:payer,color:'#56c8ad'};
  parties[fulfiller]={name:'Reference fulfiller',addr:fulfiller,color:'#6ea8ff'};
  const replayedAt=Date.parse(p.verifiedAt);
  const evidence=p.evidence.map(e=>({...e,agrId:p.id,name:new URL(e.reference).pathname.split('/').at(-1),kind:e.type==='source'?'source':'report',url:e.reference,mediaSize:null,submittedAt:Date.parse(e.submittedAt),content:null}));
  const timeline=p.events.map(e=>({t:null,actor:e.actor===payer?'payer':e.actor===fulfiller?'fulfiller':'system',type:e.action,text:'Revision '+e.revision+' · '+e.action}));
  const record={...previous,title:'Retry-safe orders API · hosted reference',termsHash:p.termsHash,payer,fulfiller,criteria:p.terms.criteria,createdAt:null,updatedAt:replayedAt,revision:p.revision,evidenceIds:evidence.map(e=>e.id),timeline,
    decision:{...p.counsel,policy:'counsel-structured-2',verdict:'approve',finalizedAt:replayedAt,findings:p.counsel.findings.map(f=>({...f,evidence:f.evidence.map(e=>e.id)}))},
    payment:{...previous.payment,escrowUid:p.escrowUid,fulfilmentUid:p.fulfilmentUid},
    objection:'Simultaneous client dispatch alone does not prove server execution overlapped. Judge whether the hosted responses, source constraint and independent D1 row counts satisfy the exact signed agreement.'};
  const settlements=Object.entries(p.receipts).map(([step,r])=>({id:'reference-'+step,agrId:p.id,type:({fund:'funding',fulfilment:'attestation',arbitrate:'arbitration',collect:'collection'})[step]||step,network:'sepolia',txHash:r.hash,status:'verified',conf:null,ts:replayedAt,amount:r.amount?Number(r.amount)/1e6:null,note:'Published replay verified '+p.verifiedAt+' · block '+r.block}));
  settlements.push({id:'reference-counsel',agrId:p.id,type:'adjudication',network:'genlayer',txHash:p.counsel.txHash,status:'verified',conf:null,ts:replayedAt,amount:null,note:'Finalized Counsel receipt in the published replay'});
  return {...data,agreements:data.agreements.map(a=>a.id===p.id?record:a),evidence:[...data.evidence.filter(e=>e.agrId!==p.id),...evidence],settlements:[...data.settlements.filter(t=>t.agrId!==p.id),...settlements],activity:data.activity.filter(e=>e.agrId!==p.id)};
}
