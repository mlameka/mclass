/* MClass Package 3: Requests and Applications (students), admin inbox, request fees */
(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function role(){return (typeof cur!=='undefined'&&cur)?cur.role:null}
 function hasRole(key){if(typeof cur==='undefined'||!cur)return false;var k=String(key||'').trim().toLowerCase().replace(/\s+/g,'_');var a=Array.isArray(cur.assigned_roles)?cur.assigned_roles:[];var effective=a.length?a:[String(cur.role||'').trim().toLowerCase().replace(/\s+/g,'_')];return effective.indexOf(k)>=0}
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
 d.innerHTML='<h3>REQUESTS &amp; APPLICATIONS</h3><div id="rqStudentNotifications" style="margin:12px 0"></div><div id="rqHome" class="rq-grid">'+CARDS.map(function(x){return '<div class="rq-card" data-t="'+x[0]+'"><b>'+esc(x[1])+'</b><span>'+esc(x[2])+'</span></div>'}).join('')+'</div><div id="rqPanel" style="display:none"></div>';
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
   var hr=await sup.from('request_history').select('request_id,event_type,old_status,new_status,old_fee,new_fee,old_charged,new_charged,changed_at').in('request_id',rows.map(function(x){return x.id})).order('changed_at',{ascending:true});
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

/* ---------- Dean approvals and Bursar fee configuration ---------- */
var PENDING={};

/* ---------- institutional academic structure configuration ---------- */
async function loadStructureConfiguration(){
 var root=$('mclassProgrammeMap');
 if(!root||!hasRole('academic_registrar'))return;
 var f=await sup.from('mclass_faculties').select('id,name,code').eq('is_active',true).order('name');
 var d=await sup.from('mclass_departments').select('id,faculty_id,name,code').eq('is_active',true).order('name');
 var groups=await sup.from('course_groups').select('name').order('name');
 if(f.error||d.error||groups.error){root.innerHTML='<div class="mc-cap">Could not load institutional structure: '+esc((f.error||d.error||groups.error).message)+'</div>';return}
 var faculties=f.data||[],departments=d.data||[],programmes=(groups.data||[]).filter(function(x){return String(x.name).toLowerCase()!=='all'});
 var mappings=await sup.from('mclass_programme_faculties').select('programme_name,faculty_id,department_id').eq('is_active',true).order('programme_name');
 if(mappings.error){root.innerHTML='<div class="mc-cap">Could not load programme mappings: '+esc(mappings.error.message)+'</div>';return}
 root.innerHTML='<h4>PROGRAMME → FACULTY → DEPARTMENT MAPPING</h4><p class="mc-cap">The Academic Registrar links each official programme group to its owning faculty and department. HOD request routing depends on this mapping and one active HOD assigned to that exact department.</p>'+
  '<div class="rq-item"><label>Programme</label><select id="mcpProgramme"><option value="">Select programme</option>'+programmes.map(function(x){return '<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>'}).join('')+'</select><label>Faculty</label><select id="mcpFaculty"><option value="">Select faculty</option>'+faculties.map(function(x){return '<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>'}).join('')+'</select><label>Department</label><select id="mcpDepartment"><option value="">Select department</option></select><button class="btn btn-green" id="mcpSave">SAVE PROGRAMME MAPPING</button></div>'+
  '<div class="rq-item"><b>ACTIVE PROGRAMME MAPPINGS</b>'+(mappings.data.length?mappings.data.map(function(x){var fac=faculties.filter(function(y){return y.id===x.faculty_id})[0],dep=departments.filter(function(y){return y.id===x.department_id})[0];return '<div class="rq-line">'+esc(x.programme_name)+' → '+esc(fac?fac.name:'Faculty missing')+' / '+esc(dep?dep.name:'Department missing')+'</div>'}).join(''):'<div class="mc-cap">No programme mappings configured yet.</div>')+'</div>';
 function refreshDepartments(){var fid=$('mcpFaculty').value,opts=departments.filter(function(x){return x.faculty_id===fid});$('mcpDepartment').innerHTML='<option value="">Select department</option>'+opts.map(function(x){return '<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>'}).join('')}
 $('mcpFaculty').onchange=refreshDepartments;
 $('mcpSave').onclick=async function(){var programme=$('mcpProgramme').value,faculty=$('mcpFaculty').value,department=$('mcpDepartment').value;if(!programme||!faculty||!department)return alert('Select a programme, faculty and department.');this.disabled=true;var z=await sup.rpc('mclass_academic_registrar_map_programme',{p_programme_name:programme,p_faculty_id:faculty,p_department_id:department});this.disabled=false;if(z.error)return alert(z.error.message);alert('Programme mapping saved.');loadStructureConfiguration()};
}
function buildStructureConfiguration(){
 if(hasRole('academic_registrar')){var h=$('t-home');if(h&&!$('mclassProgrammeMap')){var p=document.createElement('div');p.id='mclassProgrammeMap';p.className='rq-item';p.style.marginTop='18px';var t=h.querySelector('h3');if(t&&t.parentNode)t.parentNode.insertBefore(p,t.nextSibling);else h.appendChild(p);loadStructureConfiguration()}}
}

function buildAdmin(){
 buildStructureConfiguration();
 var h=$('t-home');
 if((hasRole('dean')||hasRole('bursar')||hasRole('academic_registrar')||hasRole('hod')||hasRole('admissions_officer')||hasRole('faculty_registrar')||hasRole('librarian'))&&h&&!$('rqOfficialNotifications')){var n=document.createElement('div');n.id='rqOfficialNotifications';n.style.margin='12px 0';var title=h.querySelector('h3');if(title)title.parentNode.insertBefore(n,title.nextSibling);else h.appendChild(n)}
 if(['hod','dean','admissions_officer','faculty_registrar','librarian','academic_registrar'].some(function(r){return hasRole(r)})&&h&&!$('rqStageInbox')){var si=document.createElement('div');si.id='rqStageInbox';si.style.margin='12px 0';var nt=$('rqOfficialNotifications');if(nt&&nt.parentNode)nt.parentNode.insertBefore(si,nt.nextSibling);else h.appendChild(si)}
 if(hasRole('dean')&&h&&!$('rqDeanInbox')){
  var d=document.createElement('div');d.id='rqDeanInbox';
  var t=h.querySelector('h3');if(t)t.parentNode.insertBefore(d,t.nextSibling);else h.appendChild(d);
 }
 var b=$('t-bursar');
 if(hasRole('bursar')&&b&&!$('rqFees')){
  var f=document.createElement('div');f.id='rqFees';
  f.innerHTML='<h4 style="margin-top:20px">REQUEST FEE AMOUNTS</h4><div class="mc-cap" style="font-size:11px;margin-bottom:6px">The Bursar manages the fee schedule. Academic approval is handled separately by the responsible Dean(s).</div><div id="rqFeeRows"></div><button class="btn btn-green" id="rqFeeSave">SAVE AMOUNTS</button>';
  b.appendChild(f);$('rqFeeSave').onclick=saveFees;
 }
 if(hasRole('bursar')&&b&&!$('rqBursarInbox')){var q=document.createElement('div');q.id='rqBursarInbox';q.style.marginTop='22px';b.appendChild(q)}
}
async function loadGeneralNotifications(){
 var box=$('mclassGeneralNotifications');if(!box)return;
 var auth=await sup.auth.getUser();
 if(auth.error||!auth.data||!auth.data.user){box.innerHTML='';return}
 var r=await sup.from('admissions_notifications').select('id,title,message,read_at,created_at,application_id').eq('recipient_auth_id',auth.data.user.id).order('created_at',{ascending:false}).limit(40);
 if(r.error){box.innerHTML='<div class="mc-cap">MCLASS notifications could not be loaded: '+esc(r.error.message)+'</div>';return}
 var rows=r.data||[],unread=rows.filter(function(x){return !x.read_at}).length;
 box.innerHTML='<div class="rq-inbox-title">MCLASS NOTIFICATIONS <span class="rq-count">'+unread+' UNREAD</span><button class="btn" id="mclassNotifRefresh" style="margin-left:8px">REFRESH</button></div>'+
 (rows.length?rows.map(function(x){return '<div class="rq-item" style="border-left:4px solid '+(x.read_at?'#cbd5e1':'#2563eb')+';opacity:'+(x.read_at?'.78':'1')+'"><div class="rq-head"><b>'+esc(x.title||'MCLASS update')+'</b><span class="rq-st">'+esc(fdt(x.created_at))+'</span></div><div class="rq-line">'+esc(x.message||'')+'</div>'+(x.application_id?'<div class="rq-line">Application reference: '+esc(x.application_id)+'</div>':'')+(x.read_at?'':'<button class="btn mclass-notif-read" data-id="'+esc(x.id)+'">MARK AS READ</button>')+'</div>'}).join(''):'<div class="mc-cap">NO MCLASS NOTIFICATIONS</div>');
 var refresh=$('mclassNotifRefresh');if(refresh)refresh.onclick=loadGeneralNotifications;
 qa('.mclass-notif-read',box).forEach(function(bt){bt.onclick=async function(){bt.disabled=true;var u=await sup.from('admissions_notifications').update({read_at:new Date().toISOString()}).eq('id',bt.dataset.id).is('read_at',null);if(u.error){bt.disabled=false;return alert('Could not mark notification as read: '+u.error.message)}await loadGeneralNotifications()}});
}
function ensureGeneralNotificationHost(){
 var hosts=[];
 if($('t-home'))hosts.push($('t-home'));
 if($('t-requests'))hosts.push($('t-requests'));
 hosts.forEach(function(parent){if(!parent||parent.querySelector('#mclassGeneralNotifications'))return;var box=document.createElement('div');box.id='mclassGeneralNotifications';box.style.margin='12px 0';var heading=parent.querySelector('h3');if(heading&&heading.parentNode)heading.parentNode.insertBefore(box,heading.nextSibling);else parent.insertBefore(box,parent.firstChild)});
}
async function loadRequestNotifications(targetId){
 var box=$(targetId);if(!box)return;
 var auth=await sup.auth.getUser();
 if(auth.error||!auth.data||!auth.data.user){box.innerHTML='';return}
 var r=await sup.from('request_notifications').select('id,request_id,title,message,read_at,created_at').eq('recipient_auth_id',auth.data.user.id).order('created_at',{ascending:false}).limit(30);
 if(r.error){box.innerHTML='<div class="mc-cap">Notifications are not available yet. Apply the request-workflow database migration to enable them.</div>';return}
 var rows=r.data||[],unread=rows.filter(function(x){return !x.read_at}).length;
 box.innerHTML='<div class="rq-inbox-title">REQUEST NOTIFICATIONS <span class="rq-count">'+unread+' UNREAD</span><button class="btn" id="'+targetId+'Refresh" style="margin-left:8px">REFRESH</button></div>'+
 (rows.length?rows.map(function(x){return '<div class="rq-item" style="border-left:4px solid '+(x.read_at?'#cbd5e1':'#2563eb')+';opacity:'+(x.read_at?'.78':'1')+'"><div class="rq-head"><b>'+esc(x.title)+'</b><small>'+esc(fdt(x.created_at))+'</small></div><div class="rq-line">'+esc(x.message)+'</div><div class="mc-cap">Request reference: '+esc(x.request_id)+'</div>'+(x.read_at?'':'<button class="btn rq-notif-read" data-id="'+esc(x.id)+'">MARK AS READ</button>')+'</div>'}).join(''):'<div class="mc-cap">NO REQUEST NOTIFICATIONS</div>');
 var refresh=$(targetId+'Refresh');if(refresh)refresh.onclick=function(){loadRequestNotifications(targetId)};
 qa('.rq-notif-read',box).forEach(function(bt){bt.onclick=async function(){bt.disabled=true;var u=await sup.from('request_notifications').update({read_at:new Date().toISOString()}).eq('id',bt.dataset.id).is('read_at',null);if(u.error){bt.disabled=false;return alert('Could not mark notification as read: '+u.error.message)}await loadRequestNotifications(targetId)}});
}
function hasStageRole(){return ['hod','dean','admissions_officer','faculty_registrar','librarian','academic_registrar'].some(function(r){return hasRole(r)})}
async function loadStageInbox(){
 var box=$('rqStageInbox');if(!box||!hasStageRole())return;
 var au=await sup.auth.getUser();if(au.error||!au.data||!au.data.user){box.innerHTML='';return}
 box.innerHTML='<div class="rq-inbox-title">OFFICIAL REQUEST APPROVALS</div><div class="mc-cap">Loading assigned approvals...</div>';
 var a=await sup.from('request_stage_approvals').select('id,request_id,stage_key,role_key,sequence_no,faculty_id,created_at').eq('assigned_auth_id',au.data.user.id).eq('status','pending').order('created_at',{ascending:true});
 if(a.error){box.innerHTML='<div class="mc-cap">Additional approval stages are not available yet. Apply request_additional_workflows.sql in Supabase.</div>';return}
 var rows=a.data||[];
 if(!rows.length){box.innerHTML='<div class="rq-inbox-title">OFFICIAL REQUEST APPROVALS <button class="btn" id="rqStageRefresh">REFRESH</button></div><div class="mc-cap">NO PENDING APPROVALS ASSIGNED TO YOU</div>';$('rqStageRefresh').onclick=loadStageInbox;return}
 var rr=await sup.from('requests').select('*').in('id',rows.map(function(x){return x.request_id}));
 if(rr.error){box.innerHTML='<div class="mc-cap">Could not load request details: '+esc(rr.error.message)+'</div>';return}
 var by={};(rr.data||[]).forEach(function(x){by[x.id]=x});
 var names={hod:'HEAD OF DEPARTMENT',dean:'FACULTY DEAN',admissions_officer:'ADMISSIONS OFFICER',faculty_registrar:'FACULTY REGISTRAR',librarian:'LIBRARIAN',academic_registrar:'ACADEMIC REGISTRAR'};
 box.innerHTML='<div class="rq-inbox-title">OFFICIAL REQUEST APPROVALS <span class="rq-count">'+rows.length+'</span><button class="btn" id="rqStageRefresh" style="margin-left:8px">REFRESH</button></div>'+
 rows.map(function(a){var x=by[a.request_id];if(!x)return '';return '<div class="rq-item rq-pending"><div class="rq-head"><b>'+esc(x.reg_no)+' - '+esc(x.name||'')+' <span class="group-pill">'+esc(x.course_group||'No programme')+'</span></b><span class="rq-st">'+esc(LABEL[x.type]||x.type)+'</span></div><div class="rq-line"><b>YOUR RESPONSIBILITY:</b> '+(names[a.role_key]||esc(a.role_key))+'</div><div class="rq-line">SUBMITTED: '+esc(fdt(x.created_at))+'</div>'+detailLines(x).map(function(l){return '<div class="rq-line">'+esc(l)+'</div>'}).join('')+(x.reason?'<div class="rq-line">REASON: '+esc(x.reason)+'</div>':'')+(x.attachment?'<div class="rq-line"><a href="'+esc(x.attachment)+'" target="_blank" rel="noopener">SUPPORTING DOCUMENT</a></div>':'')+'<div class="rq-act"><input class="rq-stage-note" data-id="'+esc(a.id)+'" placeholder="Decision note (required when rejecting)"><button class="btn btn-green rq-stage-approve" data-id="'+esc(a.id)+'">APPROVE</button><button class="btn rq-stage-reject" data-id="'+esc(a.id)+'" style="color:#b91c1c!important">REJECT</button></div></div>'}).join('');
 $('rqStageRefresh').onclick=loadStageInbox;
 qa('.rq-stage-approve',box).forEach(function(bt){bt.onclick=function(){decideStage(bt.dataset.id,'approved',box)}});
 qa('.rq-stage-reject',box).forEach(function(bt){bt.onclick=function(){decideStage(bt.dataset.id,'rejected',box)}});
}
async function decideStage(id,decision,box){
 var field=box.querySelector('.rq-stage-note[data-id="'+id+'"]'),note=field?field.value.trim():'';
 if(decision==='rejected'&&note.length<3)return alert('Please explain why the request is being rejected.');
 var buttons=qa('.rq-stage-approve,.rq-stage-reject',box);buttons.forEach(function(b){b.disabled=true});
 var r=await sup.rpc('mclass_decide_request_stage',{p_stage_approval_id:id,p_decision:decision,p_decision_note:note||null});
 if(r.error){buttons.forEach(function(b){b.disabled=false});return alert(r.error.message)}
 alert(decision==='rejected'?'The request was rejected and the student was notified.':r.data==='forwarded'?'Your approval was recorded. The request has moved to the next official.':'All required official approvals are complete.');
 await loadStageInbox();
}
async function loadDeanInbox(){
 var box=$('rqDeanInbox');if(!box||!hasRole('dean'))return;
 box.innerHTML='<div class="rq-inbox-title">FACULTY REQUEST APPROVALS</div><div class="mc-cap">Loading assigned requests...</div>';
 var auth=await sup.auth.getUser();
 if(auth.error||!auth.data||!auth.data.user){box.innerHTML='<div class="mc-cap">Could not identify your signed-in account. Please sign in again.</div>';return}
 var a=await sup.from('request_approvals').select('id,request_id,stage_key,faculty_id,status,created_at').eq('assigned_auth_id',auth.data.user.id).eq('status','pending').order('created_at',{ascending:true});
 if(a.error){box.innerHTML='<div class="mc-cap">Could not load Dean approvals: '+esc(a.error.message)+'</div>';return}
 var approvals=a.data||[];
 if(!approvals.length){box.innerHTML='<div class="rq-inbox-title">FACULTY REQUEST APPROVALS <button class="btn" id="rqDeanRefresh" style="margin-left:10px">REFRESH</button></div><div class="mc-cap">NO PENDING REQUESTS ASSIGNED TO YOU</div>';$('rqDeanRefresh').onclick=loadDeanInbox;return}
 var ids=approvals.map(function(x){return x.request_id});
 var rr=await sup.from('requests').select('*').in('id',ids);
 if(rr.error){box.innerHTML='<div class="mc-cap">Could not load request details: '+esc(rr.error.message)+'</div>';return}
 var requests={};(rr.data||[]).forEach(function(x){requests[x.id]=x});
 box.innerHTML='<div class="rq-inbox-title">FACULTY REQUEST APPROVALS <span class="rq-count">'+approvals.length+'</span><button class="btn" id="rqDeanRefresh" style="margin-left:10px">REFRESH</button></div>'+
 approvals.map(function(a){
  var x=requests[a.request_id];if(!x)return '';
  var stage=a.stage_key==='current_dean'?'CURRENT FACULTY DEAN':a.stage_key==='destination_dean'?'DESTINATION FACULTY DEAN':'FACULTY DEAN';
  return '<div class="rq-item rq-pending"><div class="rq-head"><b>'+esc(x.reg_no)+' - '+esc(x.name||'')+' <span class="group-pill">'+esc(x.course_group||'No programme')+'</span></b><span class="rq-st">'+esc(LABEL[x.type]||x.type)+'</span></div><div class="rq-line"><b>YOUR RESPONSIBILITY:</b> '+stage+'</div><div class="rq-line">SUBMITTED: '+esc(fdt(x.created_at))+'</div>'+
   detailLines(x).map(function(l){return '<div class="rq-line">'+esc(l)+'</div>'}).join('')+
   (x.reason?'<div class="rq-line">REASON: '+esc(x.reason)+'</div>':'')+(x.attachment?'<div class="rq-line"><a href="'+esc(x.attachment)+'" target="_blank" rel="noopener">SUPPORTING DOCUMENT</a></div>':'')+
   '<div class="rq-act"><input class="rq-dean-note" data-id="'+esc(a.id)+'" placeholder="Decision note (required when rejecting)"><button class="btn btn-green rq-dean-approve" data-id="'+esc(a.id)+'">APPROVE</button><button class="btn rq-dean-reject" data-id="'+esc(a.id)+'" style="color:#b91c1c!important">REJECT</button></div></div>';
 }).join('');
 $('rqDeanRefresh').onclick=loadDeanInbox;
 qa('.rq-dean-approve',box).forEach(function(bt){bt.onclick=async function(){await decideDean(bt.dataset.id,'approved',box);}});
 qa('.rq-dean-reject',box).forEach(function(bt){bt.onclick=async function(){await decideDean(bt.dataset.id,'rejected',box);}});
}
async function decideDean(id,decision,box){
 var note=box.querySelector('.rq-dean-note[data-id="'+id+'"]').value.trim();
 if(decision==='rejected'&&note.length<3)return alert('Please explain why the request is being rejected.');
 var buttons=qa('.rq-dean-approve,.rq-dean-reject',box);buttons.forEach(function(b){b.disabled=true});
 var r=await sup.rpc('mclass_decide_request_approval',{p_approval_id:id,p_decision:decision,p_decision_note:note||null});
 if(r.error){buttons.forEach(function(b){b.disabled=false});return alert(r.error.message)}
 alert(decision==='approved'?(r.data==='awaiting_other_dean'?'Your approval was recorded. The request is waiting for the other Dean.':'The academic request has received all required Dean approvals.'):'The request was rejected and the student has been notified.');
 await loadDeanInbox();
}
async function loadFeeRows(){
 await loadFees();var box=$('rqFeeRows');if(!box)return;
 box.innerHTML=Object.keys(LABEL).filter(function(k){return k!=='help'}).map(function(k){return '<div class="gr-row"><span style="min-width:200px;font-size:12px;font-weight:800">'+LABEL[k]+'</span><input type="number" min="0" data-t="'+k+'" value="'+(FEES[k]||0)+'" style="max-width:140px!important;width:140px!important"> UGX</div>'}).join('');
}
async function loadBursarRequests(){
 var box=$('rqBursarInbox');if(!box||!hasRole('bursar'))return;
 box.innerHTML='<div class="rq-inbox-title">APPROVED REQUEST FEES</div><div class="mc-cap">Loading approved requests…</div>';
 var r=await sup.from('requests').select('id,reg_no,name,course_group,type,details,reason,fee,charged,charged_at,created_at,status').eq('status','approved').eq('charged',false).order('created_at',{ascending:true});
 if(r.error){box.innerHTML='<div class="mc-cap">Could not load approved requests: '+esc(r.error.message)+'</div>';return}
 var rows=r.data||[];
 box.innerHTML='<div class="rq-inbox-title">APPROVED REQUEST FEES <span class="rq-count">'+rows.length+'</span><button class="btn" id="rqBursarRefresh" style="margin-left:10px">REFRESH</button></div>'+
 (rows.length?rows.map(function(x){return '<div class="rq-item rq-pending"><div class="rq-head"><b>'+esc(x.reg_no)+' - '+esc(x.name||'')+' <span class="group-pill">'+esc(x.course_group||'No programme')+'</span></b><span class="rq-st">'+esc(LABEL[x.type]||x.type)+'</span></div><div class="rq-line">ACADEMIC STATUS: APPROVED</div><div class="rq-line">REQUEST DATE: '+esc(fdt(x.created_at))+'</div>'+detailLines(x).map(function(l){return '<div class="rq-line">'+esc(l)+'</div>'}).join('')+'<div class="rq-line"><b>FEE TO ADD TO TUITION: '+money(x.fee)+'</b></div><button class="btn btn-green rq-bursar-charge" data-id="'+esc(x.id)+'">ADD APPROVED FEE TO TUITION</button></div>'}).join(''):'<div class="mc-cap">NO APPROVED REQUEST FEES ARE WAITING TO BE PROCESSED</div>');
 $('rqBursarRefresh').onclick=loadBursarRequests;
 qa('.rq-bursar-charge',box).forEach(function(bt){bt.onclick=async function(){
  if(!confirm('Add this approved request fee to the student tuition balance?'))return;
  bt.disabled=true;var r=await sup.rpc('mclass_bursar_process_request_fee',{p_request_id:bt.dataset.id});
  if(r.error){bt.disabled=false;return alert(r.error.message)}
  alert('The approved fee has been added to the student tuition balance.');
  await loadBursarRequests();
 }});
}
async function saveFees(){
 var rows=qa('#rqFeeRows input'),rec=[];
 for(var i=0;i<rows.length;i++){var v=parseFloat(rows[i].value);if(isNaN(v)||v<0)return alert('Amounts must be zero or more');rec.push({type:rows[i].dataset.t,label:LABEL[rows[i].dataset.t],amount:v})}
 for(var k=0;k<rec.length;k++){var u=await sup.from('request_fees').update({amount:rec[k].amount}).eq('type',rec[k].type);if(u.error)return alert(u.error.message)}
 FEES={};rec.forEach(function(x){FEES[x.type]=x.amount});alert('Amounts saved');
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
   if(CURT)openPanel(CURT);else showHome();ensureGeneralNotificationHost();setTimeout(loadGeneralNotifications,100);setTimeout(function(){loadRequestNotifications('rqStudentNotifications')},100);return;
  }
  var r=t0.apply(this,arguments);
  if(n==='home'||n==='requests'){ensureGeneralNotificationHost();setTimeout(loadGeneralNotifications,150)}if((hasRole('dean')||hasRole('bursar')||hasRole('academic_registrar')||hasRole('hod')||hasRole('admissions_officer')||hasRole('faculty_registrar')||hasRole('librarian'))&&n==='home')setTimeout(function(){loadRequestNotifications('rqOfficialNotifications')},150);if(hasRole('student')&&n==='requests')setTimeout(function(){loadRequestNotifications('rqStudentNotifications')},150);if(hasStageRole()&&n==='home')setTimeout(loadStageInbox,150);if(hasRole('dean')&&n==='home')setTimeout(loadDeanInbox,150);if(hasRole('bursar')&&n==='bursar'){setTimeout(loadFeeRows,150);setTimeout(loadBursarRequests,180)}
  return r;
 };
 window.tab._m3=1;
}
function wrapInit3(){
 var i0=window.init;if(typeof i0!=='function'||i0._m3)return;
 window.init=async function(){
  var r=await i0.apply(this,arguments);
  try{buildStudent();buildAdmin();ensureGeneralNotificationHost();loadGeneralNotifications();setInterval(function(){if(($('t-home')&&$('t-home').style.display!=='none')||($('t-requests')&&$('t-requests').style.display!=='none'))loadGeneralNotifications()},45000);if(hasRole('student'))loadRequestNotifications('rqStudentNotifications');if(hasRole('dean')||hasRole('bursar')||hasRole('academic_registrar')||hasRole('hod')||hasRole('admissions_officer')||hasRole('faculty_registrar')||hasRole('librarian')){loadRequestNotifications('rqOfficialNotifications');setInterval(function(){if($('t-home')&&$('t-home').style.display!=='none')loadRequestNotifications('rqOfficialNotifications')},45000)}if(hasRole('student'))setInterval(function(){if($('t-requests')&&$('t-requests').style.display!=='none')loadRequestNotifications('rqStudentNotifications')},45000);if(hasStageRole()){loadStageInbox();setInterval(function(){if($('t-home')&&$('t-home').style.display!=='none')loadStageInbox()},45000)}if(hasRole('dean')){loadDeanInbox();setInterval(function(){if($('t-home')&&$('t-home').style.display!=='none')loadDeanInbox()},45000)}if(hasRole('bursar')){loadFeeRows();loadBursarRequests();setInterval(function(){if($('t-bursar')&&$('t-bursar').style.display!=='none')loadBursarRequests()},60000)}}catch(e){console.error('ext3 init',e)}
  return r;
 };
 window.init._m3=1;
}
function start(){wrapTab3();wrapInit3()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
