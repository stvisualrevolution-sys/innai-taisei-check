/* ============================================================
   院内体制チェック
   医療法 第6条の12 / 医療法施行規則 第1条の11 の義務項目を管理する
   ・データは localStorage のみ。サーバー送信なし
   ・患者情報は扱わない
   ============================================================ */
'use strict';

/* ---------- 定義（docs/医療法の義務項目リスト.md と対応） ---------- */

const TRAININGS = [
  { key:'safety',    label:'医療安全管理研修',                 need:2, freq:'年2回程度', ext:true,
    basis:'規則1条の11 第1項第3号' },
  { key:'infection', label:'院内感染対策研修',                 need:2, freq:'年2回程度', ext:true,
    basis:'規則1条の11 第2項第1号ハ' },
  { key:'drug',      label:'医薬品安全使用のための研修',       need:1, freq:'必要に応じて（回数の明示なし）', ext:false,
    basis:'規則1条の11 第2項第2号イ' },
  { key:'device',    label:'医療機器安全使用のための研修',     need:1, freq:'新規機器導入時＋必要に応じて', ext:false,
    basis:'規則1条の11 第2項第3号イ' },
  { key:'radiation', label:'診療用放射線の安全利用のための研修', need:1, freq:'年1回以上', ext:false, rad:true,
    basis:'規則1条の11 第2項第3号の2ロ' },
];

const DOCS = [
  { key:'d_safety',    label:'医療安全管理指針',         basis:'規則1条の11 第1項第1号' },
  { key:'d_infection', label:'院内感染対策指針',         basis:'規則1条の11 第2項第1号イ' },
  { key:'d_drug',      label:'医薬品業務手順書',         basis:'規則1条の11 第2項第2号ロ' },
  { key:'d_device',    label:'医療機器保守点検計画',     basis:'規則1条の11 第2項第3号ロ' },
  { key:'d_radiation', label:'診療用放射線安全利用指針', basis:'規則1条の11 第2項第3号の2イ', rad:true },
];

const OFFICERS = [
  { key:'o_safety',    label:'医療安全管理責任者',       must:false, note:'指針の中で定める（条文上の明文規定はない）' },
  { key:'o_infection', label:'院内感染対策責任者',       must:false, note:'指針の中で定める（条文上の明文規定はない）' },
  { key:'o_drug',      label:'医薬品安全管理責任者',     must:true,
    note:'常勤の 医師・歯科医師・薬剤師・看護師・歯科衛生士(歯科のみ)' },
  { key:'o_device',    label:'医療機器安全管理責任者',   must:true,
    note:'常勤の 医師・歯科医師・薬剤師・看護師・歯科衛生士(歯科のみ)・診療放射線技師・臨床検査技師・臨床工学技士' },
  { key:'o_radiation', label:'診療用放射線安全管理責任者', must:true, rad:true,
    note:'原則、常勤の 医師 または 歯科医師' },
];

const RECORD_TYPES = [
  { key:'training',  label:'研修' },
  { key:'incident',  label:'事故・ヒヤリハット' },
  { key:'infect',    label:'感染症の発生' },
  { key:'inspect',   label:'医療機器の保守点検' },
  { key:'drugcheck', label:'医薬品業務の定期確認' },
];

/* ---------- 保存 ---------- */

const KEY  = 'inaitaisei.v1';
const PKEY = 'inaitaisei.pass';

const blank = () => ({
  clinic:{ name:'', manager:'', radiation:false, officers:{}, staff:[] },
  docs:{},
  records:[],
});

let S = blank();
let view = 'home';
let fy = null;
let showAll = false;

const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(!raw) return;
    const p = JSON.parse(raw);
    S = Object.assign(blank(), p);
    S.clinic = Object.assign(blank().clinic, p.clinic || {});
    S.clinic.officers = S.clinic.officers || {};
    S.clinic.staff = S.clinic.staff || [];
    S.docs = S.docs || {};
    S.records = Array.isArray(S.records) ? S.records : [];
  }catch(e){ console.warn('読み込みに失敗しました', e); }
}

/* ---------- 小道具 ---------- */

const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2,7);

/** 年度（4月1日〜翌3月31日） */
function fyOf(dateStr){
  const d = new Date(dateStr + 'T00:00:00');
  if(isNaN(d)) return null;
  return d.getMonth() + 1 >= 4 ? d.getFullYear() : d.getFullYear() - 1;
}
const thisFY = () => {
  const n = new Date();
  return n.getMonth() + 1 >= 4 ? n.getFullYear() : n.getFullYear() - 1;
};
const fyLabel = y => `${y}年度（${y}年4月1日〜${y+1}年3月31日）`;
const today = () => new Date().toISOString().slice(0,10);
const jpDate = s => s ? s.replace(/-/g,'/') : '';

/** 放射線の項目を出すか */
const useRad = () => !!S.clinic.radiation;
const visible = arr => arr.filter(x => !x.rad || useRad());

/* ---------- 合言葉（のぞき見よけ） ---------- */

async function hash(str){
  if(window.crypto && crypto.subtle && window.isSecureContext){
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
  }
  // file:// で開いた場合などの代替。暗号強度はない（のぞき見よけのため）
  let h = 5381;
  for(let i=0;i<str.length;i++) h = ((h*33) ^ str.charCodeAt(i)) >>> 0;
  return 'weak:' + h.toString(16);
}

function gateInit(){
  const stored = localStorage.getItem(PKEY);
  $('#gate-setup').classList.toggle('hidden', !!stored);
  $('#gate-login').classList.toggle('hidden', !stored);
  setTimeout(() => (stored ? $('#pass-in') : $('#pass-new')).focus(), 50);
}

const gateMsg = t => { $('#gate-msg').textContent = t; };

async function doSetup(){
  const a = $('#pass-new').value, b = $('#pass-new2').value;
  if(a.length < 4)  return gateMsg('合言葉は4文字以上にしてください。');
  if(a !== b)       return gateMsg('確認用の合言葉が一致しません。');
  localStorage.setItem(PKEY, await hash(a));
  openApp();
}

async function doLogin(){
  const v = $('#pass-in').value;
  if(await hash(v) === localStorage.getItem(PKEY)){ $('#pass-in').value=''; gateMsg(''); openApp(); }
  else gateMsg('合言葉が違います。');
}

function doReset(){
  if(!confirm('合言葉と、登録したデータをすべて消します。よろしいですか？\nこの操作は元に戻せません。')) return;
  localStorage.removeItem(PKEY);
  localStorage.removeItem(KEY);
  S = blank();
  gateMsg('消しました。新しい合言葉を決めてください。');
  gateInit();
}

function openApp(){
  load();
  fy = fy ?? thisFY();
  $('#gate').classList.add('hidden');
  $('#app').classList.remove('hidden');
  buildFY();
  go('home');
}

function lock(){
  $('#app').classList.add('hidden');
  $('#gate').classList.remove('hidden');
  gateMsg('');
  gateInit();
}

/* ---------- 画面切り替え ---------- */

function go(v){
  view = v;
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === v));
  ['home','records','docs','report','settings']
    .forEach(k => $('#view-' + k).classList.toggle('on', k === v));
  render();
  window.scrollTo(0,0);
}

function buildFY(){
  const years = new Set([thisFY(), fy]);
  S.records.forEach(r => { const y = fyOf(r.date); if(y !== null) years.add(y); });
  const list = Array.from(years).sort((a,b) => b - a);
  $('#fy-select').innerHTML = list.map(y =>
    `<option value="${y}" ${y===fy?'selected':''}>${y}年度</option>`).join('');
}

function render(){
  $('#brand-name').textContent = S.clinic.name || '院内体制チェック';
  if(view === 'home')     renderHome();
  if(view === 'records')  renderRecords();
  if(view === 'docs')     renderDocs();
  if(view === 'report')   renderReport();
  if(view === 'settings') renderSettings();
}

/* ---------- 判定 ---------- */

const inFY = (r, y) => fyOf(r.date) === y;
const countTraining = (key, y) =>
  S.records.filter(r => r.type === 'training' && r.tkey === key && inFY(r, y)).length;
const countType = (type, y) => S.records.filter(r => r.type === type && inFY(r, y)).length;

function status(y){
  const rows = [];
  visible(TRAININGS).forEach(t => {
    const n = countTraining(t.key, y);
    rows.push({ group:'training', label:t.label, ok:n >= t.need,
      detail:`${y}年度 ${n}回 / 必要 ${t.need}回`, sub:t.freq });
  });
  visible(DOCS).forEach(d => {
    const v = S.docs[d.key];
    rows.push({ group:'doc', label:d.label, ok:!!(v && v.title),
      detail: v && v.title ? `制定 ${jpDate(v.made) || '—'}／最終改訂 ${jpDate(v.rev) || '—'}` : '未登録',
      sub:d.basis });
  });
  visible(OFFICERS).forEach(o => {
    const v = (S.clinic.officers[o.key] || '').trim();
    rows.push({ group:'officer', label:o.label, ok:o.must ? !!v : true,
      detail: v || (o.must ? '未設定' : '任意（未設定）'), sub:o.note, soft:!o.must });
  });
  return rows;
}

/* ---------- ホーム ---------- */

function renderHome(){
  $('#home-fy').textContent = fy;
  const rows = status(fy);
  const hard = rows.filter(r => !r.soft);
  const done = hard.filter(r => r.ok).length;
  const pct  = hard.length ? Math.round(done / hard.length * 100) : 0;

  $('#home-summary').innerHTML = `
    <div class="score">${done}<small> / ${hard.length} 項目</small></div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div class="muted sm">${pct}% 達成${useRad()?'':'（放射線の項目は非表示。設定で切り替えられます）'}</div>`;

  const card = r => `
    <div class="card ${r.ok?'ok':'ng'}">
      <div class="card-top">
        <span class="card-t">${esc(r.label)}</span>
        <span class="pill ${r.ok?'ok':'ng'}">${r.ok?'OK':'未達'}</span>
      </div>
      <div class="card-m">${esc(r.detail)}</div>
      <div class="card-m">${esc(r.sub)}</div>
    </div>`;

  $('#home-training').innerHTML = rows.filter(r=>r.group==='training').map(card).join('');
  $('#home-docs').innerHTML     = rows.filter(r=>r.group==='doc').map(card).join('');
  $('#home-officers').innerHTML = rows.filter(r=>r.group==='officer').map(card).join('');

  const others = [
    { label:'事故・ヒヤリハットの記録', n:countType('incident', fy),
      sub:'報告体制の整備が義務（規則1条の11 第1項第4号）' },
    { label:'感染症の発生の記録',       n:countType('infect', fy),
      sub:'報告体制の整備が義務（同 第2項第1号ニ）' },
    { label:'医療機器の保守点検の記録', n:countType('inspect', fy),
      sub:'計画の策定と適切な実施が義務（同 第2項第3号ロ）' },
    { label:'医薬品業務の定期確認',     n:countType('drugcheck', fy),
      sub:'手順書に基づく業務の実施（同 第2項第2号ロ）' },
  ];
  $('#home-others').innerHTML = others.map(o => `
    <div class="card">
      <div class="card-top"><span class="card-t">${esc(o.label)}</span>
        <span class="pill ${o.n?'ok':'ng'}">${o.n}件</span></div>
      <div class="card-m">${esc(o.sub)}</div>
    </div>`).join('');
}

/* ---------- 記録 ---------- */

function recFields(){
  const t = $('#rec-type').value;
  const box = $('#rec-dyn');

  if(t === 'training'){
    const opts = visible(TRAININGS).map(x =>
      `<option value="${x.key}">${esc(x.label)}</option>`).join('');
    const staff = S.clinic.staff.length
      ? `<div class="checks">${S.clinic.staff.map((s,i) =>
          `<label><input type="checkbox" class="att" value="${esc(s.name)}" id="att${i}">${esc(s.name)}${s.role?`（${esc(s.role)}）`:''}</label>`).join('')}</div>`
      : `<p class="hint">職員名簿が空です。設定画面で登録すると、ここから選べます。</p>`;
    box.innerHTML = `
      <label class="field"><span>研修の種類</span><select id="f-tkey">${opts}</select></label>
      <label class="field"><span>実施の形</span>
        <select id="f-mode">
          <option value="internal">院内で実施</option>
          <option value="external">外部研修を受講（医療安全・院内感染対策のみ代用可）</option>
        </select></label>
      <label class="field"><span>研修項目（内容）</span>
        <input type="text" id="f-items" placeholder="例：転倒転落の防止、報告手順の確認"></label>
      <div class="field"><span>出席者</span>${staff}
        <input type="text" id="f-att-free" placeholder="名簿にない人（読点区切り）" style="margin-top:.5rem"></div>
      <label class="field"><span>備考（外部研修の主催者・受講証明の保管場所など）</span>
        <input type="text" id="f-note"></label>`;
  }
  else if(t === 'incident' || t === 'infect'){
    const isInc = t === 'incident';
    box.innerHTML = `
      <label class="field"><span>${isInc?'事例の内容':'発生した感染症と状況'}</span>
        <textarea id="f-content" placeholder="患者さんの氏名・患者IDは書かないでください"></textarea></label>
      <label class="field"><span>講じた改善策</span>
        <textarea id="f-improve"></textarea></label>
      <p class="hint">⚠️ 患者さんを特定できる情報（氏名・患者ID・生年月日）は入力しないでください。</p>`;
  }
  else if(t === 'inspect'){
    box.innerHTML = `
      <label class="field"><span>対象の医療機器</span>
        <input type="text" id="f-device" placeholder="例：AED、電子内視鏡"></label>
      <label class="field"><span>実施状況・結果</span><textarea id="f-content"></textarea></label>
      <label class="field"><span>修理の状況</span><input type="text" id="f-repair"></label>
      <div class="row">
        <label class="field" style="flex:1"><span>購入年</span>
          <input type="number" id="f-year" min="1950" max="2100" placeholder="2020"></label>
        <label class="field" style="flex:2"><span>外部委託先（委託した場合）</span>
          <input type="text" id="f-vendor"></label>
      </div>
      <p class="hint">外部に委託した場合も、実施状況等の記録の保存が必要です。</p>`;
  }
  else{
    box.innerHTML = `
      <label class="field"><span>確認した内容</span>
        <textarea id="f-content" placeholder="例：手順書どおりに医薬品の保管・記録が行われていることを確認"></textarea></label>`;
  }
}

function saveRecord(){
  const msg = $('#rec-msg');
  msg.className = 'msg';
  const type = $('#rec-type').value;
  const date = $('#rec-date').value;
  if(!date){ msg.className='msg err'; msg.textContent='日付を入れてください。'; return; }

  const r = { id:uid(), type, date };

  if(type === 'training'){
    r.tkey = $('#f-tkey').value;
    r.mode = $('#f-mode').value;
    r.items = $('#f-items').value.trim();
    const picked = $$('.att').filter(c => c.checked).map(c => c.value);
    const free = $('#f-att-free').value.split(/[、,]/).map(s=>s.trim()).filter(Boolean);
    r.attendees = picked.concat(free);
    r.note = $('#f-note').value.trim();
    if(!r.items){ msg.className='msg err'; msg.textContent='研修項目は記録が必要です。入力してください。'; return; }
    if(!r.attendees.length){ msg.className='msg err'; msg.textContent='出席者は記録が必要です。1人以上入れてください。'; return; }
  }else if(type === 'inspect'){
    r.device = $('#f-device').value.trim();
    r.content = $('#f-content').value.trim();
    r.repair = $('#f-repair').value.trim();
    r.year = $('#f-year').value.trim();
    r.vendor = $('#f-vendor').value.trim();
    if(!r.device){ msg.className='msg err'; msg.textContent='対象の医療機器を入れてください。'; return; }
  }else{
    r.content = $('#f-content').value.trim();
    r.improve = ($('#f-improve') || {}).value?.trim() || '';
    if(!r.content){ msg.className='msg err'; msg.textContent='内容を入れてください。'; return; }
  }

  S.records.push(r);
  S.records.sort((a,b) => b.date.localeCompare(a.date));
  save();
  const y = fyOf(date);
  if(y !== null && y !== fy){ fy = y; }
  buildFY();
  recFields();
  $('#rec-date').value = today();
  msg.textContent = `保存しました（${fyLabel(y)}に計上）。`;
  renderRecords();
}

function delRecord(id){
  if(!confirm('この記録を削除します。よろしいですか？')) return;
  S.records = S.records.filter(r => r.id !== id);
  save(); buildFY(); renderRecords();
}

function recLine(r){
  const t = RECORD_TYPES.find(x => x.key === r.type);
  let title = t ? t.label : r.type, sub = '';
  if(r.type === 'training'){
    const tt = TRAININGS.find(x => x.key === r.tkey);
    title = tt ? tt.label : '研修';
    sub = `${r.mode==='external'?'<span class="tag">外部研修</span>':'<span class="tag">院内</span>'}`
        + `項目：${esc(r.items||'—')}／出席：${esc((r.attendees||[]).join('、')||'—')}`
        + (r.note ? `／${esc(r.note)}` : '');
  }else if(r.type === 'inspect'){
    title = `保守点検：${esc(r.device||'')}`;
    sub = [r.content && esc(r.content), r.repair && `修理：${esc(r.repair)}`,
           r.year && `購入年：${esc(r.year)}`, r.vendor && `委託：${esc(r.vendor)}`]
          .filter(Boolean).join('／');
  }else{
    sub = esc(r.content || '') + (r.improve ? `／改善：${esc(r.improve)}` : '');
  }
  return `<div class="item">
    <div class="item-main">
      <div class="item-t">${jpDate(r.date)}　${title}</div>
      <div class="item-s">${sub}</div>
    </div>
    <button class="btn sm danger" data-del="${r.id}">削除</button>
  </div>`;
}

function renderRecords(){
  if(!$('#rec-type').options.length){
    $('#rec-type').innerHTML = RECORD_TYPES.map(t =>
      `<option value="${t.key}">${esc(t.label)}</option>`).join('');
    $('#rec-date').value = today();
    recFields();
  }
  const list = showAll ? S.records : S.records.filter(r => inFY(r, fy));
  $('#rec-count').textContent = list.length;
  $('#rec-list').innerHTML = list.length
    ? list.map(recLine).join('')
    : `<div class="empty">${showAll?'':fy+'年度の'}記録はまだありません。</div>`;
  $$('#rec-list [data-del]').forEach(b =>
    b.onclick = () => delRecord(b.dataset.del));
}

/* ---------- 文書 ---------- */

function renderDocs(){
  $('#doc-list').innerHTML = visible(DOCS).map(d => {
    const v = S.docs[d.key] || {};
    return `<div class="panel">
      <div class="card-top">
        <h3 class="panel-h" style="margin:0">${esc(d.label)}</h3>
        <span class="pill ${v.title?'ok':'ng'}">${v.title?'登録済み':'未登録'}</span>
      </div>
      <p class="muted sm">${esc(d.basis)}</p>
      <label class="field"><span>文書名</span>
        <input type="text" data-doc="${d.key}" data-f="title" value="${esc(v.title||'')}"
               placeholder="例：${esc(d.label)}（第2版）"></label>
      <div class="row">
        <label class="field" style="flex:1"><span>制定日</span>
          <input type="date" data-doc="${d.key}" data-f="made" value="${esc(v.made||'')}"></label>
        <label class="field" style="flex:1"><span>最終改訂日</span>
          <input type="date" data-doc="${d.key}" data-f="rev" value="${esc(v.rev||'')}"></label>
      </div>
      <label class="field"><span>保管場所のメモ</span>
        <input type="text" data-doc="${d.key}" data-f="place" value="${esc(v.place||'')}"
               placeholder="例：院長室のファイル棚 2段目"></label>
    </div>`;
  }).join('');

  $$('[data-doc]').forEach(el => el.onchange = () => {
    const k = el.dataset.doc;
    S.docs[k] = S.docs[k] || {};
    S.docs[k][el.dataset.f] = el.value;
    save();
    renderDocs();
  });
}

/* ---------- 報告書 ---------- */

function renderReport(){
  const y = fy, rows = status(y);
  const c = S.clinic;
  const tbl = (head, body) =>
    `<div class="tbl-wrap"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
     <tbody>${body}</tbody></table></div>`;

  const off = visible(OFFICERS).map(o =>
    `<tr><td>${esc(o.label)}</td><td>${esc(c.officers[o.key]||'—')}</td>
     <td>${o.must?'配置義務あり':'指針の中で定める'}</td></tr>`).join('');

  const doc = visible(DOCS).map(d => {
    const v = S.docs[d.key] || {};
    return `<tr><td>${esc(d.label)}</td><td>${esc(v.title||'—')}</td>
      <td>${jpDate(v.made)||'—'}</td><td>${jpDate(v.rev)||'—'}</td><td>${esc(v.place||'—')}</td></tr>`;
  }).join('');

  const tr = visible(TRAININGS).map(t => {
    const n = countTraining(t.key, y);
    return `<tr><td>${esc(t.label)}</td><td>${esc(t.freq)}</td>
      <td>${n}回</td><td>${n>=t.need?'○':'×'}</td></tr>`;
  }).join('');

  const trDetail = visible(TRAININGS).map(t => {
    const rs = S.records.filter(r => r.type==='training' && r.tkey===t.key && inFY(r,y))
                        .sort((a,b)=>a.date.localeCompare(b.date));
    if(!rs.length) return '';
    return `<h2>${esc(t.label)}の実施記録</h2>` + tbl(
      ['開催日／受講日','形態','研修項目','出席者','備考'],
      rs.map(r => `<tr><td>${jpDate(r.date)}</td><td>${r.mode==='external'?'外部受講':'院内'}</td>
        <td>${esc(r.items||'—')}</td><td>${esc((r.attendees||[]).join('、')||'—')}</td>
        <td>${esc(r.note||'—')}</td></tr>`).join(''));
  }).join('');

  const others = [
    ['incident','事故・ヒヤリハットの記録', ['発生日','内容','講じた改善策']],
    ['infect',  '感染症の発生の記録',       ['発生日','内容','講じた改善策']],
    ['drugcheck','医薬品業務の定期確認',    ['確認日','確認した内容']],
  ].map(([k,label,head]) => {
    const rs = S.records.filter(r => r.type===k && inFY(r,y)).sort((a,b)=>a.date.localeCompare(b.date));
    if(!rs.length) return '';
    return `<h2>${label}</h2>` + tbl(head, rs.map(r =>
      head.length===3
        ? `<tr><td>${jpDate(r.date)}</td><td>${esc(r.content||'—')}</td><td>${esc(r.improve||'—')}</td></tr>`
        : `<tr><td>${jpDate(r.date)}</td><td>${esc(r.content||'—')}</td></tr>`).join(''));
  }).join('');

  const insp = S.records.filter(r => r.type==='inspect' && inFY(r,y)).sort((a,b)=>a.date.localeCompare(b.date));
  const inspHtml = insp.length ? `<h2>医療機器の保守点検の記録</h2>` + tbl(
    ['実施日','対象機器','実施状況','修理状況','購入年','外部委託先'],
    insp.map(r => `<tr><td>${jpDate(r.date)}</td><td>${esc(r.device||'—')}</td>
      <td>${esc(r.content||'—')}</td><td>${esc(r.repair||'—')}</td>
      <td>${esc(r.year||'—')}</td><td>${esc(r.vendor||'—')}</td></tr>`).join('')) : '';

  const hard = rows.filter(r=>!r.soft);
  $('#report').innerHTML = `
    <h1>医療安全の確保に関する体制 実施記録</h1>
    <p class="meta">
      ${esc(c.name||'（医院名 未設定）')}　管理者：${esc(c.manager||'—')}<br>
      対象期間：${fyLabel(y)}　／　出力日：${jpDate(today())}<br>
      根拠：医療法 第6条の12、医療法施行規則 第1条の11
    </p>

    <h2>1. 総括</h2>
    ${tbl(['区分','項目','状況'], hard.map(r =>
      `<tr><td>${r.group==='training'?'研修':r.group==='doc'?'文書':'責任者'}</td>
       <td>${esc(r.label)}</td><td>${r.ok?'○':'×'}　${esc(r.detail)}</td></tr>`).join(''))}

    <h2>2. 責任者の配置</h2>
    ${tbl(['区分','氏名','根拠'], off)}

    <h2>3. 策定している指針等</h2>
    ${tbl(['種別','文書名','制定日','最終改訂日','保管場所'], doc)}

    <h2>4. 職員研修の実施状況</h2>
    ${tbl(['研修','求められる頻度','実施回数','判定'], tr)}

    ${trDetail}
    ${inspHtml}
    ${others}

    <p class="disc">
      本書は院内の記録を整理して出力したものであり、法令への適合を証明するものではありません。
      最終的な適合判断は所轄の保健所にご確認ください。<br>
      本書には患者を特定する情報は含めていません。被ばく線量の記録は診療録・照射録等で別途管理されます。
    </p>`;
}

/* ---------- 設定 ---------- */

function renderSettings(){
  $('#set-name').value = S.clinic.name || '';
  $('#set-manager').value = S.clinic.manager || '';
  $('#set-radiation').checked = !!S.clinic.radiation;

  $('#set-officers').innerHTML = visible(OFFICERS).map(o => `
    <label class="field">
      <span>${esc(o.label)}${o.must?'<span class="pill ng" style="margin-left:.4rem">配置義務</span>':''}</span>
      <input type="text" data-off="${o.key}" value="${esc(S.clinic.officers[o.key]||'')}" placeholder="氏名">
      <span class="hint">${esc(o.note)}</span>
    </label>`).join('');
  $$('[data-off]').forEach(el => el.onchange = () => {
    S.clinic.officers[el.dataset.off] = el.value.trim(); save(); render();
  });

  $('#set-staff').innerHTML = S.clinic.staff.length
    ? S.clinic.staff.map((s,i) => `<div class="item">
        <div class="item-main"><div class="item-t">${esc(s.name)}</div>
        <div class="item-s">${esc(s.role||'—')}</div></div>
        <button class="btn sm danger" data-staff="${i}">削除</button></div>`).join('')
    : `<div class="empty">まだ登録がありません。</div>`;
  $$('[data-staff]').forEach(b => b.onclick = () => {
    S.clinic.staff.splice(+b.dataset.staff, 1); save(); renderSettings();
  });
}

/* ---------- 書き出し・読み込み ---------- */

function exportJSON(){
  const blob = new Blob([JSON.stringify(S, null, 2)], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `院内体制チェック_バックアップ_${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  setMsg('書き出しました。');
}

function importJSON(file){
  const fr = new FileReader();
  fr.onload = () => {
    try{
      const p = JSON.parse(fr.result);
      if(!p || typeof p !== 'object' || !('clinic' in p)) throw new Error('形式が違います');
      if(!confirm('いまのデータを、読み込んだ内容で置き換えます。よろしいですか？')) return;
      localStorage.setItem(KEY, JSON.stringify(p));
      load(); buildFY(); render(); setMsg('読み込みました。');
    }catch(e){ setMsg('読み込めませんでした：' + e.message, true); }
  };
  fr.readAsText(file);
}

function setMsg(t, err){
  const m = $('#set-msg');
  m.className = 'msg' + (err ? ' err' : '');
  m.textContent = t;
}

/* ---------- 起動 ---------- */

document.addEventListener('DOMContentLoaded', () => {
  gateInit();

  $('#btn-setup').onclick = doSetup;
  $('#btn-login').onclick = doLogin;
  $('#btn-reset').onclick = doReset;
  $('#pass-new2').addEventListener('keydown', e => { if(e.key==='Enter') doSetup(); });
  $('#pass-in').addEventListener('keydown', e => { if(e.key==='Enter') doLogin(); });

  $('#btn-lock').onclick = lock;
  $$('.tab').forEach(t => t.onclick = () => go(t.dataset.view));
  $('#fy-select').onchange = e => { fy = +e.target.value; render(); };

  $('#rec-type').onchange = () => { recFields(); $('#rec-msg').textContent=''; };
  $('#btn-rec-save').onclick = saveRecord;
  $('#rec-all').onchange = e => { showAll = e.target.checked; renderRecords(); };

  $('#btn-print').onclick = () => window.print();

  $('#set-name').onchange = e => { S.clinic.name = e.target.value.trim(); save(); render(); };
  $('#set-manager').onchange = e => { S.clinic.manager = e.target.value.trim(); save(); };
  $('#set-radiation').onchange = e => { S.clinic.radiation = e.target.checked; save(); renderSettings(); };
  $('#btn-staff-add').onclick = () => {
    const n = $('#staff-name').value.trim();
    if(!n) return;
    S.clinic.staff.push({ name:n, role:$('#staff-role').value.trim() });
    $('#staff-name').value = ''; $('#staff-role').value = '';
    save(); renderSettings();
  };
  $('#staff-role').addEventListener('keydown', e => { if(e.key==='Enter') $('#btn-staff-add').click(); });

  $('#btn-export').onclick = exportJSON;
  $('#import-file').onchange = e => { if(e.target.files[0]) importJSON(e.target.files[0]); e.target.value=''; };
  $('#btn-wipe').onclick = () => {
    if(!confirm('登録したデータをすべて消します。元に戻せません。よろしいですか？')) return;
    localStorage.removeItem(KEY); S = blank(); save(); buildFY(); render(); setMsg('すべて消しました。');
  };
});
