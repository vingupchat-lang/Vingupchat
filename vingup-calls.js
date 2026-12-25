/* Calls (1-to-1 and group up to 4), call history, ringing via push, and small-scale live streaming.
   WebRTC mesh signalled over Supabase Realtime broadcast. Needs https (or localhost). */
(function(){
if(!window.VA||!VA.on)return;
const sb=VA.sb,$=s=>document.querySelector(s);
const E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICE=(window.VINGUP_CONFIG&&VINGUP_CONFIG.ICE_SERVERS)||[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}];
const note=m=>window.toast&&toast(m);
const sub=ch=>new Promise(r=>ch.subscribe(s=>{if(s==='SUBSCRIBED')r()}));
const me=()=>VA.user.id,myName=()=>VA.me.full_name||VA.me.username;
const blocked=id=>window.SET&&SET.blocked&&SET.blocked[id]==='blocked';
const mmss=d=>String(Math.floor(d/60)).padStart(2,'0')+':'+String(d%60).padStart(2,'0');
let call=null,inc=null,userCh=null;
const send=(ev,p)=>call&&call.ch&&call.ch.send({type:'broadcast',event:ev,payload:Object.assign({from:me(),name:myName()},p||{})});
const ov=h=>{let o=$('#callov');if(!o){o=document.createElement('div');o.id='callov';o.style.cssText='position:absolute;inset:0;z-index:9995;background:#0b0615;color:#fff;display:flex;flex-direction:column';($('#frame')||document.body).appendChild(o)}o.innerHTML=h;return o};
const btn='width:58px;height:58px;border-radius:29px;font-size:22px;';
const media=async(video)=>{try{return await navigator.mediaDevices.getUserMedia({audio:true,video:!!video})}catch(e){note('Allow microphone'+(video?' and camera':'')+' to continue');return null}};

/* ---------- teardown + history ---------- */
function logCall(status){
  const c=call;if(!c||c.mode!=='call'||c.role!=='caller')return;
  const d=c.t0?Math.floor((Date.now()-c.t0)/1000):0,st=c.t0?'completed':status;
  sb.from('call_logs').insert({conversation_id:c.cid,caller:me(),kind:c.kind,is_group:!!c.group,status:st,duration_s:d}).then(()=>{},()=>{});
  const label=(c.kind==='video'?'Video':'Voice')+' call';
  VA.send(c.cid,'📞 '+(st==='completed'?label+' · '+mmss(d):st==='declined'?label+' declined':'Missed '+label.toLowerCase())).then(()=>{},()=>{});
}
function cleanup(){
  if(call){Object.values(call.peers).forEach(p=>{try{p.pc.close()}catch(e){}});if(call.stream)call.stream.getTracks().forEach(t=>t.stop());if(call.ch)sb.removeChannel(call.ch);
    clearInterval(call.timer);clearTimeout(call.ring);clearInterval(call.cnt);
    if(call.mode==='live'&&call.host)sb.from('lives').delete().eq('host',me()).then(()=>{},()=>{})}
  call=null;const o=$('#callov');if(o)o.remove();const cp=$('#callpill');if(cp)cp.remove();
}
function end(tell,msg,status){const c=call;if(c){if(tell)send('bye');logCall(status||'missed')}cleanup();if(msg)note(msg)}

/* ---------- peers ---------- */
const setSt=t=>{const e=$('#callst');if(e)e.textContent=t};
function tile(uid,name){
  const box=$('#ctiles');if(!box||$('#t-'+uid))return;
  const d=document.createElement('div');d.id='t-'+uid;d.style.cssText='position:relative;background:#1a1230;overflow:hidden;display:grid;place-items:center;min-height:0';
  d.innerHTML=`<div style="font:800 40px sans-serif;color:#c4b5fd;position:absolute">${E((name||'?')[0])}</div><video autoplay playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video><span style="position:absolute;left:8px;bottom:6px;font-size:12px;background:#0008;padding:2px 8px;border-radius:10px">${E(name||'')}</span>`;
  box.appendChild(d);const n=box.children.length;box.style.gridTemplateColumns=n>1?'1fr 1fr':'1fr';
}
function removePeer(uid){const p=call&&call.peers[uid];if(!p)return;try{p.pc.close()}catch(e){}delete call.peers[uid];const t=$('#t-'+uid);if(t)t.remove();const box=$('#ctiles');if(box)box.style.gridTemplateColumns=box.children.length>1?'1fr 1fr':'1fr';countUpdate()}
function connected(){if(call.t0)return;call.t0=Date.now();clearTimeout(call.ring);call.timer=setInterval(()=>setSt(call.mode==='live'&&!call.host?'LIVE':mmss(Math.floor((Date.now()-call.t0)/1000))),1000)}
function makePeer(uid,name){
  const pc=new RTCPeerConnection({iceServers:ICE}),peer=call.peers[uid]={pc,name,queue:[]};
  if(call.stream)call.stream.getTracks().forEach(t=>pc.addTrack(t,call.stream));
  pc.onicecandidate=e=>{if(e.candidate)send('ice',{to:uid,cand:e.candidate.toJSON()})};
  pc.ontrack=e=>{tile(uid,name);const v=document.querySelector('#t-'+uid+' video');if(v)v.srcObject=e.streams[0]};
  pc.onconnectionstatechange=()=>{if(!call)return;const s=pc.connectionState;if(s==='connected'){connected();countUpdate()}
    if(s==='failed'||s==='closed'){removePeer(uid);if(call&&call.mode==='call'&&!call.group)end(false,'Call disconnected');if(call&&call.mode==='live'&&!call.host)end(false,'Live ended')}};
  countUpdate();return peer;
}
async function offerTo(uid,name){if(call.peers[uid])return;const p=makePeer(uid,name),pc=p.pc;const o=await pc.createOffer();await pc.setLocalDescription(o);send('offer',{to:uid,sdp:o.sdp,type:o.type})}
async function flush(p){for(const c of p.queue.splice(0))try{await p.pc.addIceCandidate(c)}catch(e){}}

/* ---------- channel ---------- */
function join(chName){
  call.ch=sb.channel(chName,{config:{broadcast:{self:false}}});const on=(ev,f)=>call.ch.on('broadcast',{event:ev},m=>{const p=m.payload||{};if(!call||p.from===me())return;if(p.to&&p.to!==me())return;f(p)});
  on('hello',async p=>{
    if(call.mode==='live'){if(call.host&&!blocked(p.from))offerTo(p.from,p.name);return}
    if(blocked(p.from))return;
    if(me()<p.from)offerTo(p.from,p.name);else if(!p.reply)send('hello',{to:p.from,reply:true});
  });
  on('offer',async p=>{const peer=call.peers[p.from]||makePeer(p.from,p.name);await peer.pc.setRemoteDescription({type:p.type,sdp:p.sdp});await flush(peer);const a=await peer.pc.createAnswer();await peer.pc.setLocalDescription(a);send('answer',{to:p.from,sdp:a.sdp,type:a.type});clearTimeout(call.liveWait)});
  on('answer',async p=>{const peer=call.peers[p.from];if(peer){await peer.pc.setRemoteDescription({type:p.type,sdp:p.sdp});await flush(peer)}});
  on('ice',async p=>{const peer=call.peers[p.from];if(!peer)return;if(peer.pc.remoteDescription){try{await peer.pc.addIceCandidate(p.cand)}catch(e){}}else peer.queue.push(p.cand)});
  on('bye',p=>{removePeer(p.from);if(!call)return;if(call.mode==='call'&&!call.group)return end(false,'Call ended');if(call.mode==='live'&&!call.host&&p.from===call.hostId)end(false,'Live ended')});
  on('count',p=>{const e=$('#lvc');if(e)e.textContent='👁 '+p.n});
  on('lchat',p=>liveLine(p.name,p.text));
  return sub(call.ch).then(()=>{if(call.mode==='call')send('hello')});
}
function countUpdate(){if(call&&call.mode==='live'&&call.host){const n=Object.keys(call.peers).length;const e=$('#lvc');if(e)e.textContent='👁 '+n;send('count',{n})}}

/* ---------- 1-to-1 and group calls ---------- */
const ICONS={spk:'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',video:'M3 6h12v12H3zM15 10l6-3v10l-6-3',mic:'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',more:'M5 12h.01M12 12h.01M19 12h.01',share:'M3 5h18v14H3zM12 16V9M9 12l3-3 3 3',end:'M3 14c5-5 13-5 18 0l-2 3-4-2v-3a12 12 0 0 0-6 0v3l-4 2z',flip:'M4 8h12l-3-3M20 16H8l3 3',min:'M20 4l-6 6M14 5v5h5M4 20l6-6M5 14h5v5'};
const svg=k=>`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k==='more'?3.5:2}" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[k]}"/></svg>`;
const cbtn=(k,label,bg)=>`<button data-cl="${k}" aria-label="${label}" style="display:grid;justify-items:center;gap:6px;background:none;color:#fff;font:600 12px sans-serif"><span style="width:58px;height:58px;border-radius:29px;display:grid;place-items:center;background:${bg||'#2a2040'}">${svg(k)}</span>${label}</button>`;
const paint=(b,on)=>{const c=b.querySelector('span');c.style.background=on?'#fff':'#2a2040';c.style.color=on?'#0b0615':'#fff'};
function preview(){
  const c=call,o=$('#callov');if(!c||!o)return;let v=$('#cl');const t=c.stream.getVideoTracks()[0];
  if(!t){if(v)v.remove();return}
  if(!v){v=document.createElement('video');v.id='cl';v.autoplay=true;v.muted=true;v.playsInline=true;v.style.cssText='position:absolute;right:12px;top:76px;width:90px;height:130px;object-fit:cover;border-radius:14px;z-index:3';o.appendChild(v)}
  v.style.transform=c.back?'none':'scaleX(-1)';v.srcObject=c.stream;
}
async function toggleVideo(b){
  const c=call;let t=c.stream.getVideoTracks()[0];
  if(t){t.enabled=!t.enabled;paint(b,t.enabled);return}
  if(c.busy)return;c.busy=true;
  try{const s=await navigator.mediaDevices.getUserMedia({video:true});if(call!==c){s.getTracks().forEach(x=>x.stop());return}
    t=s.getVideoTracks()[0];c.stream.addTrack(t);c.kind='video';
    for(const[uid,p]of Object.entries(c.peers)){p.pc.addTrack(t,c.stream);const o=await p.pc.createOffer();await p.pc.setLocalDescription(o);send('offer',{to:uid,sdp:o.sdp,type:o.type})}
    preview();paint(b,true);
  }catch(e){note('Allow the camera to turn on video')}finally{c.busy=false}
}
async function flipCam(){
  const c=call,old=c.stream.getVideoTracks()[0];if(!old)return note('Turn on video first');
  const back=!c.back;old.stop();
  const get=f=>navigator.mediaDevices.getUserMedia({video:{facingMode:f}});
  let s;try{s=await get(back?'environment':'user');c.back=back}catch(e){try{s=await get(c.back?'environment':'user')}catch(_){return note('Could not switch camera')}}
  const t=s.getVideoTracks()[0];if(call!==c){t.stop();return}
  c.stream.removeTrack(old);c.stream.addTrack(t);
  Object.values(c.peers).forEach(p=>p.pc.getSenders().forEach(x=>{if(x.track===old||(x.track&&x.track.kind==='video'))x.replaceTrack(t)}));preview();
}
async function speaker(b){
  const vids=[...document.querySelectorAll('#ctiles video')];
  try{const outs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput'&&d.deviceId);
    if(outs.length<2||!vids[0]||!vids[0].setSinkId)return note('This phone browser controls the speaker itself. Use the volume buttons.');
    call.sink=((call.sink||0)+1)%outs.length;for(const v of vids)await v.setSinkId(outs[call.sink].deviceId);note('Sound: '+(outs[call.sink].label||'next speaker'));
  }catch(e){note('Could not change the speaker')}
}
async function shareScreen(b){
  const c=call;if(!navigator.mediaDevices.getDisplayMedia)return note('Screen sharing is not supported on this phone');
  const cam=c.stream.getVideoTracks()[0];if(!cam)return note('Turn on video first, then share');
  const swap=t=>Object.values(c.peers).forEach(p=>p.pc.getSenders().forEach(x=>{if(x.track&&x.track.kind==='video')x.replaceTrack(t)}));
  try{const s=await navigator.mediaDevices.getDisplayMedia({video:true}),t=s.getVideoTracks()[0];if(call!==c){t.stop();return}
    swap(t);paint(b,true);t.onended=()=>{if(call===c){swap(c.stream.getVideoTracks()[0]);paint(b,false)}};
  }catch(e){}
}
function minimise(){
  const o=$('#callov');if(!o)return;o.style.display='none';
  const p=document.createElement('button');p.id='callpill';p.textContent='Tap to return to call';
  p.style.cssText='position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9996;background:#16a34a;color:#fff;border-radius:20px;padding:8px 18px;font:700 13px sans-serif;white-space:nowrap';
  p.onclick=()=>{p.remove();const x=$('#callov');if(x)x.style.display='flex'};document.body.appendChild(p);
}
function screen(status,title){
  const c=call,v=c.kind==='video';
  const o=ov(`<div style="display:flex;align-items:center;gap:8px;padding:14px;z-index:2"><button data-cl="min" aria-label="Minimise call" style="background:#2a2040;color:#fff;width:42px;height:42px;border-radius:21px;display:grid;place-items:center">${svg('min')}</button><div style="flex:1;text-align:center;margin-right:42px"><h2 style="margin:0;font:800 20px sans-serif">${E(title)}</h2><p id="callst" style="margin:4px 0 0;color:#c4b5fd">${E(status)}</p></div></div><div id="ctiles" style="flex:1;display:grid;grid-template-columns:1fr;gap:4px;min-height:0;overflow:hidden"></div>
   <div id="cmore" style="display:none;justify-content:center;padding:10px">${cbtn('flip','Flip camera')}</div>
   <div style="flex:none;display:grid;grid-template-columns:repeat(3,1fr);gap:16px 8px;background:#160f28;border-radius:28px;margin:8px 10px calc(10px + env(safe-area-inset-bottom));padding:18px 8px">${cbtn('spk','Speaker')}${cbtn('video','Video')}${cbtn('mic','Mute')}${cbtn('more','More')}${cbtn('share','Share')}${cbtn('end','End','#dc2626')}</div>`);
  o.style.position='fixed';o.style.height=window.CSS&&CSS.supports('height','100dvh')?'100dvh':'100%';o.style.bottom='auto';
  preview();if(v)paint(o.querySelector('[data-cl=video]'),true);
  o.onclick=e=>{const b=e.target.closest('[data-cl]');if(!b||!call)return;const k=b.dataset.cl;
    if(k==='end')end(true,'Call ended');
    else if(k==='mic'){const t=call.stream.getAudioTracks()[0];if(t){t.enabled=!t.enabled;paint(b,!t.enabled)}}
    else if(k==='video')toggleVideo(b);
    else if(k==='spk')speaker(b);
    else if(k==='share')shareScreen(b);
    else if(k==='flip')flipCam();
    else if(k==='more'){const m=$('#cmore');m.style.display=m.style.display==='none'?'flex':'none'}
    else if(k==='min')minimise()};
}
const ringOne=(uid,p)=>{const rc=sb.channel('user-'+uid);sub(rc).then(()=>{rc.send({type:'broadcast',event:'ring',payload:p});setTimeout(()=>sb.removeChannel(rc),2000)})};
async function start(cid,peerIds,title,kind,group){
  if(call||inc)return note('You are already in a call');
  if(!navigator.mediaDevices)return note('Calls need a secure (https) connection');
  peerIds=[].concat(peerIds).filter(id=>id&&id!==me()&&!blocked(id)).slice(0,3);if(!peerIds.length)return note('Nobody to call');
  const stream=await media(kind==='video');if(!stream)return;
  call={mode:'call',cid,kind,group:!!group,title,stream,role:'caller',peers:{},ringTo:peerIds};screen('Calling…',title);await join('call-'+cid);
  const pl={cid,from:me(),name:myName(),kind,group:!!group,title:group?title:myName()};peerIds.forEach(id=>ringOne(id,pl));
  VA.fn('notify-user',{cid,type:'call',kind}).catch(()=>{});
  call.ring=setTimeout(()=>{if(call&&!call.t0)end(true,'No answer','missed')},35000);
}
function incoming(p){
  if(blocked(p.from))return;if(call||inc){const c=sb.channel('user-'+p.from);sub(c).then(()=>{c.send({type:'broadcast',event:'busy',payload:{from:me()}});setTimeout(()=>sb.removeChannel(c),1500)});return}
  inc=p;if(navigator.vibrate)navigator.vibrate([300,150,300]);
  const ini=(p.title||p.name||'?')[0];
  ov(`<div style="margin:auto;text-align:center"><div style="width:110px;height:110px;border-radius:55px;background:linear-gradient(135deg,#7c3aed,#c026d3);display:grid;place-items:center;font:800 44px sans-serif;margin:0 auto 14px">${E(ini)}</div><h2 style="margin:0;font:800 24px sans-serif">${E(p.group?p.title:p.name)}</h2><p style="color:#c4b5fd">${p.group?E(p.name)+' is calling · ':''}Incoming ${p.kind==='video'?'video':'voice'} call</p><div style="display:flex;gap:40px;justify-content:center;margin-top:60px"><button data-in="no" style="width:64px;height:64px;border-radius:32px;background:#dc2626;font-size:24px" aria-label="Decline">✖</button><button data-in="yes" style="width:64px;height:64px;border-radius:32px;background:#16a34a;font-size:24px" aria-label="Accept">📞</button></div></div>`)
   .onclick=async e=>{const b=e.target.closest('[data-in]');if(!b)return;const q=inc;inc=null;const close=()=>{const o=$('#callov');if(o)o.remove()};
     const reply=ev=>{const c=sb.channel('user-'+q.from);sub(c).then(()=>{c.send({type:'broadcast',event:ev,payload:{from:me(),cid:q.cid}});setTimeout(()=>sb.removeChannel(c),1500)})};
     if(b.dataset.in==='no'){close();reply('decline');return}
     const stream=await media(q.kind==='video');if(!stream){close();reply('decline');return}
     call={mode:'call',cid:q.cid,kind:q.kind,group:!!q.group,title:q.group?q.title:q.name,stream,role:'callee',peers:{}};screen('Connecting…',call.title);await join('call-'+q.cid)};
  setTimeout(()=>{if(inc===p){inc=null;const o=$('#callov');if(o&&!call)o.remove()}},35000);
}

/* ---------- live streaming (host sends to every viewer; fine for small audiences) ---------- */
function liveLine(name,text){const b=$('#lvl');if(!b)return;const d=document.createElement('div');d.style.cssText='background:#0009;border-radius:12px;padding:4px 10px;margin-top:4px;width:fit-content;max-width:100%';d.innerHTML='<b>'+E(name)+'</b> '+E(text);b.appendChild(d);while(b.children.length>6)b.firstChild.remove()}
function liveUi(title,host){
  const o=ov(`<video id="lvv" autoplay playsinline ${host?'muted':''} style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;${host?'transform:scaleX(-1)':''}"></video>
   <div style="position:relative;z-index:2;padding:14px;display:flex;justify-content:space-between;align-items:center"><div><b style="background:#dc2626;border-radius:8px;padding:3px 9px;font-size:12px">LIVE</b> <span id="callst" style="font-size:13px">${host?'00:00':'Connecting…'}</span><div style="font-weight:700;margin-top:6px">${E(title)}</div></div><div style="text-align:right"><span id="lvc" style="background:#0009;border-radius:12px;padding:4px 10px">👁 0</span><br><button data-cl="end" style="margin-top:8px;background:#dc2626;border-radius:14px;padding:6px 14px;font-weight:700">${host?'End':'Leave'}</button></div></div>
   <div style="flex:1"></div><div id="lvl" style="position:relative;z-index:2;padding:0 14px"></div>
   <form id="lvf" style="position:relative;z-index:2;display:flex;gap:8px;padding:10px 14px 26px"><input id="lvi" autocomplete="off" placeholder="Say something…" style="flex:1;height:42px;border-radius:21px;background:#0009;color:#fff;padding:0 16px;border:1px solid #fff3"><button type="submit" style="height:42px;padding:0 18px;border-radius:21px;background:linear-gradient(135deg,#7c3aed,#c026d3);font-weight:700">Send</button></form>`);
  o.onclick=e=>{if(e.target.closest('[data-cl=end]'))end(true,host?'Live ended':'')};
  o.querySelector('#lvf').onsubmit=e=>{e.preventDefault();const i=$('#lvi'),t=i.value.trim().slice(0,200);if(!t)return;i.value='';liveLine(myName(),t);send('lchat',{text:t})};
}
async function goLive(title){
  if(call||inc)return note('Finish your current call first');if(window.RC&&!RC.flag('live'))return note('Live is turned off right now');
  if(!navigator.mediaDevices)return note('Live needs a secure (https) connection');
  const stream=await media(true);if(!stream)return;
  const{error}=await sb.from('lives').upsert({host:me(),title:title||'Live',started_at:new Date().toISOString()});if(error){stream.getTracks().forEach(t=>t.stop());return note(error.message)}
  call={mode:'live',host:true,hostId:me(),cid:'live-'+me(),kind:'video',stream,peers:{},role:'host'};liveUi(title||'Live',true);$('#lvv').srcObject=stream;
  await join('live-'+me());call.t0=Date.now();call.timer=setInterval(()=>setSt(mmss(Math.floor((Date.now()-call.t0)/1000))),1000);
}
async function watch(hostId,hostName,title){
  if(call||inc)return note('Finish your current call first');if(blocked(hostId))return;
  call={mode:'live',host:false,hostId,cid:'live-'+hostId,kind:'video',peers:{},role:'viewer'};liveUi(title||hostName,false);
  await join('live-'+hostId);send('hello');
  call.liveWait=setTimeout(()=>{if(call&&!Object.keys(call.peers).length)end(false,'This live has ended')},9000);
  const tv=setInterval(()=>{const v=$('#lvv'),p=call&&Object.values(call.peers)[0];if(v&&p&&!v.srcObject){const s=p.pc.getReceivers().map(r=>r.track).filter(Boolean);if(s.length){v.srcObject=new MediaStream(s);setSt('LIVE')}}if(!call)clearInterval(tv)},500);
}

/* ---------- init ---------- */
async function init(){
  if(userCh||!VA.user)return;
  userCh=sb.channel('user-'+me())
   .on('broadcast',{event:'ring'},p=>incoming(p.payload))
   .on('broadcast',{event:'decline'},p=>{if(call&&!call.t0&&call.mode==='call'&&!call.group)end(false,'Call declined','declined')})
   .on('broadcast',{event:'busy'},()=>{if(call&&!call.t0&&call.mode==='call'&&!call.group)end(false,'User is busy','missed')})
   .on('broadcast',{event:'rering'},p=>{const q=p.payload||{};if(call&&call.role==='caller'&&!call.t0&&call.cid===q.cid)ringOne(q.from,{cid:call.cid,from:me(),name:myName(),kind:call.kind,group:!!call.group,title:call.group?call.title:myName()})});
  await sub(userCh);
  const u=new URLSearchParams(location.search),cid=u.get('answer'),from=u.get('from');
  if(cid&&from&&/^[0-9a-f-]{36}$/i.test(cid+'')&&/^[0-9a-f-]{36}$/i.test(from)){
    const rc=sb.channel('user-'+from);await sub(rc);rc.send({type:'broadcast',event:'rering',payload:{from:me(),cid}});setTimeout(()=>sb.removeChannel(rc),2000);
    try{history.replaceState(null,'',location.pathname)}catch(e){}
  }
}
window.Calls={start,init,goLive,watch,get active(){return !!call}};
})();
