-- Oralis — mês de competência, saldo inicial, resumos e cadastro sem confirmação por e-mail

alter table public.entradas add column competencia date;
alter table public.saidas add column competencia date;
create function public.ajusta_competencia() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.competencia is null or (tg_op = 'UPDATE' and new.data is distinct from old.data and new.competencia = old.competencia
      and old.competencia = date_trunc('month', old.data)::date) then
    new.competencia := date_trunc('month', new.data)::date;
  else
    new.competencia := date_trunc('month', new.competencia)::date;
  end if;
  return new;
end $$;
create trigger competencia before insert or update on public.entradas for each row execute function public.ajusta_competencia();
create trigger competencia before insert or update on public.saidas for each row execute function public.ajusta_competencia();
create index entradas_comp on public.entradas(competencia);
create index saidas_comp on public.saidas(competencia);
insert into public.config (chave, valor) values ('saldo_inicial', '{"mes":"2026-03","valor":29593.40}');

create view public.resumo_mensal with (security_invoker = true) as
select ms.m as mes, coalesce(e.ent,0)::numeric as entradas, coalesce(s.sai,0)::numeric as saidas,
       coalesce(e.qtd,0) as qtd_entradas, coalesce(s.qtd,0) as qtd_saidas
from (select competencia m from public.entradas union select competencia from public.saidas) ms
left join (select competencia, sum(valor) ent, count(*) qtd from public.entradas group by 1) e on e.competencia = ms.m
left join (select competencia, sum(valor) sai, count(*) qtd from public.saidas group by 1) s on s.competencia = ms.m;
grant select on public.resumo_mensal to authenticated;

create view public.pacientes_resumo with (security_invoker = true) as
select p.*, coalesce(x.qtd,0) as atendimentos, x.total, x.ultima
from public.pacientes p
left join (select paciente, count(*) qtd, sum(valor) total, max(data) ultima from public.entradas where paciente is not null group by 1) x
  on x.paciente = p.id;
grant select on public.pacientes_resumo to authenticated;

-- Sem confirmação por e-mail: a liberação pelo Administrador faz esse papel
create function public.confirma_email() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  if new.email_confirmed_at is null then new.email_confirmed_at := now(); end if;
  return new;
end $$;
create trigger confirma_email before insert on auth.users for each row execute function public.confirma_email();
