-- Mini Oyun Bar: isteğe bağlı hesaplar, başarımlar, XP ve istatistikler
--
-- KURULUM: Tamamını Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştırın
-- (tekrar çalıştırmak güvenli, hesaplar silinmez). Bu dosyada şifre ya da gizli
-- anahtar YOK ve olmamalı: Supabase panelinde başka hiçbir ayar gerekmez.
--
-- Hesap açmak isteğe bağlıdır; hesapsız oynamak aynen çalışır.
-- Hesaplar kullanıcı adı + şifre + e-postayla açılır. E-posta onaylanmaz; sadece
-- ileride şifre sıfırlama gibi işler için saklanır ve kimseye gösterilmez.
--
-- accounts:          kullanıcı adı, şifrenin bcrypt özeti, ilerleme (sayaçlar ve kümeler).
-- account_sessions:  giriş anahtarlarının SHA-256 özeti (anahtarın kendisi sadece tarayıcıda).
-- account_achievements: açılan başarımlar ve açıldıkları an.
--
-- Tablolar tarayıcıdan doğrudan okunamaz ve yazılamaz; her şey aşağıdaki
-- account_* fonksiyonlarıyla, geçerli bir giriş anahtarıyla yapılır.
-- Üst üste 8 yanlış şifreden sonra hesap 15 dakika girişe kapanır.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null check (username ~ '^[A-Za-z0-9ÇĞİÖŞÜçğıöşü_.-]{3,16}$'),
  password_hash text not null,
  progress jsonb not null default '{}'::jsonb check (pg_column_size(progress) < 32000),
  failed_logins integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists accounts_username_idx on public.accounts (lower(username));

-- E-posta (ilk sürümde yoktu; eski hesaplar profilden ekleyebilir).
alter table public.accounts add column if not exists email text
  check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
create unique index if not exists accounts_email_idx on public.accounts (lower(email)) where email is not null;

create table if not exists public.account_sessions (
  token_hash bytea primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  expires_at timestamptz not null
);

create index if not exists account_sessions_account_idx on public.account_sessions (account_id);

create table if not exists public.account_achievements (
  account_id uuid not null references public.accounts (id) on delete cascade,
  achievement_id text not null check (achievement_id ~ '^[a-z0-9_-]{1,32}$'),
  unlocked_at timestamptz not null default now(),
  primary key (account_id, achievement_id)
);

alter table public.accounts enable row level security;
alter table public.account_sessions enable row level security;
alter table public.account_achievements enable row level security;
revoke all on public.accounts, public.account_sessions, public.account_achievements from anon, authenticated;

-- ---- İç yardımcılar (tarayıcıdan çağrılamaz) ----

-- Yeni giriş anahtarı üretir, özetini kaydeder, anahtarın kendisini döner.
create or replace function public.account_new_session(acc uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  tok text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.account_sessions where account_id = acc and expires_at < now();
  insert into public.account_sessions (token_hash, account_id, expires_at)
  values (extensions.digest(tok, 'sha256'), acc, now() + interval '365 days');
  return tok;
end
$$;

-- Giriş anahtarının hesabı; anahtar geçersizse hata.
create or replace function public.account_of(tok text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  acc uuid;
begin
  select account_id into acc from public.account_sessions
  where token_hash = extensions.digest(coalesce(tok, ''), 'sha256') and expires_at > now();
  if acc is null then
    raise exception 'Oturum geçersiz, yeniden giriş yap' using errcode = '28000';
  end if;
  return acc;
end
$$;

-- E-postayı denetler ve küçük harfe çevirir; geçersizse hata.
create or replace function public.account_clean_email(mail text)
returns text
language plpgsql
immutable
as $$
declare
  m text := lower(btrim(coalesce(mail, '')));
begin
  if char_length(m) > 254 or m !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Geçerli bir e-posta adresi yaz' using errcode = '22023';
  end if;
  return m;
end
$$;

-- Profil: kullanıcı adı, e-posta, ilerleme ve başarımlar.
create or replace function public.account_profile(acc uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'username', a.username,
    'email', a.email,
    'createdAt', a.created_at,
    'progress', a.progress,
    'achievements', coalesce(
      (select jsonb_object_agg(x.achievement_id, x.unlocked_at) from public.account_achievements x where x.account_id = a.id),
      '{}'::jsonb
    )
  )
  from public.accounts a
  where a.id = acc
$$;

-- İlerlemeye bir değişiklik uygular. Değişiklik:
--   {"add": {"anahtar": 3}, "max": {...}, "set": {...}, "union": {"küme": ["oyun-id", ...]}}
-- add: sayaca ekler (0-1000), max: büyükse yazar, set: doğrudan yazar (0-1000000),
-- union: kümeye ekler (kümede en çok 200 öğe). Bilinmeyen biçimler yok sayılır.
create or replace function public.account_apply(p jsonb, d jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  n jsonb := case when jsonb_typeof(p -> 'n') = 'object' then p -> 'n' else '{}'::jsonb end;
  s jsonb := case when jsonb_typeof(p -> 's') = 'object' then p -> 's' else '{}'::jsonb end;
  k text;
  v jsonb;
  cur bigint;
  val bigint;
  op text;
  merged jsonb;
begin
  if jsonb_typeof(d) <> 'object' then
    return jsonb_build_object('n', n, 's', s);
  end if;
  foreach op in array array['add', 'max', 'set'] loop
    if jsonb_typeof(d -> op) <> 'object' then
      continue;
    end if;
    for k, v in select * from jsonb_each(d -> op) loop
      if k !~ '^[a-zA-Z0-9:_-]{1,40}$' or jsonb_typeof(v) <> 'number' then
        continue;
      end if;
      val := floor((v #>> '{}')::numeric);
      if val < 0 or val > 1000000 or (op = 'add' and val > 1000) then
        continue;
      end if;
      if not (n ? k) and (select count(*) from jsonb_object_keys(n)) >= 400 then
        continue;
      end if;
      cur := coalesce((n ->> k)::bigint, 0);
      n := jsonb_set(n, array[k], to_jsonb(case op when 'add' then cur + val when 'max' then greatest(cur, val) else val end));
    end loop;
  end loop;
  if jsonb_typeof(d -> 'union') = 'object' then
    for k, v in select * from jsonb_each(d -> 'union') loop
      if k !~ '^[a-zA-Z0-9:_-]{1,40}$' or jsonb_typeof(v) <> 'array' then
        continue;
      end if;
      if not (s ? k) and (select count(*) from jsonb_object_keys(s)) >= 20 then
        continue;
      end if;
      select coalesce(jsonb_agg(e order by e), '[]'::jsonb) into merged
      from (
        select e from (
          select jsonb_array_elements_text(case when jsonb_typeof(s -> k) = 'array' then s -> k else '[]'::jsonb end) as e
          union
          select x #>> '{}' from jsonb_array_elements(v) as x
          where jsonb_typeof(x) = 'string' and (x #>> '{}') ~ '^[a-z0-9_-]{1,32}$'
        ) u
        order by e
        limit 200
      ) t;
      s := jsonb_set(s, array[k], merged);
    end loop;
  end if;
  return jsonb_build_object('n', n, 's', s);
end
$$;

-- ---- Tarayıcının çağırdığı fonksiyonlar ----

-- Hesap açar ve giriş yapar: {"token": ..., "profile": ...}
-- (İlk sürümdeki e-postasız hâli kaldırılır.)
drop function if exists public.account_register(text, text);
create or replace function public.account_register(u text, pw text, mail text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc uuid;
begin
  u := btrim(coalesce(u, ''));
  if u !~ '^[A-Za-z0-9ÇĞİÖŞÜçğıöşü_.-]{3,16}$' then
    raise exception 'Kullanıcı adı 3-16 karakter olmalı (harf, rakam, _ . -)' using errcode = '22023';
  end if;
  if char_length(coalesce(pw, '')) not between 6 and 72 then
    raise exception 'Şifre 6-72 karakter olmalı' using errcode = '22023';
  end if;
  mail := public.account_clean_email(mail);
  if exists (select 1 from public.accounts where lower(username) = lower(u)) then
    raise exception 'Bu kullanıcı adı alınmış' using errcode = '23505';
  end if;
  if exists (select 1 from public.accounts where lower(email) = mail) then
    raise exception 'Bu e-posta başka bir hesapta kayıtlı' using errcode = '23505';
  end if;
  insert into public.accounts (username, password_hash, email)
  values (u, extensions.crypt(pw, extensions.gen_salt('bf')), mail)
  returning id into acc;
  return jsonb_build_object('token', public.account_new_session(acc), 'profile', public.account_profile(acc));
end
$$;

-- Giriş yapar: {"token": ..., "profile": ...}
create or replace function public.account_login(u text, pw text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a public.accounts%rowtype;
begin
  select * into a from public.accounts where lower(username) = lower(btrim(coalesce(u, '')));
  if not found then
    raise exception 'Kullanıcı adı ya da şifre yanlış' using errcode = '28P01';
  end if;
  if a.locked_until is not null and a.locked_until > now() then
    raise exception 'Çok fazla yanlış deneme. Biraz sonra yeniden dene' using errcode = '28P01';
  end if;
  if a.password_hash <> extensions.crypt(coalesce(pw, ''), a.password_hash) then
    update public.accounts
    set failed_logins = case when failed_logins + 1 >= 8 then 0 else failed_logins + 1 end,
        locked_until = case when failed_logins + 1 >= 8 then now() + interval '15 minutes' else locked_until end
    where id = a.id;
    -- Hata yerine null: yanlış deneme sayacı geri alınmasın diye.
    return null;
  end if;
  update public.accounts set failed_logins = 0, locked_until = null where id = a.id;
  return jsonb_build_object('token', public.account_new_session(a.id), 'profile', public.account_profile(a.id));
end
$$;

-- Bu cihazdan çıkış.
create or replace function public.account_logout(tok text)
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from public.account_sessions where token_hash = extensions.digest(coalesce(tok, ''), 'sha256')
$$;

-- Profil (kullanıcı adı, ilerleme, başarımlar).
create or replace function public.account_me(tok text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.account_profile(public.account_of(tok))
$$;

-- Bir oyunun sonucunu işler: ilerlemeye değişikliği uygular, yeni başarımları
-- ekler (çağrı başına en çok 30), güncel profili döner.
create or replace function public.account_sync(tok text, delta jsonb, unlocks text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acc uuid := public.account_of(tok);
begin
  if delta is not null then
    update public.accounts set progress = public.account_apply(progress, delta) where id = acc;
  end if;
  insert into public.account_achievements (account_id, achievement_id)
  select acc, x from (select distinct unnest(coalesce(unlocks, '{}')) as x limit 30) t
  where x ~ '^[a-z0-9_-]{1,32}$'
  on conflict do nothing;
  return public.account_profile(acc);
end
$$;

-- E-postayı ekler ya da değiştirir (şifre gerekir).
create or replace function public.account_set_email(tok text, pw text, mail text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc uuid := public.account_of(tok);
begin
  mail := public.account_clean_email(mail);
  if not exists (select 1 from public.accounts where id = acc and password_hash = extensions.crypt(coalesce(pw, ''), password_hash)) then
    raise exception 'Şifre yanlış' using errcode = '28P01';
  end if;
  if exists (select 1 from public.accounts where lower(email) = mail and id <> acc) then
    raise exception 'Bu e-posta başka bir hesapta kayıtlı' using errcode = '23505';
  end if;
  update public.accounts set email = mail where id = acc;
  return public.account_profile(acc);
end
$$;

-- Hesabı ve tüm verisini siler (şifre gerekir).
create or replace function public.account_delete(tok text, pw text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  acc uuid := public.account_of(tok);
begin
  if not exists (select 1 from public.accounts where id = acc and password_hash = extensions.crypt(coalesce(pw, ''), password_hash)) then
    raise exception 'Şifre yanlış' using errcode = '28P01';
  end if;
  delete from public.accounts where id = acc;
end
$$;

revoke execute on function public.account_new_session(uuid) from public, anon, authenticated;
revoke execute on function public.account_of(text) from public, anon, authenticated;
revoke execute on function public.account_profile(uuid) from public, anon, authenticated;
revoke execute on function public.account_apply(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.account_clean_email(text) from public, anon, authenticated;
revoke execute on function public.account_register(text, text, text) from public;
revoke execute on function public.account_set_email(text, text, text) from public;
revoke execute on function public.account_login(text, text) from public;
revoke execute on function public.account_logout(text) from public;
revoke execute on function public.account_me(text) from public;
revoke execute on function public.account_sync(text, jsonb, text[]) from public;
revoke execute on function public.account_delete(text, text) from public;
grant execute on function public.account_register(text, text, text) to anon, authenticated;
grant execute on function public.account_set_email(text, text, text) to anon, authenticated;
grant execute on function public.account_login(text, text) to anon, authenticated;
grant execute on function public.account_logout(text) to anon, authenticated;
grant execute on function public.account_me(text) to anon, authenticated;
grant execute on function public.account_sync(text, jsonb, text[]) to anon, authenticated;
grant execute on function public.account_delete(text, text) to anon, authenticated;
