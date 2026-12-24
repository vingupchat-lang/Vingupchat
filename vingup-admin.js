/* Remote config (for everyone) + Owner Admin Panel (staff only). Needs vingup-api.js. */
(function(){
const E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=s=>document.querySelector(s);
const sb=()=>window.VA&&VA.sb;
const verNum=v=>String(v||'0').split('.').map(n=>parseInt(n)||0);
const verLt=(a,b)=>{a=verNum(a);b=verNum(b);for(let i=0;i<4;i++){if((a[i]||0)!==(b[i]||0))return(a[i]||0)<(b[i]||0)}return false};
const toastS=m=>{const f=q('#frame');if(!f)return;const e=document.createElement('div');e.className='toast';e.textContent=m;f.appendChild(e);setTimeout(()=>e.remove(),2600)};

/* ---------- remote config ---------- */
const RC={cfg:{},
  async load(){try{const{data}=await sb().from('app_config').select('key,value');(data||[]).forEach(r=>RC.cfg[r.key]=r.value)}catch(e){}},
  flag(k){const f=RC.cfg.flags;return!f||f[k]!==false},
  limit(k,d){const l=RC.cfg.limits||{};return l[k]!=null?+l[k]:d},
  block(title,msg){let o=q('#rcblock');if(!o){o=document.createElement('div');o.id='rcblock';o.style.cssText='position:absolute;inset:0;z-index:9990;background:var(--bg,#0c0618);color:var(--fg,#fff);display:grid;place-items:center;text-align:center;padding:30px';(q('#frame')||document.body).appendChild(o)}o.innerHTML=`<div><h2 style="font:800 24px var(--disp,inherit);margin:0 0 8px">${E(title)}</h2><p style="color:var(--muted,#aaa)">${E(msg)}</p></div>`},
  async apply(){
    if(!window.VA||!VA.on)return;await RC.load();window.dispatchEvent(new Event('rcupdate'));const staff=VA.isStaff&&VA.isStaff();
    const old=q('#rcblock');if(old)old.remove();
    if(RC.cfg.maintenance===true&&!staff)return RC.block('Under maintenance','Vingup Chat will be back shortly.');
    const cur=(window.VINGUP_CONFIG||{}).APP_VERSION;if(verLt(cur,RC.cfg.min_version))return RC.block('Update required','Please update Vingup Chat to continue.');
    const b=RC.cfg.banner;if(b&&b.active&&b.text&&!q('#rcbanner')){const d=document.createElement('div');d.id='rcbanner';d.style.cssText='position:absolute;top:0;left:0;right:0;z-index:9980;padding:8px 36px 8px 12px;background:linear-gradient(90deg,#7c3aed,#c026d3);color:#fff;font-size:13px';d.innerHTML=E(b.text)+'<button style="position:absolute;right:8px;top:4px;color:#fff;font-size:18px" aria-label="Close">×</button>';d.querySelector('button').onclick=()=>d.remove();(q('#frame')||document.body).appendChild(d)}
    try{const{data}=await sb().from('broadcasts').select('*').order('created_at',{ascending:false}).limit(1);const m=data&&data[0];
      if(m&&localStorage.getItem('vc.bc')!==m.id){localStorage.setItem('vc.bc',m.id);if(window.sheet)sheet(`<h3>${E(m.title)}</h3><div class="sbody"><p>${E(m.body)}</p></div>`)}}catch(e){}
  }};
window.RC=RC;
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&window.VA&&VA.user&&Date.now()-(RC._t||0)>60000){RC._t=Date.now();RC.apply()}});

/* ---------- admin panel ---------- */
let tab='dash',sub='reports',root=null,ufil='all';const COLS='id,username,full_name,bio,role,is_banned,ban_until,shadowbanned,is_verified,is_deactivated';
const card=(t,v)=>`<div style="background:var(--card,#1a1230);border-radius:14px;padding:12px"><div style="font:800 20px var(--disp,inherit)">${E(v)}</div><small style="color:var(--muted,#aaa)">${E(t)}</small></div>`;
const row=(t,s,b)=>`<div style="padding:10px 0;border-bottom:1px solid var(--line,#2a2040)"><b>${t}</b>${s?`<div style="font-size:12px;color:var(--muted,#aaa);margin:2px 0 6px">${s}</div>`:''}<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${b||''}</div></div>`;
const bt=(l,a,id,x='')=>`<button class="btn ghost" style="padding:6px 12px;font-size:12px" data-ad="${a}" data-id="${E(id)}" ${x}>${l}</button>`;
const inp=(id,ph,v='',t='text')=>`<input id="${id}" type="${t}" placeholder="${E(ph)}" value="${E(v)}" style="flex:1;min-width:120px;height:40px;border-radius:12px;border:1px solid var(--line,#2a2040);background:transparent;color:inherit;padding:0 12px">`;
const chk=(id,l,on)=>`<label style="display:flex;justify-content:space-between;padding:8px 0"><span>${E(l)}</span><input type="checkbox" id="${id}" ${on?'checked':''}></label>`;
const val=id=>{const e=q('#'+id);return e?(e.type==='checkbox'?e.checked:e.value.trim()):''};
const sec=t=>`<h4 style="margin:16px 0 4px;font:700 14px var(--disp,inherit);color:var(--accent,#a78bfa)">${E(t)}</h4>`;
const MB=b=>(b/1048576).toFixed(1)+' MB';
const log=(a,t)=>sb().rpc('admin_log',{a,t:String(t||'')});
const setCfg=async(k,v)=>{const{error}=await sb().from('app_config').upsert({key:k,value:v,updated_at:new Date().toISOString()});if(error)throw new Error(error.message);RC.cfg[k]=v;await log('config:'+k,JSON.stringify(v).slice(0,80))};
const download=(name,data)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=name;a.click()};

const T={
async dash(){let s={};try{const r=await sb().rpc('admin_stats');s=r.data||{}}catch(e){}
  if(typeof s!=='object')s={};return`<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${[['Total users',s.users],['Daily active',s.dau],['Monthly active',s.mau],['Posts',s.posts],['Trending',s.reels],['Stories',s.stories],['Messages',s.messages],['Open reports',s.open_reports],['Storage used',MB(s.storage_bytes||0)],['Database size',MB(s.db_bytes||0)],['DB connections',s.connections],['Cache hit %',s.cache_hit_pct==null?'-':s.cache_hit_pct+'%'],['Longest running query',(s.longest_query_s||0)+' s'],['Revenue (paid orders)','₹'+Number(s.revenue||0).toLocaleString('en-IN')]].map(x=>card(x[0],x[1]==null?0:x[1])).join('')}</div><p style="font-size:12px;color:var(--muted,#aaa)">Server health is shown from the database (connections, cache hit rate, slow queries). Live CPU and memory graphs are in Supabase under Reports.</p>`},
async users(){let data=[];
  if(ufil==='sus'){const r=await sb().rpc('admin_suspicious');data=Array.isArray(r.data)?r.data:[]}
  else{let qy=sb().from('profiles').select(COLS).order('created_at',{ascending:false}).limit(40);if(ufil==='inactive')qy=qy.or('last_seen_at.is.null,last_seen_at.lt.'+new Date(Date.now()-30*864e5).toISOString());const r=await qy;data=r.data||[]}
  return`<div class="seg" style="margin-bottom:8px">${[['all','All'],['sus','Suspicious'],['inactive','Inactive 30d+']].map(x=>`<button class="${ufil===x[0]?'on':''}" data-ad="ufil" data-id="${x[0]}">${x[1]}</button>`).join('')}</div><div style="display:flex;gap:6px">${inp('uq','Search name or username')}<button class="btn" data-ad="usearch">Search</button></div><div id="ulist">${(data||[]).map(userRow).join('')}</div>`},
async mod(){let b='';
  if(sub==='reports'){const vr=await VA.admin.verifs().catch(()=>[]);const{data}=await sb().from('reports').select('*').eq('status','open').order('created_at',{ascending:false}).limit(50);const vrows=(vr||[]).map(x=>row('Verification request: '+E(x.full_name)+(x.profiles&&x.profiles.is_founder?' <span style="color:#f59e0b">Founder (priority)</span>':''),E(x.reason),bt('Approve','vok',x.id,'data-u="'+x.user_id+'"')+bt('Reject','vno',x.id,'data-u="'+x.user_id+'"'))).join('');
    b=vrows+(data||[]).map(r=>row((r.auto?'[Auto] ':'')+E(r.target_type)+': '+E(r.reason),E(r.target_id),bt('Dismiss','rres',r.id,'data-s="dismissed"')+(r.target_type==='post'?bt('Hide post','rhide',r.target_id,'data-r="'+r.id+'"')+bt('Delete post','rdel',r.target_id,'data-r="'+r.id+'"'):'')+(r.target_type==='user'?bt('Ban user','rban',r.target_id,'data-r="'+r.id+'"'):''))).join('')||'<p>No open reports.</p>'}
  else if(sub==='words'){const{data}=await sb().from('banned_words').select('word').order('word');b=`<div style="display:flex;gap:6px">${inp('bw','Add banned word or #hashtag')}<button class="btn" data-ad="wadd">Add</button></div>`+(data||[]).map(w=>row(E(w.word),'',bt('Remove','wdel',w.word))).join('')}
  else if(sub==='flag'){const since=new Date(Date.now()-864e5).toISOString();const{data}=await sb().from('posts').select('id,body,media_url,media_type,created_at,profiles!posts_user_id_fkey(username,created_at)').not('media_url','is',null).gte('created_at',since).order('created_at',{ascending:false}).limit(40);
    b='<p style="font-size:12px;color:var(--muted,#aaa)">Uploads from the last 24 hours, newest first. Review and hide anything unsafe.</p>'+(data||[]).map(p=>row('@'+E(p.profiles&&p.profiles.username)+' '+(p.profiles&&Date.now()-new Date(p.profiles.created_at)<864e5?'<span style="color:#f59e0b">new account</span>':''),`<a href="${E(p.media_url)}" target="_blank" rel="noopener" style="color:var(--accent,#a78bfa)">Open media</a> ${E((p.body||'').slice(0,80))}`,bt('Hide','rhide',p.id)+bt('Delete','rdel',p.id)+(p.media_type==='video'?bt('Scan audio','ascan',p.media_url):''))).join('')}
  else{const{data}=await sb().from('strikes').select('*').order('created_at',{ascending:false}).limit(40);
    b=`<div style="display:grid;gap:6px">${inp('sk_u','User ID')}<select id="sk_k" style="height:40px;border-radius:12px;background:transparent;color:inherit;border:1px solid var(--line,#2a2040);padding:0 8px"><option value="copyright">Copyright strike</option><option value="audio">Audio strike</option></select>${inp('sk_n','Note')}<button class="btn" data-ad="sadd">Add strike</button></div>`+(data||[]).map(s=>row(E(s.kind)+' strike',E(s.user_id)+' · '+E(s.note),bt('Remove','sdel',s.id))).join('')}
  return`<div class="seg" style="margin-bottom:8px;overflow:auto">${[['reports','Reports'],['words','Banned words'],['flag','New uploads'],['strikes','Strikes']].map(x=>`<button class="${sub===x[0]?'on':''}" data-ad="sub" data-id="${x[0]}">${x[1]}</button>`).join('')}</div>`+b},
async music(){const list=await VA.admin.musicList();const today=new Date().toISOString().slice(0,10);
  const sel=(id,opts)=>`<select id="${id}" style="height:40px;border-radius:12px;background:transparent;color:inherit;border:1px solid var(--line,#2a2040);padding:0 8px;flex:1;min-width:120px">${opts.map(o=>`<option value="${o[0]}">${o[1]}</option>`).join('')}</select>`;
  return sec('Add a track')+`<div style="display:grid;gap:6px"><div style="display:flex;gap:6px;flex-wrap:wrap">${inp('m_t','Title')}${inp('m_a','Artist')}</div><div style="display:flex;gap:6px;flex-wrap:wrap">${inp('m_g','Genre')}${inp('m_m','Mood')}${inp('m_d','Seconds','','number')}</div>
   <div style="display:flex;gap:6px;flex-wrap:wrap">${sel('m_s',[['free','Free (CC0, CC-BY, royalty-free)'],['commercial','Commercial B2B (needs licence approval)'],['original','Original / own work']])}${inp('m_lt','Licence name (e.g. CC-BY 4.0)')}</div>
   <div style="display:flex;gap:6px;flex-wrap:wrap">${inp('m_lu','Licence link (required for free tracks)')}${inp('m_at','Attribution text shown in Music credits')}</div>
   <div style="display:flex;gap:6px;flex-wrap:wrap">${inp('m_lc','Licensor / rights holder')}${inp('m_lr','Licence or contract reference')}${inp('m_ex','Licence expires','','date')}${inp('m_tr','Territories','Worldwide')}</div>
   <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input id="m_f" type="file" accept="audio/*" style="flex:1;min-width:140px">${inp('m_url','…or audio link (https)')}</div>
   <button class="btn lg" data-ad="madd">Add track (starts inactive)</button><p style="font-size:12px;color:var(--muted,#aaa);margin:0">New tracks are never visible to users until you approve the licence and activate them. Commercial tracks need licensor, reference and expiry date before approval.</p></div>`
  +sec('Library ('+list.length+')')+list.map(t=>{const exp=t.license_expires&&t.license_expires<today;
   const badge=(t.active&&t.license_status==='approved'&&!exp?'<span style="color:#22c55e">Live</span>':'<span style="color:#f59e0b">Not live</span>')+' · '+E(t.source)+' · licence '+E(t.license_status)+(exp?' · <span style="color:#f87171">EXPIRED</span>':'')+(t.license_expires?' · to '+E(t.license_expires):'');
   return row(E(t.title)+' <small style="color:var(--muted,#aaa)">'+E(t.artist)+'</small>',badge+(t.licensor?'<br>Licensor: '+E(t.licensor)+(t.license_ref?' · Ref: '+E(t.license_ref):''):''),
    bt('Preview','mprev',t.audio_url)+(t.license_status!=='approved'?bt('Approve licence','mappr',t.id):bt('Revoke approval','mrej',t.id))+(t.license_status==='pending'?bt('Reject','mrej2',t.id):'')+bt(t.active?'Deactivate':'Activate','mact',t.id,'data-a="'+(t.active?0:1)+'"')+bt('Delete','mdel',t.id))}).join('')},
async cfg(){await RC.load();const c=RC.cfg,f=c.flags||{},l=c.limits||{},bn=c.banner||{};
  return sec('App status')+chk('c_m','Maintenance mode (blocks everyone except staff)',c.maintenance===true)+`<div style="display:flex;gap:6px;align-items:center"><span>Minimum app version</span>${inp('c_v','e.g. 39.3',c.min_version||'0')}</div>`+sec('Feature flags')+['reels','live','dms','stories'].map(k=>chk('f_'+k,'Enable '+(k==='reels'?'Trending':k),f[k]!==false)).join('')+sec('Not launched yet (off = users see Coming soon)')+chk('f_music','Music and songs (needs music licences)',f.music===true)+chk('f_trending','Trending short videos',f.trending===true)+chk('f_videos','Video uploads and anything with audio + video',f.videos===true)+chk('f_promotions','Promotions (boost posts)',f.promotions===true)+chk('f_payouts','Creator payouts',f.payouts===true)+sec('Upload limits (max video seconds, max file MB)')+`<div style="display:flex;gap:6px">${inp('l_s','Max video seconds',l.max_video_s||60,'number')}${inp('l_m','Max file MB',l.max_mb||50,'number')}</div>`+sec('In-app banner')+chk('b_a','Show banner',bn.active)+inp('b_t','Banner text',bn.text||'')+`<button class="btn lg" style="width:100%;margin-top:12px" data-ad="cfgsave">Save configuration</button>`+sec('Announcement to all users')+`<div style="display:grid;gap:6px">${inp('bc_t','Title')}${inp('bc_b','Message')}${chk('bc_p','Also send as push notification',true)}<button class="btn" data-ad="bcsend">Send announcement</button></div><p style="font-size:12px;color:var(--muted,#aaa)">Always shown as a popup when users open the app. Push goes to devices that turned on notifications (web push; set the VAPID keys first).</p>`},
async money(){const ads=RC.cfg.ads||{},pr=RC.cfg.pricing||{};
  const[bq,pq,tq]=await Promise.all([sb().from('boost_requests').select('*').order('created_at',{ascending:false}).limit(30),sb().from('payout_requests').select('*').order('created_at',{ascending:false}).limit(40),sb().from('subscription_tiers').select('*')]);
  return sec('Ads')+chk('a_e','Ads enabled',ads.enabled)+inp('a_p','Placements (comma separated)',ads.placements||'')+sec('Pricing')+`<div style="display:flex;gap:6px;flex-wrap:wrap">${inp('p_b','Boost ₹/day',pr.boost_per_day_inr,'number')}${inp('p_c','Coin price ₹',pr.coin_price_inr,'number')}${inp('p_g','Gift commission %',pr.gift_commission_pct,'number')}</div><button class="btn lg" style="width:100%;margin:10px 0" data-ad="moneysave">Save ads and pricing</button>`
   +sec('Boost approval queue')+((bq.data||[]).map(b=>row('₹'+b.budget_inr+' · '+E(b.status),'post '+E(b.post_id),b.status==='pending'?bt('Approve','bok',b.id)+bt('Reject','bno',b.id):'')).join('')||'<p>None.</p>')
   +sec('Creator payout requests')+((pq.data||[]).map(p=>row('₹'+p.amount_inr+' · '+E(p.status),E(p.user_id)+' · '+new Date(p.created_at).toLocaleDateString(),(p.status==='pending'?bt('Approve','pok',p.id)+bt('Reject','pno',p.id):'')+(p.status==='approved'?bt('Pay now (UPI)','ppay',p.id)+bt('Mark paid','ppaid',p.id):''))).join('')||'<p>None.</p>')
   +sec('Subscription tiers')+`<div style="display:flex;gap:6px;flex-wrap:wrap">${inp('t_n','Tier name')}${inp('t_p','₹ / month','','number')}${inp('t_d','Perks')}<button class="btn" data-ad="tadd">Add</button></div>`+((tq.data||[]).map(t=>row(E(t.name)+' · ₹'+t.price_inr,E(t.perks)+(t.active?'':' · off'),bt(t.active?'Turn off':'Turn on','ttog',t.id,'data-a="'+(t.active?0:1)+'"')+bt('Delete','tdel',t.id))).join(''))},
async sys(){let st={};try{st=await VA.fn('integration-status',{})}catch(e){st={_err:e.message}}
  const[i,a,l]=await Promise.all([sb().from('integrations').select('*'),sb().from('audit_log').select('*').order('created_at',{ascending:false}).limit(40),sb().from('legal_docs').select('*')]);
  const doc=(l.data||[]).find(d=>d.slug===(S_doc))||(l.data||[])[0]||{slug:'terms',body:''};
  return sec('Secrets status (live check)')+(st._err?`<p style="font-size:12px">Deploy the integration-status function to see this. (${E(st._err)})</p>`:Object.keys(st).map(k=>row(E(k),'',`<span style="color:${st[k]?'#22c55e':'#f59e0b'}">${st[k]?'Configured':'Missing'}</span>`)).join(''))+sec('Integrations (names and status only)')+`<div style="display:flex;gap:6px;flex-wrap:wrap">${inp('i_n','Service name (e.g. Razorpay)')}${inp('i_s','Status (on/off)')}${inp('i_t','Note')}<button class="btn" data-ad="iadd">Save</button></div><p style="font-size:12px;color:var(--muted,#aaa)">Keep real API keys in Supabase: Edge Functions > Secrets. Never save them here.</p>`+(i.data||[]).map(x=>row(E(x.name)+' · '+E(x.status),E(x.note),bt('Remove','idel',x.name))).join('')
   +sec('Legal documents')+`<div class="seg" style="margin-bottom:8px">${(l.data||[]).map(d=>`<button class="${d.slug===doc.slug?'on':''}" data-ad="doc" data-id="${d.slug}">${E(d.title)}</button>`).join('')}</div><textarea id="lg_b" style="width:100%;height:160px;border-radius:12px;border:1px solid var(--line,#2a2040);background:transparent;color:inherit;padding:10px">${E(doc.body)}</textarea><button class="btn lg" style="width:100%;margin-top:8px" data-ad="docsave" data-id="${doc.slug}">Save document</button>`
   +sec('Backup and export')+`<div style="display:flex;gap:6px;flex-wrap:wrap">${['profiles','posts','reports','orders','payout_requests'].map(t=>bt('Export '+t,'export',t)).join('')}${bt('Export everything','exportall','all')}</div><p style="font-size:12px;color:var(--muted,#aaa)">Private messages are never included in exports. Full database backups and point-in-time restore: Supabase dashboard > Database > Backups.</p>`
   +sec('Admin activity log')+(a.data||[]).map(x=>row(E(x.action),E(x.target)+' · '+new Date(x.created_at).toLocaleString(),'')).join('')}
};
let S_doc=null;
function userRow(u){const st=(u.is_banned?'banned ':'')+(u.ban_until&&new Date(u.ban_until)>new Date()?'suspended ':'')+(u.shadowbanned?'shadowbanned ':'')+(u.is_deactivated?'deactivated ':'')+(u.reports!=null?'· '+u.reports+' reports, blocked by '+u.blocked_by:'');const own=VA.isOwner();
  return row(E(u.full_name||u.username)+(u.is_verified?' ✓':''),'@'+E(u.username)+' · '+E(u.role)+' '+E(st),
   bt('Ban','uban',u.id)+bt('Suspend 7d','usus',u.id)+bt('Unban','uunban',u.id)+bt(u.shadowbanned?'Un-shadow':'Shadowban','ushadow',u.id,'data-a="'+(u.shadowbanned?0:1)+'"')+bt(u.is_verified?'Unverify':'Verify','uver',u.id,'data-a="'+(u.is_verified?0:1)+'"')
   +(own?bt('Moderator','urole',u.id,'data-a="moderator"')+bt('Admin','urole',u.id,'data-a="admin"')+bt('User','urole',u.id,'data-a="user"'):'')+bt(u.is_deactivated?'Activate':'Deactivate','uact',u.id,'data-a="'+(u.is_deactivated?0:1)+'"')+bt('Reset password','upw',u.id)+bt('Force logout','ulogout',u.id)+bt('Edit','uedit',u.id,'data-n="'+E(u.full_name)+'" data-b="'+E(u.bio)+'"'))}

async function render(){const body=q('#admbody');if(!body)return;body.innerHTML='<p style="color:var(--muted,#aaa)">Loading…</p>';
  try{body.innerHTML=await T[tab]()}catch(e){body.innerHTML='<p>'+E(e.message)+'</p>'}
  document.querySelectorAll('#admtabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===tab))}
async function guard(fn,msg){try{await fn();if(msg)toastS(msg);await render()}catch(e){toastS(e.message)}}
async function onClick(e){const el=e.target.closest('[data-ad],[data-t]');if(!el||!root||!root.contains(el))return;
  if(el.dataset.t){tab=el.dataset.t;return render()}
  const a=el.dataset.ad,id=el.dataset.id,db=sb();const A=VA.admin;
  const done=(r)=>{if(r&&r.error)throw new Error(r.error.message)};
  switch(a){
  case'close':root.remove();root=null;break;
  case'sub':sub=id;render();break;
  case'usearch':{const t=val('uq').replace(/[%,()]/g,'');const{data}=await db.from('profiles').select(COLS).or(`username.ilike.%${t}%,full_name.ilike.%${t}%`).limit(30);q('#ulist').innerHTML=(data||[]).map(userRow).join('')||'<p>No users found.</p>';break}
  case'mprev':{if(window._mpa){window._mpa.pause();}const u=id.startsWith('http')?id:new URL(id,location.href).href;window._mpa=new Audio(u);window._mpa.play().catch(()=>toastS('Could not play this file'));break}
  case'madd':guard(async()=>{let url=val('m_url');const f=q('#m_f').files[0];if(f)url=await VA.admin.musicUpload(f);if(!url)throw new Error('Choose an audio file or paste an audio link');if(!val('m_t'))throw new Error('Enter a title');
    await VA.admin.musicAdd({title:val('m_t'),artist:val('m_a'),genre:val('m_g'),mood:val('m_m'),duration_s:+val('m_d')||0,audio_url:url,source:val('m_s'),license_type:val('m_lt'),license_url:val('m_lu'),attribution:val('m_at'),licensor:val('m_lc'),license_ref:val('m_lr'),territories:val('m_tr')||'Worldwide',license_expires:val('m_ex')||null});await log('music:add',val('m_t'))},'Track added (inactive)');break;
  case'mappr':guard(async()=>{try{await VA.admin.musicSet(id,{license_status:'approved',approved_by:VA.user.id,approved_at:new Date().toISOString()})}catch(e){throw new Error(/commercial_needs_ref/.test(e.message)?'Commercial tracks need licensor, licence reference and expiry date before approval':/free_needs_url/.test(e.message)?'Free tracks need a licence link before approval':e.message)}await log('music:approve',id)},'Licence approved. Now press Activate');break;
  case'mrej':case'mrej2':guard(async()=>{await VA.admin.musicSet(id,{license_status:'rejected',active:false});await log('music:reject',id)},'Licence rejected and track switched off');break;
  case'mact':guard(async()=>{try{await VA.admin.musicSet(id,{active:el.dataset.a==='1'})}catch(e){throw new Error(/active_needs_license/.test(e.message)?'Approve the licence first. A track cannot go live without an approved licence':e.message)}await log('music:active:'+el.dataset.a,id)},'Updated');break;
  case'mdel':guard(async()=>{await VA.admin.musicDelete(id);await log('music:delete',id)},'Deleted');break;
  case'ufil':ufil=id;render();break;
  case'uact':guard(async()=>done(await db.rpc('admin_set_deactivated',{uid:id,flag:el.dataset.a==='1'})),'Updated');break;
  case'uban':guard(async()=>done(await db.rpc('admin_suspend',{uid:id,until:null})),'User banned');break;
  case'usus':guard(async()=>done(await db.rpc('admin_suspend',{uid:id,until:new Date(Date.now()+7*864e5).toISOString()})),'Suspended for 7 days');break;
  case'uunban':guard(async()=>done(await db.rpc('admin_unban',{uid:id})),'User unbanned');break;
  case'ushadow':guard(async()=>done(await db.rpc('admin_shadowban',{uid:id,flag:el.dataset.a==='1'})),'Updated');break;
  case'uver':guard(()=>A.verify(id,el.dataset.a==='1'),'Updated');break;
  case'urole':guard(()=>A.role(id,el.dataset.a),'Role updated');break;
  case'upw':guard(async()=>{const r=await db.rpc('admin_user_email',{uid:id});done(r);await VA.reset(r.data);await log('reset_password',id)},'Reset email sent to the user');break;
  case'ulogout':guard(async()=>done(await db.rpc('admin_force_logout',{uid:id})),'User signed out everywhere');break;
  case'uedit':{const n=prompt('Display name',el.dataset.n);if(n==null)break;const b=prompt('Bio',el.dataset.b);if(b==null)break;guard(async()=>{done(await db.from('profiles').update({full_name:n,bio:b}).eq('id',id));await log('edit_profile',id)},'Profile updated');break}
  case'ascan':guard(async()=>{const r=await VA.fn('audio-scan',{url:id});toastS(r.match?'Music found: '+r.match.title+' by '+r.match.artist:'No known copyrighted music found');await log('audio_scan_result',r.match?r.match.title:'none')});break;
  case'vok':case'vno':guard(async()=>{await VA.admin.verifDecide(id,el.dataset.u,a==='vok');await log('verification:'+a,id)},'Done');break;
  case'rres':guard(()=>A.resolve(id,el.dataset.s));break;
  case'rhide':guard(async()=>{await A.hide(id,true);if(el.dataset.r)await A.resolve(el.dataset.r,'actioned')},'Hidden');break;
  case'rdel':guard(async()=>{done(await db.from('posts').delete().eq('id',id));await log('delete_post',id);if(el.dataset.r)await A.resolve(el.dataset.r,'actioned')},'Deleted');break;
  case'rban':guard(async()=>{done(await db.rpc('admin_suspend',{uid:id,until:null}));if(el.dataset.r)await A.resolve(el.dataset.r,'actioned')},'User banned');break;
  case'wadd':{const w=val('bw').toLowerCase();if(w.length<2)break;guard(async()=>{done(await db.from('banned_words').upsert({word:w}));await log('banned_word:add',w)},'Added');break}
  case'wdel':guard(async()=>{done(await db.from('banned_words').delete().eq('word',id));await log('banned_word:remove',id)});break;
  case'sadd':guard(async()=>{done(await db.from('strikes').insert({user_id:val('sk_u'),kind:val('sk_k'),note:val('sk_n'),created_by:VA.user.id}));await log('strike:'+val('sk_k'),val('sk_u'))},'Strike added');break;
  case'sdel':guard(async()=>done(await db.from('strikes').delete().eq('id',id)));break;
  case'cfgsave':guard(async()=>{await setCfg('maintenance',val('c_m'));await setCfg('min_version',val('c_v')||'0');await setCfg('flags',{reels:val('f_reels'),live:val('f_live'),dms:val('f_dms'),stories:val('f_stories'),promotions:val('f_promotions'),payouts:val('f_payouts'),music:val('f_music'),trending:val('f_trending'),videos:val('f_videos')});await setCfg('limits',{max_video_s:+val('l_s')||60,max_mb:+val('l_m')||50});await setCfg('banner',{active:val('b_a'),text:val('b_t')})},'Configuration saved');break;
  case'bcsend':{const t=val('bc_t'),m=val('bc_b');if(!t||!m){toastS('Enter a title and message');break}guard(async()=>{done(await db.from('broadcasts').insert({title:t,body:m,created_by:VA.user.id}));await log('broadcast',t);if(val('bc_p')){const r=await VA.fn('send-push',{title:t,body:m});toastS('Push sent to '+r.sent+' devices')}},'Announcement sent');break}
  case'moneysave':guard(async()=>{await setCfg('ads',{enabled:val('a_e'),placements:val('a_p')});await setCfg('pricing',{boost_per_day_inr:+val('p_b')||0,coin_price_inr:+val('p_c')||0,gift_commission_pct:+val('p_g')||0})},'Saved');break;
  case'bok':case'bno':guard(async()=>{done(await db.from('boost_requests').update({status:a==='bok'?'approved':'rejected'}).eq('id',id));await log('boost:'+a,id)});break;
  case'pok':case'pno':case'ppaid':guard(async()=>{done(await db.from('payout_requests').update({status:a==='pok'?'approved':a==='pno'?'rejected':'paid',decided_at:new Date().toISOString()}).eq('id',id));await log('payout:'+a,id)});break;
  case'ppay':guard(async()=>{const r=await VA.fn('pay-out',{request_id:id});toastS('Payout sent ('+r.status+')')});break;
  case'tadd':guard(async()=>{done(await db.from('subscription_tiers').insert({name:val('t_n'),price_inr:+val('t_p')||0,perks:val('t_d')}));await log('tier:add',val('t_n'))});break;
  case'ttog':guard(async()=>done(await db.from('subscription_tiers').update({active:el.dataset.a==='1'}).eq('id',id)));break;
  case'tdel':guard(async()=>done(await db.from('subscription_tiers').delete().eq('id',id)));break;
  case'iadd':guard(async()=>{done(await db.from('integrations').upsert({name:val('i_n'),status:val('i_s')||'off',note:val('i_t')}));await log('integration:save',val('i_n'))});break;
  case'idel':guard(async()=>done(await db.from('integrations').delete().eq('name',id)));break;
  case'doc':S_doc=id;render();break;
  case'docsave':guard(async()=>{done(await db.from('legal_docs').update({body:val('lg_b'),updated_at:new Date().toISOString()}).eq('slug',id));await log('legal:'+id,'')},'Document saved');break;
  case'exportall':guard(async()=>{const out={};for(const t of['profiles','posts','comments','reports','orders','payout_requests','strikes','audit_log','app_config','legal_docs']){const r=await db.from(t).select('*').limit(5000);out[t]=r.error?{error:r.error.message}:r.data}download('vingup-backup-'+new Date().toISOString().slice(0,10)+'.json',out);await log('export','all')},'Backup downloaded');break;
  case'export':guard(async()=>{const r=await db.from(id).select('*').limit(5000);done(r);download('vingup-'+id+'.json',r.data);await log('export',id)},'Exported');break;
  }}
window.AdminPanel={open(){
  if(!window.VA||!VA.on||!VA.isAdmin())return toastS('Admins only');if(root)root.remove();
  root=document.createElement('div');root.id='admroot';root.style.cssText='position:absolute;inset:0;z-index:9000;background:var(--bg,#0c0618);color:var(--fg,#fff);display:flex;flex-direction:column';
  root.innerHTML=`<div style="display:flex;align-items:center;gap:8px;padding:14px 14px 6px"><h3 style="flex:1;margin:0;font:800 20px var(--disp,inherit)">Admin Panel</h3><button class="btn ghost" data-ad="close">Close</button></div><div id="admtabs" style="display:flex;gap:6px;overflow-x:auto;padding:6px 14px">${[['dash','Dashboard'],['users','Users'],['mod','Moderation'],['music','Music'],['cfg','Config'],['money','Money'],['sys','System']].map(x=>`<button class="btn ghost" style="white-space:nowrap" data-t="${x[0]}">${x[1]}</button>`).join('')}</div><div id="admbody" style="flex:1;overflow:auto;padding:6px 14px 40px"></div>`;
  (q('#frame')||document.body).appendChild(root);root.addEventListener('click',onClick);tab='dash';render()}};
})();
