(function(){
'use strict';
var $=id=>document.getElementById(id);
var esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.loadMclassMail=async function(){
 var host=$('mailContent');if(!host||!window.cur)return;
 host.innerHTML='<p>Loading official messages…</p>';
 var me=cur;
 var {data:inbox,error}=await sup.from('mail_recipients').select('id,read_at,message_id,mail_messages(id,sender_name,sender_role,subject,body,created_at)').eq('recipient_user_id',me.id).order('id',{ascending:false}).limit(100);
 if(error){host.innerHTML='<div class="warn">Mail setup is not ready or access was denied: '+esc(error.message)+'. Run vc_mail_setup.sql in Supabase first.</div>';return}
 var {data:sent}=await sup.from('mail_messages').select('id,sender_name,sender_role,subject,body,created_at').eq('sender_user_id',me.id).order('created_at',{ascending:false}).limit(100);
 var canSend=true; // every signed-in MCLASS account may send official mail
 host.innerHTML=(canSend?'<div class="card"><h4>Compose official mail</h4><p style="font-size:12px;margin:5px 0">Enter exact MCLASS login IDs or registration numbers, separated by commas. Only those recipients can open this message.</p><input id="mailTo" placeholder="Recipient IDs, e.g. 230001, 230002" style="width:100%;padding:10px;margin:5px 0"><input id="mailSubject" placeholder="Subject / module" style="width:100%;padding:10px;margin:5px 0"><textarea id="mailBody" placeholder="Write official message…" style="width:100%;min-height:130px;padding:10px;margin:5px 0"></textarea><button class="btn btn-blue" id="mailSend">Send private official mail</button><p id="mailStatus"></p></div>':'')+
 '<div class="card"><h4>Inbox</h4>'+((inbox||[]).length?(inbox||[]).map(x=>{var m=x.mail_messages||{};return '<div class="module-item"><b>'+esc(m.subject||'(No subject)')+'</b> '+(x.read_at?'':'<span class="group-pill">NEW</span>')+'<div style="font-size:12px;margin:5px 0">From: '+esc(m.sender_name)+' ('+esc(m.sender_role)+') · '+esc(m.created_at||'')+'</div><p style="white-space:pre-wrap">'+esc(m.body)+'</p>'+(x.read_at?'':'<button class="btn btn-blue" data-read="'+esc(x.id)+'">Mark as read</button>')+'</div>'}).join(''):'<p>No messages addressed to this account.</p>')+'</div>'+
 '<div class="card"><h4>Sent mail</h4>'+((sent||[]).length?(sent||[]).map(m=>'<div class="module-item"><b>'+esc(m.subject)+'</b><div style="font-size:12px">'+esc(m.created_at)+'</div><p style="white-space:pre-wrap">'+esc(m.body)+'</p></div>').join(''):'<p>No sent messages.</p>')+'</div>';
 host.querySelectorAll('[data-read]').forEach(b=>b.onclick=async()=>{var {error}=await sup.from('mail_recipients').update({read_at:new Date().toISOString()}).eq('id',b.dataset.read);if(error)alert('Could not update: '+error.message);else window.loadMclassMail()});
 var send=$('mailSend');if(send)send.onclick=async()=>{
  var ids=$('mailTo').value.split(',').map(x=>x.trim()).filter(Boolean),subject=$('mailSubject').value.trim(),body=$('mailBody').value.trim(),status=$('mailStatus');
  if(!ids.length||!subject||!body){alert('Enter recipients, subject and message.');return}
  send.disabled=true;status.textContent='Sending…';
  try{
   var {data:users,error:ue}=await sup.from('users').select('id,reg_no').in('reg_no_lower',ids.map(x=>x.toLowerCase()));
   if(ue)throw ue;
   var found=users||[],missing=ids.filter(x=>!found.some(u=>String(u.reg_no).toLowerCase()===x.toLowerCase()));
   if(missing.length)throw new Error('Unknown recipient IDs: '+missing.join(', '));
   var {data:msg,error:msgErr}=await sup.from('mail_messages').insert([{sender_user_id:me.id,sender_name:me.name||me.reg_no,sender_role:String(me.role).toUpperCase(),subject,body}]).select('id').single();
   if(msgErr)throw msgErr;
   var rows=found.map(u=>({message_id:msg.id,recipient_user_id:u.id}));
   var {error:re}=await sup.from('mail_recipients').insert(rows);if(re){await sup.from('mail_messages').delete().eq('id',msg.id);throw re}
   alert('Official mail sent to '+found.length+' recipient(s).');window.loadMclassMail();
  }catch(e){status.textContent='Not sent: '+e.message;send.disabled=false}
 };
};
})();