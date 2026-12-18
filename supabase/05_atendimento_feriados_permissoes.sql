-- Oralis — versão v3 (18/12/2026)
-- Atendimento (Particular, Convênio, Cortesia, Social), convênios, preço por convênio,
-- feriados locais e permissões individuais por pessoa.
-- Tudo aditivo: sem exceções cadastradas, cada nível continua com as mesmas permissões de antes.

-- ---------- Permissões individuais ----------
alter table public.perfis add column if not exists permissoes jsonb not null default '{}'::jsonb;

-- Permissão padrão de cada nível (a mesma tabela de "O que cada nível pode")
create or replace function public.perm_padrao(p_nivel text, p_chave text) returns boolean
language sql immutable as $$
  select case p_chave
    when 'agenda_ver'     then p_nivel in ('admin','gerente','operador','consulta')
    when 'agenda_marcar'  then p_nivel in ('admin','gerente','operador')
    when 'agenda_excluir' then p_nivel in ('admin','gerente')
    when 'lancar'         then p_nivel in ('admin','gerente','operador')
    when 'alterar'        then p_nivel in ('admin','gerente')
    when 'financeiro'     then p_nivel in ('admin','gerente','consulta')
    when 'cadastros'      then p_nivel in ('admin','gerente')
    when 'historico'      then p_nivel in ('admin','gerente')
    when 'config'         then p_nivel = 'admin'
    else false end
$$;

-- Permissão da pessoa logada: dono pode tudo; senão, exceção individual ou padrão do nível
create or replace function public.tem_perm(p_chave text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when p.dono then true
                when p.nivel is null then false
                when p.permissoes ? p_chave then (p.permissoes->>p_chave)::boolean
                else public.perm_padrao(p.nivel, p_chave) end
    from public.perfis p where p.id = auth.uid()), false)
$$;
revoke execute on function public.tem_perm(text) from public, anon;
grant execute on function public.tem_perm(text) to authenticated;

-- Só o dono muda as permissões individuais; ninguém muda as próprias
create or replace function public.protege_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- manutenção direta no banco
  if new.dono is distinct from old.dono then raise exception 'Não é possível alterar o dono do sistema'; end if;
  if old.dono and new.nivel is distinct from old.nivel then raise exception 'O nível do dono não pode ser alterado'; end if;
  if new.id = auth.uid() and new.nivel is distinct from old.nivel then raise exception 'Você não pode alterar o seu próprio nível'; end if;
  if new.permissoes is distinct from old.permissoes then
    if not public.e_dono() then raise exception 'Só o dono do sistema pode mudar permissões individuais'; end if;
    if old.dono then raise exception 'O dono do sistema já pode tudo'; end if;
  end if;
  return new;
end $$;

-- ---------- Convênios e preço por convênio ----------
create table if not exists public.convenios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
create unique index if not exists convenios_nome_un on public.convenios (lower(trim(nome)));
insert into public.convenios (nome, ordem) values ('Uniodonto', 1) on conflict do nothing;

-- Preço Particular = procedimentos.valor_padrao; aqui ficam os preços de cada convênio
create table if not exists public.procedimento_precos (
  procedimento uuid not null references public.procedimentos(id) on delete cascade,
  convenio uuid not null references public.convenios(id) on delete cascade,
  valor numeric not null check (valor >= 0),
  primary key (procedimento, convenio)
);

-- ---------- Atendimento na consulta e no lançamento de entrada ----------
alter table public.agendamentos
  add column if not exists atendimento text check (atendimento in ('particular','convenio','cortesia','social')),
  add column if not exists convenio uuid references public.convenios(id) on delete restrict;
alter table public.entradas
  add column if not exists atendimento text check (atendimento in ('particular','convenio')),
  add column if not exists convenio uuid references public.convenios(id) on delete restrict;
do $$ begin
  alter table public.agendamentos add constraint agend_convenio_ck check ((atendimento = 'convenio') = (convenio is not null) or (atendimento is null and convenio is null));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.entradas add constraint entr_convenio_ck check ((atendimento = 'convenio') = (convenio is not null) or (atendimento is null and convenio is null));
exception when duplicate_object then null; end $$;
create index if not exists entradas_convenio_idx on public.entradas (convenio);

-- ---------- Feriados locais (os nacionais e pontos facultativos são calculados pelo app) ----------
create table if not exists public.feriados (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  dia smallint not null check (dia between 1 and 31),
  mes smallint not null check (mes between 1 and 12),
  ano int check (ano is null or ano between 2000 and 2100),    -- vazio = todo ano; preenchido = só naquele ano
  pula_anos int[] not null default '{}',                        -- anos em que a data fixa não vale (data mudada por decreto)
  tipo text not null default 'municipal' check (tipo in ('municipal','estadual','outro')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
insert into public.feriados (nome, dia, mes, tipo)
select x.nome, x.dia, x.mes, 'municipal' from (values
  ('Nossa Senhora do Carmo e Fundação de Morrinhos', 16, 7),
  ('Emancipação Política de Morrinhos', 29, 8)) as x(nome, dia, mes)
where not exists (select 1 from public.feriados f where f.dia = x.dia and f.mes = x.mes and f.ano is null);

insert into public.config (chave, valor) values
  ('feriados_facultativos', 'true'),
  ('feriados_ocultos', '[]')
on conflict (chave) do nothing;

-- ---------- Regras de acesso pelas permissões ----------
alter table public.convenios enable row level security;
alter table public.procedimento_precos enable row level security;
alter table public.feriados enable row level security;

do $$
declare t text;
begin
  -- cadastros de apoio: todos leem; quem tem "cadastros" inclui, altera e exclui
  foreach t in array array['procedimentos','categorias','formas_pagamento','convenios','procedimento_precos','feriados'] loop
    execute format('drop policy if exists sel on public.%I', t);
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy sel on public.%I for select to authenticated using (public.pode_ler())', t);
    execute format('create policy ins on public.%I for insert to authenticated with check (public.tem_perm(''cadastros''))', t);
    execute format('create policy upd on public.%I for update to authenticated using (public.tem_perm(''cadastros'')) with check (public.tem_perm(''cadastros''))', t);
    execute format('create policy del on public.%I for delete to authenticated using (public.tem_perm(''cadastros''))', t);
  end loop;
  -- lançamentos: quem tem "lancar" inclui; quem tem "alterar" altera e exclui
  foreach t in array array['entradas','saidas'] loop
    execute format('drop policy if exists ins on public.%I', t);
    execute format('drop policy if exists upd on public.%I', t);
    execute format('drop policy if exists del on public.%I', t);
    execute format('create policy ins on public.%I for insert to authenticated with check (public.tem_perm(''lancar''))', t);
    execute format('create policy upd on public.%I for update to authenticated using (public.tem_perm(''alterar'')) with check (public.tem_perm(''alterar''))', t);
    execute format('create policy del on public.%I for delete to authenticated using (public.tem_perm(''alterar''))', t);
  end loop;
end $$;

-- pacientes: incluir ao lançar ou ao marcar consulta; alterar e excluir com "alterar"
drop policy if exists ins on public.pacientes;
drop policy if exists upd on public.pacientes;
drop policy if exists del on public.pacientes;
create policy ins on public.pacientes for insert to authenticated with check (public.tem_perm('lancar') or public.tem_perm('agenda_marcar'));
create policy upd on public.pacientes for update to authenticated using (public.tem_perm('alterar')) with check (public.tem_perm('alterar'));
create policy del on public.pacientes for delete to authenticated using (public.tem_perm('alterar'));

-- despesas fixas
drop policy if exists sel on public.recorrentes;
drop policy if exists ins on public.recorrentes;
drop policy if exists upd on public.recorrentes;
drop policy if exists del on public.recorrentes;
create policy sel on public.recorrentes for select to authenticated using (public.tem_perm('cadastros') or public.tem_perm('financeiro'));
create policy ins on public.recorrentes for insert to authenticated with check (public.tem_perm('cadastros'));
create policy upd on public.recorrentes for update to authenticated using (public.tem_perm('cadastros')) with check (public.tem_perm('cadastros'));
create policy del on public.recorrentes for delete to authenticated using (public.tem_perm('cadastros'));
create or replace function public.gerar_recorrentes(p_mes date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; d date; ini date := date_trunc('month', p_mes)::date;
begin
  if not (public.tem_perm('cadastros') and public.tem_perm('lancar')) then raise exception 'Sem permissão' using errcode = '42501'; end if;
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

-- agenda
drop policy if exists sel on public.agendamentos;
drop policy if exists ins on public.agendamentos;
drop policy if exists upd on public.agendamentos;
drop policy if exists del on public.agendamentos;
create policy sel on public.agendamentos for select to authenticated using (public.tem_perm('agenda_ver'));
create policy ins on public.agendamentos for insert to authenticated with check (public.tem_perm('agenda_marcar'));
create policy upd on public.agendamentos for update to authenticated using (public.tem_perm('agenda_marcar')) with check (public.tem_perm('agenda_marcar'));
create policy del on public.agendamentos for delete to authenticated using (public.tem_perm('agenda_excluir'));
drop policy if exists upd on public.agenda_horarios;
create policy upd on public.agenda_horarios for update to authenticated using (public.tem_perm('cadastros')) with check (public.tem_perm('cadastros'));

-- configurações
drop policy if exists cfg_upd on public.config;
create policy cfg_upd on public.config for update to authenticated using (public.tem_perm('config')) with check (public.tem_perm('config'));
drop policy if exists cfg_upd_agenda on public.config;
create policy cfg_upd_agenda on public.config for update to authenticated
  using (public.tem_perm('cadastros') and chave in ('clinica_abre','clinica_fecha','agenda_duracao','agenda_cores','feriados_facultativos','feriados_ocultos'))
  with check (public.tem_perm('cadastros') and chave in ('clinica_abre','clinica_fecha','agenda_duracao','agenda_cores','feriados_facultativos','feriados_ocultos'));

-- pessoas e histórico
drop policy if exists perf_sel on public.perfis;
create policy perf_sel on public.perfis for select to authenticated using (id = auth.uid() or public.tem_perm('config'));
drop policy if exists perf_upd on public.perfis;
create policy perf_upd on public.perfis for update to authenticated using (public.tem_perm('config')) with check (public.tem_perm('config'));
drop policy if exists hist_sel on public.historico;
create policy hist_sel on public.historico for select to authenticated using (public.tem_perm('historico'));

-- ---------- Histórico das tabelas novas ----------
do $$
declare t text;
begin
  foreach t in array array['convenios','feriados'] loop
    execute format('drop trigger if exists hist on public.%I', t);
    execute format('create trigger hist after insert or update or delete on public.%I for each row execute function public.registra_historico()', t);
  end loop;
end $$;
