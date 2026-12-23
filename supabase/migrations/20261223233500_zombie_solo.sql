alter table public.zombie_runs
 drop constraint zombie_runs_party_size_check,
 add constraint zombie_runs_party_size_check check (party_size between 1 and 4);
