-- Mini Oyun Bar: tüm zamanların rekorları
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın (tekrar çalıştırmak güvenli).
--
-- game_records: her satır bir oyuncunun bir turdaki skoru (rekor yarışı) ya da bir galibiyeti (kafa kafaya).
-- game_leaderboard: oyun + seviye başına oyuncunun en iyi skoru ya da galibiyet sayısı.
-- Site galibiyet tablosunu buradan, skor tablosunu doğrudan game_records'tan okur (bir oyuncu birden fazla satır alabilir).
-- Herkes okuyabilir ve ekleyebilir; kimse değiştiremez ya da silemez.
-- Mantıksız skorlar eklenirken reddedilir (sınırlar src/games/*/index.ts içindeki maxScore ile aynı;
-- tests/records.test.ts ikisinin uyumunu denetler).

create table if not exists public.game_records (
  id bigint generated always as identity primary key,
  game_id text not null check (game_id ~ '^[a-z0-9_-]{1,32}$'),
  level smallint not null check (level between 0 and 3),
  player text not null check (char_length(btrim(player)) between 1 and 24),
  kind text not null check (kind in ('score', 'win')),
  score integer not null check (score > 0),
  created_at timestamptz not null default now()
);

-- Eski kurulumlar: Kâbus seviyesi (3) de kabul edilsin.
alter table public.game_records drop constraint if exists game_records_level_check;
alter table public.game_records add constraint game_records_level_check check (level between 0 and 3);

create index if not exists game_records_board_idx on public.game_records (game_id, level, kind);

-- Bir turda ulaşılabilecek en yüksek skor (seviye 0/1/2, varsa 3 = Kâbus). Listede olmayan yeni oyunlar için 5000.
create or replace function public.game_record_cap(g text, lvl smallint)
returns integer
language sql
immutable
as $$
  select case g
    when 'hizhesap' then (array[180, 180, 180, 180])[lvl + 1]
    when 'refleks' then (array[4800, 3600, 2400])[lvl + 1]
    when 'hedef' then (array[450, 450, 450, 450])[lvl + 1]
    when 'renktuzagi' then (array[640, 640, 640])[lvl + 1]
    when 'hafizazinciri' then (array[300, 300, 300, 300])[lvl + 1]
    when 'yilan' then (array[320, 460, 600])[lvl + 1]
    when 'sifre' then (array[540, 720, 900])[lvl + 1]
    when 'mayin' then (array[1185, 1725, 2385])[lvl + 1]
    when 'kule' then (array[900, 900, 900])[lvl + 1]
    when 'buzkaydirak' then (array[270, 270, 270])[lvl + 1]
    when 'icsaat' then (array[600, 600, 600])[lvl + 1]
    when 'gozkarari' then (array[1000, 1000, 1000, 1000])[lvl + 1]
    when 'ritim' then (array[600, 600, 600])[lvl + 1]
    else 5000
  end
$$;

alter table public.game_records enable row level security;

drop policy if exists "rekorlari herkes okur" on public.game_records;
create policy "rekorlari herkes okur" on public.game_records
  for select to anon, authenticated using (true);

drop policy if exists "makul rekor eklenir" on public.game_records;
create policy "makul rekor eklenir" on public.game_records
  for insert to anon, authenticated
  with check (
    (kind = 'win' and score = 1)
    or (kind = 'score' and score <= public.game_record_cap(game_id, level))
  );

grant select, insert on public.game_records to anon, authenticated;

create or replace view public.game_leaderboard
with (security_invoker = true)
as
select
  game_id,
  level,
  kind,
  min(btrim(player)) as player,
  case when kind = 'win' then count(*)::integer else max(score) end as value,
  case when kind = 'win' then max(created_at) else min(created_at) end as at
from public.game_records
group by game_id, level, kind, lower(btrim(player));

grant select on public.game_leaderboard to anon, authenticated;
