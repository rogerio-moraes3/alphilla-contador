create schema if not exists alphilla;
revoke all on schema alphilla from public, anon, authenticated;
create table alphilla.trials(uid uuid primary key, started timestamptz not null default now());
create table alphilla.orders(
 ref uuid primary key default gen_random_uuid(), uid uuid not null, route text not null,
 amount integer not null, created timestamptz not null default now(), base uuid references alphilla.orders,
 state text not null default 'pending', provider_id text unique);
create index orders_user on alphilla.orders(uid,state);
create unique index one_pending on alphilla.orders(uid) where state='pending';
create table alphilla.offers(id uuid primary key default gen_random_uuid(), uid uuid not null, created timestamptz default now());
create table alphilla.groups(id uuid primary key default gen_random_uuid(), owner uuid not null,
 first_day date not null,last_day date not null,metric text not null,goal bigint not null,closed boolean default false);
create table alphilla.members(g uuid references alphilla.groups, uid uuid not null,nickname text not null,
 score bigint,primary key(g,uid),unique(g,nickname));
create index members_user on alphilla.members(uid);
alter table alphilla.trials enable row level security;
alter table alphilla.orders enable row level security;
alter table alphilla.offers enable row level security;
alter table alphilla.groups enable row level security;
alter table alphilla.members enable row level security;

create function public.alphilla_v4(u uuid, op text, d jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 t timestamptz; b uuid; premium boolean; st text; key uuid; grp alphilla.groups%rowtype;
 a text:=d->>'action'; today date:=(now() at time zone 'America/Sao_Paulo')::date;
 nick text:=trim(d->>'nickname'); n bigint; result jsonb; o alphilla.orders%rowtype;
begin
 if u is null then raise exception 'identity'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 select ref into b from alphilla.orders where uid=u and state='approved' and route='BASIC_DIRECT';
 select exists(select from alphilla.orders where uid=u and state='approved' and
  (route in ('PREMIUM_DIRECT','PREMIUM_POPUP') or (route='BASIC_TO_PREMIUM' and base=b))) into premium;
 if op='trial' and b is null and not premium then
  insert into alphilla.trials(uid) values(u) on conflict do nothing;
 end if;
 select started+interval '168 hours' into t from alphilla.trials where uid=u;
 st:=case when premium then 'PREMIUM_LIFETIME' when b is not null then 'BASIC_LIFETIME'
  when t>now() then 'FREE_TRIAL_ACTIVE' when t is null then 'NOT_ACTIVATED' else 'EXPIRED_READ_ONLY' end;
 if op in ('access','trial','restore','login') then
  return jsonb_build_object('state',st,'server_now',floor(extract(epoch from now())*1000),
   'trial_end',floor(extract(epoch from t)*1000));
 elsif op='basic' and not premium and b is null then
  insert into alphilla.offers(uid) values(u) returning id into key;
  return jsonb_build_object('selection',key);
 elsif op='intent' and not premium then
  if (d->>'route'='BASIC_TO_PREMIUM')<>(b is not null) then raise exception 'plan'; end if;
  if d->>'route' in ('BASIC_DIRECT','PREMIUM_POPUP') then
   delete from alphilla.offers where uid=u and id=(d->>'selection')::uuid and created>now()-interval '15 minutes';
   if not found then raise exception 'selection'; end if;
  end if;
  insert into alphilla.orders(uid,route,amount,base) values(u,d->>'route',(d->>'amount')::integer,b) returning * into o;
  return jsonb_build_object('reference',o.ref,'amount',o.amount,'route',o.route,'currency','BRL');
 elsif op='challenge' then
  if a='list' then
   select coalesce(jsonb_agg(jsonb_build_object('id',replace(x.id::text,'-',''),'owner',x.owner=u,
   'metric',x.metric,'first',x.first_day,'last',x.last_day,'goal',x.goal,'closed',x.closed or today>x.last_day)),'[]')
   into result from alphilla.groups x join alphilla.members m on x.id=m.g where m.uid=u;
   return jsonb_build_object('items',result);
  end if;
  if st not in ('PREMIUM_LIFETIME','FREE_TRIAL_ACTIVE') and a not in ('leave','withdraw') then raise exception 'premium'; end if;
  if a='create' then
   insert into alphilla.groups(owner,first_day,last_day,metric,goal)
    values(u,(d->>'first')::date,(d->>'last')::date,d->>'metric',(d->>'goal')::bigint) returning * into grp;
   if grp.first_day>grp.last_day or grp.last_day-grp.first_day>365 or grp.metric not in ('rides','revenue')
     or grp.goal not between 1 and 999999999 then raise exception 'goal'; end if;
  else
   select * into strict grp from alphilla.groups where id=(d->>'id')::uuid for update;
  end if;
  result:=jsonb_build_object('id',replace(grp.id::text,'-',''),'metric',grp.metric,'first',grp.first_day,
   'last',grp.last_day,'goal',grp.goal,'today',today,'closed',grp.closed or today>grp.last_day);
  if a in ('create','join') then
   if grp.closed or today>grp.last_day or nick !~ '^[[:alnum:] _.Á-ÿ-]{1,24}$'
    or (select count(*) from alphilla.members where uid=u)>=100
    or (select count(*) from alphilla.members where members.g=grp.id)>=50 then raise exception 'join'; end if;
   insert into alphilla.members values(grp.id,u,nick,null);
  elsif not exists(select from alphilla.members m where m.g=grp.id and m.uid=u) then
   if a='preview' then return result; end if;
   raise exception 'member';
  end if;
  if a in ('leave','withdraw') then
   if grp.owner=u then update alphilla.groups set closed=true where id=grp.id; end if;
   delete from alphilla.members m where m.g=grp.id and m.uid=u;
   return '{"left":true}';
  elsif a='close' then
   if grp.owner<>u then raise exception 'owner'; end if;
   update alphilla.groups set closed=true where id=grp.id;
   result:=result||'{"closed":true}'::jsonb;
  elsif a='update' then
   n:=(d->>'score')::bigint;
   if n is null or grp.closed or today not between grp.first_day and grp.last_day or n not between 0 and grp.goal then raise exception 'score'; end if;
   update alphilla.members m set score=n where m.g=grp.id and m.uid=u;
  end if;
  return result||jsonb_build_object('owner',grp.owner=u,'rows',(select jsonb_agg(jsonb_build_object('nickname',m.nickname,'score',m.score)
    order by m.score desc nulls last,m.nickname) from alphilla.members m where m.g=grp.id));
 end if;
 raise exception 'invalid';
end $$;
revoke execute on function public.alphilla_v4(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.alphilla_v4(uuid,text,jsonb) to service_role;
