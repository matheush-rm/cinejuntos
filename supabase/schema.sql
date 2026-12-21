-- =====================================================================
-- CineJuntos — schema do banco (Supabase / Postgres)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em "Run".
-- Pode ser executado de novo sem problemas (idempotente).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Perfis -------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  avatar_color text not null default '#e50914',
  created_at timestamptz not null default now()
);

-- ---------- Grupos (casal, amigos, família) ------------------------------
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'casal' check (kind in ('casal','amigos','familia')),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- ---------- Cache de títulos do TMDB -------------------------------------
create table if not exists public.titles (
  media_type text not null check (media_type in ('movie','tv')),
  tmdb_id integer not null,
  title text not null,
  poster_path text,
  backdrop_path text,
  genres text[] not null default '{}',
  runtime integer,          -- minutos (filme) ou minutos por episódio (série)
  episodes integer,         -- total de episódios (séries)
  year integer,
  updated_at timestamptz not null default now(),
  primary key (media_type, tmdb_id)
);

-- ---------- Lista pessoal (estilo MyAnimeList) ---------------------------
create table if not exists public.entries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null,
  tmdb_id integer not null,
  status text not null default 'quero_ver'
    check (status in ('quero_ver','assistindo','assistido','pausado','abandonado')),
  score smallint check (score between 1 and 10),
  episodes_watched integer not null default 0,
  review text check (char_length(review) <= 4000),
  favorite boolean not null default false,
  watched_at date,
  updated_at timestamptz not null default now(),
  primary key (user_id, media_type, tmdb_id),
  foreign key (media_type, tmdb_id) references public.titles(media_type, tmdb_id)
);

-- ---------- Lista do grupo ("queremos ver juntos") -----------------------
create table if not exists public.watchlist (
  group_id uuid not null references public.groups(id) on delete cascade,
  media_type text not null,
  tmdb_id integer not null,
  added_by uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, media_type, tmdb_id),
  foreign key (media_type, tmdb_id) references public.titles(media_type, tmdb_id)
);

-- ---------- Sessões (cada vez que alguém assistiu algo) ------------------
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete set null,
  media_type text not null,
  tmdb_id integer not null,
  watched_on date not null default current_date,
  minutes integer not null check (minutes > 0 and minutes < 100000),
  episodes integer not null default 0,
  participants uuid[] not null check (cardinality(participants) >= 1),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (media_type, tmdb_id) references public.titles(media_type, tmdb_id)
);
create index if not exists sessions_participants_idx on public.sessions using gin (participants);

-- Migração para bancos criados com versões anteriores deste arquivo
alter table public.entries add column if not exists review text;
alter table public.entries add column if not exists watched_at date;

-- =====================================================================
-- Funções auxiliares
-- =====================================================================
create or replace function public.is_member(g uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid());
$$;

create or replace function public.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from group_members a
    join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- Perfil criado automaticamente no cadastro
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username, avatar_color)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'username', ''), split_part(new.email, '@', 1)),
    (array['#e50914','#f5c518','#46d369','#0071eb','#b14aed','#ff7a00'])[1 + floor(random()*6)::int]
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Criar grupo (já entra como membro)
create or replace function public.create_group(p_name text, p_kind text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into groups (name, kind, created_by) values (p_name, p_kind, auth.uid()) returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- Entrar num grupo pelo código de convite
create or replace function public.join_group(p_code text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into g from groups where invite_code = upper(trim(p_code));
  if g.id is null then raise exception 'Código de convite inválido'; end if;
  insert into group_members (group_id, user_id) values (g.id, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- Sair do grupo
create or replace function public.leave_group(p_group uuid)
returns void language sql security definer set search_path = public as $$
  delete from group_members where group_id = p_group and user_id = auth.uid();
  delete from groups g where g.id = p_group and not exists (select 1 from group_members m where m.group_id = p_group);
$$;

-- Registrar sessão e atualizar a lista de cada participante
create or replace function public.log_session(
  p_group uuid, p_media_type text, p_tmdb_id int, p_watched_on date,
  p_minutes int, p_episodes int, p_participants uuid[]
) returns public.sessions language plpgsql security definer set search_path = public as $$
declare s sessions; u uuid; total int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  foreach u in array p_participants loop
    if not shares_group(u) then raise exception 'Participante fora dos seus grupos'; end if;
  end loop;
  if p_group is not null and not is_member(p_group) then raise exception 'Grupo inválido'; end if;

  insert into sessions (group_id, media_type, tmdb_id, watched_on, minutes, episodes, participants, created_by)
  values (p_group, p_media_type, p_tmdb_id, coalesce(p_watched_on, current_date), p_minutes,
          coalesce(p_episodes, 0), p_participants, auth.uid())
  returning * into s;

  select episodes into total from titles where media_type = p_media_type and tmdb_id = p_tmdb_id;

  foreach u in array p_participants loop
    if p_media_type = 'movie' then
      insert into entries (user_id, media_type, tmdb_id, status)
      values (u, p_media_type, p_tmdb_id, 'assistido')
      on conflict (user_id, media_type, tmdb_id)
      do update set status = 'assistido', updated_at = now();
    else
      insert into entries (user_id, media_type, tmdb_id, status, episodes_watched)
      values (u, p_media_type, p_tmdb_id, 'assistindo', coalesce(p_episodes, 0))
      on conflict (user_id, media_type, tmdb_id)
      do update set episodes_watched = entries.episodes_watched + coalesce(p_episodes, 0),
                    status = case when entries.status in ('quero_ver','pausado') then 'assistindo' else entries.status end,
                    updated_at = now();
      if total is not null and total > 0 then
        update entries set status = 'assistido', episodes_watched = least(episodes_watched, total)
        where user_id = u and media_type = p_media_type and tmdb_id = p_tmdb_id and episodes_watched >= total;
      end if;
    end if;
  end loop;
  return s;
end $$;

-- =====================================================================
-- Segurança (Row Level Security)
-- =====================================================================
alter table public.profiles      enable row level security;
alter table public.groups        enable row level security;
alter table public.group_members enable row level security;
alter table public.titles        enable row level security;
alter table public.entries       enable row level security;
alter table public.watchlist     enable row level security;
alter table public.sessions      enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select using (shares_group(id));
drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "groups read" on public.groups;
create policy "groups read" on public.groups for select using (is_member(id));
drop policy if exists "groups update" on public.groups;
create policy "groups update" on public.groups for update using (is_member(id)) with check (is_member(id));

drop policy if exists "members read" on public.group_members;
create policy "members read" on public.group_members for select using (is_member(group_id));

drop policy if exists "titles read" on public.titles;
create policy "titles read" on public.titles for select to authenticated using (true);
drop policy if exists "titles insert" on public.titles;
create policy "titles insert" on public.titles for insert to authenticated with check (true);
drop policy if exists "titles update" on public.titles;
create policy "titles update" on public.titles for update to authenticated using (true) with check (true);

drop policy if exists "entries read" on public.entries;
create policy "entries read" on public.entries for select using (shares_group(user_id));
drop policy if exists "entries write" on public.entries;
create policy "entries write" on public.entries for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "watchlist read" on public.watchlist;
create policy "watchlist read" on public.watchlist for select using (is_member(group_id));
drop policy if exists "watchlist insert" on public.watchlist;
create policy "watchlist insert" on public.watchlist for insert with check (is_member(group_id) and added_by = auth.uid());
drop policy if exists "watchlist delete" on public.watchlist;
create policy "watchlist delete" on public.watchlist for delete using (is_member(group_id));

drop policy if exists "sessions read" on public.sessions;
create policy "sessions read" on public.sessions for select
  using (exists (select 1 from unnest(participants) p where shares_group(p)));
drop policy if exists "sessions delete" on public.sessions;
create policy "sessions delete" on public.sessions for delete using (created_by = auth.uid());

grant execute on function public.create_group(text, text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;

-- Funções só para usuários logados (o Supabase libera para "anon" por padrão)
revoke execute on function public.create_group(text, text) from anon, public;
revoke execute on function public.join_group(text) from anon, public;
revoke execute on function public.leave_group(uuid) from anon, public;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
revoke execute on function public.is_member(uuid) from anon, public;
revoke execute on function public.shares_group(uuid) from anon, public;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.shares_group(uuid) to authenticated;

-- Importação em lote: marca um título na lista de várias pessoas do grupo
create or replace function public.set_entries(
  p_media_type text, p_tmdb_id int, p_status text, p_users uuid[]
) returns void language plpgsql security definer set search_path = public as $$
declare u uuid; total int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select episodes into total from titles where media_type = p_media_type and tmdb_id = p_tmdb_id;
  foreach u in array p_users loop
    if not shares_group(u) then raise exception 'Pessoa fora dos seus grupos'; end if;
    insert into entries (user_id, media_type, tmdb_id, status, episodes_watched)
    values (u, p_media_type, p_tmdb_id, p_status,
            case when p_status = 'assistido' and p_media_type = 'tv' then coalesce(total, 0) else 0 end)
    on conflict (user_id, media_type, tmdb_id) do update set
      -- nunca rebaixa "assistido" para "quero ver"
      status = case when entries.status = 'assistido' and excluded.status = 'quero_ver' then entries.status else excluded.status end,
      episodes_watched = greatest(entries.episodes_watched, excluded.episodes_watched),
      updated_at = now();
  end loop;
end $$;
revoke execute on function public.set_entries(text, int, text, uuid[]) from anon, public;
grant execute on function public.set_entries(text, int, text, uuid[]) to authenticated;

-- Revisões: quantas vezes cada pessoa assistiu (ex.: Mulan 10x)
alter table public.entries add column if not exists times_watched integer not null default 0 check (times_watched >= 0);
update public.entries set times_watched = 1 where status = 'assistido' and times_watched = 0;

create or replace function public.log_session(
  p_group uuid, p_media_type text, p_tmdb_id int, p_watched_on date,
  p_minutes int, p_episodes int, p_participants uuid[]
) returns public.sessions language plpgsql security definer set search_path = public as $$
declare s sessions; u uuid; total int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  foreach u in array p_participants loop
    if not shares_group(u) then raise exception 'Participante fora dos seus grupos'; end if;
  end loop;
  if p_group is not null and not is_member(p_group) then raise exception 'Grupo inválido'; end if;

  insert into sessions (group_id, media_type, tmdb_id, watched_on, minutes, episodes, participants, created_by)
  values (p_group, p_media_type, p_tmdb_id, coalesce(p_watched_on, current_date), p_minutes,
          coalesce(p_episodes, 0), p_participants, auth.uid())
  returning * into s;

  select episodes into total from titles where media_type = p_media_type and tmdb_id = p_tmdb_id;

  foreach u in array p_participants loop
    if p_media_type = 'movie' then
      -- cada sessão de filme conta mais uma vez assistida
      insert into entries (user_id, media_type, tmdb_id, status, times_watched)
      values (u, p_media_type, p_tmdb_id, 'assistido', 1)
      on conflict (user_id, media_type, tmdb_id)
      do update set status = 'assistido', times_watched = entries.times_watched + 1, updated_at = now();
    else
      insert into entries (user_id, media_type, tmdb_id, status, episodes_watched)
      values (u, p_media_type, p_tmdb_id, 'assistindo', coalesce(p_episodes, 0))
      on conflict (user_id, media_type, tmdb_id)
      do update set episodes_watched = entries.episodes_watched + coalesce(p_episodes, 0),
                    status = case when entries.status in ('quero_ver','pausado') then 'assistindo' else entries.status end,
                    updated_at = now();
      if total is not null and total > 0 then
        update entries set status = 'assistido', episodes_watched = least(episodes_watched, total),
                           times_watched = greatest(times_watched, 1)
        where user_id = u and media_type = p_media_type and tmdb_id = p_tmdb_id and episodes_watched >= total;
      end if;
    end if;
  end loop;
  return s;
end $$;

-- Apagar uma sessão de filme desfaz a contagem dela
create or replace function public.undo_session_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.media_type = 'movie' then
    update entries set times_watched = greatest(times_watched - 1, 0), updated_at = now()
    where media_type = old.media_type and tmdb_id = old.tmdb_id and user_id = any(old.participants);
  end if;
  return old;
end $$;
revoke execute on function public.undo_session_count() from anon, authenticated, public;
drop trigger if exists on_session_deleted on public.sessions;
create trigger on_session_deleted after delete on public.sessions
  for each row execute function public.undo_session_count();

create or replace function public.set_entries(
  p_media_type text, p_tmdb_id int, p_status text, p_users uuid[]
) returns void language plpgsql security definer set search_path = public as $$
declare u uuid; total int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select episodes into total from titles where media_type = p_media_type and tmdb_id = p_tmdb_id;
  foreach u in array p_users loop
    if not shares_group(u) then raise exception 'Pessoa fora dos seus grupos'; end if;
    insert into entries (user_id, media_type, tmdb_id, status, episodes_watched, times_watched)
    values (u, p_media_type, p_tmdb_id, p_status,
            case when p_status = 'assistido' and p_media_type = 'tv' then coalesce(total, 0) else 0 end,
            case when p_status = 'assistido' then 1 else 0 end)
    on conflict (user_id, media_type, tmdb_id) do update set
      status = case when entries.status = 'assistido' and excluded.status = 'quero_ver' then entries.status else excluded.status end,
      episodes_watched = greatest(entries.episodes_watched, excluded.episodes_watched),
      times_watched = greatest(entries.times_watched, excluded.times_watched),
      updated_at = now();
  end loop;
end $$;

-- Registro de erros do app (para diagnosticar telas que travam). Só grava; leitura só pelo painel.
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  message text not null check (char_length(message) <= 2000),
  stack text check (char_length(stack) <= 8000),
  url text check (char_length(url) <= 500),
  user_agent text check (char_length(user_agent) <= 500),
  created_at timestamptz not null default now()
);
alter table public.client_errors enable row level security;
drop policy if exists "errors insert" on public.client_errors;
create policy "errors insert" on public.client_errors for insert to authenticated with check (user_id = auth.uid());
revoke all on public.client_errors from anon;
grant insert on public.client_errors to authenticated;

-- Séries por temporada: p_progress = "assisti até o episódio N da série" (absoluto).
-- Sem p_progress, soma p_episodes ao progresso de cada pessoa (modo "mais alguns episódios").
drop function if exists public.log_session(uuid, text, int, date, int, int, uuid[]);
create or replace function public.log_session(
  p_group uuid, p_media_type text, p_tmdb_id int, p_watched_on date,
  p_minutes int, p_episodes int, p_participants uuid[], p_progress int default null
) returns public.sessions language plpgsql security definer set search_path = public as $$
declare s sessions; u uuid; total int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  foreach u in array p_participants loop
    if not shares_group(u) then raise exception 'Participante fora dos seus grupos'; end if;
  end loop;
  if p_group is not null and not is_member(p_group) then raise exception 'Grupo inválido'; end if;

  select episodes into total from titles where media_type = p_media_type and tmdb_id = p_tmdb_id;
  if p_media_type = 'tv' and total is not null and total > 0
     and (coalesce(p_progress, 0) > total or coalesce(p_episodes, 0) > total) then
    raise exception 'Essa série tem só % episódios', total;
  end if;

  insert into sessions (group_id, media_type, tmdb_id, watched_on, minutes, episodes, participants, created_by)
  values (p_group, p_media_type, p_tmdb_id, coalesce(p_watched_on, current_date), p_minutes,
          coalesce(p_episodes, 0), p_participants, auth.uid())
  returning * into s;

  foreach u in array p_participants loop
    if p_media_type = 'movie' then
      insert into entries (user_id, media_type, tmdb_id, status, times_watched)
      values (u, p_media_type, p_tmdb_id, 'assistido', 1)
      on conflict (user_id, media_type, tmdb_id)
      do update set status = 'assistido', times_watched = entries.times_watched + 1, updated_at = now();
    else
      insert into entries (user_id, media_type, tmdb_id, status, episodes_watched)
      values (u, p_media_type, p_tmdb_id, 'assistindo', coalesce(p_progress, coalesce(p_episodes, 0)))
      on conflict (user_id, media_type, tmdb_id)
      do update set episodes_watched = case
                      when p_progress is not null then greatest(entries.episodes_watched, p_progress)
                      else entries.episodes_watched + coalesce(p_episodes, 0) end,
                    status = case when entries.status in ('quero_ver','pausado') then 'assistindo' else entries.status end,
                    updated_at = now();
      if total is not null and total > 0 then
        update entries set status = 'assistido', episodes_watched = least(episodes_watched, total),
                           times_watched = greatest(times_watched, 1)
        where user_id = u and media_type = p_media_type and tmdb_id = p_tmdb_id and episodes_watched >= total;
      end if;
    end if;
  end loop;
  return s;
end $$;
revoke execute on function public.log_session(uuid, text, int, date, int, int, uuid[], int) from anon, public;
grant execute on function public.log_session(uuid, text, int, date, int, int, uuid[], int) to authenticated;

-- Série: o progresso nunca passa do total de episódios conhecido
create or replace function public.clamp_episodes()
returns trigger language plpgsql security definer set search_path = public as $$
declare total int;
begin
  if new.media_type = 'tv' then
    select episodes into total from titles where media_type = new.media_type and tmdb_id = new.tmdb_id;
    if total is not null and total > 0 and new.episodes_watched > total then new.episodes_watched := total; end if;
    if new.episodes_watched < 0 then new.episodes_watched := 0; end if;
  end if;
  return new;
end $$;
revoke execute on function public.clamp_episodes() from anon, authenticated, public;
drop trigger if exists entries_clamp_episodes on public.entries;
create trigger entries_clamp_episodes before insert or update on public.entries
  for each row execute function public.clamp_episodes();
