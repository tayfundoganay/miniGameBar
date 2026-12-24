-- Mini Oyun Bar: Sis Denizi (hesaplı, ilerlemeli macera oyunu)
--
-- KURULUM: Önce supabase/accounts.sql kurulu olmalı. Sonra bu dosyanın tamamını
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın (tekrar çalıştırmak
-- güvenli, kayıtlar silinmez). Dosyada şifre ya da gizli anahtar YOK ve olmamalı.
--
-- deniz_saves: hesap başına bir kayıt (gemi, altın, rüzgâr, süren sefer).
-- deniz_days: Günün Seferi'nin haritası, herkese aynı.
-- deniz_daily: hesap başına günde bir Günün Seferi sonucu.
-- Tablolar tarayıcıdan okunamaz ve yazılamaz. Tarayıcı sadece deniz() fonksiyonunu
-- çağırır; haritayı, ödülleri ve fiyatları sunucu hesaplar.
-- Kurallar src/deniz/engine.ts ile, sayılar src/deniz/rules.ts ile aynıdır
-- (tests/deniz.test.ts sayıların uyumunu denetler).

create table if not exists public.deniz_saves (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  save jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.deniz_saves enable row level security;
revoke all on public.deniz_saves from anon, authenticated;

create table if not exists public.deniz_days (
  day integer primary key,
  r integer not null,
  map jsonb not null,
  seeds jsonb not null,
  meets jsonb not null
);
alter table public.deniz_days enable row level security;
revoke all on public.deniz_days from anon, authenticated;

create table if not exists public.deniz_daily (
  day integer not null,
  account_id uuid not null references public.accounts (id) on delete cascade,
  score integer,
  ended_at timestamptz,
  primary key (day, account_id)
);
alter table public.deniz_daily enable row level security;
revoke all on public.deniz_daily from anon, authenticated;

create or replace function public.deniz_rules()
returns jsonb
language sql
immutable
as $rules$
  select '{"windPerDay":5,"windMax":10,"hull":2,"steps":6,"depth":15,"full":120,"saved":50,"savedPerHold":10,"mult":[80,100,100,130,170],"maxPart":3,"wind":{"head":150,"tail":100,"tailSail":125,"hurt":2},"richSpy":3,"bossGold":20,"daily":{"govde":1,"yelken":1,"ambar":1,"durbun":1},"regions":[{"base":10,"cost":220,"windy":false,"kinds":["firtina","sandik","mayin","ambar","top","balik"]},{"base":15,"cost":650,"windy":false,"kinds":["firtina","sandik","mayin","ambar","top","balik","magara"]},{"base":22,"cost":1300,"windy":true,"kinds":["firtina","sandik","mayin","ambar","top","balik","magara","ikiz"]}],"games":{"firtina":["girdap","kanat"],"sandik":["sifre","hafizazinciri"],"mayin":["mayin"],"ambar":["depo","blok"],"top":["hedef","refleks"],"magara":["zindan"],"balik":["balik"],"ikiz":["direksiyon"]},"targets":{"girdap":[{"sec":60,"at":[10,22,38],"cap":300},{"sec":60,"at":[10,20,34],"cap":300},{"sec":60,"at":[9,18,30],"cap":300}],"kanat":[{"sec":45,"at":[5,11,18],"cap":60},{"sec":45,"at":[5,12,20],"cap":70},{"sec":45,"at":[4,10,18],"cap":80}],"sifre":[{"sec":90,"at":[4,8,14],"cap":200},{"sec":120,"at":[3,7,12],"cap":200},{"sec":120,"at":[4,9,15],"cap":200}],"hafizazinciri":[{"sec":60,"at":[7,15,25],"cap":150},{"sec":60,"at":[9,18,30],"cap":150},{"sec":60,"at":[9,18,30],"cap":200}],"mayin":[{"sec":90,"at":[12,28,45],"cap":400},{"sec":100,"at":[15,35,60],"cap":600},{"sec":100,"at":[18,42,70],"cap":800}],"depo":[{"sec":120,"at":[8,12,20],"cap":200},{"sec":150,"at":[8,12,20],"cap":200},{"sec":130,"at":[8,12,20],"cap":200}],"blok":[{"sec":75,"at":[40,85,140],"cap":3000},{"sec":75,"at":[40,85,140],"cap":3000},{"sec":75,"at":[35,75,125],"cap":3000}],"hedef":[{"sec":30,"at":[40,65,90],"cap":450},{"sec":30,"at":[35,58,80],"cap":450},{"sec":30,"at":[30,50,70],"cap":450}],"refleks":[{"sec":40,"at":[1500,2500,3200],"cap":4800},{"sec":40,"at":[900,1600,2150],"cap":3600},{"sec":40,"at":[400,800,1150],"cap":2400}],"zindan":[{"sec":120,"at":[25,55,95],"cap":1500},{"sec":120,"at":[25,55,95],"cap":1500},{"sec":120,"at":[30,60,105],"cap":1500}],"balik":[{"sec":45,"at":[3,6,10],"cap":40},{"sec":45,"at":[2,5,8],"cap":40},{"sec":45,"at":[2,5,8],"cap":40}],"direksiyon":[{"sec":45,"at":[10,28,60],"cap":700},{"sec":45,"at":[10,28,60],"cap":900},{"sec":45,"at":[10,28,60],"cap":900}]},"goods":[{"id":"tuz","worth":15,"grow":0,"crack":0},{"id":"ipek","worth":2,"grow":7,"crack":0},{"id":"cam","worth":32,"grow":0,"crack":-14}],"meets":{"kazazede":[[[70,14,0],[30,-10,0]],[[100,4,0]]],"hayalet":[[[55,38,0],[45,0,-1]],[[100,3,0]]],"kumarbaz":[[[45,34,0],[55,-18,0]],[[50,14,0],[50,-5,0]],[[100,0,0]]],"tersane":[[[100,-8,1]],[[80,10,0],[20,0,0]]],"gecit":[[[65,28,0],[35,0,-1]],[[100,4,0]]],"denizkizi":[[[50,30,0],[50,-10,0]],[[100,6,0]]],"korsan":[[[50,34,0],[50,0,-1]],[[100,-8,0]],[[60,0,0],[40,-16,0]]],"marti":[[[60,18,0],[40,0,0]],[[100,7,0]]]},"fish":[[{"id":"hamsi","w":50,"bonus":20},{"id":"istavrit","w":30,"bonus":30},{"id":"kalamar","w":15,"bonus":60},{"id":"kopekbaligi","w":5,"bonus":150}],[{"id":"karides","w":50,"bonus":20},{"id":"balon","w":30,"bonus":30},{"id":"istakoz","w":15,"bonus":60},{"id":"balina","w":5,"bonus":150}],[{"id":"istiridye","w":50,"bonus":20},{"id":"yengec","w":30,"bonus":30},{"id":"ahtapot","w":15,"bonus":60},{"id":"firtinabalinasi","w":5,"bonus":150}]]}'::jsonb
$rules$;

-- Türkiye'deki gün numarası; rüzgâr gece yarısı tazelenir.
create or replace function public.deniz_day()
returns integer
language sql
stable
as $$
  select floor((extract(epoch from now()) + 10800) / 86400)::integer
$$;

-- Dizinin rastgele bir öğesi.
create or replace function public.deniz_pick(a jsonb)
returns jsonb
language sql
volatile
as $$
  select a -> floor(random() * jsonb_array_length(a))::integer
$$;

-- "loot" onda bir yıldız değerindedir.
create or replace function public.deniz_loot(loot integer, r integer)
returns integer
language sql
immutable
as $$
  select trunc(loot * (public.deniz_rules() #>> array['regions', (r - 1)::text, 'base'])::integer / 10.0)::integer
$$;

-- Sefer haritası: 4 beceri durağı, 2 karar durağı. Rüzgârlı bölgede her beceri
-- adımında bir yolda rüzgâr karşıdan (w = -1), birinde arkadan (w = 1) eser.
drop function if exists public.deniz_map(integer, integer);
create or replace function public.deniz_map(r integer, parts jsonb)
returns jsonb
language plpgsql
volatile
as $$
declare
  rules jsonb := public.deniz_rules();
  sail integer := (parts ->> 'yelken')::integer;
  rich boolean := (parts ->> 'durbun')::integer >= (rules ->> 'richSpy')::integer;
  windy boolean := (rules #>> array['regions', (r - 1)::text, 'windy'])::boolean;
  mult jsonb;
  head integer;
  tail integer;
  talk jsonb := public.deniz_pick('[[1,3],[1,4],[2,4]]'::jsonb);
  steps jsonb := '[]'::jsonb;
  nodes jsonb;
  skill integer := 0;
  cave boolean := false;
  kind text;
begin
  for st in 0 .. (rules ->> 'steps')::integer - 1 loop
    nodes := '[]'::jsonb;
    if talk @> to_jsonb(st) then
      nodes := case when random() < 0.5
        then '[{"k":"pazar","m":100},{"k":"karsilasma","m":100}]'::jsonb
        else '[{"k":"karsilasma","m":100},{"k":"pazar","m":100}]'::jsonb end;
    else
      for kind in
        select x from jsonb_array_elements_text(rules #> array['regions', (r - 1)::text, 'kinds']) as x
        where not (cave and x = 'magara')
        order by random()
        limit case when skill < 2 * sail then 3 else 2 end
      loop
        mult := public.deniz_pick(rules -> 'mult');
        nodes := nodes || jsonb_build_array(jsonb_build_object(
          'k', kind,
          'g', public.deniz_pick(rules #> array['games', kind]),
          'm', case when rich and mult::integer < 100 then 130 else mult::integer end
        ));
      end loop;
      if windy then
        head := floor(random() * jsonb_array_length(nodes))::integer;
        tail := (head + 1 + floor(random() * (jsonb_array_length(nodes) - 1))::integer) % jsonb_array_length(nodes);
        nodes := jsonb_set(jsonb_set(nodes, array[head::text, 'w'], '-1'), array[tail::text, 'w'], '1');
      end if;
      if nodes @> '[{"k":"magara"}]'::jsonb then
        cave := true;
      end if;
      skill := skill + 1;
    end if;
    steps := steps || jsonb_build_array(nodes);
  end loop;
  return steps;
end
$$;

-- Denizdeki geminin parçaları: Günün Seferi'nde herkes aynı gemiyle çıkar.
create or replace function public.deniz_ship(s jsonb)
returns jsonb
language sql
immutable
as $$
  select case when s #> '{trip,d}' is not null then public.deniz_rules() -> 'daily' else s -> 'parts' end
$$;

-- Oyuncunun görebildiği kayıt: dürbünün yetmediği ödüller çıkarılır.
create or replace function public.deniz_view(s jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  spy integer := (public.deniz_ship(s) ->> 'durbun')::integer;
  step integer := (s #>> '{trip,step}')::integer;
begin
  if jsonb_typeof(s -> 'trip') <> 'object' or spy >= 2 then
    return s;
  end if;
  return jsonb_set(s, '{trip,map}', (
    select jsonb_agg((
      select jsonb_agg(
        case when a.i - 1 < step or (a.i - 1 = step and (spy >= 1 or (s #>> '{trip,cur,i}')::integer = b.i - 1))
          then b.node else b.node - 'm' end
        order by b.i)
      from jsonb_array_elements(a.nodes) with ordinality as b (node, i)
    ) order by a.i)
    from jsonb_array_elements(s #> '{trip,map}') with ordinality as a (nodes, i)
  ));
end
$$;

-- Seferi bitirir: {"save": ..., "out": {"end": ..., "banked": ...}}
create or replace function public.deniz_end(s jsonb, how text)
returns jsonb
language plpgsql
immutable
as $$
declare
  rules jsonb := public.deniz_rules();
  t jsonb := s -> 'trip';
  r integer := (t ->> 'r')::integer;
  total integer := (t ->> 'cargo')::integer;
  share integer := 100;
  g jsonb;
begin
  for g in select * from jsonb_array_elements(t -> 'goods') loop
    total := total + public.deniz_loot((g ->> 'v')::integer, r);
  end loop;
  if how = 'full' then
    share := (rules ->> 'full')::integer;
  elsif how = 'sunk' then
    share := (rules ->> 'saved')::integer + (rules ->> 'savedPerHold')::integer * (public.deniz_ship(s) ->> 'ambar')::integer;
  end if;
  total := total * share / 100;
  return jsonb_build_object(
    'save', s || jsonb_build_object(
      'trip', null,
      'gold', (s ->> 'gold')::integer + total,
      'trips', (s ->> 'trips')::integer + 1,
      'best', greatest((s ->> 'best')::integer, total)
    ),
    'out', jsonb_build_object('end', how, 'banked', total) || case when t ? 'd' then '{"daily":true}'::jsonb else '{}'::jsonb end
  );
end
$$;

-- Açık durağı kapatır. v: beceri durağında skor, karar durağında seçimin sırası.
create or replace function public.deniz_done(s jsonb, v integer)
returns jsonb
language plpgsql
volatile
as $$
declare
  rules jsonb := public.deniz_rules();
  t jsonb := s -> 'trip';
  cur jsonb := t -> 'cur';
  r integer := (t ->> 'r')::integer;
  step integer := (t ->> 'step')::integer;
  node jsonb := t #> array['map', t ->> 'step', cur ->> 'i'];
  kind text := node ->> 'k';
  base integer := (rules #>> array['regions', (r - 1)::text, 'base'])::integer;
  cargo integer := (t ->> 'cargo')::integer;
  hull integer := (t ->> 'hull')::integer;
  top_hull integer := (rules ->> 'hull')::integer + (public.deniz_ship(s) ->> 'govde')::integer;
  fish jsonb := s -> 'fish';
  out jsonb := '{}'::jsonb;
  stars integer := -1;
  change integer := 0;
  goods jsonb := '[]'::jsonb;
  bought jsonb;
  target jsonb;
  outcomes jsonb;
  o jsonb;
  f jsonb;
  g jsonb;
  rule jsonb;
  roll double precision;
  mult integer;
  wind integer := coalesce((node ->> 'w')::integer, 0);
  n integer;
  ended jsonb;
begin
  if kind = 'pazar' then
    bought := rules #> array['goods', v::text];
    if v < 0 or bought is null then
      raise exception 'Geçersiz seçim' using errcode = '22023';
    end if;
  elsif kind = 'karsilasma' then
    outcomes := rules #> array['meets', cur ->> 'e', v::text];
    if v < 0 or outcomes is null then
      raise exception 'Geçersiz seçim' using errcode = '22023';
    end if;
    roll := random() * 100;
    for f in select * from jsonb_array_elements(outcomes) loop
      o := f;
      roll := roll - (f ->> 0)::integer;
      exit when roll < 0;
    end loop;
    change := greatest(0, cargo + public.deniz_loot((o ->> 1)::integer, r)) - cargo;
    n := least(top_hull, hull + (o ->> 2)::integer);
    out := jsonb_build_object('gold', change, 'hull', n - hull);
    hull := n;
  else
    target := rules #> array['targets', node ->> 'g', (r - 1)::text];
    if v < 0 or v > (target ->> 'cap')::integer then
      raise exception 'Bu skor geçerli değil' using errcode = '22023';
    end if;
    select count(*) into stars from jsonb_array_elements_text(target -> 'at') as x where v >= x::integer;
    -- Hiçbir durak birkaç saniyede bitmez.
    if stars > 0 and extract(epoch from now()) * 1000 - (cur ->> 'at')::bigint < 4000 then
      raise exception 'Bu skor geçerli değil' using errcode = '22023';
    end if;
    if (cur ->> 'tries')::integer > 1 then
      stars := least(stars, 2);
    end if;
    mult := (node ->> 'm')::integer * case
      when wind = -1 then (rules #>> '{wind,head}')::integer
      when wind = 1 and (public.deniz_ship(s) ->> 'yelken')::integer >= 3 then (rules #>> '{wind,tailSail}')::integer
      when wind = 1 then (rules #>> '{wind,tail}')::integer
      else 100 end / 100;
    change := base * stars * mult * (100 + (rules ->> 'depth')::integer * step) / 10000;
    if kind = 'balik' and stars > 0 then
      select random() * sum((x ->> 'w')::integer) into roll
      from jsonb_array_elements(rules #> array['fish', (r - 1)::text]) with ordinality as l (x, i) where i <= stars + 1;
      for f in
        select x from jsonb_array_elements(rules #> array['fish', (r - 1)::text]) with ordinality as l (x, i)
        where i <= stars + 1 order by i
      loop
        o := f;
        roll := roll - (f ->> 'w')::integer;
        exit when roll < 0;
      end loop;
      n := coalesce((fish ->> (o ->> 'id'))::integer, 0);
      if n = 0 then
        change := change + public.deniz_loot((o ->> 'bonus')::integer, r);
      end if;
      fish := fish || jsonb_build_object(o ->> 'id', n + 1);
      out := out || jsonb_build_object('fish', o ->> 'id', 'newFish', n = 0);
    end if;
    -- Arkadan rüzgârda gemi hasar almaz, karşı rüzgârda iki yıldız gerekir.
    n := case
      when wind = -1 and stars < 2 then -(rules #>> '{wind,hurt}')::integer
      when wind = 0 and stars = 0 then -1
      else 0 end;
    out := out || jsonb_build_object('stars', stars, 'gold', change, 'hull', n);
    hull := hull + n;
  end if;

  -- Gemideki mallar her durakta değer değiştirir.
  for g in select * from jsonb_array_elements(t -> 'goods') loop
    select x into rule from jsonb_array_elements(rules -> 'goods') as x where x ->> 'id' = g ->> 'k';
    n := (g ->> 'v')::integer + (rule ->> 'grow')::integer + case when stars in (0, 1) then (rule ->> 'crack')::integer else 0 end;
    goods := goods || jsonb_build_array(jsonb_build_object('k', g ->> 'k', 'v', greatest(0, n)));
  end loop;
  if bought is not null then
    goods := goods || jsonb_build_array(jsonb_build_object('k', bought ->> 'id', 'v', (bought ->> 'worth')::integer));
  end if;

  s := s || jsonb_build_object(
    'fish', fish,
    'stars', (s ->> 'stars')::integer + greatest(0, stars),
    'trip', t || jsonb_build_object(
      'cargo', cargo + change, 'hull', hull, 'goods', goods, 'cur', null, 'step', step + 1,
      'log', (t -> 'log') || jsonb_build_array(jsonb_build_object('k', kind, 's', stars, 'c', change))
    )
  );
  if hull <= 0 or step + 1 >= (rules ->> 'steps')::integer then
    ended := public.deniz_end(s, case when hull <= 0 then 'sunk' else 'full' end);
    return jsonb_build_object('save', ended -> 'save', 'out', out || (ended -> 'out'));
  end if;
  return jsonb_build_object('save', s, 'out', out);
end
$$;

-- Günün Seferi'nin haritası; günün ilk isteği hazırlar.
create or replace function public.deniz_today(today integer)
returns public.deniz_days
language plpgsql
volatile
as $$
declare
  rules jsonb := public.deniz_rules();
  region integer := 1 + today % jsonb_array_length(rules -> 'regions');
  d public.deniz_days;
begin
  select * into d from public.deniz_days where day = today;
  if not found then
    insert into public.deniz_days (day, r, map, seeds, meets)
    select today, region, public.deniz_map(region, rules -> 'daily'),
      jsonb_agg(floor(random() * 2000000000)::bigint + 1),
      jsonb_agg((select k from jsonb_object_keys(rules -> 'meets') as k order by random() + n * 0 limit 1))
    from generate_series(1, (rules ->> 'steps')::integer) as n
    on conflict (day) do nothing;
    select * into d from public.deniz_days where day = today;
  end if;
  return d;
end
$$;

-- Limandaki Günün Seferi kartı: kendi sonucun, ilk 10 ve dünün birincisi.
create or replace function public.deniz_board(acc uuid, today integer)
returns jsonb
language sql
volatile
as $$
  with done as (
    select a.username as n, d.score as s, d.account_id = acc as me, row_number() over (order by d.score desc, d.ended_at) as rank
    from public.deniz_daily d join public.accounts a on a.id = d.account_id
    where d.day = today and d.score is not null
  )
  select jsonb_build_object(
    'r', (public.deniz_today(today)).r,
    'played', exists (select 1 from public.deniz_daily where day = today and account_id = acc),
    'score', (select s from done where me),
    'rank', (select rank from done where me),
    'count', (select count(*) from done),
    'top', coalesce((select jsonb_agg(jsonb_build_object('n', n, 's', s, 'me', me) order by rank) from done where rank <= 10), '[]'::jsonb),
    'last', (
      select jsonb_build_object('n', a.username, 's', d.score)
      from public.deniz_daily d join public.accounts a on a.id = d.account_id
      where d.day = today - 1 and d.score > 0
      order by d.score desc, d.ended_at limit 1
    )
  )
$$;

-- Tarayıcının çağırdığı tek fonksiyon: {"save": ..., "out": ...}
create or replace function public.deniz(tok text, op text, arg jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acc uuid := public.account_of(tok);
  rules jsonb := public.deniz_rules();
  today integer := public.deniz_day();
  ms bigint := floor(extract(epoch from now()) * 1000);
  s jsonb;
  t jsonb;
  out jsonb := '{}'::jsonb;
  res jsonb;
  node jsonb;
  cur jsonb;
  r integer;
  i integer;
  v integer;
  p text;
  lvl integer;
  price integer;
  won boolean;
  d public.deniz_days;
begin
  if jsonb_typeof(arg) is distinct from 'object' then
    arg := '{}'::jsonb;
  end if;
  r := case when jsonb_typeof(arg -> 'r') = 'number' then (arg ->> 'r')::numeric::integer else 1 end;
  i := case when jsonb_typeof(arg -> 'i') = 'number' then (arg ->> 'i')::numeric::integer else -1 end;
  v := case when jsonb_typeof(arg -> 'v') = 'number' then (arg ->> 'v')::numeric::integer else -1 end;

  insert into public.deniz_saves (account_id, save)
  values (acc, jsonb_build_object(
    'day', today, 'wind', (rules ->> 'windPerDay')::integer, 'gold', 0,
    'parts', '{"govde":0,"yelken":0,"ambar":0,"durbun":0}'::jsonb,
    'region', 1, 'bosses', 0, 'fails', 0, 'fish', '{}'::jsonb, 'trips', 0, 'stars', 0, 'best', 0, 'trip', null, 'boss', null
  ))
  on conflict (account_id) do nothing;
  -- Kilit: iki sekme aynı anda işlem yaparsa sırayla uygulanır.
  select x.save into s from public.deniz_saves x where x.account_id = acc for update;

  if today > (s ->> 'day')::integer then
    s := s || jsonb_build_object('day', today, 'wind', greatest(
      (s ->> 'wind')::integer,
      least((rules ->> 'windMax')::bigint, (s ->> 'wind')::bigint + (rules ->> 'windPerDay')::bigint * (today - (s ->> 'day')::integer))
    ));
  end if;
  -- Patronu yenildikten sonra yayınlanan bölge kendiliğinden açılır.
  s := s || jsonb_build_object('region', greatest(
    (s ->> 'region')::integer, least(jsonb_array_length(rules -> 'regions'), (s ->> 'bosses')::integer + 1)));
  t := case when jsonb_typeof(s -> 'trip') = 'object' then s -> 'trip' end;
  cur := case when jsonb_typeof(t -> 'cur') = 'object' then t -> 'cur' end;

  if op = 'load' then
    null;
  elsif op = 'start' then
    if t is not null then raise exception 'Zaten seferdesin' using errcode = '22023'; end if;
    if r < 1 or r > (s ->> 'region')::integer then raise exception 'Bu bölge henüz kapalı' using errcode = '22023'; end if;
    if (s ->> 'wind')::integer < 1 then raise exception 'Bugünlük rüzgâr bitti' using errcode = '22023'; end if;
    s := s || jsonb_build_object('wind', (s ->> 'wind')::integer - 1, 'trip', jsonb_build_object(
      'r', r, 'step', 0, 'hull', (rules ->> 'hull')::integer + (s #>> '{parts,govde}')::integer, 'cargo', 0,
      'goods', '[]'::jsonb, 'map', public.deniz_map(r, s -> 'parts'), 'log', '[]'::jsonb, 'cur', null
    ));
  elsif op = 'gunluk' then
    if t is not null then raise exception 'Zaten seferdesin' using errcode = '22023'; end if;
    if jsonb_typeof(s -> 'boss') = 'object' then raise exception 'Önce dövüşü bitir' using errcode = '22023'; end if;
    insert into public.deniz_daily (day, account_id) values (today, acc) on conflict do nothing;
    if not found then raise exception 'Bugünün seferine çıktın' using errcode = '22023'; end if;
    d := public.deniz_today(today);
    s := s || jsonb_build_object('trip', jsonb_build_object(
      'd', today, 'r', d.r, 'step', 0, 'hull', (rules ->> 'hull')::integer + (rules #>> '{daily,govde}')::integer, 'cargo', 0,
      'goods', '[]'::jsonb, 'map', d.map, 'log', '[]'::jsonb, 'cur', null
    ));
  elsif op = 'go' then
    if t is null then raise exception 'Seferde değilsin' using errcode = '22023'; end if;
    if cur is not null then
      -- Yarıda kalan durak baştan oynanır (en çok 2 yıldız).
      cur := cur || jsonb_build_object('at', ms, 'tries', (cur ->> 'tries')::integer + 1);
    else
      node := t #> array['map', t ->> 'step', i::text];
      if i < 0 or node is null then raise exception 'Geçersiz durak' using errcode = '22023'; end if;
      cur := jsonb_build_object('i', i, 'seed', floor(random() * 2000000000)::bigint + 1, 'at', ms, 'tries', 1);
      if node ->> 'k' = 'karsilasma' then
        cur := cur || jsonb_build_object('e', (select x from jsonb_object_keys(rules -> 'meets') as x order by random() limit 1));
      end if;
      -- Günün Seferi'nde oyun düzeni ve karşılaşma da herkese aynıdır.
      if t ? 'd' then
        select * into d from public.deniz_days where day = (t ->> 'd')::integer;
        cur := cur || jsonb_build_object('seed', d.seeds -> (t ->> 'step')::integer);
        if cur ? 'e' then
          cur := cur || jsonb_build_object('e', d.meets -> (t ->> 'step')::integer);
        end if;
      end if;
    end if;
    s := jsonb_set(s, '{trip,cur}', cur);
  elsif op = 'done' then
    if cur is null then raise exception 'Açık bir durak yok' using errcode = '22023'; end if;
    res := public.deniz_done(s, v);
    s := res -> 'save';
    out := res -> 'out';
  elsif op = 'home' then
    if t is null or cur is not null then raise exception 'Önce bu durağı bitir' using errcode = '22023'; end if;
    res := public.deniz_end(s, 'home');
    s := res -> 'save';
    out := res -> 'out';
  elsif op = 'buy' then
    p := arg ->> 'p';
    if p is null or p not in ('govde', 'yelken', 'ambar', 'durbun') then raise exception 'Geçersiz parça' using errcode = '22023'; end if;
    if t is not null then raise exception 'Gemi seferdeyken geliştirilemez' using errcode = '22023'; end if;
    lvl := (s #>> array['parts', p])::integer;
    if lvl >= (rules ->> 'maxPart')::integer or lvl >= (s ->> 'region')::integer then
      raise exception 'Bu parça şimdilik en üst seviyede' using errcode = '22023';
    end if;
    price := (rules #>> array['regions', lvl::text, 'cost'])::integer;
    if (s ->> 'gold')::integer < price then raise exception 'Altının yetmiyor' using errcode = '22023'; end if;
    s := jsonb_set(s || jsonb_build_object('gold', (s ->> 'gold')::integer - price), array['parts', p], to_jsonb(lvl + 1));
  elsif op = 'boss' then
    if t is not null then raise exception 'Önce seferi bitir' using errcode = '22023'; end if;
    if r < 1 or r > (s ->> 'region')::integer or (s ->> 'bosses')::integer <> r - 1
      or exists (select 1 from jsonb_each_text(s -> 'parts') as x where x.value::integer < r) then
      raise exception 'Patrona hazır değilsin' using errcode = '22023';
    end if;
    if (s ->> 'wind')::integer < 1 then raise exception 'Bugünlük rüzgâr bitti' using errcode = '22023'; end if;
    s := s || jsonb_build_object('wind', (s ->> 'wind')::integer - 1,
      'boss', jsonb_build_object('r', r, 'seed', floor(random() * 2000000000)::bigint + 1, 'at', ms));
  elsif op = 'bossdone' then
    if jsonb_typeof(s -> 'boss') is distinct from 'object' then raise exception 'Açık bir dövüş yok' using errcode = '22023'; end if;
    r := (s #>> '{boss,r}')::integer;
    won := v = 100;
    if won and ms - (s #>> '{boss,at}')::bigint < 8000 then raise exception 'Bu skor geçerli değil' using errcode = '22023'; end if;
    price := case when won then (rules #>> array['regions', (r - 1)::text, 'base'])::integer * (rules ->> 'bossGold')::integer else 0 end;
    s := s || jsonb_build_object('boss', null, 'gold', (s ->> 'gold')::integer + price,
      'fails', case when won then 0 else (s ->> 'fails')::integer + 1 end);
    if won then
      s := s || jsonb_build_object('bosses', r, 'region', least(jsonb_array_length(rules -> 'regions'), r + 1));
    end if;
    out := jsonb_build_object('won', won, 'gold', price);
  else
    raise exception 'Bilinmeyen işlem' using errcode = '22023';
  end if;

  update public.deniz_saves set save = s, updated_at = now() where account_id = acc;
  if out ? 'daily' then
    update public.deniz_daily set score = (out ->> 'banked')::integer, ended_at = now()
    where day = (t ->> 'd')::integer and account_id = acc;
  end if;
  return jsonb_build_object('save', public.deniz_view(s), 'out', out,
    'daily', case when jsonb_typeof(s -> 'trip') = 'object' then null else public.deniz_board(acc, today) end);
end
$$;

revoke execute on function public.deniz_rules() from public, anon, authenticated;
revoke execute on function public.deniz_day() from public, anon, authenticated;
revoke execute on function public.deniz_pick(jsonb) from public, anon, authenticated;
revoke execute on function public.deniz_loot(integer, integer) from public, anon, authenticated;
revoke execute on function public.deniz_map(integer, jsonb) from public, anon, authenticated;
revoke execute on function public.deniz_view(jsonb) from public, anon, authenticated;
revoke execute on function public.deniz_ship(jsonb) from public, anon, authenticated;
revoke execute on function public.deniz_today(integer) from public, anon, authenticated;
revoke execute on function public.deniz_board(uuid, integer) from public, anon, authenticated;
revoke execute on function public.deniz_end(jsonb, text) from public, anon, authenticated;
revoke execute on function public.deniz_done(jsonb, integer) from public, anon, authenticated;
revoke execute on function public.deniz(text, text, jsonb) from public;
grant execute on function public.deniz(text, text, jsonb) to anon, authenticated;
