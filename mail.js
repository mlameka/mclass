(function(){
'use strict';
var $=id=>document.getElementById(id);
var esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.loadMclassMail=async function(){
 var host=$('mailContent');if(!host||!window.cur)return;
 host.innerHTML='<p>Loading official messages…</p>';
 var me=cur;
 var {data:inbox,error}=await sup.from('mail_recipients').select('id,read_at,message_id,recipient_type,mail_messages(id,sender_name,sender_role,subject,body,document_type,created_at)').eq('recipient_user_id',me.id).order('id',{ascending:false}).limit(100);
 if(error){host.innerHTML='<div class="warn">Mail setup is not ready or access was denied: '+esc(error.message)+'. Run the updated vc_mail_setup.sql in Supabase.</div>';return}
 var {data:sent,error:se}=await sup.from('mail_messages').select('id,sender_name,sender_role,subject,body,document_type,created_at').eq('sender_user_id',me.id).order('created_at',{ascending:false}).limit(100);
 if(se){host.innerHTML='<div class="warn">Could not load sent messages: '+esc(se.message)+'</div>';return}
 host.innerHTML='<div class="card"><h4>Compose communication</h4><label>Document type</label><select id="mailType" style="width:100%;padding:10px;margin:5px 0"><option value="email">Email</option><option value="memorandum">Memorandum</option></select><label>To</label><input id="mailTo" placeholder="MCLASS login IDs / registration numbers, comma separated" style="width:100%;padding:10px;margin:5px 0"><label>CC</label><input id="mailCc" placeholder="Optional copied recipients" style="width:100%;padding:10px;margin:5px 0"><label>BCC</label><input id="mailBcc" placeholder="Optional blind-copied recipients" style="width:100%;padding:10px;margin:5px 0"><label>Subject</label><input id="mailSubject" placeholder="Enter subject" style="width:100%;padding:10px;margin:5px 0"><div id="memoMeta" style="display:none;font-size:13px;margin:8px 0">MEMORANDUM<br>From: '+esc(me.name||me.reg_no)+'<br>Date: '+esc(new Date().toLocaleDateString())+'</div><label>Message</label><textarea id="mailBody" placeholder="Write your email…" style="width:100%;min-height:170px;padding:10px;margin:5px 0"></textarea><button class="btn btn-blue" id="mailSend">Send</button><p id="mailStatus"></p></div>'+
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
   var ids=[...new Set(entries.map(x=>x.login.toLowerCase()))];
   var {data:users,error:ue}=await sup.from('users').select('id,reg_no,reg_no_lower').in('reg_no_lower',ids);
   if(ue)throw ue;
   var found=users||[],missing=ids.filter(x=>!found.some(u=>String(u.reg_no_lower||u.reg_no||'').toLowerCase()===x));
   if(missing.length)throw new Error('Unknown recipient IDs: '+missing.join(', '));
   var kinds={};entries.forEach(x=>{var k=x.login.toLowerCase();if(!kinds[k]||x.kind==='to')kinds[k]=x.kind});
   var {data:msg,error:meErr}=await sup.from('mail_messages').insert([{sender_user_id:me.id,sender_name:me.name||me.reg_no,sender_role:String(me.role).toUpperCase(),subject,body,document_type:type}]).select('id').single();
   if(meErr)throw meErr;
   var rows=found.map(u=>({message_id:msg.id,recipient_user_id:u.id,recipient_type:kinds[String(u.reg_no_lower||u.reg_no||'').toLowerCase()]||'to'}));
   var {error:re}=await sup.from('mail_recipients').insert(rows);if(re){await sup.from('mail_messages').delete().eq('id',msg.id);throw re}
   alert((type==='memorandum'?'Memorandum':'Email')+' sent to '+found.length+' recipient(s).');window.loadMclassMail();
  }catch(e){status.textContent='Not sent: '+e.message;send.disabled=false}
 };
};
})();