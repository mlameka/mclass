/* MCLASS Finance workspace: read-only ledger views and approved bank-change workflow. */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var money=function(v){return 'UGX '+Math.round(Number(v)||0).toLocaleString()};
var date=function(v){if(!v)return '—';var d=new Date(v);return isNaN(d)?'—':d.toLocaleString()};
var roles=['vc','dvc_finance_admin','bursar','internal_auditor','chancellor'];
var activeUser=null,ready=false;
function hasFinanceRole(role){return !!activeUser&&Array.isArray(activeUser.assigned_roles)&&activeUser.assigned_roles.indexOf(role)>=0;}
function el(tag,attrs,html){var n=document.createElement(tag);Object.keys(attrs||{}).forEach(function(k){n.setAttribute(k,attrs[k])});n.innerHTML=html||'';return n}
function section(title,id,body){return '<section class="card" style="margin:12px 0;border:1px solid #dbeafe"><h3>'+title+'</h3><div id="'+id+'">'+body+'</div></section>'}
function studentPanel(){
 var tuition=$('t-tuition');if(!tuition||$('financeStudentHistory'))return;
 tuition.appendChild(el('section',{id:'financeStudentHistory',class:'card',style:'margin-top:14px;border:1px solid #bfdbfe'},'<h3>🧾 Payment history</h3><p style="color:#475569;font-size:13px">Confirmed payments recorded in the MCLASS finance ledger.</p><div id="financeStudentRows">Loading payment history…</div>'));
 loadTransactions(true);
}
function staffPanel(){
 var sb=$('sb'),content=document.querySelector('.content');if(!sb||!content)return;
 var btn=$('tfinance');
 if(!btn){
  btn=el('button',{id:'tfinance',onclick:"tab('finance');closeMenu()",style:'background:#eff6ff;border-left:4px solid #2563eb'},'💼 Finance & Audit');
  var ref=$('tbu');
  if(ref&&ref.parentNode)ref.parentNode.insertBefore(btn,ref.nextSibling);else sb.appendChild(btn);
 }else{
  btn.setAttribute('onclick',"tab('finance');closeMenu()");
  btn.textContent='💼 Finance & Audit';
 }
 btn.style.setProperty('display','block','important');
 if(!$('t-finance')){
  var html='<div id="t-finance" class="card" style="display:none"><h3>💼 Finance & Audit</h3><p style="color:#475569;font-size:13px">Controlled financial records. Payment transactions are read-only in this workspace; only trusted payment integrations can record or confirm collections.</p>'+
  section('Active university bank account','financeBank','Loading bank details…')+
  (hasFinanceRole('bursar')?section('Record verified student payment','financeRecordPayment','<p>Enter a receipt only after checking the official bank statement or trusted payment-provider record.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px"><input id="verifiedPayReg" placeholder="Student registration number"><input id="verifiedPayRef" placeholder="Unique payment reference"><select id="verifiedPayProvider"><option value="bank">Bank</option><option value="mtn">MTN Mobile Money</option><option value="airtel">Airtel Money</option><option value="flutterwave">Flutterwave</option><option value="pawapay">PawaPay</option><option value="pesapal">Pesapal</option><option value="other">Other</option></select><input id="verifiedPayAmount" type="number" min="1" step="1" placeholder="Gross amount (UGX)"><input id="verifiedPayFee" type="number" min="0" step="1" value="0" placeholder="Provider fee (UGX)"><input id="verifiedPayProviderRef" placeholder="Provider transaction ID (optional)"></div><button class="btn btn-blue" style="margin-top:8px" onclick="financeRecordVerifiedPayment()">Record verified payment</button><p id="verifiedPayMessage" role="status"></p>'):'')+
   section('Payment ledger','financeLedger','Loading transactions…')+
  (['internal_auditor','vc','chancellor'].some(hasFinanceRole)?section('Audit trail','financeAudit','Loading audit events…'):'')+
  section('Bank account change approvals','financeBankRequests','Loading requests…')+
  '</div>';
  content.insertAdjacentHTML('beforeend',html);
 }
}
async function loadBank(){
 var box=$('financeBank');if(!box)return;
 var r=await sup.from('finance_bank_accounts').select('bank_name,account_name,account_number,branch,is_active,activated_at').eq('is_active',true).limit(1);
 if(r.error){box.innerHTML='<p style="color:#b91c1c">Could not load bank details: '+esc(r.error.message)+'</p>';return}
 var b=(r.data||[])[0];
 box.innerHTML=b?'<p><b>'+esc(b.bank_name)+'</b></p><p>Account name: '+esc(b.account_name)+'</p><p>Account number: '+esc(b.account_number)+'</p><p>Branch: '+esc(b.branch||'—')+'</p><small>Active since '+date(b.activated_at)+'</small>':'<p>No active bank account has been approved in the MCLASS finance register yet.</p>';
}
async function loadTransactions(studentOnly){
 var target=$(studentOnly?'financeStudentRows':'financeLedger');if(!target)return;
 var q=sup.from('finance_payment_transactions').select('id,student_user_id,reg_no,payment_reference,provider,provider_transaction_id,gross_amount,provider_fee,net_amount,currency,status,confirmed_at,created_at').order('created_at',{ascending:false}).limit(studentOnly?50:250);
 if(studentOnly)q=q.eq('student_user_id',activeUser.id);
 var r=await q;
 if(r.error){target.innerHTML='<p style="color:#b91c1c">Could not load payments: '+esc(r.error.message)+'</p>';return}
 var rows=r.data||[];
 if(!rows.length){target.innerHTML='<p>No payment transactions have been recorded yet.</p>';return}
 target.innerHTML='<div style="overflow-x:auto"><table><thead><tr>'+(studentOnly?'':'<th>Student Reg</th>')+'<th>Payment reference</th><th>Channel</th><th>Gross</th><th>Provider fee</th><th>Net</th><th>Status</th><th>Recorded</th></tr></thead><tbody>'+rows.map(function(x){return '<tr>'+(studentOnly?'':'<td>'+esc(x.reg_no)+'</td>')+'<td>'+esc(x.payment_reference)+'</td><td>'+esc(x.provider.toUpperCase())+'</td><td>'+money(x.gross_amount)+'</td><td>'+money(x.provider_fee)+'</td><td>'+money(x.net_amount)+'</td><td>'+esc(x.status.toUpperCase())+'</td><td>'+date(x.confirmed_at||x.created_at)+'</td></tr>'}).join('')+'</tbody></table></div>';
}
async function loadAudit(){
 var box=$('financeAudit');if(!box)return;
 var r=await sup.from('finance_audit_events').select('entity_type,action,occurred_at,notes,details').order('occurred_at',{ascending:false}).limit(100);
 if(r.error){box.innerHTML='<p style="color:#b91c1c">Could not load audit trail: '+esc(r.error.message)+'</p>';return}
 var rows=r.data||[];box.innerHTML=rows.length?'<div style="overflow-x:auto"><table><thead><tr><th>Time</th><th>Record</th><th>Action</th><th>Notes</th></tr></thead><tbody>'+rows.map(function(x){return '<tr><td>'+date(x.occurred_at)+'</td><td>'+esc(x.entity_type)+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.notes||'—')+'</td></tr>'}).join('')+'</tbody></table></div>':'<p>No audit events recorded yet.</p>';
}
function approvalControls(x){
 var html='';
 if(hasFinanceRole('bursar')&&x.status==='submitted')return '';
 if(hasFinanceRole('internal_auditor')&&x.status==='submitted')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'auditor\',true)">Approve review</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'auditor\',false)">Reject</button>';
 if(hasFinanceRole('vc')&&x.status==='auditor_approved')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'vc\',true)">Recommend</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'vc\',false)">Reject</button>';
 if(hasFinanceRole('chancellor')&&x.status==='vc_recommended')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'chancellor\',true)">Give final approval</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'chancellor\',false)">Reject</button>';
 if(hasFinanceRole('bursar')&&x.status==='approved'&&/TEST|NOT REAL|NON-OPERATING/i.test([x.bank_name,x.account_name,x.account_number,x.branch].join(' ')))html='<p style="color:#b45309;font-weight:600">TEST request: implementation is disabled. Fictional details cannot become an active bank account.</p><button class="btn btn-red" onclick="financeArchiveTestRequest(\''+x.id+'\')">Close and archive test request</button>';
 if(hasFinanceRole('bursar')&&x.status==='approved'&&!/TEST|NOT REAL|NON-OPERATING/i.test([x.bank_name,x.account_name,x.account_number,x.branch].join(' ')))html='<button class="btn btn-green" onclick="financeImplement(\''+x.id+'\')">Implement approved change</button>';
 return html;
}
async function loadRequests(){
 var box=$('financeBankRequests');if(!box)return;
 var r=await sup.from('finance_bank_change_requests').select('id,bank_name,account_name,account_number,branch,reason,status,requested_at,auditor_notes,vc_notes,chancellor_notes,archived_at').is('archived_at',null).order('requested_at',{ascending:false}).limit(100);
 if(r.error){box.innerHTML='<p style="color:#b91c1c">Could not load requests: '+esc(r.error.message)+'</p>';return}
 var rows=r.data||[];
 var form=hasFinanceRole('bursar')?'<div style="padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:12px"><h4>Submit proposed bank account change</h4><p style="background:#fff7ed;border:1px solid #fdba74;padding:9px;border-radius:8px;color:#9a3412"><b>TEST MODE:</b> Use fictional details only. Test requests can pass through review but cannot be activated as a real bank account.</p><button type="button" class="btn" style="background:#475569;color:white;margin:4px 0 8px" onclick="financeFillTestBankDetails()">Fill sample TEST details</button><input id="fBankName" placeholder="Bank name" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fAccountName" placeholder="Account name" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fAccountNo" placeholder="Account number" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fBranch" placeholder="Branch (optional)" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><textarea id="fReason" placeholder="Reason for proposed change" style="width:100%;padding:9px;margin:4px 0;min-height:75px;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"></textarea><button class="btn btn-blue" onclick="financeSubmitBankChange()">Submit for review</button><p id="financeRequestMsg"></p></div>':'';
 box.innerHTML=form+(rows.length?rows.map(function(x){return '<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin:8px 0"><b>'+esc(x.bank_name)+'</b> — '+esc(x.account_name)+'<p>Account: '+esc(x.account_number)+' · '+esc(x.branch||'')+'</p><p>Reason: '+esc(x.reason)+'</p><p>Status: <b>'+esc(x.status.replace(/_/g,' ').toUpperCase())+'</b></p><small>Submitted '+date(x.requested_at)+'</small><p style="font-size:12px">Audit: '+esc(x.auditor_notes||'Pending')+' · VC: '+esc(x.vc_notes||'Pending')+' · Chancellor: '+esc(x.chancellor_notes||'Pending')+'</p>'+approvalControls(x)+'</div>'}).join(''):'<p>No bank change requests have been submitted.</p>');
}
window.financeFillTestBankDetails=function(){
 var values={fBankName:'MCLASS TEST BANK (FICTIONAL)',fAccountName:'MCLASS TEST UNIVERSITY - NOT REAL',fAccountNo:'TEST-UG-000000',fBranch:'TEST BRANCH - NON-OPERATING',fReason:'TEST ONLY: verifying the Bursar submission and approval workflow. These are fictional details and must never be activated for real payments.'};
 Object.keys(values).forEach(function(id){var field=$(id);if(field)field.value=values[id]});
 var msg=$('financeRequestMsg');if(msg)msg.textContent='Fictional test details filled. Review them, then submit for workflow testing.';
};
window.financeSubmitBankChange=async function(){
 var msg=$('financeRequestMsg');var vals={p_bank_name:$('fBankName').value.trim(),p_account_name:$('fAccountName').value.trim(),p_account_number:$('fAccountNo').value.trim(),p_branch:$('fBranch').value.trim(),p_reason:$('fReason').value.trim()};
 if(!vals.p_bank_name||!vals.p_account_name||!vals.p_account_number||!vals.p_reason){msg.textContent='Complete bank, account name, account number and reason.';return}
 msg.textContent='Submitting…';var r=await sup.rpc('finance_submit_bank_change_request',vals);
 msg.textContent=r.error?'Submission failed: '+r.error.message:'Request submitted for Internal Auditor review.';if(!r.error)loadRequests();
};
window.financeDecision=async function(id,stage,approved){
 var notes=prompt('Enter the required review/decision notes:');if(!notes||!notes.trim())return;
 var rpc=stage==='auditor'?'finance_auditor_review_bank_change':stage==='vc'?'finance_vc_recommend_bank_change':'finance_chancellor_decide_bank_change';
 var arg=stage==='auditor'?{p_request_id:id,p_approved:approved,p_notes:notes.trim()}:stage==='vc'?{p_request_id:id,p_recommend:approved,p_notes:notes.trim()}:{p_request_id:id,p_approve:approved,p_notes:notes.trim()};
 var r=await sup.rpc(rpc,arg);if(r.error){alert('Decision not saved: '+r.error.message);return}await loadRequests();await loadAudit();
};
window.financeArchiveTestRequest=async function(id){if(!confirm('Close this fictional test request? It will disappear from active approval lists but remain in the audit history.'))return;var r=await sup.rpc('finance_archive_test_bank_request',{p_request_id:id});if(r.error){alert('Could not archive test request: '+r.error.message);return}await loadRequests();await loadAudit();alert('Test request archived. Its approval history remains in the audit trail.');};
window.financeImplement=async function(id){
 if(!confirm('Implement this Chancellor-approved bank account change in MCLASS?'))return;
 var r=await sup.rpc('finance_implement_bank_change',{p_request_id:id});if(r.error){alert('Implementation failed: '+r.error.message);return}await loadRequests();await loadBank();await loadAudit();alert('Approved bank account change implemented in MCLASS.');
};
window.financeRecordVerifiedPayment=async function(){
  if(!hasFinanceRole('bursar')){alert('Only the university Bursar can record verified receipts.');return}
  var msg=$('verifiedPayMessage');
  var reg=$('verifiedPayReg').value.trim(),ref=$('verifiedPayRef').value.trim();
  var provider=$('verifiedPayProvider').value,amount=Number($('verifiedPayAmount').value);
  var fee=Number($('verifiedPayFee').value||0),providerRef=$('verifiedPayProviderRef').value.trim();
  if(!reg||!ref||!Number.isFinite(amount)||amount<=0||!Number.isFinite(fee)||fee<0||fee>amount){msg.textContent='Enter a student ID, unique receipt reference and valid amount/fee.';return}
  if(!confirm('Confirm that you checked this receipt against the official bank or payment-provider record?'))return;
  msg.textContent='Recording verified payment…';
  var r=await sup.rpc('finance_record_verified_payment',{p_reg_no:reg,p_payment_reference:ref,p_provider:provider,p_gross_amount:amount,p_provider_fee:fee,p_provider_transaction_id:providerRef||null});
  if(r.error){msg.textContent='Payment not recorded: '+r.error.message;return}
  var d=r.data||{};
  msg.textContent='Payment recorded. Previous balance applied: '+money(d.applied_to_previous_balance)+'. Current semester applied: '+money(d.applied_to_current_semester)+'.';
  ['verifiedPayReg','verifiedPayRef','verifiedPayAmount','verifiedPayProviderRef'].forEach(function(id){$(id).value=''});
  $('verifiedPayFee').value='0';
  await Promise.all([loadTransactions(false),loadAudit()]);
  await loadFinancialHome();
 };
 async function openFinance(){
 await Promise.all([loadBank(),loadTransactions(false),loadAudit(),loadRequests()]);
}

function financialHome(){
 var home=$('t-home');if(!home||$('financeHomeDashboard'))return;
 home.innerHTML='<div id="financeHomeDashboard" style="color:#0f172a"><h2 style="font-size:24px;margin-bottom:4px">💰 Financial Overview</h2><p style="color:#64748b;margin:6px 0 14px">University-wide tuition collection, student payment status and outstanding balances. Student records are read-only here; use Finance &amp; Audit for audit records and approvals.</p><div id="financeHomeStats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin:14px 0"></div><div id="financeCharts" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;margin:14px 0"><div class="card">Preparing financial charts…</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0"><input id="financeStudentSearch" placeholder="Search student name or registration number" oninput="financeFilterStudents()" style="flex:1;min-width:210px;padding:10px;border:1px solid #cbd5e1;border-radius:8px"><select id="financeBalanceFilter" onchange="financeFilterStudents()" style="padding:10px;border:1px solid #cbd5e1;border-radius:8px"><option value="all">All students</option><option value="owing">Outstanding balance</option><option value="clear">Fully paid</option><option value="unset">Tuition not set</option></select><button class="btn btn-blue" onclick="loadFinancialHome()">↻ Refresh</button></div><h3 style="margin:10px 0">Student tuition register</h3><div id="financeStudentTable" style="overflow-x:auto">Loading student fee records…</div>'+
 (hasFinanceRole('bursar')?'<section class="card" style="margin-top:18px;border:1px solid #bfdbfe"><h3>Assign semester tuition and annual functional fee</h3><p style="font-size:13px;color:#64748b">The Bursar assigns fees to each registered student. The annual functional fee is charged once per academic year; Semester Two will not charge it again. Existing recorded payments are preserved when a fee is edited.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px"><input id="feeAssignReg" placeholder="Student registration number (individual)"><input id="feeAssignGroup" placeholder="Exact course group (bulk assignment)"><input id="feeAssignYear" placeholder="Academic year (e.g. 2026/2027)"><select id="feeAssignSemester"><option value="1">Semester One</option><option value="2">Semester Two</option></select><input id="feeAssignTuition" type="number" min="0" step="1" placeholder="Semester tuition (UGX)"><input id="feeAssignFunctional" type="number" min="0" step="1" placeholder="Annual functional fee (UGX)"></div><button class="btn btn-blue" style="margin-top:10px" onclick="financeAssignSemesterFees()">Save for one student</button><button class="btn btn-blue" style="margin-top:10px;margin-left:6px" onclick="financeAssignCourseGroupFees()">Assign to exact course group</button><p id="feeAssignMessage" role="status"></p></section>':'')+
 (hasFinanceRole('internal_auditor')?'<div style="margin-top:20px"><h3>🔎 Audit workbench</h3><p style="color:#64748b;font-size:13px">Review recorded fee changes, investigate exceptions and document findings. The auditor cannot edit student fee records.</p><div id="financeAuditExceptions">Loading audit checks…</div><h4 style="margin-top:14px">Recent tuition changes</h4><div id="financeTuitionChanges">Loading change history…</div><h4 style="margin-top:14px">Record an audit finding</h4><div style="border:1px solid #cbd5e1;border-radius:10px;padding:12px;margin:8px 0"><input id="auditFindingReg" placeholder="Student registration number (optional)" style="width:100%;padding:9px;margin:4px 0;border:1px solid #cbd5e1;border-radius:6px"><input id="auditFindingTitle" placeholder="Finding title" style="width:100%;padding:9px;margin:4px 0;border:1px solid #cbd5e1;border-radius:6px"><textarea id="auditFindingText" placeholder="Describe what you found and the evidence checked" style="width:100%;min-height:80px;padding:9px;margin:4px 0;border:1px solid #cbd5e1;border-radius:6px"></textarea><textarea id="auditFindingRecommendation" placeholder="Recommended corrective action (optional)" style="width:100%;min-height:60px;padding:9px;margin:4px 0;border:1px solid #cbd5e1;border-radius:6px"></textarea><select id="auditFindingSeverity" style="width:100%;padding:9px;margin:4px 0;border:1px solid #cbd5e1;border-radius:6px"><option value="low">Low severity</option><option value="medium" selected>Medium severity</option><option value="high">High severity</option><option value="critical">Critical</option></select><button class="btn btn-green" onclick="financeCreateFinding()">Save audit finding</button><p id="auditFindingMessage"></p></div><h4>Audit findings register</h4><div id="financeFindings">Loading findings…</div></div>':'')+'</div>';
 loadFinancialHome();
}
async function financeAssignSemesterFees(){
 var msg=$('feeAssignMessage');if(!msg)return;
 var reg=($('feeAssignReg')&&$('feeAssignReg').value||'').trim();
 var year=($('feeAssignYear')&&$('feeAssignYear').value||'').trim();
 var semester=Number($('feeAssignSemester')&&$('feeAssignSemester').value);
 var tuition=Number($('feeAssignTuition')&&$('feeAssignTuition').value);
 var functional=Number($('feeAssignFunctional')&&$('feeAssignFunctional').value);
 if(!reg||!year||![1,2].includes(semester)||!Number.isFinite(tuition)||tuition<0||!Number.isFinite(functional)||functional<0){msg.textContent='Enter a student registration number, academic year, semester and valid non-negative fee amounts.';return}
 if(!confirm('Assign '+year+' Semester '+semester+' fees to '+reg+'? Existing recorded payments will be preserved.'))return;
 msg.textContent='Saving fee assignment…';
 var r=await sup.rpc('finance_set_student_semester_fees',{p_reg_no:reg,p_academic_year:year,p_semester:semester,p_semester_tuition:tuition,p_annual_functional_fee:functional,p_amount_paid:0});
 if(r.error){msg.textContent='Fee assignment failed: '+r.error.message;return}
 var d=r.data||{};
 msg.textContent='Saved for '+reg+'. Tuition: '+money(d.tuition)+'. Functional fee charged this semester: '+money(d.functional_fee)+'. Total: '+money(d.total_charge)+'. Previous balance: '+money(d.previous_balance)+'. Recorded paid amount preserved: '+money(d.amount_paid)+'.';
 if($('feeAssignTuition'))$('feeAssignTuition').value='';
 if($('feeAssignFunctional'))$('feeAssignFunctional').value='';
 await loadFinancialHome();
}
window.financeAssignSemesterFees=financeAssignSemesterFees;
async function financeAssignCourseGroupFees(){
 var msg=$('feeAssignMessage');if(!msg)return;
 var group=($('feeAssignGroup')&&$('feeAssignGroup').value||'').trim();
 var year=($('feeAssignYear')&&$('feeAssignYear').value||'').trim();
 var semester=Number($('feeAssignSemester')&&$('feeAssignSemester').value);
 var tuition=Number($('feeAssignTuition')&&$('feeAssignTuition').value);
 var functional=Number($('feeAssignFunctional')&&$('feeAssignFunctional').value);
 if(!group||!year||![1,2].includes(semester)||!Number.isFinite(tuition)||tuition<0||!Number.isFinite(functional)||functional<0){msg.textContent='Enter an exact course group, academic year, semester and valid non-negative fee amounts.';return}
 if(!confirm('Assign these fees to EVERY registered student in the exact course group "'+group+'"? Existing payments will be preserved.'))return;
 msg.textContent='Assigning fees to course group…';
 var r=await sup.rpc('finance_set_course_group_semester_fees',{p_course_group:group,p_academic_year:year,p_semester:semester,p_semester_tuition:tuition,p_annual_functional_fee:functional});
 if(r.error){msg.textContent='Course-group fee assignment failed: '+r.error.message;return}
 var d=r.data||{};
 msg.textContent='Assigned '+year+' Semester '+semester+' fees to '+d.students_updated+' student(s) in '+group+'. Annual functional fee is applied only once per student per academic year.';
 await loadFinancialHome();
}
window.financeAssignCourseGroupFees=financeAssignCourseGroupFees;
var financeStudents=[];
async function loadFinancialHome(){
 var target=$('financeStudentTable');if(!target||!activeUser)return;
 target.textContent='Loading student fee records…';
 var r=await sup.from('users').select('id,reg_no,name,course_group,tuition_amount,amount_paid,prev_balance,prev_unpaid_pct').eq('role','student').order('reg_no').limit(5000);
 if(r.error){target.innerHTML='<p style="color:#b91c1c">Student fee records could not be read: '+esc(r.error.message)+'. Check the MCLASS users-table read policy for financial officials.</p>';return}
 financeStudents=r.data||[];
 var count=financeStudents.length,total=0,paid=0,balance=0,owing=0,unset=0;
 financeStudents.forEach(function(x){var fee=Number(x.tuition_amount)||0,p=Number(x.amount_paid)||0,b=Math.max(0,fee-p)+Math.max(0,Number(x.prev_balance)||0);total+=fee;paid+=p;balance+=b;if(b>0||Number(x.prev_unpaid_pct)>0)owing++;if(x.tuition_amount==null)unset++});
 var stats=$('financeHomeStats');if(stats)stats.innerHTML=[['Students',count],['Tuition set',count-unset],['Tuition expected',money(total)],['Tuition recorded paid',money(paid)],['Outstanding balance',money(balance)],['Students with balances',owing]].map(function(x){return '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px"><div style="font-size:12px;color:#64748b">'+x[0]+'</div><b style="font-size:18px">'+x[1]+'</b></div>'}).join('');
 renderFinanceCharts();
 financeFilterStudents();
 if(hasFinanceRole('internal_auditor'))await loadAuditorWorkbench();
}
function renderFinanceCharts(){
 var box=$('financeCharts');if(!box)return;
 var total=0,paid=0,due=0,groups={};
 financeStudents.forEach(function(x){
  var fee=Math.max(0,Number(x.tuition_amount)||0),p=Math.max(0,Number(x.amount_paid)||0),prev=Math.max(0,Number(x.prev_balance)||0),current=Math.max(0,fee-p);
  total+=fee;paid+=p;due+=current+prev;
  var g=String(x.course_group||'Unassigned');if(!groups[g])groups[g]={fee:0,paid:0,due:0,count:0};
  groups[g].fee+=fee;groups[g].paid+=p;groups[g].due+=current+prev;groups[g].count++;
 });
 var pct=total>0?Math.min(100,paid/total*100):0,top=Object.keys(groups).map(function(k){return {name:k,data:groups[k]}}).sort(function(a,b){return b.data.fee-a.data.fee}).slice(0,6),max=Math.max(1,...top.map(function(x){return x.data.fee}));
 var progress='<div style="height:12px;background:#e2e8f0;border-radius:20px;overflow:hidden;margin:12px 0 7px"><div style="height:100%;width:'+pct.toFixed(1)+'%;background:#22c55e;border-radius:20px"></div></div><div style="display:flex;justify-content:space-between;gap:8px;font-size:12px"><span style="color:#15803d;font-weight:800">Collected '+pct.toFixed(1)+'%</span><span style="color:#b91c1c;font-weight:800">Outstanding '+Math.max(0,100-pct).toFixed(1)+'%</span></div>';
 var enrollment=financeStudents.filter(function(x){return Number(x.tuition_amount)>0}).map(function(x){var fee=Number(x.tuition_amount)||0,p=Math.max(0,Number(x.amount_paid)||0),v=fee?Math.min(100,p/fee*100):0;return {name:x.name||x.reg_no,reg:x.reg_no,pct:v,paid:p,fee:fee}}).sort(function(a,b){return a.pct-b.pct}).slice(0,6);
 box.innerHTML='<section class="card" style="margin:0;border:1px solid #dbeafe"><h3>Tuition collection progress</h3><p style="font-size:12px;color:#64748b">Recorded payments compared with total tuition set for students.</p>'+progress+'<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px"><span><b>'+money(paid)+'</b><small style="display:block;color:#64748b">Recorded paid</small></span><span style="text-align:right"><b>'+money(due)+'</b><small style="display:block;color:#64748b">Outstanding incl. previous</small></span></div></section>'+
 '<section class="card" style="margin:0;border:1px solid #dbeafe"><h3>Tuition expected by course group</h3><p style="font-size:12px;color:#64748b">Largest six groups by tuition set.</p>'+(top.length?top.map(function(x){var w=x.data.fee/max*100;return '<div style="margin:11px 0"><div style="display:flex;justify-content:space-between;gap:8px;font-size:12px"><b>'+esc(x.name)+'</b><span>'+money(x.data.fee)+'</span></div><div style="height:10px;background:#e2e8f0;border-radius:12px;overflow:hidden;margin-top:4px"><div style="height:100%;width:'+w+'%;background:#3b82f6;border-radius:12px"></div></div><small style="color:#64748b">'+x.data.count+' students · paid '+money(x.data.paid)+' · due '+money(x.data.due)+'</small></div>'}).join(''):'<p>No course-group tuition data is available.</p>')+'</section>'+
 '<section class="card" style="margin:0;border:1px solid #dbeafe;grid-column:1/-1"><h3>Student payment status</h3><p style="font-size:12px;color:#64748b">Students with tuition set and their recorded payment progress.</p>'+(enrollment.length?'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">'+enrollment.map(function(x){return '<div style="border:1px solid #e2e8f0;border-radius:9px;padding:10px"><div style="font-weight:800;font-size:12px">'+esc(x.name)+'</div><small style="color:#64748b">'+esc(x.reg||'')+'</small><div style="height:8px;background:#e2e8f0;border-radius:12px;overflow:hidden;margin:7px 0"><div style="height:100%;width:'+x.pct.toFixed(1)+'%;background:#16a34a"></div></div><small>'+x.pct.toFixed(1)+'% paid · '+money(x.paid)+' / '+money(x.fee)+'</small></div>'}).join('')+'</div>':'<p>No tuition records available yet.</p>')+'</section>';
}
window.financeFilterStudents=function(){
 var target=$('financeStudentTable');if(!target)return;
 var q=($('financeStudentSearch')&&$('financeStudentSearch').value||'').toLowerCase().trim(),filter=$('financeBalanceFilter')&&$('financeBalanceFilter').value||'all';
 var rows=financeStudents.filter(function(x){var b=Math.max(0,(Number(x.tuition_amount)||0)-(Number(x.amount_paid)||0))+Math.max(0,Number(x.prev_balance)||0),unset=x.tuition_amount==null;return(!q||String(x.name||'').toLowerCase().includes(q)||String(x.reg_no||'').toLowerCase().includes(q))&&(filter==='all'||(filter==='owing'&&(b>0||Number(x.prev_unpaid_pct)>0))||(filter==='clear'&&!unset&&b===0)||(filter==='unset'&&unset))});
 target.innerHTML='<table><thead><tr><th>Student</th><th>Reg No.</th><th>Group</th><th>Tuition</th><th>Paid</th><th>Current balance</th><th>Previous balance</th><th>Total due</th><th>Audit status</th></tr></thead><tbody>'+rows.map(function(x){var fee=Number(x.tuition_amount)||0,p=Number(x.amount_paid)||0,b=Math.max(0,fee-p),prev=Number(x.prev_balance)||0;return '<tr><td>'+esc(x.name)+'</td><td>'+esc(x.reg_no)+'</td><td>'+esc(x.course_group)+'</td><td>'+money(fee)+'</td><td>'+money(p)+'</td><td style="color:'+(b>0?'#b91c1c':'#047857')+'">'+money(b)+'</td><td>'+money(prev)+(Number(x.prev_unpaid_pct)>0?' ('+esc(x.prev_unpaid_pct)+'% unpaid)':'')+'</td><td style="font-weight:800;color:'+(b+prev>0?'#b91c1c':'#047857')+'">'+money(b+prev)+'</td><td>'+(x.tuition_amount==null?'<b style="color:#b45309">Tuition not set</b>':(b+prev>0?'<b style="color:#b91c1c">Balance due</b>':'<b style="color:#047857">Clear</b>'))+'</td></tr>'}).join('')+'</tbody></table><p style="font-size:12px;color:#64748b;margin-top:6px">Showing '+rows.length+' of '+financeStudents.length+' students. Balance includes previous balance.</p>';
};
async function loadAuditorWorkbench(){
 var changes=$('financeTuitionChanges'),checks=$('financeAuditExceptions'),findings=$('financeFindings');
 var log=await sup.from('finance_tuition_audit_log').select('id,reg_no,actor_user_id,occurred_at,old_values,new_values').order('occurred_at',{ascending:false}).limit(100);
 if(changes)changes.innerHTML=log.error?'<p style="color:#b91c1c">Tuition history unavailable: '+esc(log.error.message)+'. Run finance_internal_audit_setup.sql in Supabase first.</p>':((log.data||[]).length?'<table><thead><tr><th>When</th><th>Student</th><th>Changed by (Auth ID)</th><th>Before</th><th>After</th></tr></thead><tbody>'+log.data.map(function(x){return '<tr><td>'+date(x.occurred_at)+'</td><td>'+esc(x.reg_no)+'</td><td>'+esc(x.actor_user_id||'System')+'</td><td>'+esc(JSON.stringify(x.old_values))+'</td><td>'+esc(JSON.stringify(x.new_values))+'</td></tr>'}).join('')+'</tbody></table>':'<p>No tuition changes have been captured yet. New changes will be recorded after the audit migration is installed.</p>');
 var anomalies=financeStudents.filter(function(x){var f=Number(x.tuition_amount),p=Number(x.amount_paid),prev=Number(x.prev_balance);return (x.tuition_amount!=null&&(!isFinite(f)||f<0))||(x.amount_paid!=null&&(!isFinite(p)||p<0))||(x.tuition_amount!=null&&x.amount_paid!=null&&p>f)||(prev<0)});
 if(checks)checks.innerHTML='<p><b>'+anomalies.length+'</b> automatic exception(s) detected from current tuition records.</p>'+(anomalies.length?'<table><thead><tr><th>Student</th><th>Reg</th><th>Issue</th></tr></thead><tbody>'+anomalies.map(function(x){return '<tr><td>'+esc(x.name)+'</td><td>'+esc(x.reg_no)+'</td><td>'+(Number(x.amount_paid)>Number(x.tuition_amount)?'Recorded paid amount exceeds tuition':(Number(x.tuition_amount)<0?'Negative tuition amount':(Number(x.amount_paid)<0?'Negative paid amount':'Negative previous balance')) )+'</td></tr>'}).join('')+'</tbody></table>':'<p style="color:#047857">No arithmetic exceptions found in the currently loaded student fee records. This does not replace checking receipts and bank/mobile-money statements.</p>');
 var fr=await sup.from('finance_audit_findings').select('id,reg_no,title,finding,recommendation,severity,status,created_at,resolution_notes').order('created_at',{ascending:false}).limit(100);
 if(findings)findings.innerHTML=fr.error?'<p style="color:#b91c1c">Findings register unavailable: '+esc(fr.error.message)+'. Run finance_internal_audit_setup.sql in Supabase first.</p>':((fr.data||[]).length?fr.data.map(function(x){return '<div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin:7px 0"><b>'+esc(x.title)+'</b> · '+esc(x.severity.toUpperCase())+' · '+esc(x.status.replace(/_/g,' '))+'<p>Student: '+esc(x.reg_no||'General')+' | '+date(x.created_at)+'</p><p>'+esc(x.finding)+'</p><p>Recommendation: '+esc(x.recommendation||'—')+'</p><p>Resolution: '+esc(x.resolution_notes||'—')+'</p><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-yellow" onclick="financeUpdateFinding(\''+x.id+'\',\'under_review\')">Mark under review</button><button class="btn btn-green" onclick="financeUpdateFinding(\''+x.id+'\',\'resolved\')">Mark resolved</button><button class="btn btn-blue" onclick="financeUpdateFinding(\''+x.id+'\',\'open\')">Reopen</button></div></div>'}).join(''):'<p>No audit findings have been recorded.</p>');
}
window.financeCreateFinding=async function(){
 var reg=$('auditFindingReg').value.trim(),student=financeStudents.find(function(x){return String(x.reg_no).toLowerCase()===reg.toLowerCase()}),args={p_student_user_id:student?student.id:null,p_reg_no:reg||null,p_title:$('auditFindingTitle').value.trim(),p_finding:$('auditFindingText').value.trim(),p_recommendation:$('auditFindingRecommendation').value.trim()||null,p_severity:$('auditFindingSeverity').value};
 var msg=$('auditFindingMessage');if(!args.p_title||!args.p_finding){msg.textContent='Enter a title and finding details.';return}
 var r=await sup.rpc('finance_create_audit_finding',args);if(r.error){msg.textContent='Could not save: '+r.error.message;return}
 msg.textContent='Finding saved in the audit register.';$('auditFindingTitle').value='';$('auditFindingText').value='';$('auditFindingRecommendation').value='';await loadAuditorWorkbench();
};
window.financeUpdateFinding=async function(id,status){
 var notes=prompt('Enter resolution or progress notes (required):');if(!notes||!notes.trim())return;
 var r=await sup.rpc('finance_update_audit_finding',{p_finding_id:id,p_status:status,p_resolution_notes:notes.trim()});
 if(r.error){alert('Could not update finding: '+r.error.message);return}await loadAuditorWorkbench();
};

function notificationCenter(){
 if(!activeUser||!activeUser.assigned_roles.some(function(r){return roles.indexOf(r)>=0}))return;
 if(!$('financeNotificationBell')){
  var wrap=el('div',{id:'financeNotificationWrap',style:'position:fixed;right:16px;top:72px;z-index:9999;font-family:inherit'});
  wrap.innerHTML='<button id="financeNotificationBell" type="button" style="border:1px solid #cbd5e1;border-radius:22px;background:#fff;color:#0f172a;padding:9px 13px;box-shadow:0 2px 10px #0002;font-weight:700;cursor:pointer" onclick="financeToggleNotifications()">🔔 Notifications <span id="financeNotificationCount" style="background:#dc2626;color:white;border-radius:12px;padding:2px 7px;margin-left:4px">0</span></button><div id="financeNotificationPanel" style="display:none;width:min(360px,calc(100vw - 32px));max-height:65vh;overflow:auto;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 8px 30px #0003;margin-top:8px;padding:12px"><b>Bank approval notifications</b><div id="financeNotificationRows" style="margin-top:8px">Loading…</div></div>';
  document.body.appendChild(wrap);
 }
 loadFinanceNotifications();
 if(!window._financeNotificationTimer)window._financeNotificationTimer=setInterval(loadFinanceNotifications,30000);
}
window.financeToggleNotifications=function(){
 var p=$('financeNotificationPanel');if(!p)return;
 p.style.display=p.style.display==='none'?'block':'none';
 if(p.style.display==='block')loadFinanceNotifications();
};
window.financeOpenNotification=async function(id){
 var r=await sup.from('finance_notifications').update({read_at:new Date().toISOString()}).eq('id',id);
 if(r.error){alert('Could not open notification: '+r.error.message);return}
 var p=$('financeNotificationPanel');if(p)p.style.display='none';
 if(typeof window.tab==='function')window.tab('finance');
 await loadFinanceNotifications();
};
async function loadFinanceNotifications(){
 var rowsBox=$('financeNotificationRows'),countBox=$('financeNotificationCount');
 if(!activeUser||!$('financeNotificationBell'))return;
 var r=await sup.from('finance_notifications').select('id,title,message,created_at,read_at').order('created_at',{ascending:false}).limit(15);
 if(r.error){if(rowsBox)rowsBox.innerHTML='<p style="color:#b91c1c">Notifications unavailable: '+esc(r.error.message)+'</p>';return}
 var rows=r.data||[],unread=rows.filter(function(x){return !x.read_at}).length;
 if(countBox)countBox.textContent=String(unread);
 if(rowsBox)rowsBox.innerHTML=rows.length?rows.map(function(x){return '<button type="button" onclick="financeOpenNotification(\''+x.id+'\')" style="display:block;text-align:left;width:100%;white-space:normal;border:1px solid '+(x.read_at?'#e2e8f0':'#93c5fd')+';background:'+(x.read_at?'#fff':'#eff6ff')+';border-radius:8px;padding:9px;margin:6px 0;color:#0f172a;cursor:pointer"><b>'+esc(x.title)+'</b><div style="font-size:12px;margin-top:4px">'+esc(x.message)+'</div><small style="color:#64748b">'+date(x.created_at)+(x.read_at?' · Read':' · New')+'</small></button>'}).join(''):'<p>No notifications yet.</p>';
}
function restrictFinancialNavigation(){
 // Apply the finance-only navigation boundary only when the account has no
 // additional operational role. Combined-role accounts must retain the
 // navigation granted by every explicitly assigned role.
 var financeOnlyRoles=['bursar','internal_auditor','dvc_finance_admin','vc','chancellor','admin','student'];
 function isFinanceOnly(){return Array.isArray(activeUser&&activeUser.assigned_roles)&&activeUser.assigned_roles.some(function(r){return ['bursar','internal_auditor','dvc_finance_admin','vc','chancellor'].indexOf(r)>=0})&&!activeUser.assigned_roles.some(function(r){return financeOnlyRoles.indexOf(r)<0})}
 function applyNav(){
  if(!isFinanceOnly())return;
  var allowed={th:true,tfinance:true,tset:true,tmail:true,telections:true,ta:false};
  if(hasFinanceRole('bursar'))allowed.tbu=true;
  if(hasFinanceRole('vc')||hasFinanceRole('chancellor')){allowed.tnews=true;allowed.thistory=true;}
  var sidebar=$('sb');if(!sidebar)return;
  sidebar.querySelectorAll('button').forEach(function(b){
   if(/doLogout/.test(b.getAttribute('onclick')||'')){b.style.removeProperty('display');return}
   b.style.setProperty('display',allowed[b.id]?'block':'none','important');
  });
 }
 applyNav();
 if(!window._financeRoleNavObserver&&window.MutationObserver){
  window._financeRoleNavObserver=new MutationObserver(applyNav);
  var sidebar=$('sb');if(sidebar)window._financeRoleNavObserver.observe(sidebar,{childList:true,subtree:true});
 }
 if(!window._financeRoleTabWrapped&&typeof window.tab==='function'){
  var originalTab=window.tab;
  window.tab=function(n){
   var permitted=['home','finance','settings','mail','elections'];
   if(hasFinanceRole('bursar'))permitted.push('bursar');
   if(hasFinanceRole('vc')||hasFinanceRole('chancellor'))permitted.push('news','history');
   if(isFinanceOnly()&&permitted.indexOf(n)<0)return;
   return originalTab.apply(this,arguments);
  };
  window._financeRoleTabWrapped=true;
 }
}

function setup(){
 if(typeof cur==='undefined'||!cur||!cur.id)return;
 var legacyRole=String(cur.role||'').trim().toLowerCase().replace(/\s+/g,'_');
 var assignedRaw=Array.isArray(cur.assigned_roles)?cur.assigned_roles:[];
  var assigned=Array.from(new Set((assignedRaw.length?assignedRaw:[legacyRole]).map(function(r){return String(r||'').trim().toLowerCase().replace(/\s+/g,'_')})));
 // Finance access is granted only by an explicit finance-role assignment.
 // A Main Admin account alone does not become a Bursar or Auditor.
 var financeOrder=['bursar','internal_auditor','dvc_finance_admin','vc','chancellor'];
 var currentRole=financeOrder.find(function(r){return assigned.includes(r)})||legacyRole;
 if(roles.indexOf(currentRole)<0)return;
 activeUser=Object.assign({},cur,{role:currentRole,assigned_roles:assigned});
 notificationCenter();
 if(currentRole==='student'){studentPanel();ready=true;return}
 staffPanel();
 if(assigned.some(function(r){return ['bursar','internal_auditor'].indexOf(r)>=0}))financialHome();
 restrictFinancialNavigation();
 if(!window._financeTabWrapped&&typeof window.tab==='function'){
  var old=window.tab;
  window.tab=function(n){var result=old.apply(this,arguments);if(n==='finance')openFinance();return result};
  window._financeTabWrapped=true;
 }
 ready=true;
}
var attempts=0;var timer=setInterval(function(){attempts++;setup();if(ready||attempts>240)clearInterval(timer)},500);
})();
