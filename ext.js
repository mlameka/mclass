/* MClass add-ons: photo background, tuition circle, search bars, role lists, admin layout */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};

/* ---------- 1. Photo background (A/B/C look) ---------- */
var PHOTOS=['library-top','campus-walk2','teacher-lecture','library-grand','campus-grass','lecture-whiteboard','library-study','campus-walk','teacher-smartboard'];
function initBackground(){
 var bg=document.createElement('div');bg.id='bgPhotos';
 var wash=document.createElement('div');wash.id='bgWash';
 document.body.insertBefore(wash,document.body.firstChild);document.body.insertBefore(bg,document.body.firstChild);
 var k=0;
 function add(i){var im=new Image();im.alt='';im.decoding='async';im.src='photo-'+PHOTOS[i]+'.jpg';bg.appendChild(im);return im}
 var first=add(0);first.className='on';
 setInterval(function(){
  if(document.hidden)return;
  var n=(k+1)%PHOTOS.length,nx=bg.children[n]||add(n);
  var go=function(){bg.children[k].classList.remove('on');nx.classList.add('on');k=n};
  if(nx.complete)go();else nx.onload=go;
 },9000);
 var login=$('login'),app=$('app');
 function sync(){
  var inApp=app&&getComputedStyle(app).display!=='none';
  document.body.classList.toggle('mc-app',!!inApp);
  document.body.classList.toggle('mc-login',!inApp);
 }
 sync();
 var mo=new MutationObserver(sync);
 [login,app].forEach(function(e){if(e)mo.observe(e,{attributes:true,attributeFilter:['style','class']})});
}

/* ---------- 2. Tuition circle ---------- */
function num(t){return Number(String(t||'').replace(/[^0-9.]/g,''))||0}
function ugx(n){return Math.round(n).toLocaleString()}
function drawTuCircle(){
 var tab=$('t-tuition');if(!tab||typeof cur==='undefined'||!cur||cur.role!=='student')return;
 var box=$('tuCircle');
 if(!box){
  box=document.createElement('div');box.id='tuCircle';
  var h=tab.querySelector('h3');h.parentNode.insertBefore(box,h.nextSibling);
 }
 var fee=num($('myFee')&&$('myFee').innerText),paid=num($('myPaid')&&$('myPaid').innerText);
 var unlocked=!!cur.fees_unlocked;
 var pct=fee>0?Math.min(100,Math.round(paid/fee*100)):(Number(cur.tuition_pct)||0);
 var bal=Math.max(0,fee-paid),C=2*Math.PI*60;
 var off=C*(1-(unlocked?pct:0)/100);
 var col=pct>=100?'#4ade80':'#38bdf8';
 var sig=[unlocked,pct,fee,paid].join('|');
 if(box.dataset.sig===sig)return;box.dataset.sig=sig;
 var msg=!unlocked?'ENTER THE CODE FROM THE BURSAR OR ADMIN TO SEE YOUR TUITION':(pct>=100?'THANK YOU FOR PAYING YOUR TUITION - 100% PAID':'PAY TUITION - PENDING TUITION');
 box.innerHTML='<div class="ring"><svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="60" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="14"/><circle cx="75" cy="75" r="60" fill="none" stroke="'+col+'" stroke-width="14" stroke-linecap="round" stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+off.toFixed(1)+'"/></svg><div class="mid"><span class="pct" style="color:'+col+'">'+(unlocked?pct+'%':'--')+'</span><span class="lab">'+(unlocked?'PAID':'LOCKED')+'</span></div></div>'+
 '<div class="lg">'+(unlocked&&fee>0?'<div><span class="dot" style="background:'+col+'"></span>Paid: <b>UGX '+ugx(paid)+'</b></div><div><span class="dot" style="background:#f87171"></span>Balance: <b>UGX '+ugx(bal)+'</b></div><div><span class="dot" style="background:#94a3b8"></span>Total: <b>UGX '+ugx(fee)+'</b></div>':'')+
 '<div class="mc-cap" style="color:'+(pct>=100&&unlocked?'#86efac':'#fde68a')+';max-width:260px;line-height:1.4;margin-top:4px">'+msg+'</div></div>';
}

/* ---------- 2b. Shared progress indicators ---------- */
function ensureProgressStyle(){
 if($('mcProgressStyle'))return;
 var st=document.createElement('style');st.id='mcProgressStyle';
 st.textContent='.mc-progress{height:10px;background:rgba(148,163,184,.24);border-radius:999px;overflow:hidden;margin:7px 0 3px;box-shadow:inset 0 1px 2px rgba(15,23,42,.08)}.mc-progress>i{display:block;height:100%;width:0;border-radius:999px;transition:width .35s ease;background:linear-gradient(90deg,#38bdf8,#2563eb)}.mc-progress-label{display:flex;justify-content:space-between;gap:8px;font-size:11px;font-weight:800;color:#475569}.mc-time-progress{margin-top:8px;padding:8px 10px;background:rgba(255,255,255,.78);border:1px solid rgba(148,163,184,.25);border-radius:10px}.mc-time-progress .mc-progress>i{background:linear-gradient(90deg,#22c55e,#0ea5e9)}';
 document.head.appendChild(st);
}
function progressMarkup(pct,label,right){
 pct=Math.max(0,Math.min(100,Number(pct)||0));
 return '<div class="mc-progress-label"><span>'+label+'</span><span>'+right+'</span></div><div class="mc-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i style="width:'+pct+'%"></i></div>';
}
function drawTuProgress(){
 var box=$('tuCircle');if(!box)return;
 var ring=box.querySelector('.ring');if(!ring)return;
 var fee=num($('myFee')&&$('myFee').innerText),paid=num($('myPaid')&&$('myPaid').innerText),unlocked=!!cur.fees_unlocked;
 var pct=unlocked?(fee>0?Math.min(100,Math.round(paid/fee*100)):(Number(cur.tuition_pct)||0)):0;
 var old=$('mcTuProgress');if(!old){old=document.createElement('div');old.id='mcTuProgress';old.style.cssText='width:100%;max-width:390px;margin:12px auto 0;text-align:left';box.appendChild(old)}
 old.innerHTML=progressMarkup(pct,'TUITION PAID',unlocked?(pct+'%'):'LOCKED');
}
function drawAttendanceProgress(){
 var host=$('myGroupInfo');if(!host)return;
 var cards=host.querySelectorAll('div[style*="border:3px solid"]');
 cards.forEach(function(card){
  var label=card.textContent||'',m=/(\d{1,3})%/.exec(label);
  if(!m||!/Attendance/i.test(label))return;
  var pct=Math.min(100,Number(m[1])||0),id='mcAttProgress'+(label.indexOf('Semester')>=0?'Sem':'Week');
  var old=$(id);if(!old){old=document.createElement('div');old.id=id;old.style.cssText='margin-top:8px;text-align:left';card.appendChild(old)}
  old.innerHTML=progressMarkup(pct,label.indexOf('Semester')>=0?'SEMESTER ATTENDANCE':'WEEKLY ATTENDANCE',pct+'%');
 });
}
function updateTimedProgress(){
 var now=Date.now();
 function timedBar(el,startValue,endValue,kind){
  var a=new Date(startValue||'').getTime(),b=new Date(endValue||'').getTime();
  if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)return;
  var pct=now<a?0:(now>=b?100:((now-a)/(b-a)*100));
  var status=now<a?'NOT STARTED':(now>=b?'ENDED':'IN PROGRESS');
  var wrap=el.parentNode.querySelector('.mc-'+kind+'-progress');
  if(!wrap){wrap=document.createElement('div');wrap.className='mc-time-progress mc-'+kind+'-progress';el.insertAdjacentElement('afterend',wrap)}
  wrap.innerHTML=progressMarkup(pct,kind.toUpperCase()+' TIME',status+' · '+Math.floor(pct)+'%');
 }
 qa('#electionList .el-countdown').forEach(function(el){
  timedBar(el,el.dataset.start,el.dataset.end,'election');
 });
 qa('#examList [data-exam-start][data-exam-end]').forEach(function(el){
  timedBar(el,el.dataset.examStart,el.dataset.examEnd,'exam');
 });
 qa('.mc-time-range[data-mc-start][data-mc-end]').forEach(function(el){
  timedBar(el,el.dataset.mcStart,el.dataset.mcEnd,'coursework');
 });
}
/* ---------- 3. Search bars ---------- */
function mkSearch(ph){var i=document.createElement('input');i.type='search';i.className='mc-search';i.placeholder=ph||'Search...';i.setAttribute('autocomplete','off');return i}
function applyFilter(rows,inp){
 var q=(inp.value||'').trim().toLowerCase();
 rows.forEach(function(r){r.style.display=(!q||r.textContent.toLowerCase().indexOf(q)>-1)?'':'none'});
}
function tableRows(t){var b=t.tBodies&&t.tBodies.length?qa('tr',t.tBodies[0]):qa('tr',t).slice(1);return b}
function scanTables(){
 qa('.content table').forEach(function(t){
  if(t.closest('#t-timetable'))return;
  if(t.dataset.mcs&&!t._mc)return;
  if(!t.dataset.mcs){
   t.dataset.mcs='1';
   var inp=mkSearch('Search this table...');t.parentNode.insertBefore(inp,t);t._mc=inp;
   inp.addEventListener('input',function(){applyFilter(tableRows(t),inp)});
   new MutationObserver(function(){applyFilter(tableRows(t),inp);inp.style.display=tableRows(t).length>=5?'':'none'}).observe(t,{childList:true,subtree:true});
  }
  t._mc.style.display=tableRows(t).length>=5?'':'none';
 });
}
function scanLists(){
 qa('.content div[id]').forEach(function(el){
  if(el.id==='sl'||el.closest('.mc-grp'))return;
  var items=qa(':scope > .module-item',el);
  if(!el.dataset.mcs){
   if(items.length<5)return;
   el.dataset.mcs='1';
   var inp=mkSearch('Search this list...');el.parentNode.insertBefore(inp,el);el._mc=inp;
   inp.addEventListener('input',function(){applyFilter(qa(':scope > .module-item',el),inp)});
   new MutationObserver(function(){applyFilter(qa(':scope > .module-item',el),inp);inp.style.display=qa(':scope > .module-item',el).length>=5?'':'none'}).observe(el,{childList:true});
  }
  if(el._mc)el._mc.style.display=items.length>=5?'':'none';
 });
}

/* ---------- 4. Separate lists with search (Admin tab) ---------- */
var ROLE_GROUPS=[['student','STUDENTS'],['lecturer','LECTURERS'],['bursar','BURSARS'],['padmin','PROGRAMME ADMINS']];
var rebuilding=false;
function roleOf(txt){
 var m=/ - (student|lecturer|bursar|padmin|programme[_ ]?admin|admin) - /i.exec(txt);
 if(!m)return 'other';var r=m[1].toLowerCase();return /programme/.test(r)?'padmin':r;
}
function splitUserList(){
 var sl=$('sl');if(!sl||rebuilding)return;
 var items=qa(':scope > .module-item',sl);if(!items.length)return;
 rebuilding=true;
 var buckets={};items.forEach(function(it){var r=roleOf(it.textContent);(buckets[r]=buckets[r]||[]).push(it)});
 var frag=document.createDocumentFragment();
 ROLE_GROUPS.concat([['other','OTHER']]).forEach(function(g){
  var list=buckets[g[0]];if(g[0]==='other'&&!list)return;
  var wrap=document.createElement('div');wrap.className='mc-grp';wrap.dataset.role=g[0];
  var t=document.createElement('div');t.className='mc-group-title';t.innerHTML=g[1]+'<span class="mc-count">'+(list?list.length:0)+'</span>';
  var inp=mkSearch('Search '+g[1].toLowerCase()+' by name or reg number...');
  var body=document.createElement('div');body.className='mc-grp-body';
  (list||[]).forEach(function(it){body.appendChild(it)});
  if(!list||!list.length){var e=document.createElement('div');e.style.cssText='font-size:12px;color:#64748b;padding:6px 0';e.textContent='None registered yet.';body.appendChild(e)}
  inp.addEventListener('input',function(){applyFilter(qa('.module-item',body),inp)});
  wrap.appendChild(t);wrap.appendChild(inp);wrap.appendChild(body);frag.appendChild(wrap);
 });
 sl.innerHTML='';sl.appendChild(frag);
 setTimeout(function(){rebuilding=false},0);
}
function watchUserList(){
 var sl=$('sl');if(!sl)return;
 new MutationObserver(function(){if(!rebuilding)splitUserList()}).observe(sl,{childList:true});
}

/* ---------- 5. Main admin layout changes ---------- */
function adminLayout(){
 if(typeof cur==='undefined'||!cur||cur.role!=='admin')return;
 // attendance tab and mark-all button belong to programme admins now
 qa('.sidebar button').forEach(function(b){if(/tab\('attendance'\)/.test(b.getAttribute('onclick')||''))b.style.display='none'});
 qa('button').forEach(function(b){if(/markAllToday/.test(b.getAttribute('onclick')||''))b.style.display='none'});
 // semester dates and "set all tuition to zero" move to the Settings tab
 var sem=$('semesterBox'),set=$('adminSettingsOnly');
 if(sem&&set&&sem.parentNode!==set){
  var h=document.createElement('h4');h.textContent='Semester dates and tuition reset (main admin only)';h.style.margin='12px 0 4px';
  set.appendChild(h);set.appendChild(sem);
 }
}
function wrapTab(){
 var t0=window.tab;if(typeof t0!=='function'||t0._mc)return;
 window.tab=function(n){
  if(n==='attendance'&&typeof cur!=='undefined'&&cur&&cur.role==='admin')n='home';
  var r=t0.apply(this,arguments);
  setTimeout(function(){scanTables();scanLists();drawTuCircle()},250);
  return r;
 };
 window.tab._mc=1;
}
function wrapInit(){
 var i0=window.init;if(typeof i0!=='function'||i0._mc)return;
 window.init=async function(){
  var r=await i0.apply(this,arguments);
  try{adminLayout();watchUserList();scanTables();scanLists();drawTuCircle()}catch(e){console.error('ext init',e)}
  return r;
 };
 window.init._mc=1;
}
function wrapFees(){
 var f0=window.loadMyFees;if(typeof f0!=='function'||f0._mc)return;
 window.loadMyFees=async function(){var r=await f0.apply(this,arguments);try{drawTuCircle()}catch(e){}return r};
 window.loadMyFees._mc=1;
}

function start(){
 initBackground();ensureProgressStyle();wrapTab();wrapInit();wrapFees();
 setInterval(function(){try{scanTables();scanLists();drawTuCircle();drawTuProgress();drawAttendanceProgress();updateTimedProgress();adminLayout()}catch(e){}},1000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

/* MCLASS ONLINE DAILY INSPIRATION */
async function loadDailyInspiration(){
 var host=document.getElementById('myGroupInfo');if(!host||document.getElementById('mcDailyInspiration'))return;
 var box=document.createElement('section');box.id='mcDailyInspiration';box.innerHTML='<h3 class="mc-inspire-heading">🌟 Daily Inspiration Centre</h3><div class="mc-inspire-row" id="mcVerse"><b>📖 Bible verse</b><span>Loading today’s verse online…</span></div><div class="mc-inspire-row" id="mcPrayer"><b>🙏 Daily prayer</b><span>Fetching today’s prayer…</span></div><div class="mc-inspire-row" id="mcQuote"><b>🎓 Academic inspiration</b><span>Loading an educational thought…</span></div><div class="mc-inspire-row" id="mcReflection"><b>💭 Daily reflection</b><span>Preparing a reflection…</span></div><p class="mc-inspire-note" id="mcInspireStatus">Daily content is refreshed automatically when Home opens.</p>';
 host.appendChild(box);
 var day=Math.floor(Date.now()/86400000);
 try{
  var response=await fetch('daily-inspiration.json?day='+day,{cache:'no-store'});
  if(!response.ok)throw new Error('Online inspiration feed unavailable');
  var feed=await response.json();
  var pick=function(list){return list&&list.length?list[day%list.length]:null};
  var prayer=pick(feed.prayers),quote=pick(feed.quotes),reflection=pick(feed.reflections);
  if(prayer)document.querySelector('#mcPrayer span').textContent=prayer;
  if(quote)document.querySelector('#mcQuote span').textContent='“'+quote.text+'” — '+quote.author;
  if(reflection)document.querySelector('#mcReflection span').textContent=reflection;
  document.getElementById('mcInspireStatus').textContent='Online inspiration feed updated for '+new Date().toLocaleDateString()+'.';
 }catch(e){document.getElementById('mcInspireStatus').textContent='Some inspiration content could not be fetched. Please check your internet connection.'}
 try{
  var verses=['John 3:16','Proverbs 3:5-6','Philippians 4:13','Joshua 1:9','Psalm 119:105','Isaiah 40:31','Romans 12:2'];
  var ref=verses[day%verses.length];
  var vr=await fetch('https://bible-api.com/'+encodeURIComponent(ref));
  if(!vr.ok)throw new Error('Bible feed unavailable');
  var vd=await vr.json();
  document.querySelector('#mcVerse span').textContent=(vd.text||'').trim().replace(/\\s+/g,' ')+' — '+(vd.reference||ref);
 }catch(e){document.querySelector('#mcVerse span').textContent='“Your word is a lamp to my feet and a light to my path.” — Psalm 119:105 (offline fallback)'}
}

/* MCLASS AUTOMATIC SEASONAL & COUNTRY CELEBRATIONS */
(function(){
'use strict';
var countries=[
 ['UG','Uganda','Africa/Kampala'],['KE','Kenya','Africa/Nairobi'],['TZ','Tanzania','Africa/Dar_es_Salaam'],
 ['RW','Rwanda','Africa/Kigali'],['SS','South Sudan','Africa/Juba'],['NG','Nigeria','Africa/Lagos'],
 ['GH','Ghana','Africa/Accra'],['ZA','South Africa','Africa/Johannesburg'],['GB','United Kingdom','Europe/London'],
 ['US','United States','America/New_York'],['CA','Canada','America/Toronto'],['IN','India','Asia/Kolkata'],
 ['AU','Australia','Australia/Sydney'],['OTHER','Other / International','']
];
function localCountry(){
 var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}
 var map={'Africa/Kampala':'UG','Africa/Nairobi':'KE','Africa/Dar_es_Salaam':'TZ','Africa/Kigali':'RW','Africa/Juba':'SS','Africa/Lagos':'NG','Africa/Accra':'GH','Africa/Johannesburg':'ZA','Europe/London':'GB','Asia/Kolkata':'IN','Australia/Sydney':'AU'};
 if(map[tz])return map[tz];
 var lang='';try{lang=(navigator.language||'').toUpperCase()}catch(e){}
 var m=lang.match(/-([A-Z]{2})$/);return m&&countries.some(function(x){return x[0]===m[1]})?m[1]:'OTHER';
}
function easterSunday(y){
 var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
 return month+'-'+day;
}
function occasionFor(d,code){
 var y=d.getFullYear(),m=d.getMonth()+1,day=d.getDate(),key=m+'-'+day;
 var fixed={
 '1-1':['🎆','Happy New Year!','A fresh year, fresh opportunities and new beginnings.','newyear'],
 '2-14':['❤️','Happy Valentine’s Day!','Celebrate love, friendship, kindness and appreciation.','valentine'],
 '3-8':['🌷','Happy International Women’s Day!','Celebrating the achievements, strength and leadership of women.','women'],
 '4-7':['🌍','World Health Day','Wishing everyone health, wellbeing and a brighter future.','health'],
 '4-22':['🌱','Happy Earth Day!','Let’s protect our planet and build a greener future.','earth'],
 '5-1':['🤝','Happy Workers’ Day!','Honouring the dedication and contribution of workers.','workers'],
 '6-5':['🌿','World Environment Day','Small actions can make a big difference for our planet.','earth'],
 '10-5':['📚','Happy World Teachers’ Day!','Celebrating the educators who inspire and shape tomorrow.','teachers'],
 '12-25':['🎄','Merry Christmas!','May your day be filled with peace, joy and kindness.','christmas'],
 '12-31':['✨','Happy New Year’s Eve!','A moment to reflect, give thanks and welcome new possibilities.','newyear']
 };
 if(code==='UG'){
  var ug={'6-3':['🙏','Happy Uganda Martyrs’ Day','Remembering the Uganda Martyrs and reflecting on courage, faith and conviction.','martyrs'],'6-9':['🏅','Happy National Heroes’ Day','Honouring the people whose courage and service helped shape Uganda.','heroes'],'10-9':['🇺🇬','Happy Uganda Independence Day!','Celebrating Uganda’s freedom, unity and future.','independence']};
  if(ug[key])return ug[key];
 }
 if(code==='KE'&&key==='12-12')return ['🇰🇪','Happy Jamhuri Day!','Celebrating Kenya’s independence and republic.','independence'];
 if(code==='TZ'&&key==='4-26')return ['🇹🇿','Happy Union Day!','Celebrating the union and people of Tanzania.','independence'];
 if(code==='RW'&&key==='7-1')return ['🇷🇼','Happy Independence Day!','Wishing Rwanda peace, unity and progress.','independence'];
 if(key===easterSunday(y))return ['✝️','Happy Easter!','Wishing you a peaceful Easter filled with hope and renewal.','easter'];
 if(key===easterSunday(y).split('-')[0]+'-'+(Number(easterSunday(y).split('-')[1])-2))return ['✝️','Good Friday','A day for reflection, compassion and hope.','easter'];
 if(m===12&&key!=='12-25')return ['🎅','The Christmas Season is here!','MCLASS wishes you joy, peace, love and beautiful moments this festive season.','christmas'];
 if(fixed[key])return fixed[key];
 var weekday=d.getDay();
 var daily=[
  ['🌞','Sunday Reset & Reflection','Take a breath, appreciate how far you have come, and prepare your heart and mind for a beautiful new week.','daily-sunday'],
  ['🚀','Motivation Monday','A new week is a new opportunity. Set a goal, take the first step and keep moving forward.','daily-monday'],
  ['💡','Technology Tuesday','Explore a new idea, learn a useful skill and let curiosity lead you to your next breakthrough.','daily-tuesday'],
  ['🌿','Wellness Wednesday','Pause, refresh and care for your mind and body. Small healthy choices matter.','daily-wednesday'],
  ['📚','Learning Thursday','Ask questions, share knowledge and turn today’s lessons into tomorrow’s progress.','daily-thursday'],
  ['🎉','Feel-Good Friday','Celebrate your progress, appreciate your people and finish the week with positive energy.','daily-friday'],
  ['🎨','Creative Saturday','Make something, explore your interests and give your imagination room to grow.','daily-saturday']
 ];
 var season=m===12?'Festive December':m===1?'Fresh-start January':m>=2&&m<=3?'New beginnings':m>=4&&m<=5?'Growth season':m>=6&&m<=8?'Mid-year momentum':'Season of progress';
 var theme=daily[weekday];
 return [theme[0],theme[1],theme[2]+' · '+season+'.',theme[3]];
}
function applyOccasion(){
 var app=document.getElementById('app');if(!app)return;
 var code='';try{code=localStorage.getItem('mclass_celebration_country')||''}catch(e){}
 if(!code)code=localCountry();
 var d=new Date(),o=occasionFor(d,code);
 var bar=document.getElementById('mcOccasionBanner');
 if(!o){if(bar)bar.remove();document.body.removeAttribute('data-mc-season');return}
 if(!bar){bar=document.createElement('section');bar.id='mcOccasionBanner';var header=app.querySelector('.header');if(header&&header.parentNode)header.parentNode.insertBefore(bar,header.nextSibling);else app.insertBefore(bar,app.firstChild)}
 document.body.setAttribute('data-mc-season',o[3]);
 var options=countries.map(function(x){return '<option value="'+x[0]+'" '+(x[0]===code?'selected':'')+'>'+x[1]+'</option>'}).join('');
 var decor=o[3]==='christmas'?['🎅','🌸','🎄','❄️','💐','🎁']:o[3]==='valentine'?['❤️','🌹','💗','✨','💐','💕']:o[3]==='newyear'?['🎆','✨','🥂','🌟','🎉','🎊']:o[3].indexOf('daily-')===0?['✨',o[0],'🌿','⭐','💫','🌼']:['🌸',o[0],'✨','🌿','🌺','💐'];
 bar.innerHTML='<div class="mc-festive-decor" aria-hidden="true">'+decor.map(function(x){return '<span>'+x+'</span>'}).join('')+'</div>'+(o[3]==='christmas'?'<img class="mc-santa-cat" alt="Santa riding a festive cat" src="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABUOEBIQDRUSERIYFhUZHzQiHx0dH0AuMCY0TENQT0tDSUhUXnlmVFlyWkhJaY9qcnyAh4iHUWWUn5ODnXmEh4L/2wBDARYYGB8cHz4iIj6CVklWgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoL/wgARCADWAUADASIAAhEBAxEB/8QAGQAAAgMBAAAAAAAAAAAAAAAAAgMAAQQF/8QAGAEBAQEBAQAAAAAAAAAAAAAAAAECAwT/2gAMAwEAAhADEAAAAePJCSQkkJdXBGJqRWedDKplpr1Z6ZgbkdHKLTbn0bTucxaF3mspdyUuWBn0Z4zJcmxYGBUkJJCSQkkJJCSQu6KCMTmmvynndjp0Ji6aX2cZhydtGxJ74VFBnW5IFc1YsqjUSKz6MwhDkosSGqkhJISSEkhJISSFmJSmYtzsit2Ooq1IZVGS2PwRvqu4fV3wbm3EylGvlNXr4vTXZaXXCcenKiEuUixMQZdVJISSEkhJISS5bISmjYs50IZJqiqmjSQXLZUz1jB23ntYg9ednC6vEaG4c3uZjZcMUQsqW4LE0yhdMFAoxKklSSEkhLq5bKinQro51G9OaakoSCQ3myLJrqblHrznAQhZNmZrDJed2YmyR0xFK2IM9Nlih1qTKLl2LohJJKly4ly1hS50KxHPcgq7zuVa2uXcib9ZobnbeV43c+WNUc2mOUyx2begxcNWYxFWeywcmnOZlPTYoTFKu7KuyKsiULZU0tbxbTZitVXTYx9LWFhq5+Wa3Bmme3UnM0Indl6muSMmpLNa+Z0THGLylkdZeqTLnAvdmXIjSixImKXZWsIoDAaSykBVmqhcgX2uUyzo8i1rZLudTKdObwzuVefIRpzXnobNqcs+hyc9OjfM6SQmKuct6YtqJKKzuTYoDBNNmxc49HMZmHcPZnNV2Zwefp8rUQ4VwJrZSA1LN+/NkV+XLoR2U4adOLNNu3q6C4ef3lSc9oZpeldXcrU5es506FIgXAan52LrTVi7YQsmnKlrbsTzOtyxZqIti9hknURLlpBpmaEsaqhLeu12dHjdI2SjF87oJzpOm2ohewNTArcoxDqBFGBqxouLO7IQQZQiFm0UckOmJl21cOXUXmtNpiz9Hl2TSeyOaPQzC9OZ1dHXk0DMziMjTRK4s1mlYMRKtiK5zFONL1wtS5Kd1YKrUOZmIdShHUmh957TTecleAQbFQaKwIo7TezEw1XnOtFpMpOmoxA7OpEihDc52azylDSUauJcBC1kChS6AaOgoZaoj7QSutFjqVQ2l0MtVmgs5Gk8xmhuQ41TLStzWqyBQEKRDKRTOSCkiiuQWEiCMlDJEq5C7kLuQlSFSQlyFnIpHIEUhdSQtclLGRP/xAAoEAACAgICAQQDAQADAQAAAAAAAQIRAxASITEEEyAiMEBBMhQjM1D/2gAIAQEAAQUC/JT+diZH8Ehj/TRQyyJSMn1ORz6x+nkxenxnsQOFFbRWpDH+khDu8sT7zjHG+XBnCTbw08OOKLPdR7jFJST2nUiRIY/1LZBRlHlS5cZRkOXLNJvlHqJxOk8d29eCXQl1IYx/px6bFD24vIz7SIuUiGN2nji1IROLaj7iklRJnuVI/wBKPRMkMf6KEOHaijJOPGeSEl7o5dcr1dGGXKOmZ20zFk5oUyTGMf6SZfbk3rwch22t4p8JRfQ/GZv3BdOGS1yGxj/TR18H8Iq3/wAUx45RXglNRJPlISF+wlf4PSx6EPslghJz9NxK+NDRWqKK/NFW5dLf8YnqHUCT4x59LIms2T63fyaHtR6aH+W6G/ixLUJKUSatZZpwXKBKXLaEeEn1fTvVfaXiQx/pJEYuQvTC9OkcZHqOfCSsf+EhrS6IrrJ2KX1Tpf6KahCKlGqGMf6Kxy5QwRR0ieaMB+okxZpkfUJmPAlKTuWOFpwJxMdNzXR5HIiOL5YHyhNy95jH+Ct1qt+mxalJRWTO5fGORrH6eHJyyRgl6lMySUiL+0J81kXZ1E4SZjSiPx/6RkiQ/lRZevOvJW8Uk4TyKKnNzev6RxSkSxygRn7eP++y5HBxJwZj8qpLhFihGJ5LyQanOTVxUiQ/itxoo4jEiTPJSFZKOr1BWY8FbzY+EvBDJITsm0oyduMmnCalrwOpKKoYxj+L3BI61JCIYrMqjEV2Py3Srlr0sfqZM6ie7kke5zxeSMRzUYyk8ksWPiZMXfaccrPcUiMlpjGP4KNnDipR74iWr1BW/wCZPKHIj25C/wAowv8A6vU5GheIf5mhfUlkG3J4EluWNSJYGKD5KKitMY1qtRLGUUUUcRdEnSabb7FSP60qptKNLDPi80LYvNjkWR6WJtkZXv8AnaMfKbooaGhoorS3RRQkVpk23KPkox9nEyroqov4JC7P9GJ9afQ0hPVDiNDRRW0ISKK+DJQsnHifxL7xS1Il1JRtT8eNca1/V2Y25PHk5vUobsTKHEcStIQkLVlll7aTOC1ZepQ7iqU4/Uw4ziOCJQpMn1HF1DVjjZ2jkchTORdp6RFHgchy25Ue6hZDmciyyyyy90vgxRScu5x8X8PI4jjtNl6iQ8Nj+Eo2cBRrVllllllllllllll6TORyFIvfkkMsvSYmctrT3ZZZZZZZZZZZZZZZZZZZZZZyORy7kxll7v4JjY/17LL22P8A+O/h/8QAIREAAgICAgIDAQAAAAAAAAAAAAECERAwEiETQSBAUWD/2gAIAQMBAT8B+NYWOR5EN7oyKO1hlLckJpCRXZxtEo1iPbJLWhY7HibXvEShrUsRLGKVobt4TZetFl3h99I4qObTWyy8NnIjGxRRKH4SaxXvchSOVds8mY3Q01vvKjZKXpCkdfUW9/w3/8QAHBEAAgICAwAAAAAAAAAAAAAAAREAQBBQIDBg/9oACAECAQE/AelRUHwenG7eHTUWTVVUiDyn/8QAKRAAAQMCBQQCAgMAAAAAAAAAAQARIRAxAhIgQGEiMEFRMlBwoXGBkf/aAAgBAQAGPwL7SytfU5he1Eb4EhuECzOh5WX9pwZZWV3TtKlMFbfhw69JrPQkIAKb0s6axRfRKd9u6KcYnVlm9LgU+TmvSWKbEMwqKMsu3E0EymTAITHabzuXU08KOzNIXVuba2C+SZ3oXT7t+xm0OXTgxu47AFHT+E7qO2+0fQ9AsuE30ToB0Tbb9IXUV0khe0wEKJACw1ZTXLXmjetoxC6pNOVEK6bGib4fCurVymaOaWcqcTfwn/adYhs85/qrYbVmmIf4nNgpVl0pyuaNZNhDlS1IUjYzQUnTZSFyU+KSnCkJ09qwKXdNZM+zhSdL45q4808Ucq2p+zHYc9jNRhJV0c1xSU5pN1mw3pxSNnNI0hZRR2coGz+FKtTmsqCrIBm2cphqINin1udN2KcmBs+KcKFbRJ0ypXrCoEboBcK2h9HNXPxCcxhUW+gNMx0DChhUaIU9+e7bY3/EX//EACYQAAMAAgICAQUBAQEBAAAAAAABESExEEFRYXEgMIGRsaHRwfD/2gAIAQEAAT8h+whCEYKlgT/YiD4mCaeQyEicISwYuR6+hMf30IThgrmu2mXOm1Y1fn2QmbfCM08qjZOjpEkdC352KbTHdb+mNthiCEbsG+xW4f0Jj+8hcssRL8htT46Is0WvQ6qLE+A1S9IyJstl5MU/ZDQ3gNFsOmxi934ZifJKjJMb7Gv0Jj+8hCK1ock23nVGHkPt6JZnD9CSrJNGUsjB2SYjVt6G/wDpjsEmOliknbTIwmWoMm6p6Y17n0sx/eQhDzqfGyL4PZ+UlNE2MPYkt7CzsFrcnbfRQQC3mozHOnkRIS8pGSJ+YexS/wDAtpvH0k/vIXBaIkkysir8vyzSj75EllrQkSWF8l2UvA6OiiZqsER9iYuMfiPQ8iqnE2WMRM7RYfkf3kIRA6ryPshZ0qKbL+h44DQNkJJGPNGUPDKoUh5FBdNcM6NGOwMj+gDGiEJ9xC4Nr2yLr9htvFpowy9iw/bOjC7GrrWJ5lb8FWUZeMWMw1jCyQHheGNDQ0QhBr7SEIsQ3Rjo18msGssWXWbdFoxtmQ63hDZsKly2ZC38iqu8PA54QhCoiMNcjDQ19lCEfBobYkwNz5NZGx9PJjgynYvqkUqhMnfTsl9IfSW+/XAhCQkLwRXoUaEini698SDH9hCELo4LRiy+DDHkyhITwUhOtsVVP+ClbXjwyykmOhOObf3go0qMoWMYL468mLDV+ohrBBeD+uE46GzZoRYhuldmPoPfT6Q1GSx+2zGy8QWDBE7bMBhJcvwM3mnkhTcGiYvolZNexKkssabZyNw5hmD2nrpjyvv6Gf0whCE4k42Nm2JpkvSFtIoYSSOwvgjqiG3/ACYk/KGdjBSyaWFRl00HzR4cMdPQ7fZvpwWKoUat/gSnF6Azr/UaF2SvGKpIXD7QxBhdeRBeD5hBISEEiDEGHx1vw4qGxhp8uN5f6PbX0a2/wVbtfgKb8IZ1S9DDeD2oQoaa8bFRaH4xPCPIu5Ruw+BZ5Y2U5MOcGiHI+IJCXBwKuy+hYZQ8GQ36G/Ac6PW6hZtlC2OkL9I20kPMdGvkyadi/NCHPUhJO2nkkwCWn5RZwjJEajy5RqhqZXEjUYcG5Th7IckMkobkfEEhBsbFfsfihM85Nss/+qdEI2F0ZEXZobupldUdHgqUy2Kfc8FxgeVGKjY/wKP5Z3YRFRu0DarDpH/mjS9Gx5G26MmqxhuZ8QSKbiDTXFOclXpG11+jwi48i0Fr5YzYKFxg9mRcIJ8uhqOInXbwhvyfpgFlQvUMegbIRE8UaULpds/nEJSh4Cg77UzvJtNsTmNsZXYf0gyCQzBCXBsuNIQEo69lm9kW/wAG4Ibsti6RYIwWLOTyaErYr4DKEuxUmbESdYXp+CcF5PYlk0z/AA8unXkr3liesKGxXgIJrF4FGWU8CCM0774aEE4GuCGjJM+RcKCsPay3xQ1koRfH0O0n/g/GIZaFVf8AQdILD/gzrLXmMha35GdCZvLGVOv6NtSFau8P0PIqXJmb4f6cX9FR8CGE+EEEKiMIg5PoYtRMTstEf+RI+jojU9tlZn4pUovCH4WiGO/oPUCbfcBc4gs+yCDYaTOpKITTI+gV8aFwTkIa4vDc6WkNpvbHjzNl0g6AsFqH6DMMsSF4TsVsRcLfl4H46/o1EhDfgCi4dFBLgIwxydWhYS8ifJaPkGFwXgQs4Lm2jZvUZdCSSwKdH+hulOC2l0scMsfhGk/Y0h4JoMQFkkhRPgvLBj0jASFsIQjIbi40IEopoTfkrFplg8BZwadcGH9AJC8Z7F+PohrJSFo8DxDIvCY4mRPXA1NGUomLOuhlDDIMlGbYhcK2NRBwvrQRX1fvgT41weQSiYmNL5GAw+FPkW7KLg4hhsb5H94AAQQQRQQT30NasjWWn8l2OPgTExClEyIiZ3wbGxsbGylKUpSlKUpSiYmJiYguClnAw2XhCEIXLGMYx/fQhCFy+DHx/9oADAMBAAIAAwAAABAAAA8XJaj/AOfCGN2pEAAAAAAbQaFj1Zd/aTqTgAAAAAVlWqHYa1+t0IaTDEAAAASS0IH0K2Wav9mJoHHAAAvWYwPusR3W63J24vjHEvP1Oz5M408e7ThphUE7Dffn8orQuTaNyVaUn0YDeWEfOWJRk0lEli2kCOa3SZTFnFLpZu2heqzPCpfnCV9CxtxZmfnLxtpIWA6PG0dVXJZ36OFjHxgUqCP5aNuWKo0qzyE4GrbxdLsSuHCegbkw3Iscg0chryxUDcD8c/Aj/wDww4w4IPQ/P//EACERAQACAgICAgMAAAAAAAAAAAEAESExECAwQVFhUJHw/9oACAEDAQE/EOhMpp4lBbEHuK4gOo8PiIBELcvARFLuZMJJTUeHwhwB4I76itIPMzfg1BshDifXhIIIKuCI9wU1LoOAavEFNzLeoF4iSu5DAogotjQua5/mDYS4ZUAyzFlROE6nGgRa+pd7iZEW8xqAmZiPfF9GPQhSVdyiriy1UTaYE1DC/wBZQAMy6iqpz9TUe+oq7iLzA9Sh9jL3qLbfFi+OcxXD0rupy8lk6lvwSvDEeo168F9DoKFcqot+cErpfFSuK6VxfF+G4v4n/8QAHxEBAAIDAQADAQEAAAAAAAAAAQARECAhMDFBUVBh/9oACAECAQE/ENGMSLUC4KXIeqxjACWztweRUGzF+TGLTC77G4cg3KjyD5sZWAwHDLgy5fgxl3giVDhLjWl4HZlSsfHWWuGd0XuCHgEqNPiKw+jAiQ/MED92cmanXDOp/iHfnwXa8cMLA+2MKkN6laMuXrdBRvergiy9rzel4rFZrF6VA/k//8QAKBABAAICAgIBBAIDAQEAAAAAAQARITFBURBhcSCBkbEwocHR4fDx/9oACAEDBAQ/EPqIeBhgmTcG2E44bOpnNIaikWpC6jYKVnqD1cNLMkfwCCKpDBuWAWz1KqRyOT6nP8hCCGWQwgsu1pCSkDkUHZ8zGAgLQYqVLPZSXXxAGkaBUIjXUbMDgDUKtMzC19ofmPbX6iL6Y2Q0wfZKptBHqFxolDknHMAqBe3iYqfTT/IQQwT0LeIrMTGlBgAgC239oNCqyXH/AJULLSym0PMpyeJYG4Lly6RSGqsCgeoqWBs8QO4HqpdcTasOQFPtFS8mzkhlZjqgtiLBcKsi/wBxFbg4CKLwfg/yHgYYIsLw1LICbGVnqW2aLdpxG4gVMlWdExZwQcWb/cDZD5grebTfARLqk73CbQzCIwVf3ShRguwtgKFqC0FdmwafcwSxgQ5cwmByN4+nqWiPUdEFRxRfzBCCGGZhIsb6S9L7S3h/7LW6TWV8RYtsY0iBAYByfEuJjZLzlllSLsURQ9FVmj4lOEV4bqMyMXzK6Vrklpkw0yH3gGCtmV2y+3KkojReoixebeXTHzCqPv3BSnUWYvI/yHkEuB3EWZdbJHQFRZo/EcVBgGQRipcsY+0CiUqizUMoK8zNcblkhW1pe2KrNF8VLwqNlwEK411LsXEch6ldywgZEN3G0YMqMA8+5tD94yxNF1Ly9+aIIkSV/EeVzZuqiAKS4rURC44HEuqX4kLXd6cvwQjQPZRfwTnw36IDGJg4t6hssESXhuj8S7YGrQ4gGokEPSsfCo2HxDjAcJAdNOTmWax6JZFcEPgYYYT+Eh5aLSgdsHw7fGT9Q4A9u38SgS9dH4lAt/BzFXk6Opoui2HI3qNVCO62wk01BEXMuDGAa04cmIhTq9TXQKSWIWwOHM+YxBBxbg+jxll8BIn1n0BFj9odfA4dsrTai6N8sWux4JZ9RmZ9txFZB9MsK3wEErSvhOYk9zAwCmxImdXGIHxH0xzbf+xCdEDzC47oLY6pKZV5T6yqVeBI/QQIEEEEyqXmbwVMiFnyvmWMbf1CskRtZiDvKYQcQ8U3HEGTwzKCnoMTEtvmsINMFuRODaOJvLr3FD5ouA0O/cyZbz9e5So+ALzL+tWr/wAcSt8ZgieSVAgQQQYZYHCtfM5VtcvzBLEVtGiDDwbg5V9pkWP0KO2NhWQ9RRbEfmAq7hKtHIuKgCQ7Lsse/kgIad5X2emXVasMRKVh9cPcXDHB4jJlsRPQTEy3sIlklmmn9Su3TQVhINL26TV9QKCc80q4iGUEyOPAIIkqBAgQIQQEulLX0RbQaY3MBYfKY8WB/GJWQbawQGyT7ZYEN7xMGlO9S26wxNtdVMNMwbSjON7mAIvLfg/xLhXUvWJxOTaGbXQ6/MEychS5aEC26MDRSqcyntD8RI5CBPuuk9TKgweYs1G5QBe7mdwbghjAgQIQQQeBIpMpICoBg0QsgFXAEUQbyXIuynBDS6kFS4H7gYAo4d5gXYewEOwRKchG+Et3xvcS2kUXF4gzqClDBZKLTYDIuJpmGgr4RhYY9QKAc4WZzLwYXLxg1A2TcVh+6NqQEVZ69wQFmOplqBgwMKKb3yzF4DDElQg8D0+AXSR4xDZH1lPDLhQVG5iDWmT9wobN9xsIDaxd7Lmy7VVTau2BoX1DWLB0NSzKp4EvWrOOXMz8J9zL70nL7E1k7tfqYQb2LKLIOhkcf9lKQDJUZBrpBtW8wTMecco4+WCAn9kT/cVmOR3DwFc0YuVpxh5vqDbMAXOfin0BMLgPNk4R/wAzIxl+4GhLJfEfzAwVTA7W9Mx1ZL+RFIaoR0kpg9e46Zl8EsnRzB4Ax1FobhRU20wzLOXBECJ4vZDMRdf8jLgcp2gdSvnUIGfymSNM4cTMc2xPTMfIBMIOn5lDGppoX1LwscVxEAcFMQUc5ayS5sXb/uWxb86w8HldQ6riXOYTW/SQhq0mEAD1DVPkJUbxCXQvuNUtBu4E2XcwBvZzN0L2w4aDmPg4g19rFIL4BD9HDxIVoKCIahHY6hjC8C4XRHarLeeIYFWaqpQ4NylGnHfqUuWWniFAWr9oW2Q2HDGjghbh+0ADFW4LQLgQqX3cuj350h4rJc+Ifl+ZVl7qMsH4agAD7xA5aeqEQbVWxB5V2n6lR23RGAHo1A1I4I1Jy3CVz9OJR2XNkca0PUWwuojn/QncELUdR9bR8scRXLOSCJilHti4CodYuCaByEBrcY4HFGlo81KfizPr0REcqrQynJTbcPlwPR8ygIsoFrEYL+XEWPAwwZhj4LAGWNaWtvLEzYDLUoBGOpdsmcrgTLg4Irnp+4jklaC01N6h4a0LCGrHmOmn2l4c+mGGz9QK3AaCFgFdyonBH5uUzlu5qNQX7j3gxuwtIHuOHLa14c1us/uVIPXiCEMmnD2vqWBX4liy3Lx8RUvcaFVK6L75JVjbaiXVPNRdTOxRFb7RPovyeNjeVzLiVWCOUPFJDqaAr7TlpUonc/mOGjuHU0ryxyafaRViu1bKBUXCRjmFWy2PUUitDfcVKl/pG5LWFQHXuOOSm2ajsXDt2wjentuphmvbf/EUoXYsywLgdQtNY/EKF7dQjfECvMlWOf8AsBXgQvcWNn1BOyvK7lnleBBPcQwBKXUrdWAWVBkvqZEKpj0wFyD0cw6Epi4orHoOJWkGIWNdINRwzvQgCixcXC0LLpwP7iiCO7GoB9XLwEsD+DuOLplwfMZ3X9TI4+0uPTLLlnJcIAQcBiAZCLE9E9c9M9cfSKbweGyAOIe2BwJY5GIfmERHUNiK0HMN9YOp25WkZ2gLh2xvuUFf0QHvcLkNyyKzRUN0LRynfUWFtv1EhYrggQQ2KjJqtXL2nQjheJdYNPeX+6Y5gKBy1uL/AOEQaZmEjgjwHJm+uMQrBcMBw1E6lRqVvgZbXipLiekessM49TAsiVwWwGznqdWYpZfebFJhwCAIKHt/UAJcK4JjHf6JcheQEbVXcWEAbuXuIaedpXAoOo+TR/URA/PuO4Je6h0SrbLaGu2Un6gHcPfQsuoJ09xGG4LmC1LTLCeYVnKUEe/AXMapUdwKlpivn8xO4CMMvVAl2DuAAcu4hpahZqK61BSuJSfOEo3KVuXZ8RD72pCj7ReDncXOOImEMyX87gWRygdKoD4QLnn9QuUQVCJBZBULqW7FPqK6mOW5l4e5blYpkICykxoxxFV4J0gldSuRaaIhGaeyFLdrzB1RrrEfaPv4nvD38HshTmb78flH3ntjGSKAXE7hWsYgtW+0VpudkHXMITQhszNKOY+3gqmCla6uNmgPBwXKDnMzz2eFh8Fhgggkk+j2X6I/b5GtExUoLgGFnEP2kBBZNPln6BxJ4RblzaMuOoi8fVQDL4iSSTxsssv8GqgQmYsYmHyzAxR5iijg4jH4uOKKLLgwYMGDBixYsWDBiiiiigstiijzHFn/2Q==">':'')+(o[3]==='christmas'?'<img class="mc-real-tree" src="https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=700&q=85" alt="Realistic green Christmas tree with warm lights">':'')+'<div class="mc-occasion-art" aria-hidden="true">'+o[0]+'</div><div class="mc-occasion-copy"><span class="mc-occasion-kicker">TODAY’S CELEBRATION · '+d.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})+'</span><h2>'+o[1]+'</h2><p>'+o[2]+'</p></div><label class="mc-country-choice">Your country <select id="mcCelebrationCountry">'+options+'</select></label>';
 if(o[3]==='christmas'){
  bar.style.cssText+=';display:block!important;position:relative!important;min-height:270px!important;overflow:hidden!important;background-color:#103d2d!important;background-image:linear-gradient(90deg,rgba(2,24,17,.48),rgba(2,24,17,.08)),url(https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=1800&q=90)!important;background-size:cover!important;background-position:center!important;';
  var tree=bar.querySelector('.mc-real-tree'),cat=bar.querySelector('.mc-santa-cat');
  if(tree){
   tree.src='https://shop.watsonsgreenhouse.com/cdn/shop/files/3_c1b42872-b942-4a5d-9a87-6bf29d9f7cfa.jpg?v=1760037711';
   tree.style.cssText='display:block!important;visibility:visible!important;opacity:1!important;position:absolute!important;z-index:20!important;right:8px!important;top:50%!important;width:clamp(150px,20vw,235px)!important;height:94%!important;max-height:245px!important;object-fit:contain!important;object-position:center bottom!important;transform:translateY(-50%)!important;mix-blend-mode:normal!important;filter:drop-shadow(0 0 12px rgba(255,215,110,.8))!important;pointer-events:none!important;';
   tree.onerror=function(){this.onerror=null;this.src='https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=700&q=85'};
  }
  if(cat){cat.style.cssText='display:block!important;visibility:visible!important;opacity:1!important;position:absolute!important;z-index:21!important;left:0!important;bottom:0!important;width:clamp(210px,28vw,340px)!important;height:auto!important;max-height:205px!important;object-fit:contain!important;mix-blend-mode:normal!important;animation:mcSantaCatRide 12s linear infinite,mcSantaGallopBounce .34s ease-in-out infinite alternate!important;pointer-events:none!important;';}
 }
 var select=document.getElementById('mcCelebrationCountry');
 if(select)select.addEventListener('change',function(){try{localStorage.setItem('mclass_celebration_country',this.value)}catch(e){}applyOccasion()});
}
window.refreshMclassCelebration=applyOccasion;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',applyOccasion);else applyOccasion();
document.addEventListener('visibilitychange',function(){if(!document.hidden)applyOccasion()});
setInterval(function(){applyOccasion()},60000);
})();
