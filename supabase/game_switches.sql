-- Mini Oyun Bar: oyunları aktif / pasif yapma (yönetim paneli, sitede ?yonetim)
--
-- KURULUM: En alttaki 'SIFRENI_YAZ' yerine yönetim şifreni yaz, sonra tamamını
-- Supabase panelinde SQL Editor'a yapıştırıp bir kez çalıştır. Şifreyi değiştirmek
-- için yine aynı şekilde çalıştırman yeterli (tekrar çalıştırmak güvenli, oyun
-- ayarları silinmez).
--
-- game_switches: listede enabled = false olan oyunlar lobide, çoklu oyunda ve
-- turnuvada görünmez. Listede olmayan oyunlar aktiftir. Herkes okuyabilir;
-- sadece şifreyi bilen admin_set_game ile değiştirebilir. 'turnuva-<oyun>' satırı
-- enabled = false ise o oyun sadece rastgele turnuvada çıkmaz.
-- admin_secret: şifrenin bcrypt özeti. Tarayıcıdan okunamaz.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.game_switches (
  game_id text primary key check (game_id ~ '^[a-z0-9_-]{1,32}$'),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.game_switches enable row level security;

drop policy if exists "oyun ayarlarini herkes okur" on public.game_switches;
create policy "oyun ayarlarini herkes okur" on public.game_switches
  for select to anon, authenticated using (true);

revoke all on public.game_switches from anon, authenticated;
grant select on public.game_switches to anon, authenticated;

create table if not exists public.admin_secret (
  id smallint primary key default 1 check (id = 1),
  password_hash text not null
);

alter table public.admin_secret enable row level security;
revoke all on public.admin_secret from anon, authenticated;

-- Şifre doğru mu? (panelin girişi)
create or replace function public.admin_check(pw text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.admin_secret
    where id = 1 and password_hash = extensions.crypt(coalesce(pw, ''), password_hash)
  )
$$;

-- Bir oyunu aktif ya da pasif yapar; şifre yanlışsa hata verir.
create or replace function public.admin_set_game(pw text, g text, is_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.admin_check(pw) then
    raise exception 'Yönetim şifresi yanlış' using errcode = '28P01';
  end if;
  insert into public.game_switches (game_id, enabled, updated_at)
  values (g, is_enabled, now())
  on conflict (game_id) do update set enabled = excluded.enabled, updated_at = now();
end
$$;

revoke execute on function public.admin_check(text) from public;
revoke execute on function public.admin_set_game(text, text, boolean) from public;
grant execute on function public.admin_check(text) to anon, authenticated;
grant execute on function public.admin_set_game(text, text, boolean) to anon, authenticated;

-- Yönetim şifresi: 'SIFRENI_YAZ' yerine kendi şifreni yaz.
do $$
declare
  pw text := 'SIFRENI_YAZ';
begin
  if pw = 'SIFRENI_YAZ' or char_length(pw) < 6 then
    raise exception 'Önce en alttaki SIFRENI_YAZ yerine en az 6 karakterlik bir şifre yaz.';
  end if;
  insert into public.admin_secret (id, password_hash)
  values (1, extensions.crypt(pw, extensions.gen_salt('bf')))
  on conflict (id) do update set password_hash = excluded.password_hash;
end
$$;
