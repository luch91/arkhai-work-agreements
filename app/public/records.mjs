export const displayStates = {
  draft: 'draft', proposed: 'proposed', accepted: 'accepted', token_approved: 'accepted',
  funded: 'funded', fulfilment_pending: 'delivered', under_review: 'delivered', disputed: 'disputed',
  assessment_pending: 'adjudicating', manual_review: 'manual_review', release_ready: 'release_pending',
  arbitrated: 'release_pending', refund_ready: 'refund_pending', refund_claimed: 'refund_pending',
  refund_authorised: 'refund_pending', settled: 'settled', refunded: 'refunded', declined: 'declined',
};
export function projectRecords(bundles, parties) {
  const data = { agreements: [], evidence: [], settlements: [], activity: [] };
  const rank = { draft:0, declined:0, proposed: 0, accepted: 1, funded: 2, delivered: 3, disputed: 3, adjudicating: 4, manual_review: 4, release_pending: 5, refund_pending: 5, settled: 6, refunded: 6, expired: 0 };
  for (const bundle of bundles) {
    const { agreement: a, jobs = [], events = [] } = bundle;
    for (const [role, color] of [['payer', '#56c8ad'], ['fulfiller', '#6ea8ff'], ['oracle', '#f4c16e']]) {
      parties[a[role]] = { name: role, addr: a[role], color };
    }
    const eventTime=action=>events.findLast(e=>e.action===action)?.created_at;
    const timeline = events.map(event => ({ t: Date.parse(event.created_at), actor: ['payer', 'fulfiller', 'oracle'].find(role => a[role] === event.actor) || 'system', type: event.action, text: event.action, hash: event.request_hash }));
    const status = displayStates[a.state] || 'manual_review';
    const evidence = a.evidence.map(e => ({ ...e, agrId: a.id, name: e.visibility==='private'?e.source:(e.reference?.split('/').at(-1)||e.source||e.type||e.id), kind: e.type==='source'?'source':e.type==='ci-run'?'receipt':'report',
      url: e.visibility === 'private' ? '' : e.reference, mediaSize: e.mediaSize ?? null, submittedAt: Date.parse(e.submittedAt), content: null,
    }));
    data.evidence.push(...evidence);
    const decision = a.decision ? { ...a.decision, verdict: a.decision.outcome, policy: a.decision.policy || 'Counsel',
      txHash: a.decision.txHash || a.decision.hash, finalizedAt: Date.parse(eventTime('verified:assessment')),
      reason: a.decision.reason || a.decision.rationale || '',
      findings: (a.decision.findings || []).map((f, i) => ({ ...f, criterion: f.criterion || i + 1,
        result: ({ unmet: 'not_met', uncertain: 'unclear' })[f.result] || f.result,
        evidence: (f.evidence || f.evidenceIds || []).map(e => typeof e === 'string' ? e : e.id) })),
    } : null;
    data.agreements.push({ id: a.id, live: true, raw: a, jobs, title: a.version.terms.task, status,
      payer: a.payer, fulfiller: a.fulfiller, version: a.version.number, revision: a.revision, termsHash: a.version.hash,
      amount: Number(a.version.terms.payment.amount) / 1e6, criteria: a.version.terms.criteria, evidenceIds: evidence.map(e => e.id),
      tags: [a.state], archived: false, reached: rank[status], createdAt: timeline[0]?.t, updatedAt: timeline.at(-1)?.t,
      refundPolicy: a.version.terms.settlementMode === 'rejection-refund' ? 'full' : 'expiry',
      decision, objection: a.dispute?.objection, timeline,
      payment: { escrowUid: a.escrow?.uid, fulfilmentUid: a.fulfilment?.uid, arbitrated: a.state === 'arbitrated' || a.state === 'settled' },
    });
    for (const event of timeline) data.activity.push({ ...event, id: `${a.id}:${event.t}:${event.type}`, agrId: a.id, agrTitle: a.version.terms.task });
    for (const job of jobs) {
      if (!job.tx_hash) continue;
      const step=job.kind.replace('payment:','');
      const status=job.receipt?.reverted?'failed':job.status==='verified'?'verified':job.status==='blocked'?'blocked':'pending';
      const time=events.find(e=>e.request_key==='verified:'+job.id)?.created_at||(jobs.filter(j=>j.kind===job.kind).length===1?eventTime('reserved:'+step):null);
      data.settlements.push({id:job.id,agrId:a.id,type:({fund:'funding',collect:'collection',fulfilment:'attestation',arbitrate:'arbitration',assessment:'adjudication','refund-on-rejection':'refund'})[step]||step,
        network:job.kind==='assessment'?'genlayer':'sepolia',txHash:job.tx_hash,status,conf:null,ts:Date.parse(time),
        amount:status==='verified'&&['fund','collect','refund','refund-on-rejection'].includes(step)?Number(a.version.terms.payment.amount)/1e6:null,
        note:job.last_error||job.status});
    }
  }
  data.activity.sort((a, b) => b.t - a.t);
  return data;
}
