const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const lines = value => value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const localDate = date => new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
const field = (name, label, value = '', { type = 'text', required = true, max = 1600, hint = '' } = {}) => `<div class="workflow-field"><label class="lbl" for="wf-${name}">${escape(label)}</label>${type === 'textarea'
  ? `<textarea class="inp" id="wf-${name}" name="${name}" maxlength="${max}" ${hint?`aria-describedby="wf-${name}-hint"`:''} ${required?'required':''}>${escape(value)}</textarea>`
  : `<input class="inp" id="wf-${name}" name="${name}" type="${type}" ${type!=='file'?`value="${escape(value)}"`:''} ${hint?`aria-describedby="wf-${name}-hint"`:''} ${required?'required':''} ${type==='text'?`maxlength="${max}"`:''}>`}${hint?`<span id="wf-${name}-hint" class="u-11 u-2">${escape(hint)}</span>`:''}</div>`;

export function renderWorkflow(m) {
  let body = '', label = 'Save';
  const f = m.values;
  if (m.kind === 'draft') {
    const steps = ['Scope', 'Criteria', 'Payment & review'];
    body = `<div class="wsteps">${steps.map((s,i)=>`<div class="wstep ${m.step===i?'on':''}">${i+1} · ${s}</div>`).join('')}</div>`;
    if (m.step === 0) body += field('fulfiller','Fulfiller wallet',f.fulfiller,{hint:m.agreement?'The fulfiller is fixed for this agreement. Create a new agreement to choose another wallet.':'The developer or agent accepting this work. Use a different wallet from the payer.'}).replace('name="fulfiller"',`name="fulfiller" ${m.agreement?'readonly':''}`) + field('task','Task',f.task,{type:'textarea',max:900}) + field('deliverables','Deliverables, one per line',f.deliverables,{type:'textarea'});
    if (m.step === 1) body += field('criteria','Acceptance criteria, one per line',f.criteria,{type:'textarea',hint:'Use one to eight observable criteria. These become part of the signed agreement.'}) + field('evidenceRequirements','Evidence requirements',f.evidenceRequirements,{type:'textarea',max:700}) + field('disputeProcedure','Dispute procedure',f.disputeProcedure,{type:'textarea',max:700});
    if (m.step === 2) body += `<div class="reviewbox u-mb10"><b>${escape(f.task)}</b><p class="u-11 u-2">Fulfiller: ${escape(f.fulfiller)}</p><ol class="workflow-list">${lines(f.criteria).map(c=>`<li>${escape(c)}</li>`).join('')}</ol></div>` + `<div class="u-grid2">${field('deadline','Delivery deadline (local time)',f.deadline,{type:'datetime-local'})}${field('expiry','Escrow expiry (local time)',f.expiry,{type:'datetime-local'})}</div><label class="workflow-field" for="wf-settlementMode"><span class="lbl">Settlement policy</span><select class="inp" name="settlementMode" id="wf-settlementMode"><option value="" ${!f.settlementMode?'selected':''}>Release on approval; payer reclaim after expiry</option><option value="rejection-refund" ${f.settlementMode?'selected':''}>Verified rejection can authorize a refund before expiry</option></select></label><div class="limtag" style="max-width:none">Payment: 1 test USDC on Ethereum Sepolia. Each payment needs wallet confirmation. An inconclusive decision cannot authorize release.</div>`;
    label = m.step < 2 ? 'Next' : m.agreement ? 'Save revised draft' : 'Save draft';
  } else if (m.kind === 'evidence') {
    body = `<label class="workflow-field" for="wf-type"><span class="lbl">Evidence type</span><select class="inp" name="type" id="wf-type">${['source','pull-request','ci-run','test-report','staging','statement'].map(t=>`<option ${f.type===t?'selected':''}>${t}</option>`).join('')}</select></label>` +
      field('repository','GitHub repository',f.repository,{required:false,hint:'owner/repository. Required for public evidence.'}) +
      field('commitSha','Full commit SHA',f.commitSha,{required:false,max:40}) + field('path','Repository file path',f.path,{required:false,hint:'For a source file, test report, staging report or statement. Automatic assessment supports up to three verified raw GitHub files, each at most 12,000 bytes.'}) + field('number','Pull request number or CI run ID',f.number,{required:false,max:16}) + field('file','Or upload a private file','',{type:'file',required:false,hint:'Up to 256 KiB. Private material remains participant-only and can require manual review.'});
    label = 'Submit evidence';
  } else if (m.kind === 'fulfil') {
    body = field('statement','Completion statement',f.statement,{type:'textarea',max:1600}) + field('deliverables','Delivered references, one per line',f.deliverables,{type:'textarea'});
    label = 'Submit fulfilment';
  } else if (m.kind === 'dispute') {
    body = `<div class="reviewbox u-mb10"><b>Accepted criteria</b><ol class="workflow-list">${m.agreement.criteria.map(c=>`<li>${escape(c)}</li>`).join('')}</ol></div>` + field('objection','Which requirement is not met, and why?',f.objection,{type:'textarea',max:1400,hint:'Submitting freezes the dispute opening and its current evidence.'});
    label = 'Open dispute';
  } else if (m.kind === 'respond') {
    body = `<div class="objection u-mb10">${escape(m.agreement.objection)}</div>` + field('response','Response to the payer objection',f.response,{type:'textarea',max:1200,hint:'Submitting freezes the response and queues the GenLayer assessment. Confirm your evidence is attached first.'});
    label = 'Respond & request assessment';
  }
  return `<div class="mscrim" data-action="modal-close"></div><div class="modal wide"><div class="m-h"><h3 id="modalTitle">${escape(m.title)}</h3><button class="iconbtn" data-action="modal-close" aria-label="Close">✕</button></div><form data-workflow><div class="m-b">${body}<p class="workflow-error" role="alert">${escape(m.error||'')}</p></div><div class="m-f">${m.kind==='draft'&&m.step>0?'<button type="button" class="btn btn-ghost" data-workflow-back>Back</button>':''}<button class="btn btn-pri" type="submit" ${m.pending?'disabled':''}>${m.pending?'Saving…':label}</button></div></form></div>`;
}

export function createWorkflows({ open, close, request, refresh, saved, notify, wallet }) {
  let current;
  const show = m => { current = m; open(m); };
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-workflow-back]') || !current || current.pending) return;
    const form = document.querySelector('[data-workflow]');
    Object.assign(current.values, Object.fromEntries(new FormData(form)));
    current.step--; current.error=''; show(current);
  });
  document.addEventListener('submit', async event => {
    if (!event.target.matches('[data-workflow]')) return;
    event.preventDefault();
    const m = current;
    if (!m || m.pending) return;
    const data = new FormData(event.target);
    Object.assign(m.values, Object.fromEntries(data));
    const f = m.values;
    try {
      if (!wallet()) throw new Error('Connect your wallet before submitting.');
      if (m.kind==='draft' && m.step<2) {
        if (m.step===0 && !/^0x[0-9a-f]{40}$/i.test(f.fulfiller.trim())) throw new Error('Enter a full Ethereum fulfiller address.');
        if (m.step===1 && (lines(f.criteria).length>8 || !lines(f.criteria).length)) throw new Error('Enter one to eight acceptance criteria.');
        m.step++; m.error='';show(m);return;
      }
      let path, body;
      if (m.kind==='draft') {
        const deadline=new Date(f.deadline), expiry=new Date(f.expiry);
        if (!(deadline.valueOf()>Date.now() && expiry>deadline)) throw new Error('Choose a future delivery deadline and an escrow expiry after it.');
        path=m.agreement?`agreements/${m.agreement.id}/revise`:'agreements';
        body={fulfiller:f.fulfiller.trim(),task:f.task.trim(),deliverables:lines(f.deliverables),criteria:lines(f.criteria),deadline:deadline.toISOString(),expiry:expiry.toISOString(),evidenceRequirements:f.evidenceRequirements.trim(),disputeProcedure:f.disputeProcedure.trim(),...(f.settlementMode?{settlementMode:f.settlementMode}:{})};
      } else {
        path=`agreements/${m.agreement.id}/${m.kind==='evidence'?'evidence':m.kind}`;
        if(m.kind==='fulfil') body={statement:f.statement.trim(),deliverables:lines(f.deliverables)};
        if(m.kind==='dispute') body={objection:f.objection.trim()};
        if(m.kind==='respond') body={response:f.response.trim()};
        if(m.kind==='evidence') {
          const file=data.get('file');
          if(file?.size){
            if(file.size>262144)throw new Error('Private files must be at most 256 KiB.');
            const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
            body={type:f.type,filename:file.name,content:btoa(binary)};
          }else{
            if(!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(f.repository.trim())||! /^(?:[a-f0-9]{40})$/.test(f.commitSha.trim()))throw new Error('Public evidence requires owner/repository and the full lowercase commit SHA.');
            const metadata=['pull-request','ci-run'].includes(f.type);
            if(metadata&&!/^\d{1,16}$/.test(f.number.trim()))throw new Error('Enter a pull request number or CI run ID.');
            if(!metadata&&!f.path.trim())throw new Error('Enter the repository-relative file path.');
            body={type:f.type,repository:f.repository.trim(),commitSha:f.commitSha.trim(),...(metadata?{number:f.number.trim()}:{path:f.path.trim()})};
          }
        }
      }
      m.pending=true;m.error='';show(m);
      const result=await request(path,body);
      close(); current=null;
      await refresh();
      saved(result.id||m.agreement?.id);
      notify('ok',m.kind==='draft'?'Draft saved':m.kind==='respond'?'Assessment requested':'Submission recorded','The Worker journal is the source of truth.');
    } catch(error){m.pending=false;m.error=error.message;if(current===m)show(m);}
  });
  return {
    open(kind,agreement){
      if(!wallet()){notify('info','Connect your wallet','Sign in to create or update your agreements.');return;}
      const terms=agreement?.raw.version.terms;
      show({type:'workflow',kind,agreement,step:0,title:({draft:agreement?'Revise agreement':'New agreement',evidence:'Submit evidence',fulfil:'Submit fulfilment',dispute:'Open dispute',respond:'Respond to dispute'})[kind],values:kind==='draft'?{
        fulfiller:agreement?.fulfiller||'',task:terms?.task||'',deliverables:terms?.deliverables.join('\n')||'',criteria:terms?.criteria.join('\n')||'',evidenceRequirements:terms?.evidenceRequirements||'',disputeProcedure:terms?.disputeProcedure||'',deadline:localDate(new Date(terms?.deadline||Date.now()+7*86400000)),expiry:localDate(new Date(terms?.expiry||Date.now()+14*86400000)),settlementMode:terms?.settlementMode||''
      }:{type:'test-report',repository:'',commitSha:'',path:'',number:'',statement:'',deliverables:'',objection:'',response:''}});
    },
  };
}
