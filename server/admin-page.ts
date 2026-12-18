/**
 * DEVELOPER PANEL PAGE (0.3.14), served at /admin when ADMIN_TOKEN is set. One self-contained page (no external
 * scripts or fonts). The admin key is typed in and kept in this tab's sessionStorage only; every request sends it in
 * the x-admin-token header to the same server. Changes apply to the live server at once.
 */
export const ADMIN_PAGE = String.raw`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>NULL · Developer panel</title>
<style>
:root{--bg:#070b08;--s:#0e1510;--s2:#131d16;--l:#1f2c23;--a:#b6f36b;--f:#eef5ea;--m:#93a497;--d:#5f6f63;--up:#7fe0a0;--dn:#ff7f86;--gold:#edca77}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--f);font:14px/1.45 Inter,system-ui,sans-serif}
button,input,select,textarea{font:inherit;color:inherit}a{color:var(--a)}
.top{display:flex;align-items:center;gap:14px;padding:10px 18px;border-bottom:1px solid var(--l);background:#0a0f0b;position:sticky;top:0;z-index:5}
.top b{letter-spacing:.3em}.top .mk{color:var(--a);font-weight:800}.top .sv{margin-left:auto;color:var(--m);font-size:12px}
nav{display:flex;gap:4px;padding:8px 18px;border-bottom:1px solid var(--l);flex-wrap:wrap}
nav button{background:none;border:1px solid transparent;border-radius:8px;padding:6px 12px;color:var(--m);cursor:pointer}nav button.on{border-color:var(--l);background:var(--s);color:var(--a)}
main{padding:18px;max-width:1300px;margin:0 auto}
.card{background:var(--s);border:1px solid var(--l);border-radius:12px;padding:14px;margin-bottom:14px}
.card h3{margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--m)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.stat{background:var(--s2);border-radius:10px;padding:10px}.stat span{display:block;font-size:11px;color:var(--m)}.stat b{font-size:22px}
.btn{background:var(--s2);border:1px solid var(--l);border-radius:8px;padding:6px 12px;cursor:pointer}.btn:hover{border-color:var(--a)}
.btn.p{background:var(--a);color:#0b1406;border-color:var(--a);font-weight:700}.btn.r{color:var(--dn);border-color:#5a262b}.btn:disabled{opacity:.4;cursor:default}
input,select,textarea{background:var(--s2);border:1px solid var(--l);border-radius:8px;padding:7px 10px}textarea{width:100%;min-height:70px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}.row label{color:var(--m);font-size:12px}
table{width:100%;border-collapse:collapse}td,th{padding:7px 8px;border-bottom:1px solid var(--l);text-align:left;font-size:13px}th{color:var(--m);font-weight:600;font-size:11px;text-transform:uppercase}
tr.click{cursor:pointer}tr.click:hover{background:var(--s2)}
.tag{display:inline-block;padding:1px 7px;border-radius:5px;font-size:11px;border:1px solid var(--l);color:var(--m)}.tag.g{color:var(--a);border-color:#3f6b2a}.tag.r{color:var(--dn);border-color:#5a262b}.tag.y{color:var(--gold);border-color:#6b5a2a}
.up{color:var(--up)}.dn{color:var(--dn)}.dim{color:var(--m)}.mono{font-family:ui-monospace,Menlo,monospace}
.two{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:14px}@media(max-width:900px){.two{grid-template-columns:1fr}}
.toast{position:fixed;right:18px;bottom:18px;background:#1a2a1d;border:1px solid #3f6b2a;border-radius:10px;padding:10px 14px;max-width:420px;z-index:20}.toast.bad{border-color:#6b2a2f;color:#ffc2c6}
.login{max-width:380px;margin:12vh auto;text-align:center}.login input{width:100%;margin:12px 0}
.log li{padding:4px 0;border-bottom:1px solid var(--l);font-size:13px;list-style:none}.log{padding:0;margin:0}
.hidden{display:none}
</style></head><body>
<div id="login" class="login card"><div class="mk" style="font-size:28px;color:var(--a)">//</div><h2>NULL developer panel</h2><p class="dim">Enter the server's admin key (ADMIN_TOKEN).</p>
<input id="key" type="password" placeholder="Admin key" autocomplete="off"><button class="btn p" id="go" style="width:100%">Open panel</button><p id="lerr" class="dn"></p></div>
<div id="app" class="hidden">
<div class="top"><span class="mk">//</span><b>NULL</b><span class="dim">Developer panel</span><span class="sv" id="sv"></span><button class="btn" id="out">Lock</button></div>
<nav id="tabs"><button data-t="overview" class="on">Overview</button><button data-t="players">Players</button><button data-t="cups">Cups &amp; Championship</button><button data-t="messages">Messages</button><button data-t="log">Audit log</button></nav>
<main>
<section data-p="overview"><div class="card"><h3>Server</h3><div class="grid" id="ov"></div></div><div class="two"><div class="card"><h3>Pending championship payouts</h3><div id="pay"></div></div><div class="card"><h3>Recent admin actions</h3><ul class="log" id="ovlog"></ul></div></div></section>
<section data-p="players" class="hidden"><div class="card"><div class="row"><input id="q" placeholder="Search callsign, email or id" style="flex:1;min-width:220px"><select id="pf"><option value="all">Everyone</option><option value="online">Online</option><option value="supporters">Supporters</option><option value="banned">Banned</option><option value="guests">Guests</option></select><button class="btn p" id="qs">Search</button></div><div id="plist"></div></div><div id="pdetail"></div></section>
<section data-p="cups" class="hidden"><div class="two"><div class="card"><h3>New cup</h3>
<div class="row"><label>Type</label><select id="ctype"><option value="cup">Clan Cup (Supporters, trophies)</option><option value="champ">Monthly Championship (cash prize)</option></select></div>
<div class="row"><input id="cname" placeholder="Name" style="flex:1"><select id="csize"><option>4</option><option selected>8</option></select><label>clans</label></div>
<div class="row"><label>Starts</label><input id="cstart" type="datetime-local"></div>
<div id="champf" class="hidden"><div class="row"><label>Prize</label><input id="camt" type="number" min="1" step="1" placeholder="500" style="width:110px"><select id="ccur"><option>AUD</option><option>USD</option><option>EUR</option><option>GBP</option></select><input id="cspon" placeholder="Sponsor (optional)"></div><textarea id="cterms" placeholder="Championship terms: who pays, how and when, 18+, free entry route…"></textarea></div>
<div class="row"><button class="btn p" id="cmake">Create</button></div></div>
<div class="card"><h3>How cups run</h3><p class="dim">Rounds last 24 hours from the start time. A clan scores the profit of its best 3 players from online ranked matches in the round. Dates and details can be changed until a cup starts. Cancelling gives no prizes. Pay championship winners outside the game, then mark the payout paid here.</p></div></div>
<div class="card"><h3>All cups</h3><div id="clist"></div></div></section>
<section data-p="messages" class="hidden"><div class="card"><h3>Message everyone</h3><p class="dim">Shows in the game for everyone online now, and for everyone else the next time they sign in.</p><textarea id="bc" maxlength="500" placeholder="e.g. Server maintenance at 9 PM AWST tonight."></textarea><div class="row"><button class="btn p" id="bcs">Send to everyone</button></div></div>
<div class="card"><h3>Message one player</h3><p class="dim">Search a player in the Players tab and use "Send message", or type their callsign here.</p><div class="row"><input id="mto" placeholder="Callsign"><input id="mtx" placeholder="Message" style="flex:1" maxlength="500"><button class="btn p" id="mts">Send</button></div></div></section>
<section data-p="log" class="hidden"><div class="card"><h3>Audit log</h3><ul class="log" id="log"></ul></div></section>
</main></div>
<div id="toast" class="toast hidden"></div>
<script>
const $=(s)=>document.querySelector(s);const esc=(s)=>String(s??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let KEY=sessionStorage.getItem('null.admin')||'';{const m=/[#&]key=([0-9a-f]{16,128})/.exec(location.hash);if(m){KEY=m[1];sessionStorage.setItem('null.admin',KEY);history.replaceState(null,'',location.pathname)}}
const money=(n)=>(n<0?'-':n>0?'+':'')+'$'+Math.abs(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const when=(s)=>s?new Date(s).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'—';
function toast(t,bad){const e=$('#toast');e.textContent=t;e.className='toast'+(bad?' bad':'');clearTimeout(e._t);e._t=setTimeout(()=>e.className='toast hidden',4500)}
async function api(path,body){const r=await fetch('/api/admin/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-admin-token':KEY},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('Error '+r.status));return j}
async function act(path,body,msg){try{const j=await api(path,body);if(msg)toast(typeof msg==='function'?msg(j):msg);return j}catch(e){toast(e.message,true);throw e}}
async function login(){try{KEY=$('#key').value.trim()||KEY;await api('overview');sessionStorage.setItem('null.admin',KEY);$('#login').classList.add('hidden');$('#app').classList.remove('hidden');show('overview')}catch(e){$('#lerr').textContent=e.message==='Not found.'?'Wrong key, or ADMIN_TOKEN is not set on the server.':e.message}}
$('#go').onclick=login;$('#key').onkeydown=(e)=>{if(e.key==='Enter')login()};$('#out').onclick=()=>{sessionStorage.removeItem('null.admin');location.reload()};
document.querySelectorAll('#tabs button').forEach((b)=>b.onclick=()=>show(b.dataset.t));
function show(t){document.querySelectorAll('#tabs button').forEach((b)=>b.classList.toggle('on',b.dataset.t===t));document.querySelectorAll('[data-p]').forEach((s)=>s.classList.toggle('hidden',s.dataset.p!==t));({overview:loadOverview,players:loadPlayers,cups:loadCups,log:loadLog,messages:()=>{}})[t]()}
function logList(items){return items.length?items.map((e)=>'<li><span class="dim mono">'+esc(when(e.at))+'</span> <b>'+esc(e.action)+'</b> '+(e.target?'<span class="mono dim">'+esc(e.target)+'</span> ':'')+esc(e.detail||'')+'</li>').join(''):'<li class="dim">Nothing yet.</li>'}
async function loadOverview(){const o=await api('overview');$('#sv').textContent=o.server.name+' · season '+o.server.season;
const s=[['Online now',o.server.online],['In queue',o.server.queued],['Live matches',o.server.rooms],['Accounts',o.accounts],['Guests',o.guests],['Supporters',o.supporters],['Banned',o.banned],['Cups open',o.cups.open],['Cups running',o.cups.running],['Cups finished',o.cups.done]];
$('#ov').innerHTML=s.map(([k,v])=>'<div class="stat"><span>'+k+'</span><b>'+v+'</b></div>').join('');
$('#pay').innerHTML=o.pendingPayouts.length?'<table><tr><th>Cup</th><th>Clan</th><th>Amount</th><th></th></tr>'+o.pendingPayouts.map((p)=>'<tr><td>'+esc(p.cup)+'</td><td>['+esc(p.tag)+']</td><td>'+esc(p.currency)+' '+p.amount+'</td><td><button class="btn" data-paid="'+esc(p.cupId)+'|'+esc(p.tag)+'">Mark paid</button></td></tr>').join('')+'</table>':'<p class="dim">None.</p>';
$('#pay').querySelectorAll('[data-paid]').forEach((b)=>b.onclick=async()=>{const [cupId,tag]=b.dataset.paid.split('|');await act('payout',{cupId,tag},'Marked paid.');loadOverview()});
$('#ovlog').innerHTML=logList(o.audit)}
$('#qs').onclick=loadPlayers;$('#q').onkeydown=(e)=>{if(e.key==='Enter')loadPlayers()};$('#pf').onchange=loadPlayers;
async function loadPlayers(){const j=await api('players?q='+encodeURIComponent($('#q').value)+'&filter='+$('#pf').value);
$('#plist').innerHTML='<p class="dim">'+j.total+' found'+(j.total>100?', showing 100':'')+'</p><table><tr><th>Player</th><th>Status</th><th>Rank</th><th>Seasonal Bank</th><th>Matches</th><th>Last seen</th></tr>'+j.players.map((p)=>'<tr class="click" data-id="'+esc(p.playerId)+'"><td><b>'+esc(p.callsign)+'</b> '+(p.guest?'<span class="tag">guest</span>':'')+(p.supporter&&p.supporter.active?' <span class="tag g">supporter</span>':'')+(p.banned?' <span class="tag r">banned</span>':'')+'<div class="dim">'+esc(p.email||p.playerId)+'</div></td><td>'+(p.online?(p.inMatch?'<span class="tag g">in match</span>':'<span class="tag g">online</span>'):'<span class="dim">offline</span>')+'</td><td>'+esc(p.rank||'—')+'</td><td class="mono '+(p.bank>=0?'up':'dn')+'">'+money(p.bank)+'</td><td>'+p.seasonMatches+' <span class="dim">/ '+p.matches+'</span></td><td class="dim">'+esc(when(p.lastSeen))+'</td></tr>').join('')+'</table>';
$('#plist').querySelectorAll('tr.click').forEach((r)=>r.onclick=()=>loadPlayer(r.dataset.id))}
async function loadPlayer(id){const p=await api('player?id='+encodeURIComponent(id));const a=p.account;
$('#pdetail').innerHTML='<div class="two"><div class="card"><h3>'+esc(p.callsign)+(p.online?' · online':'')+'</h3>'+
'<div class="grid"><div class="stat"><span>Seasonal Bank</span><b class="'+(p.bank>=0?'up':'dn')+'">'+money(p.bank)+'</b></div><div class="stat"><span>Rank</span><b>'+esc(p.rank||'—')+'</b></div><div class="stat"><span>Season matches</span><b>'+p.seasonMatches+'</b></div><div class="stat"><span>Lifetime</span><b>'+p.matches+'</b></div></div>'+
'<p class="dim">'+(a?'Email '+esc(a.email)+' · joined '+esc(when(a.createdAt))+' · '+a.sessions+' signed-in devices · '+a.friends+' friends':'Guest player (no account)')+'<br>Player id <span class="mono">'+esc(p.playerId)+'</span>'+(a?' · account <span class="mono">'+esc(a.id)+'</span>':'')+'</p>'+
(p.supporter?'<p>Supporter: '+(p.supporter.active?'<span class="tag g">active</span> until '+esc(when(p.supporter.until))+' ('+esc(p.supporter.source)+')':'<span class="tag">no</span>')+'</p>':'')+
(p.banned?'<p><span class="tag r">Banned</span> '+esc(p.banned.reason)+(p.banned.until?' · until '+esc(when(p.banned.until)):' · permanent')+'</p>':'')+
'<h3 style="margin-top:14px">Money (Seasonal Bank)</h3><div class="row"><input id="bd" type="number" step="0.01" placeholder="+500 or -250" style="width:140px"><input id="br" placeholder="Reason (kept on record)" style="flex:1"><button class="btn p" id="bgo">Apply</button></div>'+
'<h3 style="margin-top:14px">Message</h3><div class="row"><input id="pm" placeholder="Message to '+esc(p.callsign)+'" style="flex:1" maxlength="500"><button class="btn p" id="pmgo">Send message</button></div>'+
(a?'<h3 style="margin-top:14px">Supporter</h3><div class="row"><input id="sd" type="number" value="30" style="width:90px"><label>days</label><button class="btn" id="sgo">Grant / extend</button><button class="btn r" id="send">End now</button></div>':'')+
'<h3 style="margin-top:14px">Moderation</h3><div class="row"><input id="mr" placeholder="Reason" style="flex:1"><input id="mdays" type="number" placeholder="Days (empty = permanent)" style="width:190px"></div><div class="row">'+(p.banned?'<button class="btn" id="unban">Unban</button>':'<button class="btn r" id="ban">Ban</button>')+'<button class="btn" id="kick"'+(p.online?'':' disabled')+'>Kick (disconnect)</button>'+(a?'<button class="btn" id="pw">Reset password</button>':'')+'</div>'+
'<div class="row"><input id="rn" placeholder="New callsign"><button class="btn" id="rngo">Rename</button></div>'+
'<div class="row"><input id="del" placeholder="Type '+esc(p.callsign)+' to delete"><button class="btn r" id="delgo">Delete player</button></div></div>'+
'<div><div class="card"><h3>Recent matches</h3>'+(p.history.length?'<table><tr><th>When</th><th>Format</th><th>Place</th><th>Profit</th></tr>'+p.history.map((h)=>'<tr><td class="dim">'+esc(when(h.at))+'</td><td>'+esc(h.format)+' · '+esc(h.preset)+'</td><td>'+h.placement+'/'+h.of+'</td><td class="mono '+(h.profit>=0?'up':'dn')+'">'+money(h.profit)+'</td></tr>').join('')+'</table>':'<p class="dim">No online matches yet.</p>')+'</div>'+
'<div class="card"><h3>Money adjustments</h3>'+(p.adjustments.length?'<ul class="log">'+p.adjustments.map((x)=>'<li><span class="dim">'+esc(when(x.at))+'</span> <b class="'+(x.delta>=0?'up':'dn')+'">'+money(x.delta)+'</b> '+esc(x.reason)+'</li>').join('')+'</ul>':'<p class="dim">None.</p>')+'</div>'+
'<div class="card"><h3>Cups, trophies, messages</h3><p>'+(p.cups.map((c)=>esc(c.name)+' ['+esc(c.tag)+'] <span class="tag">'+esc(c.status)+'</span>').join('<br>')||'<span class="dim">No cups.</span>')+'</p><p>'+(p.trophies.map((t)=>'<span class="tag y">'+esc(t.title)+' · '+esc(t.cup)+'</span>').join(' ')||'<span class="dim">No trophies.</span>')+'</p><ul class="log">'+(p.inbox.slice(0,8).map((m)=>'<li><span class="dim">'+esc(when(m.at))+(m.delivered?' · read':' · waiting')+'</span> '+esc(m.text)+'</li>').join('')||'<li class="dim">No messages.</li>')+'</ul></div>'+
'<div class="card"><h3>Admin history</h3><ul class="log">'+logList(p.audit)+'</ul></div></div></div>';
const re=()=>loadPlayer(id);const pid=p.playerId;
$('#bgo').onclick=async()=>{await act('player/bank',{playerId:pid,delta:Number($('#bd').value),reason:$('#br').value},(j)=>'Seasonal Bank is now '+money(j.bank.net));re()};
$('#pmgo').onclick=async()=>{await act('message',{playerId:pid,text:$('#pm').value},(j)=>j.live?'Delivered now.':'Saved: they will see it next time they sign in.');re()};
if(a){$('#sgo').onclick=async()=>{await act('player/supporter',{playerId:pid,days:Number($('#sd').value)},'Supporter updated.');re()};$('#send').onclick=async()=>{await act('player/supporter',{playerId:pid,days:0},'Supporter ended.');re()};
$('#pw').onclick=async()=>{if(!confirm('Reset '+p.callsign+"'s password? They will be signed out everywhere."))return;const j=await act('player/password',{playerId:pid});prompt('Temporary password (shown once). Send it to the player privately:',j.temporaryPassword);re()}}
if($('#ban'))$('#ban').onclick=async()=>{await act('player/ban',{playerId:pid,reason:$('#mr').value,days:$('#mdays').value?Number($('#mdays').value):null},'Banned.');re()};
if($('#unban'))$('#unban').onclick=async()=>{await act('player/unban',{playerId:pid},'Unbanned.');re()};
$('#kick').onclick=async()=>{await act('player/kick',{playerId:pid,reason:$('#mr').value},'Disconnected.');re()};
$('#rngo').onclick=async()=>{await act('player/rename',{playerId:pid,callsign:$('#rn').value},'Renamed.');re()};
$('#delgo').onclick=async()=>{if(!confirm('Delete '+p.callsign+' permanently? This cannot be undone.'))return;await act('player/delete',{playerId:pid,confirm:$('#del').value},'Deleted.');$('#pdetail').innerHTML='';loadPlayers()};
$('#pdetail').scrollIntoView({behavior:'smooth'})}
const localIso=(d)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
$('#cstart').value=localIso(new Date(Date.now()+86400000));
$('#ctype').onchange=()=>$('#champf').classList.toggle('hidden',$('#ctype').value!=='champ');
$('#cmake').onclick=async()=>{const champ=$('#ctype').value==='champ';const body={name:$('#cname').value||undefined,size:Number($('#csize').value),startsAt:new Date($('#cstart').value).toISOString()};
if(champ)await act('championship',{...body,amount:Number($('#camt').value),currency:$('#ccur').value,terms:$('#cterms').value,sponsor:$('#cspon').value||undefined},'Championship created.');else await act('cup/create',body,'Cup created.');loadCups()};
async function loadCups(){const j=await api('cups');
$('#clist').innerHTML=j.cups.length?j.cups.map((c)=>'<div class="card" style="background:var(--s2)"><div class="row"><b>'+esc(c.name)+'</b>'+(c.official?' <span class="tag y">Championship · '+esc(c.official.prize.label)+'</span>':'')+' <span class="tag '+(c.status==='running'?'g':c.status==='cancelled'?'r':'')+'">'+esc(c.status)+'</span><span class="dim">'+c.entries.length+'/'+c.size+' clans · starts '+esc(when(c.startsAt))+' · host '+esc(c.hostName)+'</span></div>'+
'<div class="row">'+c.entries.map((e)=>'<span class="tag" style="color:'+esc(e.color)+'">['+esc(e.tag)+'] '+esc(e.name)+' · '+e.members.map(esc).join(', ')+(c.status==='open'?' <a href="#" data-rm="'+esc(c.id)+'|'+esc(e.tag)+'">remove</a>':'')+'</span>').join(' ')+'</div>'+
(c.status==='open'?'<div class="row"><input data-f="name" value="'+esc(c.name)+'"><select data-f="size"><option'+(c.size===4?' selected':'')+'>4</option><option'+(c.size===8?' selected':'')+'>8</option></select><input data-f="startsAt" type="datetime-local" value="'+localIso(new Date(c.startsAt))+'">'+(c.official?'<input data-f="amount" type="number" value="'+c.official.prize.amount+'" style="width:110px">':'')+'<button class="btn p" data-save="'+esc(c.id)+'">Save changes</button><button class="btn r" data-cancel="'+esc(c.id)+'">Cancel cup</button></div>':'')+
(c.status==='running'?'<div class="row"><button class="btn r" data-cancel="'+esc(c.id)+'">Cancel cup</button><span class="dim">Round '+c.rounds.length+' ends '+esc(when(c.rounds[c.rounds.length-1].endsAt))+'</span></div>':'')+
(c.official&&c.official.payouts?c.official.payouts.map((p)=>'<div class="row">Payout ['+esc(p.tag)+'] '+esc(c.official.prize.currency)+' '+p.amount+' ('+p.perPlayer+' each to '+p.members.map(esc).join(', ')+') · '+(p.status==='paid'?'<span class="tag g">paid</span>':'<button class="btn" data-paid="'+esc(c.id)+'|'+esc(p.tag)+'">Mark paid</button>')+'</div>').join(''):'')+'</div>').join(''):'<p class="dim">No cups yet.</p>';
$('#clist').querySelectorAll('[data-save]').forEach((b)=>b.onclick=async()=>{const box=b.closest('.card');const body={cupId:b.dataset.save};box.querySelectorAll('[data-f]').forEach((i)=>{body[i.dataset.f]=i.dataset.f==='startsAt'?new Date(i.value).toISOString():i.dataset.f==='size'||i.dataset.f==='amount'?Number(i.value):i.value});await act('cup/update',body,'Saved. Players see it straight away.');loadCups()});
$('#clist').querySelectorAll('[data-cancel]').forEach((b)=>b.onclick=async()=>{if(!confirm('Cancel this cup? No prizes are given.'))return;await act('cup/cancel',{cupId:b.dataset.cancel},'Cup cancelled.');loadCups()});
$('#clist').querySelectorAll('[data-rm]').forEach((a)=>a.onclick=async(e)=>{e.preventDefault();const [cupId,tag]=a.dataset.rm.split('|');await act('cup/remove-entry',{cupId,tag},'Clan removed.');loadCups()});
$('#clist').querySelectorAll('[data-paid]').forEach((b)=>b.onclick=async()=>{const [cupId,tag]=b.dataset.paid.split('|');await act('payout',{cupId,tag},'Marked paid.');loadCups()})}
$('#bcs').onclick=async()=>{if(!confirm('Send this to every player?'))return;await act('message',{all:true,text:$('#bc').value},(j)=>'Sent. '+j.live+' online now saw it.');$('#bc').value=''};
$('#mts').onclick=async()=>{const j=await api('players?q='+encodeURIComponent($('#mto').value));const p=j.players.find((x)=>x.callsign.toLowerCase()===$('#mto').value.trim().toLowerCase());if(!p)return toast('No player with that callsign.',true);await act('message',{playerId:p.playerId,text:$('#mtx').value},(r)=>r.live?'Delivered now.':'Saved for their next sign-in.');$('#mtx').value=''};
async function loadLog(){const j=await api('audit');$('#log').innerHTML=logList(j.audit)}
if(KEY)login();
</script></body></html>`;
