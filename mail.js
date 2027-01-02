(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role=u=>String(u&&u.role||'').toLowerCase();
const groups=u=>String(u&&u.course_group||'').split(',').map(x=>x.trim()).filter(Boolean);
window.loadMclassMail=async function(){
 const host=$('mailContent');if(!host)return;
 if(!cur){host.innerHTML='<p>Please sign in to use Official Mail.</p>';return}
 host.innerHTML='<p>Loading secure mail…</p>';
 const me=cur,isStudent=(typeof mclassHasRole==='function'?mclassHasRole('student'):role(me)==='student');
 const [{data:inbox,error:ie},{data:sent,error:se},{data:directory,error:de}]=await Promise.all([
  sup.from('mail_recipients').select('id,read_at,message_id,recipient_type,mail_messages(id,sender_user_id,sender_name,sender_role,sender_reg_no,sender_year_of_study,sender_semester,subject,body,document_type,created_at,mail_type,thread_id)').eq('recipient_user_id',me.id).order('id',{ascending:false}).limit(100),
  sup.from('mail_messages').select('id,sender_user_id,sender_name,sender_role,sender_reg_no,sender_year_of_study,sender_semester,subject,body,document_type,created_at,mail_type,thread_id').eq('sender_user_id',me.id).order('created_at',{ascending:false}).limit(100),
  sup.from('users').select('id,reg_no,name,role,course_group,year_of_study,semester').limit(3000)
 ]);
 if(ie||se||de){host.innerHTML='<p class="warn">Official Mail could not load: '+esc((ie||se||de).message)+'</p>';return}
 const all=directory||[],myGroups=groups(me);\n const {data:leaderFlag,error:leaderCheckError}=await sup.rpc('mclass_is_active_student_leader');\n const isStudentLeader=!leaderCheckError&&leaderFlag===true;
 const staff=['admin','vc','chancellor','lecturer','bursar','academic_registrar','faculty_registrar','admissions_officer','dean','dean_of_students','hod','librarian','internal_auditor','padmin','programme_admin','program_admin'];
 const candidates=all.filter(u=>{
  if(String(u.id)===String(me.id))return false;
  if(!isStudent)return true;
  if(role(u)==='student')return isStudentLeader;
  return ['admin','vc','chancellor'].includes(role(u))||staff.includes(role(u))&&groups(u).some(g=>myGroups.includes(g));
 });
 const directoryOptions=candidates.map(u=>'<option value="'+esc(u.reg_no||'')+'">'+esc(u.name)+' — '+esc(u.role)+' — '+esc(u.reg_no||'')+'</option>').join('');
 const itemHtml=(m,kind,recipientRow)=>'<article class="module-item" style="margin:10px 0"><b>'+esc(m.subject)+'</b><div style="font-size:12px;color:#64748b">'+(kind==='inbox'?'From: ':'To self · ')+esc(m.sender_name)+' ('+esc(m.sender_role)+') · '+esc(m.created_at)+'</div>'+(m.sender_reg_no?'<div style="font-size:12px"><b>Student registration number:</b> '+esc(m.sender_reg_no)+'</div>':'')+(m.sender_year_of_study||m.sender_semester?'<div style="font-size:12px"><b>Year/Semester:</b> Year '+esc(m.sender_year_of_study||'Not set')+', Semester '+esc(m.sender_semester||'Not set')+'</div>':'')+'<p style="white-space:pre-wrap">'+esc(m.body)+'</p>'+(recipientRow&&!recipientRow.read_at?'<button class="btn btn-blue" data-read="'+esc(recipientRow.id)+'">Mark read</button> ':'')+'<button class="btn btn-blue" data-reply="'+esc(m.id)+'" data-subject="'+esc(m.subject)+'">Reply privately</button></article>';
 host.innerHTML='<section class="card"><h4>Compose official mail</h4><p>Individual mail is private to the sender and chosen recipient. Group mail goes only to registered students in the selected course group, year and semester. Student registration numbers are attached automatically from the signed-in student profile.</p><label>Mail type</label><select id="omType" style="width:100%;padding:10px"><option value="individual">Individual mail (private)</option><option value="group">Group mail</option></select><label>Recipient registration number / official ID</label><input id="omRecipient" list="omDirectory" placeholder="Enter one recipient registration number or official ID" style="width:100%;padding:10px"><label>Course group (group mail only)</label><input id="omGroup" type="text" placeholder="Type exact course group, e.g. GBE-DAY" style="width:100%;padding:10px"><label>Year of study</label><input id="omYear" type="number" min="1" step="1" placeholder="Type year, e.g. 1" style="width:100%;padding:10px"><label>Semester</label><input id="omSemester" type="number" min="1" step="1" placeholder="Type semester, e.g. 2" style="width:100%;padding:10px"><datalist id="omDirectory">'+directoryOptions+'</datalist><label>Subject</label><input id="omSubject" style="width:100%;padding:10px" placeholder="Subject"><label>Message</label><textarea id="omBody" style="width:100%;min-height:140px;padding:10px" placeholder="Write your message"></textarea><button id="omSend" class="btn btn-blue">Send mail</button><p id="omStatus"></p></section><section class="card"><h4>Inbox</h4>'+((inbox||[]).length?inbox.map(r=>r.mail_messages?itemHtml(r.mail_messages,'inbox',r):'').join(''):'<p>No incoming mail.</p>')+'</section><section class="card"><h4>Sent mail</h4>'+((sent||[]).length?sent.map(m=>itemHtml(m,'sent',null)).join(''):'<p>No sent mail.</p>')+'</section><section class="card" id="omReplyPanel" style="display:none"><h4>Reply to conversation</h4><textarea id="omReplyBody" style="width:100%;min-height:120px;padding:10px" placeholder="Write your reply"></textarea><button class="btn btn-blue" id="omReplySend">Send private reply</button><button class="btn" id="omReplyCancel">Cancel</button><p id="omReplyStatus"></p></section>';
 $('omType').onchange=()=>{const g=$('omType').value==='group';['omGroup','omYear','omSemester'].forEach(id=>$(id).disabled=!g);$('omRecipient').disabled=g};
 $('omType').dispatchEvent(new Event('change'));
 $('omSend').onclick=async()=>{
  const type=$('omType').value,subject=$('omSubject').value.trim(),body=$('omBody').value.trim(),status=$('omStatus');
  if(!subject||!body){status.textContent='Enter a subject and message.';return}
  let ids=[];
  if(type==='individual'){
   const key=$('omRecipient').value.trim().toLowerCase(),u=candidates.find(x=>String(x.reg_no||'').toLowerCase()===key);
   if(!u){status.textContent='Select a valid recipient from the directory.';return}
   ids=[u.id];
  }else{
   const group=$('omGroup').value.trim(),year=$('omYear').value.trim(),semester=$('omSemester').value.trim();
   if(!group||!year||!semester){status.textContent='Type the course group, year of study and semester.';return}
   if(!/^[1-9][0-9]*$/.test(year)||!/^[1-9][0-9]*$/.test(semester)){status.textContent='Year and semester must be positive whole numbers.';return}
   if(isStudent){status.textContent='Students cannot send group mail; use an individual message to an authorised official.';return}
   ids=all.filter(u=>role(u)==='student'&&groups(u).some(g=>g.toLowerCase()===group.toLowerCase())&&String(Number(u.year_of_study)||0)===year&&String(Number(u.semester)||0)===semester).map(u=>u.id);
   if(!ids.length){status.textContent='No registered students are currently assigned to that exact group, year and semester.';return}
  }
  $('omSend').disabled=true;status.textContent='Sending…';
  const {data,error}=await sup.rpc('mclass_mail_send',{p_subject:subject,p_body:body,p_recipient_user_ids:ids,p_mail_type:type,p_reply_to:null});
  $('omSend').disabled=false;
  if(error){status.textContent='Not sent: '+error.message;return}
  status.textContent='Mail sent successfully.';window.loadMclassMail();
 };
 let replyId=null,replySubject='';
 host.querySelectorAll('[data-reply]').forEach(b=>b.onclick=()=>{replyId=b.dataset.reply;replySubject=b.dataset.subject||'Official mail';$('omReplyPanel').style.display='block';$('omReplyBody').focus();$('omReplyPanel').scrollIntoView({behavior:'smooth',block:'center'})});
 $('omReplyCancel').onclick=()=>{$('omReplyPanel').style.display='none';replyId=null};
 $('omReplySend').onclick=async()=>{const body=$('omReplyBody').value.trim();if(!replyId||!body)return;const b=$('omReplySend');b.disabled=true;$('omReplyStatus').textContent='Sending reply…';const {error}=await sup.rpc('mclass_mail_send',{p_subject:'Re: '+replySubject,p_body:body,p_recipient_user_ids:[],p_mail_type:'individual',p_reply_to:replyId});b.disabled=false;if(error){$('omReplyStatus').textContent='Reply not sent: '+error.message;return}$('omReplyStatus').textContent='Reply sent privately to the conversation participants.';window.loadMclassMail()};
 host.querySelectorAll('[data-read]').forEach(b=>b.onclick=async()=>{const {error}=await sup.from('mail_recipients').update({read_at:new Date().toISOString()}).eq('id',b.dataset.read);if(error)alert(error.message);else window.loadMclassMail()});
};
})();