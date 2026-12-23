'use strict';
/* ---------- tiện ích ---------- */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],app=$('#app');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KEY='nghechep1';
let S={les:{},yt:{},start:{},wrong:[],book:8,rate:1,sent:{},voice:''};
try{S={...S,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};

/* ---------- kho trên máy (IndexedDB): bộ bài và file mp3 ---------- */
const idb=(mode,fn)=>new Promise((ok,no)=>{const o=indexedDB.open('nghechep',1);o.onupgradeneeded=()=>o.result.createObjectStore('kv');o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const t=o.result.transaction('kv',mode),q=fn(t.objectStore('kv'));t.oncomplete=()=>{o.result.close();ok(q.result)};t.onerror=t.onabort=()=>{o.result.close();no(t.error)}}});
const dbGet=k=>idb('readonly',s=>s.get(k)),dbSet=(k,v)=>idb('readwrite',s=>s.put(v,k)),dbDel=k=>idb('readwrite',s=>s.delete(k));

/* ---------- bài ---------- */
let CAM=[];
const all=()=>[...CAM,...MAU],find=id=>all().find(l=>l.id===id);
const title=l=>l.name||`Cam ${l.book} · Test ${l.test} · Section ${l.sec}`;
const tkey=l=>l.name?l.id:`c${l.book}t${l.test}`;
function validate(d){
  if(!d||!Array.isArray(d.lessons)||!d.lessons.length)throw Error('File này không có bài nghe nào.');
  for(const l of d.lessons)if(!/^[\w-]+$/.test(l.id)||!Array.isArray(l.p)||!Array.isArray(l.a)||![l.book,l.test,l.sec].every(Number.isInteger)||![...l.p,...l.a].every(x=>typeof x==='string'))throw Error('File không đúng mẫu bai-nghe.json.');
  return d.lessons;
}
async function importFile(f){
  let d;try{d=JSON.parse(await f.text())}catch(e){throw Error('Không đọc được file. Hãy chọn đúng file bai-nghe.json.')}
  CAM=validate(d);await dbSet('lessons',d);
}

/* ---------- so chữ ---------- */
const norm=w=>w.toLowerCase().replace(/[’‘`]/g,"'").replace(/é/g,'e').replace(/(\d),(?=\d)/g,'$1').replace(/[^a-z0-9'.%£$]/g,'').replace(/^['.]+|['.]+$/g,'');
const words=s=>s.replace(/[’‘`]/g,"'").split(/[\s\-–—/…]+|\.{2,}/).map(w=>({raw:w,n:norm(w)})).filter(w=>w.n);
function diff(typed,ans){ // so theo dãy con chung dài nhất: ok | miss (thiếu) | extra (thừa)
  const a=words(ans),b=words(typed),n=a.length,m=b.length,T=Array.from({length:n+1},()=>Array(m+1).fill(0));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)T[i][j]=a[i].n===b[j].n?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
  const out=[];let i=0,j=0;
  while(i<n||j<m){if(i<n&&j<m&&a[i].n===b[j].n){out.push({k:'ok',w:a[i].raw});i++;j++}else if(j<m&&(i>=n||T[i][j+1]>=T[i+1][j]))out.push({k:'extra',w:b[j++].raw});else out.push({k:'miss',w:a[i++].raw})}
  return{out,right:out.filter(o=>o.k==='ok').length,total:n,ok:out.every(o=>o.k==='ok')};
}
const showDiff=(d,reveal)=>d.out.map(o=>o.k==='ok'?`<span class="w g">${esc(o.w)}</span>`:o.k==='extra'?`<span class="w r">${esc(o.w)}</span>`:reveal?`<span class="w">${esc(o.w)}</span>`:`<span class="w h">${esc(o.w.replace(/[a-z0-9]/gi,'_'))}</span>`).join('');

/* ---------- tách câu ---------- */
const WHO=/^([A-Z][A-Za-z'. ]{0,24}):\s*/;
function split(p){
  const m=p.match(WHO),who=m?m[1]:'',t=m?p.slice(m[0].length):p,out=[];let last=0;
  for(const x of t.matchAll(/[.?!…]+["”')]*\s+(?=["“'(]?[A-Z{£\d])/g)){
    const end=x.index+x[0].length;
    if(/\b(Mr|Mrs|Ms|Dr|St|Prof|No|vs)\.\s*$/.test(t.slice(last,end)))continue;
    out.push(t.slice(last,end));last=end;
  }
  if(last<t.length)out.push(t.slice(last));
  return{who,s:out};
}
const fill=(l,s)=>s.replace(/\{(\d+)\}/g,(_,n)=>l.a[n-1]).replace(/\s*\{\?\}/g,'');

/* ---------- máy phát: YouTube, mp3, giọng máy ---------- */
let P=null; // {kind,play,pause,playing,seek(d),to(t),time,dur,rate(r),stop}
let voices=[],localOnly=false;
const loadV=()=>{voices=window.speechSynthesis?speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang)):[];$$('.vsel').forEach(fillVoices)};
if(window.speechSynthesis){loadV();speechSynthesis.addEventListener('voiceschanged',loadV)}
const voice=i=>{const one=S.voice&&!localOnly&&voices.find(v=>v.name===S.voice);if(one)return one;
  let p=voices;if(localOnly||S.voice==='local'){const m=p.filter(v=>v.localService);if(m.length)p=m}
  const g=p.filter(v=>/en[-_]GB/i.test(v.lang)),v=g.length?g:p;return v.length?v[i%v.length]:null};
const NOSOUND='Trình duyệt này không phát được giọng máy. Hãy thử Chrome hoặc Edge, hoặc chọn YouTube.';
// Giọng online của Edge đôi khi kẹt: quá 4 giây chưa bắt đầu đọc thì đổi sang giọng có sẵn trong máy.
function say(t,{rate=S.rate,who=0,end}={}){
  if(!window.speechSynthesis){toast(NOSOUND);P&&P.kind==='tts'&&P.pause();return}
  const id=say.id=(say.id||0)+1,v=voice(who),u=new SpeechSynthesisUtterance(t);let done=0,began=0;
  u.lang=v?v.lang:'en-GB';if(v)u.voice=v;u.rate=rate;u.pitch=who%2&&S.voice?1.15:1;say.u=u;
  const fail=()=>{if(done||id!==say.id)return;done=1;clearTimeout(w);speechSynthesis.cancel();
    if(!localOnly&&v&&!v.localService&&voices.some(x=>x.localService)){localOnly=true;toast('Giọng online không trả lời, web chuyển sang giọng có sẵn trong máy.');say(t,{rate,who,end})}
    else{toast(NOSOUND);P&&P.kind==='tts'&&P.pause()}};
  const w=setTimeout(()=>{if(!began)fail()},4000);
  u.onstart=()=>{began=1;clearTimeout(w)};
  u.onend=()=>{if(done||id!==say.id)return;if(!began)return fail();done=1;end&&end()};
  u.onerror=e=>{if(/interrupted|canceled/.test(e.error||'')){clearTimeout(w);done=1;return}began?u.onend():fail()};
  speechSynthesis.cancel();speechSynthesis.resume();speechSynthesis.speak(u);
}
function hush(){say.id=(say.id||0)+1;window.speechSynthesis&&speechSynthesis.cancel()}
function fillVoices(e){const n=v=>v.name.replace(/^Microsoft |^Google /,'').replace(/ Online \(Natural\)/,'').replace(/ - .*/,'');
  e.innerHTML=`<option value="">Tự chọn</option><option value="local">Giọng có sẵn trong máy</option>`+voices.map(v=>`<option value="${esc(v.name)}">${esc(n(v))} (${esc(v.lang)}${v.localService?'':', online'})</option>`).join('');e.value=S.voice||'';if(e.selectedIndex<0)e.value=''}
const voiceBox=()=>`<div class="btns" style="margin-top:10px"><label>Giọng máy: <select class="vsel"></select></label><button type="button" class="vtest">Thử tiếng</button></div>`;
function wireVoice(){$$('.vsel').forEach(e=>{fillVoices(e);e.onchange=()=>{S.voice=e.value;localOnly=false;save();$('.vtest').click()}});
  $$('.vtest').forEach(b=>b.onclick=()=>{P&&P.pause();toast('Đang đọc thử. Nếu không nghe thấy gì, hãy xem thẻ web có bị tắt tiếng không.');say('Hello! Can you hear me clearly?')})}
function ttsPlayer(l){
  const L=[],names=[];
  l.p.forEach((p,pi)=>{const q=split(p);let w=names.indexOf(q.who);if(w<0)w=names.push(q.who)-1;q.s.forEach((s,si)=>L.push({t:fill(l,s),who:w,id:pi+'-'+si}))});
  let i=0,on=false,tok=0;
  const mark=()=>{$$('.s.now').forEach(e=>e.classList.remove('now'));if(on)$(`.s[data-s="${L[i].id}"]`)?.classList.add('now')};
  const go=()=>{const k=++tok;on=true;mark();say(L[i].t,{who:L[i].who,end:()=>{if(k!==tok||!on)return;if(i<L.length-1){i++;setTimeout(()=>k===tok&&on&&go(),350)}else{on=false;i=0;mark()}}})};
  const stop=()=>{tok++;on=false;hush();mark()};
  return{kind:'tts',play:go,pause:stop,stop,get playing(){return on},seek(d){i=Math.max(0,Math.min(L.length-1,i+(d<0?(d<-5?-1:0):1)));go()},to(t){i=Math.max(0,Math.min(L.length-1,Math.round(t)));if(on)go();else mark()},jump(id){i=Math.max(0,L.findIndex(x=>x.id===id));go()},
    get time(){return i},get dur(){return L.length-1},rate(){if(on)go()}};
}
function filePlayer(blob){
  const a=new Audio(),u=URL.createObjectURL(blob);a.src=u;a.playbackRate=S.rate;
  return{kind:'file',play(){a.play().catch(()=>toast('Trình duyệt không phát được file này.'))},pause(){a.pause()},stop(){a.pause();a.removeAttribute('src');URL.revokeObjectURL(u)},get playing(){return!a.paused},
    seek(d){a.currentTime=Math.max(0,a.currentTime+d)},to(t){a.currentTime=t},get time(){return a.currentTime},get dur(){return a.duration||0},rate(r){a.playbackRate=r}};
}
const ytId=u=>{const m=String(u).trim().match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/);return m?m[1]:null};
let ytReady;
const ytApi=()=>ytReady||(ytReady=new Promise((ok,no)=>{if(window.YT&&YT.Player)return ok();window.onYouTubeIframeAPIReady=ok;const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=()=>{ytReady=null;no(Error('Không tải được YouTube.'))};document.head.append(s)}));
function ytPlayer(id,start){
  const box=$('#yt');box.hidden=false;box.innerHTML='<div></div>';let y=null,ready=false,dead=false,want=false;
  ytApi().then(()=>{if(dead)return;y=new YT.Player(box.firstChild,{host:'https://www.youtube-nocookie.com',videoId:id,playerVars:{start:Math.floor(start||0),playsinline:1,rel:0},events:{onReady(){ready=true;y.setPlaybackRate(S.rate);if(want)y.playVideo()},
    onError(){toast('Video này không cho phát trên web khác. Hãy thử link khác.')}}})}).catch(e=>toast(e.message));
  const c=(f,d)=>ready?f():d;
  return{kind:'yt',play(){want=true;c(()=>y.playVideo())},pause(){want=false;c(()=>y.pauseVideo())},stop(){dead=true;c(()=>y.destroy());box.innerHTML='';box.hidden=true},get playing(){return c(()=>[1,3].includes(y.getPlayerState()),false)},
    seek(d){c(()=>y.seekTo(Math.max(0,y.getCurrentTime()+d),true))},to(t){c(()=>y.seekTo(t,true))},get time(){return c(()=>y.getCurrentTime()||0,0)},get dur(){return c(()=>y.getDuration()||0,0)},rate(r){c(()=>y.setPlaybackRate(r))}};
}
const mmss=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
let tt;const toast=m=>{let e=$('#toast');if(!e){e=document.createElement('div');e.id='toast';e.setAttribute('role','status');e.style.cssText='position:fixed;left:50%;translate:-50% 0;bottom:90px;background:var(--ink);color:var(--bg);padding:10px 18px;border-radius:10px;z-index:9;max-width:90vw';document.body.append(e)}e.textContent=m;e.hidden=false;clearTimeout(tt);tt=setTimeout(()=>e.hidden=true,4000)};

/* ---------- trang chủ ---------- */
function stat(l){
  const r=S.les[l.id];if(!r)return{cls:'',sub:`${l.a.length} ô trống`,w:0};
  if(Number.isFinite(r.best))return{cls:'done',sub:`Cao nhất ${r.best}/${l.a.length}`,w:0};
  const n=Object.values(r.v||{}).filter(Boolean).length;return n?{cls:'',sub:`Đang làm ${n}/${l.a.length}`,w:n/l.a.length*100}:{cls:'',sub:`${l.a.length} ô trống`,w:0};
}
const card=(l,t)=>{const s=stat(l);return`<a class="les ${s.cls}" href="#l-${l.id}"><b>${esc(t)}</b><small>${s.sub}</small>${s.w?`<i style="--w:${s.w}%"></i>`:''}</a>`};
function home(){
  const books=[...new Set(CAM.map(l=>l.book))].sort((a,b)=>a-b);if(books.length&&!books.includes(S.book))S.book=books[0];
  const last=find(S.last),ls=CAM.filter(l=>l.book===S.book),tests=[...new Set(ls.map(l=>l.test))];
  app.innerHTML=`<div class="hero"><div class="in"><h1>Nghe, gõ lại, thấy ngay mình nghe sót từ nào</h1><p>Mỗi bài có hai cách học: điền cụm từ còn thiếu, hoặc chép lại từng câu.</p>
  <div class="btns">${last?`<a class="b hi" href="#l-${last.id}">Học tiếp: ${esc(title(last))}</a>`:`<a class="b hi" href="#l-${(CAM[0]||MAU[0]).id}">Học bài đầu tiên</a>`}</div></div></div>
  <div class="in">${books.length?`<section class="sect"><h2>Cambridge 8–14</h2><div class="tabs">${books.map(b=>`<button data-b="${b}" aria-pressed="${b===S.book}">Cam ${b}</button>`).join('')}</div>
  ${tests.map(t=>`<div class="row"><b>Test ${t}</b>${[2,3,4].map(s=>{const l=ls.find(x=>x.test===t&&x.sec===s);return l?card(l,'Section '+s):'<span></span>'}).join('')}</div>`).join('')}</section>`
  :`<div class="note"><p><b>Chưa có bộ Cambridge trên trình duyệt này.</b> Nội dung sách có bản quyền nên không để trên web. Bạn nạp file <b>bai-nghe.json</b> trên máy một lần là dùng được luôn.</p><a class="b main" href="#data">Nạp bộ bài</a></div>`}
  <section class="sect"><h2>Bài mẫu</h2><div class="cards">${MAU.map(l=>card(l,l.name)).join('')}</div></section></div>`;
  $$('[data-b]').forEach(b=>b.onclick=()=>{S.book=+b.dataset.b;save();home();$(`[data-b="${S.book}"]`).focus()});
}

/* ---------- trang bài ---------- */
let timer,cur=null,ab=null;
function lesson(id,mode){
  const l=find(id);if(!l){location.hash='#home';return}
  cur=l;S.last=id;save();
  app.innerHTML=`<div class="in head"><div><a href="#home">← Bài nghe</a><h2>${esc(title(l))}</h2></div><div class="tabs"><button data-m="" aria-pressed="${!mode}">Điền chỗ trống</button><button data-m="-cau" aria-pressed="${!!mode}">Chép từng câu</button></div></div><div id="view"></div>`;
  $$('[data-m]').forEach(b=>b.onclick=()=>location.hash='#l-'+id+b.dataset.m);
  mode?sentences(l):gaps(l);
}
function playerBar(){return`<div id="player"><div class="in"><div id="yt" hidden></div><button class="main" id="pp">▶ Nghe</button><button id="bk" title="Phím Ctrl">↺ Nghe lại</button><button id="fw" aria-label="Tới">↻</button><input type="range" id="seek" min="0" max="1" step="0.1" value="0" aria-label="Vị trí"><span class="time" id="tm"></span>
  <select id="rt" aria-label="Tốc độ">${[.6,.75,.9,1,1.15,1.25].map(r=>`<option value="${r}" ${r===S.rate?'selected':''}>${r}×</option>`).join('')}</select><button id="ab" title="Bấm lần 1 đặt đầu đoạn, lần 2 đặt cuối đoạn, lần 3 tắt">Lặp đoạn</button></div></div>`}
async function setSource(l){
  P&&P.stop();P=null;ab=null;const tk=tkey(l);let b=null;try{b=await dbGet('mp3_'+l.id)}catch(e){}
  if(cur!==l||!$('#player'))return;
  const y=S.yt[tk];P=b?filePlayer(b):y?ytPlayer(y,S.start[l.id]):ttsPlayer(l);
  if(b&&S.start[l.id])P.to(S.start[l.id]);
  $('#srcname').textContent=b?'file trên máy':y?'YouTube':'giọng máy đọc';$('#delsrc').hidden=!b&&!y;$('#mark').hidden=!b&&!y;
  $('#ab').hidden=P.kind==='tts';$('#bk').textContent=P.kind==='tts'?'↺ Nghe lại câu':'↺ 5 giây';$('#fw').textContent=P.kind==='tts'?'Câu sau ↻':'5 giây ↻';abLabel();
}
const abLabel=()=>{const b=$('#ab');if(b)b.textContent=!ab?'Lặp đoạn':ab.b==null?`Từ ${mmss(ab.a)}, bấm để chốt`:`Đang lặp ${mmss(ab.a)}–${mmss(ab.b)} ✕`};
const toggle=()=>P&&(P.playing?P.pause():P.play());
function wirePlayer(l){
  $('#pp').onclick=toggle;$('#bk').onclick=()=>P&&P.seek(-5);$('#fw').onclick=()=>P&&P.seek(5);
  $('#rt').onchange=e=>{S.rate=+e.target.value;save();P&&P.rate(S.rate)};
  let drag=false;$('#seek').oninput=()=>drag=true;$('#seek').onchange=e=>{drag=false;P&&P.to(+e.target.value)};
  $('#ab').onclick=()=>{if(!P)return;if(!ab)ab={a:P.time,b:null};else if(ab.b==null){if(P.time>ab.a+.5)ab.b=P.time;else ab=null}else ab=null;abLabel()};
  clearInterval(timer);timer=setInterval(()=>{if(!P||!$('#pp'))return;$('#pp').textContent=P.playing?'❚❚ Dừng':'▶ Nghe';
    if(!drag){$('#seek').max=P.dur||1;$('#seek').value=P.time}$('#tm').textContent=P.kind==='tts'?`Câu ${P.time+1}/${P.dur+1}`:`${mmss(P.time)} / ${mmss(P.dur)}`;
    if(ab&&ab.b!=null&&P.playing&&P.time>=ab.b)P.to(ab.a)},150);
  const q=l.name?'':`https://www.youtube.com/results?search_query=${encodeURIComponent(`cambridge ielts ${l.book} listening test ${l.test}`)}`;
  if(q)$('#find').href=q;else $('#find').hidden=true;
  $('#ytset').onsubmit=e=>{e.preventDefault();const v=ytId($('#yturl').value);if(!v)return toast('Link YouTube chưa đúng.');dbDel('mp3_'+l.id).catch(()=>{}).then(()=>{S.yt[tkey(l)]=v;delete S.start[l.id];save();setSource(l)})};
  $('#mp3').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{await dbSet('mp3_'+l.id,f);delete S.start[l.id];save();setSource(l)}catch(x){toast('Không lưu được file âm thanh (có thể hết chỗ).')}};
  $('#delsrc').onclick=async()=>{await dbDel('mp3_'+l.id).catch(()=>{});delete S.yt[tkey(l)];delete S.start[l.id];save();setSource(l)};
  $('#mark').onclick=()=>{if(!P)return;S.start[l.id]=Math.max(0,Math.floor(P.time));save();toast(`Lần sau bài này mở từ ${mmss(S.start[l.id])}.`)};
  wireVoice();setSource(l);
}
const sourceBox=()=>`<details class="src"><summary>Nguồn nghe: <span id="srcname">…</span>. Bấm để đổi</summary>
  <form class="btns" id="ytset"><input type="url" id="yturl" placeholder="Dán link YouTube của cả test" aria-label="Link YouTube"><button>Dùng link này</button><a id="find" target="_blank" rel="noopener">Tìm trên YouTube</a></form>
  <div class="btns"><label class="b">Chọn file mp3<input type="file" id="mp3" accept="audio/*" hidden></label><button id="mark" hidden>Section này bắt đầu từ đây</button><button id="delsrc" hidden>Quay về giọng máy</button></div>
  ${voiceBox()}<p class="mut" style="margin-top:8px">Link YouTube dùng chung cho cả test. File mp3 chỉ lưu trên trình duyệt này.</p></details>`;

function gaps(l){
  const r=S.les[l.id]||(S.les[l.id]={v:{},h:{},c:{}}),N=l.a.length;let foc=1;
  const gap=n=>`<span class="gap" data-n="${n}"><sup>${n}</sup><input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Ô ${n}" value="${esc(r.v[n]||'')}"></span>`;
  const html=l.p.map((p,pi)=>{const q=split(p);return`<p>${q.who?`<span class="who">${esc(q.who)}:</span> `:''}${q.s.map((s,si)=>`<span class="s" data-s="${pi}-${si}">${esc(s).replace(/\{\?\}/g,'<span class="miss" title="Sách in nhầm đáp án ở chỗ này nên không tính điểm">nghe thử, sách in nhầm</span>').replace(/\{(\d+)\}/g,(_,n)=>gap(+n))}</span>`).join('')}</p>`}).join('');
  $('#view').innerHTML=playerBar()+`<div class="in">${sourceBox()}<div class="text" lang="en">${html}</div></div>
  <div id="foot"><div class="in"><div id="fb" aria-live="polite"></div><div class="btns"><button id="hint">Gợi ý một từ</button><button class="main" id="grade">Chấm bài</button><button id="redo">Làm lại</button></div></div></div>`;
  wirePlayer(l);
  const box=n=>$(`.gap[data-n="${n}"]`),inp=n=>$('input',box(n));
  const help=()=>`<span class="mut keys"><kbd>Enter</kbd> kiểm tra ô · <kbd>Ctrl</kbd> nghe lại · <kbd>Esc</kbd> nghe / dừng</span>`;
  const paint=n=>{const b=box(n);b.classList.toggle('ok',r.c[n]===1);b.classList.toggle('no',r.c[n]===0);$('.key',b)?.remove();if(r.done&&r.c[n]!==1)b.insertAdjacentHTML('beforeend',`<span class="key">${esc(l.a[n-1])}</span>`)};
  const tell=n=>{const d=diff(inp(n).value,l.a[n-1]);$('#fb').innerHTML=`<b>Ô ${n}:</b> `+(d.ok?`<span class="w g">Đúng</span> ${r.h[n]?'<small>(có dùng gợi ý)</small>':''}`:showDiff(d,r.done))};
  const check=n=>{const d=diff(inp(n).value,l.a[n-1]);r.c[n]=d.ok?1:0;paint(n);tell(n);save();return d.ok};
  const result=()=>{const ok=[...Array(N)].filter((_,i)=>r.c[i+1]===1&&!r.h[i+1]).length,hh=[...Array(N)].filter((_,i)=>r.c[i+1]===1&&r.h[i+1]).length;$('#fb').innerHTML=`<b>Tự nghe đúng ${ok}/${N}</b>${hh?`, thêm ${hh} ô nhờ gợi ý`:''}. ${ok<N?'Đáp án hiện cạnh ô sai và đã lưu vào <a href="#wrong">Chỗ sai</a>.':'Quá tốt!'}`;return ok};
  $$('.gap').forEach(b=>{const n=+b.dataset.n,i=$('input',b);
    i.onfocus=()=>{foc=n;if(!r.done)$('#fb').innerHTML=help()};
    i.oninput=()=>{r.v[n]=i.value;if(n in r.c){delete r.c[n];paint(n)}save()};
    i.onkeydown=e=>{if(e.key!=='Enter'||e.isComposing)return;e.preventDefault();if(!i.value.trim())return;if(check(n)){const nx=[...Array(N)].map((_,k)=>(n+k)%N+1).find(k=>r.c[k]!==1);if(nx){const keep=$('#fb').innerHTML;inp(nx).focus();$('#fb').innerHTML=keep}}};
    paint(n)});
  $('.text').onclick=e=>{const s=e.target.closest('.s');if(s&&!e.target.closest('.gap')&&P&&P.kind==='tts')P.jump(s.dataset.s)};
  $('#hint').onclick=()=>{const i=inp(foc),d=diff(i.value,l.a[foc-1]);if(d.ok)return check(foc);
    // giữ các từ đúng ở đầu, thêm từ đúng kế tiếp
    const A=l.a[foc-1].split(/\s+/),B=i.value.trim().split(/\s+/);let k=0;while(k<A.length&&B[k]&&norm(A[k])===norm(B[k]))k++;
    i.value=A.slice(0,k+1).join(' ')+(k+1<A.length?' ':'');r.v[foc]=i.value;r.h[foc]=1;delete r.c[foc];paint(foc);i.focus();k+1>=A.length?check(foc):tell(foc);save()};
  $('#grade').onclick=()=>{const empty=l.a.filter((_,i)=>!(r.v[i+1]||'').trim()).length;if(empty&&!r.done&&!confirm(`Còn ${empty} ô chưa điền. Chấm luôn?`))return;
    r.done=1;for(let n=1;n<=N;n++){const ok=check(n);if(!ok||r.h[n])addWrong(l,n)}const s=result();r.best=Math.max(r.best||0,s);save();badge()};
  $('#redo').onclick=()=>{if(!confirm('Xóa phần đã điền để làm lại bài này?'))return;S.les[l.id]={v:{},h:{},c:{},...(r.best!=null?{best:r.best}:{})};save();P&&P.stop();gaps(l)};
  r.done?result():$('#fb').innerHTML=help();
}
function addWrong(l,n){if(!S.wrong.some(w=>w.id===l.id&&w.n===n))S.wrong.unshift({id:l.id,n})}

/* ---------- chép từng câu ---------- */
function chunks(t){ // câu dài hơn 24 từ thì cắt ở dấu phẩy, không có thì cắt ở từ nối
  const n=words(t).length;if(n<=24)return[t];let best=0,gap=1e9;
  for(const re of [/[,;:]\s+|\s[-–—]\s/g,/\s(?=(?:and|but|because|which|that|when|where|who|so|if|as|to|with|for|in|of)\s)/g]){
    for(const m of t.matchAll(re)){const k=m.index+m[0].length,w=words(t.slice(0,k)).length,g=Math.abs(w-n/2);if(w>=5&&n-w>=5&&g<gap){gap=g;best=k}}
    if(best&&gap<n/2-4)break;
  }
  return best?[...chunks(t.slice(0,best).trim()),...chunks(t.slice(best).trim())]:[t];
}
function sentences(l){
  const L=[],names=[];l.p.forEach(p=>{const q=split(p);let w=names.indexOf(q.who);if(w<0)w=names.push(q.who)-1;q.s.forEach(s=>{if(s.includes('{?}'))return;chunks(fill(l,s).trim()).forEach(t=>{if(words(t).length>2)L.push({t,who:w,name:q.who})})})});
  P&&P.stop();P=null;clearInterval(timer);
  let st=S.sent[l.id]||(S.sent[l.id]={i:0,r:{}}),i=Math.min(st.i,L.length-1);
  const draw=()=>{const x=L[i];st.i=i;save();
    $('#view').innerHTML=`<div class="in one"><p class="mut">Câu ${i+1}/${L.length}${x.name?', '+esc(x.name)+' nói':''}. Đã chép đúng hết: ${Object.values(st.r).filter(v=>v===1).length} câu. Phần này dùng giọng máy đọc.</p>
    <div class="btns" style="margin-top:12px"><button class="main big" id="sp">▶ Nghe câu này</button><button class="big" id="sl">Nghe chậm</button></div>
    <textarea id="ta" lang="en" spellcheck="false" autocapitalize="off" placeholder="Nghe rồi gõ lại cả câu" aria-label="Câu bạn chép"></textarea>
    <div class="btns"><button class="main" id="ck">Kiểm tra</button><button id="sh">Xem đáp án</button><span style="flex:1"></span><button id="pv" ${i?'':'disabled'}>← Câu trước</button><button id="nx" ${i<L.length-1?'':'disabled'}>Câu sau →</button></div>
    <div class="res" id="res" lang="en" aria-live="polite"></div><p class="mut keys"><kbd>Enter</kbd> kiểm tra, đúng rồi thì sang câu sau · <kbd>Ctrl</kbd> nghe lại</p>${voiceBox()}</div>`;wireVoice();
    const ta=$('#ta');let ok=false;const sp=r=>say(x.t,{rate:r||S.rate,who:x.who});
    P={kind:'one',play:()=>sp(),pause:hush,stop:hush,get playing(){return!!window.speechSynthesis&&speechSynthesis.speaking},seek:()=>sp()};
    $('#sp').onclick=()=>{sp();ta.focus()};$('#sl').onclick=()=>{sp(.65);ta.focus()};
    const ck=()=>{if(!ta.value.trim())return;const d=diff(ta.value,x.t);ok=d.ok;if(ok)st.r[i]=1;else if(!st.r[i])st.r[i]=d.right/d.total*.99;save();$('#res').innerHTML=showDiff(d,false)+`<br><small>${ok?'Đúng hết. Enter để sang câu sau.':`Đúng ${d.right}/${d.total} từ. Gạch ngang là từ thừa hoặc sai, gạch dưới là từ còn thiếu.`}</small>`};
    const mv=d=>{if(i+d<0||i+d>=L.length)return;P.stop();i+=d;draw();$('#sp').click()};
    ta.oninput=()=>ok=false;ta.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();ok?mv(1):ck()}};
    $('#ck').onclick=ck;$('#sh').onclick=()=>{$('#res').innerHTML=showDiff(diff(ta.value,x.t),true)};$('#pv').onclick=()=>mv(-1);$('#nx').onclick=()=>mv(1);ta.focus({preventScroll:true})};
  L.length?draw():$('#view').innerHTML='<div class="in one">Bài này không có câu nào để chép.</div>';
}

/* ---------- chỗ sai ---------- */
const badge=()=>$('#nw').textContent=S.wrong.length?`(${S.wrong.length})`:'';
const ctx=(l,n)=>{for(const p of l.p)for(const s of split(p).s)if(s.includes(`{${n}}`))return s;return`{${n}}`};
function wrong(){
  const W=S.wrong.filter(w=>find(w.id)&&find(w.id).a[w.n-1]);
  app.innerHTML=`<div class="in sect"><h2>Chỗ sai (${W.length})</h2><p class="mut">Nghe lại cả câu rồi gõ cụm còn thiếu. Gõ đúng thì cụm đó tự ra khỏi danh sách.</p>${W.slice(0,40).map(w=>{const l=find(w.id),s=ctx(l,w.n);return`<div class="wr" data-id="${w.id}" data-n="${w.n}"><button class="play" aria-label="Nghe câu này">▶</button><div><span lang="en">${esc(s.replace(/\{(\d+)\}/g,(m,k)=>+k===w.n?m:l.a[k-1]).replace(/\s*\{\?\}/g,'')).replace(/\{\d+\}/,'<b>______</b>')}</span><br><small>${esc(title(l))}, ô ${w.n}</small><input type="text" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Cụm còn thiếu"><div class="out"></div></div><button class="see">Đáp án</button></div>`}).join('')||'<p style="margin-top:20px">Chưa có chỗ sai nào. Chấm một bài xong, các ô sai sẽ nằm ở đây.</p>'}</div>`;
  $$('.wr').forEach(e=>{const l=find(e.dataset.id),n=+e.dataset.n,i=$('input',e),play=()=>say(fill(l,ctx(l,n)));
    $('.play',e).onclick=()=>{play();i.focus()};$('.see',e).onclick=()=>$('.out',e).innerHTML=`<span class="w g" lang="en">${esc(l.a[n-1])}</span>`;
    i.onkeydown=k=>{if(k.key==='Control')return;if(k.key!=='Enter'||k.isComposing||!i.value.trim())return;const d=diff(i.value,l.a[n-1]);$('.out',e).innerHTML=showDiff(d,false);
      if(d.ok){S.wrong=S.wrong.filter(w=>!(w.id===l.id&&w.n===n));save();badge();const nx=e.nextElementSibling;setTimeout(()=>{e.remove();if(nx)$('input',nx).focus();if(!$('.wr'))wrong()},700)}};
    i.onfocus=()=>P={kind:'one',play,seek:play,pause:hush,stop:hush,get playing(){return!!window.speechSynthesis&&speechSynthesis.speaking}}});
}

/* ---------- dữ liệu ---------- */
function data(){
  app.innerHTML=`<div class="in sect" style="max-width:820px"><h2>Bộ bài Cambridge 8–14</h2><p>${CAM.length?`Đã có <b>${CAM.length} bài</b> trên trình duyệt này.`:'Trình duyệt này chưa có bộ bài.'} Transcript có bản quyền nên chỉ nằm trên máy bạn, không có trên web.</p>
  <label class="drop" style="display:block;margin-top:16px;cursor:pointer" id="drop"><b>Kéo file bai-nghe.json vào đây, hoặc bấm để chọn</b><br><small>Mỗi trình duyệt, mỗi máy cần nạp một lần.</small><input type="file" id="imp" accept=".json,application/json" hidden></label>
  ${CAM.length?'<div class="btns" style="margin-top:12px"><button id="rm">Gỡ bộ bài khỏi trình duyệt này</button></div>':''}
  <h2 style="margin-top:32px">Kết quả học</h2><p>Kết quả lưu trên trình duyệt này. Muốn học tiếp ở máy khác thì lưu ra file rồi mở lại bên đó.</p><div class="btns" style="margin-top:12px"><button id="ex">Lưu kết quả ra file</button><label class="b">Mở file kết quả<input type="file" id="im2" accept=".json" hidden></label></div></div>`;
  const go=async f=>{if(!f)return;try{await importFile(f);toast(`Đã nạp ${CAM.length} bài.`);location.hash='#home'}catch(e){toast(e.message||'Không lưu được bộ bài.')}};
  $('#imp').onchange=e=>go(e.target.files[0]);const d=$('#drop');d.ondragover=e=>{e.preventDefault();d.classList.add('on')};d.ondragleave=()=>d.classList.remove('on');d.ondrop=e=>{e.preventDefault();d.classList.remove('on');go(e.dataTransfer.files[0])};
  if($('#rm'))$('#rm').onclick=async()=>{if(!confirm('Gỡ bộ bài? Kết quả học vẫn giữ, nạp lại file là có.'))return;await dbDel('lessons');CAM=[];data()};
  $('#ex').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({nghechep:1,S})],{type:'application/json'}));a.download='ket-qua-nghe-chep.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  $('#im2').onchange=async e=>{try{const d=JSON.parse(await e.target.files[0].text());if(d.nghechep!==1||typeof d.S!=='object'||!Array.isArray(d.S.wrong))throw 0;if(!confirm('Thay kết quả trên máy này bằng kết quả trong file?'))return;S={...S,...d.S};save();badge();toast('Đã mở kết quả.')}catch(x){toast('File kết quả không đúng.')}};
}

/* ---------- điều hướng, phím tắt ---------- */
function route(){
  P&&P.stop();P=null;cur=null;ab=null;clearInterval(timer);const h=location.hash.slice(1)||'home',m=h.match(/^l-([\w]+)(-cau)?$/);
  $$('nav a').forEach(a=>a.getAttribute('href')==='#'+(m?'home':h)?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  m?lesson(m[1],m[2]):h==='wrong'?wrong():h==='data'?data():home();scrollTo(0,0);
}
let ctrl=false;
addEventListener('keydown',e=>{if(e.key==='Control'){if(!e.repeat)ctrl=true}else ctrl=false;if(e.key==='Escape'&&P){e.preventDefault();toggle()}});
addEventListener('keyup',e=>{if(e.key==='Control'&&ctrl&&P){ctrl=false;P.seek(-5)}});
addEventListener('mousedown',()=>ctrl=false);addEventListener('hashchange',route);addEventListener('pagehide',()=>P&&P.stop());
(async()=>{
  try{const d=await dbGet('lessons');if(d)CAM=validate(d)}catch(e){}
  if(!CAM.length&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname))try{const r=await fetch('bai-nghe.json');if(r.ok)CAM=validate(await r.json())}catch(e){}
  badge();route();
})();
