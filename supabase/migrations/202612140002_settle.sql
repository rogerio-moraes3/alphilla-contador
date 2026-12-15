create table alphilla.events(event_key text primary key,ref uuid not null,received timestamptz default now());
alter table alphilla.events enable row level security;
create function public.alphilla_settle(r uuid, provider text, status text, event_key text)
returns text language plpgsql security definer set search_path='' as $$
declare o alphilla.orders%rowtype;
begin
 select * into strict o from alphilla.orders where ref=r for update;
 perform pg_advisory_xact_lock(hashtextextended(o.uid::text,0));
 if provider is null or length(provider)=0 or status not in ('approved','pending','failed','refunded','chargeback')
  or (o.provider_id is not null and o.provider_id<>provider) then raise exception 'invalid'; end if;
 insert into alphilla.events values(event_key,r,now()) on conflict do nothing;
 if not found then return 'duplicate'; end if;
 if o.state in ('refunded','chargeback','failed','review') or
 (o.state='approved' and status not in ('refunded','chargeback')) then return 'unchanged'; end if;
 if status='approved' and o.route='BASIC_TO_PREMIUM' and not exists(
 select from alphilla.orders where ref=o.base and uid=o.uid and route='BASIC_DIRECT' and state='approved') then status:='review'; end if;
 update alphilla.orders set state=status,provider_id=provider where ref=r;
 if status in ('refunded','chargeback') then
  update alphilla.orders set state='review' where base=r and state in ('approved','pending');
 end if;
 return status;
end $$;
revoke execute on function public.alphilla_settle(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.alphilla_settle(uuid,text,text,text) to service_role;