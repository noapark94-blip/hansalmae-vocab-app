-- Keep the server gate and advertised deadline on the same clock.
-- A player online at preparation start remains eligible for the full team window.
do $migration$
declare
  fn regprocedure;
  body text;
  old_timeout text := $old$r.prepare_at+interval '5 seconds'$old$;
  new_timeout text := $new$r.prepare_at+(case when r.settings->>'game'='castle' then interval '8 seconds' else interval '5 seconds' end)$new$;
  old_gate text := $old$seen_at>=fresh-interval '6 seconds' and ready_round<>r.round$old$;
  new_gate text := $new$seen_at>=(case when r.settings->>'game'='castle' then coalesce(r.prepare_at,fresh) else fresh end)-interval '6 seconds' and ready_round<>r.round$new$;
begin
  foreach fn in array array['public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure,
                            'public.battle_room_view(uuid,uuid)'::regprocedure] loop
    body:=pg_get_functiondef(fn);
    if strpos(body,old_timeout)=0 then raise exception 'Unexpected preparation timeout in %',fn; end if;
    if fn='public.battle_room_play(uuid,text,uuid,jsonb)'::regprocedure then
      if strpos(body,old_gate)=0 then raise exception 'Unexpected preparation gate'; end if;
      body:=replace(body,old_gate,new_gate);
    end if;
    execute replace(body,old_timeout,new_timeout);
  end loop;
end
$migration$;
