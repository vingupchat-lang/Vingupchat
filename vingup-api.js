/* Vingup Chat data layer (Supabase). Loaded after config.js and supabase-js.
   If config is empty, VA.on is false and the app keeps running in demo mode. */
(function(){
const C=window.VINGUP_CONFIG||{};
const on=!!(C.SUPABASE_URL&&C.SUPABASE_ANON_KEY&&window.supabase);
const sb=on?window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const VA={on,sb,user:null,me:null};
const fail=e=>{if(e)throw new Error(e.message||String(e))};
const ago=d=>{const s=(Date.now()-new Date(d))/1000;if(s<60)return'Just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';return Math.floor(s/86400)+'d ago'};
VA.ago=ago;

/* ---- auth ---- */
VA.init=async()=>{if(!on)return null;const{data}=await sb.auth.getSession();VA.user=data.session?data.session.user:null;if(VA.user)await VA.loadMe();
  sb.auth.onAuthStateChange((_e,s)=>{const u=s?s.user:null;if(!u||(VA.me&&VA.me.id!==u.id))VA.me=null;VA.user=u;if(u)setTimeout(()=>VA.loadMe().catch(()=>{}),0)});return VA.user};
VA.signUp=async(email,password,name)=>{const{data,error}=await sb.auth.signUp({email,password,options:{data:{full_name:name||''}}});fail(error);
  if(data.session){VA.user=data.user;await VA.loadMe()}return{needsConfirm:!data.session}};
VA.signIn=async(email,password)=>{const{data,error}=await sb.auth.signInWithPassword({email,password});fail(error);VA.user=data.user;await VA.loadMe()};
VA.oauth=async provider=>{const{error}=await sb.auth.signInWithOAuth({provider,options:{redirectTo:location.origin+location.pathname}});fail(error)};
VA.reset=async email=>{const{error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});fail(error)};
VA.signOut=async()=>{await sb.auth.signOut();VA.user=null;VA.me=null};
VA.loadMe=async()=>{const{data,error}=await sb.from('profiles').select('*').eq('id',VA.user.id).single();fail(error);VA.me=data;return data};
VA.updateMe=async patch=>{const{data,error}=await sb.from('profiles').update(patch).eq('id',VA.user.id).select().single();fail(error);VA.me=data;return data};
VA.isStaff=()=>!!VA.me&&['moderator','admin','owner'].includes(VA.me.role);
VA.isAdmin=()=>!!VA.me&&['admin','owner'].includes(VA.me.role);
VA.isOwner=()=>!!VA.me&&VA.me.role==='owner';

/* ---- media ---- */
VA.upload=async file=>{const ext=(file.name.split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'');
  const path=VA.user.id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
  const{error}=await sb.storage.from('media').upload(path,file,{contentType:file.type,upsert:false});fail(error);
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl};

/* ---- posts ---- */
const SEL='id,user_id,kind,body,media_url,media_type,visibility,poll,created_at,view_count,profiles!posts_user_id_fkey(id,username,full_name,bio,avatar_url,is_verified,is_channel,is_founder),likes(count),comments(count),music_tracks(title,artist,audio_url)';
const decorate=async data=>{
    const ids=data.map(p=>p.id);let liked=new Set(),saved=new Set(),votes={};
  if(ids.length&&VA.user){
    const[l,s,v]=await Promise.all([sb.from('likes').select('post_id').eq('user_id',VA.user.id).in('post_id',ids),
      sb.from('saves').select('post_id').eq('user_id',VA.user.id).in('post_id',ids),
      sb.from('poll_votes').select('post_id,option_idx').in('post_id',ids)]);
    liked=new Set((l.data||[]).map(x=>x.post_id));saved=new Set((s.data||[]).map(x=>x.post_id));
    (v.data||[]).forEach(x=>{(votes[x.post_id]=votes[x.post_id]||[])[x.option_idx]=((votes[x.post_id]||[])[x.option_idx]||0)+1})}
  return data.map(p=>({row:p,liked:liked.has(p.id),saved:saved.has(p.id),votes:votes[p.id]||[]}))};
VA.feed=async(kind='post',limit=30)=>{const{data,error}=await sb.from('posts').select(SEL).eq('kind',kind).order('created_at',{ascending:false}).limit(limit);fail(error);return decorate(data||[])};
VA.rankedFeed=async(limit=30,off=0)=>{const r=await sb.rpc('ranked_post_ids',{lim:limit,off});fail(r.error);const ids=r.data||[];if(!ids.length)return[];const{data,error}=await sb.from('posts').select(SEL).in('id',ids);fail(error);const pos=new Map(ids.map((x,i)=>[x,i]));return decorate((data||[]).sort((x,y)=>pos.get(x.id)-pos.get(y.id)))};
VA.userPosts=async uid=>{const{data,error}=await sb.from('posts').select(SEL).eq('user_id',uid).eq('kind','post').order('created_at',{ascending:false}).limit(60);fail(error);return data||[]};
VA.postsByIds=async ids=>{if(!ids.length)return[];const{data,error}=await sb.from('posts').select(SEL).in('id',ids);fail(error);const pos=new Map(ids.map((x,i)=>[x,i]));return(data||[]).sort((x,y)=>pos.get(x.id)-pos.get(y.id))};
VA.likedPosts=async()=>{const{data}=await sb.from('likes').select('post_id').eq('user_id',VA.user.id).order('created_at',{ascending:false}).limit(60);return VA.postsByIds((data||[]).map(x=>x.post_id))};
VA.savedPosts=async()=>{const{data}=await sb.from('saves').select('post_id').eq('user_id',VA.user.id).limit(60);return VA.postsByIds((data||[]).map(x=>x.post_id))};
VA.recordViews=ids=>sb.rpc('record_views',{ids}).then(()=>{},()=>{});
VA.creatorStats=async()=>{const{data}=await sb.from('posts').select('id,body,view_count,created_at,media_type,likes(count),comments(count)').eq('user_id',VA.user.id).eq('kind','post').order('created_at',{ascending:false}).limit(200);return{posts:data||[],invites:await VA.inviteCount()}};
VA.createPost=async({text,file,mediaType,visibility,poll,kind,musicId})=>{let media_url=null;if(file)media_url=await VA.upload(file);
  const row={user_id:VA.user.id,kind:kind||'post',body:text||'',media_url,media_type:file?mediaType:null,visibility:visibility||'Public',poll:poll||null,music_id:musicId||null};
  if(row.kind==='story')row.expires_at=new Date(Date.now()+864e5).toISOString();
  const{data,error}=await sb.from('posts').insert(row).select('id').single();fail(error);return data.id};
VA.deletePost=async id=>{const{error}=await sb.from('posts').delete().eq('id',id);fail(error)};
VA.toggleLike=async(id,on)=>{const q=on?sb.from('likes').insert({user_id:VA.user.id,post_id:id}):sb.from('likes').delete().eq('user_id',VA.user.id).eq('post_id',id);const{error}=await q;fail(error)};
VA.toggleSave=async(id,on)=>{const q=on?sb.from('saves').insert({user_id:VA.user.id,post_id:id}):sb.from('saves').delete().eq('user_id',VA.user.id).eq('post_id',id);const{error}=await q;fail(error)};
VA.vote=async(id,i)=>{const{error}=await sb.from('poll_votes').insert({post_id:id,user_id:VA.user.id,option_idx:i});fail(error)};
VA.comments=async id=>{const{data,error}=await sb.from('comments').select('id,body,created_at,user_id,profiles(full_name,username)').eq('post_id',id).order('created_at');fail(error);return data};
VA.deleteComment=async id=>{const{error}=await sb.from('comments').delete().eq('id',id);fail(error)};
VA.addComment=async(id,body)=>{const{error}=await sb.from('comments').insert({post_id:id,user_id:VA.user.id,body});fail(error)};

/* ---- follows / profiles ---- */
VA.toggleFollow=async(uid,on)=>{const q=on?sb.from('follows').insert({follower:VA.user.id,following:uid}):sb.from('follows').delete().eq('follower',VA.user.id).eq('following',uid);const{error}=await q;fail(error)};
VA.followingIds=async()=>{const{data}=await sb.from('follows').select('following').eq('follower',VA.user.id);return(data||[]).map(x=>x.following)};
VA.counts=async uid=>{const c=t=>sb.from(t.t).select('*',{count:'exact',head:true}).eq(t.k,uid);
  const[a,b,p]=await Promise.all([c({t:'follows',k:'following'}),c({t:'follows',k:'follower'}),sb.from('posts').select('*',{count:'exact',head:true}).eq('user_id',uid).eq('kind','post')]);
  return{followers:a.count||0,following:b.count||0,posts:p.count||0}};
VA.search=async q=>{q=q.replace(/[%,()]/g,'').trim();if(!q)return[];const{data}=await sb.from('profiles').select('id,username,full_name,bio,is_verified,is_channel,is_founder').or('username.ilike.%'+q+'%,full_name.ilike.%'+q+'%').limit(20);return data||[]};
VA.block=async uid=>{const{error}=await sb.rpc('block_user',{uid});fail(error)};
VA.unblock=async uid=>{const{error}=await sb.rpc('unblock_user',{uid});fail(error)};
VA.blockedList=async()=>{const{data,error}=await sb.from('blocks').select('blocked,profiles!blocks_blocked_fkey(full_name,username)').eq('blocker',VA.user.id);fail(error);return data||[]};
VA.report=async(type,id,reason)=>{const{error}=await sb.from('reports').insert({reporter:VA.user.id,target_type:type,target_id:String(id),reason});fail(error)};

/* ---- messaging ---- */
VA.conversations=async()=>{
  const{data,error}=await sb.from('conversation_members').select('role,last_read_at,accepted,conversations(id,type,title)').eq('user_id',VA.user.id);fail(error);
  const mem=data||[];const ids=mem.map(m=>m.conversations.id);if(!ids.length)return[];
  const dmIds=mem.filter(m=>m.conversations.type==='dm').map(m=>m.conversations.id);
  const[o,l]=await Promise.all([
    dmIds.length?sb.from('conversation_members').select('conversation_id,profiles(id,full_name,username)').in('conversation_id',dmIds).neq('user_id',VA.user.id):Promise.resolve({data:[]}),
    sb.from('messages').select('conversation_id,body,created_at,sender_id').in('conversation_id',ids).order('created_at',{ascending:false}).limit(Math.min(600,ids.length*12))]);
  const other={};(o.data||[]).forEach(x=>{other[x.conversation_id]=x.profiles});
  const last={},msgs={};(l.data||[]).forEach(x=>{if(!last[x.conversation_id])last[x.conversation_id]=x;(msgs[x.conversation_id]=msgs[x.conversation_id]||[]).push(x)});
  const list=mem.map(m=>{const c=m.conversations,ot=other[c.id]||null;
    const un=m.accepted===false?0:(msgs[c.id]||[]).filter(x=>x.sender_id!==VA.user.id&&new Date(x.created_at)>new Date(m.last_read_at)).length;
    return{id:c.id,type:c.type,name:c.type==='dm'?(ot?ot.full_name:'Chat'):c.title,other:ot,role:m.role,last:last[c.id],un,req:m.accepted===false}});
  return list.sort((x,y)=>new Date(y.last?y.last.created_at:0)-new Date(x.last?x.last.created_at:0))};
VA.messages=async cid=>{const{data,error}=await sb.from('messages').select('id,body,created_at,sender_id,delivered_at,read_at,deleted_for_everyone').eq('conversation_id',cid).order('created_at').limit(200);fail(error);
  sb.from('conversation_members').update({last_read_at:new Date().toISOString()}).eq('conversation_id',cid).eq('user_id',VA.user.id).then(()=>{});
  const ids=(data||[]).map(m=>m.id);let hid=new Set();if(ids.length){const h=await sb.from('message_hidden').select('message_id').eq('user_id',VA.user.id).in('message_id',ids);hid=new Set((h.data||[]).map(x=>x.message_id))}
  return(data||[]).filter(m=>!hid.has(m.id))};
VA.send=async(cid,body)=>{const{data,error}=await sb.from('messages').insert({conversation_id:cid,sender_id:VA.user.id,body}).select('id').single();fail(error);return data};
VA.markDelivered=cid=>sb.rpc('mark_delivered',{cid}).then(()=>{},()=>{});
VA.markRead=cid=>sb.rpc('mark_read',{cid}).then(()=>{},()=>{});
VA.deleteEveryone=async mid=>{const{error}=await sb.rpc('delete_message_everyone',{mid});fail(error)};
VA.hideMessage=async mid=>{const{error}=await sb.rpc('hide_message',{mid});fail(error)};
VA.setPrivacy=async o=>VA.updateMe(o);
VA.inviteCount=async()=>{const{count}=await sb.from('profiles').select('*',{count:'exact',head:true}).eq('invited_by',VA.user.id);return count||0};
VA.claimInvite=async code=>{const{error}=await sb.rpc('claim_invite',{code});fail(error)};
VA.openDM=async uid=>{const{data,error}=await sb.rpc('get_or_create_dm',{other:uid});fail(error);return data};
VA.newGroup=async(title,ids)=>{const{data,error}=await sb.rpc('create_group',{title,members:ids});fail(error);return data};
VA.newChannel=async title=>{const{data,error}=await sb.rpc('create_channel',{title});fail(error);return data};
VA.joinChannel=async id=>{const{error}=await sb.rpc('join_channel',{cid:id});fail(error)};
VA._tch={};VA.typing=cid=>{const ch=VA._tch[cid];if(ch)ch.send({type:'broadcast',event:'typing',payload:{uid:VA.user.id}})};
VA.acceptRequest=async cid=>{const{error}=await sb.rpc('accept_request',{cid});fail(error)};
VA.declineRequest=async cid=>{const{error}=await sb.rpc('decline_request',{cid});fail(error)};
VA.watchInbox=cb=>sb.channel('inbox-'+VA.user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},p=>cb(p.new)).subscribe();
VA.listen=(cid,cb)=>{const f={schema:'public',table:'messages',filter:'conversation_id=eq.'+cid};const ch=VA._tch[cid]=sb.channel('msgs-'+cid,{config:{broadcast:{self:false}}}).on('broadcast',{event:'typing'},p=>cb({uid:p.payload&&p.payload.uid},'TYPING')).on('postgres_changes',Object.assign({event:'INSERT'},f),p=>cb(p.new,'INSERT')).on('postgres_changes',Object.assign({event:'UPDATE'},f),p=>cb(p.new,'UPDATE')).subscribe();return()=>{delete VA._tch[cid];sb.removeChannel(ch)}};

/* ---- owner / admin ---- */
VA.admin={
  reports:async()=>{const{data,error}=await sb.from('reports').select('*').eq('status','open').order('created_at',{ascending:false});fail(error);return data},
  resolve:async(id,status)=>{const{error}=await sb.from('reports').update({status}).eq('id',id);fail(error)},
  ban:async(uid,b)=>{const{error}=await sb.rpc('admin_set_ban',{uid,banned:b});fail(error)},
  role:async(uid,r)=>{const{error}=await sb.rpc('admin_set_role',{uid,new_role:r});fail(error)},
  verify:async(uid,v)=>{const{error}=await sb.rpc('admin_set_verified',{uid,v});fail(error)},
  hide:async(pid,h)=>{const{error}=await sb.rpc('admin_hide_post',{pid,hide:h});fail(error)},
  users:async()=>{const{data,error}=await sb.from('profiles').select('id,username,full_name,role,is_banned,is_verified,created_at').order('created_at',{ascending:false}).limit(100);fail(error);return data},
  audit:async()=>{const{data,error}=await sb.from('audit_log').select('*').order('created_at',{ascending:false}).limit(100);fail(error);return data}
};

/* ---- settings, account lifecycle, payouts, orders, verification, 2FA ---- */
VA.saveSettings=async(settings,extra)=>{const{error}=await sb.from('profiles').update(Object.assign({settings},extra||{})).eq('id',VA.user.id);fail(error)};
VA.changePassword=async(current,next)=>{const{error:e1}=await sb.auth.signInWithPassword({email:VA.user.email,password:current});if(e1)throw new Error('Current password is incorrect');const{error}=await sb.auth.updateUser({password:next});fail(error)};
VA.changeEmail=async email=>{const{error}=await sb.auth.updateUser({email});fail(error)};
VA.revokeAll=async()=>{await sb.auth.signOut({scope:'global'});VA.user=null;VA.me=null};
VA.deactivate=async flag=>{const{error}=await sb.rpc('set_deactivated',{flag});fail(error)};
VA.deleteAccount=async()=>{const{error}=await sb.rpc('delete_my_account');fail(error);await sb.auth.signOut();VA.user=null;VA.me=null};
VA.payout=async()=>{const{data}=await sb.from('payout_settings').select('*').eq('user_id',VA.user.id).maybeSingle();return data};
VA.savePayout=async o=>{const{error}=await sb.from('payout_settings').upsert(Object.assign({user_id:VA.user.id,updated_at:new Date().toISOString()},o));fail(error)};
VA.orders=async()=>{const{data,error}=await sb.from('orders').select('*').eq('user_id',VA.user.id).order('created_at',{ascending:false}).limit(50);fail(error);return data};
VA.requestVerification=async(full_name,reason)=>{const{error}=await sb.from('verification_requests').insert({user_id:VA.user.id,full_name,reason});fail(error)};
VA.mfaEnroll=async()=>{const{data,error}=await sb.auth.mfa.enroll({factorType:'totp'});fail(error);return{id:data.id,qr:data.totp.qr_code,secret:data.totp.secret}};
VA.mfaVerify=async(factorId,code)=>{const{data:ch,error:e1}=await sb.auth.mfa.challenge({factorId});fail(e1);const{error}=await sb.auth.mfa.verify({factorId,challengeId:ch.id,code});fail(error)};
VA.admin.verifs=async()=>{const{data,error}=await sb.from('verification_requests').select('*,profiles!verification_requests_user_id_fkey(is_founder)').eq('status','pending').order('created_at');fail(error);return(data||[]).sort((x,y)=>((y.profiles&&y.profiles.is_founder)?1:0)-((x.profiles&&x.profiles.is_founder)?1:0))};
VA.admin.verifDecide=async(id,uid,ok)=>{const{error}=await sb.from('verification_requests').update({status:ok?'approved':'rejected'}).eq('id',id);fail(error);if(ok)await VA.admin.verify(uid,true)};

VA.fn=async(name,body)=>{const{data,error}=await sb.functions.invoke(name,{body});if(error){let m=error.message;try{const j=await error.context.json();if(j&&j.error)m=j.error}catch(e){}throw new Error(m)}if(data&&data.error)throw new Error(data.error);return data};
const b64=k=>{const p='='.repeat((4-k.length%4)%4),r=(k+p).replace(/-/g,'+').replace(/_/g,'/'),raw=atob(r);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))};
VA.push={async enable(){
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw new Error('Push is not supported on this device or browser');
  if(!C.VAPID_PUBLIC_KEY)throw new Error('Add VAPID_PUBLIC_KEY to config.js first');
  if(await Notification.requestPermission()!=='granted')throw new Error('Notification permission was not allowed');
  const reg=await navigator.serviceWorker.ready;const sub=(await reg.pushManager.getSubscription())||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(C.VAPID_PUBLIC_KEY)});
  const{error}=await sb.from('push_subscriptions').upsert({endpoint:sub.endpoint,user_id:VA.user.id,subscription:sub.toJSON()});fail(error)}};

VA.members=async cid=>{const{data}=await sb.from('conversation_members').select('user_id').eq('conversation_id',cid);return(data||[]).map(x=>x.user_id)};
VA.callLogs=async()=>{const{data,error}=await sb.from('call_logs').select('id,conversation_id,kind,is_group,status,duration_s,created_at,caller,profiles!call_logs_caller_fkey(full_name,username)').order('created_at',{ascending:false}).limit(40);fail(error);return data||[]};
VA.liveNow=async()=>{const{data,error}=await sb.from('lives').select('host,title,started_at,profiles!lives_host_fkey(full_name,username)').gte('started_at',new Date(Date.now()-8*36e5).toISOString()).order('started_at',{ascending:false}).limit(30);fail(error);return data||[]};

VA.followerIds=async()=>{const{data}=await sb.from('follows').select('follower').eq('following',VA.user.id).limit(5000);return(data||[]).map(x=>x.follower)};
VA.watchFollows=cb=>sb.channel('follows-'+VA.user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'follows',filter:'following=eq.'+VA.user.id},p=>cb(p.new)).subscribe();
VA.profile=async id=>{const{data}=await sb.from('profiles').select('id,username,full_name,bio,is_verified,is_channel,is_founder').eq('id',id).single();return data};
VA.notifs=async()=>{const me=VA.user.id,P='id,username,full_name,bio,is_verified,is_channel,is_founder';
  const[f,c,l,n]=await Promise.all([
   sb.from('follows').select('created_at,profiles!follows_follower_fkey('+P+')').eq('following',me).order('created_at',{ascending:false}).limit(25),
   sb.from('comments').select('body,created_at,profiles!comments_user_id_fkey('+P+'),posts!inner(user_id)').eq('posts.user_id',me).neq('user_id',me).order('created_at',{ascending:false}).limit(25),
   sb.from('likes').select('created_at,profiles!likes_user_id_fkey('+P+'),posts!inner(user_id)').eq('posts.user_id',me).neq('user_id',me).order('created_at',{ascending:false}).limit(25),
   sb.from('app_notifications').select('id,kind,body,created_at').eq('user_id',me).order('created_at',{ascending:false}).limit(20)]);
  const out=[];(n.data||[]).forEach(x=>out.push({k:'app',t:x.created_at,text:x.body}));(f.data||[]).forEach(x=>x.profiles&&out.push({k:'follow',t:x.created_at,p:x.profiles}));
  (c.data||[]).forEach(x=>x.profiles&&out.push({k:'comment',t:x.created_at,p:x.profiles,text:x.body}));
  (l.data||[]).forEach(x=>x.profiles&&out.push({k:'like',t:x.created_at,p:x.profiles}));
  return out.sort((a,b)=>new Date(b.t)-new Date(a.t)).slice(0,40)};

VA.searchPosts=async q=>{q=(q||'').replace(/[%,()\\]/g,'').trim();let r=sb.from('posts').select(SEL).eq('kind','post').order('created_at',{ascending:false}).limit(30);r=q?r.ilike('body','%'+q+'%'):r.not('media_url','is',null);const{data,error}=await r;fail(error);return data||[]};
VA.post=async id=>{const{data,error}=await sb.from('posts').select(SEL).eq('id',id).maybeSingle();fail(error);return data};
VA.updatePost=async(id,body)=>{const{error}=await sb.from('posts').update({body}).eq('id',id).eq('user_id',VA.user.id);fail(error)};
VA.profileByName=async n=>{const{data}=await sb.from('profiles').select('id,username,full_name,bio,is_verified,is_channel,is_founder').eq('username',String(n).toLowerCase()).maybeSingle();return data};
VA.exportMine=async()=>{const id=VA.user.id,g=async(t,col)=>{const{data}=await sb.from(t).select('*').eq(col,id).limit(5000);return data||[]};
  const[posts,comments,likes,saves,following,followers,blocks,orders]=await Promise.all([g('posts','user_id'),g('comments','user_id'),g('likes','user_id'),g('saves','user_id'),g('follows','follower'),g('follows','following'),g('blocks','blocker'),g('orders','user_id')]);
  return{exported_at:new Date().toISOString(),account:{id,email:VA.user.email,profile:VA.me},posts,comments,likes,saves,following,followers,blocks,orders}};

VA.music=async()=>{const{data,error}=await sb.from('music_tracks').select('id,title,artist,genre,mood,duration_s,audio_url,source,license_type,attribution').order('created_at',{ascending:true}).limit(200);fail(error);return data||[]};
VA.admin.musicList=async()=>{const{data,error}=await sb.from('music_tracks').select('*').order('created_at',{ascending:false}).limit(200);fail(error);return data||[]};
VA.admin.musicAdd=async row=>{const{error}=await sb.from('music_tracks').insert(Object.assign({created_by:VA.user.id,active:false,license_status:'pending'},row));fail(error)};
VA.admin.musicSet=async(id,patch)=>{const{error}=await sb.from('music_tracks').update(patch).eq('id',id);fail(error)};
VA.admin.musicDelete=async id=>{const{error}=await sb.from('music_tracks').delete().eq('id',id);fail(error)};
VA.admin.musicUpload=async file=>{if(!/^audio\//.test(file.type))throw new Error('Choose an audio file');if(file.size>15*1048576)throw new Error('Audio file must be under 15 MB');
  const path=Date.now()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const{error}=await sb.storage.from('music').upload(path,file,{contentType:file.type});fail(error);return sb.storage.from('music').getPublicUrl(path).data.publicUrl};
window.VA=VA;
})();
