/* MCLASS Uganda Admissions UI - additive to the existing portal */
(function(){
'use strict';
const $=id=>document.getElementById(id), esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const assignedRoles=()=>{
 if(!window.cur)return [];
 const legacy=String(cur.role||'').trim().toLowerCase().replace(/\s+/g,'_');
 const assigned=Array.isArray(cur.assigned_roles)?cur.assigned_roles:[];
 // Active role assignments take precedence; use the legacy primary role only for accounts with no assignment rows.
 const effective=assigned.length?assigned:[legacy];
 return Array.from(new Set(effective.map(r=>String(r||'').trim().toLowerCase().replace(/\s+/g,'_'))));
};
const hasRole=r=>assignedRoles().includes(r);
const role=()=>{const operational=['admissions_officer','admissions','academic_registrar','faculty_registrar','dean','hod','bursar','applicant'];return operational.find(hasRole)||''};
const money=n=>'UGX '+Number(n||0).toLocaleString();
let admissionsNotificationTimerStarted=false;
const staff=()=>['admissions','admissions_officer','academic_registrar','faculty_registrar','dean','hod'].some(hasRole);
const bursar=()=>hasRole('bursar');
const applicant=()=>hasRole('applicant');
function addNav(){
 const allowed=staff()||bursar()||applicant();
 if(!allowed||$('t-admissions'))return;
 const side=document.querySelector('.sidebar');if(!side)return;
 const ref=$('tset')||$('tbu')||$('th');
 if(ref&&ref.parentNode){const b=document.createElement('button');b.id='tAdmissionsNav';b.textContent='ADMISSIONS';b.onclick=()=>tab('admissions');ref.parentNode.insertBefore(b,ref);}
 const content=document.querySelector('.content');if(!content)return;
 const d=document.createElement('div');d.id='t-admissions';d.className='card';d.style.display='none';d.innerHTML='<div id="admRoot"></div>';content.appendChild(d);
}
function styles(){if($('admStyles'))return;const s=document.createElement('style');s.id='admStyles';s.textContent='.adm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.adm-box{border:1px solid #dbe3ee;border-radius:12px;padding:12px;margin:10px 0;background:var(--card,#fff)}.adm-box input,.adm-box select,.adm-box textarea{width:100%;padding:10px;margin:5px 0;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#172033}.adm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.adm-muted{font-size:12px;color:#64748b}.adm-table{width:100%;border-collapse:collapse;font-size:12px}.adm-table th,.adm-table td{padding:8px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}.adm-pill{display:inline-block;padding:4px 8px;border-radius:20px;background:#e0f2fe;font-size:10px;font-weight:800}.adm-actions button{margin:3px}';document.head.appendChild(s)}
function field(id,label,type='text',placeholder=''){return '<label>'+label+'</label><input id="'+id+'" type="'+type+'" placeholder="'+esc(placeholder)+'">'}
function box(title,body){return '<section class="adm-box"><h3>'+title+'</h3>'+body+'</section>'}
async function feeSettings(){
 const root=$('admFees');if(!root)return;
 const {data,error}=await sup.from('admissions_fee_schedules').select('*').order('created_at',{ascending:false}).limit(100);
 root.innerHTML=box('Set application and registration fees',
 '<p class="adm-muted">Set approved university charges by academic year, intake and programme. Amounts are in UGX. Previous schedules are retained.</p>'+
 '<div class="adm-grid"><div>'+field('afYear','Academic year','text','2027/2028')+'</div><div>'+field('afIntake','Intake','text','August 2027')+'</div><div><label>Fee type</label><select id="afType"><option value="application">Application fee</option><option value="registration">Registration fee</option></select></div><div>'+field('afProgramme','Programme (optional)','text','Leave blank for all programmes')+'</div><div>'+field('afAmount','Amount (UGX)','number','Enter approved amount')+'</div><div>'+field('afCategory','Applicant category','text','general')+'</div></div><button class="btn btn-green" id="afSave">Save fee schedule</button><p id="afMsg" class="adm-muted"></p>')+
 '<h4>Existing fee schedules</h4>'+(error?'<p>Could not load schedules: '+esc(error.message)+'</p>':(data||[]).map(x=>'<div class="adm-row adm-box"><b>'+esc(x.fee_type.toUpperCase())+'</b><span>'+money(x.amount)+'</span><span>'+esc(x.academic_year)+' · '+esc(x.intake)+'</span><span>'+esc(x.programme||'All programmes')+'</span><span class="adm-pill">'+(x.active?'ACTIVE':'INACTIVE')+'</span></div>').join('')||'<p class="adm-muted">No fee schedules configured.</p>'));
 $('afSave').onclick=async()=>{const v=Number($('afAmount').value);if(!$('afYear').value.trim()||!$('afIntake').value.trim()||!Number.isFinite(v)||v<0)return alert('Enter academic year, intake and a valid non-negative amount.');const {error}=await sup.from('admissions_fee_schedules').insert({fee_type:$('afType').value,academic_year:$('afYear').value.trim(),intake:$('afIntake').value.trim(),programme:$('afProgramme').value.trim()||null,applicant_category:$('afCategory').value.trim()||'general',amount:v,created_by:(await sup.auth.getUser()).data.user.id});if(error)return $('afMsg').textContent='Save failed: '+error.message;$('afMsg').textContent='Fee schedule saved.';feeSettings();};
}
async function paymentDesk(){
 const root=$('admPayments');if(!root)return;
 const {data,error}=await sup.from('admissions_fee_payments').select('*,admissions_applications(application_no,full_name,email)').order('created_at',{ascending:false}).limit(150);
 root.innerHTML=box('Admissions payment verification','<p class="adm-muted">Verify only against the university bank statement, mobile-money merchant statement or trusted provider confirmation. Uploaded proof alone is not confirmation.</p>'+
 (error?'<p>Could not load payments: '+esc(error.message)+'</p>':(data||[]).map(p=>'<div class="adm-box"><div class="adm-row"><b>'+esc(p.payment_reference)+'</b><span class="adm-pill">'+esc(p.status.toUpperCase())+'</span></div><p>'+esc(p.admissions_applications&&p.admissions_applications.full_name||'Applicant')+' · '+esc(p.admissions_applications&&p.admissions_applications.application_no||'')+'</p><p>'+esc(p.fee_type)+' fee · <b>'+money(p.amount)+'</b> · '+esc(p.payment_method||'method not stated')+'</p><p class="adm-muted">Provider reference: '+esc(p.provider_transaction_id||'-')+' · Evidence: '+(p.evidence_url?'<a href="'+esc(p.evidence_url)+'" target="_blank" rel="noopener">View</a>':'-')+'</p>'+(p.status==='awaiting_verification'?'<label>Bursar note</label><input id="pn_'+p.id+'" placeholder="Bank/provider reference checked or reason"><div class="adm-actions"><button class="btn btn-green" data-pay="'+p.id+'" data-ok="1">Verify payment</button><button class="btn" data-pay="'+p.id+'" data-ok="0">Reject claim</button></div>':'')+'</div>').join('')||'<p class="adm-muted">No admissions payments found.</p>'));
 root.querySelectorAll('[data-pay]').forEach(b=>b.onclick=async()=>{const note=$('pn_'+b.dataset.pay)?.value||'';if(b.dataset.ok==='0'&&note.trim().length<3)return alert('Give a reason for rejecting the payment claim.');b.disabled=true;const {error}=await sup.rpc('admissions_verify_payment',{p_payment_id:b.dataset.pay,p_approve:b.dataset.ok==='1',p_note:note});if(error){b.disabled=false;return alert(error.message)}paymentDesk();});
}
async function applicationDesk(){
 const root=$('admApplications');if(!root)return;
 const {data,error}=await sup.from('admissions_applications').select('*').order('created_at',{ascending:false}).limit(150);
 root.innerHTML=box('Applications and selection','<p class="adm-muted">Review applications against the approved programme-specific UNEB A-Level requirements and available places. The system stores subject results and choices; do not apply an assumed universal points formula.</p>'+
 (error?'<p>Could not load applications: '+esc(error.message)+'</p>':'<p class="adm-muted">Fully paid and Bursar-verified applications are shown for review. '+(data||[]).filter(a=>a.application_fee_status!=='paid'&&a.application_fee_status!=='waived').length+' application(s) remain unpaid or unverified and are excluded from this work queue.</p>' + ((data||[]).filter(a=>a.application_fee_status==='paid'||a.application_fee_status==='waived').map(a=>'<div class="adm-box"><div class="adm-row"><b>'+esc(a.application_no)+'</b><span class="adm-pill">'+esc(a.status.toUpperCase())+'</span></div><p>'+esc(a.full_name)+' · '+esc(a.email)+'</p><p>UCE index: '+esc(a.uce_index_number||'not entered')+' ('+esc(a.uce_exam_year||'')+') · UCE results: '+esc(JSON.stringify(a.uce_results||{}))+'</p><p>UACE index: '+esc(a.uace_index_number||a.uneb_index_number||'not entered')+' ('+esc(a.uace_exam_year||a.uneb_exam_year||'')+') · UACE results: '+esc(JSON.stringify(a.alevel_results||{}))+'</p><p>Choices: '+esc((a.programme_choices||[]).map(x=>typeof x==='string'?x:x.programme||'').join(', '))+'</p><div class="adm-row"><select id="as_'+a.id+'"><option value="under_review">Under review</option><option value="selected">Selected</option><option value="waiting_list">Waiting list</option><option value="not_selected">Not selected</option></select><button class="btn" data-review="'+a.id+'">Save decision</button></div><div class="adm-row"><input id="op_'+a.id+'" placeholder="Programme to offer"><input id="of_'+a.id+'" placeholder="Faculty"><input id="od_'+a.id+'" placeholder="Department"><button class="btn btn-green" data-offer="'+a.id+'">Issue offer</button></div></div>').join('')||'<p class="adm-muted">No fully paid applications are ready for review.</p>')));
 root.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{const status=$('as_'+b.dataset.review).value;const {error}=await sup.rpc('admissions_record_review',{p_application_id:b.dataset.review,p_status:status,p_note:null});if(error)return alert(error.message);alert('Application review saved and applicant notified.');applicationDesk();});
 root.querySelectorAll('[data-offer]').forEach(b=>b.onclick=async()=>{const id=b.dataset.offer,programme=$('op_'+id).value.trim();if(!programme)return alert('Enter the selected programme.');const {error}=await sup.rpc('admissions_issue_offer',{p_application_id:id,p_programme:programme,p_faculty:$('of_'+id).value.trim()||null,p_department:$('od_'+id).value.trim()||null,p_expires_at:null});if(error)return alert(error.message);alert('Admission offer issued.');applicationDesk();});
}
async function applicantDesk(){
 const root=$('admApplicant');if(!root)return;
 const authResult=await sup.auth.getUser();const applicantId=authResult.data&&authResult.data.user&&authResult.data.user.id;if(!applicantId){root.innerHTML='<p>Please sign in to access your applicant account.</p>';return;}const {data:apps,error}=await sup.from('admissions_applications').select('*').eq('applicant_auth_id',applicantId).order('created_at',{ascending:false});
 root.innerHTML=box('My applications','<p class="adm-muted">Apply using your official UNEB UCE and UACE results. Enter results exactly as shown on your result slips. Selection follows the published requirements for each programme.</p>'+
 '<h4>O-Level (UCE)</h4><div class="adm-grid">'+field('apUceIndex','UCE index number')+field('apUceYear','UCE examination year','number')+'</div><label>UCE subjects and grades (one per line, e.g. English: 2)</label><textarea id="apUceResults" rows="4" placeholder="English: 2&#10;Mathematics: 3&#10;..."></textarea><h4>A-Level (UACE)</h4><div class="adm-grid">'+field('apUaceIndex','UACE index number')+field('apYear','UACE examination year','number')+'</div><label>UACE subjects and grades (one per line, e.g. Mathematics: A)</label><textarea id="apResults" rows="4" placeholder="Mathematics: A&#10;Economics: B&#10;..."></textarea><div class="adm-grid">'+field('apName','Full name')+field('apEmail','Email','email')+field('apPhone','Phone')+field('apSchool','A-Level school')+field('apAcademic','Academic year','text','2027/2028')+field('apIntake','Intake','text','August')+'</div>'+
 '<label>Programme choices in order of preference (one per line)</label><textarea id="apChoices" rows="3" placeholder="Bachelor of ...&#10;Bachelor of ..."></textarea><button class="btn btn-green" id="apCreate">Save application draft</button><p id="apMsg" class="adm-muted"></p>')+
 (error?'<p>'+esc(error.message)+'</p>':'')+
 ((apps||[]).map(a=>'<div class="adm-box"><b>'+esc(a.application_no)+'</b> · '+esc(a.status)+'<p>'+esc(a.academic_year)+' · '+esc(a.intake)+' · Application fee: '+esc(a.application_fee_status)+'</p><button class="btn" data-appfee="'+a.id+'">Create application-fee payment claim</button><button class="btn" data-submitapp="'+a.id+'">Submit application</button><div id="admOffer_'+a.id+'"></div></div>').join('')||'<p class="adm-muted">No applications yet.</p>'));
 $('apCreate').onclick=async()=>{const choices=$('apChoices').value.split('\n').map(x=>x.trim()).filter(Boolean),lines=$('apResults').value.split('\n').map(x=>x.trim()).filter(Boolean),results={};lines.forEach(x=>{const i=x.lastIndexOf(':');if(i>0)results[x.slice(0,i).trim()]=x.slice(i+1).trim()});if(!$('apName').value.trim()||!$('apEmail').value.trim()||!$('apAcademic').value.trim()||!$('apIntake').value.trim()||!choices.length)return alert('Complete your name, email, academic year, intake and at least one programme choice.');const appNo='APP-'+new Date().getFullYear()+'-'+Math.random().toString(36).slice(2,8).toUpperCase();const {error}=await sup.from('admissions_applications').insert({application_no:appNo,applicant_auth_id:(await sup.auth.getUser()).data.user.id,full_name:$('apName').value.trim(),email:$('apEmail').value.trim(),phone:$('apPhone').value.trim()||null,previous_school:$('apSchool').value.trim()||null,uneb_index_number:$('apUaceIndex').value.trim()||null,uneb_exam_year:Number($('apYear').value)||null,alevel_results:results,uce_index_number:$('apUceIndex').value.trim()||null,uce_exam_year:Number($('apUceYear').value)||null,uce_results:(()=>{const o={};$('apUceResults').value.split('\n').map(x=>x.trim()).filter(Boolean).forEach(x=>{const i=x.lastIndexOf(':');if(i>0)o[x.slice(0,i).trim()]=x.slice(i+1).trim()});return o})(),uace_index_number:$('apUaceIndex').value.trim()||null,uace_exam_year:Number($('apYear').value)||null,programme_choices:choices.map((programme,i)=>({preference:i+1,programme})),academic_year:$('apAcademic').value.trim(),intake:$('apIntake').value.trim()});if(error)return $('apMsg').textContent=error.message;$('apMsg').textContent='Draft saved. Next, create the application-fee payment claim.';applicantDesk();};
 root.querySelectorAll('[data-prnpaid]').forEach(b=>b.onclick=async()=>{const method=prompt('Payment channel used: bank, mtn, airtel, card or other','mtn');if(!method)return;const ref=prompt('Enter the bank/mobile-money transaction reference shown after payment:','');if(!ref||!ref.trim())return alert('The payment transaction reference is required.');b.disabled=true;const {error}=await sup.rpc('admissions_record_prn_payment',{p_payment_id:b.dataset.prnpaid,p_method:method.toLowerCase(),p_provider_reference:ref.trim(),p_evidence_url:null});if(error){b.disabled=false;return alert(error.message)}alert('Payment details submitted. The Bursar must verify the transaction before the application can proceed.');applicantDesk()});root.querySelectorAll('[data-appfee]').forEach(b=>b.onclick=async()=>{const method=prompt('Which approved channel will you use? bank, mtn, airtel, card or other','mtn');if(!method)return;const {error}=await sup.rpc('admissions_submit_payment_claim',{p_application_id:b.dataset.appfee,p_fee_type:'application',p_method:method.toLowerCase(),p_evidence_url:null,p_provider_reference:null});if(error)return alert(error.message);const {data:pay}=await sup.from('admissions_fee_payments').select('payment_reference,amount').eq('application_id',b.dataset.appfee).eq('fee_type','application').order('created_at',{ascending:false}).limit(1);alert('Payment reference: '+(pay&&pay[0]?pay[0].payment_reference:'created')+'\\nAmount: '+(pay&&pay[0]?money(pay[0].amount):'see invoice')+'\\nPay using the university instructions. Bursar verification is still required.');applicantDesk();});
 root.querySelectorAll('[data-submitapp]').forEach(b=>b.onclick=async()=>{const {error}=await sup.rpc('admissions_submit_application',{p_application_id:b.dataset.submitapp});if(error)return alert(error.message);alert('Application submitted to Admissions.');applicantDesk();});for(const a of (apps||[])){const host=$('admOffer_'+a.id);if(!host)continue;const {data:payments}=await sup.from('admissions_fee_payments').select('fee_type,payment_reference,amount,status,payment_method,created_at,bursar_note').eq('application_id',a.id).order('created_at',{ascending:false});if(payments&&payments.length){const ph=document.createElement('div');ph.className='adm-box';ph.innerHTML='<b>Payment history and PRNs</b>'+payments.map(p=>'<div class="adm-box"><p>'+esc(p.fee_type)+' · <b>'+esc(p.payment_reference)+'</b> · '+money(p.amount)+' · <span class="adm-pill">'+esc(p.status)+'</span></p><p class="adm-muted">'+new Date(p.created_at).toLocaleString()+' · '+esc(p.payment_method||'')+(p.bursar_note?' · '+esc(p.bursar_note):'')+'</p>'+(p.status==='prn_issued'?'<button class="btn btn-green" data-prnpaid="'+p.id+'">I have paid this PRN</button>':'')+'</div>').join('');host.appendChild(ph);}const {data:offers}=await sup.from('admissions_offers').select('*').eq('application_id',a.id).order('issued_at',{ascending:false});(offers||[]).forEach(o=>{const card=document.createElement('div');card.className='adm-box';card.innerHTML='<b>Admission offer: '+esc(o.programme)+'</b><p>Faculty: '+esc(o.faculty||'-')+' · Department: '+esc(o.department||'-')+'</p><p>Reference: '+esc(o.offer_reference)+' · Status: '+esc(o.offer_status)+'</p>'+(o.offer_status==='issued'?'<button class="btn btn-green" data-accept="'+o.id+'">Accept offer</button> <button class="btn" data-decline="'+o.id+'">Decline offer</button>':(o.offer_status==='accepted'?'<button class="btn btn-green" data-regfee="'+a.id+'">Create registration-fee payment claim</button>':''));host.appendChild(card);});}root.querySelectorAll('[data-accept],[data-decline]').forEach(b=>b.onclick=async()=>{const {error}=await sup.rpc('admissions_respond_offer',{p_offer_id:b.dataset.accept||b.dataset.decline,p_accept:!!b.dataset.accept});if(error)return alert(error.message);alert('Admission offer response saved.');applicantDesk();});root.querySelectorAll('[data-regfee]').forEach(b=>b.onclick=async()=>{const method=prompt('Which approved channel will you use? bank, mtn, airtel, card or other','mtn');if(!method)return;const {error}=await sup.rpc('admissions_submit_payment_claim',{p_application_id:b.dataset.regfee,p_fee_type:'registration',p_method:method.toLowerCase(),p_evidence_url:null,p_provider_reference:null});if(error)return alert(error.message);const {data:pay}=await sup.from('admissions_fee_payments').select('payment_reference,amount').eq('application_id',b.dataset.regfee).eq('fee_type','registration').order('created_at',{ascending:false}).limit(1);alert('Registration payment reference: '+(pay&&pay[0]?pay[0].payment_reference:'created')+'\\nAmount: '+(pay&&pay[0]?money(pay[0].amount):'see invoice')+'\\nBursar verification is required.');applicantDesk();});
}
async function registrationDesk(){
 const host=$('admRegistrationQueue');if(!host)return;
 const {data,error}=await sup.from('admissions_student_conversion_queue').select('*,admissions_applications(application_no,full_name,email,phone)').order('created_at',{ascending:false}).limit(100);
 if(error){host.innerHTML='<p>Could not load registration queue: '+esc(error.message)+'</p>';return;}
 const {data:groups}=await sup.from('course_groups').select('name').order('name');
 const groupOptions=(groups||[]).map(g=>'<option value=\"'+esc(g.name)+'\">'+esc(g.name)+'</option>').join('');
 const rows=data||[];
 host.innerHTML=rows.length?rows.map(q=>{
  const app=q.admissions_applications||{};
  let action='';
  if(hasRole('faculty_registrar')&&q.status==='awaiting_faculty_verification'){
   action='<label>Assigned student registration number</label><input id="reg_'+q.id+'" placeholder="Enter approved student ID"><button class="btn btn-green" data-facverify="'+q.id+'">Complete faculty verification</button>';
  }else if(hasRole('academic_registrar')&&q.status==='awaiting_academic_registrar'){
   action='<label>Assign student course group</label><select id="cg_'+q.id+'"><option value="">Select course group</option>'+groupOptions+'</select><button class="btn btn-green" data-academicapprove="'+q.id+'">Approve final registration</button>';
  }else if(hasRole('academic_registrar')&&q.status==='ready_for_account'){
   action='<button class="btn btn-green" data-completereg="'+q.id+'">Create student account and complete registration</button>';
  }
  return '<div class="adm-box"><div class="adm-row"><b>'+esc(app.application_no||'Application')+'</b><span class="adm-pill">'+esc(q.status.replace(/_/g,' ').toUpperCase())+'</span></div>'+
   '<p>'+esc(app.full_name||'Applicant')+' · '+esc(app.email||'')+'</p><p>'+esc(q.programme||'')+' · '+esc(q.faculty||'Faculty pending')+' · '+esc(q.department||'Department pending')+'</p>'+
   '<p>Student ID: '+esc(q.assigned_reg_no||'Not yet assigned')+'</p>'+action+'</div>';
 }).join(''):'<p class="adm-muted">No student registrations are waiting in your authorized queue.</p>';
 host.querySelectorAll('[data-facverify]').forEach(b=>b.onclick=async()=>{
  const reg=$('reg_'+b.dataset.facverify).value.trim();
  if(!reg)return alert('Enter the approved student registration number.');
  b.disabled=true;
  const {error}=await sup.rpc('admissions_faculty_verify_registration',{p_queue_id:b.dataset.facverify,p_assigned_reg_no:reg});
  if(error){b.disabled=false;return alert(error.message);}
  alert('Faculty verification completed. The Academic Registrar has been notified.');
  registrationDesk();
 });
 host.querySelectorAll('[data-academicapprove]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;
  const courseGroup=$('cg_'+b.dataset.academicapprove).value;if(!courseGroup){b.disabled=false;return alert('Select the student's course group.');}const {error}=await sup.rpc('admissions_academic_approve_registration',{p_queue_id:b.dataset.academicapprove,p_course_group:courseGroup});
  if(error){b.disabled=false;return alert(error.message);}
  alert('Final registration approved. The student account is ready to be created.');
  registrationDesk();
 });
 host.querySelectorAll('[data-completereg]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;
  const {data,error}=await sup.functions.invoke('admissions-registration',{body:{queue_id:b.dataset.completereg}});
  if(error||!data||!data.ok){b.disabled=false;return alert((data&&data.message)||(error&&error.message)||'Student registration could not be completed.');}
  alert('Student registration completed. Student ID: '+data.reg_no);
  registrationDesk();
 });
}
async function notificationInbox(){
 const host=$('admNotifications');if(!host)return;
 const {data,error}=await sup.from('admissions_notifications').select('*').order('created_at',{ascending:false}).limit(40);
 host.innerHTML=box('Notifications','<p class="adm-muted">Admissions, payment and registration updates assigned to this account.</p>'+(error?'<p>Could not load notifications: '+esc(error.message)+'</p>':(data||[]).map(n=>'<div class="adm-box"><div class="adm-row"><b>'+esc(n.title)+'</b><span class="adm-muted">'+new Date(n.created_at).toLocaleString()+'</span></div><p>'+esc(n.message)+'</p>'+(n.read_at?'':'<button class="btn" data-notread="'+n.id+'">Mark as read</button>')+'</div>').join('')||'<p class="adm-muted">No notifications yet.</p>'));
 host.querySelectorAll('[data-notread]').forEach(b=>b.onclick=async()=>{const {error}=await sup.from('admissions_notifications').update({read_at:new Date().toISOString()}).eq('id',b.dataset.notread);if(error)return alert(error.message);notificationInbox()});
}
async function render(){
 if(!$('admRoot'))return;styles();const r=$('admRoot');
 let html='<h2>Admissions & Student Registration</h2><div id="admNotifications"></div>';
 if(staff())html+=box('Admissions Office','<div id="admApplications">Loading applications…</div>');
 if(hasRole('academic_registrar')||hasRole('faculty_registrar'))html+=box('Student Registration Queue','<div id="admRegistrationQueue">Loading registration queue…</div>');
 if(bursar())html+=box('Bursar · Admissions payments','<div id="admPayments">Loading payment claims…</div>');
 if(bursar())html+=box('Admissions fee configuration','<div id="admFees">Loading fee schedules…</div>');
 if(applicant())html+=box('Applicant portal','<div id="admApplicant">Loading your applications…</div>');
 r.innerHTML=html;
 if(staff())await applicationDesk();if(hasRole('academic_registrar')||hasRole('faculty_registrar'))await registrationDesk();if(bursar()){await paymentDesk();await feeSettings();}if(applicant())await applicantDesk();await notificationInbox();
}
function wrap(){
 addNav();const old=window.tab;if(typeof old==='function'&&!old._admissions){window.tab=function(n){if(n==='admissions'){addNav();document.querySelectorAll('.content > div').forEach(d=>d.style.display='none');$('t-admissions').style.display='block';document.querySelectorAll('.sidebar button').forEach(b=>b.classList.remove('active'));$('tAdmissionsNav')?.classList.add('active');render();return;}return old.apply(this,arguments)};window.tab._admissions=true;}
 const init=window.init;if(typeof init==='function'&&!init._admissions){window.init=async function(){const v=await init.apply(this,arguments);addNav();if(!admissionsNotificationTimerStarted){admissionsNotificationTimerStarted=true;setInterval(function(){const panel=$('t-admissions');if(panel&&panel.style.display!=='none')notificationInbox()},45000)}return v};window.init._admissions=true;}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',wrap);else wrap();
window.loadMclassAdmissions=render;
})();