-- Vingup chat update: photos, videos, view once, reply, forward, bulk delete.
-- Adds to your database. It does not remove any users or messages. Safe to run again.
alter table public.messages add column if not exists media_path text;
alter table public.messages add column if not exists media_type text check (media_type in ('image','video'));
alter table public.messages add column if not exists view_once boolean not null default false;
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists forwarded boolean not null default false;

create table if not exists public.message_views(
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key(message_id,user_id));
alter table public.message_views enable row level security;
revoke all on public.message_views from anon, authenticated;
grant select on public.message_views to authenticated;
grant all on public.message_views to service_role;
drop policy if exists views_read on public.message_views;
create policy views_read on public.message_views for select using (user_id=auth.uid()
  or exists(select 1 from public.messages m where m.id=message_id and m.sender_id=auth.uid()));

-- a message may only point at its sender's own file in the same chat
create or replace function public.check_message_extras() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.media_path is not null and (split_part(new.media_path,'/',1)<>new.conversation_id::text
     or split_part(new.media_path,'/',2)<>new.sender_id::text) then raise exception 'Invalid attachment'; end if;
  if new.reply_to is not null and not exists(select 1 from messages where id=new.reply_to and conversation_id=new.conversation_id)
     then raise exception 'Invalid reply'; end if;
  return new;
end $$;
drop trigger if exists msg_extras on public.messages;
create trigger msg_extras before insert on public.messages for each row execute function public.check_message_extras();

-- "delete for everyone" also removes access to the photo or video
create or replace function public.strip_deleted_media() returns trigger language plpgsql as $$
begin
  if new.deleted_for_everyone then new.media_path:=null; new.media_type:=null; new.view_once:=false; end if;
  return new;
end $$;
drop trigger if exists msg_strip on public.messages;
create trigger msg_strip before update on public.messages for each row execute function public.strip_deleted_media();

create or replace function public.open_once(mid uuid) returns text language plpgsql security definer set search_path=public as $$
declare m messages%rowtype;
begin
  select * into m from messages where id=mid;
  if m.id is null or not is_member(m.conversation_id) or not m.view_once or m.media_path is null or m.sender_id=auth.uid()
     then raise exception 'This message cannot be opened'; end if;
  insert into message_views(message_id,user_id) values(mid,auth.uid()) on conflict do nothing;
  if not found then raise exception 'Already opened'; end if;
  return m.media_path;
end $$;

create or replace function public.hide_messages(ids uuid[]) returns void language sql security definer set search_path=public as $$
  insert into message_hidden(user_id,message_id)
  select auth.uid(), m.id from messages m where m.id=any(ids) and is_member(m.conversation_id)
  on conflict do nothing $$;
create or replace function public.clear_chat(cid uuid) returns void language sql security definer set search_path=public as $$
  insert into message_hidden(user_id,message_id)
  select auth.uid(), m.id from messages m where m.conversation_id=cid and is_member(cid)
  on conflict do nothing $$;
revoke execute on function public.open_once(uuid), public.hide_messages(uuid[]), public.clear_chat(uuid) from public, anon;
grant execute on function public.open_once(uuid), public.hide_messages(uuid[]), public.clear_chat(uuid) to authenticated;

-- private storage for chat files (50 MB each)
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chat','chat',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do nothing;

create or replace function public.can_read_chat_file(obj text) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from messages m
    where m.media_path=obj
      and (is_member(m.conversation_id) or exists(select 1 from conversations c where c.id=m.conversation_id and c.type='channel'))
      and (not m.view_once or exists(select 1 from message_views v
             where v.message_id=m.id and v.user_id=auth.uid() and v.opened_at>now()-interval '60 seconds'))) $$;

drop policy if exists chat_read on storage.objects;
create policy chat_read on storage.objects for select to authenticated
  using (bucket_id='chat' and public.can_read_chat_file(name));
drop policy if exists chat_upload on storage.objects;
create policy chat_upload on storage.objects for insert to authenticated
  with check (bucket_id='chat' and (storage.foldername(name))[2]=auth.uid()::text
    and public.can_send(((storage.foldername(name))[1])::uuid));
