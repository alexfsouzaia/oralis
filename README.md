# Oralis

Agenda e controle financeiro do Consultório Dra. Ana Clara Modesto: agenda, entradas (atendimentos), saídas (despesas), pacientes, despesas fixas, painel e demonstrativo mensal com a divisão 40% profissional / 60% caixa.

Created by A.F. de Souza.

## Ambientes

| Ambiente | Endereço | Arquivos |
|----------|----------|----------|
| **Produção** (uso do consultório) | https://alexfsouzaia.github.io/oralis/ | raiz do repositório |
| **Homologação** (teste antes de liberar) | https://alexfsouzaia.github.io/oralis/previa/ | pasta `previa/` |

Como funciona:
1. Toda mudança é publicada primeiro na **Homologação**.
2. Depois de conferida e aprovada, os mesmos arquivos são copiados para a **Produção**.

Os dois ambientes usam **o mesmo banco de dados e o mesmo login** (Supabase, projeto `oralis`). O que for lançado ou alterado na Homologação vale de verdade.
A Homologação não instala o app no celular nem mexe na versão de Produção guardada nos aparelhos.

## Onde as coisas ficam

- Tela: GitHub Pages (este repositório)
  - `index.html`: telas e estilos
  - `app.js`: funcionamento do app
  - `sw.js` e `manifest.webmanifest`: permitem instalar o app na tela inicial do celular e atualizar a versão sozinho
  - `icone.png`, `marca.png`, `favicon.png`, `icon-*.png`, `apple-touch-icon.png`: ícone do app
- Dados e login: Supabase, projeto `oralis` (`config.js` aponta para ele)
- Estrutura do banco e regras de acesso: pasta `supabase/`

Níveis de acesso: Administrador, Dentista, Operador e Consulta. Quem se cadastra só vê algo depois que o Administrador libera.
Os dados do consultório ficam só no Supabase, protegidos por login e pelas regras de acesso. Nenhum dado de paciente fica neste repositório.

## Telas (versão 3, 18/12/2026)

- **Início:** a agenda (dia, semana e mês), com calendário, feriados (nacionais, pontos facultativos e de Morrinhos), consultas com vários procedimentos, atendimento (Particular, Convênio, Cortesia, Social), bloqueios e situações. Ao marcar como atendido, abre o lançamento do pagamento: uma entrada por procedimento, com desconto em % no Particular (limite em Ajustes).
- **Painel:** números do mês, gráfico de 12 meses, divisão 40/60, saídas por categoria, recebimentos por forma, últimos lançamentos e caixa acumulado.
- **Entradas e Saídas:** cards de resumo, gráficos, filtros rápidos, lista agrupada por dia ou tabela, e Excel.
- **Demonstrativo:** resumo do ano, gráficos e os 12 meses em cartões ou tabela, e Excel do ano.
- **Ajustes:** em 4 grupos (Agenda, Financeiro, Equipe e acessos, Sistema). Inclui feriados, convênios, preço de cada procedimento por convênio, desconto máximo e permissões individuais por pessoa (só o dono).
- WhatsApp e envio de mensagens não fazem parte do app por enquanto.
