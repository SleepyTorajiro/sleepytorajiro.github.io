export const adminPage = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ランキング管理</title>
<style>
body{margin:0 auto;max-width:640px;padding:20px 16px;background:#0f4e48;color:#fff4da;font:16px/1.5 system-ui,sans-serif}
h1{font-size:24px;margin:0 0 16px}form,nav{display:flex;gap:8px;margin-bottom:12px}
input,button{font:inherit;min-height:44px;border-radius:10px;border:0;padding:8px 14px}input{flex:1;min-width:0}
button{background:#ffc93c;color:#24140f;font-weight:700;cursor:pointer}td button{background:#d5371f;color:#fff;min-height:36px;padding:4px 12px}
table{width:100%;border-collapse:collapse}td{padding:6px 4px;border-top:1px solid #ffffff30}td:last-child{text-align:right}
</style></head><body>
<h1>ランキング管理</h1>
<form id="f"><input id="k" type="password" placeholder="管理パスワード" aria-label="管理パスワード" autocomplete="current-password"><button>表示</button></form>
<nav><button id="day">今日</button><button id="all">歴代</button></nav>
<p id="m">パスワードを入れて「表示」を押してください。</p><table id="t"></table>
<script>{
const $ = id => document.getElementById(id); let period = 'today';
async function call(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': encodeURIComponent($('k').value) }, body: body && JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw Error(d.error); return d;
}
async function show() {
  try {
    const { rows } = await call('/admin/list?period=' + period);
    $('m').textContent = (period === 'all' ? '歴代' : '今日') + '：' + rows.length + '件';
    $('t').replaceChildren(...rows.map(r => {
      const tr = document.createElement('tr');
      for (const v of [r.rank + '位', r.name, (r.score / 100).toFixed(2) + '%', r.tosses + '回']) tr.insertCell().textContent = v;
      const b = document.createElement('button'); b.textContent = '削除';
      b.onclick = async () => { if (b.dataset.sure) { try { await call('/admin/remove', { player: r.player }); show(); } catch (e) { $('m').textContent = e.message; } } else { b.dataset.sure = 1; b.textContent = '本当に削除'; } };
      tr.insertCell().append(b); return tr;
    }));
  } catch (e) { $('m').textContent = e.message; $('t').replaceChildren(); }
}
$('f').onsubmit = e => { e.preventDefault(); show(); };
$('day').onclick = () => { period = 'today'; show(); }; $('all').onclick = () => { period = 'all'; show(); };
}</script></body></html>`;
