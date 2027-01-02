/* MClass Package 2: Academic tab, marks, coursework, grades */
(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var KINDS={exam:{label:'EXAM',max:60},coursework:{label:'COURSEWORK',max:30},assignment:{label:'ASSIGNMENT',max:10}};
var ST={pass_mark:50,academic_year:'2026/2027'},SCALE=[],PANE='exams',LAST={};
function role(){return (typeof cur!=='undefined'&&cur)?cur.role:null}
 function hasRole(key){if(typeof cur==='undefined'||!cur)return false;var k=String(key||'').trim().toLowerCase().replace(/\s+/g,'_');var a=Array.isArray(cur.assigned_roles)?cur.assigned_roles:[];var effective=a.length?a:[String(cur.role||'').trim().toLowerCase().replace(/\s+/g,'_')];return effective.indexOf(k)>=0}
function fmtDT(v){if(!v)return '';var d=new Date(v);return isNaN(d)?String(v):d.toLocaleString([], {day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}

async function loadSettings(){
 try{var r=await sup.from('academic_settings').select('*').limit(1);if(r.data&&r.data[0])ST=Object.assign(ST,r.data[0])}catch(e){}
 try{var g=await sup.from('grade_scale').select('*').order('min_score',{ascending:false});SCALE=g.data||[]}catch(e){}
}
function gradeFor(sc){var s=Math.round(Number(sc)||0);for(var i=0;i<SCALE.length;i++){if(s>=SCALE[i].min_score&&s<=SCALE[i].max_score)return SCALE[i]}return null}

/* ---------- plumbing ---------- */
function moveKids(src,dst){var s=$(src),d=$(dst);if(!s||!d)return;qa(':scope > *',s).forEach(function(k){if(k.tagName!=='H3')d.appendChild(k)})}
function addSidebar(id,label,tabName,beforeId){
 if($(id))return;var ref=$(beforeId);if(!ref)return;
 var b=document.createElement('button');b.id=id;b.setAttribute('onclick',"tab('"+tabName+"');closeMenu()");b.textContent=label;ref.parentNode.insertBefore(b,ref);
}
function pane(html,id,cls){var d=document.createElement('div');d.id=id;d.className=cls||'ac-pane';d.innerHTML=html;return d}

/* ---------- student: Academic tab ---------- */
function buildAcademic(){
 if($('t-academic')||!hasRole('student'))return;
 var c=document.querySelector('.content');if(!c)return;
 var d=document.createElement('div');d.id='t-academic';d.className='card';d.style.display='none';
 var labs={exams:'EXAMS',coursework:'COURSEWORK',assign:'ASSIGNMENTS',progress:'ACADEMIC PROGRESS',grading:'GRADING SCALE'};
 d.innerHTML='<h3>ACADEMIC</h3><div class="ac-tabs" id="acTabs">'+Object.keys(labs).map(function(p){return '<button data-p="'+p+'">'+labs[p]+'</button>'}).join('')+'</div>'+
  Object.keys(labs).map(function(p){return '<div class="ac-pane" id="ac-'+p+'" style="display:none"></div>'}).join('');
 c.appendChild(d);
 $('acTabs').addEventListener('click',function(e){var b=e.target.closest('button');if(b)openPane(b.dataset.p)});
 moveKids('t-exams','ac-exams');moveKids('t-assignments','ac-assign');
 $('ac-exams').insertAdjacentHTML('beforeend','<div class="mk-box" data-kind="exam"></div>');
 $('ac-assign').insertAdjacentHTML('beforeend','<div class="mk-box" data-kind="assignment"></div>');
 $('ac-coursework').innerHTML='<div id="cwNotices"></div><div id="cwList"></div><div id="cwUp" class="cw-up"><select id="cwSel"></select><div class="file-box"><input type="file" id="cwFile"></div><button class="btn btn-green" id="cwBtn">UPLOAD ANSWER</button></div><div class="mk-box" data-kind="coursework"></div>';
 $('cwBtn').onclick=uploadCw;
 // old marks block inside assignments is replaced by the separate tables
 var old=$('myMarksTable');if(old){var blk=old.closest('div');if(blk)blk.style.display='none'}
 addSidebar('tac','6. ACADEMIC','academic','tas');
 if($('tas'))$('tas').style.display='none';if($('te'))$('te').style.display='none';
}
function openPane(p){
 PANE=p;
 qa('.ac-pane').forEach(function(x){x.style.display=x.id==='ac-'+p?'block':'none'});
 qa('#acTabs button').forEach(function(b){b.classList.toggle('on',b.dataset.p===p)});
 if(p==='exams'){try{loadExams()}catch(e){}loadMarksBox('exam')}
 if(p==='coursework'){loadCoursework();loadMarksBox('coursework')}
 if(p==='assign'){applyAssignmentExpiry();loadMarksBox('assignment')}
 if(p==='progress')renderProgress();
 if(p==='grading')renderGradeScale();
}

/* ---------- marks tables (one per kind) ---------- */
async function loadMarksBox(kind){
 var box=document.querySelector('.mk-box[data-kind="'+kind+'"]');if(!box)return;
 var r=await sup.from('marks').select('*').eq('reg_no',cur.reg_no).eq('kind',kind).order('created_at',{ascending:false});
 var rows=r.data||[];
 box.innerHTML='<h4 class="mk-title">MY '+KINDS[kind].label+' MARKS (OUT OF '+KINDS[kind].max+')</h4><div class="tbl-scroll"><table><thead><tr><th>Academic year</th><th>Code</th><th>Module</th><th>Marks</th><th>Comment</th></tr></thead><tbody>'+
  (rows.length?rows.map(function(x){return '<tr><td>'+esc(x.academic_year)+'</td><td>'+esc(x.module_code)+'</td><td>'+esc(x.module_title||'')+'</td><td><b>'+(x.status==='absent'?'ABSENT':esc(x.score)+'/'+esc(x.max_score))+'</b></td><td>'+esc(x.comment||'')+'</td></tr>'}).join(''):'<tr><td colspan="5">No marks yet.</td></tr>')+'</tbody></table></div>';
}

/* ---------- time-limited items: assignments and coursework ---------- */
async function applyAssignmentExpiry(){
 if(!hasRole('student'))return;
 var q=await sup.from('assignments').select('id,title,module,deadline,course_group');
 var mine=await sup.from('assignment_answers').select('assignment_id').eq('reg_no',cur.reg_no);
 var done={};(mine.data||[]).forEach(function(a){done[a.assignment_id]=1});
 var now=new Date(),exp={},byTitle={},notices=[];
 (q.data||[]).forEach(function(a){
  byTitle[a.title]=a;var d=a.deadline?new Date(a.deadline+'T23:59:59'):null;
  if(d&&d<now){exp[a.id]=1;if(!done[a.id]&&now-d<48*3600e3)notices.push(a)}
 });
 var sel=$('aas');if(sel)qa('option',sel).forEach(function(o){if(exp[o.value])o.remove()});
 var box=$('studentUploadBox');if(box)box.style.display=(sel&&sel.options.length)?'':'none';
 var list=$('alist');if(!list)return;
 var shown=0;
 qa('.module-item',list).forEach(function(it){
  var b=it.querySelector('b');var a=b?byTitle[b.textContent]:null;
  if(a&&exp[a.id]){it.style.display='none';return}
  shown++;
  if(a&&!it.querySelector('.mc-close')){
   var m=document.createElement('div');m.className='mc-close mc-cap';
   m.innerHTML='CLOSES: '+esc(a.deadline||'')+'<br>'+(done[a.id]?'<span class="okc">THANK YOU FOR YOUR TIME MANAGEMENT</span>':'<span class="wnc">MANAGE TIME TO AVOID ISSUES OF NOT SUBMITTING</span>');
   it.appendChild(m);
  }
 });
 var n=$('asNotices');if(!n){n=document.createElement('div');n.id='asNotices';list.parentNode.insertBefore(n,list)}
 n.innerHTML=notices.map(function(a){return '<div class="mc-cap wnc">LEARN TO MANAGE TIME - '+esc(a.title)+' CLOSED</div>'}).join('')+(!shown?'<div class="mc-cap">NO OPEN ASSIGNMENTS RIGHT NOW</div>':'');
}
async function loadCoursework(){
 var q=await sup.from('coursework').select('*').order('deadline',{ascending:true});
 var all=(q.data||[]).filter(function(x){try{return examBelongsToStudentGroup(x,cur)}catch(e){return false}});
 var mine=await sup.from('coursework_answers').select('coursework_id').eq('reg_no',cur.reg_no);
 var done={};(mine.data||[]).forEach(function(a){done[a.coursework_id]=1});
 var now=new Date(),act=[],notices=[];
 all.forEach(function(x){
  var s=x.start_at?new Date(x.start_at):null,d=x.deadline?new Date(x.deadline):null;
  if(s&&s>now)return;
  if(d&&d<now){if(!done[x.id]&&now-d<48*3600e3)notices.push(x);return}
  act.push(x);
 });
 $('cwNotices').innerHTML=notices.map(function(x){return '<div class="mc-cap wnc">LEARN TO MANAGE TIME - '+esc(x.title)+' CLOSED</div>'}).join('');
 $('cwList').innerHTML=act.length?act.map(function(x){return '<div class="module-item"><b>'+esc(x.title)+'</b> - '+esc(x.module||'')+' <span class="group-pill">'+esc(x.course_group||'All')+'</span><br>'+(x.description?esc(x.description)+'<br>':'')+'<small>Opens: '+esc(fmtDT(x.start_at)||'now')+' &middot; CLOSES: '+esc(fmtDT(x.deadline))+'</small>'+(x.start_at&&x.deadline?'<div class="mc-time-range" data-mc-start="'+esc(x.start_at)+'" data-mc-end="'+esc(x.deadline)+'"></div>':'')+(x.file_link?'<br><a href="'+esc(x.file_link)+'" target="_blank">File</a>':'')+'<div class="mc-cap">'+(done[x.id]?'<span class="okc">THANK YOU FOR YOUR TIME MANAGEMENT</span>':'<span class="wnc">MANAGE TIME TO AVOID ISSUES OF NOT SUBMITTING</span>')+'</div></div>'}).join(''):'<div class="mc-cap">NO OPEN COURSEWORK RIGHT NOW</div>';
 $('cwSel').innerHTML=act.map(function(x){return '<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>'}).join('');
 $('cwUp').style.display=act.length?'':'none';
}
async function uploadCw(){
 var id=$('cwSel').value;if(!id)return alert('Select coursework');
 var q=await sup.from('coursework').select('course_group,year_of_study,semester').eq('id',id).single();var item=q.data;if(q.error||!item)return alert('Could not verify the coursework cohort.');
 if(Number(item.year_of_study)!==Number(cur.year_of_study)||Number(item.semester)!==Number(cur.semester)||!studentGroupNames(cur).includes(item.course_group))return alert('This coursework is not assigned to your year and semester.');
 var fl=await upFile($('cwFile'));if(!fl)return;
 var r=await sup.from('coursework_answers').insert([{coursework_id:id,reg_no:cur.reg_no,name:cur.name,course_group:item.course_group,answer_link:fl,university:'PEARLBRIDGE UNIVERSITY'}]);
 if(r.error){alert('Could not upload: '+r.error.message);return}
 alert('Uploaded!');$('cwFile').value='';loadCoursework();
}

/* ---------- student grading scale: visible to every student ---------- */
async function renderGradeScale(){
 var box=$('ac-grading');if(!box)return;
 box.innerHTML='<h4>UNIVERSITY GRADING SCALE</h4><p>Use this scale to understand how marks translate into grades and grade points. It is provided for academic preparation; official results remain subject to university approval.</p><div class="tbl-scroll"><table><thead><tr><th>Minimum mark</th><th>Maximum mark</th><th>Grade</th><th>Grade points</th></tr></thead><tbody><tr><td colspan="4">Loading grading scale…</td></tr></tbody></table></div>';
 await loadSettings();
 var body=box.querySelector('tbody');
 if(!SCALE.length){body.innerHTML='<tr><td colspan="4">The grading scale is currently unavailable. Please contact the Academic Registrar.</td></tr>';return;}
 body.innerHTML=SCALE.slice().sort(function(a,b){return Number(b.min_score)-Number(a.min_score)}).map(function(g){
  return '<tr><td>'+esc(g.min_score)+'</td><td>'+esc(g.max_score)+'</td><td><b>'+esc(g.grade)+'</b></td><td>'+esc(Number(g.points).toFixed(1))+'</td></tr>';
 }).join('');
}
/* ---------- academic progress ---------- */
async function computeProgress(reg){
 var r=await sup.from('marks').select('*').eq('reg_no',reg);var rows=r.data||[];
 var mods=await sup.from('modules').select('code,credit_units');var cu={};(mods.data||[]).forEach(function(m){cu[String(m.code||'').toLowerCase()]=m.credit_units});
 var g={};
 rows.forEach(function(x){
  var k=x.academic_year+'|'+x.module_code;
  var o=g[k]=g[k]||{year:x.academic_year,sem:Number(x.semester)||1,code:x.module_code,title:x.module_title||'',cu:Number(x.credit_units)||Number(cu[String(x.module_code||'').toLowerCase()])||3,score:0,hasExam:false,absent:false};
  o.score+=Number(x.score)||0;o.title=o.title||x.module_title||'';
  if(x.kind==='exam'){o.hasExam=true;if(x.status==='absent')o.absent=true}
 });
 var list=Object.keys(g).map(function(k){return g[k]}).sort(function(a,b){return a.year<b.year?-1:a.year>b.year?1:(a.sem-b.sem)||(a.code<b.code?-1:1)});
 list.forEach(function(o){
  o.score=Math.round(o.score*10)/10;
  if(o.absent){o.mark='R';o.grade=null}
  else{var gr=gradeFor(o.score);o.grade=gr;if(o.hasExam&&o.score<ST.pass_mark)o.mark='RT'}
 });
 function gpa(items){var num=0,den=0;items.forEach(function(o){if(o.grade){num+=Number(o.grade.points)*o.cu;den+=o.cu}});return den?Math.round(num/den*100)/100:null}
 var last=list.length?list[list.length-1]:null;
 var cur_=last?list.filter(function(o){return o.year===last.year&&o.sem===last.sem}):[];
 return {list:list,gpa:gpa(cur_),cgpa:gpa(list),gpaLabel:last?(last.year+' SEMESTER '+last.sem):''};
}
function legend(list){
 var r=list.filter(function(o){return o.mark==='R'}).map(function(o){return o.code}),t=list.filter(function(o){return o.mark==='RT'}).map(function(o){return o.code});
 return '<div class="lg-title">WHAT THE CIRCLES MEAN</div>'+
  '<div><span class="mk">R</span> RESIT: YOU MISSED THE EXAM FOR THIS MODULE. YOU MUST SIT THE EXAM AGAIN.'+(r.length?' <b class="wnc">('+esc(r.join(', '))+')</b>':'')+'</div>'+
  '<div><span class="mk">RT</span> RETAKE: YOU DID NOT REACH THE PASS MARK OF '+ST.pass_mark+'. YOU MUST RETAKE THE MODULE.'+(t.length?' <b class="wnc">('+esc(t.join(', '))+')</b>':'')+'</div>';
}
async function renderProgress(){
 var box=$('ac-progress');if(!box)return;
 await loadSettings();var p=await computeProgress(cur.reg_no);LAST=p;
 var rows=p.list.map(function(o){
  return '<tr><td>'+esc(o.year)+'</td><td>'+esc(o.code)+'</td><td>'+esc(o.title)+(o.mark?' <span class="mk">'+o.mark+'</span>':'')+'</td><td>'+o.cu+'</td><td>'+(o.absent?'-':o.score)+'</td><td>'+(o.grade?esc(o.grade.grade):'-')+'</td><td>'+(o.grade?Number(o.grade.points).toFixed(1):'-')+'</td></tr>';
 }).join('');
 box.innerHTML='<div class="pg-top"><div class="pg-legend">'+legend(p.list)+'</div><div class="pg-gpa"><div><span>GPA</span><b>'+(p.gpa==null?'-':p.gpa.toFixed(2))+'</b><small>'+esc(p.gpaLabel)+'</small></div><div><span>CGPA</span><b>'+(p.cgpa==null?'-':p.cgpa.toFixed(2))+'</b><small>ALL YEARS</small></div></div></div>'+
  '<div class="tbl-scroll"><table id="pgTable" data-mcs="1"><thead><tr><th>Academic year</th><th>Code</th><th>Module</th><th>Credit units</th><th>Score</th><th>Grade</th><th>Grade points</th></tr></thead><tbody>'+(rows||'<tr><td colspan="7">No results yet.</td></tr>')+'</tbody></table></div>'+
  '<button class="btn" id="pgPdf">EXPORT TO PDF</button>';
 $('pgPdf').onclick=exportPdf;
}
function exportPdf(){
 var p=LAST;if(!p||!p.list)return;
 var rows=p.list.map(function(o){return '<tr><td>'+esc(o.year)+'</td><td>'+esc(o.code)+'</td><td>'+esc(o.title)+(o.mark?' ('+o.mark+')':'')+'</td><td>'+o.cu+'</td><td>'+(o.absent?'-':o.score)+'</td><td>'+(o.grade?esc(o.grade.grade):'-')+'</td><td>'+(o.grade?Number(o.grade.points).toFixed(1):'-')+'</td></tr>'}).join('');
 var lg='(R) RESIT: YOU MISSED THE EXAM FOR THIS MODULE. SIT THE EXAM AGAIN.<br>(RT) RETAKE: YOU DID NOT REACH THE PASS MARK OF '+ST.pass_mark+'. RETAKE THE MODULE.';
 var w=window.open('','_blank');if(!w){alert('Allow pop-ups to export the PDF');return}
 w.document.write('<html><head><title>Academic Progress - '+esc(cur.reg_no)+'</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}table{border-collapse:collapse;width:100%;margin-top:14px}th,td{border-bottom:1px solid #ccc;padding:7px;text-align:left;font-size:13px}th{background:#f1f5f9}.top{display:flex;justify-content:space-between;align-items:flex-start}.g{text-align:right;font-weight:bold}</style></head><body><div class="top"><div><h2>ACADEMIC PROGRESS</h2><div>'+esc(cur.name)+' &middot; '+esc(cur.reg_no)+'</div><div style="margin-top:8px;font-size:12px;font-weight:bold">'+lg+'</div></div><div class="g">GPA: '+(p.gpa==null?'-':p.gpa.toFixed(2))+'<br>CGPA: '+(p.cgpa==null?'-':p.cgpa.toFixed(2))+'</div></div><table><thead><tr><th>Academic year</th><th>Code</th><th>Module</th><th>Credit units</th><th>Score</th><th>Grade</th><th>Grade points</th></tr></thead><tbody>'+rows+'</tbody></table><script>setTimeout(function(){window.print()},300)<\/script></body></html>');
 w.document.close();
}

/* ---------- lecturer: coursework and marks ---------- */
function buildLecturer(){
 if($('t-lmarks')||!hasRole('lecturer'))return;
 var c=document.querySelector('.content');if(!c)return;
 var d=pane('<h3>MARKS AND COURSEWORK</h3>'+
  '<h4>POST COURSEWORK</h4><input id="lcT" placeholder="Title"><input id="lcM" placeholder="Module"><input id="lcD" placeholder="Description"><label>Course group</label><select id="lcG"><option value="">Select course group</option></select><label>Year of study</label><select id="lcYear"><option value="">Select year</option><option value="1">Year 1</option><option value="2">Year 2</option><option value="3">Year 3</option><option value="4">Year 4</option><option value="5">Year 5</option><option value="6">Year 6</option></select><label>Semester</label><select id="lcSem"><option value="">Select semester</option><option value="1">Semester 1</option><option value="2">Semester 2</option></select><label>Opens</label><input id="lcS" type="datetime-local"><label>Closes (students cannot upload after this time)</label><input id="lcE" type="datetime-local"><div class="file-box"><input type="file" id="lcF"></div><button class="btn btn-green" id="lcBtn">POST COURSEWORK</button>'+
  '<h4 style="margin-top:22px">ENTER MARKS (CANNOT BE CHANGED AFTER SAVING - ONLY THE ACADEMIC REGISTRAR CAN CORRECT THEM)</h4>'+
  '<input id="lmReg" list="lmStud" placeholder="Student reg number"><div id="lmName" class="mc-cap" style="font-size:12px;min-height:16px"></div><input id="lmMod" list="lmMods" placeholder="Module code"><div id="lmModName" class="mc-cap" style="font-size:12px;min-height:16px"></div>'+
  '<select id="lmKind"><option value="exam">EXAM (OUT OF 60)</option><option value="coursework">COURSEWORK (OUT OF 30)</option><option value="assignment">ASSIGNMENT (OUT OF 10)</option></select>'+
  '<input id="lmScore" type="number" min="0" step="0.5" placeholder="Marks"><label><input type="checkbox" id="lmAbs"> Student was absent (exam only)</label>'+
  '<input id="lmYear" placeholder="Academic year e.g. 2026/2027"><select id="lmSem"><option value="1">Semester 1</option><option value="2">Semester 2</option></select><input id="lmCom" placeholder="Comment (optional)"><button class="btn btn-green" id="lmBtn">SAVE MARKS</button><div id="lmStatus"></div>'+
  '<datalist id="lmStud"></datalist><datalist id="lmMods"></datalist>'+
  '<h4 style="margin-top:22px">MARKS I ENTERED</h4><table><thead><tr><th>Reg</th><th>Student</th><th>Kind</th><th>Module</th><th>Year</th><th>Marks</th></tr></thead><tbody id="lmRows"></tbody></table>','t-lmarks','card');
 d.style.display='none';c.appendChild(d);
 $('lcBtn').onclick=postCoursework;$('lmBtn').onclick=saveMark;
 $('lmReg').addEventListener('input',lookupStudent);$('lmMod').addEventListener('input',lookupModule);
 addSidebar('tlm','6b. MARKS','lmarks','te');
}
var STUD={},MODS={};
async function openLecturer(){
 await loadSettings();$('lmYear').value=$('lmYear').value||ST.academic_year;
 var ag=$('ag');if(ag)$('lcG').innerHTML=ag.innerHTML.replace('All Groups','Select course group');
 var s=await sup.from('users').select('reg_no,name,course_group').eq('role','student');
 var my=[];try{my=getMyGroups()}catch(e){}
 var studs=(s.data||[]).filter(function(x){return !my.length||!x.course_group||my.indexOf(x.course_group)>-1});
 STUD={};studs.forEach(function(x){STUD[String(x.reg_no).toLowerCase()]=x});
 $('lmStud').innerHTML=studs.map(function(x){return '<option value="'+esc(x.reg_no)+'">'+esc(x.name)+'</option>'}).join('');
 var m=await sup.from('modules').select('code,name,title,credit_units,course_group');
 MODS={};(m.data||[]).forEach(function(x){MODS[String(x.code).toLowerCase()]=x});
 $('lmMods').innerHTML=(m.data||[]).map(function(x){return '<option value="'+esc(x.code)+'">'+esc(x.name||x.title||'')+'</option>'}).join('');
 loadMyEntered();
}
function lookupStudent(){var s=STUD[$('lmReg').value.trim().toLowerCase()];$('lmName').textContent=s?s.name+' ('+(s.course_group||'')+')':''}
function lookupModule(){var m=MODS[$('lmMod').value.trim().toLowerCase()];$('lmModName').textContent=m?(m.name||m.title||'')+' - '+(m.credit_units||3)+' CREDIT UNITS':''}
async function loadMyEntered(){
 var r=await sup.from('marks').select('*').eq('entered_by',cur.reg_no).order('created_at',{ascending:false}).limit(200);
 $('lmRows').innerHTML=(r.data||[]).map(function(x){return '<tr><td>'+esc(x.reg_no)+'</td><td>'+esc(x.student_name||'')+'</td><td>'+esc(KINDS[x.kind]?KINDS[x.kind].label:x.kind)+'</td><td>'+esc(x.module_code)+'</td><td>'+esc(x.academic_year)+'</td><td>'+(x.status==='absent'?'ABSENT':esc(x.score)+'/'+esc(x.max_score))+'</td></tr>'}).join('')||'<tr><td colspan="6">Nothing entered yet.</td></tr>';
}
async function saveMark(){
 var reg=$('lmReg').value.trim(),mod=$('lmMod').value.trim(),kind=$('lmKind').value,abs=$('lmAbs').checked,sc=parseFloat($('lmScore').value),mx=KINDS[kind].max;
 var s=STUD[reg.toLowerCase()],m=MODS[mod.toLowerCase()],yr=$('lmYear').value.trim();
 if(!s)return alert('Choose a student from the list');
 if(!m)return alert('Choose a module code from the list');
 if(!yr)return alert('Enter the academic year');
 if(abs&&kind!=='exam')return alert('Absent can only be used for exams');
 if(!abs&&(isNaN(sc)||sc<0||sc>mx))return alert('Marks for '+KINDS[kind].label+' must be between 0 and '+mx);
 if(!confirm('Save these marks? You cannot change them afterwards. Only the main admin can.'))return;
 var row={reg_no:s.reg_no,student_name:s.name,kind:kind,module_code:m.code,module_title:m.name||m.title||'',credit_units:Number(m.credit_units)||3,academic_year:yr,semester:Number($('lmSem').value),score:abs?0:sc,max_score:mx,status:abs?'absent':'present',comment:$('lmCom').value.trim()||null,course_group:s.course_group||null,entered_by:cur.reg_no};
 var r=await sup.from('marks').insert([row]);
 if(r.error){alert(/duplicate|unique/i.test(r.error.message)?'These marks are already entered. Only the Academic Registrar can correct them.':'Could not save: '+r.error.message);return}
 $('lmStatus').innerHTML='<div class="ok">Saved: '+esc(s.name)+' - '+KINDS[kind].label+' - '+esc(m.code)+'</div>';
 $('lmScore').value='';$('lmAbs').checked=false;$('lmCom').value='';loadMyEntered();
}
async function postCoursework(){
 var t=$('lcT').value.trim(),e=$('lcE').value,g=$('lcG').value,yr=Number($('lcYear').value),sem=Number($('lcSem').value);if(!t||!e||!g||!yr||!sem)return alert('Enter title, closing time, course group, year of study and semester.');
 var fl=null;if($('lcF').files.length){fl=await upFile($('lcF'));if(!fl)return}
 var r=await sup.from('coursework').insert([{title:t,module:$('lcM').value.trim(),description:$('lcD').value.trim(),file_link:fl,course_group:g,year_of_study:yr,semester:sem,start_at:$('lcS').value?new Date($('lcS').value).toISOString():null,deadline:new Date(e).toISOString(),university:'PEARLBRIDGE UNIVERSITY'}]);
 if(r.error)return alert('Could not post: '+r.error.message);
 alert('Coursework posted for '+g+' · Year '+yr+' · Semester '+sem);$('lcT').value='';$('lcM').value='';$('lcD').value='';$('lcE').value='';$('lcS').value='';
}

/* ---------- Academic Registrar: academic settings, grades and marks corrections ---------- */
function buildAdminExam(){
 if($('adExam')||!hasRole('academic_registrar'))return;
 var t=$('t-exams');if(!t)return;
 var d=pane('<h4>ACADEMIC YEAR AND PASS MARK</h4><input id="adYear" placeholder="Academic year e.g. 2026/2027"><input id="adPass" type="number" min="0" max="100" placeholder="Pass mark"><button class="btn btn-green" id="adSet">SAVE</button>'+
  '<h4 style="margin-top:20px">GRADES AND GRADE POINTS (YOU SET THE RANGES)</h4><div id="adScale"></div><button class="btn" id="adAdd">+ ADD GRADE</button> <button class="btn btn-green" id="adSaveScale">SAVE GRADES</button>'+
  '<h4 style="margin-top:20px">UPDATE MARKS ENTERED BY LECTURERS</h4><input id="adQ" placeholder="Search reg number, name or module..."><select id="adK"><option value="">All kinds</option><option value="exam">Exam</option><option value="coursework">Coursework</option><option value="assignment">Assignment</option></select>'+
  '<table data-mcs="1"><thead><tr><th>Reg</th><th>Student</th><th>Kind</th><th>Module</th><th>Year</th><th>Marks</th><th>Absent</th><th>Comment</th><th></th></tr></thead><tbody id="adMarks"></tbody></table>','adExam','adx');
 t.appendChild(d);
 $('adSet').onclick=saveSettings;$('adAdd').onclick=function(){addScaleRow({})};$('adSaveScale').onclick=saveScale;
 var tm;$('adQ').addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(loadAdminMarks,300)});$('adK').addEventListener('change',loadAdminMarks);
}
async function openAdminExam(){
 buildAdminExam();await loadSettings();
 $('adYear').value=ST.academic_year;$('adPass').value=ST.pass_mark;
 $('adScale').innerHTML='';SCALE.forEach(addScaleRow);loadAdminMarks();
}
function addScaleRow(g){
 var r=document.createElement('div');r.className='gr-row';if(g.id)r.dataset.id=g.id;
 r.innerHTML='<input class="gmin" type="number" placeholder="From" value="'+(g.min_score!=null?g.min_score:'')+'"><input class="gmax" type="number" placeholder="To" value="'+(g.max_score!=null?g.max_score:'')+'"><input class="ggr" placeholder="Grade" value="'+esc(g.grade||'')+'"><input class="gpt" type="number" step="0.1" placeholder="Points" value="'+(g.points!=null?g.points:'')+'"><input class="gcm" placeholder="Comment" value="'+esc(g.comment||'')+'"><button class="del">X</button>';
 r.querySelector('.del').onclick=async function(){if(g.id){var x=await sup.from('grade_scale').delete().eq('id',g.id);if(x.error)return alert(x.error.message)}r.remove()};
 $('adScale').appendChild(r);
}
async function saveSettings(){
 var y=$('adYear').value.trim(),p=parseInt($('adPass').value);if(!y||isNaN(p))return alert('Enter the academic year and the pass mark');
 var r=await sup.from('academic_settings').update({academic_year:y,pass_mark:p}).eq('id',1);
 if(r.error)return alert(r.error.message);ST.academic_year=y;ST.pass_mark=p;alert('Saved');
}
async function saveScale(){
 var rows=qa('.gr-row',$('adScale')),bad=false;
 for(var i=0;i<rows.length;i++){
  var r=rows[i],v={min_score:parseInt(r.querySelector('.gmin').value),max_score:parseInt(r.querySelector('.gmax').value),grade:r.querySelector('.ggr').value.trim(),points:parseFloat(r.querySelector('.gpt').value),comment:r.querySelector('.gcm').value.trim()||null};
  if(isNaN(v.min_score)||isNaN(v.max_score)||!v.grade||isNaN(v.points)||v.min_score>v.max_score){bad=true;continue}
  var x=r.dataset.id?await sup.from('grade_scale').update(v).eq('id',r.dataset.id):await sup.from('grade_scale').insert([v]);
  if(x.error)return alert(x.error.message);
 }
 await loadSettings();alert(bad?'Saved. Some incomplete rows were skipped.':'Grades saved');openAdminExam();
}
async function loadAdminMarks(){
 var q=$('adQ').value.trim(),k=$('adK').value;
 var b=sup.from('marks').select('*').order('created_at',{ascending:false}).limit(100);
 if(k)b=b.eq('kind',k);
 if(q){var s=q.replace(/[%,()]/g,'');b=b.or('reg_no.ilike.%'+s+'%,student_name.ilike.%'+s+'%,module_code.ilike.%'+s+'%')}
 var r=await b;var rows=r.data||[];
 $('adMarks').innerHTML=rows.map(function(x){return '<tr data-id="'+esc(x.id)+'"><td>'+esc(x.reg_no)+'</td><td>'+esc(x.student_name||'')+'</td><td>'+esc(KINDS[x.kind]?KINDS[x.kind].label:x.kind)+'</td><td>'+esc(x.module_code)+'</td><td>'+esc(x.academic_year)+'</td><td><input class="msc" type="number" step="0.5" min="0" max="'+esc(x.max_score)+'" value="'+esc(x.score)+'" style="width:70px"> /'+esc(x.max_score)+'</td><td><input class="mab" type="checkbox" '+(x.status==='absent'?'checked':'')+(x.kind==='exam'?'':' disabled')+'></td><td><input class="mcm" value="'+esc(x.comment||'')+'" placeholder="Comment"></td><td><button class="btn btn-green msv">SAVE</button></td></tr>'}).join('')||'<tr><td colspan="9">No marks found.</td></tr>';
 qa('.msv',$('adMarks')).forEach(function(bt){bt.onclick=async function(){
  var tr=bt.closest('tr'),id=tr.dataset.id,sc=parseFloat(tr.querySelector('.msc').value),ab=tr.querySelector('.mab').checked;
  var mx=parseFloat(tr.querySelector('.msc').max);if(!ab&&(isNaN(sc)||sc<0||sc>mx))return alert('Marks must be between 0 and '+mx);
  var u=await sup.from('marks').update({score:ab?0:sc,status:ab?'absent':'present',comment:tr.querySelector('.mcm').value.trim()||null,updated_by:cur.reg_no,updated_at:new Date().toISOString()}).eq('id',id);
  if(u.error)return alert(u.error.message);bt.textContent='SAVED';setTimeout(function(){bt.textContent='SAVE'},1200);
 }});
}

/* ---------- wiring ---------- */
function hideForRole(){
 document.body.dataset.role=role()||'';
 if(hasRole('admin')){
  qa('#t-students > div').forEach(function(d){if(d.querySelector('[onclick*="quickAddMarks"]'))d.style.display='none'});
 }
}
function wrapTab2(){
 var t0=window.tab;if(typeof t0!=='function'||t0._m2)return;
 window.tab=function(n){
  if(n==='academic'||n==='lmarks'){
   if(!cur||(n==='academic'&&!hasRole('student'))||(n==='lmarks'&&!hasRole('lecturer')))return;
   try{if(typeof softRefreshStudent==='function'&&hasRole('student'))softRefreshStudent()}catch(e){}
   try{pauseMoris()}catch(e){}
   qa('.content > div').forEach(function(d){d.style.display='none'});
   $('t-'+n).style.display='block';
   qa('.sidebar button').forEach(function(b){b.classList.remove('active')});
   var bt=$(n==='academic'?'tac':'tlm');if(bt)bt.classList.add('active');
   if(n==='academic')openPane(PANE||'exams');else openLecturer();
   return;
  }
  var r=t0.apply(this,arguments);
  if(n==='exams'&&hasRole('academic_registrar'))openAdminExam();
  return r;
 };
 window.tab._m2=1;
}
function wrapInit2(){
 var i0=window.init;if(typeof i0!=='function'||i0._m2)return;
 window.init=async function(){
  var r=await i0.apply(this,arguments);
  try{hideForRole();buildAcademic();buildLecturer();buildAdminExam();await loadSettings()}catch(e){console.error('ext2 init',e)}
  return r;
 };
 window.init._m2=1;
}
function wrapLoadAll(){
 var l0=window.loadAll;if(typeof l0!=='function'||l0._m2)return;
 window.loadAll=async function(){var r=await l0.apply(this,arguments);try{if(hasRole('student')&&$('t-academic'))await applyAssignmentExpiry()}catch(e){}return r};
 window.loadAll._m2=1;
}
function start(){window.MCProgress=computeProgress;window.MCLoadSettings=loadSettings;window.MCSettings=function(){return ST};wrapTab2();wrapInit2();wrapLoadAll()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
