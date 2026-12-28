// @ts-nocheck
// Ported faithfully from the current static site (same content, navy design and
// features), with leaderboard/honor/account/rooms/live wired to the server
// through the `srv` bridge from server-features.ts. Content data (145 models,
// 3000 questions) lives in data.json, copied from the existing site.
import DATA from "./data.json";
import LOGO_EMBLEM from "./assets/logo-emblem.jpg";
import LOGO_FULL from "./assets/logo-full.jpg";

export function initLegacy(srv) {
var ord=["الأول","الثاني","الثالث","الرابع","الخامس","السادس","السابع","الثامن","التاسع","العاشر","الحادي عشر","الثاني عشر","الثالث عشر","الرابع عشر","الخامس عشر"];
var view=document.getElementById('view');
var score={right:0,done:0,total:0};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function syncBottomTab(t){
  ['home','profile','setting','team'].forEach(function(k){
    var el=document.getElementById('bottom-'+k);
    if(!el)return;
    el.classList.toggle('on',k===t);
    el.setAttribute('aria-selected',k===t?'true':'false');
  });
}
function syncTopTab(t){
  var h=document.getElementById('tabHome'),d=document.getElementById('tabDev');
  if(h){h.classList.toggle('on',t==='home');h.setAttribute('aria-selected',t==='home'?'true':'false')}
  if(d){d.classList.toggle('on',t==='dev');d.setAttribute('aria-selected',t==='dev'?'true':'false')}
}
function showTab(t){
  syncTopTab(t);
  if(t==='dev'){syncBottomTab('');renderDev()}
  else{syncBottomTab('home');renderHome()}
  window.scrollTo(0,0);
}
// Glass bottom navigation: Home / Profile / Setting / Team. Profile and
// Team keep the existing login gate (openPanel -> srv.requireLogin), so a
// guest lands on the login page and returns to the same place after auth.
function showBottomTab(t){
  syncBottomTab(t);
  syncTopTab('home');
  if(t==='home'){
    if(document.getElementById('tabsHome'))closePanel();
    else{if(srv.stopTimers)srv.stopTimers();renderHome()}
    window.scrollTo(0,0);
    return;
  }
  var panel=t==='profile'?'panel-account':t==='setting'?'panel-settings':'panel-team';
  if(document.getElementById(panel))openPanel(panel);
  else{
    if(srv.stopTimers)srv.stopTimers();
    renderHome();
    syncBottomTab(t);
    setTimeout(function(){openPanel(panel)},80);
  }
}
var EXAM_START=Date.UTC(2027,0,14,7,0,0);
var EXAM_END=Date.UTC(2027,0,21,9,0,0);
var cdTimer=null;
var DAILY_MSGS=[
'فاضل {t} ع الامتحانات... مش ناوي تذاكر ولا الكتاب زعّلك في حاجة؟',
'{t} بس وتبدأ الامتحانات، يعني وقت النوم الطويل خلص يا وحش، افتح الكتاب بقى!',
'الامتحانات على بُعد {t}، وانت لسه بتقول «بكره هذاكر» من أول الترم 😅',
'فاضل {t}... الموبايل مش هيحل مكانك في اللجنة، ذاكر شوية وارجعله',
'{t} على الامتحانات، لو ذاكرت كل يوم حبة صغيرين هتعدي وانت مبتسم',
'يا نجم، فاضل {t}، الكتاب بيبصلك من بعيد ومستنيك تفتحه من زمان',
'الامتحانات جاية بعد {t}، مش هتستنى ليلة الامتحان وتعمل فيها بطل خارق؟',
'فاضل {t} ع الامتحانات، قوم اعمل شاي وابدأ بأسهل مادة، البداية نص الطريق',
'{t} بس! النماذج اللي هنا مش ديكور، حل نموذج واحد النهارده وخلاص',
'فاضل {t}، ولسه في وقت تلم اللي فاتك... بس الوقت ده بيخلص وانت بتقرا الرسالة دي',
'الامتحانات بعد {t} يا بطل، المذاكرة دلوقتي أرخص بكتير من الندم بعدين',
'{t} على أول امتحان، خلّي أمك تدعيلك وانت بتذاكر مش وانت نايم 😄',
'فاضل {t}... لو كل يوم نموذج واحد بس، هتدخل اللجنة وانت مطمن',
'يا وحش فاضل {t}، الشهادة الإعدادية مش بعبع، بس عايزة شوية جدعنة منك',
'الامتحانات على الأبواب: {t}، سيبك من «لسه بدري» دي، بدري خلص من زمان',
'فاضل {t} ع الامتحانات مش ناوي تذاكر؟ طب حتى بص على النماذج بصة واحدة!'
];
var STARTED_MSGS=[
'الامتحانات بدأت يا بطل! ركّز في اللي جاي ومتفكرش في اللي عدى، كل امتحان فرصة جديدة 💪',
'انت في قلب الامتحانات دلوقتي، نام كويس وراجع على خفيف، وربنا معاك يا وحش',
'عدّى اللي عدى، ركّز في الامتحان الجاي وبس... انت قدها وقدود'
];
var DONE_MSGS=[
'خلصت الامتحانات يا بطل! ارتاح واستمتع بإجازتك، تستاهل كل خير 🎉',
'الامتحانات خلصت خلاص، نام واصحى براحتك بقى يا وحش، عملت اللي عليك'
];
function cairoDaySeed(){
  try{
    var parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    var y=0,m=0,d=0;
    parts.forEach(function(p){if(p.type==='year')y=+p.value;if(p.type==='month')m=+p.value;if(p.type==='day')d=+p.value});
    return Math.floor(Date.UTC(y,m-1,d)/86400000);
  }catch(e){
    var n=new Date();
    return Math.floor(Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/86400000);
  }
}
function daysText(d){
  if(d===1)return 'يوم واحد';
  if(d===2)return 'يومين';
  if(d>=3&&d<=10)return d+' أيام';
  return d+' يوم';
}
function dailyMsgText(now){
  var seed=cairoDaySeed();
  if(now>=EXAM_END)return DONE_MSGS[seed%DONE_MSGS.length];
  if(now>=EXAM_START)return STARTED_MSGS[seed%STARTED_MSGS.length];
  var remMs=EXAM_START-now;
  var d=remMs>48*3600000?Math.floor(remMs/86400000):Math.ceil(remMs/86400000);
  if(d===1)return 'بكره الامتحان يا بطل! راجع على خفيف، نام بدري، وسيب الباقي على ربنا... انت قدها 💪';
  if(d===2)return 'يومين بس على الامتحانات! راجع أهم النقط وحل نموذج أخير، ومتفتحش مواضيع جديدة دلوقتي';
  return DAILY_MSGS[seed%DAILY_MSGS.length].replace('{t}',daysText(d));
}
function pad2(n){return (n<10?'0':'')+n}
function tickCountdown(){
  var elD=document.getElementById('cdD');
  if(!elD){if(cdTimer){clearInterval(cdTimer);cdTimer=null}return}
  var now=Date.now();
  var rem=Math.max(0,EXAM_START-now);
  elD.textContent=pad2(Math.floor(rem/86400000));
  document.getElementById('cdH').textContent=pad2(Math.floor(rem/3600000)%24);
  document.getElementById('cdM').textContent=pad2(Math.floor(rem/60000)%60);
  document.getElementById('cdS').textContent=pad2(Math.floor(rem/1000)%60);
  var title=document.getElementById('cdTitle'),when=document.getElementById('cdWhen');
  if(now>=EXAM_END){title.textContent='الامتحانات خلصت';when.textContent='ارتاح بقى يا بطل، تستاهل الإجازة'}
  else if(now>=EXAM_START){title.textContent='الامتحانات بدأت!';when.textContent='ربنا معاك يا بطل، ركّز في كل امتحان جاي'}
  var msg=document.getElementById('dailyMsg'),txt=dailyMsgText(now);
  if(msg&&msg.dataset.txt!==txt){msg.dataset.txt=txt;msg.textContent=txt}
}
function startCountdown(){
  if(cdTimer)clearInterval(cdTimer);
  tickCountdown();
  cdTimer=setInterval(tickCountdown,1000);
}
var bookRotY=-24,bookRotX=-8,bookRAF=null,bookDragging=false,bookLastTouch=Date.now();
function initBook(){
  var wrap=document.getElementById('bookWrap'),book=document.getElementById('book3d');
  if(!wrap||!book)return;
  if(bookRAF)cancelAnimationFrame(bookRAF);
  var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(){book.style.transform='rotateX('+bookRotX+'deg) rotateY('+bookRotY+'deg)'}
  draw();
  var lastX=0,lastY=0;
  wrap.addEventListener('pointerdown',function(e){
    bookDragging=true;lastX=e.clientX;lastY=e.clientY;
    if(wrap.setPointerCapture)try{wrap.setPointerCapture(e.pointerId)}catch(err){}
  });
  wrap.addEventListener('pointermove',function(e){
    if(!bookDragging)return;
    bookRotY+=(e.clientX-lastX)*0.65;
    bookRotX-=(e.clientY-lastY)*0.35;
    if(bookRotX>28)bookRotX=28;
    if(bookRotX<-38)bookRotX=-38;
    lastX=e.clientX;lastY=e.clientY;draw();
  });
  function endDrag(){if(bookDragging){bookDragging=false;bookLastTouch=Date.now()}}
  wrap.addEventListener('pointerup',endDrag);
  wrap.addEventListener('pointercancel',endDrag);
  wrap.addEventListener('keydown',function(e){
    if(e.key==='ArrowLeft'){bookRotY-=18;bookLastTouch=Date.now();draw();e.preventDefault()}
    else if(e.key==='ArrowRight'){bookRotY+=18;bookLastTouch=Date.now();draw();e.preventDefault()}
    else if(e.key==='ArrowUp'){bookRotX=Math.max(-38,bookRotX-6);bookLastTouch=Date.now();draw();e.preventDefault()}
    else if(e.key==='ArrowDown'){bookRotX=Math.min(28,bookRotX+6);bookLastTouch=Date.now();draw();e.preventDefault()}
  });
  if(reduced)return;
  function spin(){
    if(!document.getElementById('book3d')){bookRAF=null;return}
    var r=wrap.getBoundingClientRect();
    var visible=r.width>0&&r.bottom>0&&r.top<window.innerHeight;
    if(visible&&!bookDragging&&Date.now()-bookLastTouch>2500){bookRotY+=0.22;draw()}
    bookRAF=requestAnimationFrame(spin);
  }
  bookRAF=requestAnimationFrame(spin);
}
function dailyChallenge(){
  var pool=[];
  DATA.subjects.forEach(function(s){
    (DATA.models[s.id]||[]).forEach(function(blocks,mi){
      blocks.forEach(function(b,bi){
        if(b[0]==='q'&&b[3]&&b[3].length===4&&b[4]>=0&&!b[6]&&b[2]&&b[2].length<=220){
          pool.push({subj:s,model:mi+1,idx:bi,q:b});
        }
      });
    });
  });
  if(!pool.length)return '';
  var seed=cairoDaySeed();
  var pick=pool[(((seed*7919)%pool.length)+pool.length)%pool.length];
  var ltr=pick.subj.dir==='ltr';
  var letters=ltr?['a','b','c','d']:['أ','ب','ج','د'];
  var fmt=function(t){return ltr?esc(t):fmtText(t)};
  var h='<section class="chal" aria-label="تحدي سؤال كل يوم"><span class="ctag">تحدي النهارده</span>'
    +'<p class="cmeta">سؤال النهارده من '+esc(pick.subj.name)+' — النموذج '+ord[pick.model-1]+'، سؤال '+esc(pick.q[1])+'</p>'
    +'<div class="qhead">'+starBtnHTML(pick.subj.id,pick.model,pick.idx)
    +'<button type="button" class="ttsBtn" onclick="speakQ(this)" aria-label="اسمع شرح السؤال والحل">🔊 الشرح الصوتي</button>'
    +(repeatCount(pick.subj.id,pick.q[2])>1?'<span class="repeatBadge">سؤال متكرر ×'+repeatCount(pick.subj.id,pick.q[2])+'</span>':'')
    +'</div>'
    +'<div dir="'+(ltr?'ltr':'rtl')+'"><div class="qtext">'+fmt(pick.q[2])+'</div><div class="opts">';
  pick.q[3].forEach(function(o,i){
    h+='<button type="button" class="opt" data-correct="'+(i===pick.q[4]?'1':'0')+'" onclick="chooseChallenge(this)"><span class="ltr-chip">'+letters[i]+'</span><span class="txt">'+fmt(o)+'</span></button>';
  });
  h+='</div><div class="feedback" dir="rtl"></div>'
    +'<div class="sol" dir="'+(ltr?'ltr':'rtl')+'"><b>'+(ltr?'Answer:':'الحل:')+'</b> '+fmt(pick.q[5])+'</div></div></section>';
  return h;
}
function chooseChallenge(btn){
  var box=btn.closest('.chal');
  if(!box||box.dataset.done)return;
  box.dataset.done='1';
  var isRight=btn.dataset.correct==='1';
  var correctText='';
  box.querySelectorAll('.opt').forEach(function(o){
    o.disabled=true;
    if(o.dataset.correct==='1'){o.classList.add('correct');correctText=o.querySelector('.txt').textContent}
  });
  btn.classList.add('picked');
  if(!isRight)btn.classList.add('wrong');
  var fb=box.querySelector('.feedback');
  fb.className='feedback show '+(isRight?'ok':'no');
  fb.innerHTML=isRight?'✓ صح يا بطل! كده تحدي النهارده خلص، تعالى بكره لسؤال جديد':'✗ غلط يا بطل، الإجابة الصح متعلم عليها بالكحلي: <span class="keepText">'+esc(correctText)+'</span> — تعالى بكره وحاول تاني';
  if(isRight){
    playCheer();
    if(srv.claimChallenge)srv.claimChallenge(box);
  }
  var sol=box.querySelector('.sol');
  if(sol)sol.classList.add('open');
  markStudied();
}
var curSubjectName='',curModelNum=0;
function updateShare(){
  var a=document.getElementById('waShare');
  if(!a)return;
  var msg='أنا حليت '+curSubjectName+' — النموذج '+ord[curModelNum-1]+' في منصة طريق النجاح للصف الثالث الإعدادي، وجبت '+score.right+' صح من '+score.done+' سؤال جاوبته (كل الأسئلة '+score.total+'). جرّب تحل انت كمان وتشوف هتجيب كام!';
  a.href='https://wa.me/?text='+encodeURIComponent(msg);
  var c=document.getElementById('waChallenge');
  if(c){
    var cmsg='أنا حليت '+curSubjectName+' — النموذج '+ord[curModelNum-1]+' في منصة طريق النجاح للصف الثالث الإعدادي وجبت '+score.right+' صح من '+score.done+'. بتحداك تحل نفس النموذج وتجيب أعلى مني! ادخل الموقع واختار '+curSubjectName+' ثم النموذج '+ord[curModelNum-1]+'.';
    c.href='https://wa.me/?text='+encodeURIComponent(cmsg);
  }
  var cert=document.getElementById('waCert');
  if(cert){
    var certMsg='أنا خلصت '+curSubjectName+' — النموذج '+ord[curModelNum-1]+' في منصة طريق النجاح للصف الثالث الإعدادي وجبت '+score.right+' من '+score.total+' وخدت شهادة تقدير!';
    cert.href='https://wa.me/?text='+encodeURIComponent(certMsg);
  }
}
var soundOn=true,audioCtx=null;
try{soundOn=localStorage.getItem('srvSound')!=='0'}catch(e){}
function toggleSound(){
  soundOn=!soundOn;
  try{localStorage.setItem('srvSound',soundOn?'1':'0')}catch(e){}
  if(srv.syncState)srv.syncState();
  var b=document.getElementById('soundBtn');
  if(b){
    b.textContent=soundOn?'🔊 الصوت شغال':'🔇 الصوت صامت';
    b.classList.toggle('off',!soundOn);
    b.setAttribute('aria-pressed',soundOn?'true':'false');
    b.setAttribute('aria-label',soundOn?'صوت التشجيع شغال، دوس للكتم':'صوت التشجيع مكتوم، دوس للتشغيل');
  }
  if(soundOn)playCheer();
}
function playCheer(){
  if(!soundOn)return;
  try{
    var AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    if(!audioCtx)audioCtx=new AC();
    if(audioCtx.state==='suspended')audioCtx.resume();
    var notes=[523.25,659.25,783.99,1046.5];
    var t0=audioCtx.currentTime+0.02;
    notes.forEach(function(freq,i){
      var osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
      osc.type='triangle';osc.frequency.value=freq;
      var start=t0+i*0.09;
      gain.gain.setValueAtTime(0.0001,start);
      gain.gain.exponentialRampToValueAtTime(0.22,start+0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+0.42);
      osc.connect(gain);gain.connect(audioCtx.destination);
      osc.start(start);osc.stop(start+0.45);
    });
  }catch(e){}
}
var starred={};
try{starred=JSON.parse(localStorage.getItem('srvStarred')||'{}')||{}}catch(e){starred={}}
var mistakes=[];
try{mistakes=JSON.parse(localStorage.getItem('srvMistakes')||'[]')||[]}catch(e){mistakes=[]}
function persistMistakes(){
  try{localStorage.setItem('srvMistakes',JSON.stringify(mistakes.slice(0,200)))}catch(e){}
  if(srv.syncState)srv.syncState();
}
function recordMistake(subjectId,model,idx){
  if(!subjectId||!model||idx==null)return;
  mistakes=mistakes.filter(function(m){return !(m.subjectId===subjectId&&m.model===model&&m.idx===idx)});
  mistakes.unshift({subjectId:subjectId,model:model,idx:idx,at:Date.now()});
  mistakes=mistakes.slice(0,200);
  persistMistakes();
}
function persistStarred(){
  try{localStorage.setItem('srvStarred',JSON.stringify(starred))}catch(e){}
  if(srv.syncState)srv.syncState();
}
function starKey(id,model,idx){return id+'|'+model+'|'+idx}
function starBtnHTML(id,model,idx){
  var on=!!starred[starKey(id,model,idx)];
  return '<button type="button" class="starBtn'+(on?' on':'')+'" data-subj="'+id+'" data-model="'+model+'" data-idx="'+idx+'" aria-pressed="'+(on?'true':'false')+'" onclick="toggleStar(this)">'+(on?'★ معلّم كصعب':'☆ علّم كصعب')+'</button>';
}
function toggleStar(btn){
  var id=btn.dataset.subj,model=+btn.dataset.model,idx=+btn.dataset.idx;
  var key=starKey(id,model,idx);
  if(starred[key]){delete starred[key]}
  else{
    var blocks=(DATA.models[id]||[])[model-1]||[];
    var b=blocks[idx];
    starred[key]={id:id,model:model,idx:idx,num:b?b[1]:'',text:b?b[2]:''};
  }
  var on=!!starred[key];
  persistStarred();
  document.querySelectorAll('.starBtn[data-subj="'+id+'"][data-model="'+model+'"][data-idx="'+idx+'"]').forEach(function(x){
    x.classList.toggle('on',on);
    x.setAttribute('aria-pressed',on?'true':'false');
    x.textContent=on?'★ معلّم كصعب':'☆ علّم كصعب';
  });
  refreshStarred();
}
function removeStar(btn){
  delete starred[btn.dataset.key];
  persistStarred();
  refreshStarred();
}
function starredHTML(){
  var keys=Object.keys(starred);
  var h='<section class="starred" aria-label="الأسئلة المعلمة كصعبة"><h2>★ الأسئلة اللي علّمتها كصعبة</h2>';
  if(!keys.length){
    h+='<p class="snote2">لسه معلّمتش أي سؤال. دوس «☆ علّم كصعب» جنب أي سؤال صعب عليك، وهتلاقيه متجمع هنا بالمادة والنموذج عشان ترجع له. العلامات محفوظة وترجع لك كل مرة تفتح.</p>';
  }else{
    h+='<p class="snote2">دوس على أي سؤال عشان تروح له على طول. العلامات محفوظة وترجع لك كل مرة تفتح.</p>';
    keys.forEach(function(key){
      var it=starred[key],s=subj(it.id);
      var snippet=String(it.text||'').replace(/\s+/g,' ').slice(0,90);
      h+='<div class="starItem"><button type="button" class="starGo" onclick="goStarred(\''+it.id+'\','+it.model+','+it.idx+')"><b>'+esc(s?s.name:it.id)+' — النموذج '+ord[it.model-1]+'، سؤال '+esc(it.num)+'</b><br>'+esc(snippet)+'</button>'
        +'<button type="button" class="starDel" data-key="'+key+'" onclick="removeStar(this)" aria-label="شيل العلامة">شيل</button></div>';
    });
  }
  return h+'</section>';
}
function refreshStarred(){
  var wrap=document.getElementById('starredWrap');
  if(wrap)wrap.innerHTML=starredHTML();
}
function goStarred(id,model,idx){
  syncTopTab('home');
  syncBottomTab('home');
  renderModel(id,model);
  setTimeout(function(){
    var el=document.getElementById('qidx-'+idx);
    if(el){
      el.scrollIntoView({behavior:'smooth',block:'center'});
      el.classList.add('flash');
      setTimeout(function(){el.classList.remove('flash')},2200);
    }
  },60);
}
var repeatCache={};
function normQ(t,mask){
  t=String(t||'').toLowerCase().replace(/[ً-ٰٟـ]/g,'');
  t=t.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي');
  t=t.replace(/[٠-٩]/g,function(c){return String(c.charCodeAt(0)-0x660)});
  if(mask)t=t.replace(/\d+(?:\.\d+)?/g,'#');
  return t.replace(/[^\w#\u0600-\u06FF]+/g,'');
}
function repeatCount(id,text){
  if(!repeatCache[id]){
    var exact={},masked={};
    (DATA.models[id]||[]).forEach(function(blocks){
      blocks.forEach(function(b){
        if(b[0]==='q'&&b[2]){
          var ke=normQ(b[2],false),km=normQ(b[2],true);
          if(ke.length>=12)exact[ke]=(exact[ke]||0)+1;
          if(km.length>=25)masked[km]=(masked[km]||0)+1;
        }
      });
    });
    repeatCache[id]={exact:exact,masked:masked};
  }
  var c=repeatCache[id];
  return Math.max(c.exact[normQ(text,false)]||0,c.masked[normQ(text,true)]||0);
}
var SUMMARIES={
arabic:['المنادى: العلم المفرد والنكرة المقصودة مبنيان على ما يُرفعان به، والمضاف والشبيه بالمضاف والنكرة غير المقصودة منصوبة.',
'البدل يتبع المبدل منه في الإعراب، وأنواعه: بدل مطابق، وبدل بعض من كل، وبدل اشتمال.',
'الممنوع من الصرف يُجر بالفتحة نيابة عن الكسرة، إلا إذا عُرّف بـ«ال» أو أُضيف فيُجر بالكسرة.',
'التشبيه له مشبه ومشبه به وأداة ووجه شبه، والاستعارة تصريحية إذا صُرّح بالمشبه به ومكنية إذا حُذف.',
'الكناية لفظ أُطلق وأُريد به لازم معناه، مثل «طويل النجاد» كناية عن الطول.',
'في التعبير: مقدمة مشوقة، وعرض مرتب بفقرات، وخاتمة تلخص الفكرة، مع علامات ترقيم صحيحة.',
'راجع الهمزات: همزة الوصل تُنطق في أول الكلام وتسقط في وسطه، وهمزة القطع تُنطق دائمًا.'],
english:['Present perfect: have/has + past participle, with just, already, yet, ever and never.',
'Passive voice: be + past participle. Example: The answers will be finished soon.',
'If conditionals: If + present simple, will + infinitive for real future possibilities.',
'Modal verbs (should, must, can) are followed by the infinitive without to.',
'Adverbs often end in -ly: careful → carefully. Prefixes un- and im- can give the opposite: patient → impatient.',
'Comparatives: adjective + -er + than, or more + adjective + than for long adjectives.',
'In reading, find the main idea first, then look for details and the meaning of words from context.'],
math:['قوانين الأسس: أس الأس يُضرب، وضرب القوى ذات الأساس الواحد يجمع الأسس، والقسمة تطرح الأسس، وأي عدد أس صفر يساوي 1.',
'رأس منحنى الدالة f(x) = ax² + bx + c إحداثيه x يساوي -b ÷ 2a.',
'أصفار الدالة هي قيم x التي تجعل f(x) = 0، ومجال الكسر الجبري هو R ما عدا أصفار المقام.',
'معامل التمدد من نقطة الأصل = إحداثي الصورة ÷ إحداثي الأصل، وأقل من 1 يعني تصغير.',
'نسبة محيطي مضلعين متشابهين تساوي نسبة التشابه بين أطوال الأضلاع المتناظرة.',
'جا = المقابل ÷ الوتر، جتا = المجاور ÷ الوتر، ظا = المقابل ÷ المجاور، ومربع جا الزاوية + مربع جتا الزاوية = 1.',
'الزوايا الخاصة: جا30 = جتا60 = 1/2، وظا45 = 1، وظا60 = √3، وجتا θ = جا(90° - θ).',
'ميل المستقيم = فرق الصادات ÷ فرق السينات، والمتوازيان ميلاهما متساويان، والمتعامدان حاصل ضرب ميليهما = -1.',
'معادلة المستقيم: y = mx + c، والمدى = أكبر قيمة - أصغر قيمة، والمدى الربيعي = الربيع الأعلى - الربيع الأدنى.'],
mathen:['Exponents: multiply powers of powers, add exponents when multiplying same base, subtract when dividing, and any number to power zero equals 1.',
'Vertex of f(x) = ax² + bx + c has x-coordinate -b ÷ 2a.',
'Zeros of a function are the x values where f(x) = 0. Domain of a rational function is R except zeros of the denominator.',
'Dilation factor from the origin = image coordinate ÷ original coordinate; less than 1 means reduction.',
'Ratio of perimeters of similar polygons equals the similarity ratio of corresponding sides.',
'sin = opposite ÷ hypotenuse, cos = adjacent ÷ hypotenuse, tan = opposite ÷ adjacent, and sin²θ + cos²θ = 1.',
'Special angles: sin30 = cos60 = 1/2, tan45 = 1, tan60 = √3, and cos θ = sin(90° - θ).',
'Slope = change in y ÷ change in x. Parallel lines have equal slopes; perpendicular slopes multiply to -1.',
'Line equation: y = mx + c. Range = max - min. Interquartile range = upper quartile - lower quartile.'],
science:['قانون أوم: فرق الجهد = شدة التيار × المقاومة (V = I × R)، والقدرة الكهربية P = V × I.',
'كمية الشحنة Q = I × t، والطاقة الكهربية E = V × Q، ووحدة فرق الجهد الفولت = جول ÷ كولوم.',
'المقاومات على التوالي تُجمع، وعلى التوازي مقلوب المكافئة يساوي مجموع مقلوبات المقاومات.',
'المحرك الكهربي يحول الطاقة الكهربية إلى حركية، والمولد يعكس التحويل.',
'مثلث الاحتراق: وقود + أكسجين + حرارة، وإزالة أي ضلع تطفئ النار.',
'أكاسيد الفلزات قاعدية وأكاسيد اللافلزات حمضية، والفلز الأنشط يحل محل الأقل نشاطًا في محاليل أملاحه.',
'الجين جزء من DNA يحمل معلومة صفة وراثية، وفي تزاوج هجينين (Tt × Tt) النسبة الظاهرية 3 : 1.',
'الكربون-14 يُستخدم لتقدير أعمار الحفريات، والتراكيب المتماثلة تشابه في التركيب وتختلف في الوظيفة.'],
scienceen:['Ohm law: V = I × R. Electric power: P = V × I.',
'Charge Q = I × t, and electric energy E = V × Q. One volt equals one joule per coulomb.',
'Resistors in series add up. In parallel, the reciprocal of the equivalent resistance is the sum of reciprocals.',
'An electric motor changes electrical energy into kinetic energy; a generator does the opposite.',
'Fire triangle: fuel + oxygen + heat. Removing any side puts the fire out.',
'Metal oxides are basic and non-metal oxides are acidic. A more active metal displaces a less active one from its salt solution.',
'A gene is part of DNA carrying information for a trait. Tt × Tt gives a 3 : 1 phenotype ratio.',
'Carbon-14 is used to estimate fossil ages. Homologous structures share structure but differ in function.'],
social:['محمد علي بنى دولة حديثة: جيش قوي، وصناعة، وتعليم، وبعثات للخارج، ومطبعة أميرية.',
'معاهدة لندن 1840 حدّت من قوة محمد علي وقصرت حكمه على مصر والسودان بالوراثة.',
'مظاهرة عابدين 1881 بقيادة أحمد عرابي طالبت بحقوق الجيش والشعب، وانتهت الثورة بالاحتلال البريطاني 1882.',
'صندوق الدين أُنشئ لمراقبة مالية مصر وسداد ديونها، وكان بابًا للتدخل الأجنبي.',
'مصطفى كامل أسس الحزب الوطني وجريدة اللواء، وطالب بالجلاء والدستور والتعليم.',
'الاتفاق الودي 1904 بين إنجلترا وفرنسا أضعف دعم فرنسا للحركة الوطنية المصرية.',
'قارات العالم الجديد: أمريكا الشمالية والجنوبية وأستراليا، واكتُشفت بعد الكشوف الجغرافية الأوروبية.',
'حشائش البراري في أمريكا الشمالية، والبامباس في الأرجنتين، والسافانا حشائش مدارية طويلة.'],
religion:['العقيدة أساسها الإيمان بالله وملائكته وكتبه ورسله واليوم الآخر والقدر خيره وشره.',
'سورة الحشر تتحدث عن إجلاء بني النضير، وتختم بأسماء الله الحسنى وصفاته.',
'المد الطبيعي: مد لا تقوم ذات حرف المد إلا به، ولا يتوقف على همز أو سكون.',
'الصلاة عماد الدين، ويُنهى عن الصلاة بعد الفجر حتى تطلع الشمس وبعد العصر حتى تغرب.',
'من سير الصحابة والتابعين نتعلم الثبات على الحق وحب العلم وخدمة الناس.',
'القيم الإسلامية: الصدق والأمانة والرحمة وحسن الخلق، وهي ثمرة الإيمان الحقيقي.'],
tech:['الخوارزمية خطوات مرتبة لحل مشكلة، والتسلسلية تنفذ الخطوات بالترتيب من الأول للآخر.',
'في بايثون: النص String بين علامتي تنصيص، والقائمة List بين قوسين مربعين وتقبل التعديل.',
'الفهرس يبدأ من صفر، والفهرس -1 يعني آخر عنصر في النص أو القائمة.',
'الدالة تُعرّف بـ def وتستقبل مدخلات وتعيد نتيجة بـ return عند الحاجة.',
'try و except تحمي البرنامج من التوقف عند حدوث خطأ مثل تحويل نص غير رقمي بـ int.',
'الذكاء الاصطناعي يستخدم خوارزميات للتعلم والتنبؤ، وشارك بياناتك وصورك بحذر لأنها قد تُحفظ على خوادم.',
'الحيل النفسية Dark Patterns تصميمات تخدع المستخدم ليدفع أو يستمر في اللعب دون أن ينتبه.'],
ict:['An algorithm is an ordered set of steps. A sequential algorithm runs steps in order, first to last.',
'In Python, a string is text in quotes, and a list uses square brackets and can be changed.',
'Indexing starts at 0, and index -1 means the last item of a string or list.',
'A function is defined with def, can take inputs, and can return a result with return.',
'try and except protect the program from crashing on errors, like int("abc").',
'AI uses algorithms to learn and predict. Share personal photos and data carefully; they may be stored on servers.',
'Dark patterns are designs that trick users into paying or staying in a game without noticing.'],
art:['المدرسة التعبيرية تعبّر عن المشاعر بتحوير الأشكال والألوان القوية، ومن فنانيها جاذبية سري.',
'المدرسة السيريالية تعتمد على الخيال والأحلام والرموز الغريبة غير المنطقية.',
'عناصر التصميم: النقطة والخط والشكل واللون والملمس، وتوازنها يصنع عملًا ناجحًا.',
'الألوان الأساسية: أحمر وأزرق وأصفر، وبمزجها نحصل على الألوان الثانوية.',
'الملصق الإعلاني: فكرة واضحة، وعبارة قصيرة مقروءة، وصورة أو رمز قوي، وتوازن في المساحة.',
'في الأشغال الفنية راعِ نظافة القص، وتناسق الألوان، وإحكام اللصق، وإخراج العمل بشكل نظيف.']
};
function summaryHTML(id){
  var items=SUMMARIES[id];
  if(!items)return '';
  var ltr=subj(id)&&subj(id).dir==='ltr';
  var h='<details class="summary" dir="'+(ltr?'ltr':'rtl')+'"><summary>'+(ltr?'Laws & key points summary':'ملخص القوانين وأهم النقاط')+'</summary><ul>';
  items.forEach(function(t){h+='<li>'+(ltr?esc(t):fmtText(t))+'</li>'});
  return h+'</ul></details>';
}
var leaders=[],streakDays=0,studiedToday=false;
function leadersHTML(){
  var b=srv.board;
  var h='<section class="leaders" aria-label="أوائل حل النماذج"><h2>🏆 أوائل حل النماذج</h2>'
    +'<div class="streak" id="streakBox">🔥 سلسلة المذاكرة: '+(srv.streakDays||streakDays)+' يوم'+((srv.studiedToday||studiedToday)?' — حلّيت النهارده، عاش يا بطل!':' — حل سؤال النهارده عشان تبدأ السلسلة')+'</div>'
    +'<p class="snote2">دي ترتيب أوائل حقيقي من السيرفر، بيجمع نتائج كل الطلاب اللي سجّلوا اسمهم بعد ما خلصوا نموذج.</p>';
  if(b.loading){h+='<p class="snote2">بنحمّل ترتيب الأوائل من السيرفر...</p>'}
  else if(b.error){h+='<p class="snote2">معرفناش نجيب ترتيب الأوائل دلوقتي. <button type="button" class="ttsBtn" onclick="srvRefreshBoard()">حاول تاني</button></p>'}
  else if(!b.leaders.length){
    h+='<p class="snote2">لسه مفيش نتائج متسجلة على السيرفر. حل أي نموذج واكتب اسمك في آخره عشان تبقى أول اسم هنا.</p>';
  }else{
    b.leaders.forEach(function(r,i){
      h+='<div class="leaderRow"><span class="rank">'+(i+1)+'</span><span><b>'+esc(r.name)+'</b>'+(r.school?' — '+esc(r.school):'')+'<br>'+esc(r.subj)+' — النموذج '+ord[r.model-1]+'، '+r.right+' صح من '+r.done+'</span><span class="pct">'+r.pct+'%</span></div>';
    });
  }
  return h+'</section>';
}
function refreshLeaders(){
  var wrap=document.getElementById('leadersWrap');
  if(wrap)wrap.innerHTML=leadersHTML();
  var honor=document.getElementById('honorWrap');
  if(honor)honor.innerHTML=weeklyHonorHTML();
  refreshStats();
}
function markStudied(){
  if(studiedToday)return;
  studiedToday=true;streakDays=1;
  var box=document.getElementById('streakBox');
  if(box)box.textContent='🔥 سلسلة المذاكرة: '+streakDays+' يوم — حلّيت النهارده، عاش يا بطل!';
}
var recordedThisModel=false;
function qualifiesForLeaders(pct){
  if(pct<50)return false;
  var rows=srv.board.leaders;
  if(rows.length<10)return true;
  return pct>rows[9].pct;
}
function checkFinish(){
  var panel=document.getElementById('finishPanel');
  var row=document.getElementById('recordRow');
  var cert=document.getElementById('certRow');
  if(!panel||!row)return;
  if(score.total===0||score.done<score.total){panel.hidden=true;row.hidden=true;if(cert)cert.hidden=true;return}
  if(timerOn){timerElapsed=Math.floor((Date.now()-timerStart)/1000);timerOn=false;clearInterval(timerInt);
    var tb=document.getElementById('timerBtn');if(tb)tb.textContent='⏱ وضع تحدي ضد الوقت';
    var tt=document.getElementById('timerText');if(tt)tt.textContent='وقتك: '+fmtTime(timerElapsed);}
  if(cert)cert.hidden=false;
  srv.onFinish(score,curSubjectId,curModelNum);
  var pct=Math.round(score.right*100/score.total);
  panel.hidden=false;
  if(recordedThisModel){
    panel.textContent='خلصت النموذج! درجتك '+score.right+' من '+score.total+' ('+pct+'%) واسمك اتسجل خلاص في ترتيب الأوائل. عاش يا بطل!';
    row.hidden=true;
  }else if(qualifiesForLeaders(pct)){
    panel.textContent='خلصت النموذج! درجتك '+score.right+' من '+score.total+' ('+pct+'%). درجتك دي تدخل ترتيب الأوائل، '+(isLoggedIn()?'اكتب اسمك تحت عشان تتسجل.':'سجّل دخول تحت عشان اسمك يتسجل وتقدمك يتحفظ على حسابك.');
    row.hidden=false;
  }else{
    panel.textContent='خلصت النموذج! درجتك '+score.right+' من '+score.total+' ('+pct+'%). درجتك المرة دي مش هتدخل ترتيب الأوائل، راجع الحلول وحاول تاني وهتوصل.';
    row.hidden=true;
  }
  if(timerElapsed>0)panel.textContent+=' خلصت تحدي الوقت في '+fmtTime(timerElapsed)+' دقيقة.';
  panel.textContent+=isLoggedIn()
    ?' ✓ اتحفظ حلك على حسابك على السيرفر واتعلم على النموذج بعلامة صح.'
    :' تقدمك محفوظ على الجهاز ده دلوقتي، سجّل دخول عشان يتحفظ على حسابك ويرجع لك من أي موبايل وتاخد نقاطك وترتيبك.';
  var again=document.createElement('button');
  again.type='button';again.className='waShare resolveBtn';
  again.textContent='🔁 حل النموذج من جديد';
  again.onclick=function(){renderModel(curSubjectId,curModelNum)};
  panel.appendChild(document.createElement('br'));
  panel.appendChild(again);
  if(!isLoggedIn()){
    var loginBtn=document.createElement('button');
    loginBtn.type='button';loginBtn.className='waShare resolveBtn';loginBtn.style.marginInlineStart='.45rem';
    loginBtn.textContent='🔐 سجّل دخول واحفظ تقدمي';
    loginBtn.onclick=function(){loginForProgress()};
    panel.appendChild(loginBtn);
  }
  var acts=[
    ['💬 شارك نتيجتي واتساب',function(){
      var a=document.getElementById('waShare');
      if(a)window.open(a.href,'_blank','noopener');
    }],
    ['📋 انسخ نتيجتي',function(){copyResult(this)}],
    ['⬇ نزّل النموذج PDF',function(){downloadModel(curSubjectId,curModelNum)}],
    ['🖨 اطبع مفتاح الإجابات',function(){downloadAnswerKey(curSubjectId,curModelNum)}]
  ];
  acts.forEach(function(pair){
    var b=document.createElement('button');
    b.type='button';b.className='waShare resolveBtn';b.style.marginInlineStart='.45rem';
    b.textContent=pair[0];
    b.onclick=pair[1];
    panel.appendChild(b);
  });
}
function loginForProgress(){
  if(!srv.openLogin)return;
  var pct=score.total?Math.round(score.right*100/score.total):0;
  if(score.done>0&&!recordedThisModel&&qualifiesForLeaders(pct)){
    srv.openLogin('سجّل دخول أو اعمل حساب عشان تقدمك ونقاطك يتحفظوا على حسابك، ونتيجتك في النموذج ده هتتسجل في الأوائل لوحدها أول ما تدخل.',
      {kind:'pendingResult',result:{subjectId:curSubjectId,subjectName:curSubjectName,model:curModelNum,right:score.right,done:score.done,total:score.total}});
  }else{
    srv.openLogin('سجّل دخول أو اعمل حساب عشان تقدمك في النموذج ده ونقاطك وترتيبك يتحفظوا على حسابك ويرجعوا لك من أي موبايل. التقدم اللي عملته كزائر هيتنقل لحسابك ومش هيضيع.',
      {kind:'panel',panelId:'panel-account'});
  }
}
function loginForModel(){
  if(!srv.openLogin)return;
  srv.openLogin('انت بتحل كزائر دلوقتي. سجّل دخول أو اعمل حساب قبل ما تبدأ عشان تقدمك ونقاطك وأسئلتك الصعبة وأخطائك يتحفظوا على حسابك ويرجعوا لك من أي موبايل، وهنرجعك لنفس النموذج على طول.',
    {kind:'model',subjectId:curSubjectId,model:curModelNum});
}
function recordResult(){
  var input=document.getElementById('recordName');
  var schoolInput=document.getElementById('recordSchool');
  var msg=document.getElementById('recordMsg');
  if(score.done===0){
    if(msg)msg.textContent='حل سؤال واحد على الأقل الأول، وبعدين سجّل نتيجتك.';
    return;
  }
  if(!isLoggedIn()&&srv.openLogin){
    srv.openLogin('عشان اسمك يدخل ترتيب الأوائل وتقدمك ونقاطك يتحفظوا على حسابك، سجّل دخول أو اعمل حساب جديد، ونتيجتك في النموذج ده هتتسجل لوحدها أول ما تدخل.',
      {kind:'pendingResult',result:{subjectId:curSubjectId,subjectName:curSubjectName,model:curModelNum,right:score.right,done:score.done,total:score.total}});
    return;
  }
  var name=input&&input.value.trim()?input.value.trim():(srv.studentName()||'طالب');
  var school=schoolInput&&schoolInput.value.trim()?schoolInput.value.trim():srv.studentSchool();
  var pct=Math.round(score.right*100/score.total);
  if(msg)msg.textContent='بنسجّل نتيجتك على السيرفر...';
  var govInput=document.getElementById('recordGov');
  srv.submitResult({name:name,school:school,governorate:govInput?govInput.value:'',subjectId:curSubjectId,subjectName:curSubjectName,model:curModelNum,right:score.right,done:score.done,total:score.total}).then(function(res){
    leaders.push({name:name,subj:curSubjectName,subjId:curSubjectId,model:curModelNum,right:score.right,done:score.done,pct:pct,at:Date.now()});
    recordedThisModel=true;
    if(msg)msg.textContent=res.message;
    refreshLeaders();
    checkFinish();
  }).catch(function(e){
    if(msg)msg.textContent='معرفناش نسجّل النتيجة على السيرفر دلوقتي، حاول تاني بعد شوية.';
  });
}
function toggleFocus(){
  var on=document.body.classList.toggle('focus');
  var b=document.getElementById('focusBtn');
  if(b){b.setAttribute('aria-pressed',on?'true':'false');b.textContent=on?'🎧 وضع التركيز شغال':'🎧 وضع التركيز'}
  window.scrollTo(0,0);
}
function speakQ(btn){
  if(!('speechSynthesis' in window))return;
  if(window.speechSynthesis.speaking){window.speechSynthesis.cancel();return}
  var box=btn.closest('.q')||btn.closest('.chal');
  if(!box)return;
  var parts=[];
  var qt=box.querySelector('.qtext');
  if(qt)parts.push(qt.textContent);
  box.querySelectorAll('.opt .txt').forEach(function(o){parts.push(o.textContent)});
  var sol=box.querySelector('.sol');
  if(sol)parts.push(sol.textContent.replace(/^\s*(الحل|Answer):\s*/,''));
  var text=parts.join('. ');
  if(!text)return;
  var ltr=box.closest('[dir="ltr"]')||document.querySelector('.booklet.ltr');
  var u=new SpeechSynthesisUtterance(text);
  u.lang=ltr?'en-US':'ar-EG';
  u.rate=0.95;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}
var curSubjectId='';
var modelStartedAt=0,solutionsOpened=0;
function downloadAnswerKey(sid,modelNum){
  sid=sid||curSubjectId;modelNum=modelNum||curModelNum;
  var s=subj(sid);
  var blocks=(DATA.models[sid]||[])[modelNum-1]||[];
  var ltr=s&&s.dir==='ltr';
  var letters=ltr?['a','b','c','d','e']:['أ','ب','ج','د','هـ'];
  var rows='';
  blocks.forEach(function(b){
    if(b[0]!=='q')return;
    var ans='';
    if(b[3]&&b[3].length&&b[4]>=0)ans='('+letters[b[4]]+') '+b[3][b[4]];
    else if(b[5])ans=String(b[5]);
    if(ans)rows+='<tr><td>'+esc(b[1]||'')+'</td><td>'+esc(String(b[2]||'').replace(/\s+/g,' ').slice(0,160))+'</td><td>'+esc(ans)+'</td></tr>';
  });
  var html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>مفتاح إجابات '+esc(s?s.name:'')+' — النموذج '+ord[modelNum-1]+'</title>'
    +'<style>body{font-family:Tahoma,Arial,sans-serif;background:#eaf1fd;margin:0;padding:2rem;color:#10233f}.key{background:#fff;border:4px solid #0a1f44;border-radius:24px;max-width:860px;margin:auto;padding:2.5rem 2rem}h1{color:#0a1f44;text-align:center}.uiSvg{width:100%;height:100%;display:block}table{width:100%;border-collapse:collapse;margin:1rem 0}td,th{border:1.5px solid #c9d8f2;padding:.55rem .7rem;text-align:start;line-height:1.8}th{background:#12306b;color:#fff}button{font:inherit;font-weight:900;background:#0a1f44;color:#fff;border:none;border-radius:999px;padding:.7rem 2rem;cursor:pointer}.advice{background:#fff8ec;border:2px solid #f5a623;border-radius:14px;padding:.8rem 1rem;line-height:2;font-weight:700}@media print{button{display:none}body{background:#fff}}</style></head><body>'
    +'<div class="key"><h1><span style="display:inline-block;width:2rem;height:2rem;vertical-align:-.3rem;color:#0b1220">'+uiIcon('bookOpen')+'</span> مفتاح إجابات '+(s?esc(s.name):'')+' — النموذج '+ord[modelNum-1]+'</h1>'
    +'<p style="text-align:center">منصة طريق النجاح — الصف الثالث الإعدادي</p>'
    +'<p class="advice"><span style="display:inline-block;width:1.3rem;height:1.3rem;vertical-align:-.25rem;color:#0b1220">'+uiIcon('bulb')+'</span> راجع بيه بعد ما تحل بنفسك، أصل لو غشيت إنت مش بتضحك على حد غير نفسك، وفي اللجنة مفيش مفتاح ينقذك.</p>'
    +'<table><tr><th>السؤال</th><th>نص السؤال</th><th>الإجابة</th></tr>'+rows+'</table>'
    +'<p style="text-align:center"><b>عبدالعزيز</b> — صاحب المنصة</p>'
    +'<p style="text-align:center"><button onclick="window.print()">اطبع أو احفظ PDF</button></p></div></body></html>';
  var blob=new Blob([html],{type:'text/html;charset=utf-8'});
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='answer-key-'+sid+'-'+modelNum+'.html';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
}
function copyResult(btn){
  var pct=score.total?Math.round(score.right*100/score.total):0;
  var msg='أنا حليت '+curSubjectName+' — النموذج '+ord[curModelNum-1]+' في منصة طريق النجاح للصف الثالث الإعدادي وجبت '+score.right+' صح من '+score.total+' ('+pct+'%). جرّب تحل انت كمان ونشوف مين يجيب أعلى!';
  var done=function(){
    if(btn){var old=btn.textContent;btn.textContent='اتنسخت نتيجتك';setTimeout(function(){btn.textContent=old},2600)}
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(msg).then(done,function(){fallbackCopy(msg);done()});
  }else{fallbackCopy(msg);done()}
}
function downloadModel(sid,modelNum){
  sid=sid||curSubjectId;modelNum=modelNum||curModelNum;
  var s=subj(sid);
  var blocks=(DATA.models[sid]||[])[modelNum-1]||[];
  var ltr=s&&s.dir==='ltr';
  var fmt=function(t){return ltr?esc(t):fmtText(t)};
  var letters=ltr?['a','b','c','d','e']:['أ','ب','ج','د','هـ'];
  var body='',answers='';
  blocks.forEach(function(b){
    if(b[0]==='s'){body+='<h2>'+fmt(b[1])+'</h2>'}
    else if(b[0]==='q'){
      body+='<div class="q"><p><b>'+esc(b[1])+'.</b> '+fmt(b[2])+'</p>';
      if(b[3]&&b[3].length){
        body+='<ol class="opts">';
        b[3].forEach(function(o,i){body+='<li>('+letters[i]+') '+fmt(o)+'</li>'});
        body+='</ol>';
      }
      body+='</div>';
      if(b[5])answers+='<p><b>'+esc(b[1])+'.</b> '+fmt(b[5])+'</p>';
    }
  });
  var html='<!doctype html><html lang="'+(ltr?'en':'ar')+'" dir="'+(ltr?'ltr':'rtl')+'"><head><meta charset="utf-8">'
    +'<title>'+esc(s?s.name:'')+' — النموذج '+ord[modelNum-1]+'</title>'
    +'<style>body{font-family:Tahoma,Arial,sans-serif;line-height:1.9;margin:2rem;color:#10233f}h1{text-align:center}h2{background:#12306b;color:#fff;padding:.4rem 1rem;border-radius:10px}.q{border:1.5px solid #c9d8f2;border-radius:14px;padding:.8rem 1rem;margin:.8rem 0;page-break-inside:avoid}.opts{list-style:none;padding:0}.mathrun{unicode-bidi:isolate}.answers{page-break-before:always}button{font:inherit;font-weight:900;background:#0a1f44;color:#fff;border:none;border-radius:999px;padding:.7rem 2rem;cursor:pointer}@media print{button{display:none}}</style></head><body>'
    +'<h1>النماذج الاسترشادية — الصف الثالث الإعدادي</h1><h1>'+esc(s?s.name:'')+' — النموذج '+ord[modelNum-1]+'</h1>'
    +'<p style="text-align:center"><button onclick="window.'+'print()">اطبع أو احفظ PDF</button></p>'
    +body+'<div class="answers"><h2>الحلول</h2>'+answers+'</div></body></html>';
  var blob=new Blob([html],{type:'text/html;charset=utf-8'});
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=sid+'-model-'+modelNum+'.html';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
}
var MISTAKES={
arabic:['إعراب المنادى من غير ما تحدد نوعه الأول: علم مفرد ولا مضاف ولا نكرة مقصودة.','نسيان إن الممنوع من الصرف بيُجر بالفتحة إلا مع «ال» أو الإضافة.','الخلط بين الاستعارة التصريحية والمكنية: شوف المشبه به مذكور ولا محذوف.','كتابة الهمزات غلط في الإملاء، خصوصًا همزة الوصل والقطع.'],
english:['Forgetting have/has before the past participle in the present perfect.','Using to after modal verbs like should and must.','Mixing passive and active: check who does the action.','Answering reading questions from memory instead of the passage.'],
math:['نسيان استبعاد أصفار المقام من مجال الكسر الجبري.','الخلط بين جا وجتا: جا يقابل المقابل، وجتا يقابل المجاور.','إشارة الميل: المتعامدان حاصل ضرب ميليهما -1 مش 1.','نسيان كتابة مجموعة الحل بين قوسين { } في أسئلة المجموعات.'],
mathen:['Forgetting to exclude zeros of the denominator from the domain.','Mixing sin and cos: sin uses opposite, cos uses adjacent.','Perpendicular slopes multiply to -1, not 1.','Writing the solution set without braces { }.'],
science:['الخلط بين التوالي والتوازي في حساب المقاومة المكافئة.','نسيان الوحدات: الفولت والأمبير والأوم والجول.','عكس اتجاه تحويل الطاقة بين المحرك والمولد.','الخلط بين أكاسيد الفلزات القاعدية وأكاسيد اللافلزات الحمضية.'],
scienceen:['Mixing series and parallel when finding equivalent resistance.','Forgetting units: volt, ampere, ohm and joule.','Reversing energy conversion in motor and generator.','Mixing basic metal oxides with acidic non-metal oxides.'],
social:['الخلط بين التواريخ: معاهدة لندن 1840، عابدين 1881، الاحتلال 1882، الاتفاق الودي 1904.','نسيان ربط كل حدث بسببه ونتيجته في أسئلة «بم تفسر».','الخلط بين حشائش البراري والبامباس والسافانا وأماكنها.','الإجابة من غير أمثلة من الدرس في أسئلة «دلل».'],
religion:['الخلط بين أحكام التجويد: المد الطبيعي لا يتوقف على همز أو سكون.','حفظ الآيات من غير فهم معاني الكلمات الصعبة.','نسيان الأدلة من القرآن والسنة في أسئلة العبادات والقيم.'],
tech:['نسيان إن الفهرس بيبدأ من صفر، وإن -1 يعني آخر عنصر.','الخلط بين النص String والقائمة List في بايثون.','كتابة try من غير except فالبرنامج يقع عند الخطأ.','مشاركة صور وبيانات شخصية مع تطبيقات الذكاء الاصطناعي من غير حذر.'],
ict:['Forgetting indexing starts at 0 and -1 means the last item.','Mixing strings and lists in Python.','Writing try without except, so errors crash the program.','Sharing personal photos and data with AI apps carelessly.'],
art:['الخلط بين المدرسة التعبيرية والسيريالية في سمات كل واحدة.','نسيان التوازن بين عناصر التصميم في الملصق.','إخراج العمل من غير نظافة في القص واللصق والتشطيب.']
};
function detailsList(title,items,ltr){
  var h='<details class="summary" dir="'+(ltr?'ltr':'rtl')+'"><summary>'+title+'</summary><ul>';
  items.forEach(function(t){h+='<li>'+(ltr?esc(t):fmtText(t))+'</li>'});
  return h+'</ul></details>';
}
function nightHTML(id){
  var ltr=subj(id)&&subj(id).dir==='ltr';
  var items=(SUMMARIES[id]||[]).slice(0,4);
  items=items.concat(ltr?['Revise the most repeated questions in this subject before sleeping.']:['راجع أهم الأسئلة المتكررة في المادة دي قبل ما تنام، ونام بدري عشان تركيزك يبقى عالي.']);
  return detailsList(ltr?'Exam-night summary':'ملخص ليلة الامتحان',items,ltr);
}
function mistakesHTML(id){
  var ltr=subj(id)&&subj(id).dir==='ltr';
  return detailsList(ltr?'Common mistakes students make':'أخطاء شائعة الطلبة بيقعوا فيها',MISTAKES[id]||[],ltr);
}
var topRepCache={};
function topRepeated(id){
  if(topRepCache[id])return topRepCache[id];
  var seen={},list=[];
  (DATA.models[id]||[]).forEach(function(blocks,mi){
    blocks.forEach(function(b,bi){
      if(b[0]!=='q'||!b[2])return;
      var key=normQ(b[2],true);
      if(seen[key])return;
      seen[key]=1;
      var c=repeatCount(id,b[2]);
      if(c>=3)list.push({id:id,model:mi+1,idx:bi,num:b[1],text:b[2],count:c});
    });
  });
  list.sort(function(a,b){return b.count-a.count});
  topRepCache[id]=list.slice(0,8);
  return topRepCache[id];
}
function repeatedItemsHTML(id){
  var list=topRepeated(id);
  if(!list.length)return '<p class="snote2">مفيش أسئلة متكررة 3 مرات أو أكتر في المادة دي.</p>';
  var h='';
  list.forEach(function(it){
    var snippet=String(it.text||'').replace(/\s+/g,' ').slice(0,110);
    h+='<div class="starItem"><button type="button" class="starGo" onclick="goStarred(\''+it.id+'\','+it.model+','+it.idx+')"><b>سؤال متكرر ×'+it.count+' — النموذج '+ord[it.model-1]+'، سؤال '+esc(it.num)+'</b><br>'+esc(snippet)+'</button></div>';
  });
  return h;
}
function renderRepeated(id){
  var h='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>أهم الأسئلة المتكررة</h1>'
    +'<p class="sub">دي أكتر أسئلة اتكررت أو شبه اتكررت بين نماذج كل مادة، دوس على السؤال عشان تروح له وتحله.</p>';
  var subjects=id?[subj(id)]:DATA.subjects;
  subjects.forEach(function(s){
    if(!s)return;
    h+='<section class="toolCard"><h2>'+esc(s.name)+'</h2>'+repeatedItemsHTML(s.id)+'</section>';
  });
  view.innerHTML=h;window.scrollTo(0,0);
}
function renderQuick(id){
  var s=subj(id),ltr=s.dir==='ltr';
  var h='<button class="back" onclick="renderSubject(\''+id+'\')">→ نماذج '+esc(s.name)+'</button>'
    +'<h1>مراجعة سريعة قبل الامتحان — '+esc(s.name)+'</h1>'
    +'<section class="toolCard"><h2>أهم القوانين والنقاط</h2><ul style="line-height:2;font-weight:800;padding-inline-start:1.3rem" dir="'+(ltr?'ltr':'rtl')+'">';
  (SUMMARIES[id]||[]).forEach(function(t){h+='<li>'+(ltr?esc(t):fmtText(t))+'</li>'});
  h+='</ul></section>'+mistakesHTML(id)
    +'<section class="toolCard"><h2>أهم الأسئلة المتكررة</h2>'+repeatedItemsHTML(id)+'</section>'
    +'<button type="button" class="toolBtn" style="width:100%" onclick="renderSubject(\''+id+'\')">ابدأ حل نموذج دلوقتي</button>';
  view.innerHTML=h;window.scrollTo(0,0);
}
function videoLink(s){
  var q=s.dir==='ltr'?('Grade 9 '+s.name+' explanation first term Egypt'):('شرح '+s.name+' الصف الثالث الإعدادي الترم الأول');
  return 'https://www.youtube.com/results?search_query='+encodeURIComponent(q);
}
function renderVideos(){
  var h='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>مكتبة فيديوهات الشرح</h1>'
    +'<p class="sub">اختار المادة وهيفتح لك بحث يوتيوب جاهز بشرحها للصف الثالث الإعدادي الترم الأول، اختار الفيديو اللي يعجبك من النتائج.</p><div class="toolGrid">';
  DATA.subjects.forEach(function(s){
    h+='<a class="toolBtn" href="'+videoLink(s)+'" target="_blank" rel="noopener">▶ شرح '+esc(s.name)+'</a>';
  });
  view.innerHTML=h+'</div>';window.scrollTo(0,0);
}
function renderAssistant(){
  view.innerHTML='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>مساعد المذاكرة</h1>'
    +'<section class="toolCard"><p class="snote2">اكتب سؤالك أو كلمات منه، والمساعد هيدور في أسئلة وحلول وملخصات الموقع نفسه ويجيب لك أقرب نتائج بحلولها. بصراحة: ده بحث ذكي جوه محتوى الموقع، مش ذكاء اصطناعي كامل بيشرح من بره النماذج.</p>'
    +'<div class="askRow"><input id="askInput" type="text" placeholder="مثال: قانون أوم أو مجال الدالة أو المنادى" aria-label="اكتب سؤالك">'
    +'<button type="button" class="toolBtn" onclick="askAssistant()">اسأل</button>'
    +'<button type="button" class="toolBtn" onclick="srvAskAI()">🤖 اسأل المساعد الذكي</button></div>'
    +'<div id="askResults" style="margin-top:1rem"></div></section>';
  window.scrollTo(0,0);
}
function askAssistant(){
  var input=document.getElementById('askInput'),out=document.getElementById('askResults');
  if(!input||!out)return;
  var words=normQ(input.value,false);
  var tokens=String(input.value||'').toLowerCase().split(/[^0-9a-z\u0600-\u06FF]+/).filter(function(w){return w.length>=3});
  if(!tokens.length){out.innerHTML='<p class="snote2">اكتب كلمة أو أكتر من السؤال عشان أدور لك.</p>';return}
  var results=[];
  DATA.subjects.forEach(function(s){
    (SUMMARIES[s.id]||[]).forEach(function(t){
      var low=t.toLowerCase(),score=0;
      tokens.forEach(function(w){if(low.indexOf(w)>=0)score++});
      if(score)results.push({score:score+0.5,title:'ملخص '+s.name,text:t,sol:'',id:s.id,model:0,idx:0});
    });
    (DATA.models[s.id]||[]).forEach(function(blocks,mi){
      blocks.forEach(function(b,bi){
        if(b[0]!=='q')return;
        var hay=((b[2]||'')+' '+(b[5]||'')).toLowerCase(),score=0;
        tokens.forEach(function(w){if(hay.indexOf(w)>=0)score++});
        if(score)results.push({score:score,title:s.name+' — النموذج '+ord[mi]+'، سؤال '+b[1],text:b[2],sol:b[5]||'',id:s.id,model:mi+1,idx:bi});
      });
    });
  });
  results.sort(function(a,b){return b.score-a.score});
  if(!results.length){out.innerHTML='<p class="snote2">ملقيتش حاجة قريبة في نماذج الموقع. جرّب كلمات تانية من السؤال نفسه.</p>';return}
  var h='<p class="snote2">أقرب نتائج من محتوى الموقع:</p>';
  results.slice(0,5).forEach(function(r){
    h+='<div class="starItem"><div class="starGo" style="cursor:default"><b>'+esc(r.title)+'</b><br>'+esc(String(r.text||'').replace(/\s+/g,' ').slice(0,180))
      +(r.sol?'<br><b>الحل:</b> '+esc(String(r.sol).replace(/\s+/g,' ').slice(0,220)):'')
      +(r.model?'<br><button type="button" class="ttsBtn" onclick="goStarred(\''+r.id+'\','+r.model+','+r.idx+')">روح للسؤال</button>':'')
      +'</div></div>';
  });
  out.innerHTML=h;
}
var deferredInstall=null;
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();deferredInstall=e});
function installApp(){
  var msg=document.getElementById('installMsg');
  if(deferredInstall){
    deferredInstall['prompt']();
    deferredInstall.userChoice.then(function(){deferredInstall=null});
  }else if(msg){
    msg.textContent='التثبيت المباشر مش متاح من المتصفح ده دلوقتي. افتح قائمة المتصفح واختار «إضافة إلى الشاشة الرئيسية» وهيبقى الموقع زي التطبيق على موبايلك.';
  }
}
var reminderTime='',remindedDay='';
try{reminderTime=localStorage.getItem('srvReminder')||''}catch(e){}
function setReminder(){
  var input=document.getElementById('remindTime'),msg=document.getElementById('remindMsg');
  if(!input||!input.value){if(msg)msg.textContent='اختار وقت التذكير الأول.';return}
  reminderTime=input.value;remindedDay='';
  try{localStorage.setItem('srvReminder',reminderTime)}catch(e){}
  if(srv.syncState)srv.syncState();
  if(msg)msg.textContent='تمام! هنفكرك الساعة '+reminderTime+' لو لسه محلّتش النهارده. التذكير شغال طول ما الموقع مفتوح، والإشعارات بره الموقع محتاجة نسخة السيرفر.';
}
setInterval(function(){
  if(!reminderTime||studiedToday)return;
  var now=new Date();
  var hh=String(now.getHours()).padStart(2,'0'),mm=String(now.getMinutes()).padStart(2,'0');
  var today=now.toDateString();
  if(hh+':'+mm===reminderTime&&remindedDay!==today){
    remindedDay=today;
    var banner=document.getElementById('remindBanner'),text=document.getElementById('remindText');
    if(banner&&text){text.textContent='⏰ وقت المذاكرة يا بطل! لسه محلّتش النهارده، افتح نموذج واحد بس وابدأ.';banner.hidden=false}
    srv.notify('وقت المذاكرة يا بطل!','لسه محلّتش النهارده، افتح نموذج واحد بس وابدأ.');
    playCheer();
  }
},30000);
var EXAM_DATES=[
 {name:'التربية الدينية والتربية الفنية',at:Date.UTC(2027,0,14,7,0,0),label:'الخميس 14 يناير 2027'},
 {name:'اللغة العربية والخط والإملاء',at:Date.UTC(2027,0,16,7,0,0),label:'السبت 16 يناير 2027'},
 {name:'الدراسات الاجتماعية',at:Date.UTC(2027,0,17,7,0,0),label:'الأحد 17 يناير 2027'},
 {name:'اللغة الإنجليزية',at:Date.UTC(2027,0,18,7,0,0),label:'الاثنين 18 يناير 2027'},
 {name:'الرياضيات والكمبيوتر وتكنولوجيا المعلومات',at:Date.UTC(2027,0,20,7,0,0),label:'الأربعاء 20 يناير 2027'},
 {name:'العلوم',at:Date.UTC(2027,0,21,7,0,0),label:'الخميس 21 يناير 2027'}
];
function nextExamHTML(){
  var now=Date.now(),next=null;
  EXAM_DATES.forEach(function(e){if(!next&&e.at>now)next=e});
  if(!next)return 'الامتحانات خلصت، بالتوفيق في النتيجة يا بطل!';
  var diff=next.at-now,days=Math.floor(diff/86400000),hours=Math.floor(diff%86400000/3600000);
  var when=days>0?('فاضل '+days+' يوم و'+hours+' ساعة'):('فاضل '+hours+' ساعة بس');
  var alert=diff<=48*3600000?'🔔 تنبيه: ':'الامتحان الجاي: ';
  return alert+next.name+' — '+next.label+' الساعة 9 الصبح، '+when+'.';
}
function statsHTML(){
  var doneBy={},avgBy={},countBy={};
  leaders.forEach(function(r){
    if(r.subjId){doneBy[r.subjId]=doneBy[r.subjId]||{};doneBy[r.subjId][r.model]=1}
    var key=r.subjId||r.subj;
    avgBy[key]=(avgBy[key]||0)+r.pct;countBy[key]=(countBy[key]||0)+1;
  });
  var h='<section class="toolCard" aria-label="خريطة التقدم وتحليل المستوى"><h2>🗺 خريطة تقدمك ونتيجتك المتوقعة</h2>';
  if(!leaders.length){
    h+='<p class="snote2">حل نموذج وسجّل نتيجتك في آخره، وهتظهر هنا خريطة تقدمك في كل مادة، ونقاط ضعفك، ونتيجة متوقعة تقريبية حسب مستواك. '+(isLoggedIn()?'تقدمك ونتائجك محفوظين على حسابك على السيرفر.':'سجّل دخول عشان تقدمك ونتائجك يتحفظوا على حسابك على السيرفر ويفضلوا موجودين كل مرة تدخل.')+'</p>'
      +(isLoggedIn()?'':'<div class="toolGrid" style="margin-bottom:.8rem"><button type="button" class="toolBtn" onclick="srvOpenLogin()">🔐 سجّل دخول واحفظ تقدمي</button></div>');
  }else{
    var totalPct=0;leaders.forEach(function(r){totalPct+=r.pct});
    var avg=Math.round(totalPct/leaders.length);
    var band=avg>=85?'ممتاز':avg>=75?'جيد جدًا':avg>=65?'جيد':avg>=50?'مقبول':'محتاج شغل أكتر';
    h+='<p class="snote2">نتيجتك المتوقعة تقريبيًا حسب '+leaders.length+' نتيجة مسجلة: حوالي <b>'+avg+'%</b> ('+band+'). دي تقديرية من مستواك في النماذج بس، مش نتيجة رسمية.</p>';
    var weak=Object.keys(avgBy).map(function(k){
      var s=subj(k);
      return {name:s?s.name:k,avg:Math.round(avgBy[k]/countBy[k])};
    }).sort(function(a,b){return a.avg-b.avg});
    h+='<p class="snote2"><b>تحليل نقاط ضعفك:</b> أضعف مادة عندك دلوقتي '+esc(weak[0].name)+' بمتوسط '+weak[0].avg+'%، راجع ملخص قوانينها وحل نموذج منها النهارده.'
      +(weak.length>1?' وبعدها '+esc(weak[1].name)+' بمتوسط '+weak[1].avg+'%.':'')+'</p>';
  }
  DATA.subjects.forEach(function(s){
    var done=doneBy[s.id]?Object.keys(doneBy[s.id]).length:0;
    var pct=s.count?Math.round(done*100/s.count):0;
    h+='<div class="progRow"><span>'+esc(s.name)+'</span><span>'+done+' من '+s.count+' نموذج</span><div class="progBar"><i style="width:'+pct+'%"></i></div></div>';
  });
  return h+'</section>';
}
function refreshStats(){
  var wrap=document.getElementById('statsWrap');
  if(wrap)wrap.innerHTML=statsHTML();
}
function homeToolsHTML(){
  var friendMsg='تعالى نذاكر مع بعض في منصة طريق النجاح للصف الثالث الإعدادي، اختار مادة ونموذج وحل، وأنا هحل نفس النموذج ونشوف مين يجيب أعلى!';
  return '<div id="statsWrap">'+statsHTML()+'</div>'
  +'<section class="toolCard" aria-label="تذكير المذاكرة وتنبيهات الامتحانات"><h2>⏰ تذكير المذاكرة وتنبيهات الامتحانات</h2>'
  +'<p class="snote2">'+nextExamHTML()+' فعّل إشعارات الموبايل من قسم «حسابك وغرف المذاكرة» تحت، وهتوصلك تنبيهات المذاكرة والامتحانات طول ما الموقع مفتوح في المتصفح. بصراحة: إشعارات Push والموقع مقفول خالص مش متاحة هنا.</p>'
  +'<div class="remindRow"><label for="remindTime"><b>فكرني كل يوم الساعة:</b></label><input id="remindTime" type="time" value="18:00">'
  +'<button type="button" class="toolBtn" onclick="setReminder()">فعّل التذكير</button></div>'
  +'<p class="snote2" id="remindMsg" aria-live="polite"></p></section>'
  +'<section class="toolCard" aria-label="أدوات المذاكرة"><h2>🧰 أدوات المذاكرة</h2><div class="toolGrid">'
  +'<button type="button" class="toolBtn" onclick="renderRepeated()">🔁 أهم الأسئلة المتكررة</button>'
  +'<button type="button" class="toolBtn" onclick="startGame()">🎮 لعبة أسئلة سريعة</button>'
  +'<button type="button" class="toolBtn" onclick="renderAssistant()">🤖 مساعد المذاكرة</button>'
  +'<button type="button" class="toolBtn" onclick="renderVoice()">🎧 مذاكرة بالصوت بس</button>'
  +'<button type="button" class="toolBtn" onclick="renderVideos()">▶ فيديوهات شرح</button>'
  +'<button type="button" class="toolBtn" onclick="installApp()">📱 ثبّت الموقع كتطبيق</button>'
  +'<a class="toolBtn" href="https://wa.me/?text='+encodeURIComponent(friendMsg)+'" target="_blank" rel="noopener">👥 ذاكر مع صاحبك</a>'
  +'</div><p class="snote2" id="installMsg" aria-live="polite"></p>'
  +'<p class="snote2">المذاكرة مع صاحبك بقت حقيقية على السيرفر: اعمل غرفة مذاكرة من قسم «حسابك وغرف المذاكرة» وابعت الكود لصحابك، تحلوا نفس النموذج وتشوفوا نتائج بعض وتتكلموا في الشات.</p></section>'
  +'<section class="toolCard" aria-label="رسائل تشجيع"><h2>💪 رسائل تشجيع</h2><div class="encGrid">'
  +'<div class="encCard">كل نموذج بتحله النهارده بيقربك خطوة من مجموعك اللي نفسك فيه.</div>'
  +'<div class="encCard">الغلط في النماذج مش فشل، ده خريطة بتقولك تراجع إيه قبل الامتحان.</div>'
  +'<div class="encCard">ساعة تركيز واحدة كل يوم أحسن من ليلة زنقة قبل الامتحان.</div>'
  +'<div class="encCard">انت مش متأخر، انت بدأت. كمل نموذج ورا نموذج وهتوصل.</div>'
  +'</div></section>'
  +'<section class="toolCard" aria-label="حاسبة الدرجات"><h2>🧮 حاسبة درجات الترم الأول من 140</h2>'
  +'<p class="snote2">اكتب درجتك المتوقعة أو الحقيقية في كل مادة، وهنحسب لك المجموع والنسبة.</p>'
  +calcRow('arabic','اللغة العربية',40)+calcRow('math','الرياضيات',30)+calcRow('science','العلوم',20)
  +calcRow('social','الدراسات الاجتماعية',20)+calcRow('english','اللغة الإنجليزية',30)
  +'<div class="remindRow" style="margin-top:.8rem"><button type="button" class="toolBtn" onclick="calcGrades()">احسب المجموع</button></div>'
  +'<p class="snote2" id="calcResult" aria-live="polite"></p></section>';
}
function calcRow(id,name,max){
  return '<div class="calcRow"><label for="calc-'+id+'">'+name+' (من '+max+')</label>'
    +'<input id="calc-'+id+'" type="number" min="0" max="'+max+'" inputmode="decimal" placeholder="0"></div>';
}
function calcGrades(){
  var fields=[['arabic',40],['math',30],['science',20],['social',20],['english',30]];
  var total=0;
  fields.forEach(function(f){
    var el=document.getElementById('calc-'+f[0]);
    var v=el?parseFloat(el.value):0;
    if(isNaN(v)||v<0)v=0;
    if(v>f[1])v=f[1];
    total+=v;
  });
  var pct=Math.round(total*100/140);
  var band=pct>=85?'ممتاز':pct>=75?'جيد جدًا':pct>=65?'جيد':pct>=50?'مقبول':'محتاج تحسين';
  var out=document.getElementById('calcResult');
  if(out)out.innerHTML='مجموعك: <b>'+total+' من 140</b> — النسبة '+pct+'% ('+band+').';
}
var game=null;
function startGame(){
  var pool=[];
  DATA.subjects.forEach(function(s){
    (DATA.models[s.id]||[]).forEach(function(blocks,mi){
      blocks.forEach(function(b,bi){
        if(b[0]==='q'&&b[3]&&b[3].length===4&&b[4]>=0&&!b[6]&&b[2]&&b[2].length<=220)pool.push({subj:s,model:mi+1,idx:bi,q:b});
      });
    });
  });
  for(var i=pool.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=pool[i];pool[i]=pool[j];pool[j]=t}
  game={qs:pool.slice(0,10),i:0,points:0,correct:0,left:15,timer:null,done:false};
  renderGameQ();
}
function renderGameQ(){
  if(!game)return;
  if(game.i>=game.qs.length){
    clearInterval(game.timer);
    view.innerHTML='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>🎮 لعبة الأسئلة السريعة</h1>'
      +'<section class="toolCard" style="text-align:center"><h2>خلصت اللعبة يا بطل!</h2>'
      +'<p class="snote2">نقاطك: <b>'+game.points+'</b> — جاوبت صح '+game.correct+' من '+game.qs.length+'.</p>'
      +'<div class="toolGrid"><button type="button" class="toolBtn" onclick="startGame()">العب تاني</button>'
      +'<button type="button" class="toolBtn" onclick="renderHome()">ارجع للرئيسية</button></div></section>';
    window.scrollTo(0,0);return;
  }
  var pick=game.qs[game.i],ltr=pick.subj.dir==='ltr';
  var letters=ltr?['a','b','c','d']:['أ','ب','ج','د'];
  var fmt=function(t){return ltr?esc(t):fmtText(t)};
  var h='<button class="back" onclick="stopGame()">→ اخرج من اللعبة</button><h1>🎮 لعبة الأسئلة السريعة</h1>'
    +'<section class="toolCard"><p class="snote2">سؤال '+(game.i+1)+' من '+game.qs.length+' — نقاطك: <b>'+game.points+'</b> — الوقت: <b id="gameTime">15</b> ثانية</p>'
    +'<div class="gameBar"><i id="gameBarFill" style="width:100%"></i></div>'
    +'<p class="snote2">من '+esc(pick.subj.name)+' — النموذج '+ord[pick.model-1]+'</p>'
    +'<div dir="'+(ltr?'ltr':'rtl')+'"><div class="qtext">'+fmt(pick.q[2])+'</div><div class="opts">';
  pick.q[3].forEach(function(o,i){
    h+='<button type="button" class="opt" data-correct="'+(i===pick.q[4]?'1':'0')+'" onclick="answerGame(this)"><span class="ltr-chip">'+letters[i]+'</span><span class="txt">'+fmt(o)+'</span></button>';
  });
  h+='</div></div><div class="feedback" id="gameFb" dir="rtl"></div>'
    +'<div id="gameNext" hidden style="margin-top:.8rem"><button type="button" class="toolBtn" style="width:100%" onclick="nextGameQ()">السؤال اللي بعده</button></div></section>';
  view.innerHTML=h;window.scrollTo(0,0);
  game.left=15;game.done=false;
  clearInterval(game.timer);
  game.timer=setInterval(function(){
    game.left--;
    var t=document.getElementById('gameTime'),bar=document.getElementById('gameBarFill');
    if(t)t.textContent=Math.max(game.left,0);
    if(bar)bar.style.width=Math.max(game.left*100/15,0)+'%';
    if(game.left<=0){clearInterval(game.timer);answerGame(null)}
  },1000);
}
function answerGame(btn){
  if(!game||game.done)return;
  game.done=true;clearInterval(game.timer);
  var isRight=!!btn&&btn.dataset.correct==='1';
  document.querySelectorAll('.opt').forEach(function(o){
    o.disabled=true;
    if(o.dataset.correct==='1')o.classList.add('correct');
  });
  if(btn){btn.classList.add('picked');if(!isRight)btn.classList.add('wrong')}
  var gained=0;
  if(isRight){gained=100+game.left*10;game.points+=gained;game.correct++;playCheer()}
  var fb=document.getElementById('gameFb');
  if(fb){
    fb.className='feedback show '+(isRight?'ok':'no');
    fb.textContent=isRight?('✓ صح! خدت '+gained+' نقطة'):(!btn?'⏰ الوقت خلص! الإجابة الصح متعلم عليها':'✗ غلط، الإجابة الصح متعلم عليها');
  }
  var next=document.getElementById('gameNext');
  if(next)next.hidden=false;
  markStudied();
}
function nextGameQ(){if(game){game.i++;renderGameQ()}}
function stopGame(){if(game)clearInterval(game.timer);game=null;renderHome()}
var timerOn=false,timerStart=0,timerElapsed=0,timerInt=null;
function fmtTime(sec){
  var m=Math.floor(sec/60),s=sec%60;
  return m+':'+String(s).padStart(2,'0');
}
function toggleTimer(){
  var btn=document.getElementById('timerBtn'),txt=document.getElementById('timerText');
  if(timerOn){
    timerElapsed=Math.floor((Date.now()-timerStart)/1000);
    timerOn=false;clearInterval(timerInt);
    if(btn)btn.textContent='⏱ ابدأ تحدي الوقت من جديد';
    if(txt)txt.textContent='وقتك: '+fmtTime(timerElapsed);
  }else{
    timerOn=true;timerStart=Date.now();timerElapsed=0;
    if(btn)btn.textContent='⏹ وقّف المؤقت';
    clearInterval(timerInt);
    timerInt=setInterval(function(){
      timerElapsed=Math.floor((Date.now()-timerStart)/1000);
      var t=document.getElementById('timerText');
      if(t)t.textContent='الوقت اللي فات: '+fmtTime(timerElapsed);
    },1000);
  }
}
function downloadCert(){
  var input=document.getElementById('recordName');
  var name=input&&input.value.trim()?input.value.trim():(srv.studentName()||'طالب مجتهد');
  var pct=score.total?Math.round(score.right*100/score.total):0;
  var today=new Date().toLocaleDateString('ar-EG');
  var html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة تقدير — '+esc(name)+'</title>'
    +'<style>body{font-family:Tahoma,Arial,sans-serif;background:#eaf1fd;margin:0;padding:2rem;color:#10233f}.cert{background:#fff;border:6px double #0a1f44;border-radius:24px;max-width:760px;margin:auto;padding:3rem 2rem;text-align:center}h1{color:#0a1f44}.uiSvg{width:100%;height:100%;display:block}.name{font-size:2.2rem;font-weight:900;color:#12306b;margin:1rem 0}p{line-height:2;font-size:1.15rem}button{font:inherit;font-weight:900;background:#0a1f44;color:#fff;border:none;border-radius:999px;padding:.7rem 2rem;cursor:pointer}@media print{button{display:none}body{background:#fff}}</style></head><body>'
    +'<div class="cert"><h1><span style="display:inline-block;width:2.2rem;height:2.2rem;vertical-align:-.35rem;color:#0b1220">'+uiIcon('trophy')+'</span> شهادة تقدير</h1><p>منصة طريق النجاح — الصف الثالث الإعدادي</p>'
    +'<p>نشهد بأن الطالب</p><div class="name">'+esc(name)+'</div>'
    +'<p>أنهى حل '+esc(curSubjectName)+' — النموذج '+ord[curModelNum-1]+'<br>وحقق درجة '+score.right+' من '+score.total+' ('+pct+'%)</p>'
    +'<p>بتاريخ '+esc(today)+'</p><p><b>عبدالعزيز</b> — صاحب الموقع</p>'
    +'<button onclick="window.'+'print()">اطبع أو احفظ PDF</button></div></body></html>';
  var blob=new Blob([html],{type:'text/html;charset=utf-8'});
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='certificate-'+curSubjectId+'-'+curModelNum+'.html';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
}
var ABDO_MSGS=[
'أنا عبدالعزيز، وعارف إن المذاكرة تقيلة، بس نموذج واحد النهارده هيفرق معاك يوم النتيجة. ابدأ بس.',
'أنا عبدالعزيز، بقولك: متستناش المزاج، افتح نموذج وحل أول سؤال، والباقي هييجي لوحده.',
'أنا عبدالعزيز، وكل غلطة في النماذج دي بتوفر عليك غلطة في الامتحان الحقيقي. كمل.',
'أنا عبدالعزيز، فاكر إنك أقرب مما تتخيل. راجع ملخص مادة واحدة النهارده ونام مرتاح.',
'أنا عبدالعزيز، وبشجعك تحل تحدي النهارده قبل ما تمسك الموبايل في حاجة تانية.',
'أنا عبدالعزيز، النجاح مش بييجي في ليلة، بييجي من أيام صغيرة زي النهارده. عاش.',
'أنا عبدالعزيز، لو تعبت خد بريك قصير وارجع، بس متسيبش اليوم يعدي من غير سؤال واحد.',
'أنا عبدالعزيز، واثق فيك. اختار أضعف مادة عندك وحل منها نموذج، وهتحس بالفرق.'
];
function abdoMsgHTML(){
  var seed=cairoDaySeed();
  var msg=ABDO_MSGS[((seed%ABDO_MSGS.length)+ABDO_MSGS.length)%ABDO_MSGS.length];
  return '<section class="toolCard" aria-label="رسالة تشجيع من عبدالعزيز"><h2>💌 رسالة النهارده من عبدالعزيز</h2>'
    +'<p class="snote2" style="font-size:1.08rem;color:var(--navy)">'+esc(msg)+'</p></section>';
}
function weeklyHonorHTML(){
  var b=srv.board;
  var h='<section class="toolCard" aria-label="لوحة الشرف الأسبوعية"><h2>🌟 لوحة الشرف الأسبوعية</h2>'
    +'<p class="snote2">أفضل نتائج آخر 7 أيام من كل الطلاب على السيرفر.</p>';
  if(b.loading)h+='<p class="snote2">بنحمّل لوحة الشرف...</p>';
  else if(!b.weekly.length)h+='<p class="snote2">لسه مفيش أسماء الأسبوع ده. خلص نموذج وسجّل اسمك عشان تطلع هنا.</p>';
  b.weekly.forEach(function(r,i){
    h+='<div class="leaderRow"><span class="rank">'+(i+1)+'</span><span><b>'+esc(r.name)+'</b>'+(r.school?' — '+esc(r.school):'')+'<br>'+esc(r.subj)+' — النموذج '+ord[r.model-1]+'</span><span class="pct">'+r.pct+'%</span></div>';
  });
  return h+'</section>';
}
function hundredPool(id){
  var pool=[];
  (DATA.models[id]||[]).forEach(function(blocks,mi){
    blocks.forEach(function(b,bi){
      if(b[0]==='q'&&b[3]&&b[3].length===4&&b[4]>=0&&!b[6]&&b[2])pool.push({model:mi+1,idx:bi,q:b});
    });
  });
  for(var i=pool.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=pool[i];pool[i]=pool[j];pool[j]=t}
  return pool.slice(0,100);
}
var hundred=null;
function startHundred(id){
  var pool=hundredPool(id);
  hundred={id:id,qs:pool,i:0,right:0,done:false};
  renderHundredQ();
}
function renderHundredQ(){
  if(!hundred)return;
  var s=subj(hundred.id);
  if(hundred.i>=hundred.qs.length){
    var pct=hundred.qs.length?Math.round(hundred.right*100/hundred.qs.length):0;
    view.innerHTML='<button class="back" onclick="renderSubject(\''+hundred.id+'\')">→ نماذج '+esc(s.name)+'</button>'
      +'<h1>🏁 تحدي 100 سؤال — '+esc(s.name)+'</h1>'
      +'<section class="toolCard" style="text-align:center"><h2>خلصت التحدي يا بطل!</h2>'
      +'<p class="snote2">نتيجتك: <b>'+hundred.right+' صح من '+hundred.qs.length+'</b> ('+pct+'%).</p>'
      +'<div class="toolGrid"><button type="button" class="toolBtn" onclick="startHundred(\''+hundred.id+'\')">العب التحدي تاني</button>'
      +'<button type="button" class="toolBtn" onclick="renderHome()">ارجع للرئيسية</button></div></section>';
    window.scrollTo(0,0);return;
  }
  var pick=hundred.qs[hundred.i],ltr=s.dir==='ltr';
  var letters=ltr?['a','b','c','d']:['أ','ب','ج','د'];
  var fmt=function(t){return ltr?esc(t):fmtText(t)};
  var pctDone=Math.round(hundred.i*100/hundred.qs.length);
  var h='<button class="back" onclick="renderSubject(\''+hundred.id+'\')">→ اخرج من التحدي</button>'
    +'<h1>🏁 تحدي 100 سؤال — '+esc(s.name)+'</h1>'
    +'<section class="toolCard"><p class="snote2">سؤال '+(hundred.i+1)+' من '+hundred.qs.length+' — الصح لحد دلوقتي: <b>'+hundred.right+'</b> — من النموذج '+ord[pick.model-1]+'</p>'
    +'<div class="gameBar"><i style="width:'+pctDone+'%"></i></div>'
    +'<div dir="'+(ltr?'ltr':'rtl')+'"><div class="qtext">'+fmt(pick.q[2])+'</div><div class="opts">';
  pick.q[3].forEach(function(o,i){
    h+='<button type="button" class="opt" data-correct="'+(i===pick.q[4]?'1':'0')+'" onclick="answerHundred(this)"><span class="ltr-chip">'+letters[i]+'</span><span class="txt">'+fmt(o)+'</span></button>';
  });
  h+='</div></div><div class="feedback" id="hundredFb" dir="rtl"></div>'
    +'<div id="hundredNext" hidden style="margin-top:.8rem"><button type="button" class="toolBtn" style="width:100%" onclick="nextHundred()">السؤال اللي بعده</button></div></section>';
  view.innerHTML=h;window.scrollTo(0,0);
  hundred.done=false;
}
function answerHundred(btn){
  if(!hundred||hundred.done)return;
  hundred.done=true;
  var isRight=btn.dataset.correct==='1';
  document.querySelectorAll('.opt').forEach(function(o){
    o.disabled=true;
    if(o.dataset.correct==='1')o.classList.add('correct');
  });
  btn.classList.add('picked');
  if(!isRight)btn.classList.add('wrong');
  if(isRight){hundred.right++;playCheer()}
  var fb=document.getElementById('hundredFb');
  if(fb){fb.className='feedback show '+(isRight?'ok':'no');fb.textContent=isRight?'✓ صح يا بطل!':'✗ غلط، الإجابة الصح متعلم عليها'}
  var next=document.getElementById('hundredNext');
  if(next)next.hidden=false;
  markStudied();
}
function nextHundred(){if(hundred){hundred.i++;renderHundredQ()}}
var voice=null;
function renderVoice(){
  var h='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>🎧 مذاكرة بالصوت بس</h1>'
    +'<p class="sub">اختار المادة، واسمع السؤال واختياراته بصوت المتصفح، وفكر في الإجابة، وبعدين اسمع الحل. النص مستخبي لحد ما تدوس إظهار النص.</p><div class="toolGrid">';
  DATA.subjects.forEach(function(s){
    h+='<button type="button" class="toolBtn" onclick="startVoice(\''+s.id+'\')">🎧 '+esc(s.name)+'</button>';
  });
  view.innerHTML=h+'</div>';window.scrollTo(0,0);
}
function startVoice(id){
  var pool=[];
  (DATA.models[id]||[]).forEach(function(blocks,mi){
    blocks.forEach(function(b,bi){
      if(b[0]==='q'&&b[2]&&b[5]&&!b[6])pool.push({model:mi+1,idx:bi,q:b});
    });
  });
  for(var i=pool.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=pool[i];pool[i]=pool[j];pool[j]=t}
  voice={id:id,qs:pool,i:0};
  renderVoiceQ();
}
function speakText(text,ltr){
  if(!('speechSynthesis' in window))return;
  window.speechSynthesis.cancel();
  var u=new SpeechSynthesisUtterance(text);
  u.lang=ltr?'en-US':'ar-EG';u.rate=0.95;
  window.speechSynthesis.speak(u);
}
function renderVoiceQ(){
  if(!voice||!voice.qs.length)return;
  var s=subj(voice.id),pick=voice.qs[voice.i%voice.qs.length],ltr=s.dir==='ltr';
  var fmt=function(t){return ltr?esc(t):fmtText(t)};
  var optsHtml='';
  if(pick.q[3])pick.q[3].forEach(function(o){optsHtml+='<div class="opt" style="cursor:default"><span class="txt">'+fmt(o)+'</span></div>'});
  view.innerHTML='<button class="back" onclick="renderVoice()">→ اختار مادة تانية</button>'
    +'<h1>🎧 مذاكرة بالصوت — '+esc(s.name)+'</h1>'
    +'<section class="toolCard" style="text-align:center"><p class="snote2">سؤال من النموذج '+ord[pick.model-1]+'، سؤال '+esc(pick.q[1])+'. اسمع وفكر قبل ما تسمع الحل.</p>'
    +'<div class="toolGrid">'
    +'<button type="button" class="toolBtn" onclick="voiceSpeakQ()">🔊 اسمع السؤال</button>'
    +'<button type="button" class="toolBtn" onclick="voiceSpeakSol()">✅ اسمع الحل</button>'
    +'<button type="button" class="toolBtn" onclick="voiceNext()">⏭ السؤال اللي بعده</button>'
    +'<button type="button" class="toolBtn" onclick="document.getElementById(\'voiceText\').hidden=false">👀 إظهار النص</button>'
    +'</div><div id="voiceText" hidden style="text-align:start;margin-top:1rem" dir="'+(ltr?'ltr':'rtl')+'">'
    +'<div class="qtext">'+fmt(pick.q[2])+'</div><div class="opts">'+optsHtml+'</div>'
    +'<div class="sol open"><b>'+(ltr?'Answer:':'الحل:')+'</b> '+fmt(pick.q[5])+'</div></div></section>';
  window.scrollTo(0,0);
}
function voicePick(){return voice?voice.qs[voice.i%voice.qs.length]:null}
function voiceSpeakQ(){
  var pick=voicePick();if(!pick)return;
  var s=subj(voice.id);
  var text=pick.q[2]+(pick.q[3]?'. الاختيارات: '+pick.q[3].join('، '):'');
  speakText(text,s.dir==='ltr');
  markStudied();
}
function voiceSpeakSol(){
  var pick=voicePick();if(!pick)return;
  var s=subj(voice.id);
  speakText(pick.q[5],s.dir==='ltr');
}
function voiceNext(){
  if(!voice)return;
  if('speechSynthesis' in window)window.speechSynthesis.cancel();
  voice.i++;renderVoiceQ();
}

// ---- Black line icons instead of emojis (modern app look) ----
// Every emoji the interface used maps to a black stroke icon; question /
// solution / chat text is left untouched (see ICON_SKIP).
var ICON_PATHS={
home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6"/><path d="M18.5 15.3c1.6.7 2.6 2.2 3 4.7"/>',
sliders:'<path d="M4 7h9"/><path d="M19 7h1"/><circle cx="16" cy="7" r="2.2"/><path d="M4 17h3"/><path d="M13 17h7"/><circle cx="10" cy="17" r="2.2"/>',
code:'<path d="M8 6 3 12l5 6"/><path d="M16 6l5 6-5 6"/>',
book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
books:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M8 8h8"/>',
bookOpen:'<path d="M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2z"/><path d="M12 6v14"/>',
archive:'<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
repeat:'<path d="M17 2.5 21 6.5l-4 4"/><path d="M3 12.5v-1a5 5 0 0 1 5-5h13"/><path d="M7 21.5 3 17.5l4-4"/><path d="M21 11.5v1a5 5 0 0 1-5 5H3"/>',
film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
play:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>',
music:'<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
moon:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
bot:'<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="13" r=".6" fill="currentColor"/><circle cx="15" cy="13" r=".6" fill="currentColor"/><path d="M9.5 17h5"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.8-4.8"/>',
brain:'<path d="M9 4a3 3 0 0 0-3 3 3.5 3.5 0 0 0-2 3.3A3.5 3.5 0 0 0 6.5 14 3 3 0 0 0 9 20c.6 0 1-.4 1-1V5c0-.6-.4-1-1-1z"/><path d="M15 4a3 3 0 0 1 3 3 3.5 3.5 0 0 1 2 3.3A3.5 3.5 0 0 1 17.5 14 3 3 0 0 1 15 20c-.6 0-1-.4-1-1V5c0-.6.4-1 1-1z"/>',
target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
trophy:'<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4a1 1 0 0 0-1 1c0 2.5 1.8 4.5 4.2 4.9M17 5h3a1 1 0 0 1 1 1c0 2.5-1.8 4.5-4.2 4.9"/><path d="M12 14v3M8.5 21h7M10 17h4l.7 4H9.3z"/>',
map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
medal:'<circle cx="12" cy="14" r="5"/><path d="m12 11.5 1 2 2.2.3-1.6 1.6.4 2.2-2-1-2 1 .4-2.2-1.6-1.6 2.2-.3z"/><path d="M8.5 9.5 6 3h4l2 4 2-4h4l-2.5 6.5"/>',
cap:'<path d="m2.5 9.5 9.5-4.5 9.5 4.5-9.5 4.5z"/><path d="M6.5 11.5V16c0 1.7 2.5 3 5.5 3s5.5-1.3 5.5-3v-4.5"/><path d="M21.5 9.5V15"/>',
shield:'<path d="M12 3l7 2.5V11c0 5-3 8.5-7 10-4-1.5-7-5-7-10V5.5z"/><path d="m9 11.5 2 2 4-4.5"/>',
calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
news:'<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 8h2a1 1 0 0 1 1 1v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 17h4"/>',
bulb:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 1 3.5 10.9c-.7.5-1 1.2-1 2.1h-5c0-.9-.3-1.6-1-2.1A6 6 0 0 1 12 3z"/>',
tools:'<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3z"/>',
teacher:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v3M8.5 21h7M12 19l-3.5 2M12 19l3.5 2"/><path d="M7 9.5h6M7 12.5h9"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".8" fill="currentColor"/>',
chat:'<path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>',
lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor"/>',
key:'<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 6l3 3M13.5 8.5l2.5 2.5"/>',
volume:'<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"/>',
volumeOff:'<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
headphones:'<path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="7" rx="2"/><rect x="17" y="14" width="4" height="7" rx="2"/>',
globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/>',
check:'<path d="m4.5 12.5 5 5 10-11"/>',
checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/>',
x:'<path d="M5 5l14 14M19 5 5 19"/>',
star:'<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="currentColor" stroke="none"/>',
starOutline:'<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
warning:'<path d="M12 3.5 22 20H2z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".8" fill="currentColor"/>',
fire:'<path d="M12 3c1 3.5 5.5 5.5 5.5 10a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-5 .3 1.2 1 2 2 2.5C10 8 10.8 5.5 12 3z"/>',
clipboard:'<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
printer:'<path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 13h10v8H7z"/>',
flag:'<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
game:'<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11" r=".8" fill="currentColor"/><circle cx="18" cy="14" r=".8" fill="currentColor"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9.5V13l2.5 1.5M9.5 2.5h5M12 2.5V5"/>',
bell:'<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>',
party:'<path d="M5 21 8.5 10.5 13.5 15.5z"/><path d="M14 4.5c.8 1.8.8 3.7 0 5.5M18.5 6c1.5 1 2.4 2.6 2.5 4.5M10 3.5c1.8.6 3.2 1.9 4 3.5"/><circle cx="19" cy="16" r="1"/><circle cx="15" cy="20" r="1"/>',
spark:'<path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z" fill="currentColor" stroke="none"/>',
crown:'<path d="m3 8 4.5 3.5L12 5l4.5 6.5L21 8l-1.8 10H4.8z"/><path d="M5 21h14"/>',
school:'<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M10 21v-5h4v5"/><circle cx="12" cy="10" r="1.6"/>',
chart:'<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
phone:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
camera:'<path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
rocket:'<path d="M12 15c5-3.5 7-8.5 7-12.5-4 0-9 2-12.5 7L3 13l3.5.5L7 17z"/><circle cx="14.5" cy="9.5" r="1.8"/><path d="M5 19c-1 1-1.5 2.5-1.5 2.5S5 21 6 20"/>',
zap:'<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>',
download:'<path d="M12 3v12M6.5 10 12 15.5 17.5 10"/><path d="M4 20h16"/>',
save:'<path d="M5 3h11l5 5v13H5z"/><path d="M8 3v5h8V3M8 21v-7h8v7"/>',
mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
eye:'<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/>',
smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="9.5" r=".8" fill="currentColor"/><circle cx="15" cy="9.5" r=".8" fill="currentColor"/>',
muscle:'<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
paw:'<circle cx="7" cy="8" r="1.8"/><circle cx="12" cy="5.5" r="1.8"/><circle cx="17" cy="8" r="1.8"/><path d="M12 11c3.2 0 5.5 2.4 5.5 5 0 1.8-1.4 3-3.2 3-1 0-1.4-.4-2.3-.4s-1.3.4-2.3.4c-1.8 0-3.2-1.2-3.2-3 0-2.6 2.3-5 5.5-5z"/>',
calc:'<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8.5 6.5h7"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01"/>',
ruler:'<path d="m3 17 14-14 4 4L7 21z"/><path d="m8 16 1.8 1.8M11 13l1.8 1.8M14 10l1.8 1.8"/>',
pen:'<path d="M17 3.5a2.8 2.8 0 0 1 4 4L8 20.5 3 21.5 4 16.5z"/>',
note:'<path d="M6 2.5h9L20 7.5v14H6z"/><path d="M14.5 2.5v5.5H20M9 13h6M9 17h6"/>',
flask:'<path d="M10 2.5h4M10.5 2.5v6L5 19a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 19l-5.5-10.5v-6"/><path d="M7.5 15h9"/>',
sprout:'<path d="M12 21v-8"/><path d="M12 13c0-4-3-6.5-8-6.5 0 5 2.5 8 8 6.5z"/><path d="M12 10c0-3.5 2.5-5.5 7-5.5 0 4.5-2 7-7 5.5z"/>',
door:'<path d="M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><circle cx="13" cy="12" r=".9" fill="currentColor"/>',
receipt:'<path d="M6 2.5h12V21l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z"/><path d="M9 8h6M9 12h6"/>',
font:'<path d="M5 20 12 4l7 16M7.8 14h8.4"/>',
languages:'<path d="M4 5h9M8.5 3v2c0 4-2 7.5-4.5 10M6 8.5c1.2 2.8 3.4 5.2 6 6.5"/><path d="m13 21 4.5-10L22 21M14.8 17h5.4"/>',
swords:'<path d="m4 4 11 11M4 4v4M4 4h4M20 4 9 15M20 4v4M20 4h-4"/><path d="m14.5 14.5 5 5M9.5 14.5l-5 5"/>',
radio:'<circle cx="12" cy="12" r="2"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M6 18a9 9 0 0 1 0-12M18 6a9 9 0 0 1 0 12"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
hand:'<path d="M12 4v10M7 9l5 5 5-5"/>'
};
var EMOJI_ICON={'🏠':'home','👤':'user','👥':'users','👫':'users','⚙':'sliders','🎛':'sliders','💻':'code','📚':'books','📖':'bookOpen','🗄':'archive','🔁':'repeat','🎬':'film','▶':'play','🎵':'music','🌙':'moon','☀':'sun','🤖':'bot','🔎':'search','🔍':'search','🧠':'brain','🎯':'target','🏆':'trophy','🗺':'map','🏅':'medal','🥇':'medal','🥈':'medal','🥉':'medal','🎓':'cap','🛡':'shield','🗓':'calendar','📅':'calendar','📰':'news','💡':'bulb','🧰':'tools','🛠':'tools','👨‍🏫':'teacher','👩‍🏫':'teacher','ℹ':'info','💬':'chat','🔐':'lock','🔒':'lock','🔑':'key','🔊':'volume','🔇':'volumeOff','🎧':'headphones','🌐':'globe','✓':'check','✔':'check','✅':'checkCircle','✗':'x','✕':'x','★':'star','⭐':'star','🌟':'star','☆':'starOutline','⚠':'warning','🔥':'fire','📋':'clipboard','🖨':'printer','🏁':'flag','🎮':'game','⏰':'clock','⏱':'timer','🔔':'bell','🎉':'party','👑':'crown','🏫':'school','📊':'chart','📱':'phone','📷':'camera','🚀':'rocket','⚡':'zap','⬇':'download','💾':'save','💌':'mail','👀':'eye','😅':'smile','😄':'smile','🤔':'smile','💪':'muscle','🦁':'paw','🦅':'paw','🐺':'paw','🧮':'calc','📐':'ruler','✏':'pen','📝':'note','🧪':'flask','🌱':'sprout','🚪':'door','🧾':'receipt','🔠':'font','🔤':'languages','⚔':'swords','📡':'radio','➕':'plus','👇':'hand'};
function uiIcon(name){
  return '<svg class="uiSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON_PATHS[name]||ICON_PATHS.spark)+'</svg>';
}
function iconForEmoji(e){
  var k=String(e||'').replace(/\uFE0F/g,'');
  return EMOJI_ICON[k]||'spark';
}
var EMOJI_RE=/(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*|[★☆✓✔✗✕⚠⏱▶ℹ])/gu;
var ICON_SKIP='.qtext,.opts,.sol,.context,.fignote,.answerKey,.starGo,.keepText,select,option,input,textarea,script,style,.blackIntro,.bottomNav,.top,.uiIcon,.tabIcon,.tgIcon,svg';
var iconizing=false;
function iconizeUI(root){
  if(iconizing||!root)return;
  iconizing=true;
  try{
    var walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    var nodes=[];
    while(walker.nextNode()){
      var n=walker.currentNode;
      if(!n.nodeValue||!EMOJI_RE.test(n.nodeValue)){EMOJI_RE.lastIndex=0;continue}
      EMOJI_RE.lastIndex=0;
      var el=n.parentElement;
      if(el&&el.closest(ICON_SKIP))continue;
      nodes.push(n);
    }
    nodes.forEach(function(n){
      var frag=document.createDocumentFragment();
      var last=0,m;
      EMOJI_RE.lastIndex=0;
      while((m=EMOJI_RE.exec(n.nodeValue))){
        if(m.index>last)frag.appendChild(document.createTextNode(n.nodeValue.slice(last,m.index)));
        var span=document.createElement('span');
        span.className='uiIcon';
        span.setAttribute('aria-hidden','true');
        span.innerHTML=uiIcon(iconForEmoji(m[0]));
        frag.appendChild(span);
        last=m.index+m[0].length;
      }
      if(last<n.nodeValue.length)frag.appendChild(document.createTextNode(n.nodeValue.slice(last)));
      if(n.parentNode)n.parentNode.replaceChild(frag,n);
    });
  }catch(e){}
  iconizing=false;
}
function startIconizer(){
  if(!window.MutationObserver||window.__iconizerOn)return;
  window.__iconizerOn=true;
  var queued=false;
  var obs=new MutationObserver(function(){
    if(queued||iconizing)return;
    queued=true;
    setTimeout(function(){queued=false;iconizeUI(document.body)},30);
  });
  obs.observe(document.body,{childList:true,subtree:true,characterData:true});
}

function tabCard(icon,title,desc,onclick,cls){
  var featured=cls&&cls.indexOf('featured')>=0;
  return '<button type="button" class="tabCard'+(cls?' '+cls:'')+'" data-tab="'+title+' '+desc+'" onclick="'+onclick+'">'
    +'<span class="tabIcon" aria-hidden="true">'+uiIcon(iconForEmoji(icon))+'</span>'
    +'<span class="tabTxt"><b>'+title+'</b><small>'+desc+'</small>'
    +(featured?'<span class="tabGo">ابدأ الحل دلوقتي ←</span>':'')
    +'</span>'
    +'<span class="tabChev" aria-hidden="true">‹</span></button>';
}
function tabGroup(icon,title,desc){
  return '<div class="tabGroupHead"><span class="tgIcon" aria-hidden="true">'+uiIcon(iconForEmoji(icon))+'</span>'
    +'<span class="tgTxt"><b>'+title+'</b><small>'+desc+'</small></span></div>';
}
function logoSVG(cls){
  return '<span class="logoBadge '+(cls||'')+'"><img src="'+LOGO_EMBLEM+'" alt="شعار طريق النجاح: كتاب وطريق بيوصّل لنجمة"></span>';
}
function platformCounts(){
  var models=0,questions=0;
  DATA.subjects.forEach(function(s){
    models+=(DATA.models[s.id]||[]).length;
    (DATA.models[s.id]||[]).forEach(function(blocks){
      blocks.forEach(function(b){if(b[0]==='q')questions++});
    });
  });
  return {subjects:DATA.subjects.length,models:models,questions:questions};
}
function shareMsgText(){
  var c=platformCounts();
  return 'طريق النجاح — منصة تالتة إعدادي\n'
    +'النماذج الاسترشادية الرسمية 2026/2027 مكتوبة بحل لكل سؤال: '+c.models+' نموذج و'+c.questions+' سؤال في '+c.subjects+' مادة، وكمان أوائل وغرف مذاكرة وتحديات وجدول امتحانات.\n'
    +'ادخل ذاكر وحل معايا ونشوف مين يجيب أعلى!';
}
function sharePlatformWA(){
  window.open('https://wa.me/?text='+encodeURIComponent(shareMsgText()),'_blank','noopener');
}
function copyShareMsg(btn){
  var msg=shareMsgText();
  function done(){
    if(!btn)return;
    var old=btn.textContent;
    btn.textContent='اتنسخت، الصقها لصحابك';
    setTimeout(function(){btn.textContent=old},2600);
  }
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(msg).then(done,function(){fallbackCopy(msg);done()});
  }else{fallbackCopy(msg);done()}
}
function fallbackCopy(text){
  var ta=document.createElement('textarea');
  ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy')}catch(e){}
  ta.remove();
}
function normSearch(s){
  return String(s==null?'':s).toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g,'')
    .replace(/ـ/g,'')
    .replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
    .replace(/ؤ/g,'و').replace(/ئ/g,'ي')
    .replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})
    .replace(/\s+/g,' ').trim();
}
var searchIndex=null,searchTimer=null;
function buildSearchIndex(){
  if(searchIndex)return searchIndex;
  var idx=[];
  DATA.subjects.forEach(function(s){
    (DATA.models[s.id]||[]).forEach(function(blocks,mi){
      blocks.forEach(function(b,bi){
        if(b[0]!=='q')return;
        idx.push({kind:'q',id:s.id,model:mi+1,idx:bi,
          title:s.name+' — النموذج '+ord[mi]+'، سؤال '+b[1],
          text:String(b[2]||''),sol:String(b[5]||''),
          hay:normSearch((b[2]||'')+' '+(b[5]||''))});
      });
    });
    (SUMMARIES[s.id]||[]).forEach(function(t){
      idx.push({kind:'sum',id:s.id,model:0,idx:0,
        title:'ملخص '+s.name,text:String(t||''),sol:'',
        hay:normSearch(t)});
    });
  });
  searchIndex=idx;
  return idx;
}
function filterTabs(q){
  q=(q||'').trim();
  var nq=normSearch(q);
  var any=false;
  document.querySelectorAll('#tabsHome .tabCard').forEach(function(c){
    var hit=!nq||normSearch(c.getAttribute('data-tab')||'').indexOf(nq)>=0;
    c.style.display=hit?'':'none';
    if(hit)any=true;
  });
  document.querySelectorAll('#tabsHome .tabGroup').forEach(function(g){
    var vis=false;
    g.querySelectorAll('.tabCard').forEach(function(c){if(c.style.display!=='none')vis=true});
    g.style.display=vis?'':'none';
  });
  return any;
}
function platformSearch(q){
  var clear=document.getElementById('searchClear');
  if(clear)clear.hidden=!(q||'').trim();
  var tabsHit=filterTabs(q);
  var out=document.getElementById('searchResults');
  var none=document.getElementById('tabNone');
  if(searchTimer)clearTimeout(searchTimer);
  if(!(q||'').trim()){
    if(out){out.hidden=true;out.innerHTML=''}
    if(none)none.hidden=true;
    return;
  }
  searchTimer=setTimeout(function(){
    if(!out)return;
    var tokens=normSearch(q).split(' ').filter(function(w){return w.length>=2});
    if(!tokens.length){out.hidden=true;out.innerHTML='';if(none)none.hidden=tabsHit;return}
    var subjHits=DATA.subjects.filter(function(s){
      var hay=normSearch(s.name+' '+s.id);
      return tokens.every(function(w){return hay.indexOf(w)>=0});
    });
    var scored=[];
    buildSearchIndex().forEach(function(r){
      var score=0;
      tokens.forEach(function(w){if(r.hay.indexOf(w)>=0)score++});
      if(score)scored.push({r:r,score:score});
    });
    scored.sort(function(a,b){return b.score-a.score});
    var qHits=scored.filter(function(x){return x.r.kind==='q'}).slice(0,8);
    var sumHits=scored.filter(function(x){return x.r.kind==='sum'}).slice(0,4);
    if(!subjHits.length&&!qHits.length&&!sumHits.length){
      out.hidden=true;out.innerHTML='';
      if(none)none.hidden=tabsHit;
      return;
    }
    if(none)none.hidden=true;
    var h='<div class="srHead">🔎 نتائج البحث جوه المنصة</div>';
    if(subjHits.length){
      h+='<div class="srSec">مواد</div><div class="srChips">';
      subjHits.forEach(function(s){
        h+='<button type="button" class="srChip" onclick="renderSubject(\''+s.id+'\')">📖 '+esc(s.name)+'</button>';
      });
      h+='</div>';
    }
    if(qHits.length){
      h+='<div class="srSec">أسئلة من النماذج — دوس على السؤال تروح له على طول</div>';
      qHits.forEach(function(x){
        var r=x.r;
        h+='<button type="button" class="srItem" onclick="goStarred(\''+r.id+'\','+r.model+','+r.idx+')">'
          +'<b>'+esc(r.title)+'</b><span class="keepText">'+esc(r.text.replace(/\s+/g,' ').slice(0,170))+'</span>'
          +(r.sol?'<span class="srSol">الحل: <span class="keepText">'+esc(r.sol.replace(/\s+/g,' ').slice(0,150))+'</span></span>':'')
          +'</button>';
      });
    }
    if(sumHits.length){
      h+='<div class="srSec">من ملخصات المواد</div>';
      sumHits.forEach(function(x){
        var r=x.r;
        h+='<button type="button" class="srItem" onclick="renderSubject(\''+r.id+'\')">'
          +'<b>'+esc(r.title)+'</b><span class="keepText">'+esc(r.text.replace(/\s+/g,' ').slice(0,190))+'</span></button>';
      });
    }
    out.innerHTML=h;
    out.hidden=false;
  },180);
}
function clearPlatformSearch(){
  var input=document.getElementById('tabSearch');
  if(input){input.value='';input.focus()}
  platformSearch('');
}
function focusSearch(){
  closePanel();
  setTimeout(function(){
    var input=document.getElementById('tabSearch');
    if(input){input.scrollIntoView({behavior:'smooth',block:'center'});input.focus()}
  },60);
}
function aboutHTML(){
  var c=platformCounts();
  return '<section class="aboutHero" aria-label="تعريف بمنصة طريق النجاح">'
    +'<img class="logoFull" src="'+LOGO_FULL+'" alt="طريق النجاح — منصة إلكترونية">'
    +'<h2>طريق النجاح</h2>'
    +'<p class="aboutTag">منصة مذاكرة لطالب الصف الثالث الإعدادي — النماذج الاسترشادية الرسمية 2026 / 2027 مكتوبة نصيًا بحل لكل سؤال، وكل اللي تحتاجه للمذاكرة والتحدي في مكان واحد.</p>'
    +'<div class="aboutStats">'
    +'<div class="aStat"><b>'+c.subjects+'</b><span>مادة</span></div>'
    +'<div class="aStat"><b>'+c.models+'</b><span>نموذج استرشادي</span></div>'
    +'<div class="aStat"><b>'+c.questions+'</b><span>سؤال بحله</span></div>'
    +'<div class="aStat"><b>14 يناير</b><span>بداية الامتحانات</span></div>'
    +'</div>'
    +'<div class="heroBtns">'
    +'<button type="button" class="waBtn" onclick="sharePlatformWA()">💬 شارك المنصة واتساب</button>'
    +'<button type="button" class="ghostBtn" onclick="copyShareMsg(this)">📋 انسخ رسالة المشاركة</button>'
    +'</div>'
    +'<p class="shareNote">رسالة المشاركة جاهزة، الصق معاها رابط المنصة قبل ما تبعتها لصحابك.</p>'
    +'</section>'
    +'<section class="toolCard" aria-label="المنصة فيها إيه"><h2>المنصة فيها إيه؟</h2>'
    +'<div class="aboutFeat"><span aria-hidden="true">📚</span><div><b>النماذج الاسترشادية</b><p>النماذج الرسمية بنظام البوكليت مكتوبة نصيًا: اختيارات تتأكد منها على طول، وأسئلة مفتوحة تكتب إجابتك ولو قريبة من الصح تتحسب صح، وكل سؤال له زرار «الحل».</p></div></div>'
    +'<div class="aboutFeat"><span aria-hidden="true">🔁</span><div><b>أهم الأسئلة والملخصات</b><p>الأسئلة المتكررة في النماذج وملخص قوانين كل مادة، ومراجعة ليلة الامتحان.</p></div></div>'
    +'<div class="aboutFeat"><span aria-hidden="true">🏆</span><div><b>أوائل وتحديات</b><p>ترتيب الأوائل ولوحة شرف وأوائل محافظات وشهادات شهرية، وتحدي سؤال كل يوم.</p></div></div>'
    +'<div class="aboutFeat"><span aria-hidden="true">👥</span><div><b>ذاكر مع صحابك</b><p>غرف مذاكرة بشات، تيمات ودوري، وبث مباشر لحل نموذج، ووضع مدرس بواجبات بكود.</p></div></div>'
    +'<div class="aboutFeat"><span aria-hidden="true">🧰</span><div><b>أدوات تساعدك</b><p>عدّاد وجدول الامتحانات، بحث جوه المنصة، مساعد مذاكرة، فيديوهات شرح، وأساتذة تيك توك.</p></div></div>'
    +'</section>'
    +'<section class="toolCard" aria-label="ازاي تبدأ"><h2>ازاي تبدأ؟</h2>'
    +'<ol class="aboutSteps">'
    +'<li>افتح تاب «النماذج الاسترشادية» واختار المادة.</li>'
    +'<li>اختار النموذج وحل بنفسك، واتأكد صح ولا غلط في وقتها.</li>'
    +'<li>سجّل دخول أو اعمل حساب عشان تقدمك ونقاطك يتحفظوا، وسجّل نتيجتك في آخر النموذج عشان اسمك يظهر في الأوائل.</li>'
    +'</ol>'
    +'<div class="heroBtns"><button type="button" class="countBtn" onclick="openPanel(\'panel-models\')">📚 ابدأ الحل دلوقتي</button></div>'
    +'<p class="snote2">بصراحة: الأسئلة اللي معاها خريطة أو رسم في النموذج الأصلي متعلم عليها بملحوظة، لأن المنصة مكتوبة نصيًا من غير صور، وحلولها موجودة زي باقي الأسئلة.</p>'
    +'</section>'
    +'<section class="toolCard aboutDev" aria-label="مين عمل المنصة">'
    +logoSVG('logoSm')
    +'<h2>مين عمل «طريق النجاح»؟</h2>'
    +'<p class="snote2">المنصة دي عملها <b>مجهول</b>، مطوّر ويب متكامل من مصر، عشان طالب تالتة إعدادي يلاقي النماذج وحلولها وكل أدوات المذاكرة في مكان واحد.</p>'
    +'<div class="heroBtns">'
    +'<span class="waBtn">💬 واتساب: مجهول</span>'
    +'<button type="button" class="ghostBtn" onclick="showTab(\'dev\')">💻 تاب Developer</button>'
    +'</div></section>';
}
var PANEL_LABELS={'panel-models':'النماذج الاسترشادية','panel-about':'عن المنصة','panel-sched':'جدول الامتحانات','panel-chal':'التحديات','panel-leaders':'الأوائل','panel-tools':'أدوات المذاكرة','panel-settings':'إعدادات','panel-account':'حسابك وشاراتك','panel-room':'غرف المذاكرة','panel-team':'التيمات والدوري','panel-bank':'بنك الأسئلة','panel-lessons':'دروس وشرح','panel-tiktok':'أساتذة تيك توك','panel-night':'مراجعة ليلة الامتحان','panel-gov':'أوائل المحافظات','panel-prizes':'مسابقات وجوائز','panel-monthly':'الشهادات','panel-teacher':'وضع المدرس','panel-news':'أخبار التعليم','panel-tips':'نصائح للمذاكرة'};
var AUTH_PANELS={
'panel-account':'حسابك وشاراتك لازم لهم تسجيل دخول، سجّل دخول أو اعمل حساب وهنرجعك لحسابك على طول وتقدمك هيتحفظ عليه.',
'panel-chal':'التحديات وأسئلتك الصعبة لازم لهم حساب طالب عشان نقاطك وعلاماتك تتحفظ، سجّل دخول أو اعمل حساب وهنرجعك للتحديات على طول.',
'panel-room':'غرف المذاكرة لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك لغرف المذاكرة على طول.',
'panel-team':'التيمات لازم لها حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للتيمات على طول وتفضل في تيمك على أي جهاز.',
'panel-prizes':'مسابقاتك وجوائزك ونقاطك لازم لهم حساب طالب، سجّل دخول أو اعمل حساب وهنرجعك للمسابقات على طول.'
};
function isLoggedIn(){return srv.isLoggedIn?srv.isLoggedIn():false}
function lockDesc(desc){return isLoggedIn()?desc:desc+' 🔒 بتسجيل دخول'}
function openPanel(id){
  syncBottomTab(id==='panel-account'?'profile':id==='panel-settings'?'setting':id==='panel-team'?'team':'home');
  if(AUTH_PANELS[id]&&srv.requireLogin&&!srv.requireLogin(AUTH_PANELS[id],{kind:'panel',panelId:id}))return;
  if(srv.savePlace&&PANEL_LABELS[id])srv.savePlace({kind:'panel',panelId:id,label:PANEL_LABELS[id]});
  var home=document.getElementById('tabsHome');
  if(home)home.hidden=true;
  document.querySelectorAll('.tabPanel').forEach(function(x){x.hidden=x.id!==id});
  if(id==='panel-settings'){
    var sb=document.getElementById('soundBtn');
    if(sb){sb.textContent=soundOn?'🔊 الصوت شغال':'🔇 الصوت صامت';sb.setAttribute('aria-pressed',soundOn?'true':'false')}
    var fb=document.getElementById('focusBtn');
    if(fb){var fon=document.body.classList.contains('focus');fb.textContent=fon?'🎧 وضع التركيز شغال':'🎧 وضع التركيز';fb.setAttribute('aria-pressed',fon?'true':'false')}
    var lb=document.getElementById('langBtn');
    if(lb)lb.textContent=(srv.lang==='en')?'🌐 عربي':'🌐 English';
    applyDisplaySettings();
  }
  window.scrollTo(0,0);
}
function closePanel(){
  syncBottomTab('home');
  document.querySelectorAll('.tabPanel').forEach(function(x){x.hidden=true});
  var home=document.getElementById('tabsHome');
  if(home)home.hidden=false;
  window.scrollTo(0,0);
}
function explainMistakeUI(q,chosenBtn,btn){
  var qtext=q.querySelector('.qtext')?q.querySelector('.qtext').textContent:'';
  var chosen=chosenBtn?chosenBtn.textContent.replace(/\s+/g,' ').trim():'';
  var correctEl=q.querySelector('.opt.correct .txt');
  var solEl=q.querySelector('.sol');
  btn.disabled=true;btn.textContent='بنشرح لك...';
  var done=function(text){
    var box=document.createElement('div');
    box.className='sol open';box.style.marginTop='.6rem';
    box.innerHTML='<b>شرح الغلطة:</b> '+esc(text||'معرفناش نشرح دلوقتي، بص على الحل اللي تحت وحاول تفهمه، ولو لسه مش واضح اسأل المساعد.');
    q.appendChild(box);
    btn.remove();
  };
  if(srv.explainMistake){
    srv.explainMistake({question:qtext,chosen:chosen,correct:correctEl?correctEl.textContent:'',solution:solEl?solEl.textContent:''}).then(done).catch(function(){done('')});
  }else done('');
}
function similarQuestions(m){
  var blocks=(DATA.models[m.subjectId]||[])[m.model-1]||[];
  var orig=blocks[m.idx];
  if(!orig)return [];
  var tokens=normSearch(orig[2]||'').split(' ').filter(function(w){return w.length>=4});
  var scored=[];
  (DATA.models[m.subjectId]||[]).forEach(function(bl,mi){
    bl.forEach(function(b,bi){
      if(b[0]!=='q'||(mi+1===m.model&&bi===m.idx))return;
      var hay=normSearch(b[2]||'');
      var score=0;
      tokens.forEach(function(w){if(hay.indexOf(w)>=0)score++});
      if(score>=2)scored.push({model:mi+1,idx:bi,q:b,score:score});
    });
  });
  scored.sort(function(a,b){return b.score-a.score});
  return scored.slice(0,3);
}
function renderMistakes(){
  if(srv.requireLogin&&!srv.requireLogin('مراجعة أخطائك لازم لها حساب طالب عشان أخطائك تتحفظ وترجع لك كل مرة، سجّل دخول أو اعمل حساب وهنرجعك لمراجعة أخطائك على طول.',{kind:'mistakes'}))return;
  var h='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>🧠 مراجعة أخطائي</h1>'
    +'<p class="sub">الأسئلة اللي غلطت فيها متجمعة هنا ومحفوظة، راجعها وحل أسئلة شبهها عشان الغلطة متتكررش في الامتحان.</p>';
  if(!mistakes.length){
    h+='<section class="toolCard"><p class="snote2">لسه مفيش أخطاء مسجلة. حل نماذج، وأي سؤال تغلط فيه هيتجمع هنا لوحده.</p></section>';
  }else{
    mistakes.slice(0,50).forEach(function(m,mi){
      var s=subj(m.subjectId);
      var blocks=(DATA.models[m.subjectId]||[])[m.model-1]||[];
      var b=blocks[m.idx];
      if(!b)return;
      h+='<section class="toolCard"><h2>'+esc(s?s.name:m.subjectId)+' — النموذج '+ord[m.model-1]+'، سؤال '+esc(b[1])+'</h2>'
        +'<div class="qtext">'+esc(String(b[2]||'').replace(/\s+/g,' ').slice(0,260))+'</div>'
        +(b[5]?'<div class="sol open"><b>الحل:</b> '+esc(String(b[5]).replace(/\s+/g,' ').slice(0,300))+'</div>':'')
        +'<div class="ansrow">'
        +'<button type="button" class="checkbtn" onclick="goStarred(\''+m.subjectId+'\','+m.model+','+m.idx+')">روح للسؤال وحله تاني</button>'
        +'<button type="button" class="solbtn" onclick="showSimilar('+mi+',this)">أسئلة شبه اللي غلطت فيه</button>'
        +'<button type="button" class="solbtn" onclick="removeMistake('+mi+')">فهمتها، شيلها</button>'
        +'</div><div class="similarSlot"></div></section>';
    });
  }
  view.innerHTML=h;window.scrollTo(0,0);
}
function showSimilar(mi,btn){
  var m=mistakes[mi];
  if(!m)return;
  var slot=btn.closest('.toolCard').querySelector('.similarSlot');
  var sims=similarQuestions(m);
  if(!sims.length){slot.innerHTML='<p class="snote2">ملقيناش أسئلة شبهه كفاية في نفس المادة.</p>';return}
  var h='<h3 class="miniHead">أسئلة شبه اللي غلطت فيه — حلها واتأكد إنك فهمت</h3>';
  sims.forEach(function(x){
    h+='<div class="starItem"><button type="button" class="starGo" onclick="goStarred(\''+m.subjectId+'\','+x.model+','+x.idx+')"><b>النموذج '+ord[x.model-1]+'، سؤال '+esc(x.q[1])+'</b><br>'
      +esc(String(x.q[2]||'').replace(/\s+/g,' ').slice(0,180))+'</button></div>';
  });
  slot.innerHTML=h;
}
function removeMistake(mi){
  mistakes.splice(mi,1);
  persistMistakes();
  renderMistakes();
}
function hardWords(){
  var freq={};
  ['english','scienceen','mathen','ict'].forEach(function(sid){
    (DATA.models[sid]||[]).forEach(function(blocks){
      blocks.forEach(function(b){
        if(b[0]!=='q')return;
        String(b[2]||'').toLowerCase().replace(/[^a-z\s-]/g,' ').split(/\s+/).forEach(function(w){
          if(w.length>=7)freq[w]=(freq[w]||0)+1;
        });
      });
    });
  });
  return Object.keys(freq).sort(function(a,b){return freq[b]-freq[a]}).slice(0,60);
}
function renderDictionary(){
  var words=hardWords();
  var h='<button class="back" onclick="renderHome()">→ الرئيسية</button><h1>📖 قاموس الكلمات الصعبة</h1>'
    +'<p class="sub">اكتب أي كلمة إنجليزي واقفة معاك وهتترجم لك بمثال، أو دوس على كلمة من أكتر الكلمات الصعبة اللي بتتكرر في نماذج الإنجليزي واللغات.</p>'
    +'<section class="toolCard"><div class="askRow">'
    +'<input id="dictInput" type="text" placeholder="اكتب الكلمة بالإنجليزي" aria-label="كلمة إنجليزي للترجمة" maxlength="60" dir="ltr">'
    +'<button type="button" class="toolBtn" onclick="dictTranslate()">🌐 ترجم</button></div>'
    +'<div id="dictOut" style="margin-top:.8rem"></div>'
    +'<h2 style="margin-top:1rem">كلمات صعبة بتتكرر في النماذج</h2>'
    +'<div class="srChips">'+words.map(function(w){
      return '<button type="button" class="srChip" dir="ltr" onclick="dictWord(\''+w+'\')">'+esc(w)+'</button>';
    }).join('')+'</div></section>';
  view.innerHTML=h;window.scrollTo(0,0);
}
function dictWord(w){
  var input=document.getElementById('dictInput');
  if(input)input.value=w;
  dictTranslate();
}
function dictTranslate(){
  var input=document.getElementById('dictInput');
  var out=document.getElementById('dictOut');
  if(input&&out)translateWordUI(input.value,out);
}
function modelMarkHTML(id,i){
  var pr=srv.progressOf?srv.progressOf(id,i):null;
  if(pr&&pr.complete){
    return '<span class="doneMark" aria-label="حليت النموذج ده">✓</span>'
      +'<small class="doneTxt">حليته ✓ — أحسن درجة '+pr.bestPct+'%'
      +(pr.attempts>1?' — حلّيته '+pr.attempts+' مرات':'')
      +'<br>دوس وحله من جديد</small>';
  }
  if(pr&&pr.done>0){
    return '<small>بدأته: جاوبت '+pr.done+' من '+pr.total+' — كمّل حله</small>';
  }
  return '<small>جاهز — حل واتأكد</small>';
}
function refreshProgressMarks(){
  document.querySelectorAll('.model[data-subj]').forEach(function(btn){
    var id=btn.dataset.subj,i=+btn.dataset.model;
    var pr=srv.progressOf?srv.progressOf(id,i):null;
    btn.classList.toggle('solved',!!(pr&&pr.complete));
    var slot=btn.querySelector('.modelMark');
    if(slot)slot.innerHTML=modelMarkHTML(id,i);
  });
  document.querySelectorAll('.subj[data-subj]').forEach(function(btn){
    var slot=btn.querySelector('.subjDone');
    if(!slot)return;
    var done=srv.subjectDone?srv.subjectDone(btn.dataset.subj):0;
    slot.textContent=done?('✓ حليت '+done+' نموذج في المادة دي'):'';
    slot.hidden=!done;
  });
  var feat=document.querySelector('.tabCard.featured .tabTxt small');
  if(feat){
    var total=0;
    DATA.subjects.forEach(function(x){total+=srv.subjectDone?srv.subjectDone(x.id):0});
    feat.textContent='145 نموذج — حل واتأكد بنفسك'+(total?(' — ✓ حليت '+total+' من 145 نموذج'):'');
  }
}
var themeDark=false,fontScale=100,autoRead=false;
try{
  themeDark=localStorage.getItem('srvTheme')==='dark';
  fontScale=+localStorage.getItem('srvFont')||100;
  autoRead=localStorage.getItem('srvAutoRead')==='1';
}catch(e){}
function applyDisplaySettings(){
  document.body.classList.toggle('dark',themeDark);
  document.documentElement.style.fontSize=fontScale+'%';
  var tb=document.getElementById('themeBtn');
  if(tb){tb.textContent=themeDark?'☀️ الوضع النهاري':'🌙 الوضع الليلي';tb.setAttribute('aria-pressed',themeDark?'true':'false')}
  var fb=document.getElementById('fontBtn');
  if(fb)fb.textContent='🔠 حجم الخط: '+fontScale+'%';
  var ab=document.getElementById('autoReadBtn');
  if(ab){ab.textContent=autoRead?'🔊 القراءة الصوتية شغالة':'🔇 القراءة الصوتية مقفولة';ab.setAttribute('aria-pressed',autoRead?'true':'false')}
}
function persistDisplay(){
  try{
    localStorage.setItem('srvTheme',themeDark?'dark':'light');
    localStorage.setItem('srvFont',String(fontScale));
    localStorage.setItem('srvAutoRead',autoRead?'1':'0');
  }catch(e){}
  applyDisplaySettings();
  if(srv.syncState)srv.syncState();
}
function toggleTheme(){themeDark=!themeDark;persistDisplay()}
function cycleFont(){
  fontScale=fontScale>=130?100:fontScale+15;
  persistDisplay();
}
function toggleAutoRead(){
  autoRead=!autoRead;
  persistDisplay();
  if(!autoRead&&'speechSynthesis' in window)window.speechSynthesis.cancel();
}
function refreshStudentHome(){
  var slot=document.getElementById('studentHomeSlot');
  if(slot&&srv.studentHomeHTML)slot.innerHTML=srv.studentHomeHTML();
  var top=document.getElementById('profileTopSlot');
  if(top&&srv.profileTopHTML)top.innerHTML=srv.profileTopHTML();
}
function refreshVisitors(){
  var slot=document.getElementById('visitorsSlot');
  if(slot&&srv.visitorsHTML)slot.innerHTML=srv.visitorsHTML();
  var latest=document.getElementById('latestSlot');
  if(latest&&srv.latestHTML)latest.innerHTML=srv.latestHTML();
}
function refreshResume(){
  var slot=document.getElementById('resumeSlot');
  if(slot&&srv.resumeHTML)slot.innerHTML=srv.resumeHTML();
}
function renderHome(){
  syncBottomTab('home');
  var gridHtml='';
  DATA.subjects.forEach(function(s){
    gridHtml+='<button class="subj" data-subj="'+s.id+'" onclick="renderSubject(\''+s.id+'\')"><b>'+esc(s.name)+'</b>'
      +'<span class="meta">'+s.count+' نموذجًا استرشاديًا</span>'
      +'<span class="badge subjDone" hidden></span>'
      +'<span class="badge">جاهز: '+s.ready+' نموذجًا — حل واتأكد</span>'
      +'</button>';
  });
  var back='<button class="back panelBack" type="button" onclick="closePanel()">→ كل التابات</button>';
  var h='<div id="tabsHome"><div id="profileTopSlot">'+(srv.profileTopHTML?srv.profileTopHTML():'')+'</div><div class="hero heroSlim heroBrand">'+logoSVG('logoHero')
  +'<div class="heroTxt"><span class="chip">الصف الثالث الإعدادي — الترم الأول 2026 / 2027</span>'
  +'<h1>طريق النجاح — تالتة إعدادي</h1>'
  +'<p>النماذج الاسترشادية وكل اللي تحتاجه للمذاكرة في مكان واحد 👇</p>'
  +'<div class="heroBtns">'
  +'<button type="button" class="waBtn" onclick="sharePlatformWA()">💬 شارك المنصة واتساب</button>'
  +'<button type="button" class="heroGhost" onclick="openPanel(\'panel-about\')">ℹ️ عن المنصة</button>'
  +'<span id="resumeSlot">'+(srv.resumeHTML?srv.resumeHTML():'')+'</span>'
  +'</div></div></div>'
  +'<div class="soonBar" role="note"><span class="soonTag">🚀 قريبًا</span><strong>قريبًا جميع المراحل التعليمية</strong><span class="soonSub">ابتدائي وإعدادي وثانوي — «طريق النجاح» بيكبر عشان يوصّل لكل طالب 💪</span></div>'
  +'<div class="visitorsBar" id="visitorsSlot" aria-live="polite">'+(srv.visitorsHTML?srv.visitorsHTML():'')+'</div>'
  +'<section class="count" aria-label="العد التنازلي لامتحانات الشهادة الإعدادية"><h2 id="cdTitle">العد التنازلي لامتحانات الشهادة الإعدادية</h2>'
  +'<p class="when" id="cdWhen">البداية الخميس 14 يناير 2027 الساعة 9 الصبح (دين وفنية)، والمواد المضافة من السبت 16 يناير</p>'
  +'<div class="boxes" role="timer" aria-label="الوقت المتبقي على بداية الامتحانات">'
  +'<div class="box"><div class="num" id="cdD">--</div><div class="lab">يوم</div></div>'
  +'<div class="box"><div class="num" id="cdH">--</div><div class="lab">ساعة</div></div>'
  +'<div class="box"><div class="num" id="cdM">--</div><div class="lab">دقيقة</div></div>'
  +'<div class="box"><div class="num" id="cdS">--</div><div class="lab">ثانية</div></div>'
  +'</div><button type="button" class="countBtn" onclick="openPanel(\'panel-sched\')">🗓 شوف جدول الامتحانات</button></section>'
  +'<div class="daily"><span class="dtag">💪 رسالة النهارده — ذاكر يا بطل</span><p id="dailyMsg" aria-live="polite"></p></div>'
  +'<div id="studentHomeSlot">'+(srv.studentHomeHTML?srv.studentHomeHTML():'')+'</div>'
  +'<div id="latestSlot">'+(srv.latestHTML?srv.latestHTML():'')+'</div>'
  +dailyChallenge()
  +'<div class="tabSearch"><span aria-hidden="true">🔍</span>'
  +'<input type="search" id="tabSearch" placeholder="دوّر جوه المنصة: تاب، مادة، سؤال... زي: قانون أوم" aria-label="بحث جوه المنصة" oninput="platformSearch(this.value)">'
  +'<button type="button" class="searchClear" id="searchClear" hidden onclick="clearPlatformSearch()" aria-label="امسح البحث">✕</button></div>'
  +'<section class="searchResults" id="searchResults" hidden aria-live="polite" aria-label="نتائج البحث جوه المنصة"></section>'
  +'<p class="tabNone" id="tabNone" hidden>ملقيتش حاجة بالكلمة دي جوه المنصة، جرّب كلمة تانية.</p>'
  +'<section class="tabGroup gStudy">'+tabGroup('📖','ذاكر وحل','النماذج والدروس والمراجعة')+'<nav class="platNav" aria-label="ذاكر وحل">'
  +tabCard('📚','النماذج الاسترشادية','145 نموذج — حل واتأكد بنفسك',"openPanel('panel-models')",'featured')
  +tabCard('🗄','بنك الأسئلة','أسئلة زيادة للتدريب',"openPanel('panel-bank')")
  +tabCard('🔁','أهم الأسئلة والملخصات','المتكرر في النماذج وملخص كل مادة','renderRepeated()')
  +tabCard('🎬','دروس وشرح','دروس مرتبة لكل مادة',"openPanel('panel-lessons')")
  +tabCard('▶️','فيديوهات شرح','شرح كل مادة بالفيديو','renderVideos()')
  +tabCard('🎵','أساتذة تيك توك','أحسن أساتذة أونلاين بالمواد',"openPanel('panel-tiktok')")
  +tabCard('🌙','مراجعة ليلة الامتحان','آخر مراجعة قبل اللجنة',"openPanel('panel-night')")
  +tabCard('🤖','المساعد','اسأله وهو يجاوبك','renderAssistant()')
  +tabCard('🔎','بحث جوه المنصة','دوّر على تاب أو مادة أو سؤال','focusSearch()')
  +tabCard('📖','قاموس الكلمات الصعبة','ترجم أي كلمة إنجليزي واقفة معاك','renderDictionary()')
  +tabCard('🧠','مراجعة أخطائي',lockDesc('الأسئلة اللي غلطت فيها وأسئلة شبهها'),'renderMistakes()')
  +'</nav></section>'
  +'<section class="tabGroup gWin">'+tabGroup('🏆','اتحدى واكسب','تحديات وأوائل وجوائز')+'<nav class="platNav" aria-label="اتحدى واكسب">'
  +tabCard('🎯','التحديات',lockDesc('تحدي اليوم وأسئلتك الصعبة'),"openPanel('panel-chal')")
  +tabCard('🏆','الأوائل','الترتيب ولوحة الشرف',"openPanel('panel-leaders')")
  +tabCard('🗺','أوائل المحافظات','ترتيب كل محافظة',"openPanel('panel-gov')")
  +tabCard('🏅','مسابقات وجوائز',lockDesc('نقاط وشارات ولقب البطل'),"openPanel('panel-prizes')")
  +tabCard('🎓','الشهادات','شهادات أوائل الشهر',"openPanel('panel-monthly')")
  +tabCard('👥','غرف المذاكرة',lockDesc('ذاكر وحل مع صحابك'),"openPanel('panel-room')")
  +tabCard('🛡','التيمات والدوري',lockDesc('فرق وكأس الأسبوع'),"openPanel('panel-team')")
  +'</nav></section>'
  +'<section class="tabGroup gTools">'+tabGroup('🧰','حسابك وأدواتك','الجدول والأخبار والإعدادات')+'<nav class="platNav" aria-label="حسابك وأدواتك">'
  +tabCard('🗓','جدول الامتحانات','مواعيد كل مادة يوم بيوم',"openPanel('panel-sched')")
  +tabCard('📰','أخبار التعليم','آخر أخبار الامتحانات',"openPanel('panel-news')")
  +tabCard('💡','نصائح للمذاكرة','ازاي تذاكر صح',"openPanel('panel-tips')")
  +tabCard('🧰','أدوات المذاكرة','لعبة وحاسبة وتذكير وتقدمك',"openPanel('panel-tools')")
  +tabCard('👤','حسابك وشاراتك',lockDesc('تقدمك محفوظ على السيرفر'),"openPanel('panel-account')")
  +tabCard('👩‍🏫','وضع المدرس','واجبات بكود للطلاب',"openPanel('panel-teacher')")
  +tabCard('⚙️','إعدادات','الصوت والتركيز واللغة والتقييم',"openPanel('panel-settings')")
  +tabCard('ℹ️','عن المنصة','طريق النجاح دي إيه وبتعمل إيه؟',"openPanel('panel-about')")
  +tabCard('💻','Developer','مين اللي عمل الموقع ده؟',"showTab('dev')",'devCard')
  +'</nav></section>'
  +'</div>'
  +'<div class="tabPanel" id="panel-about" hidden>'+back
  +aboutHTML()
  +'</div>'
  +'<div class="tabPanel" id="panel-sched" hidden>'+back
  +'<section class="sched" id="schedSection" aria-label="جدول امتحانات الشهادة الإعدادية"><h2>جدول الامتحانات</h2>'
  +'<p class="snote">الشهادة الإعدادية — الترم الأول 2026 / 2027، كل المواعيد الصبح</p>'
  +'<div class="srow"><div class="sday">الخميس<span>14 يناير</span></div><div class="ssub"><div>التربية الدينية <b dir="ltr">9:00 – 10:30</b></div><div>التربية الفنية <b dir="ltr">11:00 – 1:00</b></div></div></div>'
  +'<div class="srow"><div class="sday">السبت<span>16 يناير</span></div><div class="ssub"><div>اللغة العربية والخط والإملاء <b dir="ltr">9:00 – 11:30</b></div></div></div>'
  +'<div class="srow"><div class="sday">الأحد<span>17 يناير</span></div><div class="ssub"><div>الدراسات الاجتماعية <b dir="ltr">9:00 – 11:00</b></div></div></div>'
  +'<div class="srow"><div class="sday">الاثنين<span>18 يناير</span></div><div class="ssub"><div>اللغة الإنجليزية <b dir="ltr">9:00 – 11:00</b></div></div></div>'
  +'<div class="srow off"><div class="sday">الثلاثاء<span>19 يناير</span></div><div class="ssub"><div>إجازة عيد الغطاس — مفيش امتحانات</div></div></div>'
  +'<div class="srow"><div class="sday">الأربعاء<span>20 يناير</span></div><div class="ssub"><div>الرياضيات <b dir="ltr">9:00 – 11:00</b></div><div>الكمبيوتر وتكنولوجيا المعلومات <b dir="ltr">11:30 – 12:30</b></div></div></div>'
  +'<div class="srow"><div class="sday">الخميس<span>21 يناير</span></div><div class="ssub"><div>العلوم <b dir="ltr">9:00 – 11:00</b></div></div></div>'
  +'</section>'
  +'</div>'
  +'<div class="tabPanel" id="panel-models" hidden>'+back
  +'<div class="hero"><div class="heroTxt"><span class="chip">الصف الثالث الإعدادي — الترم الأول 2026 / 2027</span>'
  +'<h1>النماذج الاسترشادية</h1>'
  +'<p>النماذج الرسمية بنظام البوكليت مكتوبة نصيًا، اختار المادة والنموذج وحل بنفسك واتأكد صح ولا غلط، وكل سؤال له زرار «الحل».</p></div>'
  +'<div class="bookStage"><div class="bookWrap" id="bookWrap" tabindex="0" role="img" aria-label="كتاب طريق النجاح ثلاثي الأبعاد، اسحبه بإيدك عشان يلف 360 درجة">'
  +'<div class="book3d" id="book3d">'
  +'<div class="face front">'+logoSVG('logoBook')+'<div class="bt">طريق النجاح</div><div class="bRule"></div><div class="bs">النماذج الاسترشادية<br>الترم الأول 2026 / 2027</div><div class="ba">الصف الثالث الإعدادي</div><div class="bFoot">145 نموذج • 3000 سؤال</div></div>'
  +'<div class="face back">'+logoSVG('logoBook')+'<div class="bt">طريق النجاح</div><div class="bRule"></div><div class="bs">النماذج الاسترشادية للصف الثالث الإعدادي مكتوبة نصيًا<br>حل بنفسك واتأكد صح ولا غلط</div><div class="ba">ذاكر • حل • انجح</div></div>'
  +'<div class="face spine"><span>طريق النجاح ★ النماذج الاسترشادية</span></div>'
  +'<div class="face pages"></div><div class="face topedge"></div><div class="face botedge"></div>'
  +'</div><div class="bookShadow"></div></div>'
  +'<p class="bookHint">اسحب الكتاب ولفّه بإيدك</p></div></div>'
  +'<section id="modelsSection" aria-label="النماذج الاسترشادية"><div class="secHead"><h2>📚 النماذج الاسترشادية</h2><p>اختار المادة، وبعدها النموذج الأول أو الثاني أو الثالث... وحل بنفسك واتأكد صح ولا غلط، وكل سؤال له زرار «الحل».</p></div><div class="grid">'+gridHtml+'</div></section>'
  +'<div class="preview">كل المواد جاهزة دلوقتي: المواد الأساسية 15 نموذجًا لكل مادة، والدين والتكنولوجيا وICT والتربية الفنية 10 نماذج لكل مادة. أسئلة الاختيار تقدر تختار منها وتتأكد، والأسئلة اللي مش اختيارات اكتب إجابتك بنفسك ولو قريبة من الصح هتتحسب صح، وكل سؤال له زرار «الحل».</div>'
  +'<p class="src">المصدر: النماذج الاسترشادية للصف الثالث الإعدادي — وزارة التربية والتعليم (<a href="https://moe.gov.eg/ar/prep3" target="_blank" rel="noopener">moe.gov.eg/ar/prep3</a>)، والملفات المجمعة على <a href="https://www.droos4online.com/2026/12/prep3-guidance-models-term1-2027-pdf.html" target="_blank" rel="noopener">droos4online</a>، والنسخ الإلكترونية المكتوبة على <a href="https://aloostaz.com/blog?category=namazeg" target="_blank" rel="noopener">aloostaz.com</a>. الأسئلة اللي معاها خريطة أو رسم في النموذج الأصلي متعلم عليها بملحوظة، لأن الموقع مكتوب نصيًا من غير صور.</p>'
  +'</div>'
  +'<div class="tabPanel" id="panel-chal" hidden>'+back
  +'<div id="chalSection">'+dailyChallenge()+'</div>'
  +'<div id="starredWrap">'+starredHTML()+'</div>'
  +abdoMsgHTML()
  +'</div>'
  +'<div class="tabPanel" id="panel-leaders" hidden>'+back
  +'<div id="leadersWrap">'+leadersHTML()+'</div>'
  +'<div id="honorWrap">'+weeklyHonorHTML()+'</div>'
  +'</div>'
  +srvHomeHTML()
  +'<div class="tabPanel" id="panel-tools" hidden>'+back
  +homeToolsHTML()
  +'</div>'
  +'<div class="tabPanel" id="panel-settings" hidden>'+back
  +'<section class="toolCard" aria-label="إعدادات الموقع"><h2>⚙️ إعدادات</h2>'
  +'<p class="snote2">ظبط الموقع على مزاجك: صوت التشجيع، وضع التركيز، ولغة الموقع.</p>'
  +'<div class="toolGrid">'
  +'<button type="button" class="toolBtn" id="soundBtn" onclick="toggleSound()" aria-pressed="true">🔊 الصوت شغال</button>'
  +'<button type="button" class="toolBtn" id="focusBtn" onclick="toggleFocus()" aria-pressed="false">🎧 وضع التركيز</button>'
  +'<button type="button" class="toolBtn" id="langBtn" onclick="srvToggleLang()">🌐 English</button>'
  +'<button type="button" class="toolBtn" id="themeBtn" onclick="toggleTheme()" aria-pressed="false">🌙 الوضع الليلي</button>'
  +'<button type="button" class="toolBtn" id="fontBtn" onclick="cycleFont()">🔠 حجم الخط: 100%</button>'
  +'<button type="button" class="toolBtn" id="autoReadBtn" onclick="toggleAutoRead()" aria-pressed="false">🔇 القراءة الصوتية مقفولة</button>'
  +'</div>'
  +'<p class="snote2">القراءة الصوتية: لما تشغلها، أسئلة بنك الأسئلة وأول سؤال في النموذج هيتقرأوا بصوت عالي لوحدهم، وكل سؤال له زرار «🔊 الشرح الصوتي». ولو وقفت عند كلمة إنجليزي صعبة، حددها بدوسة طويلة أو دوس عليها مرتين وهتترجم لك. إعداداتك بتتحفظ وترجع لك كل مرة.</p>'
  +'<div class="askRow"><input id="translateInput" type="text" placeholder="اكتب كلمة إنجليزي صعبة عشان تترجم" aria-label="كلمة إنجليزي للترجمة" maxlength="60" dir="ltr">'
  +'<button type="button" class="toolBtn" onclick="translateTyped()">🌐 ترجم الكلمة</button></div>'
  +'<div id="translateOut" style="margin-top:.7rem"></div></section>'
  +'<div id="siteWrap"></div>'
  +'</div>';
  view.innerHTML=h;
  startCountdown();
  initBook();
  refreshProgressMarks();
  applyDisplaySettings();
  refreshVisitors();
}
function subj(id){return DATA.subjects.filter(function(s){return s.id===id})[0]}
function renderSubject(id){
  var s=subj(id);
  if(srv.savePlace)srv.savePlace({kind:'subject',subjectId:id,label:'نماذج '+s.name});
  var topNote='';
  var tops=(srv.board&&srv.board.subjectTops)||[];
  for(var ti=0;ti<tops.length;ti++){
    if(tops[ti].subjectId===id){
      topNote='<div class="solvedBanner" style="background:#fff8ec;border-color:#f5a623;color:#7a5200"><span>👑 أفضل طالب في '+esc(s.name)+' لحد دلوقتي: <b>'+esc(tops[ti].name)+'</b> بـ '+tops[ti].points+' نقطة في المادة. حل نماذج المادة وعدّيه!</span></div>';
      break;
    }
  }
  var h='<button class="back" onclick="renderHome()">→ كل المواد</button><h1>'+esc(s.name)+'</h1>'+topNote
    +summaryHTML(id)+nightHTML(id)+mistakesHTML(id)
    +'<div class="toolGrid" style="margin-bottom:1rem"><button type="button" class="toolBtn" onclick="renderQuick(\''+id+'\')">⚡ مراجعة سريعة قبل الامتحان</button>'
    +'<button type="button" class="toolBtn" onclick="renderRepeated(\''+id+'\')">🔁 أهم الأسئلة المتكررة</button>'
    +'<a class="toolBtn" href="'+videoLink(s)+'" target="_blank" rel="noopener">▶ فيديوهات شرح المادة</a>'
    +'<button type="button" class="toolBtn" onclick="startHundred(\''+id+'\')">🏁 تحدي 100 سؤال في المادة</button>'
    +'<button type="button" class="toolBtn" onclick="startVoice(\''+id+'\')">🎧 مذاكرة بالصوت</button></div>'
    +'<p class="sub">اختار النموذج:</p><div class="models">';
  for(var i=1;i<=s.count;i++){
    var pr=srv.progressOf?srv.progressOf(id,i):null;
    h+='<button class="model'+(pr&&pr.complete?' solved':'')+'" data-subj="'+id+'" data-model="'+i+'" onclick="renderModel(\''+id+'\','+i+')">النموذج '+ord[i-1]
      +'<span class="modelMark">'+modelMarkHTML(id,i)+'</span></button>';
  }
  view.innerHTML=h+'</div>';window.scrollTo(0,0);
}
function fmtText(t){
  t=String(t==null?'':t);
  var out='',i=0,n=t.length;
  function isMath(c){
    var code=c.charCodeAt(0);
    return /[A-Za-z0-9]/.test(c)||'()[]{}+-−×÷/=<>≤≥≠°%.,:;|!^_′″'.indexOf(c)>=0
      ||(code>=0x370&&code<=0x3FF)||(code>=0x660&&code<=0x669)||(code>=0x2B0&&code<=0x2FF)
      ||(code>=0x2070&&code<=0x209C)||(code>=0x2200&&code<=0x22FF)||(code>=0x25A0&&code<=0x25FF)
      ||code===0xB2||code===0xB3||code===0xB9||code===0x2212;
  }
  function isMathStart(idx){
    var c=t[idx];
    if(!isMath(c))return false;
    if(c==='('||c==='['||c==='{'){
      var nx=idx+1;
      while(nx<n&&t[nx]===' ')nx++;
      return nx<n&&isMath(t[nx])&&t[nx]!==')'&&t[nx]!==']'&&t[nx]!=='}';
    }
    if(c===')'||c===']'||c==='}'){
      return idx>0&&isMath(t[idx-1]);
    }
    return true;
  }
  while(i<n){
    if(isMathStart(i)){
      var j=i;
      while(j<n){
        if(isMath(t[j])){j++;continue}
        if(t[j]===' '){
          var k=j;
          while(k<n&&t[k]===' ')k++;
          if(k<n&&isMath(t[k])&&k-j<=2){j=k;continue}
        }
        break;
      }
      out+='<bdi class="mathrun" dir="ltr">'+esc(t.slice(i,j))+'</bdi>';
      i=j;
    }else{
      var j2=i;
      while(j2<n&&!isMathStart(j2))j2++;
      out+=esc(t.slice(i,j2));
      i=j2;
    }
  }
  return out;
}
function renderModel(id,n){
  var s=subj(id);
  curSubjectName=s.name;curModelNum=n;curSubjectId=id;
  if(srv.onModelStart)srv.onModelStart();
  modelStartedAt=Date.now();solutionsOpened=0;
  if(srv.savePlace)srv.savePlace({kind:'model',subjectId:id,model:n,label:s.name+' — النموذج '+ord[n-1]});
  var blocks=(DATA.models[id]||[])[n-1];
  var h='<button class="back" onclick="renderSubject(\''+id+'\')">→ نماذج '+esc(s.name)+'</button>';
  if(!blocks){
    h+='<div class="pending"><h1>'+esc(s.name)+' — النموذج '+ord[n-1]+'</h1>'
      +'<p>النموذج ده لسه قيد التجهيز.</p>'
      +'<span class="badge wait">قيد التجهيز — لسه ما اكتملش</span></div>';
    view.innerHTML=h;window.scrollTo(0,0);return;
  }
  var ltr=s.dir==='ltr';
  var letters=ltr?['a','b','c','d','e']:['أ','ب','ج','د','هـ'];
  score={right:0,done:0,total:0};recordedThisModel=false;timerOn=false;timerElapsed=0;clearInterval(timerInt);
  var qcount=0,mcqCount=0,openCount=0;
  blocks.forEach(function(b){if(b[0]==='q'){qcount++;if(b[3]&&b[3].length&&b[4]>=0)mcqCount++;else if(b[5])openCount++}});
  score.total=mcqCount+openCount;
  h+='<div class="booklet'+(ltr?' ltr':'')+'" dir="'+(ltr?'ltr':'rtl')+'"><div class="bhead" dir="rtl"><div>الصف الثالث الإعدادي — الفصل الدراسي الأول 2026 / 2027</div>'
    +'<b>'+esc(s.name)+' — النموذج '+ord[n-1]+'</b><div class="score">عدد الأسئلة: '+qcount+' — اختيار من متعدد: '+mcqCount+' — كتابة إجابة: '+openCount+'</div></div>'
    +'<div class="progress" id="progress" dir="rtl">حل واتأكد: صح 0 من 0 (كل الأسئلة: '+score.total+')</div>';
  h+='<div class="timerRow" dir="rtl"><button type="button" class="ttsBtn" id="timerBtn" onclick="toggleTimer()">⏱ وضع تحدي ضد الوقت</button><span id="timerText" aria-live="off"></span></div>';
  h+='<div class="solvedBanner partial" dir="rtl"><span>🛡 الحل مقفول لحد ما تجاوب بنفسك، والنسخ واللصق مقفولين في الأسئلة. أي علامة غش واحدة (محاولة فتح الحل قبل الإجابة بعد التحذير، أو حل بسرعة مش طبيعية) هتخصم 25 نقطة من نقاطك.</span></div>';
  if(!isLoggedIn()){
    h+='<div class="loginBanner" dir="rtl"><span>🔐 انت بتحل كزائر: تقدمك هيتحفظ على الجهاز ده بس. سجّل دخول عشان تقدمك ونقاطك يتحفظوا على حسابك ويرجعوا لك من أي موبايل.</span>'
      +'<button type="button" class="waShare" onclick="loginForModel()">سجّل دخول واحفظ تقدمي</button></div>';
  }
  var prev=srv.progressOf?srv.progressOf(id,n):null;
  if(prev&&prev.complete){
    h+='<div class="solvedBanner" dir="rtl"><span class="doneMark big" aria-hidden="true">✓</span>'
      +'<span>حليت النموذج ده قبل كده'+(prev.attempts>1?' '+prev.attempts+' مرات':'')+' وأحسن درجة جبتها <b>'+prev.bestPct+'%</b>، وهي محفوظة على السيرفر. حلّه من جديد براحتك، ولو جبت أعلى هتتحدث درجتك.</span></div>';
  }else if(prev&&prev.done>0){
    h+='<div class="solvedBanner partial" dir="rtl"><span>بدأت النموذج ده قبل كده وجاوبت '+prev.done+' من '+prev.total+' سؤال، وتقدمك محفوظ. كمّل حله من هنا.</span></div>';
  }
  blocks.forEach(function(b,bi){
    if(b[0]==='s'){
      h+='<div class="section"><span>'+(ltr?esc(b[1]):fmtText(b[1]))+'</span></div>';
    }else if(b[0]==='q'){
      var opts=b[3],correct=b[4],answer=b[5],fig=b[6];
      h+='<div class="q" id="qidx-'+bi+'">';
      h+='<div class="qhead">';
      if(b[1])h+='<span class="qnum">'+esc(b[1])+'</span>';
      h+=starBtnHTML(id,n,bi);
      h+='<button type="button" class="ttsBtn" onclick="speakQ(this)" aria-label="اسمع شرح السؤال والحل">🔊 الشرح الصوتي</button>';
      var rc=repeatCount(id,b[2]);
      if(rc>1)h+='<span class="repeatBadge">سؤال متكرر ×'+rc+'</span>';
      h+='</div>';
      if(b[2])h+='<div class="qtext">'+(ltr?esc(b[2]):fmtText(b[2]))+'</div>';
      if(fig)h+='<p class="fignote" dir="rtl">ملحوظة: السؤال ده في النموذج الأصلي معاه خريطة أو رسم أو شكل، والموقع هنا مكتوب نصيًا من غير صور. الحل موجود تحت زرار «الحل».</p>';
      if(opts&&opts.length){
        if(correct>=0)h+='<p class="hint" dir="rtl">دوس على إجابتك عشان تتأكد صح ولا غلط</p>';
        h+='<div class="opts">';
        opts.forEach(function(o,i){
          h+='<button type="button" class="opt" data-correct="'+(i===correct?'1':'0')+'" onclick="chooseOpt(this)"><span class="ltr-chip">'+esc(letters[i]||(i+1))+'</span><span class="txt">'+(ltr?esc(o):fmtText(o))+'</span></button>';
        });
        h+='</div><div class="feedback" dir="rtl"></div>';
      }
      if(answer&&!(opts&&opts.length)){
        var prod=isProduction(id,b[2],answer);
        h+='<div class="ansbox"'+(prod?' data-production="1"':'')+' dir="rtl">'
          +'<p class="hint">'+(prod?'اكتب إجابتك أو فكرتك هنا، وبعد التأكيد قارنها بالحل النموذجي':'اكتب إجابتك هنا بصياغتك، ولو قريبة من الصح هتتحسب صح')+'</p>'
          +'<textarea class="ansinput" dir="auto" rows="'+(prod?5:3)+'" placeholder="'+(ltr?'Write your answer here…':'اكتب إجابتك هنا…')+'" aria-label="اكتب إجابتك" onkeydown="ansKey(event,this)"></textarea>'
          +'<div class="ansrow"><button type="button" class="checkbtn" onclick="checkWritten(this)">تأكيد الإجابة</button>'
          +'<button type="button" class="solbtn" onclick="toggleSol(this)">الحل</button></div>'
          +'<div class="feedback" dir="rtl"></div></div>'
          +'<div class="sol"><b>الحل:</b> '+(ltr?esc(answer):fmtText(answer))+'</div>';
      }else if(answer){
        h+='<button class="solbtn" onclick="toggleSol(this)">الحل</button>'
          +'<div class="sol"><b>الحل:</b> '+(ltr?esc(answer):fmtText(answer))+'</div>';
      }
      h+='</div>';
    }
  });
  var keyRows='';
  blocks.forEach(function(b,bi){
    if(b[0]!=='q')return;
    var ans='';
    if(b[3]&&b[3].length&&b[4]>=0)ans='('+letters[b[4]]+') '+b[3][b[4]];
    else if(b[5])ans=String(b[5]).replace(/\s+/g,' ').slice(0,220);
    if(ans)keyRows+='<div class="leaderRow"><span class="rank">'+esc(b[1]||'')+'</span><span>'
      +'<small>'+(ltr?esc(String(b[2]||'').replace(/\s+/g,' ').slice(0,110)):fmtText(String(b[2]||'').replace(/\s+/g,' ').slice(0,110)))+'</small><br>'
      +'<b>'+(ltr?esc(ans):fmtText(ans))+'</b></span></div>';
  });
  h+='<div class="adviceBox" dir="rtl"><b>💡 نصيحة من القلب:</b> قاموس الإجابات اللي تحت ده معمول عشان تراجع بيه بعد ما تحل بنفسك، مش عشان تنقل منه. أصل لو غشيت، إنت مش بتضحك على حد غير نفسك: الدرجة هتبقى حلوة على الشاشة، بس في اللجنة هتلاقي نفسك واقف قدام السؤال ومفيش قاموس ينقذك. حل بدماغك، اغلط واتعلم، وهتوصل بجد يا بطل 💪</div>'
    +'<details class="answerKey" dir="rtl" ontoggle="answerKeyOpened(this)"><summary>📖 قاموس إجابات '+esc(s.name)+' — النموذج '+ord[n-1]+' — افتحه بعد ما تخلص حل</summary>'
    +keyRows
    +'<div class="ansrow"><button type="button" class="checkbtn" onclick="downloadAnswerKey(\''+id+'\','+n+')">🖨 اطبع مفتاح إجابات '+esc(s.name)+'</button>'
    +'<button type="button" class="solbtn" onclick="downloadModel(\''+id+'\','+n+')">⬇ نزّل النموذج PDF</button></div></details>';
  h+='<div class="shareRow"><a class="waShare" id="waShare" href="https://wa.me/?text=" target="_blank" rel="noopener">شارك نتيجتك على واتساب</a>'
    +'<a class="waShare" id="waChallenge" href="https://wa.me/?text=" target="_blank" rel="noopener">تحدّى صاحبك بنفس النموذج</a>'
    +'<button type="button" class="waShare" onclick="downloadModel(\''+id+'\','+n+')">نزّل نسخة الطباعة (PDF)</button>'
    +'<p class="shareHint">نسخة الطباعة هتنزل ملف نظيف من النموذج بالحلول، افتحه ودوس «اطبع أو احفظ PDF» من المتصفح.</p>'
    +'<div class="finishPanel" id="finishPanel" hidden aria-live="polite"></div>'
    +(isLoggedIn()
      ?'<div class="recordRow" id="recordRow" hidden><input id="recordName" type="text" placeholder="اكتب اسمك عشان تدخل الأوائل" aria-label="اسمك لدخول ترتيب الأوائل" maxlength="30" value="'+esc(srv.studentName())+'">'
      +'<input id="recordSchool" type="text" placeholder="مدرستك (اختياري، لمسابقات المدارس)" aria-label="اسم مدرستك" maxlength="60" value="'+esc(srv.studentSchool())+'">'
      +'<select id="recordGov" aria-label="محافظتك" style="font:inherit;font-weight:800;border:2px solid var(--line);border-radius:999px;padding:.7rem 1.1rem;min-height:3.2rem;color:var(--ink);background:#fff">'+srv.govOptions(srv.studentGovernorate())+'</select>'
      +'<button type="button" class="waShare" onclick="recordResult()">سجّل اسمي في الأوائل</button></div>'
      :'<div class="recordRow" id="recordRow" hidden><button type="button" class="waShare" onclick="recordResult()">🔐 سجّل دخول وسجّل نتيجتي في الأوائل</button></div>')
    +'<div class="recordRow" id="certRow" hidden><button type="button" class="waShare" onclick="downloadCert()">🏆 نزّل شهادة تقدير باسمك</button>'
    +'<a class="waShare" id="waCert" href="https://wa.me/?text=" target="_blank" rel="noopener">شارك شهادتك على واتساب</a></div>'
    +'<p class="shareHint" id="recordMsg" aria-live="polite"></p></div>';
  h+='</div>';
  view.innerHTML=h;window.scrollTo(0,0);
  updateShare();
  if(autoRead){
    var firstQ=view.querySelector('.q');
    if(firstQ){
      var qt=firstQ.querySelector('.qtext');
      if(qt&&'speechSynthesis' in window){
        var u=new SpeechSynthesisUtterance(qt.textContent);
        u.lang=ltr?'en-US':'ar-EG';u.rate=0.95;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      }
    }
  }
}
function chooseOpt(btn){
  var qq=btn.closest('.q');if(qq)qq.dataset.answered='1';
  var q=btn.closest('.q');
  if(q.dataset.done)return;
  var opts=q.querySelectorAll('.opt');
  var anyCorrect=false;
  opts.forEach(function(o){if(o.dataset.correct==='1')anyCorrect=true});
  if(!anyCorrect)return;
  q.dataset.done='1';
  var isRight=btn.dataset.correct==='1';
  opts.forEach(function(o){
    o.disabled=true;
    if(o.dataset.correct==='1')o.classList.add('correct');
  });
  btn.classList.add('picked');
  if(!isRight)btn.classList.add('wrong');
  var fb=q.querySelector('.feedback');
  var correctText='';
  opts.forEach(function(o){if(o.dataset.correct==='1')correctText=o.querySelector('.txt').textContent});
  fb.className='feedback show '+(isRight?'ok':'no');
  fb.innerHTML=isRight?'✓ إجابة صح، أحسنت!':'✗ إجابة غلط. الإجابة الصح متعلم عليها بالكحلي: <span class="keepText">'+esc(correctText)+'</span>';
  if(isRight)playCheer();
  var sol=q.querySelector('.sol');
  if(sol)sol.classList.add('open');
  var solBtn=q.querySelector('.solbtn');
  if(solBtn)solBtn.textContent='إخفاء الحل';
  if(!isRight){
    var qidx=q.id&&q.id.indexOf('qidx-')===0?+q.id.slice(5):null;
    if(qidx!=null&&curSubjectId)recordMistake(curSubjectId,curModelNum,qidx);
    var exBtn=document.createElement('button');
    exBtn.type='button';exBtn.className='ttsBtn';exBtn.style.marginTop='.55rem';
    exBtn.textContent='🤔 اشرح لي غلطت ليه';
    exBtn.onclick=function(){explainMistakeUI(q,btn,exBtn)};
    fb.appendChild(document.createElement('br'));
    fb.appendChild(exBtn);
  }
  score.done++;if(isRight)score.right++;
  markStudied();
  updateProgress();
}
function updateProgress(){
  srv.onProgress(score,curSubjectId,curModelNum);
  var pr=document.getElementById('progress');
  if(pr)pr.textContent='نتيجتك لحد دلوقتي: صح '+score.right+' من '+score.done+' (كل الأسئلة: '+score.total+')';
  updateShare();
  checkFinish();
}
var solWarned=false;
function toggleSol(btn){
  var q=btn.closest('.q');
  if(q&&!q.dataset.answered&&q.closest('.booklet')){
    // Solution stays locked until the student answers. First attempt is
    // the warning; repeating it counts as a cheating sign (even one
    // sign deducts points on the server).
    var fb=q.querySelector('.feedback');
    if(!solWarned){
      solWarned=true;
      if(fb){fb.className='feedback show no';fb.textContent='⚠️ تحذير: الحل مقفول لحد ما تجاوب بنفسك. محاولة فتح الحل قبل الإجابة علامة غش، ولو كررتها هيتخصم منك 25 نقطة حتى لو علامة واحدة بس.'}
    }else{
      solutionsOpened++;
      if(fb){fb.className='feedback show no';fb.textContent='⚠️ دي علامة غش اتسجلت عليك، وهيتخصم 25 نقطة من نقاطك لما تخلص النموذج. جاوب بنفسك الأول وبعدين الحل هيفتح.'}
    }
    return;
  }
  var sol=q?q.querySelector('.sol'):btn.nextElementSibling;
  if(!sol)return;
  var open=sol.classList.toggle('open');
  btn.textContent=open?'إخفاء الحل':'الحل';
}
//__GRADER_START__
function isProduction(id,qtext,answer){
  if(id==='art'&&answer&&answer.length>180)return true;
  return /التعبير (الإبداعي|الوظيفي)|اكتب فيما لا يقل|write (a|an) (paragraph|email|essay)|paragraph about/i.test(qtext||'');
}
var STOP={};
('في من الي علي ان انما هل هو هي هم هن نحن انا انت انتم كان كانت يكون تكون لماذا كيف متي اين اي هذا هذه هذان هاتان ذلك تلك الذي التي الذين اللاتي مع عن بعد قبل عند لدي بين خلال عبر ضد نحو اذا لو حيث عندما بينما لكن بل ثم او ام قد لقد يتم تم ذات نفس ما ماذا الحل المطلوب المقصود التالي الاتي السابق المذكور اعلاه ادناه يعني '+
'the a an is are was were be been being to of in on at for and or with by from as it its this that these those i you he she we they my your his her our their me him them us do does did have has had will would may might shall what why how when where which who whom whose there here than then so such into over under between through during before after above below up down out off again once only very just if but while').split(' ').forEach(function(w){STOP[w]=1});
var SYN={};
[['يزداد','يزيد','زياده','ازدياد','increase','rise'],
['ينقص','يقل','نقصان','انخفاض','decrease','reduce','fall','drop'],
['كبير','ضخم','واسع','big','large','huge'],
['صغير','ضئيل','small','tiny'],
['سريع','بسرعه','fast','quick','rapid'],
['بطي','ببطء','slow'],
['مهم','ضروري','اساسي','important','essential','necessary','main'],
['يستخدم','يستعمل','استخدام','استعمال','use','using','used'],
['يساعد','يعاون','مساعده','help','assist','support'],
['يحصل','ينال','يحقق','get','obtain','achieve'],
['يسبب','يودي','cause','lead'],
['هدف','غرض','purpose','goal','aim'],
['طريقه','وسيله','اسلوب','way','method','means'],
['مجموعه','group','set'],
['خطوات','مراحل','steps','stages'],
['مشكله','مساله','problem','issue'],
['يحمي','يحافظ','حمايه','protect','preserve','keep'],
['يمنع','يحظر','prevent','ban'],
['يسمح','يتيح','allow','permit','enable'],
['يجب','ينبغي','must','should','ought'],
['يمكن','يستطيع','يقدر','can','could','able'],
['جميع','كل','كافه','all','every','whole'],
['مختلف','متنوع','different','various'],
['متشابه','متماثل','similar','same','identical'],
['قوي','شديد','strong','powerful'],
['ضعيف','weak'],
['يبدا','بدايه','start','begin','beginning'],
['ينتهي','نهايه','end','finish','ending','infinity'],
['مكان','موضع','place','location','position'],
['وقت','زمن','فتره','time','period'],
['صوره','شكل','image','picture','form','shape'],
['يعمل','يشتغل','operate'],
['يصنع','ينتج','make','makes','making','made','produce','create'],
['يظهر','يبين','يوضح','show','display','explain'],
['يحتاج','يلزم','need','require'],
['يريد','يرغب','want','wish'],
['يعرف','know'],
['يفهم','يدرك','understand','comprehend'],
['سعيد','مسرور','happy','glad'],
['حزين','sad'],
['جميل','رايع','beautiful','nice'],
['جديد','حديث','new','modern'],
['قديم','عتيق','old','ancient'],
['صحيح','صواب','correct','right','true'],
['خطا','غلط','wrong','incorrect','false'],
['نعم','ايوه','yes'],
['لا','لم','لن','ليس','ليست','غير','دون','مش','مفيش','not','no','never','none','nor'],
['بسبب','because','since','due'],
['ايضا','كذلك','also','too'],
['حوالي','تقريبا','about','around','approximately','nearly'],
['كثير','عديد','many','much','lots'],
['قليل','few','little'],
['اول','الاول','اولا','first'],
['ثاني','الثاني','second'],
['ثالث','الثالث','third'],
['رابع','الرابع','fourth'],
['خامس','الخامس','fifth'],
['اخيرا','finally','last'],
['دائما','always'],
['احيانا','sometimes','often'],
['ياكل','eat'],['يشرب','drink'],
['يذهب','يروح','go','goes'],['ياتي','يجي','come'],
['يري','يشاهد','see','watch'],
['يقول','يتحدث','say','speak','talk'],
['يكتب','write'],['يقرا','read'],['يسمع','listen','hear'],
['يحب','like','love'],['يكره','hate'],
['يعيش','يسكن','live'],['يموت','die'],
['ينمو','يكبر','grow'],['يتحرك','move'],['يتوقف','يقف','stop'],
['يفتح','open'],['يغلق','يقفل','close','shut'],
['يبدل','يغير','change','replace'],
['يضيف','add'],['يحذف','يزيل','remove','delete'],
['يختار','choose','select'],['يجد','يعثر','find'],
['يعطي','يمنح','give'],['ياخذ','take'],
['يشتري','buy'],['يبيع','sell'],['يدفع','pay'],
['سعر','ثمن','price','cost'],['مال','نقود','فلوس','money'],
['طالب','تلميذ','student','pupil'],['معلم','مدرس','teacher'],
['مدرسه','school'],['كتاب','book'],['قلم','pen'],
['ماء','مياه','water'],['طعام','اكل','food'],
['بيت','منزل','house','home'],['مدينه','city'],['قريه','village'],
['دوله','بلد','country','state'],
['شمس','sun'],['قمر','moon'],['ارض','earth','land'],['سما','sky'],
['بحر','sea'],['نهر','river'],['جبل','mountain'],
['شجره','tree'],['زهره','ورده','flower'],
['حيوان','animal'],['نبات','plant'],
['انسان','بشر','human','person'],['طفل','ولد','child','boy'],
['رجل','man'],['امراه','woman'],
['يوم','day'],['ليل','night'],['صباح','morning'],['مسا','evening'],
['سنه','عام','year'],['شهر','month'],['اسبوع','week'],
['صحه','health'],['مرض','disease','illness'],
['قلب','heart'],['دم','blood'],['جسم','body'],
['طاقه','energy','power'],['كهربا','electricity'],['ضو','نور','light'],
['حراره','heat','temperature'],['سرعه','speed','velocity'],
['قوه','force','strength'],['حركه','motion','movement'],
['وزن','weight'],['كتله','mass'],['حجم','volume','size'],
['مساحه','area'],['طول','length'],['عرض','width'],['ارتفاع','height'],
['زاويه','angle'],['مثلث','triangle'],['دايره','circle'],
['مربع','تربيع','square'],['مكعب','تكعيب','cube'],
['خط','line'],['نقطه','point'],['عدد','رقم','number'],
['جمع','addition'],['طرح','subtraction'],['ضرب','multiplication'],['قسمه','division'],
['يساوي','equal','equals'],['اكبر','greater','bigger'],['اصغر','smaller','less'],
['جذر','sqrt','root'],
['حكومه','government'],['شعب','people'],['حرب','war'],['سلام','peace'],
['حريه','freedom'],['عداله','justice'],['تاريخ','history','date'],
['جغرافيا','geography'],['علم','science','knowledge'],
['لغه','language'],['كلمه','word'],['جمله','sentence'],
['سوال','question'],['جواب','اجابه','answer'],
['فكره','idea'],['راي','opinion'],['سبب','reason'],['نتيجه','result'],
['مثال','example'],['نوع','kind','type'],['جزء','part','portion'],
['جانب','side','aspect'],['مستوي','level'],['نسبه','ratio','percent'],
['معدل','rate'],['انتاج','production'],['استهلاك','consumption'],
['زراعه','agriculture','farming'],['صناعه','industry'],['تجاره','trade','commerce'],
['بييه','environment'],['تلوث','pollution'],['مناخ','climate'],['طقس','weather'],
['مطر','امطار','rain'],['رياح','wind'],
['خليه','cell'],['نواه','nucleus'],['جين','gene'],['وراثه','heredity','inheritance'],
['حفريه','fossil'],['صخر','صخور','rock','rocks'],['معدن','metal','mineral'],
['محلول','solution'],['حمض','acid'],['قاعده','base'],
['اكسجين','oxygen'],['هيدروجين','hydrogen'],['كربون','carbon'],
['الكترون','electron'],['بروتون','proton'],['نيوترون','neutron'],['ذره','atom'],
['تيار','current'],['جهد','voltage'],['مقاومه','resistance'],
['مغناطيس','magnet'],['عدسه','lens'],['مراه','mirror'],['صوت','sound','voice'],
['كمبيوتر','حاسوب','computer'],['برنامج','program','software'],['بيانات','data'],
['ملف','file'],['انترنت','internet'],['موقع','website','site'],
['الله','god'],['نبي','رسول','prophet','messenger'],
['صلاه','prayer'],['صيام','fasting'],['زكاه','zakat'],['حج','pilgrimage'],
['قران','quran'],['ايمان','faith','belief'],['ذنب','sin'],['توبه','repentance'],
['جنه','paradise','heaven'],['نار','fire','hell'],['روح','soul','spirit'],
['عمل','شغل','work','job'],['نجاح','success'],['فشل','failure'],
['اخلاق','morals','ethics'],['احترام','respect'],['تعاون','cooperation'],
['نظافه','cleanliness'],['نظيف','clean'],
['امان','سلامه','safety','security'],['خطر','danger','risk']
].forEach(function(g,i){g.forEach(function(w){SYN[w]='@'+i})});
var NUMWORDS={'صفر':0,'واحد':1,'واحده':1,'اثنان':2,'اثنين':2,'اتنين':2,'ثلاثه':3,'ثلاث':3,'اربعه':4,'اربع':4,'خمسه':5,'خمس':5,'سته':6,'ست':6,'سبعه':7,'سبع':7,'ثمانيه':8,'ثماني':8,'تسعه':9,'تسع':9,'عشره':10,'عشر':10,'عشرون':20,'عشرين':20,'ثلاثون':30,'ثلاثين':30,'اربعون':40,'اربعين':40,'خمسون':50,'خمسين':50,'ستون':60,'ستين':60,'سبعون':70,'سبعين':70,'ثمانون':80,'ثمانين':80,'تسعون':90,'تسعين':90,'مائه':100,'ميه':100,'الف':1000,'مليون':1000000,
'zero':0,'one':1,'two':2,'three':3,'four':4,'five':5,'six':6,'seven':7,'eight':8,'nine':9,'ten':10,'eleven':11,'twelve':12,'thirteen':13,'fourteen':14,'fifteen':15,'sixteen':16,'seventeen':17,'eighteen':18,'nineteen':19,'twenty':20,'thirty':30,'forty':40,'fifty':50,'sixty':60,'seventy':70,'eighty':80,'ninety':90,'hundred':100,'thousand':1000,'million':1000000};
var UNITS={};
[['length',1,'مم مليمتر مليمترات mm millimeter millimeters'],
['length',10,'سم سنتيمتر سنتيمترات cm centimeter centimeters'],
['length',100,'ديسيمتر dm'],
['length',1000,'متر امتار meter meters metre metres'],
['length',1000000,'كم كيلومتر كيلومترات km kilometer kilometers'],
['mass',0.001,'ملجم mg milligram milligrams'],
['mass',1,'جم جرام غرام جرامات g gram grams'],
['mass',1000,'كجم كيلوجرام كيلوغرام kg kilogram kilograms'],
['mass',1000000,'طن ton tonne tons'],
['volume',1,'مل مليلتر ml milliliter milliliters'],
['volume',1000,'لتر لترات ل liter liters litre litres'],
['time',1,'ثانيه ثواني s sec second seconds'],
['time',60,'دقيقه دقايق min minute minutes'],
['time',3600,'ساعه ساعات h hr hour hours'],
['time',86400,'يوم ايام day days'],
['time',604800,'اسبوع اسابيع week weeks'],
['time',2592000,'شهر شهور month months'],
['time',31536000,'سنه سنوات عام اعوام عاما year years'],
['temp',1,'درجه درجات degree degrees ميويه celsius'],
['electric',1,'امبير ampere amperes فولت volt volts وات watt watts اوم ohm ohms هرتز hz hertz جول joule joules نيوتن newton newtons'],
['electric',1000,'كيلووات kw kilowatt kilowatts'],
['currency',1,'جنيه جنيها جنيهات egp pound pounds دولار دولارات dollar dollars يورو euro euros'],
['percent',1,'بالمايه percent'],
['unit',1,'وحده وحدات unit units kwh']
].forEach(function(u){u[2].split(' ').forEach(function(w){UNITS[w]=[u[0],u[1]]})});
function normText(s){
  s=String(s==null?'':s).toLowerCase();
  s=s.replace(/[٠-٩]/g,function(c){return c.charCodeAt(0)-0x660});
  s=s.replace(/[۰-۹]/g,function(c){return c.charCodeAt(0)-0x6F0});
  s=s.replace(/²/g,' مربع ').replace(/³/g,' مكعب ')
     .replace(/[⁰¹⁴⁵⁶⁷⁸⁹]/g,function(c){return ' ^'+'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)+' '})
     .replace(/ˣ/g,' ^x ').replace(/⁻/g,'-')
     .replace(/[₀₁₂₃₄₅₆₇₈₉]/g,function(c){return '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)});
  s=s.replace(/½/g,' 1/2 ').replace(/¼/g,' 1/4 ').replace(/¾/g,' 3/4 ');
  s=s.replace(/π/g,' pi ').replace(/√/g,' sqrt ').replace(/θ/g,' theta ')
     .replace(/λ/g,' lambda ').replace(/α/g,' alpha ').replace(/β/g,' beta ')
     .replace(/∞/g,' infinity ').replace(/°/g,' degree ').replace(/٪/g,' % ')
     .replace(/×/g,' x ').replace(/[−–—]/g,'-')
     .replace(/[≤]/g,' <= ').replace(/[≥]/g,' >= ');
  s=s.replace(/٫/g,'.').replace(/٬/g,'');
  s=s.replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u2066-\u2069\u200E\u200F]/g,'');
  s=s.replace(/[أإآٱ]/g,'ا').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
     .replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ء/g,'');
  s=s.replace(/['’`]/g,'');
  return s;
}
function rawTokens(s){
  var m=normText(s).match(/-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?|[a-z]+|[\u0621-\u064A]+/g)||[];
  return m.map(function(t){return NUMWORDS.hasOwnProperty(t)?String(NUMWORDS[t]):t});
}
function isNumToken(t){return /^-?\d/.test(t)}
function parseNumToken(t){
  if(t.indexOf('/')>=0){var p=t.split('/');return parseFloat(p[0])/parseFloat(p[1])}
  return parseFloat(t);
}
function stemToken(t){
  if(isNumToken(t))return String(parseNumToken(t));
  if(SYN[t])return SYN[t];
  var s=t;
  if(/^[a-z]+$/.test(s)){
    if(s.length>4&&/ies$/.test(s))s=s.slice(0,-3)+'y';
    else if(s.length>6&&/ing$/.test(s))s=s.slice(0,-3);
    else if(s.length>5&&/ed$/.test(s))s=s.slice(0,-2);
    else if(s.length>4&&/es$/.test(s))s=s.slice(0,-2);
    else if(s.length>3&&/s$/.test(s)&&!/ss$/.test(s))s=s.slice(0,-1);
  }else{
    if(s.length>5&&/^(وال|فال|بال|كال)/.test(s))s=s.slice(3);
    else if(s.length>5&&/^لل/.test(s))s=s.slice(2);
    else if(s.length>=5&&/^ال/.test(s))s=s.slice(2);
    else if(s.length>=5&&/^و/.test(s))s=s.slice(1);
    var sufs=['ها','هم','هن','كم','كن','نا','ني','ات','ون','ين','ان','يه','ه','ي'];
    for(var i=0;i<sufs.length;i++){
      if(s.length-sufs[i].length>=3&&s.slice(-sufs[i].length)===sufs[i]){s=s.slice(0,-sufs[i].length);break}
    }
  }
  if(SYN[s])return SYN[s];
  return s;
}
function contentTokens(text,qSet,isExpected){
  var raw=rawTokens(text),out=[],seen={};
  for(var i=0;i<raw.length;i++){
    var t=raw[i];
    if(UNITS[t])continue;
    if((t==='مربع'||t==='مكعب')&&i>0&&UNITS[raw[i-1]])continue;
    if(STOP[t])continue;
    var st=stemToken(t);
    if(STOP[st]||UNITS[st])continue;
    if(/^[\u0621-\u064A]$/.test(st))continue;
    if(!seen[st]){seen[st]=1;out.push(st)}
  }
  if(qSet){
    var filtered=out.filter(function(t){return isNumToken(t)||!qSet[t]});
    return filtered.length?filtered:out;
  }
  return out;
}
function lev(a,b){
  var m=a.length,n=b.length,prev=[],cur=[],i,j;
  for(j=0;j<=n;j++)prev[j]=j;
  for(i=1;i<=m;i++){
    cur[0]=i;
    for(j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    var tmp=prev;prev=cur;cur=tmp;
  }
  return prev[n];
}
function lcsLen(a,b){
  var prev=[],cur=[],i,j;
  for(j=0;j<=b.length;j++)prev[j]=0;
  for(i=1;i<=a.length;i++){
    cur[0]=0;
    for(j=1;j<=b.length;j++)cur[j]=a[i-1]===b[j-1]?prev[j-1]+1:Math.max(prev[j],cur[j-1]);
    var tmp=prev;prev=cur;cur=tmp;
  }
  return prev[b.length];
}
function numbersClose(a,b){
  if(!isFinite(a)||!isFinite(b))return false;
  return Math.abs(a-b)<=Math.max(0.06,Math.abs(b)*0.015);
}
function tokenMatch(a,b){
  if(a===b)return true;
  if(isNumToken(a)&&isNumToken(b))return numbersClose(parseFloat(a),parseFloat(b));
  if(a.charAt(0)==='@'||b.charAt(0)==='@')return false;
  var mn=Math.min(a.length,b.length),mx=Math.max(a.length,b.length);
  if(mn>=3&&mn/mx>=0.65&&(a.indexOf(b)===0||b.indexOf(a)===0||
     a.slice(-mn)===b||b.slice(-mn)===a))return true;
  if(mx>=4&&Math.abs(a.length-b.length)<=2&&a.charAt(0)===b.charAt(0)&&
     (mx>=6||a.charAt(1)===b.charAt(1))&&lev(a,b)<=(mx>=9?2:1))return true;
  if(mn>=5&&/^[\u0621-\u064A]+$/.test(a)&&/^[\u0621-\u064A]+$/.test(b)&&lcsLen(a,b)>=mn-1)return true;
  return false;
}
function extractNumbers(text){
  return rawTokens(text).filter(isNumToken).map(parseNumToken);
}
function extractQuantities(text){
  var raw=rawTokens(text),out=[];
  for(var i=0;i<raw.length;i++){
    if(isNumToken(raw[i])&&i+1<raw.length&&UNITS[raw[i+1]]){
      var u=UNITS[raw[i+1]];
      out.push({value:parseNumToken(raw[i])*u[1],dim:u[0]});
    }
  }
  return out;
}
function gradeVariant(student,variant,qSet){
  var expT=contentTokens(variant,qSet,true);
  var stuT=contentTokens(student,qSet,false);
  if(!expT.length||!stuT.length)return{ok:false,score:0};
  var matchedExp=0,matchedStu=0,matchedDisc=0,i,j;
  for(i=0;i<expT.length;i++){for(j=0;j<stuT.length;j++)if(tokenMatch(expT[i],stuT[j])){
    matchedExp++;
    if(!isNumToken(expT[i])&&!/^[a-z]$/.test(expT[i]))matchedDisc++;
    break}}
  for(i=0;i<stuT.length;i++){for(j=0;j<expT.length;j++)if(tokenMatch(stuT[i],expT[j])){matchedStu++;break}}
  var cov=matchedExp/expT.length,prec=matchedStu/stuT.length;
  var score=cov*0.6+prec*0.4;
  var expNums=extractNumbers(variant),stuNums=extractNumbers(student);
  var expQ=extractQuantities(variant),stuQ=extractQuantities(student);
  var unitOk=false;
  if(expT.length<=10&&expQ.length&&stuQ.length){
    for(i=0;i<expQ.length;i++){
      var sameDim=stuQ.filter(function(q){return q.dim===expQ[i].dim});
      if(sameDim.length){
        if(sameDim.some(function(q){return numbersClose(q.value,expQ[i].value)}))unitOk=true;
        else return{ok:false,score:score*0.5};
      }else if(expT.length<=8&&stuT.length<=8){
        return{ok:false,score:score*0.5};
      }
    }
  }
  var percent=/[%٪]|بالمايه|percent/.test(normText(variant));
  function numMatched(e){
    return stuNums.some(function(sn){return numbersClose(sn,e)||(percent&&numbersClose(sn,e/100))});
  }
  if(expNums.length&&stuNums.length&&!unitOk){
    var numShare=expT.filter(isNumToken).length/expT.length;
    if(expT.length<=8&&expNums.length<=4&&numShare>=0.5&&!expNums.every(numMatched))
      return{ok:false,score:score*0.5};
    if(stuT.length<=3&&!expNums.some(numMatched))
      return{ok:false,score:score*0.5};
  }
  if(expNums.length&&!stuNums.length&&expT.length<=5&&
     expT.filter(isNumToken).length/expT.length>=0.34)
    return{ok:false,score:score*0.5};
  var neg=SYN['لا'];
  if(expT.length<=8&&(expT.indexOf(neg)>=0)!==(stuT.indexOf(neg)>=0))
    return{ok:false,score:score*0.5};
  var n=expT.length,ok=false;
  if(n===1)ok=matchedExp===1;
  else if(n===2)ok=matchedExp===2||(matchedExp===1&&prec>=0.99&&
    expT.some(function(t){return (isNumToken(t)||t.length>=4)&&stuT.some(function(s){return tokenMatch(t,s)})}));
  else if(n<=5)ok=cov>=0.6||(prec>=0.85&&matchedExp>=2&&cov>=0.4);
  else if(n<=12)ok=cov>=0.5||(prec>=0.8&&matchedExp>=3&&matchedDisc>=2&&cov>=0.3)||(prec>=0.99&&matchedExp>=2&&matchedDisc>=2&&cov>=0.2);
  else if(n<=30)ok=cov>=0.4||(prec>=0.65&&matchedExp>=4&&matchedDisc>=3&&cov>=0.18);
  else ok=cov>=0.3||(prec>=0.55&&matchedExp>=5&&matchedDisc>=3&&cov>=0.08);
  if(!ok&&prec>=0.85&&matchedExp>=3&&(matchedDisc>=2||cov>=0.3))ok=true;
  var mathLike=expT.filter(function(t){return isNumToken(t)||/^[a-z]$/.test(t)}).length/expT.length>=0.45;
  if(mathLike){
    var stuExpr=normText(student).replace(/\s+/g,'');
    var expExpr=normText(variant).replace(/\s+/g,'');
    var exprOk=student.indexOf('=')>=0&&stuExpr.length>=3&&
      (expExpr.indexOf(stuExpr)>=0||stuExpr.indexOf(expExpr)>=0);
    ok=exprOk||(cov>=0.6&&prec>=0.6)||(cov>=0.45&&prec>=0.85&&matchedDisc>=3);
  }
  if(unitOk&&expT.every(function(t){return isNumToken(t)||
      stuT.some(function(s){return tokenMatch(t,s)})}))ok=true;
  if(expNums.length&&stuNums.length&&stuT.length<=3){
    var lastExp=expNums[expNums.length-1];
    var hitsFinal=stuNums.some(function(sn){return numbersClose(sn,lastExp)||
      (percent&&numbersClose(sn,lastExp/100))});
    var allKnown=stuNums.every(function(sn){return expNums.some(function(e){
      return numbersClose(sn,e)||(percent&&numbersClose(sn,e/100))})});
    if(hitsFinal&&allKnown)ok=true;
  }
  return{ok:ok,score:score};
}
function expectedVariants(expected,qSet){
  var list=[],seen={};
  function push(v){
    v=String(v||'').trim();
    if(v&&!seen[v]){seen[v]=1;list.push(v)}
  }
  push(expected);
  var noParen=expected.replace(/\([^)]*\)/g,' ').replace(/\[[^\]]*\]/g,' ');
  if(rawTokens(noParen).length)push(noParen);
  var markers=['مثال:','مثال ','الدليل','قال تعالى','قال رسول','رواه ','يراعى عند التصحيح','يُراعى عند التصحيح','Example:','For example'];
  var cut=-1;
  markers.forEach(function(mk){
    var idx=expected.indexOf(mk);
    if(idx>20&&(cut<0||idx<cut))cut=idx;
  });
  if(cut>0){
    push(expected.slice(0,cut));
    push(expected.slice(0,cut).replace(/\([^)]*\)/g,' ').replace(/\[[^\]]*\]/g,' '));
  }
  var lines=expected.split(/\n+/).map(function(l){return l.trim()}).filter(Boolean);
  if(lines.length>1){
    var first=rawTokens(lines[0]).length,last=rawTokens(lines[lines.length-1]).length;
    if(first>=3&&first<=25)push(lines[0]);
    if(last>=1&&last<=12)push(lines[lines.length-1]);
  }
  if((expected.match(/=/g)||[]).length===1){
    var afterEq=expected.split('=')[1];
    if(afterEq&&rawTokens(afterEq).length<=10)push(afterEq);
  }
  if(rawTokens(expected).length<=16){
    expected.split(/\s+أو\s+|\s+or\s+/i).forEach(function(part){
      if(rawTokens(part).length)push(part);
    });
  }
  var colon=expected.indexOf(':');
  if(colon>0){
    var head=expected.slice(0,colon);
    var headTokens=contentTokens(head,null,true);
    if(headTokens.length>=2&&headTokens.length<=6&&
       !(qSet&&headTokens.every(function(t){return qSet[t]})))push(head);
  }
  return list;
}
function gradeWritten(student,expected,question){
  var qTokens=contentTokens(question||'',null,true);
  var qSet=null;
  if(qTokens.length&&qTokens.length<=60){
    qSet={};
    qTokens.forEach(function(t){qSet[t]=1});
  }
  var best={ok:false,score:0};
  expectedVariants(expected,qSet).forEach(function(v){
    var r=gradeVariant(student,v,qSet);
    if(r.ok&&!best.ok)best=r;
    else if(r.ok===best.ok&&r.score>best.score)best=r;
  });
  return best;
}
function ansKey(ev,ta){
  if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){
    ev.preventDefault();
    var btn=ta.closest('.q').querySelector('.checkbtn');
    if(btn)checkWritten(btn);
  }
}
function checkWritten(btn){
  var q=btn.closest('.q');
  if(!q||q.dataset.done)return;
  q.dataset.answered='1';
  var ta=q.querySelector('.ansinput');
  var fb=q.querySelector('.feedback');
  var val=ta?ta.value.trim():'';
  if(!val){
    fb.className='feedback show no';
    fb.textContent='اكتب إجابتك الأول، وبعدين دوس «تأكيد الإجابة».';
    if(ta)ta.focus();
    return;
  }
  var ansbox=q.querySelector('.ansbox');
  var production=ansbox&&ansbox.dataset.production==='1';
  var isRight=false,msg='';
  if(production){
    if(val.split(/\s+/).filter(Boolean).length<8){
      fb.className='feedback show no';
      fb.textContent='اكتب إجابة أوضح شوية، ٨ كلمات على الأقل، وبعدين أكّد.';
      if(ta)ta.focus();
      return;
    }
    isRight=true;
    msg='✓ تمام، دي إجابة مفتوحة مفيهاش حل واحد صح. قارن إجابتك بالحل النموذجي اللي تحت.';
  }else{
    var sol=q.querySelector('.sol');
    var expected=sol?sol.textContent.replace(/^\s*الحل:\s*/,''):'';
    var qtext=q.querySelector('.qtext');
    isRight=gradeWritten(val,expected,qtext?qtext.textContent:'').ok;
    msg=isRight?'✓ إجابة صح، أحسنت! إجابتك قريبة من الحل الصح وتتحسب صح.'
               :'✗ إجابة غلط أو مش قريبة كفاية من الصح. الحل الصح ظاهر تحت، راجعه كويس.';
  }
  q.dataset.done='1';
  q.classList.add(isRight?'done-ok':'done-no');
  if(!isRight&&q.id&&q.id.indexOf('qidx-')===0&&curSubjectId){
    recordMistake(curSubjectId,curModelNum,+q.id.slice(5));
  }
  markStudied();
  if(ta)ta.disabled=true;
  btn.disabled=true;
  btn.textContent='اتأكدت ✓';
  fb.className='feedback show '+(isRight?'ok':'no');
  fb.textContent=msg;
  if(isRight)playCheer();
  var solEl=q.querySelector('.sol');
  if(solEl)solEl.classList.add('open');
  var solBtn=q.querySelector('.solbtn');
  if(solBtn)solBtn.textContent='إخفاء الحل';
  score.done++;if(isRight)score.right++;
  updateProgress();
}
//__GRADER_END__
function renderDev(){
  syncBottomTab('');
  view.innerHTML='<div class="dev"><div class="avatar">؟</div>'
   +'<h1>مجهول</h1><p class="sub">مطوّر ويب متكامل (Full-Stack Developer) من مصر.<br>هو اللي عمل منصة «طريق النجاح» دي.</p>'
   +'<div class="devBrand">'+logoSVG('logoSm')+'<span>طريق النجاح — الصف الثالث الإعدادي</span></div>'
   +'<div class="wa">واتساب: مجهول</div>'
   +'<div class="heroBtns devShare"><button type="button" class="waBtn" onclick="sharePlatformWA()">💬 شارك المنصة واتساب</button></div></div>';
}

function answerKeyOpened(el){
  if(el.open&&score.done<score.total){
    solutionsOpened++;
    var fb=document.getElementById('progress');
    if(fb)fb.textContent='⚠️ فتحت قاموس الإجابات قبل ما تخلص، دي علامة غش اتسجلت وهيتخصم 25 نقطة.';
  }
}
function translateWordUI(word,outEl){
  word=String(word||'').trim();
  if(!word)return;
  var pop=document.getElementById('translatePop');
  if(!pop){
    pop=document.createElement('div');
    pop.id='translatePop';
    pop.setAttribute('role','dialog');
    pop.setAttribute('aria-label','ترجمة الكلمة');
    document.body.appendChild(pop);
  }
  pop.innerHTML='<button type="button" class="tpClose" aria-label="اقفل الترجمة" onclick="document.getElementById(\'translatePop\').hidden=true">✕</button>'
    +'<b dir="ltr">'+esc(word)+'</b><p>بنترجم...</p>';
  pop.hidden=false;
  if(srv.translateWord){
    srv.translateWord(word).then(function(text){
      pop.innerHTML='<button type="button" class="tpClose" aria-label="اقفل الترجمة" onclick="document.getElementById(\'translatePop\').hidden=true">✕</button>'
        +'<b dir="ltr">'+esc(word)+'</b><p>'+esc(text||'معرفناش نترجم الكلمة دي دلوقتي، جرّب تاني.')+'</p>';
      if(outEl)outEl.innerHTML='<div class="starItem"><div class="starGo" style="cursor:default"><b dir="ltr">'+esc(word)+'</b><br>'+esc(text||'معرفناش نترجم الكلمة دي دلوقتي.')+'</div></div>';
    });
  }
}
function translateTyped(){
  var input=document.getElementById('translateInput');
  var out=document.getElementById('translateOut');
  if(input)translateWordUI(input.value,out);
}
document.addEventListener('copy',function(e){
  if(e.target.closest&&e.target.closest('.qtext,.opts,.booklet'))e.preventDefault();
});
document.addEventListener('cut',function(e){
  if(e.target.closest&&e.target.closest('.qtext,.opts,.booklet'))e.preventDefault();
});
document.addEventListener('paste',function(e){
  if(e.target.classList&&e.target.classList.contains('ansinput')){
    e.preventDefault();
    var q=e.target.closest('.q');
    var fb=q?q.querySelector('.feedback'):null;
    if(fb){fb.className='feedback show no';fb.textContent='⚠️ اللصق مقفول هنا، اكتب إجابتك بنفسك.'}
  }
});
document.addEventListener('contextmenu',function(e){
  if(e.target.closest&&e.target.closest('.qtext,.opts'))e.preventDefault();
});
document.addEventListener('dblclick',function(){
  try{
    var sel=String(window.getSelection?window.getSelection().toString():'').trim();
    if(sel&&sel.length<=40&&/[A-Za-z]/.test(sel))translateWordUI(sel);
  }catch(e){}
});

  // Expose handlers used by inline onclick attributes.
  const w = window;
  w.showTab = showTab;
  w.showBottomTab = showBottomTab;
  w.syncBottomTab = syncBottomTab;
  w.openPanel = openPanel;
  w.closePanel = closePanel;
  w.filterTabs = filterTabs;
  w.platformSearch = platformSearch;
  w.clearPlatformSearch = clearPlatformSearch;
  w.focusSearch = focusSearch;
  w.sharePlatformWA = sharePlatformWA;
  w.copyShareMsg = copyShareMsg;
  w.toggleTheme = toggleTheme;
  w.cycleFont = cycleFont;
  w.toggleAutoRead = toggleAutoRead;
  w.translateTyped = translateTyped;
  w.renderDictionary = renderDictionary;
  w.renderMistakes = renderMistakes;
  w.showSimilar = showSimilar;
  w.removeMistake = removeMistake;
  w.dictWord = dictWord;
  w.dictTranslate = dictTranslate;
  w.answerKeyOpened = answerKeyOpened;
  w.downloadAnswerKey = downloadAnswerKey;
  w.copyResult = copyResult;
  w.toggleSound = toggleSound;
  w.toggleFocus = toggleFocus;
  w.renderHome = renderHome;
  w.renderSubject = renderSubject;
  w.renderModel = renderModel;
  w.chooseOpt = chooseOpt;
  w.toggleSol = toggleSol;
  w.checkWritten = checkWritten;
  w.ansKey = ansKey;
  w.toggleStar = toggleStar;
  w.removeStar = removeStar;
  w.goStarred = goStarred;
  w.chooseChallenge = chooseChallenge;
  w.speakQ = speakQ;
  w.downloadModel = downloadModel;
  w.downloadCert = downloadCert;
  w.recordResult = recordResult;
  w.loginForModel = loginForModel;
  w.loginForProgress = loginForProgress;
  w.renderRepeated = renderRepeated;
  w.renderQuick = renderQuick;
  w.renderVideos = renderVideos;
  w.renderAssistant = renderAssistant;
  w.askAssistant = askAssistant;
  w.installApp = installApp;
  w.setReminder = setReminder;
  w.calcGrades = calcGrades;
  w.startGame = startGame;
  w.answerGame = answerGame;
  w.nextGameQ = nextGameQ;
  w.stopGame = stopGame;
  w.toggleTimer = toggleTimer;
  w.startHundred = startHundred;
  w.answerHundred = answerHundred;
  w.nextHundred = nextHundred;
  w.renderVoice = renderVoice;
  w.startVoice = startVoice;
  w.voicePick = voicePick;
  w.voiceSpeakQ = voiceSpeakQ;
  w.voiceSpeakSol = voiceSpeakSol;
  w.voiceNext = voiceNext;
  w.srvHomeHTML = srv.homeHTML;
  w.srvRefreshBoard = srv.refreshBoard;
  w.srvAskAI = srv.askAI;
  srv.bindLegacy({ setMyResults: function(rows){ leaders = rows; refreshLeaders(); },
    getLeaders: function(){ return leaders; },
    refreshLeaders: refreshLeaders,
    esc: esc, ord: ord, DATA: DATA, SUMMARIES: SUMMARIES,
    renderHome: renderHome, renderModel: renderModel, renderSubject: renderSubject,
    refreshProgressMarks: refreshProgressMarks, refreshResume: refreshResume, refreshVisitors: refreshVisitors, refreshStudentHome: refreshStudentHome, autoReadOn: function(){return autoRead}, integrity: function(){return {durationSec:modelStartedAt?Math.floor((Date.now()-modelStartedAt)/1000):0,solutionsOpened:solutionsOpened}},
    getState: function(){
      return {starred:starred,mistakes:mistakes,sound:soundOn,reminder:reminderTime,theme:themeDark?'dark':'light',font:fontScale,autoRead:autoRead};
    },
    applyState: function(state){
      if(state.starred&&typeof state.starred==='object'){
        starred=state.starred;
        try{localStorage.setItem('srvStarred',JSON.stringify(starred))}catch(e){}
        refreshStarred();
      }
      if(typeof state.sound==='boolean'){
        soundOn=state.sound;
        try{localStorage.setItem('srvSound',soundOn?'1':'0')}catch(e){}
      }
      if(state.mistakes&&state.mistakes.length){
        var seen={};
        mistakes.concat(state.mistakes).forEach(function(m){
          var k=m.subjectId+'|'+m.model+'|'+m.idx;
          if(!seen[k]){seen[k]=m}
        });
        mistakes=Object.keys(seen).map(function(k){return seen[k]})
          .sort(function(a,b){return (b.at||0)-(a.at||0)}).slice(0,200);
        try{localStorage.setItem('srvMistakes',JSON.stringify(mistakes))}catch(e){}
      }
      if(state.theme){themeDark=state.theme==='dark'}
      if(state.font){fontScale=+state.font||100}
      if(typeof state.autoRead==='boolean'){autoRead=state.autoRead}
      applyDisplaySettings();
      try{
        localStorage.setItem('srvTheme',themeDark?'dark':'light');
        localStorage.setItem('srvFont',String(fontScale));
        localStorage.setItem('srvAutoRead',autoRead?'1':'0');
      }catch(e){}
      if(state.reminder){
        reminderTime=state.reminder;
        try{localStorage.setItem('srvReminder',reminderTime)}catch(e){}
        var ri=document.getElementById('remindTime');
        if(ri)ri.value=reminderTime;
      }
    } });
  applyDisplaySettings();
  renderHome();
  iconizeUI(document.body);
  startIconizer();
  srv.afterRender();


}
