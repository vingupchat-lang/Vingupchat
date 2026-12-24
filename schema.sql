-- Vingup Chat: run this whole file once in Supabase > SQL Editor.
create extension if not exists pgcrypto;

-- ============ PROFILES ============
create table if not exists public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null default '',
  bio text not null default '',
  avatar_url text,
  is_verified boolean not null default false,
  is_private boolean not null default false,
  is_channel boolean not null default false,
  role text not null default 'user' check (role in ('user','moderator','admin','owner')),
  is_banned boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.my_role() returns text language sql stable security definer set search_path=public as
$$ select coalesce((select role from profiles where id=auth.uid()),'user') $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path=public as
$$ select my_role() in ('moderator','admin','owner') $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select my_role() in ('admin','owner') $$;
create or replace function public.not_banned() returns boolean language sql stable security definer set search_path=public as
$$ select not coalesce((select is_banned from profiles where id=auth.uid()),true) $$;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare base text; uname text; n int:=0;
begin
  base:=lower(regexp_replace(coalesce(split_part(new.email,'@',1),'user'),'[^a-z0-9._]','', 'g'));
  if base='' then base:='user'; end if;
  uname:=base;
  while exists(select 1 from profiles where username=uname) loop n:=n+1; uname:=base||n; end loop;
  insert into profiles(id,username,full_name,avatar_url)
  values(new.id,uname,coalesce(new.raw_user_meta_data->>'full_name',initcap(replace(base,'.',' '))),new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- users can never promote themselves or lift their own ban
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.role:=old.role; new.is_banned:=old.is_banned; new.is_verified:=old.is_verified; new.is_channel:=old.is_channel;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile_t on public.profiles;
create trigger protect_profile_t before update on public.profiles for each row execute function public.protect_profile();

-- ============ SOCIAL GRAPH & CONTENT ============
create table if not exists public.follows(
  follower uuid references profiles(id) on delete cascade,
  following uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key(follower,following), check(follower<>following));

create table if not exists public.posts(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post','reel','story')),
  body text not null default '' check (char_length(body)<=2200),
  media_url text, media_type text check (media_type in ('image','video')),
  visibility text not null default 'Public' check (visibility in ('Public','Followers','Only me')),
  poll jsonb, expires_at timestamptz,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now());
create index if not exists posts_feed_i on posts(kind,created_at desc);

create table if not exists public.likes(user_id uuid references profiles(id) on delete cascade, post_id uuid references posts(id) on delete cascade, primary key(user_id,post_id));
create table if not exists public.saves(user_id uuid references profiles(id) on delete cascade, post_id uuid references posts(id) on delete cascade, primary key(user_id,post_id));
create table if not exists public.comments(
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz default now());
create table if not exists public.poll_votes(post_id uuid references posts(id) on delete cascade, user_id uuid references profiles(id) on delete cascade, option_idx int not null, primary key(post_id,user_id));

-- ============ MESSAGING (dm / group / channel) ============
create table if not exists public.conversations(
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('dm','group','channel')),
  title text, created_by uuid references profiles(id), created_at timestamptz default now());
create table if not exists public.conversation_members(
  conversation_id uuid references conversations(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin','owner')),
  last_read_at timestamptz default now(),
  primary key(conversation_id,user_id));
create table if not exists public.messages(
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz default now());
create index if not exists msg_conv_i on messages(conversation_id,created_at);

create or replace function public.is_member(c uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversation_members where conversation_id=c and user_id=auth.uid()) $$;
create or replace function public.can_send(c uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversation_members m join conversations v on v.id=m.conversation_id
   where m.conversation_id=c and m.user_id=auth.uid() and (v.type<>'channel' or m.role in ('owner','admin'))) $$;

create or replace function public.get_or_create_dm(other uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid;
begin
  if auth.uid() is null or other=auth.uid() then raise exception 'invalid'; end if;
  select c.id into cid from conversations c where c.type='dm'
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=auth.uid())
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=other) limit 1;
  if cid is null then
    insert into conversations(type,created_by) values('dm',auth.uid()) returning id into cid;
    insert into conversation_members(conversation_id,user_id,role) values(cid,auth.uid(),'member'),(cid,other,'member');
  end if;
  return cid;
end $$;

create or replace function public.create_group(title text, members uuid[]) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid; m uuid;
begin
  insert into conversations(type,title,created_by) values('group',title,auth.uid()) returning id into cid;
  insert into conversation_members values(cid,auth.uid(),'owner',now());
  foreach m in array members loop
    if m<>auth.uid() then insert into conversation_members(conversation_id,user_id) values(cid,m) on conflict do nothing; end if;
  end loop;
  return cid;
end $$;

create or replace function public.create_channel(title text) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid;
begin
  insert into conversations(type,title,created_by) values('channel',title,auth.uid()) returning id into cid;
  insert into conversation_members values(cid,auth.uid(),'owner',now());
  return cid;
end $$;

create or replace function public.join_channel(cid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from conversations where id=cid and type='channel') then raise exception 'not a channel'; end if;
  insert into conversation_members(conversation_id,user_id) values(cid,auth.uid()) on conflict do nothing;
end $$;

-- ============ SAFETY / OWNER TOOLS ============
create table if not exists public.blocks(blocker uuid references profiles(id) on delete cascade, blocked uuid references profiles(id) on delete cascade, primary key(blocker,blocked));
create table if not exists public.reports(
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment','user','message')),
  target_id text not null, reason text not null check (char_length(reason)<=500),
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz default now());
create table if not exists public.audit_log(id bigserial primary key, actor uuid, action text, target text, created_at timestamptz default now());

create or replace function public.admin_set_ban(uid uuid, banned boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  update profiles set is_banned=banned where id=uid and role not in ('admin','owner');
  insert into audit_log(actor,action,target) values(auth.uid(),case when banned then 'ban' else 'unban' end,uid::text);
end $$;
create or replace function public.admin_set_role(uid uuid, new_role text) returns void language plpgsql security definer set search_path=public as $$
begin
  if my_role()<>'owner' then raise exception 'owner only'; end if;
  update profiles set role=new_role where id=uid;
  insert into audit_log(actor,action,target) values(auth.uid(),'role:'||new_role,uid::text);
end $$;
create or replace function public.admin_set_verified(uid uuid, v boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update profiles set is_verified=v where id=uid;
  insert into audit_log(actor,action,target) values(auth.uid(),'verify:'||v,uid::text);
end $$;
create or replace function public.admin_hide_post(pid uuid, hide boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  update posts set is_hidden=hide where id=pid;
  insert into audit_log(actor,action,target) values(auth.uid(),'hide:'||hide,pid::text);
end $$;

-- ============ ROW LEVEL SECURITY ============
alter table profiles enable row level security;
alter table follows enable row level security;
alter table posts enable row level security;
alter table likes enable row level security;
alter table saves enable row level security;
alter table comments enable row level security;
alter table poll_votes enable row level security;
alter table conversations enable row level security;
alter table conversation_members enable row level security;
alter table messages enable row level security;
alter table blocks enable row level security;
alter table reports enable row level security;
alter table audit_log enable row level security;

create policy profiles_read on profiles for select using (true);
create policy profiles_update_own on profiles for update using (id=auth.uid()) with check (id=auth.uid());

create policy follows_read on follows for select using (true);
create policy follows_add on follows for insert with check (follower=auth.uid() and not_banned());
create policy follows_del on follows for delete using (follower=auth.uid());

create policy posts_read on posts for select using (
  (is_hidden=false or is_staff()) and (expires_at is null or expires_at>now() or user_id=auth.uid()) and (
    visibility='Public' or user_id=auth.uid()
    or (visibility='Followers' and exists(select 1 from follows f where f.follower=auth.uid() and f.following=posts.user_id))));
create policy posts_add on posts for insert with check (user_id=auth.uid() and not_banned());
create policy posts_edit on posts for update using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy posts_del on posts for delete using (user_id=auth.uid() or is_staff());

create policy likes_read on likes for select using (true);
create policy likes_add on likes for insert with check (user_id=auth.uid() and not_banned());
create policy likes_del on likes for delete using (user_id=auth.uid());
create policy saves_own on saves for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy comments_read on comments for select using (true);
create policy comments_add on comments for insert with check (user_id=auth.uid() and not_banned());
create policy comments_del on comments for delete using (user_id=auth.uid() or is_staff());
create policy votes_read on poll_votes for select using (true);
create policy votes_add on poll_votes for insert with check (user_id=auth.uid());

create policy conv_read on conversations for select using (is_member(id) or type='channel');
create policy members_read on conversation_members for select using (user_id=auth.uid() or is_member(conversation_id));
create policy members_leave on conversation_members for delete using (user_id=auth.uid());
create policy msgs_read on messages for select using (is_member(conversation_id)
  or exists(select 1 from conversations c where c.id=conversation_id and c.type='channel'));
create policy msgs_send on messages for insert with check (sender_id=auth.uid() and can_send(conversation_id) and not_banned());

create policy blocks_own on blocks for all using (blocker=auth.uid()) with check (blocker=auth.uid());
create policy reports_add on reports for insert with check (reporter=auth.uid());
create policy reports_staff on reports for select using (is_staff());
create policy reports_staff_upd on reports for update using (is_staff());
create policy audit_staff on audit_log for select using (is_admin());

-- ============ STORAGE ============
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('media','media',true,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict(id) do nothing;
create policy media_read on storage.objects for select using (bucket_id='media');
create policy media_upload on storage.objects for insert to authenticated
  with check (bucket_id='media' and (storage.foldername(name))[1]=auth.uid()::text);
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id='media' and (storage.foldername(name))[1]=auth.uid()::text);

-- ============ REALTIME ============
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.comments;

-- After you sign up with YOUR email once, make yourself the owner (replace the email):
-- update public.profiles set role='owner', is_verified=true where id=(select id from auth.users where email='you@example.com');

-- ============ v39.3: settings, payouts, orders, verification, account lifecycle ============
alter table public.profiles add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists dob date;
alter table public.profiles add column if not exists website text;
alter table public.profiles add column if not exists account_type text not null default 'personal' check (account_type in ('personal','creator','business'));
alter table public.profiles add column if not exists is_deactivated boolean not null default false;

-- Payout details: store ONLY a UPI id or bank name + last 4 digits. Full bank numbers must go through a payment provider (Razorpay/Stripe), never your own database.
create table if not exists public.payout_settings(
  user_id uuid primary key references profiles(id) on delete cascade,
  method text not null check (method in ('upi','bank')),
  holder text not null default '', upi_id text, bank_name text,
  account_last4 text check (account_last4 is null or account_last4 ~ '^[0-9]{1,4}$'),
  updated_at timestamptz default now());
create table if not exists public.orders(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null, amount_inr numeric(12,2) not null default 0,
  status text not null default 'paid' check (status in ('paid','pending','refunded','failed')),
  created_at timestamptz default now());
create table if not exists public.verification_requests(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  full_name text not null, reason text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz default now());
alter table payout_settings enable row level security;
alter table orders enable row level security;
alter table verification_requests enable row level security;
create policy payout_own on payout_settings for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy orders_own on orders for select using (user_id=auth.uid());
create policy verif_add on verification_requests for insert with check (user_id=auth.uid());
create policy verif_read on verification_requests for select using (user_id=auth.uid() or is_staff());
create policy verif_staff_upd on verification_requests for update using (is_staff());

create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path=public,auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_role()='owner' then raise exception 'owner account cannot be deleted here'; end if;
  delete from auth.users where id=auth.uid();
end $$;
create or replace function public.set_deactivated(flag boolean) returns void language sql security definer set search_path=public as
$$ update profiles set is_deactivated=flag where id=auth.uid() $$;

-- ============ v39.4: OWNER ADMIN PANEL ============
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists ban_until timestamptz;
alter table public.profiles add column if not exists shadowbanned boolean not null default false;

create or replace function public.touch_seen() returns void language sql security definer set search_path=public as
$$ update profiles set last_seen_at=now() where id=auth.uid() $$;
create or replace function public.not_banned() returns boolean language sql stable security definer set search_path=public as
$$ select not coalesce((select is_banned or (ban_until is not null and ban_until>now()) from profiles where id=auth.uid()),true) $$;
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.role:=old.role; new.is_banned:=old.is_banned; new.is_verified:=old.is_verified; new.is_channel:=old.is_channel;
    new.ban_until:=old.ban_until; new.shadowbanned:=old.shadowbanned;
  end if; return new;
end $$;

-- shadowbanned authors are invisible to everyone but themselves and staff
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (
  (is_hidden=false or is_staff()) and (expires_at is null or expires_at>now() or user_id=auth.uid())
  and (user_id=auth.uid() or is_staff() or not exists(select 1 from profiles p where p.id=posts.user_id and p.shadowbanned))
  and (visibility='Public' or user_id=auth.uid()
    or (visibility='Followers' and exists(select 1 from follows f where f.follower=auth.uid() and f.following=posts.user_id))));

create table if not exists public.app_config(key text primary key, value jsonb not null, updated_at timestamptz default now());
create table if not exists public.legal_docs(slug text primary key, title text not null, body text not null default '', updated_at timestamptz default now());
create table if not exists public.broadcasts(id uuid primary key default gen_random_uuid(), title text not null, body text not null, created_by uuid references profiles(id), created_at timestamptz default now());
create table if not exists public.banned_words(word text primary key check (word=lower(word) and char_length(word)>1));
create table if not exists public.strikes(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade, kind text not null check (kind in ('copyright','audio')), note text not null default '', created_by uuid, created_at timestamptz default now());
create table if not exists public.boost_requests(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade, post_id uuid references posts(id) on delete cascade, budget_inr numeric(12,2) not null, status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz default now());
create table if not exists public.payout_requests(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade, amount_inr numeric(12,2) not null check (amount_inr>0), status text not null default 'pending' check (status in ('pending','approved','rejected','paid')), created_at timestamptz default now(), decided_at timestamptz);
create table if not exists public.subscription_tiers(id uuid primary key default gen_random_uuid(), name text not null, price_inr numeric(10,2) not null, perks text not null default '', active boolean not null default true);
-- Integrations: store names and status only. Put real secrets in Supabase Edge Function secrets, never in a table.
create table if not exists public.integrations(name text primary key, status text not null default 'off', note text not null default '');

alter table app_config enable row level security; alter table legal_docs enable row level security; alter table broadcasts enable row level security;
alter table banned_words enable row level security; alter table strikes enable row level security; alter table boost_requests enable row level security;
alter table payout_requests enable row level security; alter table subscription_tiers enable row level security; alter table integrations enable row level security;
create policy cfg_read on app_config for select using (true);
create policy cfg_write on app_config for all using (is_admin()) with check (is_admin());
create policy legal_read on legal_docs for select using (true);
create policy legal_write on legal_docs for all using (is_admin()) with check (is_admin());
create policy bc_read on broadcasts for select to authenticated using (true);
create policy bc_add on broadcasts for insert with check (is_admin());
create policy words_admin on banned_words for all using (is_staff()) with check (is_staff());
create policy strikes_staff on strikes for all using (is_staff()) with check (is_staff());
create policy strikes_own on strikes for select using (user_id=auth.uid());
create policy boost_add on boost_requests for insert with check (user_id=auth.uid());
create policy boost_read on boost_requests for select using (user_id=auth.uid() or is_staff());
create policy boost_upd on boost_requests for update using (is_admin());
create policy payreq_add on payout_requests for insert with check (user_id=auth.uid());
create policy payreq_read on payout_requests for select using (user_id=auth.uid() or is_staff());
create policy payreq_upd on payout_requests for update using (is_admin());
create policy tiers_read on subscription_tiers for select using (true);
create policy tiers_write on subscription_tiers for all using (is_admin()) with check (is_admin());
create policy integ_admin on integrations for all using (is_admin()) with check (is_admin());
create policy orders_staff on orders for select using (is_staff());
create policy payout_staff on payout_settings for select using (is_admin());

insert into app_config(key,value) values
 ('maintenance','false'),('min_version','"0"'),
 ('flags','{"reels":true,"live":true,"dms":true,"stories":true}'),
 ('limits','{"max_video_s":60,"max_mb":50}'),('banner','{"active":false,"text":""}'),
 ('ads','{"enabled":false,"placements":"feed,reels"}'),
 ('pricing','{"boost_per_day_inr":99,"coin_price_inr":1,"gift_commission_pct":30}')
on conflict(key) do nothing;
insert into legal_docs(slug,title) values('terms','Terms of Service'),('privacy','Privacy Policy'),('guidelines','Community Guidelines') on conflict do nothing;

create or replace function public.check_banned_words() returns trigger language plpgsql security definer set search_path=public as $$
declare w text;
begin
  if is_staff() then return new; end if;
  select word into w from banned_words where position(word in lower(new.body))>0 limit 1;
  if w is not null then raise exception 'Your content contains a word that is not allowed'; end if;
  return new;
end $$;
drop trigger if exists bw_posts on posts; create trigger bw_posts before insert on posts for each row execute function check_banned_words();
drop trigger if exists bw_comments on comments; create trigger bw_comments before insert on comments for each row execute function check_banned_words();
drop trigger if exists bw_messages on messages; create trigger bw_messages before insert on messages for each row execute function check_banned_words();

create or replace function public.admin_log(a text, t text) returns void language sql security definer set search_path=public as
$$ insert into audit_log(actor,action,target) select auth.uid(),a,t where is_staff() $$;
create or replace function public.admin_stats() returns json language plpgsql security definer set search_path=public,storage as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  return json_build_object(
   'users',(select count(*) from profiles),
   'dau',(select count(*) from profiles where last_seen_at>now()-interval '1 day'),
   'mau',(select count(*) from profiles where last_seen_at>now()-interval '30 days'),
   'posts',(select count(*) from posts where kind='post'),'reels',(select count(*) from posts where kind='reel'),
   'stories',(select count(*) from posts where kind='story'),'messages',(select count(*) from messages),
   'storage_bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects),
   'db_bytes',pg_database_size(current_database()),
   'revenue',(select coalesce(sum(amount_inr),0) from orders where status='paid'),
   'open_reports',(select count(*) from reports where status='open'));
end $$;
create or replace function public.admin_suspend(uid uuid, until timestamptz) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  if until is null then update profiles set is_banned=true where id=uid and role not in ('admin','owner');
  else update profiles set ban_until=until where id=uid and role not in ('admin','owner'); end if;
  insert into audit_log(actor,action,target) values(auth.uid(),'suspend:'||coalesce(until::text,'permanent'),uid::text);
end $$;
create or replace function public.admin_unban(uid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  update profiles set is_banned=false, ban_until=null where id=uid;
  insert into audit_log(actor,action,target) values(auth.uid(),'unban',uid::text);
end $$;
create or replace function public.admin_shadowban(uid uuid, flag boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  update profiles set shadowbanned=flag where id=uid and role not in ('admin','owner');
  insert into audit_log(actor,action,target) values(auth.uid(),'shadowban:'||flag,uid::text);
end $$;
create or replace function public.admin_user_email(uid uuid) returns text language plpgsql security definer set search_path=public,auth as $$
begin if not is_admin() then raise exception 'forbidden'; end if; return (select email from auth.users where id=uid); end $$;
create or replace function public.admin_force_logout(uid uuid) returns void language plpgsql security definer set search_path=public,auth as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from auth.sessions where user_id=uid;
  insert into audit_log(actor,action,target) values(auth.uid(),'force_logout',uid::text);
end $$;

-- ============ v39.5: push, server health ============
create table if not exists public.push_subscriptions(
  endpoint text primary key, user_id uuid not null references profiles(id) on delete cascade,
  subscription jsonb not null, created_at timestamptz default now());
alter table push_subscriptions enable row level security;
create policy push_own on push_subscriptions for all using (user_id=auth.uid()) with check (user_id=auth.uid());

create or replace function public.admin_stats() returns json language plpgsql security definer set search_path=public,storage as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  return json_build_object(
   'users',(select count(*) from profiles),
   'dau',(select count(*) from profiles where last_seen_at>now()-interval '1 day'),
   'mau',(select count(*) from profiles where last_seen_at>now()-interval '30 days'),
   'posts',(select count(*) from posts where kind='post'),'reels',(select count(*) from posts where kind='reel'),
   'stories',(select count(*) from posts where kind='story'),'messages',(select count(*) from messages),
   'storage_bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects),
   'db_bytes',pg_database_size(current_database()),
   'revenue',(select coalesce(sum(amount_inr),0) from orders where status='paid'),
   'open_reports',(select count(*) from reports where status='open'),
   'connections',(select count(*) from pg_stat_activity where datname=current_database()),
   'cache_hit_pct',(select round(100.0*sum(blks_hit)/nullif(sum(blks_hit+blks_read),0),1) from pg_stat_database where datname=current_database()),
   'longest_query_s',(select coalesce(max(extract(epoch from now()-query_start)),0)::int from pg_stat_activity where state='active' and datname=current_database() and pid<>pg_backend_pid()));
end $$;

-- ============ v39.6: invites, blocking, message privacy, receipts, delete, reactivation ============
alter table public.profiles add column if not exists msg_privacy text not null default 'everyone' check (msg_privacy in ('everyone','followers','nobody'));
alter table public.profiles add column if not exists read_receipts boolean not null default true;
alter table public.profiles add column if not exists show_online boolean not null default true;
alter table public.profiles add column if not exists invite_code text unique default substr(md5(random()::text||clock_timestamp()::text),1,8);
alter table public.profiles add column if not exists invited_by uuid references public.profiles(id) on delete set null;
update public.profiles set invite_code=substr(md5(random()::text||id::text),1,8) where invite_code is null;

alter table public.messages add column if not exists delivered_at timestamptz;
alter table public.messages add column if not exists read_at timestamptz;
alter table public.messages add column if not exists deleted_for_everyone boolean not null default false;
create table if not exists public.message_hidden(user_id uuid references profiles(id) on delete cascade, message_id uuid references messages(id) on delete cascade, primary key(user_id,message_id));
alter table message_hidden enable row level security;
create policy hidden_own on message_hidden for all using (user_id=auth.uid()) with check (user_id=auth.uid());

create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.role:=old.role; new.is_banned:=old.is_banned; new.is_verified:=old.is_verified; new.is_channel:=old.is_channel;
    new.ban_until:=old.ban_until; new.shadowbanned:=old.shadowbanned; new.invite_code:=old.invite_code;
    if coalesce(current_setting('vingup.bypass',true),'')<>'1' then new.invited_by:=old.invited_by; end if;
  end if; return new;
end $$;

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a)) $$;

-- blocked, shadowbanned and deactivated authors are hidden
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (
  (is_hidden=false or is_staff()) and (expires_at is null or expires_at>now() or user_id=auth.uid())
  and (user_id=auth.uid() or is_staff() or (
        not exists(select 1 from profiles p where p.id=posts.user_id and (p.shadowbanned or p.is_deactivated))
        and not is_blocked_between(auth.uid(),posts.user_id)))
  and (visibility='Public' or user_id=auth.uid()
    or (visibility='Followers' and exists(select 1 from follows f where f.follower=auth.uid() and f.following=posts.user_id))));

drop policy if exists follows_add on public.follows;
create policy follows_add on public.follows for insert with check (follower=auth.uid() and not_banned() and not is_blocked_between(follower,following));

create or replace function public.block_user(uid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if uid=auth.uid() then raise exception 'You cannot block yourself'; end if;
  insert into blocks(blocker,blocked) values(auth.uid(),uid) on conflict do nothing;
  delete from follows where (follower=auth.uid() and following=uid) or (follower=uid and following=auth.uid());
end $$;
create or replace function public.unblock_user(uid uuid) returns void language sql security definer set search_path=public as
$$ delete from blocks where blocker=auth.uid() and blocked=uid $$;

-- sending is refused between blocked users
create or replace function public.can_send(c uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from conversation_members m join conversations v on v.id=m.conversation_id
   where m.conversation_id=c and m.user_id=auth.uid() and (v.type<>'channel' or m.role in ('owner','admin'))
   and not (v.type='dm' and exists(select 1 from conversation_members o where o.conversation_id=c and o.user_id<>auth.uid() and is_blocked_between(auth.uid(),o.user_id)))) $$;

-- who may start a chat: honours the other person's message privacy and blocks
create or replace function public.get_or_create_dm(other uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid; pr text;
begin
  if auth.uid() is null or other=auth.uid() then raise exception 'invalid'; end if;
  if exists(select 1 from blocks where blocker=auth.uid() and blocked=other) then raise exception 'You blocked this user. Unblock them to message.'; end if;
  if exists(select 1 from blocks where blocker=other and blocked=auth.uid()) then raise exception 'You cannot message this user'; end if;
  select c.id into cid from conversations c where c.type='dm'
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=auth.uid())
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=other) limit 1;
  if cid is not null then return cid; end if;
  select msg_privacy into pr from profiles where id=other;
  if pr='nobody' then raise exception 'This user is not accepting messages'; end if;
  if pr='followers' and not exists(select 1 from follows where follower=auth.uid() and following=other) then raise exception 'Follow this user first. They only accept messages from followers'; end if;
  insert into conversations(type,created_by) values('dm',auth.uid()) returning id into cid;
  insert into conversation_members(conversation_id,user_id,role) values(cid,auth.uid(),'member'),(cid,other,'member');
  return cid;
end $$;

create or replace function public.mark_delivered(cid uuid) returns void language sql security definer set search_path=public as
$$ update messages set delivered_at=now() where conversation_id=cid and sender_id<>auth.uid() and delivered_at is null and is_member(cid) $$;
create or replace function public.mark_read(cid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_member(cid) then return; end if;
  if (select read_receipts from profiles where id=auth.uid()) then
    update messages set read_at=now(), delivered_at=coalesce(delivered_at,now()) where conversation_id=cid and sender_id<>auth.uid() and read_at is null;
  end if;
end $$;
create or replace function public.delete_message_everyone(mid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  update messages set body='This message was deleted', deleted_for_everyone=true where id=mid and (sender_id=auth.uid() or is_staff());
  if not found then raise exception 'You can only delete your own messages'; end if;
end $$;
create or replace function public.hide_message(mid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from messages m where m.id=mid and is_member(m.conversation_id)) then raise exception 'not allowed'; end if;
  insert into message_hidden(user_id,message_id) values(auth.uid(),mid) on conflict do nothing;
end $$;

create or replace function public.claim_invite(code text) returns void language plpgsql security definer set search_path=public as $$
declare inviter uuid;
begin
  select id into inviter from profiles where invite_code=code and id<>auth.uid();
  if inviter is null then return; end if;
  perform set_config('vingup.bypass','1',true);
  update profiles set invited_by=inviter where id=auth.uid() and invited_by is null;
end $$;

create or replace function public.admin_set_deactivated(uid uuid, flag boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  update profiles set is_deactivated=flag where id=uid and role not in ('admin','owner');
  insert into audit_log(actor,action,target) values(auth.uid(),case when flag then 'deactivate' else 'activate' end,uid::text);
end $$;

-- accounts that look suspicious: 3+ open reports against them, or blocked by 5+ people
create or replace function public.admin_suspicious() returns table(id uuid, username text, full_name text, bio text, role text, is_banned boolean, ban_until timestamptz, shadowbanned boolean, is_verified boolean, is_deactivated boolean, reports bigint, blocked_by bigint)
language plpgsql security definer set search_path=public as $$
begin
  if not is_staff() then raise exception 'forbidden'; end if;
  return query
  select p.id,p.username,p.full_name,p.bio,p.role,p.is_banned,p.ban_until,p.shadowbanned,p.is_verified,p.is_deactivated,
    (select count(*) from reports r where r.target_type='user' and r.target_id=p.id::text and r.status='open'),
    (select count(*) from blocks b where b.blocked=p.id)
  from profiles p
  where (select count(*) from reports r where r.target_type='user' and r.target_id=p.id::text and r.status='open')>=3
     or (select count(*) from blocks b where b.blocked=p.id)>=5
  order by 11 desc, 12 desc limit 100;
end $$;

-- ============ v39.7: message requests ============
alter table public.conversation_members add column if not exists accepted boolean not null default true;

create or replace function public.get_or_create_dm(other uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid; pr text; known boolean;
begin
  if auth.uid() is null or other=auth.uid() then raise exception 'invalid'; end if;
  if exists(select 1 from blocks where blocker=auth.uid() and blocked=other) then raise exception 'You blocked this user. Unblock them to message.'; end if;
  if exists(select 1 from blocks where blocker=other and blocked=auth.uid()) then raise exception 'You cannot message this user'; end if;
  select c.id into cid from conversations c where c.type='dm'
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=auth.uid())
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=other) limit 1;
  if cid is not null then return cid; end if;
  select msg_privacy into pr from profiles where id=other;
  if pr='nobody' then raise exception 'This user is not accepting messages'; end if;
  if pr='followers' and not exists(select 1 from follows where follower=auth.uid() and following=other) then raise exception 'Follow this user first. They only accept messages from followers'; end if;
  -- a chat from someone the receiver does not follow arrives as a message request
  known:=exists(select 1 from follows where follower=other and following=auth.uid());
  insert into conversations(type,created_by) values('dm',auth.uid()) returning id into cid;
  insert into conversation_members(conversation_id,user_id,role,accepted) values(cid,auth.uid(),'member',true),(cid,other,'member',known);
  return cid;
end $$;

create or replace function public.accept_request(cid uuid) returns void language sql security definer set search_path=public as
$$ update conversation_members set accepted=true where conversation_id=cid and user_id=auth.uid() $$;
create or replace function public.decline_request(cid uuid) returns void language sql security definer set search_path=public as
$$ delete from conversation_members where conversation_id=cid and user_id=auth.uid() and accepted=false $$;

-- no read receipts are sent for chats you have not accepted
create or replace function public.mark_read(cid uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_member(cid) then return; end if;
  if (select read_receipts from profiles where id=auth.uid())
     and exists(select 1 from conversation_members where conversation_id=cid and user_id=auth.uid() and accepted) then
    update messages set read_at=now(), delivered_at=coalesce(delivered_at,now()) where conversation_id=cid and sender_id<>auth.uid() and read_at is null;
  end if;
end $$;

-- ============ v39.8: call history and live streaming ============
create table if not exists public.call_logs(
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  caller uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('audio','video')),
  is_group boolean not null default false,
  status text not null check (status in ('completed','missed','declined')),
  duration_s int not null default 0,
  created_at timestamptz not null default now());
alter table call_logs enable row level security;
create policy calls_read on call_logs for select using (is_member(conversation_id));
create policy calls_add on call_logs for insert with check (caller=auth.uid() and is_member(conversation_id));

create table if not exists public.lives(host uuid primary key references profiles(id) on delete cascade, title text not null default '', started_at timestamptz not null default now());
alter table lives enable row level security;
create policy lives_read on lives for select to authenticated using (not is_blocked_between(auth.uid(),host));
create policy lives_add on lives for insert with check (host=auth.uid() and not_banned());
create policy lives_del on lives for delete using (host=auth.uid() or is_staff());

-- ============ v39.9: follow back, "mutual" message privacy, real notifications ============
alter table public.likes add column if not exists created_at timestamptz default now();
alter table public.profiles drop constraint if exists profiles_msg_privacy_check;
alter table public.profiles add constraint profiles_msg_privacy_check check (msg_privacy in ('everyone','followers','mutual','nobody'));

create or replace function public.get_or_create_dm(other uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare cid uuid; pr text; known boolean;
begin
  if auth.uid() is null or other=auth.uid() then raise exception 'invalid'; end if;
  if exists(select 1 from blocks where blocker=auth.uid() and blocked=other) then raise exception 'You blocked this user. Unblock them to message.'; end if;
  if exists(select 1 from blocks where blocker=other and blocked=auth.uid()) then raise exception 'You cannot message this user'; end if;
  select c.id into cid from conversations c where c.type='dm'
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=auth.uid())
    and exists(select 1 from conversation_members where conversation_id=c.id and user_id=other) limit 1;
  if cid is not null then return cid; end if;
  select msg_privacy into pr from profiles where id=other;
  if pr='nobody' then raise exception 'This user is not accepting messages'; end if;
  if pr in ('followers','mutual') and not exists(select 1 from follows where follower=auth.uid() and following=other) then raise exception 'Follow this user first. They only accept messages from followers'; end if;
  known:=exists(select 1 from follows where follower=other and following=auth.uid());
  if pr='mutual' and not known then raise exception 'This user only accepts messages from people they follow back'; end if;
  insert into conversations(type,created_by) values('dm',auth.uid()) returning id into cid;
  insert into conversation_members(conversation_id,user_id,role,accepted) values(cid,auth.uid(),'member',true),(cid,other,'member',known);
  return cid;
end $$;

alter publication supabase_realtime add table public.follows;

-- ============ v39.10: promotions and payouts are off until the admin switches them on ============
create or replace function public.feature_on(k text) returns boolean language sql stable security definer set search_path=public as
$$ select coalesce((select (value->>k)::boolean from app_config where key='flags'),false) $$;

update public.app_config set value = value || '{"promotions":false,"payouts":false}'::jsonb where key='flags' and not (value ? 'promotions');

drop policy if exists payout_own on public.payout_settings;
create policy payout_read on public.payout_settings for select using (user_id=auth.uid());
create policy payout_ins on public.payout_settings for insert with check (user_id=auth.uid() and (feature_on('payouts') or is_admin()));
create policy payout_upd on public.payout_settings for update using (user_id=auth.uid()) with check (user_id=auth.uid() and (feature_on('payouts') or is_admin()));
create policy payout_del on public.payout_settings for delete using (user_id=auth.uid());

drop policy if exists payreq_add on public.payout_requests;
create policy payreq_add on public.payout_requests for insert with check (user_id=auth.uid() and feature_on('payouts'));
drop policy if exists boost_add on public.boost_requests;
create policy boost_add on public.boost_requests for insert with check (user_id=auth.uid() and feature_on('promotions'));

-- ============ v40.0 FINAL: legal docs, search, anti-spam ============
insert into public.legal_docs(slug,title) values('copyright','Copyright and Takedown Policy'),('contact','Contact and Grievance Officer') on conflict do nothing;

create extension if not exists pg_trgm;
create index if not exists posts_body_trgm on public.posts using gin (body gin_trgm_ops);
create index if not exists posts_user_time on public.posts(user_id,created_at);
create index if not exists comments_user_time on public.comments(user_id,created_at);
create index if not exists messages_sender_time on public.messages(sender_id,created_at);

-- editing a post is checked against banned words too
drop trigger if exists bw_posts_upd on public.posts;
create trigger bw_posts_upd before update of body on public.posts for each row execute function check_banned_words();

-- anti-spam limits (staff are exempt)
create or replace function public.rate_limit() returns trigger language plpgsql security definer set search_path=public as $$
declare n int; uid uuid;
begin
  if is_staff() then return new; end if;
  if tg_table_name='posts' then
    select count(*) into n from posts where user_id=new.user_id and created_at>now()-interval '1 hour';
    if n>=30 then raise exception 'You are posting too fast. Please wait a little.'; end if;
  elsif tg_table_name='comments' then
    select count(*) into n from comments where user_id=new.user_id and created_at>now()-interval '5 minutes';
    if n>=30 then raise exception 'You are commenting too fast. Please wait a little.'; end if;
  elsif tg_table_name='messages' then
    select count(*) into n from messages where sender_id=new.sender_id and created_at>now()-interval '1 minute';
    if n>=60 then raise exception 'You are sending messages too fast. Please wait a moment.'; end if;
  elsif tg_table_name='follows' then
    select count(*) into n from follows where follower=new.follower and created_at>now()-interval '1 hour';
    if n>=150 then raise exception 'You are following too many people too fast. Try again later.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists rl_posts on public.posts; create trigger rl_posts before insert on public.posts for each row execute function rate_limit();
drop trigger if exists rl_comments on public.comments; create trigger rl_comments before insert on public.comments for each row execute function rate_limit();
drop trigger if exists rl_messages on public.messages; create trigger rl_messages before insert on public.messages for each row execute function rate_limit();
drop trigger if exists rl_follows on public.follows; create trigger rl_follows before insert on public.follows for each row execute function rate_limit();

-- ============ v40.1: music library (free tracks now, commercial B2B tracks only after licence approval) ============
create table if not exists public.music_tracks(
  id uuid primary key default gen_random_uuid(),
  title text not null, artist text not null default '', genre text not null default '', mood text not null default '',
  duration_s int not null default 0, audio_url text not null unique,
  source text not null default 'free' check (source in ('original','free','commercial')),
  license_type text not null default '', attribution text not null default '',
  licensor text not null default '', license_ref text not null default '', license_url text not null default '',
  territories text not null default 'Worldwide', license_expires date,
  license_status text not null default 'pending' check (license_status in ('approved','pending','rejected')),
  active boolean not null default false,
  created_by uuid references profiles(id) on delete set null, created_at timestamptz not null default now(),
  approved_by uuid references profiles(id) on delete set null, approved_at timestamptz,
  constraint active_needs_license check (not active or license_status='approved'),
  constraint commercial_needs_ref check (source<>'commercial' or license_status<>'approved' or (licensor<>'' and license_ref<>'' and license_expires is not null)),
  constraint free_needs_url check (source<>'free' or license_status<>'approved' or license_url<>''));
alter table public.music_tracks enable row level security;
create policy music_read on public.music_tracks for select using (is_staff() or (active and license_status='approved' and (license_expires is null or license_expires>=current_date)));
create policy music_write on public.music_tracks for all using (is_admin()) with check (is_admin());

create or replace function public.music_usable(mid uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from music_tracks where id=mid and active and license_status='approved' and (license_expires is null or license_expires>=current_date)) $$;
alter table public.posts add column if not exists music_id uuid references public.music_tracks(id) on delete set null;
drop policy if exists posts_add on public.posts;
create policy posts_add on public.posts for insert with check (user_id=auth.uid() and not_banned() and (music_id is null or music_usable(music_id)));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('music','music',true,20971520,array['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/x-wav','audio/webm'])
on conflict(id) do nothing;
create policy music_files_read on storage.objects for select using (bucket_id='music');
create policy music_files_admin on storage.objects for all to authenticated using (bucket_id='music' and is_admin()) with check (bucket_id='music' and is_admin());

-- 8 original tracks composed for Vingup Chat (your own work, free to use, no attribution needed)
insert into public.music_tracks(title,artist,genre,mood,duration_s,audio_url,source,license_type,license_url,license_status,active,approved_at)
select t.title,t.artist,t.genre,t.mood,t.dur,t.url,'original','Original work for Vingup Chat (CC0)','https://creativecommons.org/publicdomain/zero/1.0/','approved',true,now()
from (values
('Sunrise Lofi','Vingup Originals','Lofi Chill','Chill',25,'music/sunrise-lofi.mp3'),
('City Lights','Vingup Originals','House','Energetic',31,'music/city-lights.mp3'),
('Calm Waters','Vingup Originals','Ambient','Calm',32,'music/calm-waters.mp3'),
('Desi Groove','Vingup Originals','Regional','Festive',30,'music/desi-groove.mp3'),
('Happy Steps','Vingup Originals','Pop Acoustic','Happy',30,'music/happy-steps.mp3'),
('Midnight Drive','Vingup Originals','Synthwave','Cool',29,'music/midnight-drive.mp3'),
('Soft Piano Day','Vingup Originals','Piano','Calm',27,'music/soft-piano-day.mp3'),
('Festival Beat','Vingup Originals','Dance','Energetic',30,'music/festival-beat.mp3')
) as t(title,artist,genre,mood,dur,url)
on conflict (audio_url) do nothing;

-- ============ v40.2: 32 original free tracks (adds the 24 new ones; existing rows are kept) ============
insert into public.music_tracks(title,artist,genre,mood,duration_s,audio_url,source,license_type,license_url,license_status,active,approved_at)
select t.title,t.artist,t.genre,t.mood,t.dur,t.url,'original','Original work for Vingup Chat (CC0)','https://creativecommons.org/publicdomain/zero/1.0/','approved',true,now()
from (values
('Sunrise Lofi','Vingup Originals','Lofi Chill','Chill',25,'music/sunrise-lofi.mp3'),
('City Lights','Vingup Originals','House','Energetic',31,'music/city-lights.mp3'),
('Calm Waters','Vingup Originals','Ambient','Calm',32,'music/calm-waters.mp3'),
('Desi Groove','Vingup Originals','Regional','Festive',30,'music/desi-groove.mp3'),
('Happy Steps','Vingup Originals','Pop Acoustic','Happy',30,'music/happy-steps.mp3'),
('Midnight Drive','Vingup Originals','Synthwave','Cool',29,'music/midnight-drive.mp3'),
('Soft Piano Day','Vingup Originals','Piano','Calm',27,'music/soft-piano-day.mp3'),
('Festival Beat','Vingup Originals','Dance','Energetic',30,'music/festival-beat.mp3'),
('Morning Chai','Vingup Originals','Bossa Nova','Relaxed',30,'music/morning-chai.mp3'),
('Neon Rain','Vingup Originals','Trap','Cool',31,'music/neon-rain.mp3'),
('Island Breeze','Vingup Originals','Reggae','Happy',29,'music/island-breeze.mp3'),
('Open Road','Vingup Originals','Rock','Energetic',31,'music/open-road.mp3'),
('Dhol Dhamaka','Vingup Originals','Regional','Festive',31,'music/dhol-dhamaka.mp3'),
('Blue Hour Jazz','Vingup Originals','Jazz','Chill',30,'music/blue-hour-jazz.mp3'),
('Pixel Quest','Vingup Originals','Chiptune','Playful',29,'music/pixel-quest.mp3'),
('Skyline Epic','Vingup Originals','Cinematic','Epic',30,'music/skyline-epic.mp3'),
('Lagos Nights','Vingup Originals','Afrobeat','Groovy',31,'music/lagos-nights.mp3'),
('Jungle Bounce','Vingup Originals','Playful','Playful',29,'music/jungle-bounce.mp3'),
('Morning Bhajan','Vingup Originals','Devotional','Peaceful',30,'music/morning-bhajan.mp3'),
('Rainy Window','Vingup Originals','Ambient','Calm',31,'music/rainy-window.mp3'),
('Gym Hero','Vingup Originals','Workout','Energetic',30,'music/gym-hero.mp3'),
('Golden Hour','Vingup Originals','Lofi Chill','Chill',29,'music/golden-hour.mp3'),
('Weekend Vibes','Vingup Originals','Pop Acoustic','Happy',30,'music/weekend-vibes.mp3'),
('Starlit Piano','Vingup Originals','Piano','Emotional',30,'music/starlit-piano.mp3'),
('Cyber Pulse','Vingup Originals','Synthwave','Cool',30,'music/cyber-pulse.mp3'),
('Monsoon Mood','Vingup Originals','Ambient','Calm',29,'music/monsoon-mood.mp3'),
('Dance Floor','Vingup Originals','House','Energetic',31,'music/dance-floor.mp3'),
('Wedding Dhol','Vingup Originals','Regional','Festive',29,'music/wedding-dhol.mp3'),
('Tea Garden','Vingup Originals','Bossa Nova','Peaceful',32,'music/tea-garden.mp3'),
('Victory Lap','Vingup Originals','Dance','Energetic',30,'music/victory-lap.mp3'),
('Road Trip Pop','Vingup Originals','Pop Acoustic','Happy',31,'music/road-trip-pop.mp3'),
('Midnight Jazz Cafe','Vingup Originals','Jazz','Chill',30,'music/midnight-jazz-cafe.mp3')
) as t(title,artist,genre,mood,dur,url)
on conflict (audio_url) do nothing;

-- ============ v40.3: automatic moderation reports ============
alter table public.reports alter column reporter drop not null;
alter table public.reports add column if not exists auto boolean not null default false;

-- ============ v40.4: views, ranked feed, Founder badge, in-app notifications, anti-fraud, cleanup ============
alter table public.posts add column if not exists view_count int not null default 0;
alter table public.profiles add column if not exists is_founder boolean not null default false;
create index if not exists likes_user_time on public.likes(user_id,created_at);
create index if not exists posts_kind_time on public.posts(kind,created_at desc);

-- one counted view per account per post (blocks simple view-botting); at most 600 per hour per account
create table if not exists public.post_view_log(user_id uuid references profiles(id) on delete cascade, post_id uuid references posts(id) on delete cascade, created_at timestamptz not null default now(), primary key(user_id,post_id));
alter table public.post_view_log enable row level security;
create or replace function public.record_views(ids uuid[]) returns void language plpgsql security definer set search_path=public as $$
declare n int;
begin
  if auth.uid() is null or ids is null then return; end if;
  select count(*) into n from post_view_log where user_id=auth.uid() and created_at>now()-interval '1 hour';
  if n>=600 then return; end if;
  with ins as (insert into post_view_log(user_id,post_id) select auth.uid(),p.id from posts p where p.id=any(ids[1:50]) and p.user_id<>auth.uid() and p.is_hidden=false on conflict do nothing returning post_id)
  update posts set view_count=view_count+1 where id in (select post_id from ins);
end $$;

-- in-app notifications created by the system (milestones, Founder badge)
create table if not exists public.app_notifications(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade, kind text not null, body text not null, ref_id uuid, read boolean not null default false, created_at timestamptz not null default now());
create index if not exists appn_user_time on public.app_notifications(user_id,created_at desc);
alter table public.app_notifications enable row level security;
create policy appn_read on public.app_notifications for select using (user_id=auth.uid());
create policy appn_update on public.app_notifications for update using (user_id=auth.uid()) with check (user_id=auth.uid());

create or replace function public.view_milestone() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.view_count in (100,1000,10000,100000,1000000) and new.view_count>old.view_count then
    insert into app_notifications(user_id,kind,body,ref_id) values(new.user_id,'milestone','Your post reached '||to_char(new.view_count,'FM999,999,999')||' views',new.id);
  end if; return new;
end $$;
drop trigger if exists posts_view_milestone on public.posts;
create trigger posts_view_milestone after update of view_count on public.posts for each row execute function public.view_milestone();

-- Founder badge: inviting 5 friends who sign up with your link
create or replace function public.protect_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null and not is_admin() and coalesce(current_setting('vingup.bypass',true),'')<>'1' then
    new.role:=old.role; new.is_banned:=old.is_banned; new.is_verified:=old.is_verified; new.is_channel:=old.is_channel;
    new.ban_until:=old.ban_until; new.shadowbanned:=old.shadowbanned; new.invite_code:=old.invite_code;
    new.invited_by:=old.invited_by; new.is_founder:=old.is_founder;
  end if; return new;
end $$;
create or replace function public.founder_check() returns trigger language plpgsql security definer set search_path=public as $$
declare n int;
begin
  if new.invited_by is not null and old.invited_by is null then
    select count(*) into n from profiles where invited_by=new.invited_by;
    if n>=5 and not (select is_founder from profiles where id=new.invited_by) then
      perform set_config('vingup.bypass','1',true);
      update profiles set is_founder=true where id=new.invited_by;
      insert into app_notifications(user_id,kind,body) values(new.invited_by,'founder','You earned the Founder badge for inviting 5 friends. You get priority profile verification.');
    end if;
  end if; return new;
end $$;
drop trigger if exists profiles_founder on public.profiles;
create trigger profiles_founder after update of invited_by on public.profiles for each row execute function public.founder_check();

-- ranked "For you" feed: recent posts scored by likes, comments, views, freshness, people you follow and authors you like
create or replace function public.ranked_post_ids(lim int default 30, off int default 0) returns setof uuid language sql stable as $$
  with liked_authors as (select p.user_id, count(*) c from likes l join posts p on p.id=l.post_id where l.user_id=auth.uid() group by 1),
  cand as (select p.id,p.user_id,p.created_at,p.view_count,(select count(*) from likes x where x.post_id=p.id) lk,(select count(*) from comments x where x.post_id=p.id) cm
           from posts p where p.kind='post' and p.is_hidden=false and p.created_at>now()-interval '14 days')
  select c.id from cand c
  order by ((c.lk + 3*c.cm + 0.2*c.view_count + 2*coalesce((select la.c from liked_authors la where la.user_id=c.user_id),0)
            + case when exists(select 1 from follows f where f.follower=auth.uid() and f.following=c.user_id) then 8 else 0 end)
           / power(extract(epoch from now()-c.created_at)/3600.0+2,1.4)) desc, c.created_at desc
  limit lim offset off
$$;

-- anti-fraud: cap likes per hour
create or replace function public.rate_limit() returns trigger language plpgsql security definer set search_path=public as $$
declare n int;
begin
  if is_staff() then return new; end if;
  if tg_table_name='posts' then
    select count(*) into n from posts where user_id=new.user_id and created_at>now()-interval '1 hour';
    if n>=30 then raise exception 'You are posting too fast. Please wait a little.'; end if;
  elsif tg_table_name='comments' then
    select count(*) into n from comments where user_id=new.user_id and created_at>now()-interval '5 minutes';
    if n>=30 then raise exception 'You are commenting too fast. Please wait a little.'; end if;
  elsif tg_table_name='messages' then
    select count(*) into n from messages where sender_id=new.sender_id and created_at>now()-interval '1 minute';
    if n>=60 then raise exception 'You are sending messages too fast. Please wait a moment.'; end if;
  elsif tg_table_name='follows' then
    select count(*) into n from follows where follower=new.follower and created_at>now()-interval '1 hour';
    if n>=150 then raise exception 'You are following too many people too fast. Try again later.'; end if;
  elsif tg_table_name='likes' then
    select count(*) into n from likes where user_id=new.user_id and created_at>now()-interval '1 hour';
    if n>=300 then raise exception 'You are liking too fast. Please slow down.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists rl_likes on public.likes; create trigger rl_likes before insert on public.likes for each row execute function rate_limit();

-- housekeeping: keeps the database small and fast. Schedule it daily (see commented line).
create or replace function public.cleanup_old_data() returns void language plpgsql security definer set search_path=public as $$
begin
  delete from app_notifications where read and created_at<now()-interval '90 days';
  delete from posts where kind='story' and expires_at<now()-interval '7 days';
  delete from call_logs where created_at<now()-interval '180 days';
  delete from reports where status<>'open' and created_at<now()-interval '365 days';
end $$;
-- In Supabase: Database > Extensions > enable pg_cron, then run:
-- select cron.schedule('vingup-cleanup','0 3 * * *','select public.cleanup_old_data()');

-- ============ v40.6: music, Trending and video are "Coming soon" until the admin switches them on ============
update public.app_config set value = value || jsonb_build_object('music',coalesce(value->'music','false'::jsonb),'trending',coalesce(value->'trending','false'::jsonb),'videos',coalesce(value->'videos','false'::jsonb)) where key='flags';

-- users cannot publish video, Trending clips or music until the switch is on (admins and the seeding script are exempt)
create or replace function public.enforce_media_features() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if new.media_type='video' and not feature_on('videos') then raise exception 'Video uploads are coming soon'; end if;
  if new.kind='reel' and not feature_on('trending') then raise exception 'Trending is coming soon'; end if;
  if new.music_id is not null and not feature_on('music') then raise exception 'Music is coming soon'; end if;
  return new;
end $$;
drop trigger if exists posts_media_features on public.posts;
create trigger posts_media_features before insert on public.posts for each row execute function enforce_media_features();

-- and nobody sees existing video, Trending or music while the switches are off (staff can still see them)
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using (
  (is_hidden=false or is_staff()) and (expires_at is null or expires_at>now() or user_id=auth.uid())
  and (user_id=auth.uid() or is_staff() or (
        not exists(select 1 from profiles p where p.id=posts.user_id and (p.shadowbanned or p.is_deactivated))
        and not is_blocked_between(auth.uid(),posts.user_id)))
  and (visibility='Public' or user_id=auth.uid()
       or (visibility='Followers' and exists(select 1 from follows f where f.follower=auth.uid() and f.following=posts.user_id)))
  and (is_staff() or ((media_type is distinct from 'video' or (select feature_on('videos'))) and (kind<>'reel' or (select feature_on('trending'))))));

drop policy if exists music_read on public.music_tracks;
create policy music_read on public.music_tracks for select using (is_staff() or ((select feature_on('music')) and active and license_status='approved' and (license_expires is null or license_expires>=current_date)));
