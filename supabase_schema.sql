-- Esquema SQL para Supabase — Regalo Secreto
-- Row Level Security (RLS) activado en todas las tablas para impedir lecturas directas desde el navegador.
-- Todas las lecturas y escrituras pasan exclusivamente por el servidor con SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.rooms (
  code text primary key,
  name text not null,
  event_date text not null,
  budget text,
  admin_participates boolean not null default true,
  status text not null default 'waiting' check (status in ('waiting', 'drawn', 'closed')),
  version integer not null default 1,
  drawn_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.participants (
  id text primary key,
  room_code text not null references public.rooms(code) on delete cascade,
  name text not null,
  normalized_name text not null,
  color text not null,
  is_admin boolean not null default false,
  is_participating boolean not null default true,
  is_ready boolean not null default false,
  wish_mode text not null default 'list' check (wish_mode in ('list', 'surprise')),
  wishes jsonb not null default '[]'::jsonb,
  surprise_note text not null default '',
  token_hash text not null,
  pin_hash text,
  joined_at timestamptz not null default now(),
  unique (room_code, normalized_name)
);

create table if not exists public.exclusions (
  id text primary key,
  room_code text not null references public.rooms(code) on delete cascade,
  participant_a_id text not null references public.participants(id) on delete cascade,
  participant_b_id text not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.assignments (
  room_code text not null references public.rooms(code) on delete cascade,
  giver_id text not null references public.participants(id) on delete cascade,
  recipient_id text not null references public.participants(id) on delete cascade,
  primary key (room_code, giver_id)
);

create table if not exists public.tree_ornaments (
  id text primary key,
  room_code text not null references public.rooms(code) on delete cascade,
  participant_id text not null references public.participants(id) on delete cascade,
  type text not null check (type in ('bauble', 'snow_globe', 'shape')),
  color text not null,
  finish text not null default 'shiny' check (finish in ('shiny', 'matte', 'glitter')),
  ribbon_color text not null default '#D4A94F',
  shape text not null default 'star' check (shape in ('star', 'candy_cane', 'heart')),
  slot_id text not null,
  position jsonb not null,
  from_name text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_code, slot_id)
);

-- Si ya habías creado la tabla antes con el límite de 1 adorno por persona, elimina esa restricción única:
alter table public.tree_ornaments drop constraint if exists tree_ornaments_room_code_participant_id_key;

-- Si ya habías creado la tabla rooms sin estado 'closed' o sin closed_at, actualiza la tabla de forma segura:
alter table public.rooms add column if not exists closed_at timestamptz;
alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms add constraint rooms_status_check check (status in ('waiting', 'drawn', 'closed'));
alter table public.participants add column if not exists pin_hash text;

-- Activar RLS sin políticas públicas: bloquea cualquier consulta anon/authenticated directa desde el navegador
alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.exclusions enable row level security;
alter table public.assignments enable row level security;
alter table public.tree_ornaments enable row level security;

-- Revocar acceso directo a roles de navegador y asegurar privilegios completos para service_role (servidor)
revoke all on table public.rooms, public.participants, public.exclusions, public.assignments, public.tree_ornaments from anon, authenticated, public;
grant usage on schema public to service_role;
grant all on table public.rooms, public.participants, public.exclusions, public.assignments, public.tree_ornaments to service_role;

