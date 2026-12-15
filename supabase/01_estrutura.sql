-- Oralis — estrutura do banco (Supabase / Postgres)
-- Consultório Dra. Ana Clara Modesto. Criado por Alex Ferreira de Souza.

-- ---------- Tabelas ----------
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text,
  dono boolean not null default false,
  nivel text check (nivel in ('admin','gerente','operador','consulta')), -- null = aguardando liberação
  criado_em timestamptz not null default now()
);

create table if not exists public.config (
  chave text primary key,
  valor jsonb not null
);
insert into public.config (chave, valor) values
  ('max_usuarios', '8'),
  ('pct_profissional', '40'),
  ('consultorio', '"Consultório Dra. Ana Clara Modesto"')
on conflict (chave) do nothing;

create table if not exists public.pacientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf text, telefone text, nascimento date, responsavel text, obs text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create unique index if not exists pacientes_nome_un on public.pacientes (lower(trim(nome)));

create table if not exists public.procedimentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  valor_padrao numeric check (valor_padrao is null or valor_padrao >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists procedimentos_nome_un on public.procedimentos (lower(trim(nome)));

create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada','saida')),
  nome text not null,
  ativo boolean not null default true,
  unique (tipo, nome)
);

create table if not exists public.formas_pagamento (
  nome text primary key,
  ordem int not null default 0,
  ativo boolean not null default true
);

create table if not exists public.entradas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  tipo text not null default 'Odontológico',
  paciente uuid references public.pacientes(id) on delete set null,
  pessoa text,                    -- nome de quem pagou (quando não é paciente cadastrado, ex.: convênio)
  cpf text,
  descricao text,                 -- procedimento / serviço
  valor numeric not null check (valor > 0),
  forma text,
  obs text,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);
create index if not exists entradas_data on public.entradas(data);
create index if not exists entradas_paciente on public.entradas(paciente);

create table if not exists public.saidas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  categoria text not null,
  credor text,
  cpf_cnpj text,
  descricao text,
  valor numeric not null check (valor > 0),
  forma text,
  parcelas text default 'À vista',
  valor_parcela numeric,
  obs text,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);
create index if not exists saidas_data on public.saidas(data);

-- Despesas que se repetem todo mês (aluguel, salário, impostos...)
create table if not exists public.recorrentes (
  id uuid primary key default gen_random_uuid(),
  categoria text not null,
  credor text,
  descricao text,
  valor numeric not null check (valor > 0),
  forma text,
  dia int not null default 5 check (dia between 1 and 28),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- Histórico de alterações: quem, quando, antes e depois
create table if not exists public.historico (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro text,
  acao text not null,
  antes jsonb,
  depois jsonb,
  usuario uuid default auth.uid(),
  usuario_nome text,
  em timestamptz not null default now()
);
create index if not exists historico_em on public.historico(em desc);

-- ---------- Funções de permissão ----------
create or replace function public.meu_nivel() returns text
language sql stable security definer set search_path = public as $$
  select case when dono then 'admin' else nivel end from public.perfis where id = auth.uid()
$$;
create or replace function public.e_dono() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select dono from public.perfis where id = auth.uid()), false)
$$;
create or replace function public.pode_ler() returns boolean
language sql stable as $$ select public.meu_nivel() is not null $$;
create or replace function public.pode_lancar() returns boolean
language sql stable as $$ select public.meu_nivel() in ('admin','gerente','operador') $$;
create or replace function public.pode_editar() returns boolean
language sql stable as $$ select public.meu_nivel() in ('admin','gerente') $$;
create or replace function public.e_admin() returns boolean
language sql stable as $$ select public.meu_nivel() = 'admin' $$;

-- ---------- Perfil criado no cadastro; a primeira pessoa vira dona do sistema ----------
create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare primeiro boolean;
begin
  select not exists (select 1 from public.perfis) into primeiro;
  insert into public.perfis (id, email, nome, dono, nivel)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data->>'nome',''), split_part(new.email,'@',1)),
          primeiro, case when primeiro then 'admin' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists ao_cadastrar on auth.users;
create trigger ao_cadastrar after insert on auth.users
  for each row execute function public.novo_perfil();

-- ---------- Limite de pessoas com acesso ----------
create or replace function public.limite_pessoas() returns trigger
language plpgsql security definer set search_path = public as $$
declare maximo int; total int;
begin
  if new.nivel is null or new.dono then return new; end if;
  if tg_op = 'UPDATE' then
    if old.nivel is not null then return new; end if;
  end if;
  select (valor)::text::int into maximo from public.config where chave = 'max_usuarios';
  select count(*) into total from public.perfis where (nivel is not null or dono) and id <> new.id;
  if total + 1 > coalesce(maximo, 8) then
    raise exception 'Limite de % pessoas com acesso atingido', coalesce(maximo, 8);
  end if;
  return new;
end $$;
drop trigger if exists antes_perfil on public.perfis;
create trigger antes_perfil before insert or update on public.perfis
  for each row execute function public.limite_pessoas();

-- Ninguém muda o próprio nível nem vira dono pela tela
create or replace function public.protege_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- manutenção direta no banco
  if new.dono is distinct from old.dono then raise exception 'Não é possível alterar o dono do sistema'; end if;
  if old.dono and new.nivel is distinct from old.nivel then raise exception 'O nível do dono não pode ser alterado'; end if;
  if new.id = auth.uid() and new.nivel is distinct from old.nivel then raise exception 'Você não pode alterar o seu próprio nível'; end if;
  return new;
end $$;
drop trigger if exists protege_perfil on public.perfis;
create trigger protege_perfil before update on public.perfis
  for each row execute function public.protege_perfil();

-- ---------- Histórico automático ----------
create or replace function public.registra_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select nome into nm from public.perfis where id = auth.uid();
  if tg_op = 'INSERT' then
    insert into public.historico (tabela, registro, acao, depois, usuario, usuario_nome)
    values (tg_table_name, new.id::text, 'inclusão', to_jsonb(new), auth.uid(), nm);
    return new;
  elsif tg_op = 'UPDATE' then
    if to_jsonb(new) - 'atualizado_em' = to_jsonb(old) - 'atualizado_em' then return new; end if;
    insert into public.historico (tabela, registro, acao, antes, depois, usuario, usuario_nome)
    values (tg_table_name, new.id::text, 'alteração', to_jsonb(old), to_jsonb(new), auth.uid(), nm);
    return new;
  else
    insert into public.historico (tabela, registro, acao, antes, usuario, usuario_nome)
    values (tg_table_name, old.id::text, 'exclusão', to_jsonb(old), auth.uid(), nm);
    return old;
  end if;
end $$;

create or replace function public.marca_atualizado() returns trigger
language plpgsql as $$ begin new.atualizado_em := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['entradas','saidas','pacientes','procedimentos','recorrentes','perfis','categorias'] loop
    execute format('drop trigger if exists hist on public.%I', t);
    execute format('create trigger hist after insert or update or delete on public.%I for each row execute function public.registra_historico()', t);
  end loop;
  foreach t in array array['entradas','saidas'] loop
    execute format('drop trigger if exists atualiza on public.%I', t);
    execute format('create trigger atualiza before update on public.%I for each row execute function public.marca_atualizado()', t);
  end loop;
end $$;

-- ---------- Regras de acesso (RLS) ----------
alter table public.perfis enable row level security;
alter table public.config enable row level security;
alter table public.pacientes enable row level security;
alter table public.procedimentos enable row level security;
alter table public.categorias enable row level security;
alter table public.formas_pagamento enable row level security;
alter table public.entradas enable row level security;
alter table public.saidas enable row level security;
alter table public.recorrentes enable row level security;
alter table public.historico enable row level security;

-- perfis
drop policy if exists perf_sel on public.perfis;
create policy perf_sel on public.perfis for select to authenticated using (id = auth.uid() or public.e_admin());
drop policy if exists perf_upd on public.perfis;
create policy perf_upd on public.perfis for update to authenticated using (public.e_admin()) with check (public.e_admin());

-- config: todos com acesso leem; só admin altera
drop policy if exists cfg_sel on public.config;
create policy cfg_sel on public.config for select to authenticated using (public.pode_ler());
drop policy if exists cfg_upd on public.config;
create policy cfg_upd on public.config for update to authenticated using (public.e_admin()) with check (public.e_admin());

-- cadastros de apoio: todos leem; operador pode incluir paciente; gerente/admin editam e excluem
do $$
declare t text;
begin
  foreach t in array array['pacientes','procedimentos','categorias','formas_pagamento','recorrentes'] loop
    execute format('drop policy if exists sel on public.%I', t);
    execute format('create policy sel on public.%I for select to authenticated using (public.pode_ler())', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('create policy upd on public.%I for update to authenticated using (public.pode_editar()) with check (public.pode_editar())', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy del on public.%I for delete to authenticated using (public.pode_editar())', t);
    execute format('drop policy if exists ins on public.%I', t);
  end loop;
end $$;
create policy ins on public.pacientes for insert to authenticated with check (public.pode_lancar());
create policy ins on public.procedimentos for insert to authenticated with check (public.pode_editar());
create policy ins on public.categorias for insert to authenticated with check (public.pode_editar());
create policy ins on public.formas_pagamento for insert to authenticated with check (public.pode_editar());
create policy ins on public.recorrentes for insert to authenticated with check (public.pode_editar());

-- lançamentos: todos com acesso leem; operador lança; só gerente/admin editam e excluem
do $$
declare t text;
begin
  foreach t in array array['entradas','saidas'] loop
    execute format('drop policy if exists sel on public.%I', t);
    execute format('create policy sel on public.%I for select to authenticated using (public.pode_ler())', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('create policy ins on public.%I for insert to authenticated with check (public.pode_lancar())', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('create policy upd on public.%I for update to authenticated using (public.pode_editar()) with check (public.pode_editar())', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy del on public.%I for delete to authenticated using (public.pode_editar())', t);
  end loop;
end $$;

-- histórico: só admin e gerente veem
drop policy if exists hist_sel on public.historico;
create policy hist_sel on public.historico for select to authenticated using (public.pode_editar());

-- ---------- Gestão de pessoas (só o dono) ----------
create or replace function public.remover_pessoa(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.e_dono() then raise exception 'Só o dono do sistema pode apagar cadastros'; end if;
  if p_id = auth.uid() then raise exception 'Você não pode apagar o seu próprio cadastro'; end if;
  if exists (select 1 from public.perfis where id = p_id and dono) then raise exception 'Não é possível apagar o dono do sistema'; end if;
  delete from auth.users where id = p_id;
  if not found then raise exception 'Pessoa não encontrada'; end if;
end $$;

create or replace function public.editar_pessoa(p_id uuid, p_nome text, p_email text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text := lower(trim(p_email)); v_nome text := trim(p_nome);
begin
  if not public.e_dono() then raise exception 'Só o dono do sistema pode editar cadastros'; end if;
  if coalesce(v_nome,'') = '' then raise exception 'Informe o nome'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido'; end if;
  if not exists (select 1 from auth.users where id = p_id) then raise exception 'Pessoa não encontrada'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email and id <> p_id) then
    raise exception 'Já existe outra pessoa cadastrada com este e-mail';
  end if;
  update auth.users set email = v_email,
    raw_user_meta_data = coalesce(raw_user_meta_data,'{}'::jsonb) || jsonb_build_object('nome', v_nome), updated_at = now()
  where id = p_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email), updated_at = now()
  where user_id = p_id and provider = 'email';
  update public.perfis set nome = v_nome, email = v_email where id = p_id;
end $$;

-- Gera as despesas recorrentes de um mês (sem duplicar)
create or replace function public.gerar_recorrentes(p_mes date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; d date; ini date := date_trunc('month', p_mes)::date;
begin
  if not public.pode_editar() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  for r in select * from public.recorrentes where ativo loop
    d := ini + (r.dia - 1);
    if not exists (select 1 from public.saidas s where s.data >= ini and s.data < (ini + interval '1 month')
                   and s.categoria = r.categoria and coalesce(s.credor,'') = coalesce(r.credor,'')
                   and coalesce(s.descricao,'') = coalesce(r.descricao,'')) then
      insert into public.saidas (data, categoria, credor, descricao, valor, forma, obs)
      values (d, r.categoria, r.credor, r.descricao, r.valor, r.forma, 'Gerado das despesas fixas');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- Permissões das funções ----------
revoke execute on function public.novo_perfil() from public, anon, authenticated;
revoke execute on function public.limite_pessoas() from public, anon, authenticated;
revoke execute on function public.protege_perfil() from public, anon, authenticated;
revoke execute on function public.registra_historico() from public, anon, authenticated;
revoke execute on function public.marca_atualizado() from public, anon, authenticated;
revoke execute on function public.meu_nivel(), public.e_dono(), public.pode_ler(), public.pode_lancar(), public.pode_editar(), public.e_admin() from public, anon;
grant execute on function public.meu_nivel(), public.e_dono(), public.pode_ler(), public.pode_lancar(), public.pode_editar(), public.e_admin() to authenticated;
revoke execute on function public.remover_pessoa(uuid), public.editar_pessoa(uuid,text,text), public.gerar_recorrentes(date) from public, anon;
grant execute on function public.remover_pessoa(uuid), public.editar_pessoa(uuid,text,text), public.gerar_recorrentes(date) to authenticated;

-- ---------- Atualização em tempo real ----------
do $$
declare t text;
begin
  foreach t in array array['entradas','saidas','pacientes','perfis'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- Listas iniciais ----------
insert into public.formas_pagamento (nome, ordem) values
  ('Pix',1),('Dinheiro',2),('Cartão de Crédito',3),('Cartão de Débito',4),('Dep Bancário',5),('Boleto Bancário',6)
on conflict do nothing;
insert into public.categorias (tipo, nome) values
  ('entrada','Odontológico'),('entrada','Outros'),('entrada','Venda'),
  ('saida','Aluguel'),('saida','Salário'),('saida','Impostos'),('saida','Insumos'),
  ('saida','Equipamentos e Ferramentas'),('saida','Manutenções'),('saida','Cursos'),('saida','Marketing'),('saida','Outros')
on conflict do nothing;
