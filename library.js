/* MCLASS FREE STUDY LIBRARY — curated open-access learning books */
(function(){
'use strict';
const books=[
{level:'Nursery',subject:'Early learning',title:'Early Childhood Education Resources',source:'Global Digital Library',description:'Illustrated early-learning books and stories for young children, with resources in multiple languages.',url:'https://digitallibrary.io/'},
{level:'Nursery',subject:'Reading',title:'African Storybooks',source:'African Storybook',description:'Free picture storybooks for children, including African stories and multilingual reading materials.',url:'https://africanstorybook.org/'},
{level:'Nursery',subject:'Reading',title:'StoryWeaver: Children’s Storybooks',source:'Pratham Books',description:'Open-licensed illustrated stories for children, available in many languages.',url:'https://storyweaver.org.in/'},
{level:'Primary',subject:'Mathematics',title:'Primary Mathematics Resources',source:'CK-12',description:'Free lessons, explanations and practice materials for foundational mathematics.',url:'https://www.ck12.org/student/'},
{level:'Primary',subject:'Science',title:'Primary Science Learning Resources',source:'CK-12',description:'Free science learning materials covering life, physical and earth sciences.',url:'https://www.ck12.org/student/'},
{level:'Primary',subject:'English',title:'English Reading and Language Books',source:'Project Gutenberg',description:'A large collection of free public-domain readers, stories and classic literature; choose age-appropriate titles.',url:'https://www.gutenberg.org/ebooks/subjects/search/?query=children'},
{level:'Primary',subject:'Social studies',title:'Social Studies and Geography Resources',source:'Wikibooks',description:'Community-created free learning books and reference material.',url:'https://en.wikibooks.org/wiki/Subject:Social_sciences'},
{level:'Primary',subject:'Agriculture',title:'Agriculture Learning Resources',source:'FAO',description:'Free educational publications on farming, food, soil, water and sustainable agriculture.',url:'https://www.fao.org/publications/en/'},
{level:'Primary',subject:'Computer studies',title:'Computer and Digital Literacy Resources',source:'Wikibooks',description:'Free learning books about computers, information technology and digital skills.',url:'https://en.wikibooks.org/wiki/Subject:Computing'},
{level:'Secondary',subject:'Mathematics',title:'Mathematics Textbooks and Lessons',source:'Siyavula',description:'Open mathematics textbooks and practice materials for secondary-school learners.',url:'https://www.siyavula.com/read'},
{level:'Secondary',subject:'Physics',title:'Physics Textbooks and Lessons',source:'Siyavula',description:'Open physics learning materials covering mechanics, waves, electricity and more.',url:'https://www.siyavula.com/read'},
{level:'Secondary',subject:'Chemistry',title:'Chemistry Textbooks and Lessons',source:'Siyavula',description:'Open chemistry resources for school learners, including matter, reactions and practical science.',url:'https://www.siyavula.com/read'},
{level:'Secondary',subject:'Biology',title:'Life Sciences and Biology Resources',source:'Siyavula',description:'Open biology resources covering cells, organisms, genetics, ecology and human biology.',url:'https://www.siyavula.com/read'},
{level:'Secondary',subject:'English',title:'English Literature and Language Books',source:'Project Gutenberg',description:'Free classic novels, plays, poetry and other public-domain reading material.',url:'https://www.gutenberg.org/ebooks/subjects/search/?query=english'},
{level:'Secondary',subject:'Geography',title:'Geography Learning Books',source:'Wikibooks',description:'Free learning material about physical geography, people, places and the environment.',url:'https://en.wikibooks.org/wiki/Subject:Geography'},
{level:'Secondary',subject:'History',title:'History Books and Sources',source:'Project Gutenberg',description:'Public-domain history books and historical primary sources from different periods and regions.',url:'https://www.gutenberg.org/ebooks/subjects/search/?query=history'},
{level:'Secondary',subject:'Economics',title:'Economics Learning Resources',source:'CORE Econ',description:'Free, research-based economics learning materials with real-world examples.',url:'https://www.core-econ.org/'},
{level:'Secondary',subject:'Agriculture',title:'Agriculture and Food Systems',source:'FAO',description:'Free publications on crop production, livestock, food systems and agricultural development.',url:'https://www.fao.org/publications/en/'},
{level:'Secondary',subject:'Computer studies',title:'Computer Science and Programming',source:'Open textbooks',description:'Free computer science and programming books, including introductory topics.',url:'https://open.umn.edu/opentextbooks/subjects/computer-science'},
{level:'University',subject:'Biology',title:'Biology 2e',source:'OpenStax',description:'University-level biology textbook covering cells, genetics, evolution, ecology and organismal biology.',url:'https://openstax.org/details/books/biology-2e'},
{level:'University',subject:'Physics',title:'University Physics, Volume 1',source:'OpenStax',description:'Calculus-based university physics covering mechanics, waves and related foundations.',url:'https://openstax.org/details/books/university-physics-volume-1'},
{level:'University',subject:'Chemistry',title:'Chemistry 2e',source:'OpenStax',description:'Comprehensive general chemistry textbook for higher education.',url:'https://openstax.org/details/books/chemistry-2e'},
{level:'University',subject:'Mathematics',title:'Calculus, Volume 1',source:'OpenStax',description:'Free university calculus textbook covering functions, limits, derivatives and integration.',url:'https://openstax.org/details/books/calculus-volume-1'},
{level:'University',subject:'Economics',title:'Principles of Economics 3e',source:'OpenStax',description:'University introductory economics textbook covering microeconomics and macroeconomics.',url:'https://openstax.org/details/books/principles-economics-3e'},
{level:'University',subject:'Psychology',title:'Psychology 2e',source:'OpenStax',description:'Introductory university psychology textbook covering major concepts, research and applications.',url:'https://openstax.org/details/books/psychology-2e'},
{level:'University',subject:'Sociology',title:'Introduction to Sociology 3e',source:'OpenStax',description:'University textbook introducing sociological concepts, institutions and social change.',url:'https://openstax.org/details/books/introduction-sociology-3e'},
{level:'University',subject:'Statistics',title:'Introductory Statistics',source:'OpenStax',description:'Free statistics textbook covering data, probability, distributions and inference.',url:'https://openstax.org/details/books/introductory-statistics'},
{level:'University',subject:'Anatomy',title:'Anatomy and Physiology 2e',source:'OpenStax',description:'Detailed open textbook on the structure and function of the human body.',url:'https://openstax.org/details/books/anatomy-and-physiology-2e'},
{level:'University',subject:'Business',title:'Principles of Management',source:'OpenStax',description:'Open textbook on management, organisations, leadership and business practice.',url:'https://openstax.org/details/books/principles-management'},
{level:'University',subject:'Computer science',title:'Open Computer Science Textbooks',source:'Open Textbook Library',description:'Browse free and openly licensed textbooks in computer science and information technology.',url:'https://open.umn.edu/opentextbooks/subjects/computer-science'},
{level:'University',subject:'Engineering',title:'Engineering Open Textbooks',source:'Open Textbook Library',description:'Browse open engineering textbooks and learning resources across engineering disciplines.',url:'https://open.umn.edu/opentextbooks/subjects/engineering'},
{level:'University',subject:'Education',title:'Education Open Textbooks',source:'Open Textbook Library',description:'Free textbooks covering teaching, learning, curriculum and educational research.',url:'https://open.umn.edu/opentextbooks/subjects/education'},
{level:'University',subject:'Law',title:'Law and Legal Studies Resources',source:'Open Textbook Library',description:'Browse free legal studies and law-related open textbooks; check jurisdiction before applying legal guidance.',url:'https://open.umn.edu/opentextbooks/subjects/law'},
{level:'University',subject:'Agriculture',title:'Agriculture Open Textbooks and FAO Library',source:'FAO',description:'Free technical and educational publications on agriculture, food security and natural resources.',url:'https://www.fao.org/publications/en/'},
{level:'University',subject:'Literature',title:'World Literature Collection',source:'Project Gutenberg',description:'Thousands of free public-domain literary works, including novels, plays and poetry.',url:'https://www.gutenberg.org/'},
{level:'Secondary',subject:'Biology',title:'Biology: A Functional Approach (4th Edition)',source:'M.B.V. Roberts · Oxford University Press · 1986',description:'Copyrighted A-Level Biology textbook. These links locate physical library copies; they do not provide a free PDF.',url:'https://opac.gu.ac.ug/bib/13691',button:'📚 Find a library copy',links:[{label:'Gulu University Library',url:'https://opac.gu.ac.ug/bib/13691'},{label:'Bishop Stuart University Library',url:'https://opac.library.bsu.ac.ug/bib/7233'},{label:'Open Library preview',url:'https://openlibrary.org/books/OL7381646M/Biology'}]},
{level:'Secondary',subject:'Biology',title:'Biological Science 1 & 2 (3rd Edition)',source:'D.J. Taylor, N.P.O. Green & G.W. Stout · Cambridge University Press · 1997',description:'This is a copyrighted A-Level Biology textbook, so MCLASS cannot offer an unauthorised free PDF. Use one of these Ugandan library catalogues to locate a physical copy; availability can change.',url:'https://opac.gu.ac.ug/bib/13692',button:'📚 Find a library copy',links:[{label:'Gulu University Library · Available',url:'https://opac.gu.ac.ug/bib/13692'},{label:'Mbarara University of Science & Technology · Available',url:'https://elib.must.ac.ug/bib/3859'},{label:'Kampala Library & Information Centre · Available',url:'https://ksmartmarket.kcca.go.ug/cgi-bin/koha/opac-detail.pl?biblionumber=3079'},{label:'Kabale University Library',url:'https://opac.library.kab.ac.ug/cgi-bin/koha/opac-ISBDdetail.pl?biblionumber=578'},{label:'Bishop Stuart University Library',url:'https://opac.library.bsu.ac.ug/bib/7091'}]}
];
let mounted=false,remoteTimer=null,remoteRequest=0,remoteBooks=[];
window.loadMclassLibrary=function(){
const root=document.getElementById('mclassLibrary');if(!root)return;
if(!mounted){root.innerHTML=`
<style>
.lib-hero{background:linear-gradient(120deg,#102a43,#176b87);color:white;border-radius:16px;padding:22px;margin-bottom:15px}.lib-hero h2{font-size:25px;margin-bottom:7px}.lib-hero p{font-size:13px;line-height:1.6;max-width:760px;color:#e0f2fe}
.lib-controls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:14px 0}.lib-controls input,.lib-controls select{width:100%;min-width:0;padding:12px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font-size:13px}
.lib-summary{font-size:12px;color:#475569;margin:10px 0}.lib-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}.lib-book{background:#fff;border:1px solid #dbe4ee;border-radius:12px;padding:14px;min-width:0;display:flex;flex-direction:column;gap:8px}.lib-book h3{font-size:15px;line-height:1.35;color:#0f172a}.lib-book p{font-size:12px;line-height:1.55;color:#475569}.lib-level{display:inline-block;background:#e0f2fe;color:#075985;border-radius:20px;padding:4px 9px;font-size:10px;font-weight:900;align-self:flex-start}.lib-source{font-size:11px;color:#64748b;font-weight:800}.lib-open{display:block;margin-top:auto;text-align:center;background:#0f766e;color:#fff;text-decoration:none;padding:10px;border-radius:8px;font-weight:900;font-size:12px}.lib-empty{padding:22px;text-align:center;border:1px dashed #94a3b8;border-radius:12px;color:#64748b;background:#fff}
@media(max-width:850px){.lib-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.lib-controls{grid-template-columns:1fr 1fr}.lib-controls input{grid-column:1/-1}}@media(max-width:560px){.lib-grid,.lib-controls{grid-template-columns:1fr}.lib-controls input{grid-column:auto}.lib-hero h2{font-size:21px}}
</style>
<section class="lib-hero"><h2>📚 MCLASS Free Study Library</h2><p>Find learning books and study resources from nursery through university. Choose your level and subject, or search for a book. The resources listed here are free to read from their publishers and open-learning providers.</p></section>
<div class="lib-controls"><select id="libLevel" aria-label="Level of study"><option value="">All levels</option><option>Nursery</option><option>Primary</option><option>Secondary</option><option>University</option></select><select id="libSubject" aria-label="Subject"><option value="">All subjects</option></select><input id="libSearch" type="search" placeholder="Search book title, subject or topic..." aria-label="Search books"></div>
<div class="lib-summary" id="libCount" aria-live="polite"></div><div class="lib-grid" id="libGrid"></div>
<p style="font-size:11px;color:#64748b;line-height:1.5;margin-top:14px">Access note: MCLASS links to legally free books and learning collections hosted by their publishers. Some providers may ask you to create a free account. Availability and language options depend on the provider. This catalogue is being expanded; it is not yet every textbook used by every school or university.</p>`;
const level=root.querySelector('#libLevel'),subject=root.querySelector('#libSubject'),search=root.querySelector('#libSearch');
[...new Set(books.map(b=>b.subject))].sort().forEach(s=>{const o=document.createElement('option');o.value=s;o.textContent=s;subject.appendChild(o)});
[level,subject].forEach(el=>el.addEventListener('change',render));
search.addEventListener('input',()=>{remoteBooks=[];render();clearTimeout(remoteTimer);remoteTimer=setTimeout(searchInternet,450)});
mounted=true;
}
render();
function render(){
const root=document.getElementById('mclassLibrary');if(!root)return;
const level=root.querySelector('#libLevel').value,subject=root.querySelector('#libSubject').value,q=root.querySelector('#libSearch').value.trim().toLowerCase();
const filtered=books.filter(b=>(!level||b.level===level)&&(!subject||b.subject===subject)&&(!q||[b.title,b.subject,b.source,b.description,b.level].join(' ').toLowerCase().includes(q)));
const grid=root.querySelector('#libGrid');grid.innerHTML='';
filtered.forEach(b=>addCard(grid,{level:b.level,title:b.title,subject:b.subject,source:b.source,description:b.description,url:b.url,button:b.button||'📖 Open resource',links:b.links||[]}));
remoteBooks.forEach(b=>addCard(grid,b));
root.querySelector('#libCount').textContent=(filtered.length+remoteBooks.length)+' matching free resource'+(filtered.length+remoteBooks.length===1?'':'s')+(q?' · including internet results':'');
if(!filtered.length&&!remoteBooks.length)grid.innerHTML='<div class="lib-empty" style="grid-column:1/-1">No matching book found yet. Try another subject or search term.</div>';
}
function addCard(grid,b){
const card=document.createElement('article');card.className='lib-book';
const tag=document.createElement('span');tag.className='lib-level';tag.textContent=b.level||'Open access';
const h=document.createElement('h3');h.textContent=b.title;
const src=document.createElement('div');src.className='lib-source';src.textContent=[b.subject,b.source].filter(Boolean).join(' · ');
const p=document.createElement('p');p.textContent=b.description||'Open Library catalogue record. Check the book page for its free online reading options.';
const links=b.links&&b.links.length?b.links:[{label:b.button||'📖 Open resource',url:b.url}];
links.forEach((item,index)=>{const a=document.createElement('a');a.className='lib-open';a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.label||b.button||'Open resource';if(index>0){a.style.background='#334155';a.style.marginTop='-3px';}card.appendChild(a);});
card.append(tag,h,src,p,...Array.from(card.children));grid.appendChild(card);
}
async function searchInternet(){
const root=document.getElementById('mclassLibrary');if(!root)return;
const input=root.querySelector('#libSearch'),q=input.value.trim(),level=root.querySelector('#libLevel').value,subject=root.querySelector('#libSubject').value;
const request=++remoteRequest;remoteBooks=[];
if(q.length<2){render();return;}
root.querySelector('#libCount').textContent='Searching the internet for free-to-read books…';
try{
const terms=[q,subject].filter(Boolean).join(' ');
const url='https://openlibrary.org/search.json?q='+encodeURIComponent(terms)+'&fields=key,title,author_name,first_publish_year,ebook_access,ia,subject&limit=40';
const response=await fetch(url,{headers:{Accept:'application/json'}});
if(!response.ok)throw new Error('Online catalogue unavailable');
const data=await response.json();if(request!==remoteRequest)return;
remoteBooks=(data.docs||[]).filter(x=>x.ebook_access==='public'&&x.key&&x.title).slice(0,20).map(x=>({level:level||'All levels',title:x.title,subject:subject||((x.subject||[])[0]||'General'),source:'Open Library · Internet search',description:'By '+((x.author_name||[]).slice(0,3).join(', ')||'Author not listed')+(x.first_publish_year?' · First published '+x.first_publish_year:'')+'. Listed as publicly readable in Open Library.',url:'https://openlibrary.org'+x.key,button:'📖 Read free online'}));
if(request===remoteRequest)render();
}catch(error){
if(request!==remoteRequest)return;
remoteBooks=[];
const count=root.querySelector('#libCount');if(count)count.textContent='The online book catalogue could not be reached just now. Your built-in library is still available; please try searching again.';
render();
}
}
};
})();