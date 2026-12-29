/* MClass Package 4: programme admin role, blocks, modules, timetable, student placement */
(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function role(){return (typeof cur!=='undefined'&&cur)?cur.role:null}
var MON=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'],DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
function blockLabel(b){var a=new Date(b.start_date+'T00:00:00'),z=new Date(b.end_date+'T00:00:00');return String(b.name||'BLOCK').toUpperCase()+' ('+a.getDate()+' '+MON[a.getMonth()]+' - '+z.getDate()+' '+MON[z.getMonth()]+' '+z.getFullYear()+')'}
function place(g,y,s){return (g||'')+' '+(y||'?')+'.'+(s||'?')}
function today(){return new Date().toISOString().slice(0,10)}
async function fn(name,body){
 try{var r=await sup.functions.invoke(name,{body:body});if(r.error)return{ok:false,message:r.error.message||'Request failed'};var d=r.data||{};return d.ok===false?{ok:false,message:d.message||d.error||'Failed'}:{ok:true,data:d}}catch(e){return{ok:false,message:String(e.message||e)}}
}
var BL=[],MODS=[],PL={};
function sec(id,html){var d=document.createElement('div');d.id=id;d.className='card';d.style.display='none';d.innerHTML=html;document.querySelector('.content').appendChild(d);return d}

/* ---------- admin: register programme admin ---------- */
async function buildAdminReg(){
 var t=$('t-students');if(!t||$('paReg')||role()!=='admin')return;
 var g=await sup.from('course_groups').select('name').order('name');
 var groups=(g.data||[]).map(function(x){return x.name});
 var d=document.createElement('div');d.id='paRegBox';d.style.cssText='border-left:4px solid #a78bfa;padding:6px 10px;margin:10px 0';
 d.innerHTML='<h4>&#128188; Register PROGRAMME ADMIN</h4>'+
  '<input id="paName" placeholder="Full Name">'+
  '<input id="paReg" placeholder="Staff ID">'+
  '<div style="position:relative;max-width:340px">'+
   '<input id="paGrp" autocomplete="off" placeholder="Write or choose group (for example GBE)">'+
   '<div id="paGrpDrop" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:999;max-height:180px;overflow-y:auto;background:#0f172a;border:1px solid rgba(255,255,255,.35);border-radius:8px"></div>'+
  '</div>'+
  '<input id="paPw" placeholder="Password" type="password">'+
  '<input id="paEm" placeholder="Email">'+
  '<button class="btn btn-green" id="paBtn">Register Programme Admin</button>'+
  '<div id="paMsg"></div>';
 var h=t.querySelector('h3');h.parentNode.insertBefore(d,h.nextSibling);

 var inp=$('paGrp'),drop=$('paGrpDrop');
 function renderDrop(){
  var q=inp.value.trim().toLowerCase();
  var list=groups.filter(function(name){return !q||name.toLowerCase().indexOf(q)!==-1});
  if(!list.length){drop.style.display='none';return}
  drop.innerHTML=list.map(function(name){
   return '<div class="pa-opt" data-v="'+esc(name)+'" style="padding:8px 10px;cursor:pointer;font-size:12px;color:#fff;border-bottom:1px solid rgba(255,255,255,.1)">'+esc(name)+'</div>';
  }).join('');
  drop.style.display='block';
 }
 inp.addEventListener('focus',renderDrop);
 inp.addEventListener('click',renderDrop);
 inp.addEventListener('input',renderDrop);
 drop.addEventListener('mousedown',function(e){
  var opt=e.target.closest('.pa-opt');
  if(opt){e.preventDefault();inp.value=opt.dataset.v;drop.style.display='none'}
 });
 document.addEventListener('click',function(e){
  if(!e.target.closest('#paGrp')&&!e.target.closest('#paGrpDrop'))drop.style.display='none';
 });

 $('paBtn').onclick=async function(){
  var b={action:'create_padmin',name:$('paName').value.trim(),reg_no:$('paReg').value.trim(),course_group:$('paGrp').value.trim(),password:$('paPw').value,email:$('paEm').value.trim()};
  if(!b.name||!b.reg_no||!b.course_group||b.password.length<4)return alert('Enter the name, staff ID, group and a password of at least 4 characters');
  var r=await fn('padmin-users',b);
  if(!r.ok)return alert('Could not register: '+r.message);
  if(groups.indexOf(b.course_group)===-1){groups.push(b.course_group);groups.sort()}
  $('paMsg').innerHTML='<div class="ok">Programme admin registered: '+esc(b.name)+' ('+esc(b.course_group)+')</div>';
  ['paName','paReg','paGrp','paPw','paEm'].forEach(function(i){$(i).value=''});try{loadAll()}catch(e){}
 };
}

/* ---------- programme admin shell ---------- */
function showCustom(n,btn,open){
 qa('.content > div').forEach(function(d){d.style.display='none'});$('t-'+n).style.display='block';
 qa('.sidebar button').forEach(function(b){b.classList.remove('active')});if($(btn))$(btn).classList.add('active');
 try{pauseMoris()}catch(e){}if(open)open();
}
function buildPadmin(){
 if(role()!=='padmin'||$('t-pah'))return;
 qa('.sidebar button').forEach(function(b){if(b.id!=='tset'&&!/doLogout/.test(b.getAttribute('onclick')||''))b.style.display='none'});
 var ref=$('tset');
 [['tpah','1. Home','pah'],['tpam','2. Modules','pam'],['tpaa','3. Attendance','paa'],['tpat','4. Timetable','pat']].forEach(function(x){var b=document.createElement('button');b.id=x[0];b.setAttribute('onclick',"tab('"+x[2]+"');closeMenu()");b.textContent=x[1];ref.parentNode.insertBefore(b,ref)});
 ref.textContent='5. Settings';
 sec('t-pah','<h3>1. Home</h3><div id="pahBody"></div>');
 sec('t-pam','<h3>2. Modules</h3><div id="pamBody"></div>');
 sec('t-paa','<h3>3. Attendance</h3><div id="paaBody"></div>');
 sec('t-pat','<h3>4. Timetable</h3><div id="patBody"></div>');
}
async function loadBlocks(){
 var g=cur.course_group;
 var b=await sup.from('blocks').select('*').eq('course_group',g).order('start_date');BL=b.data||[];
 var m=await sup.from('modules').select('*').eq('course_group',g);MODS=(m.data||[]).filter(function(x){return x.block_id});
}
function activeBlocks(){return BL.filter(function(b){return b.end_date>=today()})}

/* ----- home ----- */
async function openPaHome(){
 await loadBlocks();
 var s=await sup.rpc('padmin_list_students',{p_q:''});var st=s.data||[];
 var soon=activeBlocks().filter(function(b){return (new Date(b.end_date)-new Date())<14*864e5});
 $('pahBody').innerHTML='<div class="mc-cap" style="font-size:15px;margin:6px 0">PROGRAMME ADMIN - '+esc(cur.course_group||'')+'</div><div class="pa-stats"><div><b>'+st.length+'</b><span>STUDENTS</span></div><div><b>'+activeBlocks().length+'</b><span>ACTIVE BLOCKS</span></div><div><b>'+MODS.length+'</b><span>MODULES</span></div></div>'+
  (soon.length?'<div class="mc-cap wnc" style="margin-top:10px">BLOCKS ENDING SOON: '+soon.map(function(b){return esc(blockLabel(b))}).join(', ')+'. THEIR MODULES AND TIMETABLE DELETE AUTOMATICALLY WHEN THE BLOCK ENDS.</div>':'')+
  '<div style="margin-top:14px;font-size:13px;line-height:1.7">1. In <b>Modules</b>: add the programme details, the blocks and the modules with their notes.<br>2. In <b>Attendance</b>: search a student by registration number and set the year, semester and block.<br>3. In <b>Timetable</b>: choose a block and add the module, day and time.</div>';
}

/* ----- modules ----- */
async function openPaModules(){
 await loadBlocks();
 var inf=await sup.from('programme_info').select('*').eq('course_group',cur.course_group).order('year_of_entry',{ascending:false});
 var ab=activeBlocks();
 var h='<h4>PROGRAMME DETAILS</h4><div class="pa-row"><input id="piYear" type="number" placeholder="Year of entry e.g. 2026"><input id="piProg" placeholder="Programme name"><input id="piYrs" type="number" placeholder="Years of study"><input id="piCnt" type="number" placeholder="Number of modules"></div><button class="btn btn-green" id="piSave">SAVE PROGRAMME DETAILS</button>'+
  (inf.data||[]).map(function(x){return '<div class="module-item"><b>'+esc(x.course_group)+'</b> - YEAR OF ENTRY '+x.year_of_entry+' - '+esc(x.programme)+' - '+x.study_years+' YEARS - '+x.modules_count+' MODULES <button class="del" data-pi="'+esc(x.id)+'">DELETE</button></div>'}).join('')+
  '<h4 style="margin-top:20px">BLOCKS</h4><div class="pa-row"><select id="bkYear">'+[1,2,3,4,5,6].map(function(n){return '<option value="'+n+'">Year '+n+'</option>'}).join('')+'</select><select id="bkSem"><option value="1">Semester 1</option><option value="2">Semester 2</option></select><input id="bkName" placeholder="Block name e.g. BLOCK ONE"><div><label>Starts</label><input id="bkStart" type="date"></div><div><label>Ends (it deletes itself after this date)</label><input id="bkEnd" type="date"></div></div><button class="btn btn-green" id="bkAdd">ADD BLOCK</button>'+
  BL.map(function(b){return '<div class="module-item'+(b.end_date<today()?' pa-old':'')+'"><b>'+esc(place(b.course_group,b.year_of_study,b.semester))+'</b> - '+esc(blockLabel(b))+' <button class="del" data-bk="'+esc(b.id)+'">DELETE</button></div>'}).join('')+
  '<h4 style="margin-top:20px">ADD MODULE</h4><div class="pa-row"><select id="mdBlock">'+(ab.length?ab.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(place(b.course_group,b.year_of_study,b.semester)+' - '+blockLabel(b))+'</option>'}).join(''):'<option value="">Add a block first</option>')+'</select><input id="mdCode" placeholder="Module code"><input id="mdName" placeholder="Module name"><input id="mdCu" type="number" min="1" max="12" placeholder="Credit units"><input id="mdLec" placeholder="Lecturer (optional)"></div><button class="btn btn-green" id="mdAdd">ADD MODULE</button><div class="mc-cap" style="font-size:11px;margin-top:4px">YOU CAN ADD NOTES LATER, WHEN YOU ARE READY.</div>'+
  '<h4 style="margin-top:20px">MODULES BY BLOCK</h4><div id="mdList"></div>';
 $('pamBody').innerHTML=h;
 $('piSave').onclick=savePi;$('bkAdd').onclick=addBlock;$('mdAdd').onclick=addModule;
 qa('[data-pi]',$('pamBody')).forEach(function(b){b.onclick=async function(){if(!confirm('Delete these programme details?'))return;await sup.from('programme_info').delete().eq('id',b.dataset.pi);openPaModules()}});
 qa('[data-bk]',$('pamBody')).forEach(function(b){b.onclick=async function(){if(!confirm('Delete this block? Its modules and timetable are deleted too.'))return;await delBlock(b.dataset.bk);openPaModules()}});
 renderModList();
}
async function savePi(){
 var y=parseInt($('piYear').value),p=$('piProg').value.trim(),n=parseInt($('piYrs').value),c=parseInt($('piCnt').value);
 if(isNaN(y)||!p||isNaN(n)||isNaN(c))return alert('Fill in all the programme details');
 var ex=await sup.from('programme_info').select('id').eq('course_group',cur.course_group).eq('year_of_entry',y);
 var row={course_group:cur.course_group,year_of_entry:y,programme:p,study_years:n,modules_count:c};
 var r=(ex.data||[])[0]?await sup.from('programme_info').update(row).eq('id',ex.data[0].id):await sup.from('programme_info').insert([row]);
 if(r.error)return alert(r.error.message);alert('Saved');openPaModules();
}
async function addBlock(){
 var s=$('bkStart').value,e=$('bkEnd').value,nm=$('bkName').value.trim();
 if(!nm||!s||!e)return alert('Enter the block name and both dates');if(e<s)return alert('The end date must be after the start date');
 var r=await sup.from('blocks').insert([{course_group:cur.course_group,year_of_study:+$('bkYear').value,semester:+$('bkSem').value,name:nm,start_date:s,end_date:e}]);
 if(r.error)return alert(r.error.message);openPaModules();
}
async function delBlock(id){
 var ms=await sup.from('modules').select('id').eq('block_id',id);
 for(var i=0;i<(ms.data||[]).length;i++){await sup.from('module_files').delete().eq('module_id',ms.data[i].id)}
 await sup.from('modules').delete().eq('block_id',id);await sup.from('timetable').delete().eq('block_id',id);await sup.from('blocks').delete().eq('id',id);
}
async function addModule(){
 var bid=$('mdBlock').value,code=$('mdCode').value.trim(),name=$('mdName').value.trim(),cu=parseInt($('mdCu').value);
 if(!bid)return alert('Add a block first');if(!code||!name||isNaN(cu)||cu<1)return alert('Enter the module code, name and credit units');
 var b=BL.filter(function(x){return String(x.id)===bid})[0];
 var r=await sup.from('modules').insert([{code:code,title:name,name:name,credit_units:cu,lecturer:$('mdLec').value.trim()||null,course_group:cur.course_group,university:'Gulu',block_id:bid,year_of_study:b.year_of_study,semester:b.semester}]);
 if(r.error)return alert(r.error.message);openPaModules();
}
async function renderModList(){
 var box=$('mdList');if(!box)return;
 var files=MODS.length?await sup.from('module_files').select('*').in('module_id',MODS.map(function(m){return m.id})):{data:[]};
 var byMod={};(files.data||[]).forEach(function(f){(byMod[f.module_id]=byMod[f.module_id]||[]).push(f)});
 box.innerHTML=activeBlocks().map(function(b){
  var ms=MODS.filter(function(m){return String(m.block_id)===String(b.id)});
  return '<div class="pa-block"><div class="mc-group-title">'+esc(place(b.course_group,b.year_of_study,b.semester))+' - '+esc(blockLabel(b))+'</div>'+(ms.length?ms.map(function(m,i){
   return '<div class="module-item"><b>'+(i+1)+'. '+esc(m.code)+' - '+esc(m.name||m.title)+'</b> ('+(m.credit_units||3)+' CU)'+(m.lecturer?' - '+esc(m.lecturer):'')+
    '<div>'+((byMod[m.id]||[]).map(function(f){return '<div class="pa-file"><a href="'+esc(f.file_link)+'" target="_blank">'+esc(f.file_title||'Notes')+'</a> <button class="del" data-fd="'+esc(f.id)+'">X</button></div>'}).join('')||'<small>NO NOTES YET</small>')+'</div>'+
    '<div class="pa-up"><input placeholder="Note title" data-nt="'+esc(m.id)+'"><div class="file-box"><input type="file" data-nf="'+esc(m.id)+'"></div><button class="btn" data-up="'+esc(m.id)+'">UPLOAD NOTES</button> <button class="del" data-md="'+esc(m.id)+'">DELETE MODULE</button></div></div>'}).join(''):'<div class="mc-cap" style="font-size:12px">NO MODULES IN THIS BLOCK YET</div>')+'</div>';
 }).join('')||'<div class="mc-cap">NO ACTIVE BLOCKS</div>';
 qa('[data-up]',box).forEach(function(b){b.onclick=async function(){
  var id=b.dataset.up,fi=box.querySelector('[data-nf="'+id+'"]'),ti=box.querySelector('[data-nt="'+id+'"]').value.trim();
  if(!fi.files.length)return alert('Choose the notes file');var link=await upFile(fi);if(!link)return;
  var r=await sup.from('module_files').insert([{module_id:id,file_title:ti||fi.files[0].name,file_link:link,course_group:cur.course_group,university:'Gulu'}]);
  if(r.error)return alert(r.error.message);openPaModules()}});
 qa('[data-fd]',box).forEach(function(b){b.onclick=async function(){if(!confirm('Delete this file?'))return;await sup.from('module_files').delete().eq('id',b.dataset.fd);openPaModules()}});
 qa('[data-md]',box).forEach(function(b){b.onclick=async function(){if(!confirm('Delete this module and its notes?'))return;await sup.from('module_files').delete().eq('module_id',b.dataset.md);await sup.from('modules').delete().eq('id',b.dataset.md);openPaModules()}});
}

/* ----- timetable (programme admin) ----- */
async function openPaTimetable(){
 await loadBlocks();var ab=activeBlocks();
 $('patBody').innerHTML='<div class="pa-row"><select id="ttBlock">'+(ab.length?ab.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(place(b.course_group,b.year_of_study,b.semester)+' - '+blockLabel(b))+'</option>'}).join(''):'<option value="">Add a block first</option>')+'</select></div><div id="ttInfo" class="mc-cap" style="font-size:12px;margin:6px 0"></div>'+
  '<div class="pa-row"><select id="ttMod"></select><select id="ttDay">'+DAYS.map(function(d){return '<option>'+d+'</option>'}).join('')+'</select><input id="ttTime" placeholder="Time e.g. 08:00 - 10:00"><input id="ttRoom" placeholder="Room"></div><button class="btn btn-green" id="ttAdd">ADD TO TIMETABLE</button><h4 style="margin-top:18px">TIMETABLE OF THIS BLOCK</h4><div id="ttRows"></div>';
 $('ttBlock').onchange=ttFill;$('ttAdd').onclick=ttAdd;ttFill();
}
async function ttFill(){
 var bid=$('ttBlock').value,b=BL.filter(function(x){return String(x.id)===bid})[0];
 $('ttInfo').textContent=b?('GROUP '+b.course_group+' - YEAR '+b.year_of_study+' - SEMESTER '+b.semester+' - STUDENTS AND LECTURERS WILL SEE THIS AUTOMATICALLY'):'';
 $('ttMod').innerHTML=MODS.filter(function(m){return String(m.block_id)===bid}).map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.code+' '+(m.name||m.title))+'</option>'}).join('')||'<option value="">Add modules to this block first</option>';
 var r=bid?await sup.from('timetable').select('*').eq('block_id',bid):{data:[]};
 var rows=(r.data||[]).sort(function(a,b){return DAYS.indexOf(a.day)-DAYS.indexOf(b.day)||String(a.time).localeCompare(b.time)});
 $('ttRows').innerHTML=rows.map(function(x){return '<div class="module-item">'+esc(x.day)+' | '+esc(x.time)+' | '+esc(x.module)+' | '+esc(x.room||'')+' <button class="del" data-tt="'+esc(x.id)+'">DELETE</button></div>'}).join('')||'<div class="mc-cap" style="font-size:12px">NOTHING ADDED YET</div>';
 qa('[data-tt]',$('ttRows')).forEach(function(b){b.onclick=async function(){await sup.from('timetable').delete().eq('id',b.dataset.tt);ttFill()}});
}
async function ttAdd(){
 var bid=$('ttBlock').value,mid=$('ttMod').value,t=$('ttTime').value.trim();
 if(!bid||!mid)return alert('Choose a block and a module');if(!t)return alert('Enter the time');
 var b=BL.filter(function(x){return String(x.id)===bid})[0],m=MODS.filter(function(x){return String(x.id)===mid})[0];
 var r=await sup.from('timetable').insert([{day:$('ttDay').value,time:t,subject:m.name||m.title,module:m.code+' '+(m.name||m.title),room:$('ttRoom').value.trim(),course_group:cur.course_group,course:'',university:'Gulu',block_id:bid,year_of_study:b.year_of_study,semester:b.semester}]);
 if(r.error)return alert(r.error.message);$('ttTime').value='';ttFill();
}

/* ----- students: search and placement ----- */
async function openPaStudents(){
 await loadBlocks();
 $('paaBody').innerHTML='<div class="mc-cap" style="font-size:12px;margin-bottom:6px">SEARCH A STUDENT BY REGISTRATION NUMBER (OR NAME), THEN SET THE YEAR, SEMESTER AND BLOCK. FOR EXAMPLE GBE 1.1 MEANS GROUP GBE, YEAR 1, SEMESTER 1.</div><input id="paQ" class="mc-search" style="max-width:340px" placeholder="Registration number or name..."><select id="paF" style="max-width:200px"><option value="">All placements</option></select><div id="paRows"></div>';
 var tm;$('paQ').addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(loadStudents,300)});$('paF').addEventListener('change',loadStudents);loadStudents();
}
async function loadStudents(){
 var q=$('paQ').value.trim();var r=await sup.rpc('padmin_list_students',{p_q:q});var rows=r.data||[];
 var f=$('paF'),cur0=f.value,labs={};rows.forEach(function(x){labs[place(x.course_group||cur.course_group,x.year_of_study,x.semester)]=1});
 if(!q)f.innerHTML='<option value="">All placements</option>'+Object.keys(labs).sort().map(function(l){return '<option>'+esc(l)+'</option>'}).join('');f.value=cur0;
 var fl=f.value;if(fl)rows=rows.filter(function(x){return place(x.course_group||cur.course_group,x.year_of_study,x.semester)===fl});
 $('paRows').innerHTML=rows.map(function(x){
  var opts=BL.filter(function(b){return b.end_date>=today()&&(!x.year_of_study||b.year_of_study===x.year_of_study)&&(!x.semester||b.semester===x.semester)});
  return '<div class="module-item" data-reg="'+esc(x.reg_no)+'"><b>'+esc(x.reg_no)+'</b> - '+esc(x.name)+' <span class="group-pill">'+esc(place(x.course_group||cur.course_group,x.year_of_study,x.semester))+'</span>'+(x.course_group?'':' <small class="wnc">NOT IN A GROUP YET</small>')+
   '<div class="pa-row"><select class="py"><option value="">Year</option>'+[1,2,3,4,5,6].map(function(n){return '<option value="'+n+'"'+(x.year_of_study===n?' selected':'')+'>Year '+n+'</option>'}).join('')+'</select><select class="ps"><option value="">Semester</option><option value="1"'+(x.semester===1?' selected':'')+'>Semester 1</option><option value="2"'+(x.semester===2?' selected':'')+'>Semester 2</option></select><select class="pb"><option value="">Block</option>'+opts.map(function(b){return '<option value="'+esc(b.id)+'"'+(String(x.block_id)===String(b.id)?' selected':'')+'>'+esc(blockLabel(b))+'</option>'}).join('')+'</select><button class="btn btn-green pa-save">SAVE</button></div></div>'}).join('')||'<div class="mc-cap">NO STUDENTS FOUND</div>';
 qa('.pa-save',$('paRows')).forEach(function(b){b.onclick=async function(){
  var it=b.closest('.module-item'),y=parseInt(it.querySelector('.py').value),s=parseInt(it.querySelector('.ps').value),bl=it.querySelector('.pb').value;
  if(isNaN(y)||isNaN(s)||!bl)return alert('Choose the year, the semester and the block');
  var r=await sup.rpc('padmin_set_placement',{p_reg:it.dataset.reg,p_year:y,p_sem:s,p_block:bl});
  if(r.error)return alert(r.error.message);b.textContent='SAVED';setTimeout(function(){loadStudents()},700)}});
 qa('.py,.ps',$('paRows')).forEach(function(sel){sel.onchange=function(){var it=sel.closest('.module-item'),y=parseInt(it.querySelector('.py').value),s=parseInt(it.querySelector('.ps').value),pb=it.querySelector('.pb');
  pb.innerHTML='<option value="">Block</option>'+BL.filter(function(b){return b.end_date>=today()&&(isNaN(y)||b.year_of_study===y)&&(isNaN(s)||b.semester===s)}).map(function(b){return '<option value="'+esc(b.id)+'">'+esc(blockLabel(b))+'</option>'}).join('')}});
}

/* ----- settings: change a student's password ----- */
function padminSettings(){
 var t=$('t-settings');if(!t||$('paPwBox')||role()!=='padmin')return;
 var d=document.createElement('div');d.id='paPwBox';d.innerHTML='<h4>CHANGE A STUDENT'S PASSWORD</h4><input id="spReg" placeholder="Student registration number"><input id="spPw" type="password" placeholder="New password"><button class="btn btn-green" id="spBtn">Change Student Password</button>';
 var h=t.querySelector('h3');h.parentNode.insertBefore(d,h.nextSibling);
 $('spBtn').onclick=async function(){var reg=$('spReg').value.trim(),pw=$('spPw').value;if(!reg||pw.length<4)return alert('Enter the registration number and a password of at least 4 characters');
  var r=await fn('padmin-users',{action:'reset_student_password',reg_no:reg,new_password:pw});if(!r.ok)return alert('Could not change: '+r.message);alert('Password changed for '+reg);$('spReg').value='';$('spPw').value=''};
}

/* ---------- students: modules in blocks ---------- */
async function myPlacement(){
 var r=await sup.from('users').select('year_of_study,semester,block_id,course_group').eq('reg_no',cur.reg_no).limit(1);PL=(r.data&&r.data[0])||{};return PL;
}
async function renderStudentModules(){
 var t=$('t-modules');if(!t||role()!=='student')return;
 var box=$('smBox');if(!box){box=document.createElement('div');box.id='smBox';var h=t.querySelector('h3');h.parentNode.insertBefore(box,h.nextSibling);var ml=$('mlist');if(ml)ml.style.display='none'}
 var pl=await myPlacement(),g=cur.course_group;
 var inf=await sup.from('programme_info').select('*').eq('course_group',g).order('year_of_entry',{ascending:false}).limit(1);
 var pi=(inf.data||[])[0];
 var head=pi?'<div class="mc-cap" style="font-size:12px;margin-bottom:8px">GROUP '+esc(g)+' - PROGRAMME: '+esc(pi.programme)+' - YEAR OF ENTRY: '+pi.year_of_entry+' - YEARS OF STUDY: '+pi.study_years+' - MODULES IN THE PROGRAMME: '+pi.modules_count+'</div>':'';
 if(!pl.block_id&&!pl.year_of_study){box.innerHTML=head+'<div class="mc-cap wnc">YOUR PROGRAMME ADMIN HAS NOT PLACED YOU IN A YEAR, SEMESTER AND BLOCK YET.</div>';return}
 var bq=await sup.from('blocks').select('*').eq('course_group',g).order('start_date');
 var blocks=(bq.data||[]).filter(function(b){return b.end_date>=today()&&(!pl.year_of_study||b.year_of_study===pl.year_of_study)&&(!pl.semester||b.semester===pl.semester)});
 var mq=blocks.length?await sup.from('modules').select('*').in('block_id',blocks.map(function(b){return b.id})):{data:[]};
 var mods=mq.data||[];
 var sq=await sup.from('student_modules').select('module_id').eq('reg_no',cur.reg_no);var sel={};(sq.data||[]).forEach(function(x){sel[String(x.module_id)]=1});
 var fq=mods.length?await sup.from('module_files').select('*').in('module_id',mods.map(function(m){return m.id})):{data:[]};var files={};(fq.data||[]).forEach(function(f){(files[f.module_id]=files[f.module_id]||[]).push(f)});
 box.innerHTML=head+'<div class="mc-cap" style="font-size:12px;margin-bottom:8px">'+esc(place(g,pl.year_of_study,pl.semester))+'. TICK YOUR MODULES AND PRESS SAVE CHANGES. A MODULE IS INACTIVE UNTIL YOU SAVE IT.</div><div class="sm-cols">'+blocks.map(function(b){
  var ms=mods.filter(function(m){return String(m.block_id)===String(b.id)});
  return '<div class="sm-col"><div class="mc-group-title">'+esc(blockLabel(b))+'</div>'+(ms.map(function(m,i){var on=!!sel[String(m.id)];
   return '<div class="sm-mod'+(on?' on':'')+'"><label><input type="checkbox" data-m="'+esc(m.id)+'"'+(on?' checked':'')+'> <b>'+(i+1)+'. '+esc(m.code)+'</b> '+esc(m.name||m.title)+' ('+(m.credit_units||3)+' CU)</label>'+
    (on?((files[m.id]||[]).map(function(f){return '<div class="pa-file"><a href="'+esc(f.file_link)+'" target="_blank">'+esc(f.file_title||'Notes')+'</a></div>'}).join('')||'<small>NO NOTES YET</small>'):'<small class="wnc">INACTIVE</small>')+'</div>'}).join('')||'<div class="mc-cap" style="font-size:12px">NO MODULES YET</div>')+'</div>'}).join('')+'</div>'+
  (mods.length?'<button class="btn btn-green" id="smSave">SAVE CHANGES</button>':'');
 var sv=$('smSave');if(sv)sv.onclick=async function(){
  var now={};qa('[data-m]',box).forEach(function(c){if(c.checked)now[c.dataset.m]=1});
  var add=Object.keys(now).filter(function(k){return !sel[k]}),del=Object.keys(sel).filter(function(k){return !now[k]&&mods.some(function(m){return String(m.id)===k})});
  if(add.length){var r=await sup.from('student_modules').insert(add.map(function(k){return{reg_no:cur.reg_no,module_id:k}}));if(r.error)return alert(r.error.message)}
  for(var i=0;i<del.length;i++){await sup.from('student_modules').delete().eq('reg_no',cur.reg_no).eq('module_id',del[i])}
  alert('Saved');renderStudentModules()};
}

/* ---------- timetable for students and lecturers (block aware, read only) ---------- */
async function renderTimetable(){
 var box=$('tlist');if(!box||!cur)return;
 var r=await sup.from('timetable').select('*');var rows=[];try{rows=filterForView(r.data||[])||[]}catch(e){rows=r.data||[]}
 var live={};if(rows.some(function(x){return x.block_id})){var b=await sup.from('blocks').select('id,name,start_date,end_date');(b.data||[]).forEach(function(x){live[x.id]=x})}
 rows=rows.filter(function(x){if(!x.block_id)return true;var b=live[x.block_id];return b&&b.end_date>=today()});
 if(role()==='student'){var pl=await myPlacement();rows=rows.filter(function(x){return !x.block_id||String(x.block_id)===String(pl.block_id)})}
 rows.sort(function(a,b){return DAYS.indexOf(a.day)-DAYS.indexOf(b.day)||String(a.time).localeCompare(b.time)});
 box.innerHTML=rows.length?'<div class="tbl-scroll"><table data-mcs="1"><thead><tr><th>Day</th><th>Time</th><th>Module</th><th>Room</th><th>Block</th></tr></thead><tbody>'+rows.map(function(x){return '<tr><td>'+esc(x.day)+'</td><td>'+esc(x.time)+'</td><td>'+esc(x.module)+'</td><td>'+esc(x.room||'')+'</td><td>'+esc(x.block_id&&live[x.block_id]?live[x.block_id].name:'-')+'</td></tr>'}).join('')+'</tbody></table></div>':'<div class="mc-cap">NO TIMETABLE YET. YOUR PROGRAMME ADMIN ADDS IT.</div>';
}

/* ---------- wiring ---------- */
function wrapTab4(){
 var t0=window.tab;if(typeof t0!=='function'||t0._m4)return;
 window.tab=function(n){
  if(role()==='padmin'){
   if(n==='home'||n==='pah'){showCustom('pah','tpah',openPaHome);return}
   if(n==='pam'){showCustom('pam','tpam',openPaModules);return}
   if(n==='paa'){showCustom('paa','tpaa',openPaStudents);return}
   if(n==='pat'){showCustom('pat','tpat',openPaTimetable);return}
  }
  var r=t0.apply(this,arguments);
  if(n==='modules'&&role()==='student')setTimeout(renderStudentModules,100);
  if(n==='timetable')setTimeout(renderTimetable,150);
  if(n==='settings'&&role()==='padmin')padminSettings();
  return r;
 };
 window.tab._m4=1;
}
function wrapInit4(){
 var i0=window.init;if(typeof i0!=='function'||i0._m4)return;
 window.init=async function(){
  var r=await i0.apply(this,arguments);
  try{
   document.body.dataset.role=role()||'';
   try{await sup.rpc('mc_purge_expired')}catch(e){}
   await buildAdminReg();buildPadmin();padminSettings();
   if(role()==='padmin')showCustom('pah','tpah',openPaHome);
  }catch(e){console.error('ext4 init',e)}
  return r;
 };
 window.init._m4=1;
}
function wrapLoadAll4(){
 var l0=window.loadAll;if(typeof l0!=='function'||l0._m4)return;
 window.loadAll=async function(){var r=await l0.apply(this,arguments);try{if(role()==='student'||role()==='lecturer'||role()==='admin')await renderTimetable()}catch(e){}return r};
 window.loadAll._m4=1;
}
function start(){wrapTab4();wrapInit4();wrapLoadAll4()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
