-- Oralis — versão v3 (18/12/2026): vários procedimentos por consulta e desconto em % no Particular

-- Vários procedimentos por consulta (a coluna "procedimento" continua com os nomes juntos, para a versão de Produção)
alter table public.agendamentos add column if not exists procedimentos text[];
update public.agendamentos set procedimentos = array[procedimento] where procedimento is not null and procedimentos is null;

-- Desconto na entrada: valor de tabela, % e valor cobrado (coluna valor)
alter table public.entradas
  add column if not exists valor_tabela numeric check (valor_tabela is null or valor_tabela >= 0),
  add column if not exists desconto_pct numeric check (desconto_pct is null or (desconto_pct >= 0 and desconto_pct <= 100)),
  add column if not exists agendamento uuid references public.agendamentos(id) on delete set null;
do $$ begin
  alter table public.entradas add constraint entr_desconto_particular_ck check (coalesce(desconto_pct, 0) = 0 or atendimento = 'particular');
exception when duplicate_object then null; end $$;
create index if not exists entradas_agendamento_idx on public.entradas (agendamento);

insert into public.config (chave, valor) values ('desconto_max', '20') on conflict (chave) do nothing;

-- O banco também não aceita desconto acima do limite
create or replace function public.confere_desconto() returns trigger
language plpgsql security definer set search_path = public as $$
declare maximo numeric;
begin
  if coalesce(new.desconto_pct, 0) = 0 then return new; end if;
  if tg_op = 'UPDATE' and new.desconto_pct is not distinct from old.desconto_pct then return new; end if;
  select (valor)::text::numeric into maximo from public.config where chave = 'desconto_max';
  if new.desconto_pct > coalesce(maximo, 0) then
    raise exception using errcode = '23514', message = 'Desconto acima do limite de ' || coalesce(maximo, 0)::text || '%';
  end if;
  return new;
end $$;
revoke execute on function public.confere_desconto() from public, anon, authenticated;
drop trigger if exists confere_desconto on public.entradas;
create trigger confere_desconto before insert or update on public.entradas for each row execute function public.confere_desconto();

-- Administrador e Dentista (permissão "cadastros") mudam o limite de desconto
drop policy if exists cfg_upd_agenda on public.config;
create policy cfg_upd_agenda on public.config for update to authenticated
  using (public.tem_perm('cadastros') and chave in ('clinica_abre','clinica_fecha','agenda_duracao','agenda_cores','feriados_facultativos','feriados_ocultos','desconto_max'))
  with check (public.tem_perm('cadastros') and chave in ('clinica_abre','clinica_fecha','agenda_duracao','agenda_cores','feriados_facultativos','feriados_ocultos','desconto_max'));
