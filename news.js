/* MCLASS NEWS & TRENDS — live RSS headlines */
(function(){
'use strict';
var feeds=[
 {id:'uganda',label:'Uganda News',q:'Uganda national news'},
 {id:'world',label:'International News',q:'world news'},
 {id:'cars',label:'Cars & Mobility',q:'cars automotive trends'},
 {id:'phones',label:'Phones & Technology',q:'smartphones technology'},
 {id:'fashion',label:'Fashion & Clothing',q:'fashion clothing trends'},
 {id:'home',label:'Home & Building Materials',q:'home construction building materials interior design'},
 {id:'sports',label:'Sports & Athletics',q:'Uganda sports football athletics basketball international sports'}
];
var active='uganda',cache={};
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function host(){return document.getElementById('newsFeed')}
function renderTabs(){var el=document.getElementById('newsCategories');if(!el)return;el.innerHTML=feeds.map(function(f){return '<button class="news-cat '+(active===f.id?'active':'')+'" data-news="'+f.id+'">'+f.label+'</button>'}).join('');el.querySelectorAll('button').forEach(function(b){b.onclick=function(){active=b.dataset.news;renderTabs();load()}})}
function render(items){var el=host();if(!el)return;if(!items.length){el.innerHTML='<div class="news-empty">No headlines could be loaded right now. Check your connection and try again.</div>';return}el.innerHTML=items.map(function(a){var date=a.pubDate?new Date(a.pubDate):null;return '<article class="news-story"><div class="news-meta">'+esc(a.author||'NEWS SOURCE')+' · '+(date&&!isNaN(date)?date.toLocaleDateString():'Latest')+'</div><h3>'+esc(a.title)+'</h3><p>'+esc((a.description||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,230))+'</p><a href="'+esc(a.link)+'" target="_blank" rel="noopener noreferrer">Read full story ↗</a></article>'}).join('')}
async function load(){var el=host();if(!el)return;var f=feeds.find(function(x){return x.id===active});el.innerHTML='<div class="news-empty">Loading latest '+esc(f.label)+'…</div>';if(cache[active])render(cache[active]);try{var url='https://news.google.com/rss/search?q='+encodeURIComponent(f.q)+'&hl=en-UG&gl=UG&ceid=UG:en';var api='https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(url);var res=await fetch(api);if(!res.ok)throw Error('Feed unavailable');var data=await res.json();if(data.status!=='ok')throw Error('Feed unavailable');cache[active]=data.items||[];render(cache[active])}catch(e){if(!cache[active])render([])}}
window.loadMclassNews=function(){renderTabs();load()};
document.addEventListener('DOMContentLoaded',function(){var b=document.getElementById('newsRefresh');if(b)b.onclick=load});
})();