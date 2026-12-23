-- Use the same actor lock as battle_room_play and castle_action.
create or replace function public.guard_battle_seat()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
 actor uuid; raid uuid; arena uuid; before_doc jsonb:='{}'; entrants uuid[];
begin
 if tg_table_name='dragon_rooms' then
  if new.state->>'stage' not in ('room','playing') then return new;end if;
  raid:=new.id;
  if tg_op='UPDATE' then
   before_doc:=old.state;
   if jsonb_array_length(new.state->'players')<=jsonb_array_length(before_doc->'players')
     and new.state->'watch'=before_doc->'watch' then return new;end if;
  end if;
  select array_agg(id order by id) into entrants from (
   select (p->>'uid')::uuid id from jsonb_array_elements(new.state->'players') p
   where not coalesce((p->>'out')::boolean,false)
    and not coalesce((before_doc->'players') @> jsonb_build_array(jsonb_build_object('uid',p->>'uid')),false)
   union
   select w::uuid from jsonb_array_elements_text(new.state->'watch') w
   where not coalesce((before_doc->'watch') ? w,false)
  ) added;
 else
  arena:=new.room_id;
  entrants:=array[new.user_id];
 end if;
 foreach actor in array coalesce(entrants,array[]::uuid[]) loop
  perform pg_advisory_xact_lock(hashtextextended(actor::text,91));
  if exists(
   select 1 from dragon_rooms d where d.id is distinct from raid
    and d.updated_at>clock_timestamp()-interval '8 minutes'
    and d.state->>'stage' in ('room','playing')
    and (exists(select from jsonb_array_elements(d.state->'players') p
          where p->>'uid'=actor::text and not coalesce((p->>'out')::boolean,false))
     or ((d.state->'watch') ? actor::text and
       (d.state->'seen'->>actor::text)::numeric>extract(epoch from clock_timestamp())-35))
  ) or exists(
   select 1 from battle_room_members m join battle_rooms r on r.id=m.room_id
    where m.user_id=actor and m.left_at is null and r.id is distinct from arena
    and r.status in ('waiting','playing') and r.updated_at>clock_timestamp()-interval '3 minutes'
  ) or exists(
   select 1 from castle_watchers w join battle_rooms r on r.id=w.room_id
    where w.user_id=actor and r.id is distinct from arena and r.status in ('waiting','playing')
    and w.seen_at>clock_timestamp()-interval '20 seconds'
  ) then
   raise exception '참여 중인 방이 있어요. 먼저 기존 방에서 나와 주세요.';
  end if;
 end loop;
 return new;
end;$$;
revoke all on function public.guard_battle_seat() from public;
create trigger guard_raid_seat before insert or update of state on public.dragon_rooms
 for each row execute function public.guard_battle_seat();
create trigger guard_arena_seat before insert on public.battle_room_members
 for each row execute function public.guard_battle_seat();
create trigger guard_castle_watch before insert on public.castle_watchers
 for each row execute function public.guard_battle_seat();
