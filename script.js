'use strict';
// ===== 設定（あとから変更しやすいようにここにまとめる）=====
const CONFIG = {
  maxDan: 9,
  soundStyle: 'wink',                // 'pico'（ピコーン・ゲーム風）か 'wink'（やわらかいウィンク風）
  quickSec: 3,                       // この秒数以内に正解したら「ぱっと出た」
  feedbackMs: 700
};
const ORDER_LABEL = {up:'のぼり', down:'くだり', random:'ランダム'};
const READ = {
1:'いんいちがいち,いんにがに,いんさんがさん,いんしがし,いんごがご,いんろくがろく,いんしちがしち,いんはちがはち,いんくがく',
2:'にいちがに,ににんがし,にさんがろく,にしがはち,にごじゅう,にろくじゅうに,にしちじゅうし,にはちじゅうろく,にくじゅうはち',
3:'さんいちがさん,さんにがろく,さざんがく,さんしじゅうに,さんごじゅうご,さぶろくじゅうはち,さんしちにじゅういち,さんぱにじゅうし,さんくにじゅうしち',
4:'しいちがし,しにがはち,しさんじゅうに,ししじゅうろく,しごにじゅう,しろくにじゅうし,ししちにじゅうはち,しはさんじゅうに,しくさんじゅうろく',
5:'ごいちがご,ごにじゅう,ごさんじゅうご,ごしにじゅう,ごごにじゅうご,ごろくさんじゅう,ごしちさんじゅうご,ごはしじゅう,ごくしじゅうご',
6:'ろくいちがろく,ろくにじゅうに,ろくさんじゅうはち,ろくしにじゅうし,ろくごさんじゅう,ろくろくさんじゅうろく,ろくしちしじゅうに,ろくはしじゅうはち,ろっくごじゅうし',
7:'しちいちがしち,しちにじゅうし,しちさんにじゅういち,しちしにじゅうはち,しちごさんじゅうご,しちろくしじゅうに,しちしちしじゅうく,しちはごじゅうろく,しちくろくじゅうさん',
8:'はちいちがはち,はちにじゅうろく,はちさんにじゅうし,はちしさんじゅうに,はちごしじゅう,はちろくしじゅうはち,はちしちごじゅうろく,はっぱろくじゅうし,はちくしちじゅうに',
9:'くいちがく,くにじゅうはち,くさんにじゅうしち,くしさんじゅうろく,くごしじゅうご,くろくごじゅうし,くしちろくじゅうさん,くはしちじゅうに,くくはちじゅういち'
};
const STORE_KEY = 'kuku_results_v1';
const SET_KEY = 'kuku_settings_v1';
const WEAK_KEY = 'kuku_weak_v1';
const DAYS_KEY = 'kuku_days_v1';
const RECITE_KEY = 'kuku_recite_v1';

const $ = id => document.getElementById(id);
const state = {dan:1, order:'up', mode:'practice', qs:[], idx:0, input:'', correct:0, startTime:0, timerId:null, locked:false, qStart:0, log:[]};

// ===== にがて問題の記録（ふくしゅう用）=====
// 1問ごとに { lv:れべる(0〜5), miss:まちがい回数, slow:おそかった回数, due:つぎに出す日 } を保存する
const REVIEW_DAYS = [0, 1, 3, 7, 14, 30];   // れべるごとの「つぎに出すまでの日数」
const REVIEW_MAX = 10;                        // 1回のふくしゅうの最大問題数
function loadWeak(){ try { return JSON.parse(localStorage.getItem(WEAK_KEY) || '{}'); } catch(e){ return {}; } }
function saveWeak(w){ try { localStorage.setItem(WEAK_KEY, JSON.stringify(w)); } catch(e){} }
function dayPlus(n){ const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); }
function recordAnswer(a, b, ok, sec){
  const w = loadWeak(), k = a + 'x' + b, r = w[k] || {lv:0, miss:0, ok:0, slow:0};
  if(!ok){ r.lv = 0; r.miss++; }
  else {
    r.ok++;
    if(sec <= CONFIG.quickSec) r.lv = Math.min(5, r.lv + 1);   // ぱっと正解 → れべるアップ
    else { r.slow++; r.lv = Math.min(r.lv, 2); }               // 正解でもおそい → れべるは上げない
  }
  r.due = dayPlus(REVIEW_DAYS[r.lv]); w[k] = r; saveWeak(w);
}
function dueList(){
  const w = loadWeak(), t = new Date().toLocaleDateString('sv-SE');
  return Object.entries(w).filter(([k,r]) => r.due <= t).sort((x,y) => x[1].lv - y[1].lv || y[1].miss - x[1].miss);
}
function dueListAll(){   // にがて一覧：まだ「ぱっと」答えられていない問題
  return Object.entries(loadWeak()).filter(([k,r]) => r.lv <= 2 && (r.miss > 0 || r.slow > 0)).sort((x,y) => x[1].lv - y[1].lv || y[1].miss - x[1].miss);
}
function pickReview(){
  const qs = dueList().slice(0, REVIEW_MAX).map(([k]) => { const [a,b] = k.split('x').map(Number); return {a, b, ans:a*b}; });
  for(let i=qs.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [qs[i],qs[j]] = [qs[j],qs[i]]; }
  return qs;
}

// ===== せってい・こうか =====
const settings = Object.assign({sound:true, auto:false}, (() => { try { return JSON.parse(localStorage.getItem(SET_KEY) || '{}'); } catch(e){ return {}; } })());
function saveSettings(){ try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch(e){} }
let actx = null;
function tone(f, t0, d, type='sine', vol=.15, f2){
  if(!settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if(actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain(), lp = actx.createBiquadFilter(), t = actx.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if(f2) o.frequency.exponentialRampToValueAtTime(f2, t + d*.8);   // f2があると、音がすーっと上がる/下がる
    lp.type = 'lowpass'; lp.frequency.value = 5200;                  // キンキンしないように高い成分を少しカット
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t+.01); g.gain.exponentialRampToValueAtTime(.001, t+d);
    o.connect(lp); lp.connect(g); g.connect(actx.destination); o.start(t); o.stop(t+d+.05);
  } catch(e){}
}
// tone(高さHz, 開始秒, 長さ秒, 波形, 音量, 終わりの高さHz)
const SOUNDS = {
  pico: {   // ピコーン：短い「ピ」→ 高い「コーン」→ きらっ
    good(){ tone(1319,0,.07,'square',.06); tone(1976,.075,.32,'square',.06); tone(3136,.2,.14,'triangle',.05); },
    bad(){ tone(520,0,.28,'triangle',.1,260); },
    pass(){ [1047,1319,1568,2093,2637].forEach((f,i) => tone(f, i*.075, .09, 'square', .055)); tone(2093,.42,.35,'triangle',.07); tone(3136,.42,.35,'square',.045); }
  },
  wink: {   // ウィンク：すっと上がる「ぴょっ」＋きらっ
    good(){ tone(700,0,.14,'triangle',.12,1500); tone(2349,.14,.2,'sine',.09); },
    bad(){ tone(600,0,.3,'triangle',.1,300); },
    pass(){ [1319,1568,1976,2637].forEach((f,i) => tone(f, i*.09, .14, 'triangle', .1, f*1.25)); tone(3136,.4,.3,'sine',.08); }
  }
};
const snd = () => SOUNDS[CONFIG.soundStyle] || SOUNDS.pico;
function burst(n=16, cx, cy){
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if(cx === undefined){ const r = $('answer').getBoundingClientRect(); cx = r.left + r.width/2; cy = r.top + r.height/2; }
  for(let i=0;i<n;i++){
    const p = document.createElement('i'), a = Math.random()*Math.PI*2, d = 60 + Math.random()*110;
    p.className = 'petal';
    p.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a)*d}px;--dy:${Math.sin(a)*d-30}px;--rot:${Math.random()*360}deg;background:${['#ff8fb8','#ffc2d9','#c9b6f2','#e3d9fb'][i%4]}`;
    document.body.appendChild(p); setTimeout(() => p.remove(), 900);
  }
}
function animAnswer(cls){ const a = $('answer'); a.classList.remove('pop','shake'); void a.offsetWidth; a.classList.add(cls); }
const fx = {
  good(){ snd().good(); burst(); animAnswer('pop'); },
  bad(){ snd().bad(); animAnswer('shake'); }
};
function refreshOpts(){
  $('optSound').textContent = 'おと：' + (settings.sound ? 'ON' : 'OFF');
  $('optAuto').textContent = 'じどう こたえあわせ：' + (settings.auto ? 'ON' : 'OFF');
}

function passSet(){ const s = new Set(); loadResults().forEach(r => { if(r.pass) s.add(r.dan + ':' + r.order); }); return s; }
function show(id){
  ['home','quiz','recite','stamps','result'].forEach(s => $(s).classList.toggle('hidden', s !== id));
  if(id === 'home') refreshHome();
}

function buildHome(){
  const d = $('dans');
  for(let i=1;i<=CONFIG.maxDan;i++){
    const b = document.createElement('button'); b.innerHTML = `<span>${i}のだん</span><span class="dots" id="dots${i}"></span>`; b.dataset.dan = i;
    b.onclick = () => { state.dan = i; refreshHome(); }; d.appendChild(b);
  }
  const o = $('orders');
  Object.keys(ORDER_LABEL).forEach(k => {
    const b = document.createElement('button'); b.textContent = ORDER_LABEL[k]; b.dataset.order = k;
    b.onclick = () => { state.order = k; refreshHome(); }; o.appendChild(b);
  });
  document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => start(b.dataset.start));
  refreshHome();
}
function refreshHome(){
  const bc = $('reviewCount'); if(bc){ const n = dueList().length; bc.textContent = n ? Math.min(n, REVIEW_MAX) + 'もん' : ''; }
  const ps = passSet();
  for(let i=1;i<=CONFIG.maxDan;i++){ const el = $('dots'+i); if(el) el.innerHTML = ['up','down','random'].map(o => `<i class="d${ps.has(i+':'+o)?' on':''}"></i>`).join(''); }
  document.querySelectorAll('[data-dan]').forEach(b => b.classList.toggle('on', +b.dataset.dan === state.dan));
  document.querySelectorAll('[data-order]').forEach(b => b.classList.toggle('on', b.dataset.order === state.order));
}

function makeQuestions(dan, order){
  const mult = [1,2,3,4,5,6,7,8,9];
  if(order === 'down') mult.reverse();
  if(order === 'random'){
    do { for(let i=mult.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [mult[i],mult[j]]=[mult[j],mult[i]]; } }
    while(mult.every((v,i)=>v===i+1)); // 上りと同じ並びにならないように
  }
  return mult.map(m => ({a:dan, b:m, ans:dan*m}));
}

function start(mode){
  Object.assign(state, {mode, qs:makeQuestions(state.dan, state.order), idx:0, input:'', correct:0, locked:false, log:[]});
  if(mode === 'recite') return startRecite();
  if(mode === 'review'){
    state.qs = pickReview();
    if(!state.qs.length){
      $('picker').classList.add('hidden'); $('resultTitle').textContent = 'ふくしゅうは ないよ！';
      $('resultBody').innerHTML = 'きょうは ぜんぶ おわってるよ。<br>えらい！ ♪'; show('result'); return;
    }
    state.first = state.qs.length;
  }
  $('info').textContent = mode === 'review' ? 'ふくしゅう' : `${state.dan}のだん ${ORDER_LABEL[state.order]} ${mode==='test'?'テスト':'れんしゅう'}`;
  show('quiz'); buildPad(); clearInterval(state.timerId);
  state.startTime = Date.now();
  if(mode === 'test'){
    const tick = () => { $('timer').textContent = '⏱ ' + Math.floor((Date.now()-state.startTime)/1000); };
    tick(); state.timerId = setInterval(tick, 500);
  } else { $('timer').textContent = ''; }
  render();
}

function buildPad(){
  const p = $('pad'); p.innerHTML = '';
  [7,8,9,4,5,6,1,2,3,'けす',0,'OK'].forEach(k => {
    const b = document.createElement('button'); b.textContent = k;
    if(k==='OK') b.className='ok';
    b.onclick = () => press(k); p.appendChild(b);
  });
}

function render(){
  state.qStart = Date.now();
  const q = state.qs[state.idx];
  $('question').textContent = `${q.a} × ${q.b}`;
  $('answer').innerHTML = state.input || '&nbsp;';
  $('progress').textContent = state.qs.map((_,i)=> i<state.idx?'●':(i===state.idx?'◎':'○')).join('');
  $('feedback').textContent = ''; $('feedback').className = '';
}

function press(k){
  if(state.locked) return;
  if(k==='けす'){ state.input = state.input.slice(0,-1); }
  else if(k==='OK'){ if(state.input!=='') submit(); return; }
  else if(state.input.length < 2){ state.input += k; }
  $('answer').innerHTML = state.input || '&nbsp;';
  if(settings.auto && k !== 'けす' && state.input.length === String(state.qs[state.idx].ans).length) submit();
}

function submit(){
  const q = state.qs[state.idx];
  const ok = +state.input === q.ans;
  recordAnswer(q.a, q.b, ok, (Date.now() - state.qStart) / 1000);
  if(state.mode === 'review' && !ok && (q.retry || 0) < 2) state.qs.splice(Math.min(state.idx + 4, state.qs.length), 0, {...q, retry:(q.retry || 0) + 1});  // まちがいは数問あとにもう一度
  if(ok) state.correct++;
  state.log.push({b:q.b, ok, sec:Math.round((Date.now()-state.qStart)/100)/10});
  state.locked = true; markDay();
  const fb = $('feedback');
  if(state.mode !== 'test'){
    fb.textContent = ok ? '〇 せいかい！' : `× こたえは ${q.ans}`;
    fb.className = ok ? 'ok' : 'ng';
    ok ? fx.good() : fx.bad();
  }
  setTimeout(() => {
    state.idx++; state.input = ''; state.locked = false;
    if(state.idx >= state.qs.length) finish(false); else render();
  }, state.mode !== 'test' ? (ok ? CONFIG.feedbackMs : 1500) : 150);
}

function finish(){
  clearInterval(state.timerId); $('picker').classList.add('hidden');
  const sec = Math.round((Date.now()-state.startTime)/100)/10;
  const total = state.qs.length;
  const label = `${state.dan}のだん ${ORDER_LABEL[state.order]}`;
  let title, body;
  if(state.mode === 'test'){
    const pass = state.correct === total;
    const quick = state.log.filter(l => l.ok && l.sec <= CONFIG.quickSec).length;
    const prevBest = bestTime(state.dan, state.order);
    const firstPass = pass && !loadResults().some(r => r.dan===state.dan && r.order===state.order && r.pass);
    title = pass ? '🎉 ごうかく！' : 'おしい！';
    body = `${label} テスト<br>${state.correct} / ${total} もん せいかい<br>タイム：${sec} びょう<br>ぱっと でた：${quick} / ${total} もん` +
      (pass ? ((prevBest === null || sec < prevBest) ? '<br>🌟 ベストタイム こうしん！' : '') : '<br>もういちど ちょうせんしよう♪');
    saveResult({date:new Date().toISOString(), day:new Date().toLocaleDateString('sv-SE'), dan:state.dan, order:state.order, correct:state.correct, total, sec, pass, log:state.log, stamp:'flower:pink'});
    if(pass){ burst(32, innerWidth/2, 140); snd().pass(); }
    if(firstPass){ pv.shape = 'flower'; pv.color = 'pink'; pvRender(); $('picker').classList.remove('hidden'); }
  } else {
    title = state.mode === 'review' ? '✨ ふくしゅう おわり！' : '✨ おつかれさま！';
    body = `${label}<br>${state.correct} / ${total} もん せいかい<br>タイム：${sec} びょう`;
    if(state.mode === 'review'){ body = `${state.first} もんの ふくしゅう クリア！<br>タイム：${sec} びょう`; burst(24, innerWidth/2, 140); }
  }
  $('resultTitle').textContent = title; $('resultBody').innerHTML = body;
  show('result');
}

function loadResults(){ try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch(e){ return []; } }
function bestTime(dan, order){
  const t = loadResults().filter(r => r.dan===dan && r.order===order && r.pass).map(r => r.sec);
  return t.length ? Math.min(...t) : null;
}

// ===== よみあげ（一覧で音読）=====
const rs = {mode:0, order:'up', hl:-1, open:new Set(), rows:[], session:0};
const today = () => new Date().toLocaleDateString('sv-SE');
function markDay(){ try { const l = JSON.parse(localStorage.getItem(DAYS_KEY) || '[]'); const d = today(); if(!l.includes(d)){ l.push(d); localStorage.setItem(DAYS_KEY, JSON.stringify(l)); } } catch(e){} }
function activeDays(){
  const set = new Set();
  try { JSON.parse(localStorage.getItem(DAYS_KEY) || '[]').forEach(d => set.add(d)); } catch(e){}
  loadResults().forEach(r => set.add(r.day || r.date.slice(0,10)));
  return set;
}
function reciteCounts(){ try { return JSON.parse(localStorage.getItem(RECITE_KEY) || '{}'); } catch(e){ return {}; } }
function startRecite(){ rs.order = state.order; rs.mode = 0; rs.session = 0; shuffleRows(); show('recite'); }
function shuffleRows(){ rs.rows = makeQuestions(state.dan, rs.order).map(q => q.b); rs.open.clear(); rs.hl = -1; rrender(); }
function rrender(){
  const a = state.dan;
  $('rinfo').textContent = `${a}のだん よみあげ`;
  document.querySelectorAll('[data-rorder]').forEach(b => b.classList.toggle('on', b.dataset.rorder === rs.order));
  document.querySelectorAll('[data-rmode]').forEach(b => b.classList.toggle('on', +b.dataset.rmode === rs.mode));
  $('rhint').textContent = rs.hl >= 0 ? 'ここから よんでみよう！ さいごまで いったら さいしょへ♪' : (rs.mode ? 'タップすると こたえが でるよ' : '');
  $('rlist').innerHTML = rs.rows.map((b,i) => {
    const open = rs.open.has(i), showEq = rs.mode < 2 || open, showAns = rs.mode === 0 || open;
    return `<div class="rrow ${i===rs.hl?'start':''}" data-i="${i}"><span class="eq">${showEq ? `${a} × ${b}` : '？ × ？'}</span>` +
      `<span class="ans">${showAns ? '＝ '+a*b : '＝ ？'}</span><span class="rd">${showAns ? READ[a].split(',')[b-1] : ''}</span></div>`;
  }).join('');
  const total = reciteCounts()[a] || 0;
  $('rcount').textContent = (rs.session ? '♡'.repeat(Math.min(rs.session,10)) + (rs.session>10?'…':'') + ' ' : '') + `${a}のだん よんだかい：${total}`;
}
$('rlist').onclick = e => {
  const row = e.target.closest('.rrow'); if(!row || rs.mode === 0) return;
  const i = +row.dataset.i; rs.open.has(i) ? rs.open.delete(i) : rs.open.add(i); rrender();
};
document.querySelectorAll('[data-rorder]').forEach(b => b.onclick = () => { rs.order = b.dataset.rorder; state.order = rs.order; shuffleRows(); });
document.querySelectorAll('[data-rmode]').forEach(b => b.onclick = () => { rs.mode = +b.dataset.rmode; rs.open.clear(); rrender(); });
$('rrand').onclick = () => { rs.hl = Math.floor(Math.random()*rs.rows.length); rrender(); };
$('ryonda').onclick = () => {
  const c = reciteCounts(); c[state.dan] = (c[state.dan] || 0) + 1;
  try { localStorage.setItem(RECITE_KEY, JSON.stringify(c)); } catch(e){}
  markDay(); rs.session++; rs.open.clear(); if(rs.order === 'random') shuffleRows(); else rrender();
};
$('rquit').onclick = () => show('home');

// ===== スタンプ（コードで描く）=====
const SHAPES = {flower:'はな', heart:'ハート', star:'ほし', badge:'シール'};
const COLORS = {  // [メイン, うす色, ちゅうしん]
  pink:['#ff5fa8','#ff9ccb','#e9defb'], lavender:['#a98bec','#cdbaf5','#f1ebfd'], mint:['#3fc8a8','#8fe3cf','#e3f8f2'],
  yellow:['#ffb02e','#ffd88a','#fff3d6'], sky:['#4fa8ff','#a5d3ff','#e4f1ff']
};
let gid = 0;
function ringLayer(n, orbit, pr, cr, fill){
  let o = '';
  for(let k=0;k<n;k++){ const a = (-90 + 360/n*k) * Math.PI/180;
    o += `<circle cx="${(100+orbit*Math.cos(a)).toFixed(1)}" cy="${(100+orbit*Math.sin(a)).toFixed(1)}" r="${pr}" fill="${fill}"/>`; }
  return o + `<circle cx="100" cy="100" r="${cr}" fill="${fill}"/>`;
}
function textCols(cols, cx, cy, pitch, size, color){
  let o = '';
  cols.forEach(([x,str]) => [...str].forEach((ch,i) => {
    const y = cy + (i-(str.length-1)/2)*pitch, mark = ch==='。';
    o += `<text x="${x+(mark?7:0)}" y="${(y+(mark?-8:0)).toFixed(1)}">${ch}</text>`; }));
  return `<g font-family="'Hiragino Maru Gothic ProN','Hiragino Sans','Yu Gothic','Meiryo','Noto Sans CJK JP',sans-serif" font-size="${size}" font-weight="700" fill="${color}" text-anchor="middle" dominant-baseline="central">${o}</g>`;
}
function stampSVG(id){
  const [shape, color] = (id || 'flower:pink').split(':'), [m,l,t] = COLORS[color] || COLORS.pink, g = 'sg' + (gid++);
  const grad = `<defs><radialGradient id="${g}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${t}"/></radialGradient></defs>`;
  let body, txt, cy = 100;
  if(shape === 'heart'){
    const p = 'M100 172C30 120 18 70 55 45C80 28 100 48 100 62C100 48 120 28 145 45C182 70 170 120 100 172Z'; cy = 98;
    body = `<path d="${p}" fill="${m}" stroke="${m}" stroke-width="12" stroke-linejoin="round"/><path d="${p}" fill="url(#${g})" stroke="${l}" stroke-width="6" stroke-linejoin="round"/>`;
  } else if(shape === 'star'){
    const pts = Array.from({length:10}, (_,i) => { const a = (-90+36*i)*Math.PI/180, r = i%2 ? 40 : 80; return `${(100+r*Math.cos(a)).toFixed(1)},${(106+r*Math.sin(a)).toFixed(1)}`; }).join(' '); cy = 108;
    body = `<polygon points="${pts}" fill="${m}" stroke="${m}" stroke-width="16" stroke-linejoin="round"/><polygon points="${pts}" fill="url(#${g})" stroke="${l}" stroke-width="7" stroke-linejoin="round"/>`;
  } else if(shape === 'badge'){
    body = ringLayer(12,68,22,76,m) + ringLayer(12,68,18,72,l) + ringLayer(12,68,14,68,`url(#${g})`);
  } else {
    body = ringLayer(5,52,41,62,m) + ringLayer(5,52,36,57,l) + ringLayer(5,52,32,54,`url(#${g})`);
  }
  txt = shape === 'flower' ? textCols([[124,'大変'],[100,'よくでき'],[76,'ました。']], 100, 100, 23, 21, m)
                           : textCols([[114,'ごう'],[86,'かく']], 100, cy, 30, 27, m);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="ごうかくスタンプ">${grad}${body}${txt}</svg>`;
}

// ===== スタンプをえらぶ =====
const pv = {shape:'flower', color:'pink'};
function pvRender(){
  $('pvPreview').innerHTML = stampSVG(pv.shape + ':' + pv.color);
  document.querySelectorAll('[data-pshape]').forEach(b => b.classList.toggle('on', b.dataset.pshape === pv.shape));
  document.querySelectorAll('[data-pcolor]').forEach(b => b.classList.toggle('on', b.dataset.pcolor === pv.color));
}
Object.keys(SHAPES).forEach(k => { const b = document.createElement('button'); b.textContent = SHAPES[k]; b.dataset.pshape = k;
  b.onclick = () => { pv.shape = k; pvRender(); }; $('pvShapes').appendChild(b); });
Object.keys(COLORS).forEach(k => { const b = document.createElement('button'); b.className = 'swatch'; b.dataset.pcolor = k; b.setAttribute('aria-label', k);
  b.style.background = COLORS[k][0]; b.onclick = () => { pv.color = k; pvRender(); }; $('pvColors').appendChild(b); });
$('pvOk').onclick = () => {
  const list = loadResults();
  if(list.length){ list[list.length-1].stamp = pv.shape + ':' + pv.color; try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch(e){} }
  $('picker').classList.add('hidden'); $('resultBody').insertAdjacentHTML('beforeend', '<br>スタンプを はったよ♡');
};

// ===== スタンプひょう =====
function showStamps(){
  $('resetBox').classList.add('hidden');
  const rs = loadResults(); let passed = 0;
  let html = '<table><tr><th></th>' + Object.values(ORDER_LABEL).map(l => `<th>${l}</th>`).join('') + '</tr>';
  for(let d=1; d<=CONFIG.maxDan; d++){
    html += `<tr><th>${d}のだん</th>`;
    Object.keys(ORDER_LABEL).forEach(o => {
      const mine = rs.filter(r => r.dan===d && r.order===o);
      const ok = mine.filter(r => r.pass);
      if(ok.length){
        passed++;
        const dd = ok[0].day || ok[0].date.slice(0,10); const first = dd.slice(5,10).replace('-','/');
        html += `<td class="pass"><span class="stampimg">${stampSVG(ok[0].stamp)}</span>${first}<br>ベスト ${Math.min(...ok.map(r=>r.sec))}びょう</td>`;
      } else {
        const rate = mine.length ? Math.round(mine.reduce((s,r)=>s+r.correct,0)/mine.reduce((s,r)=>s+r.total,0)*100) : null;
        html += `<td>${mine.length ? `${mine.length}かい<br>せいかいりつ ${rate}%` : '—'}</td>`;
      }
    });
    html += '</tr>';
  }
  $('stampTable').innerHTML = html + '</table>';
  const days = activeDays().size;
  $('stampSummary').innerHTML = `ごうかく ${passed} / ${CONFIG.maxDan*3}　がくしゅう ${days}にち`;
  const weak = dueListAll().slice(0, 30);
  $('weakList').innerHTML = weak.length ? weak.map(([k,r]) => `<span class="chip${r.lv===0?' hot':''}">${k.replace('x',' × ')}</span>`).join('') : '<span class="none">いまは にがてな もんだいは ないよ♪</span>';
  cal.y = new Date().getFullYear(); cal.m = new Date().getMonth(); renderCalendar();
  show('stamps');
}
const cal = {y:0, m:0};
function renderCalendar(){
  const days = activeDays(), {y,m} = cal, first = new Date(y,m,1).getDay(), n = new Date(y,m+1,0).getDate();
  let h = `<div class="calhead"><button class="small" id="calPrev">◀</button><b>${y}ねん ${m+1}がつ</b><button class="small" id="calNext">▶</button></div><table><tr>${[...'日月火水木金土'].map(w=>`<th>${w}</th>`).join('')}</tr><tr>`;
  for(let i=0;i<first;i++) h += '<td></td>';
  for(let d=1; d<=n; d++){
    const k = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`, did = days.has(k);
    h += `<td class="${did?'did':''}">${did?'🌸':d}</td>`;
    if((first+d)%7===0 && d<n) h += '</tr><tr>';
  }
  $('calendar').innerHTML = h + '</tr></table>';
  $('calPrev').onclick = () => { cal.m--; if(cal.m<0){cal.m=11; cal.y--;} renderCalendar(); };
  $('calNext').onclick = () => { cal.m++; if(cal.m>11){cal.m=0; cal.y++;} renderCalendar(); };
}
$('toStamps').onclick = showStamps;
let resetAns = 0;
$('resetOpen').onclick = () => {
  const a = 12 + Math.floor(Math.random()*8), b = 13 + Math.floor(Math.random()*7);
  resetAns = a*b; $('resetQ').textContent = `${a} × ${b}`; $('resetA').value = ''; $('resetBox').classList.remove('hidden');
};
$('resetCancel').onclick = () => $('resetBox').classList.add('hidden');
$('resetGo').onclick = () => {
  if(+$('resetA').value !== resetAns){ $('resetA').value = ''; return; }
  [STORE_KEY, DAYS_KEY, RECITE_KEY, WEAK_KEY].forEach(k => { try { localStorage.removeItem(k); } catch(e){} });
  showStamps();
};
$('stampBack').onclick = () => show('home');

function saveResult(r){
  try {
    const list = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    list.push(r); localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch(e){ console.warn('保存できませんでした', e); }
}

$('quit').onclick = () => { clearInterval(state.timerId); show('home'); };
$('retry').onclick = () => start(state.mode);
$('toHome').onclick = () => show('home');
$('optSound').onclick = () => { settings.sound = !settings.sound; saveSettings(); refreshOpts(); if(settings.sound) snd().good(); };
$('optAuto').onclick = () => { settings.auto = !settings.auto; saveSettings(); refreshOpts(); };
refreshOpts();
buildHome();