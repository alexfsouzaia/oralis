-- Oralis — Agenda do consultório (15/12/2026)

-- Duração de cada procedimento na agenda (minutos)
alter table public.procedimentos add column if not exists duracao_min int check (duracao_min is null or duracao_min between 5 and 600);

-- Funcionamento da clínica e duração padrão (podem ser mudados em Ajustes → Horários)
insert into public.config (chave, valor) values
  ('clinica_abre', '"07:00"'),
  ('clinica_fecha', '"21:00"'),
  ('agenda_duracao', '30')
on conflict (chave) do nothing;

-- Dias e horários em que a profissional atende (0 = domingo … 6 = sábado)
create table if not exists public.agenda_horarios (
  dia smallint primary key check (dia between 0 and 6),
  disponivel boolean not null default true,
  inicio time,
  almoco_ini time,
  almoco_fim time,
  fim time,
  check (not disponivel or (inicio is not null and fim is not null and fim > inicio)),
  check ((almoco_ini is null) = (almoco_fim is null)),
  check (almoco_ini is null or (almoco_fim > almoco_ini))
);
insert into public.agenda_horarios (dia, disponivel, inicio, almoco_ini, almoco_fim, fim) values
  (0, false, null, null, null, null),
  (1, true, '08:00', '12:00', '13:30', '18:00'),
  (2, true, '08:00', '12:00', '13:30', '18:00'),
  (3, true, '08:00', '12:00', '13:30', '18:00'),
  (4, true, '08:00', '12:00', '13:30', '18:00'),
  (5, true, '08:00', '12:00', '13:30', '18:00'),
  (6, true, '08:00', null, null, '12:00')
on conflict (dia) do nothing;

-- Consultas e bloqueios (folga, feriado, curso, compromisso)
create table if not exists public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  hora_ini time not null,
  hora_fim time not null,
  tipo text not null default 'consulta' check (tipo in ('consulta', 'bloqueio')),
  paciente uuid references public.pacientes(id) on delete restrict,
  procedimento text,
  situacao text not null default 'agendado' check (situacao in ('agendado', 'confirmado', 'atendido', 'faltou', 'desmarcado')),
  obs text,
  entrada uuid references public.entradas(id) on delete set null,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now(),
  check (hora_fim > hora_ini),
  check (tipo = 'bloqueio' or paciente is not null)
);
create index if not exists agendamentos_data_idx on public.agendamentos (data, hora_ini);
create index if not exists agendamentos_paciente_idx on public.agendamentos (paciente);

-- Regras de acesso
alter table public.agenda_horarios enable row level security;
alter table public.agendamentos enable row level security;

drop policy if exists sel on public.agenda_horarios;
drop policy if exists upd on public.agenda_horarios;
create policy sel on public.agenda_horarios for select to authenticated using (public.pode_ler());
create policy upd on public.agenda_horarios for update to authenticated using (public.pode_editar()) with check (public.pode_editar());

-- Operador (secretária) marca, remarca e muda a situação; só Administrador e Dentista excluem
drop policy if exists sel on public.agendamentos;
drop policy if exists ins on public.agendamentos;
drop policy if exists upd on public.agendamentos;
drop policy if exists del on public.agendamentos;
create policy sel on public.agendamentos for select to authenticated using (public.pode_ler());
create policy ins on public.agendamentos for insert to authenticated with check (public.pode_lancar());
create policy upd on public.agendamentos for update to authenticated using (public.pode_lancar()) with check (public.pode_lancar());
create policy del on public.agendamentos for delete to authenticated using (public.pode_editar());

-- Dentista também pode mudar o funcionamento da clínica e a duração padrão
drop policy if exists cfg_upd_agenda on public.config;
create policy cfg_upd_agenda on public.config for update to authenticated
  using (public.pode_editar() and chave in ('clinica_abre', 'clinica_fecha', 'agenda_duracao'))
  with check (public.pode_editar() and chave in ('clinica_abre', 'clinica_fecha', 'agenda_duracao'));

-- Histórico e data de alteração
drop trigger if exists hist on public.agendamentos;
create trigger hist after insert or update or delete on public.agendamentos for each row execute function public.registra_historico();
drop trigger if exists atualiza on public.agendamentos;
create trigger atualiza before update on public.agendamentos for each row execute function public.marca_atualizado();

-- Atualização em tempo real (outra pessoa marca → a agenda se atualiza sozinha)
do $$
begin
  begin
    alter publication supabase_realtime add table public.agendamentos;
  exception when duplicate_object then null;
  end;
end $$;

-- Cores das situações da agenda (podem ser mudadas por Administrador e Dentista)
insert into public.config (chave, valor) values
  ('agenda_cores', '{"agendado":"#7a5e8b","confirmado":"#2f9e5a","atendido":"#c4467a","faltou":"#d64545","desmarcado":"#9a8fa3"}')
on conflict (chave) do nothing;
drop policy if exists cfg_upd_agenda on public.config;
create policy cfg_upd_agenda on public.config for update to authenticated
  using (public.pode_editar() and chave in ('clinica_abre', 'clinica_fecha', 'agenda_duracao', 'agenda_cores'))
  with check (public.pode_editar() and chave in ('clinica_abre', 'clinica_fecha', 'agenda_duracao', 'agenda_cores'));
