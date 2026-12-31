/* MCLASS Finance workspace: read-only ledger views and approved bank-change workflow. */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var money=function(v){return 'UGX '+Math.round(Number(v)||0).toLocaleString()};
var date=function(v){if(!v)return '—';var d=new Date(v);return isNaN(d)?'—':d.toLocaleString()};
var roles=['admin','vc','bursar','auditor','internal_auditor','chancellor'];
var activeUser=null,ready=false;
function el(tag,attrs,html){var n=document.createElement(tag);Object.keys(attrs||{}).forEach(function(k){n.setAttribute(k,attrs[k])});n.innerHTML=html||'';return n}
function section(title,id,body){return '<section class="card" style="margin:12px 0;border:1px solid #dbeafe"><h3>'+title+'</h3><div id="'+id+'">'+body+'</div></section>'}
function studentPanel(){
 var tuition=$('t-tuition');if(!tuition||$('financeStudentHistory'))return;
 tuition.appendChild(el('section',{id:'financeStudentHistory',class:'card',style:'margin-top:14px;border:1px solid #bfdbfe'},'<h3>🧾 Payment history</h3><p style="color:#475569;font-size:13px">Confirmed payments recorded in the MCLASS finance ledger.</p><div id="financeStudentRows">Loading payment history…</div>'));
 loadTransactions(true);
}
function staffPanel(){
 var sb=$('sb'),content=document.querySelector('.content');if(!sb||!content||$('t-finance'))return;
 var ref=$('tbu');
 var btn=el('button',{id:'tfinance',onclick:"tab('finance');closeMenu()",style:'background:#eff6ff;border-left:4px solid #2563eb'},'💼 Finance & Audit');
 if(ref&&ref.parentNode)ref.parentNode.insertBefore(btn,ref.nextSibling);else sb.appendChild(btn);
 var html='<div id="t-finance" class="card" style="display:none"><h3>💼 Finance & Audit</h3><p style="color:#475569;font-size:13px">Controlled financial records. Payment transactions are read-only in this workspace; only trusted payment integrations can record or confirm collections.</p>'+
 section('Active university bank account','financeBank','Loading bank details…')+
 section('Payment ledger','financeLedger','Loading transactions…')+
 (['auditor','internal_auditor','vc','admin','chancellor'].indexOf(activeUser.role)>=0?section('Audit trail','financeAudit','Loading audit events…'):'')+
 section('Bank account change approvals','financeBankRequests','Loading requests…')+
 '</div>';
 content.insertAdjacentHTML('beforeend',html);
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
 var role=activeUser.role,html='';
 if(role==='bursar'&&x.status==='submitted')return '';
 if(['auditor','internal_auditor'].indexOf(role)>=0&&x.status==='submitted')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'auditor\',true)">Approve review</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'auditor\',false)">Reject</button>';
 if(role==='vc'&&x.status==='auditor_approved')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'vc\',true)">Recommend</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'vc\',false)">Reject</button>';
 if(role==='chancellor'&&x.status==='vc_recommended')html='<button class="btn btn-green" onclick="financeDecision(\''+x.id+'\',\'chancellor\',true)">Give final approval</button> <button class="btn btn-red" onclick="financeDecision(\''+x.id+'\',\'chancellor\',false)">Reject</button>';
 if(role==='admin'&&x.status==='approved'&&/TEST|NOT REAL|NON-OPERATING/i.test([x.bank_name,x.account_name,x.account_number,x.branch].join(' ')))html='<p style="color:#b45309;font-weight:600">TEST request: implementation is disabled. Fictional details cannot become an active bank account.</p>';
 if(role==='admin'&&x.status==='approved'&&!/TEST|NOT REAL|NON-OPERATING/i.test([x.bank_name,x.account_name,x.account_number,x.branch].join(' ')))html='<button class="btn btn-green" onclick="financeImplement(\''+x.id+'\')">Implement approved change</button>';
 return html;
}
async function loadRequests(){
 var box=$('financeBankRequests');if(!box)return;
 var r=await sup.from('finance_bank_change_requests').select('id,bank_name,account_name,account_number,branch,reason,status,requested_at,auditor_notes,vc_notes,chancellor_notes').order('requested_at',{ascending:false}).limit(100);
 if(r.error){box.innerHTML='<p style="color:#b91c1c">Could not load requests: '+esc(r.error.message)+'</p>';return}
 var rows=r.data||[];
 var form=activeUser.role==='bursar'?'<div style="padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:12px"><h4>Submit proposed bank account change</h4><p style="background:#fff7ed;border:1px solid #fdba74;padding:9px;border-radius:8px;color:#9a3412"><b>TEST MODE:</b> Use fictional details only. Test requests can pass through review but cannot be activated as a real bank account.</p><button type="button" class="btn" style="background:#475569;color:white;margin:4px 0 8px" onclick="financeFillTestBankDetails()">Fill sample TEST details</button><input id="fBankName" placeholder="Bank name" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fAccountName" placeholder="Account name" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fAccountNo" placeholder="Account number" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><input id="fBranch" placeholder="Branch (optional)" style="width:100%;padding:9px;margin:4px 0;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"><textarea id="fReason" placeholder="Reason for proposed change" style="width:100%;padding:9px;margin:4px 0;min-height:75px;background:#fff;color:#111827;border:1px solid #64748b;border-radius:6px"></textarea><button class="btn btn-blue" onclick="financeSubmitBankChange()">Submit for review</button><p id="financeRequestMsg"></p></div>':'';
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
window.financeImplement=async function(id){
 if(!confirm('Implement this Chancellor-approved bank account change in MCLASS?'))return;
 var r=await sup.rpc('finance_implement_bank_change',{p_request_id:id});if(r.error){alert('Implementation failed: '+r.error.message);return}await loadRequests();await loadBank();await loadAudit();alert('Approved bank account change implemented in MCLASS.');
};
async function openFinance(){
 await Promise.all([loadBank(),loadTransactions(false),loadAudit(),loadRequests()]);
}
function notificationCenter(){
 if(!activeUser||roles.indexOf(activeUser.role)<0)return;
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
 if(!activeUser||['bursar','auditor','internal_auditor'].indexOf(activeUser.role)<0)return;
 var allowed={th:true,tfinance:true,tset:true,tmail:true,telections:true};
 if(activeUser.role==='bursar')allowed.tbu=true;
 document.querySelectorAll('#sb button').forEach(function(b){
  if(/doLogout/.test(b.getAttribute('onclick')||''))return;
  b.style.display=allowed[b.id]?'':'none';
 });
 if(!window._financeRoleTabWrapped&&typeof window.tab==='function'){
  var originalTab=window.tab;
  window.tab=function(n){
   var permitted=['home','finance','settings','mail','elections'];
   if(activeUser&&activeUser.role==='bursar')permitted.push('bursar');
   if(permitted.indexOf(n)<0)return;
   return originalTab.apply(this,arguments);
  };
  window._financeRoleTabWrapped=true;
 }
}
function setup(){
 if(typeof cur==='undefined'||!cur||!cur.id)return;
 if(activeUser&&activeUser.id===cur.id&&ready){restrictFinancialNavigation();return}
 activeUser=cur;ready=true;
 notificationCenter();
 if(cur.role==='student'){studentPanel();return}
 if(roles.indexOf(cur.role)>=0){
  staffPanel();
  restrictFinancialNavigation();
  if(!window._financeTabWrapped&&typeof window.tab==='function'){
   var old=window.tab;
   window.tab=function(n){var result=old.apply(this,arguments);if(n==='finance')openFinance();return result};
   window._financeTabWrapped=true;
  }
 }
}
var attempts=0;var timer=setInterval(function(){attempts++;setup();if(ready||attempts>240)clearInterval(timer)},500);
})();
