/* MClass Package 3: Requests and Applications (students), admin inbox, request fees */
(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function role(){return (typeof cur!=='undefined'&&cur)?cur.role:null}
 function hasRole(key){if(typeof cur==='undefined'||!cur)return false;var k=String(key||'').trim().toLowerCase().replace(/\s+/g,'_');var a=Array.isArray(cur.assigned_roles)?cur.assigned_roles:[];return a.indexOf(k)>=0||String(cur.role||'').trim().toLowerCase().replace(/\s+/g,'_')===k}
function money(n){return 'UGX '+Math.round(Number(n)||0).toLocaleString()}
function fdt(v){if(!v)return '-';var d=new Date(v);return isNaN(d)?String(v):d.toLocaleString([], {day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
var SESSIONS=['Day','Evening','Weekend'];
var COMMON='Once you have submitted your request and supporting documents, you will typically need to wait for the university to review and approve your request. This process may take some time, so be patient and follow up if necessary.';
/* Notices can be edited here */
var NOTICES={
 programme_change:['PROGRAMME CHANGE','You can only change the programme within the first one month from the start of your Year One Trimester One. If you miss that, you will be required to apply and register afresh for the new programme.','Students wishing to change programme may do so with the approval of both their current Dean and the Dean of the new programme or faculty they intend to join.','A student permitted to change programme may be allowed to transfer credits from the previous programme, provided the credits are relevant to the new programme.','Before starting, make sure you meet the admission requirements for the new programme. If not, discuss exceptions or alternative pathways with your Dean or the admissions office.',COMMON,'If your programme change is approved, work closely with your Faculty Dean to plan your course schedule for the new programme.'],
 intake_change:['INTAKE CHANGE','You can only change the intake within the first one month from the start of your Year One Trimester One. If you miss that, you will be required to apply and register afresh for the new intake.','Note that you can only change to the next immediate intake.',COMMON],
 session_change:['SESSION CHANGE','A change of session can be done at any point during your programme, but you can only change to a session offered by your programme.',COMMON],
 exemption:['GUIDELINES FOR MODULE EXEMPTION / CREDIT TRANSFER','Apply for exemption upfront so you can be advised on the modules that can be exempted and the outstanding modules that must be completed.','__FEE__','Students are exempted if they meet the NCHE minimum admission requirement and those of the programme they are applying for.','Exemptions are only permitted for programmes and institutions accredited by NCHE or another mandated competent authority.','Transfer of credits is permitted within five years from when the credits were earned.','Exemptions shall not exceed 40% of the entire programme.','Note: The Dean of the Faculty or School will evaluate your application. The Academic Registrar\'s office or the Head of Department will inform you of the outcome within two weeks from the date of application.']
};
var CARDS=[['resit','1. Resits & Retakes','Apply for exam resits or retake modules you did not pass'],['programme_change','2. Programme change','Submit an application to request a change in your academic programme'],['intake_change','3. Intake change','Apply for a change in your intake within the same programme'],['session_change','4. Session change','Apply for a change in your current intake session e.g. Day, Evening, Weekend'],['exemption','5. Exemption / credit transfer','Apply for module exemption or credit transfer from previous studies'],['graduation','6. Graduation clearance','Submit your graduation clearance request and track approval progress easily'],['help','7. Help & Support','Submit and track your help requests']];
var LABEL={resit:'RESIT',retake:'RETAKE',programme_change:'PROGRAMME CHANGE',intake_change:'INTAKE CHANGE',session_change:'SESSION CHANGE',exemption:'EXEMPTION / CREDIT TRANSFER',graduation:'GRADUATION CLEARANCE',help:'HELP & SUPPORT'};
var FEES={};
async function loadFees(){FEES={};try{var r=await sup.from('request_fees').select('*');(r.data||[]).forEach(function(x){FEES[x.type]=Number(x.amount)||0})}catch(e){}}

/* ---------- modal ---------- */
function modal(title,bodyHtml,buttons){
 closeModal();
 var m=document.createElement('div');m.className='rq-modal';m.id='rqModal';
 m.innerHTML='<div class="rq-box"><button class="rq-x" aria-label="Close">&times;</button><h3>'+esc(title)+'</h3><div class="rq-body">'+bodyHtml+'</div><div class="rq-btns"></div></div>';
 document.body.appendChild(m);
 m.querySelector('.rq-x').onclick=closeModal;
 var bx=m.querySelector('.rq-btns');
 (buttons||[]).forEach(function(b){var e=document.createElement('button');e.className='btn '+(b.cls||'');e.textContent=b.label;e.onclick=b.fn;bx.appendChild(e)});
 return m;
}
function closeModal(){var m=$('rqModal');if(m)m.remove()}

/* ---------- student: build tab ---------- */
var CURT=null;
function buildStudent(){
 if($('t-requests')||!hasRole('student'))return;
 var c=document.querySelector('.content');if(!c)return;
 var d=document.createElement('div');d.id='t-requests';d.className='card';d.style.display='none';
 d.innerHTML='<h3>REQUESTS &amp; APPLICATIONS</h3><div id="rqHome" class="rq-grid">'+CARDS.map(function(x){return '<div class="rq-card" data-t="'+x[0]+'"><b>'+esc(x[1])+'</b><span>'+esc(x[2])+'</span></div>'}).join('')+'</div><div id="rqPanel" style="display:none"></div>';
 c.appendChild(d);
 $('rqHome').addEventListener('click',function(e){var k=e.target.closest('.rq-card');if(k)openPanel(k.dataset.t)});
 var ref=$('tset')||$('tmo')||document.querySelector('.sidebar button[onclick*="doLogout"]');
 if(ref&&!$('trq')){var b=document.createElement('button');b.id='trq';b.setAttribute('onclick',"tab('requests');closeMenu()");b.textContent='12b. REQUESTS';ref.parentNode.insertBefore(b,ref)}
}
function showHome(){CURT=null;$('rqHome').style.display='';$('rqPanel').style.display='none'}
async function openPanel(t){
 CURT=t;$('rqHome').style.display='none';var p=$('rqPanel');p.style.display='block';
 var title=CARDS.filter(function(x){return x[0]===t})[0][1];
 var act={programme_change:'REQUEST CHANGE',intake_change:'REQUEST CHANGE',session_change:'REQUEST CHANGE',exemption:'APPLY NOW',graduation:'APPLY NOW',help:'REQUEST FOR HELP'}[t];
 p.innerHTML='<button class="btn" id="rqBack">&larr; BACK</button><h4 style="margin:10px 0">'+esc(title.replace(/^\d\. /,''))+'</h4>'+
  (t==='resit'?'<div id="rqModules"></div>':'<button class="btn btn-green" id="rqNew">'+act+'</button>')+'<h4 style="margin-top:18px">MY REQUESTS</h4><div id="rqMine"></div>';
 $('rqBack').onclick=showHome;
 if(t==='resit')renderModules();else $('rqNew').onclick=function(){startFlow(t)};
 renderMine(t==='resit'?['resit','retake']:[t]);
}
async function renderModules(){
 var box=$('rqModules');box.innerHTML='Loading...';
 await window.MCLoadSettings();
 var pr=await window.MCProgress(cur.reg_no);
 var list=pr.list.filter(function(o){return o.mark});
 box.innerHTML='<div class="mc-cap" style="font-size:12px;margin-bottom:6px">MODULES YOU CAN APPLY FOR. <span class="mk">R</span> = RESIT (YOU MISSED THE EXAM). <span class="mk">RT</span> = RETAKE (BELOW THE PASS MARK).</div>'+
  (list.length?'<div class="tbl-scroll"><table data-mcs="1"><thead><tr><th>Academic year</th><th>Semester</th><th>Module</th><th>Score</th><th>Grade</th><th>Action</th></tr></thead><tbody>'+list.map(function(o,i){
   return '<tr><td>'+esc(o.year)+'</td><td>'+o.sem+'</td><td>'+esc(o.code)+' '+esc(o.title)+' <span class="mk">'+o.mark+'</span></td><td>'+(o.absent?'-':o.score)+'</td><td>'+(o.grade?esc(o.grade.grade):'-')+'</td><td><button class="btn rq-dots" data-i="'+i+'">&#8942;</button></td></tr>'}).join('')+'</tbody></table></div>':'<div class="mc-cap">YOU HAVE NO MODULES TO RESIT OR RETAKE</div>');
 qa('.rq-dots',box).forEach(function(b){b.onclick=function(){moduleMenu(list[+b.dataset.i],b)}});
}
function moduleMenu(o,btn){
 var old=$('rqMenu');if(old)old.remove();
 var m=document.createElement('div');m.id='rqMenu';m.className='rq-menu';
 m.innerHTML='<button data-k="resit">1. Resit application</button><button data-k="retake">2. Retake application</button>';
 document.body.appendChild(m);var r=btn.getBoundingClientRect();m.style.top=(window.scrollY+r.bottom+4)+'px';m.style.left=Math.max(8,Math.min(r.left+window.scrollX-130,window.innerWidth-190))+'px';
 m.onclick=function(e){var k=e.target.dataset.k;m.remove();if(k)applyModule(o,k)};
 setTimeout(function(){document.addEventListener('click',function h(){var x=$('rqMenu');if(x)x.remove();document.removeEventListener('click',h)},{once:true})},0);
}
async function applyModule(o,kind){
 if(kind==='resit'&&o.mark!=='R')return alert('YOU CANNOT APPLY FOR A RESIT. YOU HAVE EXAM MARKS FOR THIS MODULE AND DID NOT REACH THE PASS MARK. APPLY FOR A RETAKE INSTEAD.');
 if(kind==='retake'&&o.mark!=='RT')return alert('YOU MISSED THE EXAM FOR THIS MODULE. APPLY FOR A RESIT, NOT A RETAKE.');
 var dup=await sup.from('requests').select('id').eq('reg_no',cur.reg_no).eq('type',kind).eq('status','pending');
 if((dup.data||[]).some(function(x){return x.details&&x.details.module_code===o.code})||false)return alert('YOU ALREADY HAVE A PENDING '+LABEL[kind]+' REQUEST FOR THIS MODULE.');
 await loadFees();
 modal(LABEL[kind]+' APPLICATION','<p>'+(kind==='resit'?'You will sit the exam again for':'You will retake the module')+' <b>'+esc(o.code)+' '+esc(o.title)+'</b> ('+esc(o.year)+').</p>'+(FEES[kind]>0?'<p class="wnc">AMOUNT: '+money(FEES[kind])+' (ADDED TO YOUR TUITION BALANCE AFTER APPROVAL)</p>':'')+'<p>Are you sure you want to apply?</p>',[
  {label:'CONFIRM',cls:'btn-green',fn:async function(){
   var r=await sup.from('requests').insert([{status:'pending',fee:0,charged:false,reg_no:cur.reg_no,name:cur.name,course_group:cur.course_group,type:kind,details:{module_code:o.code,module_title:o.title,academic_year:o.year,semester:o.sem,score:o.score},reason:null}]);
   closeModal();if(r.error)return alert(/duplicate|unique/i.test(r.error.message)?'YOU ALREADY HAVE A PENDING REQUEST FOR THIS MODULE.':'Could not submit: '+r.error.message);
   alert('Request submitted. Wait for approval.');renderMine(['resit','retake'])}},
  {label:'CANCEL',fn:closeModal}]);
}

/* ---------- student: request flows ---------- */
async function startFlow(t){
 await loadFees();
 if(t==='graduation'){return modal('GRADUATION CLEARANCE','<p>Are you sure you want to apply for graduation clearance?</p>',[{label:'CONFIRM',cls:'btn-green',fn:function(){submit('graduation',{},null)}},{label:'CANCEL',fn:closeModal}])}
 var n=NOTICES[t];
 if(!n)return form(t);
 var body=n.slice(1).map(function(x){return '<p>'+(x==='__FEE__'?'Applicants must pay a non-refundable evaluation fee of <b>'+money(FEES.exemption||0)+'</b>. The fee is added to your tuition balance after approval.':esc(x))+'</p>'}).join('');
 modal('PLEASE NOTE: '+n[0],body,[{label:'AGREE & CONTINUE',cls:'btn-green',fn:function(){form(t)}},{label:'CANCEL',fn:closeModal}]);
}
function sessOpts(){return SESSIONS.map(function(s){return '<option>'+s+'</option>'}).join('')}
async function form(t){
 var f='',title='';
 if(t==='programme_change'){title='REQUEST PROGRAMME CHANGE';var g=await sup.from('course_groups').select('name');f='<label>New programme</label><input id="rfProg" list="rfProgL" placeholder="Search programmes"><datalist id="rfProgL">'+(g.data||[]).map(function(x){return '<option value="'+esc(x.name)+'">'}).join('')+'</datalist><label>Reason</label><textarea id="rfReason" placeholder="Reason"></textarea>'}
 if(t==='intake_change'){title='REQUEST INTAKE CHANGE';f='<label>Choose intake (for example March 2027)</label><input id="rfIntake" placeholder="Intake"><label>Choose session</label><select id="rfSess">'+sessOpts()+'</select><label>Reason</label><textarea id="rfReason" placeholder="Reason"></textarea>'}
 if(t==='session_change'){title='REQUEST SESSION CHANGE';f='<label>Choose session</label><select id="rfSess">'+sessOpts()+'</select><label>Reason</label><textarea id="rfReason" placeholder="Reason"></textarea>'}
 if(t==='exemption'){title='MODULE EXEMPTION / CREDIT TRANSFER';f='<label>Previous institution</label><input id="rfInst" placeholder="Institution"><label>Modules or qualification to exempt</label><input id="rfMods" placeholder="Modules"><label>Reason</label><textarea id="rfReason" placeholder="Reason"></textarea><label>Attach transcript (optional)</label><div class="file-box"><input type="file" id="rfFile"></div>'}
 if(t==='help'){title='REQUEST FOR HELP';f='<label>Describe what you need help with (10 to 500 characters)</label><textarea id="rfReason" maxlength="500" placeholder="Describe your issue or question in detail..."></textarea><label>Attach a file (optional)</label><div class="file-box"><input type="file" id="rfFile"></div>'}
 modal(title,f,[{label:t==='help'?'SUBMIT REQUEST':'APPLY FOR CHANGE',cls:'btn-green',fn:function(){collect(t)}},{label:'CANCEL',fn:closeModal}]);
}
async function collect(t){
 var reason=$('rfReason')?$('rfReason').value.trim():null,d={};
 if(reason!==null&&reason.length<10)return alert(t==='help'?'Message too short. Please provide at least 10 characters describing your issue.':'Please give a reason of at least 10 characters.');
 if(t==='programme_change'){d.new_programme=$('rfProg').value.trim();if(!d.new_programme)return alert('Choose the new programme');d.current_programme=cur.course_group||''}
 if(t==='intake_change'){d.intake=$('rfIntake').value.trim();d.session=$('rfSess').value;if(!d.intake)return alert('Enter the intake');d.current_programme=cur.course_group||''}
 if(t==='session_change'){d.session=$('rfSess').value;d.current_programme=cur.course_group||''}
 if(t==='exemption'){d.institution=$('rfInst').value.trim();d.modules=$('rfMods').value.trim();if(!d.institution||!d.modules)return alert('Enter the institution and the modules')}
 var att=null;if($('rfFile')&&$('rfFile').files.length){att=await upFile($('rfFile'));if(!att)return}
 submit(t,d,reason,att);
}
async function submit(t,d,reason,att){
 var pend=await sup.from('requests').select('id').eq('reg_no',cur.reg_no).eq('type',t).eq('status','pending');
 if((pend.data||[]).length&&t!=='help')return alert('YOU ALREADY HAVE A PENDING '+LABEL[t]+' REQUEST. WAIT FOR APPROVAL.');
 var r=await sup.from('requests').insert([{status:'pending',fee:0,charged:false,reg_no:cur.reg_no,name:cur.name,course_group:cur.course_group,type:t,details:d,reason:reason||null,attachment:att||null}]);
 closeModal();if(r.error)return alert('Could not submit: '+r.error.message);
 alert('Request submitted. Wait for approval.');renderMine([t]);
}
async function renderMine(types){
 var box=$('rqMine');if(!box)return;
 var r=await sup.from('requests').select('*').eq('reg_no',cur.reg_no).in('type',types).order('created_at',{ascending:false});
 var rows=r.data||[];await loadFees();
 var history={};
 if(rows.length){
  try{
   var hr=await sup.from('request_history').select('request_id,event_type,old_status,new_status,old_fee,new_fee,changed_at').in('request_id',rows.map(function(x){return x.id})).order('changed_at',{ascending:true});
   (hr.data||[]).forEach(function(e){(history[e.request_id]=history[e.request_id]||[]).push(e)});
  }catch(e){}
 }
 box.innerHTML=rows.length?rows.map(function(x){
  var events=history[x.id]||[];
  var labels={submitted:'REQUEST SUBMITTED',status_changed:'STATUS UPDATED',fee_changed:'FEE UPDATED',charge_changed:'TUITION BALANCE UPDATED',updated:'REQUEST DETAILS UPDATED'};
  var timeline=events.length?'<div class="rq-line" style="margin-top:8px"><b>REQUEST HISTORY</b></div>'+events.map(function(e){
   var extra=e.new_status?' - '+String(e.new_status).toUpperCase():'';
   if(e.event_type==='fee_changed')extra=' - '+money(e.new_fee);
   if(e.event_type==='charge_changed')extra=e.new_charged?' - CHARGED':' - NOT CHARGED';
   return '<div class="rq-line"><small>'+esc(fdt(e.changed_at))+' · '+esc(labels[e.event_type]||'UPDATED')+esc(extra)+'</small></div>';
  }).join(''):'';
  return cardHtml(x)+timeline;
 }).join(''):'<div class="mc-cap">YOU HAVE NO REQUESTS YET</div>';
 qa('.rq-pay',box).forEach(function(b){b.onclick=function(){
  if(b.dataset.s!=='approved')return alert('WAIT FOR APPROVAL. THE AMOUNT IS ADDED TO YOUR TUITION BALANCE AFTER YOUR REQUEST IS APPROVED.');
  tab('tuition')}});
}
function detailLines(x){
 var d=x.details||{},o=[];
 if(d.module_code)o.push('MODULE: '+d.module_code+' '+(d.module_title||'')+' ('+(d.academic_year||'')+')');
 if(d.current_programme)o.push('CURRENT PROGRAMME: '+d.current_programme);
 if(d.new_programme)o.push('REQUESTED PROGRAMME: '+d.new_programme);
 if(d.intake)o.push('REQUESTED INTAKE: '+d.intake);
 if(d.session)o.push('REQUESTED SESSION: '+d.session);
 if(d.institution)o.push('PREVIOUS INSTITUTION: '+d.institution);
 if(d.modules)o.push('MODULES: '+d.modules);
 return o;
}
function cardHtml(x){
 var fee=x.status==='approved'?Number(x.fee)||0:(FEES[x.type]||0);
 return '<div class="rq-item rq-'+esc(x.status)+'"><div class="rq-head"><b>'+esc(LABEL[x.type]||x.type)+'</b><span class="rq-st">'+esc(String(x.status).toUpperCase())+'</span></div>'+
  '<div class="rq-line">REQUEST DATE: '+esc(fdt(x.created_at))+'</div>'+detailLines(x).map(function(l){return '<div class="rq-line">'+esc(l)+'</div>'}).join('')+
  (x.reason?'<div class="rq-line">YOUR REASON: '+esc(x.reason)+'</div>':'')+
  (x.status==='rejected'?'<div class="rq-line rq-rej">REJECT REASON: '+esc(x.reject_reason||'-')+'</div>':'')+
  (x.status==='approved'?'<div class="rq-line">APPROVED AT: '+esc(fdt(x.decided_at))+'</div>':'')+
  (fee>0&&x.status!=='rejected'?'<div class="rq-line wnc">'+(x.status==='approved'?(x.charged?money(fee)+' HAS BEEN ADDED TO YOUR TUITION BALANCE':'APPROVED. '+money(fee)+' WILL BE ADDED TO YOUR TUITION BALANCE'):'AMOUNT: '+money(fee)+' (ADDED TO YOUR TUITION BALANCE AFTER APPROVAL)')+'</div><button class="btn rq-pay" data-s="'+esc(x.status)+'">MAKE PAYMENT</button>':'')+'</div>';
}

/* ---------- admin: inbox on Home, highlighted rows, request amounts ---------- */
var PENDING={};
function buildAdmin(){
 var h=$('t-home');if(hasRole('admin')&&h&&!$('rqInbox')){var d=document.createElement('div');d.id='rqInbox';var t=h.querySelector('h3');t.parentNode.insertBefore(d,t.nextSibling)}
 var b=$('t-bursar');if(hasRole('bursar')&&b&&!$('rqFees')){var f=document.createElement('div');f.id='rqFees';f.innerHTML='<h4 style="margin-top:20px">AMOUNTS FOR REQUESTS</h4><div class="mc-cap" style="font-size:11px;margin-bottom:6px">WHEN YOU APPROVE A REQUEST, ITS AMOUNT IS ADDED TO THE STUDENT\'S TUITION BALANCE AUTOMATICALLY. YOU CAN CHANGE THE AMOUNT FOR ONE REQUEST AT APPROVAL TIME.</div><div id="rqFeeRows"></div><button class="btn btn-green" id="rqFeeSave">SAVE AMOUNTS</button>';b.appendChild(f);$('rqFeeSave').onclick=saveFees}
}
async function loadFeeRows(){
 await loadFees();var box=$('rqFeeRows');if(!box)return;
 box.innerHTML=Object.keys(LABEL).filter(function(k){return k!=='help'}).map(function(k){return '<div class="gr-row"><span style="min-width:200px;font-size:12px;font-weight:800">'+LABEL[k]+'</span><input type="number" min="0" data-t="'+k+'" value="'+(FEES[k]||0)+'" style="max-width:140px!important;width:140px!important"> UGX</div>'}).join('');
}
async function saveFees(){
 var rows=qa('#rqFeeRows input'),rec=[];
 for(var i=0;i<rows.length;i++){var v=parseFloat(rows[i].value);if(isNaN(v)||v<0)return alert('Amounts must be zero or more');rec.push({type:rows[i].dataset.t,label:LABEL[rows[i].dataset.t],amount:v})}
 for(var k=0;k<rec.length;k++){var u=await sup.from('request_fees').update({amount:rec[k].amount}).eq('type',rec[k].type);if(u.error)return alert(u.error.message)}
 FEES={};rec.forEach(function(x){FEES[x.type]=x.amount});alert('Amounts saved');
}
async function loadInbox(){
 var box=$('rqInbox');if(!box||!hasRole('admin'))return;
 await loadFees();
 var a=await sup.from('requests').select('*').eq('status','pending').order('created_at',{ascending:true});
 var b=await sup.from('requests').select('*').eq('status','approved').eq('charged',false);
 var pend=a.data||[],unch=(b.data||[]).filter(function(x){return Number(x.fee)>0});
 PENDING={};pend.forEach(function(x){PENDING[x.reg_no]=1});
 box.innerHTML='<div class="rq-inbox-title">STUDENT REQUESTS <span class="rq-count">'+pend.length+'</span><button class="btn" id="rqRefresh" style="margin-left:10px">REFRESH</button></div>'+
  (pend.length?pend.map(adminCard).join(''):'<div class="mc-cap" style="font-size:12px;padding:6px 0">NO PENDING REQUESTS</div>')+
  (unch.length?'<div class="rq-inbox-title" style="margin-top:12px">APPROVED - FEE NOT ADDED YET</div>'+unch.map(function(x){return '<div class="rq-item rq-pending"><div class="rq-head"><b>'+esc(x.reg_no)+' '+esc(x.name||'')+'</b><span class="rq-st">'+esc(LABEL[x.type])+'</span></div><div class="rq-line">'+money(x.fee)+'</div><button class="btn btn-green rq-retry" data-id="'+esc(x.id)+'" data-reg="'+esc(x.reg_no)+'" data-fee="'+esc(x.fee)+'">ADD FEE TO BALANCE</button></div>'}).join(''):'');
 $('rqRefresh').onclick=loadInbox;
 qa('.rq-ap',box).forEach(function(bt){bt.onclick=async function(){var id=bt.dataset.id,row=pend.filter(function(x){return String(x.id)===id})[0];var amt=parseFloat(box.querySelector('.rq-amt[data-id="'+id+'"]').value)||0;if(amt<0)return alert('Amount must be zero or more');bt.disabled=true;await approve(row,amt);loadInbox()}});
 qa('.rq-rj',box).forEach(function(bt){bt.onclick=async function(){var id=bt.dataset.id,why=box.querySelector('.rq-why[data-id="'+id+'"]').value.trim();if(why.length<3)return alert('Write the reason for rejecting');var u=await sup.from('requests').update({status:'rejected',reject_reason:why,decided_by:cur.reg_no,decided_at:new Date().toISOString()}).eq('id',id);if(u.error)return alert(u.error.message);loadInbox()}});
 qa('.rq-retry',box).forEach(function(bt){bt.onclick=async function(){await charge(bt.dataset.id,bt.dataset.reg,Number(bt.dataset.fee));loadInbox()}});
 highlightRows();
}
function adminCard(x){
 var fee=FEES[x.type]||0;
 return '<div class="rq-item rq-pending"><div class="rq-head"><b>'+esc(x.reg_no)+' - '+esc(x.name||'')+' <span class="group-pill">'+esc(x.course_group||'No group')+'</span></b><span class="rq-st">'+esc(LABEL[x.type]||x.type)+'</span></div>'+
  '<div class="rq-line">REQUEST DATE: '+esc(fdt(x.created_at))+'</div>'+detailLines(x).map(function(l){return '<div class="rq-line">'+esc(l)+'</div>'}).join('')+
  (x.reason?'<div class="rq-line">REASON: '+esc(x.reason)+'</div>':'')+(x.attachment?'<div class="rq-line"><a href="'+esc(x.attachment)+'" target="_blank">ATTACHED FILE</a></div>':'')+
  '<div class="rq-act"><label>AMOUNT TO ADD TO BALANCE (UGX)</label><input class="rq-amt" data-id="'+esc(x.id)+'" type="number" min="0" value="'+fee+'"><button class="btn btn-green rq-ap" data-id="'+esc(x.id)+'">APPROVE</button><input class="rq-why" data-id="'+esc(x.id)+'" placeholder="Reason for rejecting"><button class="btn rq-rj" data-id="'+esc(x.id)+'" style="color:#b91c1c!important">REJECT</button></div></div>';
}
async function approve(row,amount){
 var u=await sup.from('requests').update({status:'approved',fee:amount,decided_by:cur.reg_no,decided_at:new Date().toISOString()}).eq('id',row.id);
 if(u.error)return alert(u.error.message);
 await charge(row.id,row.reg_no,amount);
}
async function charge(id,reg,amount){
 var now=new Date().toISOString();
 if(!(amount>0)){await sup.from('requests').update({charged:true,charged_at:now}).eq('id',id);return true}
 var us=await sup.from('users').select('tuition_amount,amount_paid').eq('reg_no',reg).limit(1),u=(us.data||[])[0];
 if(!u){alert('Student not found');return false}
 var r=await sup.rpc('set_tuition_fees',{p_reg:reg,p_paid:Number(u.amount_paid)||0,p_fee:(Number(u.tuition_amount)||0)+amount,p_prev:null});
 if(r.error){alert('Approved, but the amount could not be added to the balance: '+r.error.message+'. Press ADD FEE TO BALANCE to try again.');return false}
 await sup.from('requests').update({charged:true,charged_at:now}).eq('id',id);return true;
}
var hl=false;
function highlightRows(){
 var tb=document.querySelector('#ht');if(!tb||hl)return;hl=true;
 var rows=qa('tr',tb),first=tb.firstChild;
 rows.forEach(function(r){var reg=r.children[0]?r.children[0].textContent.trim():'';var on=!!PENDING[reg];r.classList.toggle('rq-row',on);if(on&&r.parentNode)r.parentNode.insertBefore(r,r.parentNode.firstChild)});
 setTimeout(function(){hl=false},50);
}

/* ---------- wiring ---------- */
function wrapTab3(){
 var t0=window.tab;if(typeof t0!=='function'||t0._m3)return;
 window.tab=function(n){
  if(n==='requests'){
   if(!cur||!hasRole('student'))return;
   try{if(typeof softRefreshStudent==='function')softRefreshStudent()}catch(e){}
   try{pauseMoris()}catch(e){}
   qa('.content > div').forEach(function(d){d.style.display='none'});$('t-requests').style.display='block';
   qa('.sidebar button').forEach(function(b){b.classList.remove('active')});if($('trq'))$('trq').classList.add('active');
   if(CURT)openPanel(CURT);else showHome();return;
  }
  var r=t0.apply(this,arguments);
  if(hasRole('admin')&&n==='home')setTimeout(loadInbox,150);if(hasRole('bursar')&&n==='bursar')setTimeout(loadFeeRows,150);
  return r;
 };
 window.tab._m3=1;
}
function wrapInit3(){
 var i0=window.init;if(typeof i0!=='function'||i0._m3)return;
 window.init=async function(){
  var r=await i0.apply(this,arguments);
  try{buildStudent();buildAdmin();if(hasRole('admin')){loadInbox();setInterval(function(){if($('t-home')&&$('t-home').style.display!=='none')loadInbox()},45000);var ht=$('ht');if(ht)new MutationObserver(highlightRows).observe(ht,{childList:true})}if(hasRole('bursar'))loadFeeRows();}catch(e){console.error('ext3 init',e)}
  return r;
 };
 window.init._m3=1;
}
function start(){wrapTab3();wrapInit3()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
