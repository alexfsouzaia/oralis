# Oralis

Controle financeiro do Consultório Dra. Ana Clara Modesto: entradas (atendimentos), saídas (despesas), pacientes, despesas fixas e demonstrativo mensal com a divisão 40% profissional / 60% caixa.

Criado por Alex Ferreira de Souza.

- Tela: GitHub Pages (este repositório)
  - `index.html`: telas e estilos
  - `app.js`: funcionamento do app
  - `sw.js` e `manifest.webmanifest`: permitem instalar o app na tela inicial do celular
- Dados e login: Supabase, projeto `oralis` (`config.js` aponta para ele)
- Estrutura do banco e regras de acesso: pasta `supabase/`

Níveis de acesso: Administrador, Dentista, Operador e Consulta. Quem se cadastra só vê algo depois que o Administrador libera.
Os dados do consultório ficam só no Supabase, protegidos por login e pelas regras de acesso. Nenhum dado de paciente fica neste repositório.


## Agenda (15/12/2026)
- Tela **Agenda** com visão de dia e de semana, consultas, bloqueios (folga, feriado, curso) e situação de cada consulta.
- Lembrete por WhatsApp e, ao marcar como atendido, abre o lançamento da entrada já preenchido.
- Horários de atendimento em **Ajustes → Horários**; duração de cada procedimento em **Ajustes → Procedimentos**.
- Estrutura do banco: `supabase/04_agenda.sql`.
