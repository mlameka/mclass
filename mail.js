(function(){
'use strict';
var $=id=>document.getElementById(id);
var esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
var groupsOf=u=>String(u&&u.course_group||'').split(',').map(x=>x.trim()).filter(Boolean);
var roleOf=u=>String(u&&u.role||'').trim().toLowerCase();
window.loadMclassMail=async function(){
 var host=$('mailContent');if(!host)return;if(typeof cur==='undefined'||!cur){host.innerHTML='<div class="warn">Please sign in to MCLASS before opening Official Mail.</div>';return;}
 host.innerHTML='<p>Loading official messages and recipient directory…</p>';
 var me=cur,myRole=roleOf(me),myGroups=groupsOf(me);
 var {data:inbox,error}=await sup.from('mail_recipients').select('id,read_at,message_id,recipient_type,mail_messages(id,sender_name,sender_role,subject,body,document_type,created_at)').eq('recipient_user_id',me.id).order('id',{ascending:false}).limit(100);
 if(error){host.innerHTML='<div class="warn">Mail setup is not ready or access was denied: '+esc(error.message)+'. Run the updated vc_mail_setup.sql in Supabase.</div>';return}
 var {data:sent,error:se}=await sup.from('mail_messages').select('id,sender_name,sender_role,subject,body,document_type,created_at').eq('sender_user_id',me.id).order('created_at',{ascending:false}).limit(100);
 if(se){host.innerHTML='<div class="warn">Could not load sent messages: '+esc(se.message)+'</div>';return}
 var {data:directory,error:de}=await sup.from('users').select('id,reg_no,reg_no_lower,name,role,course_group').limit(2000);
 if(de){host.innerHTML='<div class="warn">Could not load the MCLASS recipient directory: '+esc(de.message)+'</div>';return}
 var {data:winnerRows,error:we}=await sup.from('election_winners').select('winner_candidate_id').eq('result_status','winner').eq('leader_active',true);
 if(we){host.innerHTML='<div class="warn">Could not verify elected student leaders: '+esc(we.message)+'</div>';return}
 var winnerCandidateIds=(winnerRows||[]).map(w=>w.winner_candidate_id).filter(Boolean),leaderIds=new Set();
 if(winnerCandidateIds.length){var {data:leaderCandidates,error:le}=await sup.from('election_candidates').select('id,candidate_user_id').in('id',winnerCandidateIds);if(le){host.innerHTML='<div class="warn">Could not load elected leader accounts: '+esc(le.message)+'</div>';return}(leaderCandidates||[]).forEach(c=>{if(c.candidate_user_id)leaderIds.add(String(c.candidate_user_id))})}
 var all=directory||[],isStudent=myRole==='student',isLeader=leaderIds.has(String(me.id)),staffRoles=['admin','vc','lecturer','padmin','programme_admin','programme admin','program_admin','program admin','bursar'];
 var permitted=all.filter(u=>{
   var r=roleOf(u),ug=groupsOf(u),elected=leaderIds.has(String(u.id));
   if(isStudent){if(r==='student')return elected;if(r==='admin'||r==='vc')return true;return staffRoles.includes(r)&&ug.some(g=>myGroups.includes(g))}
   return r!=='student'||elected;
 });
 var groupCodes=[...new Set(all.flatMap(groupsOf))].sort((a,b)=>a.localeCompare(b));
 var options=permitted.map(u=>({id:String(u.reg_no||'').trim(),name:String(u.name||''),role:roleOf(u),elected:leaderIds.has(String(u.id))})).filter(x=>x.id);
 var directoryHtml=options.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.role.toUpperCase())+(x.elected?' · ELECTED LEADER':'')+'</option>').join('');
 var groupHtml=(isStudent&&!isLeader)?'':groupCodes.map(g=>'<option value="'+esc(g)+'">Student group · '+esc(g)+'</option>').join('');
 host.innerHTML='<div class="card"><h4>Compose communication</h4><p style="font-size:12px;color:#475569;margin:5px 0 10px">Choose recipient IDs from the MCLASS Directory. Elected student leaders are listed for everyone. Only elected leaders and staff can send to student groups; ordinary students can contact leaders, VC, Main Admin and staff assigned to their group.</p><datalist id="mailDirectory">'+directoryHtml+groupHtml+'</datalist><label>Document type</label><select id="mailType" style="width:100%;padding:10px;margin:5px 0"><option value="email">Email</option><option value="memorandum">Memorandum</option></select><label>To</label><input id="mailTo" list="mailDirectory" placeholder="Enter recipient ID; separate multiple IDs with commas" style="width:100%;padding:10px;margin:5px 0"><label>CC</label><input id="mailCc" list="mailDirectory" placeholder="Optional copied recipient IDs" style="width:100%;padding:10px;margin:5px 0"><label>BCC</label><input id="mailBcc" list="mailDirectory" placeholder="Optional blind-copied recipient IDs" style="width:100%;padding:10px;margin:5px 0"><div style="font-size:11px;color:#64748b;margin:2px 0 8px">'+(isStudent?(isLeader?'As an elected student leader, you can send to any student group.':'Your directory includes elected student leaders, central administration and staff responsible for your group.'):'Elected leaders and staff can address student group IDs; each group message is delivered to its registered students.')+'</div><label>Subject</label><input id="mailSubject" placeholder="Enter subject" style="width:100%;padding:10px;margin:5px 0"><div id="memoMeta" style="display:none;font-size:13px;margin:8px 0">MEMORANDUM<br>From: '+esc(me.name||me.reg_no)+'<br>Date: '+esc(new Date().toLocaleDateString())+'</div><label>Message</label><textarea id="mailBody" placeholder="Write your email…" style="width:100%;min-height:170px;padding:10px;margin:5px 0"></textarea><button class="btn btn-blue" id="mailSend">Send</button><p id="mailStatus"></p></div>'+
 '<div class="card"><h4>Inbox</h4>'+((inbox||[]).length?(inbox||[]).map(x=>{var m=x.mail_messages||{};return '<div class="module-item"><b>'+esc(m.document_type==='memorandum'?'MEMORANDUM: ':'')+esc(m.subject||'(No subject)')+'</b> '+(x.read_at?'':'<span class="group-pill">NEW</span>')+'<div style="font-size:12px;margin:5px 0">From: '+esc(m.sender_name)+' ('+esc(m.sender_role)+') · '+esc(m.created_at||'')+'</div><p style="font-size:12px">Recipient type: '+esc((x.recipient_type||'to').toUpperCase())+'</p><p style="white-space:pre-wrap">'+esc(m.body)+'</p>'+(x.read_at?'':'<button class="btn btn-blue" data-read="'+esc(x.id)+'">Mark as read</button>')+'</div>'}).join(''):'<p>No messages addressed to this account.</p>')+'</div>'+
 '<div class="card"><h4>Sent mail</h4>'+((sent||[]).length?(sent||[]).map(m=>'<div class="module-item"><b>'+esc(m.document_type==='memorandum'?'MEMORANDUM: ':'')+esc(m.subject)+'</b><div style="font-size:12px">'+esc(m.created_at)+'</div><p style="white-space:pre-wrap">'+esc(m.body)+'</p></div>').join(''):'<p>No sent messages.</p>')+'</div>';
 $('mailType').onchange=()=>{$('memoMeta').style.display=$('mailType').value==='memorandum'?'block':'none';$('mailBody').placeholder=$('mailType').value==='memorandum'?'Write the memorandum…':'Write your email…'};
 host.querySelectorAll('[data-read]').forEach(b=>b.onclick=async()=>{var {error}=await sup.from('mail_recipients').update({read_at:new Date().toISOString()}).eq('id',b.dataset.read);if(error)alert('Could not update: '+error.message);else window.loadMclassMail()});
 $('mailSend').onclick=async()=>{
  var send=$('mailSend'),type=$('mailType').value,subject=$('mailSubject').value.trim(),body=$('mailBody').value.trim(),status=$('mailStatus');
  var entries=[['to',$('mailTo').value],['cc',$('mailCc').value],['bcc',$('mailBcc').value]].flatMap(([kind,v])=>v.split(',').map(x=>x.trim()).filter(Boolean).map(login=>({login,kind})));
  if(!entries.some(x=>x.kind==='to')||!subject||!body){alert('Enter at least one To recipient, a subject and a message.');return}
  send.disabled=true;status.textContent='Sending…';
  try{
   var expanded=[];
   entries.forEach(e=>{
     var key=e.login.toLowerCase(),group=groupCodes.find(g=>g.toLowerCase()===key);
     if(group){
       if(isStudent&&!isLeader)throw new Error('Only officially elected student leaders can send messages to student groups.');
       all.filter(u=>roleOf(u)==='student'&&groupsOf(u).some(g=>g.toLowerCase()===key)).forEach(u=>expanded.push({user:u,kind:e.kind}));
     }else{
       var u=permitted.find(x=>String(x.reg_no_lower||x.reg_no||'').toLowerCase()===key);
       if(!u)throw new Error('Recipient is not available in your MCLASS directory: '+e.login);
       if(isStudent&&roleOf(u)==='student'&&!leaderIds.has(String(u.id)))throw new Error('Students can message only officially elected student leaders, not other students.');
       expanded.push({user:u,kind:e.kind});
     }
   });
   var unique=new Map();
   expanded.forEach(x=>{var k=x.user.id,old=unique.get(k);if(!old||x.kind==='to')unique.set(k,x)});
   var recipients=[...unique.values()];
   if(!recipients.length)throw new Error('The selected group has no registered student recipients.');
   var {data:msg,error:meErr}=await sup.from('mail_messages').insert([{sender_user_id:me.id,sender_name:me.name||me.reg_no,sender_role:String(me.role).toUpperCase(),subject,body,document_type:type}]).select('id').single();
   if(meErr)throw meErr;
   var rows=recipients.map(x=>({message_id:msg.id,recipient_user_id:x.user.id,recipient_type:x.kind}));
   var {error:re}=await sup.from('mail_recipients').insert(rows);if(re){await sup.from('mail_messages').delete().eq('id',msg.id);throw re}
   alert((type==='memorandum'?'Memorandum':'Email')+' sent to '+recipients.length+' recipient(s).');window.loadMclassMail();
  }catch(e){status.textContent='Not sent: '+e.message;send.disabled=false}
 };
};
})();