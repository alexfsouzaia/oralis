-- Campos extras da ficha do paciente (importados da lista de pacientes em 15/12/2026)
alter table public.pacientes
  add column if not exists telefone2 text,
  add column if not exists cep text,
  add column if not exists rua text,
  add column if not exists numero text,
  add column if not exists bairro text,
  add column if not exists cidade text,
  add column if not exists pai text,
  add column if not exists mae text;

create or replace view public.pacientes_resumo with (security_invoker=true) as
 SELECT p.id, p.nome, p.cpf, p.telefone, p.nascimento, p.responsavel, p.obs, p.ativo, p.criado_em, p.criado_por,
    COALESCE(x.qtd, (0)::bigint) AS atendimentos, x.total, x.ultima,
    p.telefone2, p.cep, p.rua, p.numero, p.bairro, p.cidade, p.pai, p.mae
   FROM pacientes p
     LEFT JOIN ( SELECT entradas.paciente, count(*) AS qtd, sum(entradas.valor) AS total, max(entradas.data) AS ultima
           FROM entradas WHERE entradas.paciente IS NOT NULL GROUP BY entradas.paciente) x ON x.paciente = p.id;
