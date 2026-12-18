/* Oralis — agenda e controle financeiro do consultório da Dra. Ana Clara Modesto
   Created by A.F. de Souza. */
'use strict';
const C = window.ORALIS_CONFIG;
const VERSAO_APP = '18/12/2026 v3';
let db, eu = null, nivel = null;
const S = { cfg: {}, procs: [], cats: [], formas: [], pacs: [], view: 'inicio', mes: mesAtual(), ano: new Date().getFullYear(), busca: '', aba: 'procedimentos' };

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R = v => nf.format(Number(v || 0));
const N = v => Number(v || 0);
function hoje() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
function mesAtual() { return hoje().slice(0, 7); }
const dBR = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
const dCurto = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesNome = ym => MESES[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
const mesCurto = ym => MESES[+ym.slice(5, 7) - 1].slice(0, 3);
function somaMes(ym, n) { let [y, m] = ym.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + String(m).padStart(2, '0'); }
const fimMes = ym => somaMes(ym, 1) + '-01';
function parseValor(s) {
  s = String(s ?? '').replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Math.round(parseFloat(s) * 100) / 100;
}
const fmtValorInput = v => v == null || v === '' ? '' : Number(v).toFixed(2).replace('.', ',');
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; clearTimeout(toast.h); toast.h = setTimeout(() => t.className = 'hide', err ? 5000 : 2600); }
function erro(e) { console.error(e); let m = e?.message || String(e); if (/row-level security|42501|permission/i.test(m)) m = 'Você não tem permissão para fazer isso.'; if (/foreign key|23503/i.test(m)) m = 'Não é possível excluir: há registros ligados a este item (por exemplo, consultas na agenda).'; if (/Failed to fetch|NetworkError/i.test(m)) m = 'Sem conexão com a internet. Tente de novo.'; toast(m, true); }
const NIVEIS = { admin: 'Administrador', gerente: 'Dentista', operador: 'Operador', consulta: 'Consulta' };
// Permissões: padrão de cada nível + exceções individuais que o dono marca em "O que cada nível pode"
const PERM_PADRAO = {
  agenda_ver: ['admin', 'gerente', 'operador', 'consulta'], agenda_marcar: ['admin', 'gerente', 'operador'], agenda_excluir: ['admin', 'gerente'],
  lancar: ['admin', 'gerente', 'operador'], alterar: ['admin', 'gerente'], financeiro: ['admin', 'gerente', 'consulta'],
  cadastros: ['admin', 'gerente'], historico: ['admin', 'gerente'], config: ['admin']
};
const PERM_ITENS = [
  ['agenda_ver', 'Ver a agenda'], ['agenda_marcar', 'Marcar, remarcar e mudar a situação das consultas'], ['agenda_excluir', 'Excluir consultas e bloqueios'],
  ['lancar', 'Lançar entradas, saídas e pacientes'], ['alterar', 'Alterar ou excluir lançamentos e fichas de pacientes'], ['financeiro', 'Ver Painel e Demonstrativo'],
  ['cadastros', 'Mudar horários, cores, feriados e cadastros (procedimentos, convênios, categorias…)'], ['historico', 'Ver o Histórico'], ['config', 'Liberar pessoas e mudar configurações']
];
function permDe(pf, k) { if (!pf) return false; if (pf.dono) return true; if (!pf.nivel) return false; const x = (pf.permissoes || {})[k]; return typeof x === 'boolean' ? x : (PERM_PADRAO[k] || []).includes(pf.nivel); }
const tem = k => permDe(eu?.perfil, k);
const pode = {
  ver: () => !!nivel, agenda: () => tem('agenda_ver'), marcar: () => tem('agenda_marcar'), excluirAg: () => tem('agenda_excluir'),
  lancar: () => tem('lancar'), alterar: () => tem('alterar'), financeiro: () => tem('financeiro'), cadastros: () => tem('cadastros'),
  historico: () => tem('historico'), admin: () => tem('config')
};
const pct = () => N(S.cfg.pct_profissional ?? 40);

/* ---------- atendimento e convênios ---------- */
const ATEND = { particular: 'Particular', convenio: 'Convênio', cortesia: 'Cortesia', social: 'Social' };
const convNome = id => (S.convs || []).find(c => c.id === id)?.nome || 'Convênio';
const atendTxt = (at, conv) => !at ? '' : at === 'convenio' ? convNome(conv) : ATEND[at];
const semFinanceiro = at => at === 'cortesia' || at === 'social';
const descMax = () => N(S.cfg.desconto_max ?? 20);
const aplicaDesc = (v, d) => Math.round(N(v) * (1 - N(d) / 100) * 100) / 100;
const listaProcs = a => a?.procedimentos?.length ? a.procedimentos : a?.procedimento ? [a.procedimento] : [];
// valor do procedimento no atendimento escolhido: Particular = valor padrão; convênio = preço da tabela
function precoProc(nomeProc, at, conv) {
  const p = S.procs.find(x => norm(x.nome) === norm(nomeProc || '')); if (!p) return null;
  if (at === 'convenio') { const pr = (S.precos || []).find(x => x.procedimento === p.id && x.convenio === conv); return pr ? N(pr.valor) : null; }
  if (semFinanceiro(at)) return null;
  return p.valor_padrao ?? null;
}
// campos "Atendimento" + "Convênio" (consulta: com Cortesia e Social; entrada: só Particular e Convênio)
function camposAtend(pref, at, conv, dis, comGratis) {
  const lista = Object.entries(ATEND).filter(([k]) => comGratis || !semFinanceiro(k));
  const convs = (S.convs || []).filter(c => c.ativo || c.id === conv);
  return `<div class="grid g2"><label class="f">Atendimento<select id="${pref}At" ${dis}><option value="">Escolha…</option>${lista.map(([k, n]) => `<option value="${k}" ${k === at ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f" id="${pref}ConvL" style="${at === 'convenio' ? '' : 'display:none'}">Convênio<select id="${pref}Conv" ${dis}>${convs.length === 1 ? '' : '<option value="">Escolha…</option>'}${convs.map(c => `<option value="${c.id}" ${c.id === conv ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label></div>`;
}
function ligarAtend(pref, aoMudar) {
  const at = $('#' + pref + 'At'); if (!at) return;
  at.onchange = () => { $('#' + pref + 'ConvL').style.display = at.value === 'convenio' ? '' : 'none'; aoMudar && aoMudar(); };
  $('#' + pref + 'Conv').onchange = () => aoMudar && aoMudar();
}
const lerAtend = pref => { const at = $('#' + pref + 'At')?.value || null; return { atendimento: at, convenio: at === 'convenio' ? ($('#' + pref + 'Conv').value || null) : null }; };

/* ---------- feriados ---------- */
const FER_NAC = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência do Brasil'], ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Dia Nacional de Zumbi e da Consciência Negra'], ['12-25', 'Natal']];
const FER_TIPO = { nacional: 'Nacional', facultativo: 'Ponto facultativo', estadual: 'Estadual', municipal: 'Municipal', outro: 'Outro' };
let FER_CACHE = {};
function pascoa(y) { // cálculo de Meeus/Jones/Butcher
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return y + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
}
// todos os feriados do ano, inclusive os ocultos (marcados com oculto: true)
function feriadosAnoTodos(y) {
  const p = pascoa(y), L = FER_NAC.map(([md, nome]) => ({ data: y + '-' + md, nome, tipo: 'nacional' }));
  L.push({ data: somaDias(p, -2), nome: 'Sexta-feira Santa', tipo: 'nacional' });
  if (S.cfg.feriados_facultativos !== false) L.push({ data: somaDias(p, -48), nome: 'Carnaval', tipo: 'facultativo' }, { data: somaDias(p, -47), nome: 'Carnaval', tipo: 'facultativo' }, { data: somaDias(p, -46), nome: 'Quarta-feira de Cinzas', tipo: 'facultativo' }, { data: somaDias(p, 60), nome: 'Corpus Christi', tipo: 'facultativo' });
  (S.feriados || []).filter(f => f.ativo && (f.ano ? f.ano === y : !(f.pula_anos || []).includes(y))).forEach(f => {
    const iso = y + '-' + String(f.mes).padStart(2, '0') + '-' + String(f.dia).padStart(2, '0');
    if (dataDe(iso).getDate() === f.dia) L.push({ data: iso, nome: f.nome, tipo: f.tipo, id: f.id, local: true });
  });
  const ocultos = S.cfg.feriados_ocultos || [];
  L.forEach(f => f.oculto = !f.local && ocultos.includes(f.data + '|' + f.nome));
  return L.sort((a, b) => a.data.localeCompare(b.data));
}
function feriadosDo(iso) {
  const y = +iso.slice(0, 4);
  if (!FER_CACHE[y]) { FER_CACHE[y] = {}; feriadosAnoTodos(y).filter(f => !f.oculto).forEach(f => (FER_CACHE[y][f.data] = FER_CACHE[y][f.data] || []).push(f)); }
  return FER_CACHE[y][iso] || [];
}
const feriadoTxt = iso => feriadosDo(iso).map(f => f.nome + (f.tipo === 'facultativo' ? ' (ponto facultativo)' : '')).join(' · ');

/* ---------- ícones ---------- */
const I = {
  inicio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  entradas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  saidas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  pacientes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/></svg>',
  demo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  agenda: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 14h3M7.5 17.5h3M13.5 14h3"/></svg>',
  relogio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  mais: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  xls: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 13l4 5M13 13l-4 5"/></svg>',
  painel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="9" rx="2"/><rect x="13.5" y="3" width="7.5" height="5" rx="2"/><rect x="13.5" y="11" width="7.5" height="10" rx="2"/><rect x="3" y="15" width="7.5" height="6" rx="2"/></svg>',
  cofre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-4a2 2 0 0 0 0 4h4v4a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5"/></svg>',
  lista: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M13 6v2M13 16v2M13 11v2"/></svg>',
  etiqueta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  chave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/></svg>',
  sair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'
};

/* ---------- início ---------- */
document.addEventListener('DOMContentLoaded', iniciar);

async function iniciar() {
  ['#versaoApp', '#versaoLogin'].forEach(s => { const e = $(s); if (e) e.textContent = 'Versão ' + VERSAO_APP; });
  // a prévia (pasta /previa/) não instala o app nem mexe na versão oficial guardada no aparelho
  if ('serviceWorker' in navigator && !/\/previa\//.test(location.pathname)) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // quando sair versão nova do app, recarrega uma vez sozinho para usá-la
    let recarregou = false; const tinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou || !tinha) return; recarregou = true; location.reload(); });
  }
  db = window.supabase.createClient(C.url, C.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  $('#euCard').onclick = e => { e.stopPropagation(); menuEu($('#euCard')); };
  ligarDicas();
  const t0 = Date.now();
  const { data } = await db.auth.getSession();
  if (data.session) await entrou(data.session.user); else telaLogin('entrar');
  setTimeout(() => { const sp = $('#splash'); if (sp) { sp.classList.add('sai'); setTimeout(() => sp.remove(), 500); } }, Math.max(0, 1300 - (Date.now() - t0)));
  db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT') telaLogin('entrar'); });
}

/* ---------- login ---------- */
function telaLogin(modo, msg) {
  $('#app').classList.add('hide'); $('#auth').classList.remove('hide');
  const criar = modo === 'criar';
  $('#authBox').innerHTML = `
    <div class="seg" style="margin-bottom:16px"><button data-m="entrar" class="${!criar ? 'on' : ''}">Entrar</button><button data-m="criar" class="${criar ? 'on' : ''}">Criar cadastro</button></div>
    <form id="fAuth" class="grid">
      ${criar ? '<label class="f">Seu nome<input name="nome" required autocomplete="name"></label>' : ''}
      <label class="f">E-mail<input name="email" type="email" required autocomplete="email"></label>
      <label class="f">Senha<input name="senha" type="password" required minlength="6" autocomplete="${criar ? 'new-password' : 'current-password'}">${criar ? '<span class="h">Pelo menos 6 caracteres.</span>' : ''}</label>
      ${msg ? `<div class="note ${msg.err ? 'warn' : ''}">${esc(msg.t)}</div>` : ''}
      <button class="btn pri" type="submit">${criar ? 'Criar cadastro' : 'Entrar'}</button>
      ${criar ? '<div class="note">Depois do cadastro, o Administrador precisa liberar o seu acesso.</div>' : ''}
    </form>`;
  $('#authBox').querySelectorAll('.seg button').forEach(b => b.onclick = () => telaLogin(b.dataset.m));
  $('#fAuth').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, bt = f.querySelector('button[type=submit]'); bt.disabled = true;
    const email = f.email.value.trim().toLowerCase(), senha = f.senha.value;
    try {
      if (criar) {
        const { data, error } = await db.auth.signUp({ email, password: senha, options: { data: { nome: f.nome.value.trim() } } });
        if (error && !/sending|email/i.test(error.message)) throw error;
        if (data?.session) return entrou(data.session.user);
      }
      const { data, error } = await db.auth.signInWithPassword({ email, password: senha });
      if (error) throw error;
      await entrou(data.user);
    } catch (err) {
      let t = err.message || String(err);
      if (/Invalid login/i.test(t)) t = 'E-mail ou senha incorretos.';
      if (/already registered|already exists/i.test(t)) t = 'Este e-mail já tem cadastro. Use "Entrar".';
      if (/Password should/i.test(t)) t = 'A senha precisa ter pelo menos 6 caracteres.';
      telaLogin(modo, { t, err: true });
    } finally { bt.disabled = false; }
  };
}
async function sair() { await db.auth.signOut(); eu = null; nivel = null; telaLogin('entrar'); }
async function trocarSenha() {
  abrirModal('Trocar senha', `<label class="f">Nova senha<input id="ns" type="password" minlength="6" autocomplete="new-password"></label>`,
    [{ t: 'Salvar', c: 'pri', f: async () => { const v = $('#ns').value; if (v.length < 6) return toast('Use pelo menos 6 caracteres.', true); const { error } = await db.auth.updateUser({ password: v }); if (error) return erro(error); fecharModal(); toast('Senha alterada.'); } }]);
}

async function entrou(user) {
  eu = user;
  let pf = null;
  for (let i = 0; i < 4 && !pf; i++) { const { data } = await db.from('perfis').select('*').eq('id', user.id).maybeSingle(); pf = data; if (!pf) await new Promise(r => setTimeout(r, 600)); }
  eu.perfil = pf || { nome: user.email };
  nivel = pf ? (pf.dono ? 'admin' : pf.nivel) : null;
  if (!nivel) {
    $('#app').classList.add('hide'); $('#auth').classList.remove('hide');
    $('#authBox').innerHTML = `<div class="grid" style="text-align:center"><h3>Cadastro recebido</h3><p class="note" style="font-size:14px">Olá, ${esc(eu.perfil.nome)}. O Administrador precisa liberar o seu acesso. Assim que ele liberar, toque em "Atualizar".</p><button class="btn pri" id="bAt">Atualizar</button><button class="btn ghost" id="bSa">Sair</button></div>`;
    $('#bAt').onclick = () => entrou(eu); $('#bSa').onclick = sair; return;
  }
  $('#auth').classList.add('hide'); $('#app').classList.remove('hide');
  mostrarEu();
  await carregarBase();
  montarNav();
  ouvirMudancas();
  ir(telas()[0][0]);
  if (pode.admin()) db.from('perfis').select('id', { count: 'exact', head: true }).is('nivel', null).eq('dono', false).then(({ count }) => { S.abaPend = count || 0; if (count) toast(`${count} ${count === 1 ? 'pessoa aguardando' : 'pessoas aguardando'} liberação em Ajustes → Pessoas e acessos.`); });
}

async function carregarBase() {
  const [cfg, procs, cats, formas, pacs, convs, precos, fers] = await Promise.all([
    db.from('config').select('*'), db.from('procedimentos').select('*').order('nome'),
    db.from('categorias').select('*').order('nome'), db.from('formas_pagamento').select('*').order('ordem'),
    carregarPacientes(true), db.from('convenios').select('*').order('ordem').order('nome'),
    db.from('procedimento_precos').select('*'), db.from('feriados').select('*').order('mes').order('dia')
  ]);
  S.cfg = Object.fromEntries((cfg.data || []).map(r => [r.chave, r.valor]));
  S.procs = procs.data || []; S.cats = cats.data || []; S.formas = formas.data || [];
  S.convs = convs.data || []; S.precos = precos.data || []; S.feriados = fers.data || []; FER_CACHE = {};
  carregarHorarios().catch(() => {});
  const nome = S.cfg.consultorio || 'Consultório';
}
async function carregarPacientes(silencioso) {
  let all = [], from = 0;
  while (true) { const { data, error } = await db.from('pacientes').select('id,nome,ativo').order('nome').range(from, from + 999); if (error) { if (!silencioso) erro(error); break; } all = all.concat(data); if (data.length < 1000) break; from += 1000; }
  S.pacs = all; return all;
}

/* ---------- navegação ---------- */
function telas() {
  const t = pode.agenda() ? [['inicio', 'Início']] : [];
  if (pode.financeiro()) t.push(['painel', 'Painel']);
  t.push(['entradas', 'Entradas'], ['saidas', 'Saídas']);
  if (pode.financeiro()) t.push(['demo', 'Demonstrativo']);
  t.push(['pacientes', 'Pacientes'], ['ajustes', (pode.cadastros() || pode.admin()) ? 'Ajustes' : 'Mais']);
  return t;
}
const ICONE_NAV = { inicio: 'agenda', painel: 'painel' };
function montarNav() {
  const html = telas().map(([k, n]) => `<button class="nav" data-v="${k}">${I[ICONE_NAV[k] || k]}<span>${n}</span></button>`).join('');
  $('#navSide').innerHTML = html; $('#bottom').innerHTML = html;
  document.querySelectorAll('.nav').forEach(b => b.onclick = () => ir(b.dataset.v));
}
function ir(v) {
  S.view = v; S.busca = '';
  document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  window.scrollTo(0, 0);
  render();
}
function render() {
  DICAS = []; $('#dica') && $('#dica').classList.add('hide');
  const f = { inicio: telaAgenda, painel: telaPainel, entradas: () => telaLancamentos('entradas'), saidas: () => telaLancamentos('saidas'), pacientes: telaPacientes, demo: telaDemo, ajustes: telaAjustes }[S.view];
  f && f().catch(erro);
}
function cabecalho(titulo, extra = '') {
  const nome = eu?.perfil?.nome || eu?.email || '';
  return `<div class="mobile-head"><img src="marca.png" alt=""><span class="mh-t"><b>Oralis</b><span class="dra mini" aria-label="Dra. Ana Clara Modesto"><span class="d">Dra.</span> <span class="a">Ana Clara</span> <span class="m">Modesto</span></span></span><span class="sp"></span><button type="button" class="tema" aria-label="Alternar modo claro e escuro" title="Modo claro / escuro" onclick="alternarTema()"><svg class="sol" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg><svg class="lua" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></button><button type="button" class="eu-btn" onclick="event.stopPropagation();menuEu(this)" aria-label="Minha conta">${avatar(nome, nivel, 'sm')}</button></div>
  <div class="top"><h1>${titulo}</h1>${extra}</div>`;
}
const seletorMes = () => `<div class="mes"><button data-mm="-1" aria-label="Mês anterior">‹</button><b>${mesNome(S.mes)}</b><button data-mm="1" aria-label="Próximo mês">›</button></div>`;
function ligarMes() { document.querySelectorAll('[data-mm]').forEach(b => b.onclick = () => { S.mes = somaMes(S.mes, +b.dataset.mm); render(); }); }

let ouvindo;
function ouvirMudancas() {
  if (ouvindo) return;
  let t;
  ouvindo = db.channel('mudancas')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'entradas' }, () => { clearTimeout(t); t = setTimeout(() => { if (!$('#modal').classList.contains('hide')) return; render(); }, 700); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'saidas' }, () => { clearTimeout(t); t = setTimeout(() => { if (!$('#modal').classList.contains('hide')) return; render(); }, 700); })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'perfis', filter: `id=eq.${eu.id}` }, async () => {
      const { data } = await db.from('perfis').select('*').eq('id', eu.id).maybeSingle(); if (!data) return;
      eu.perfil = data; nivel = data.dono ? 'admin' : data.nivel; if (!nivel) return location.reload();
      mostrarEu(); montarNav(); if (!telas().some(t => t[0] === S.view)) S.view = telas()[0][0];
      document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
      if ($('#modal').classList.contains('hide')) render(); toast('Suas permissões foram atualizadas.'); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => { clearTimeout(t); t = setTimeout(() => { if (!$('#modal').classList.contains('hide') || S.view !== 'inicio') return; render(); }, 700); })
    .subscribe();
}

/* ---------- resumo / cálculo ---------- */
async function resumo() {
  const { data, error } = await db.from('resumo_mensal').select('*').order('mes');
  if (error) throw error;
  const si = S.cfg.saldo_inicial || null;
  let acum = null;
  return data.map(r => {
    const ym = r.mes.slice(0, 7), bruto = N(r.entradas) - N(r.saidas);
    const prof = bruto * pct() / 100, caixa = bruto - prof;
    if (si && ym === si.mes) acum = N(si.valor);
    if (acum !== null && si && ym >= si.mes) acum += caixa;
    return { ym, ent: N(r.entradas), sai: N(r.saidas), bruto, prof, caixa, acum: si && ym >= si.mes ? acum : null, qe: r.qtd_entradas, qs: r.qtd_saidas };
  });
}

/* ---------- gráficos (SVG feitos à mão) e dicas ao passar o mouse ---------- */
let DICAS = [];
const dica = html => { DICAS.push(html); return `data-dica="${DICAS.length - 1}"`; };
function ligarDicas() {
  const d = $('#dica');
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('[data-dica]');
    if (!el || DICAS[+el.dataset.dica] == null) { d.classList.add('hide'); return; }
    d.innerHTML = DICAS[+el.dataset.dica]; d.classList.remove('hide');
    const w = d.offsetWidth, h = d.offsetHeight;
    let x = e.clientX + 14, y = e.clientY - h - 12;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y < 8) y = e.clientY + 18;
    d.style.left = x + 'px'; d.style.top = y + 'px';
  }, { passive: true });
  document.addEventListener('scroll', () => d.classList.add('hide'), { passive: true, capture: true });
}
const compacto = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(1).replace('.', ',') + ' mi' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace('.', ',').replace(',0', '') + ' mil' : s + Math.round(a); };
function escala(min, max) {
  if (max <= min) max = min + 1;
  const amp = max - min, p = Math.pow(10, Math.floor(Math.log10(amp)));
  const passo = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => amp / x <= 4) || 10 * p;
  const lo = Math.floor(min / passo) * passo, hi = Math.ceil(max / passo) * passo, ticks = [];
  for (let t = lo; t <= hi + passo / 1e6; t += passo) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks };
}
const dt = (cor, nome, v) => `<i style="background:${cor}"></i>${esc(nome)} <b>${R(v)}</b>`;
// barras agrupadas: séries lado a lado em cada rótulo
function barras({ rotulos, series, atual = -1, alt = 230, titulos, clique, W = 720 }) {
  if (innerWidth < 700) { W = Math.min(W, 400); alt = Math.min(alt, 230); }
  const H = alt, mE = 46, mB = 26, mT = 8, n = rotulos.length;
  const max = Math.max(0, ...series.flatMap(s => s.valores)); const { hi, ticks } = escala(0, max || 1);
  const y = v => mT + (H - mT - mB) * (1 - v / hi), larg = (W - mE) / n, k = series.length;
  const bw = Math.max(3, Math.min(26, (larg * .72 - (k - 1) * 2) / k));
  let g = ticks.map(t => `<line class="gl" x1="${mE}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${mE - 8}" y="${y(t) + 4}" text-anchor="end">${compacto(t)}</text>`).join('');
  const passoRot = n > 16 ? Math.ceil(n / 12) : 1;
  rotulos.forEach((r, i) => {
    const cx = mE + larg * i + larg / 2, x0 = cx - (k * bw + (k - 1) * 2) / 2;
    series.forEach((s, j) => {
      const v = s.valores[i] || 0, yy = y(v), h = Math.max(0, H - mB - yy), x = x0 + j * (bw + 2), rr = Math.min(4, bw / 2, h);
      if (h > 0) g += `<path d="M${x},${H - mB}V${yy + rr}q0,-${rr} ${rr},-${rr}h${bw - 2 * rr}q${rr},0 ${rr},${rr}V${H - mB}z" fill="${s.cor}" opacity="${atual < 0 || i === atual ? 1 : .55}"/>`;
    });
    if (i % passoRot === 0 || i === atual) g += `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="${i === atual ? 'cur' : ''}">${esc(r)}</text>`;
    g += `<rect class="hit" x="${mE + larg * i}" y="${mT}" width="${larg}" height="${H - mT - mB}" rx="6" ${clique ? `data-bi="${i}"` : ''} ${dica(`<b>${esc(titulos ? titulos[i] : r)}</b><br>` + series.map(s => dt(s.cor, s.nome, s.valores[i] || 0)).join('<br>'))}/>`;
  });
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
}
// linha com área (uma série); a área parte do zero
function linha({ rotulos, valores, cor, nome, atual = -1, alt = 200, titulos, W = 720 }) {
  if (innerWidth < 700) { W = Math.min(W, 400); alt = Math.min(alt, 230); }
  const H = alt, mE = 52, mB = 26, mT = 10, n = rotulos.length;
  const vs = valores.filter(v => v != null); if (!vs.length) return '<div class="note">Sem dados.</div>';
  const { lo, hi, ticks } = escala(Math.min(0, ...vs), Math.max(...vs));
  const x = i => mE + (W - mE - 10) * (n === 1 ? .5 : i / (n - 1)), y = v => mT + (H - mT - mB) * (1 - (v - lo) / (hi - lo));
  const pts = valores.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean);
  const id = 'g' + Math.random().toString(36).slice(2, 7);
  let g = `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".32"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs>`;
  g += ticks.map(t => `<line class="gl" x1="${mE}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${mE - 8}" y="${y(t) + 4}" text-anchor="end">${compacto(t)}</text>`).join('');
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  g += `<path d="${d}L${pts[pts.length - 1][0]},${y(Math.max(lo, 0))}L${pts[0][0]},${y(Math.max(lo, 0))}z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const passoRot = n > 16 ? Math.ceil(n / 12) : 1;
  valores.forEach((v, i) => {
    if (i % passoRot === 0 || i === atual) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="${i === atual ? 'cur' : ''}">${esc(rotulos[i])}</text>`;
    if (v == null) return;
    if (i === atual || i === n - 1) g += `<circle cx="${x(i)}" cy="${y(v)}" r="4.5" fill="${cor}" stroke="var(--card)" stroke-width="2"/>`;
    const w = (W - mE - 10) / Math.max(1, n - 1);
    g += `<rect class="hit" x="${x(i) - w / 2}" y="${mT}" width="${w}" height="${H - mT - mB}" ${dica(`<b>${esc(titulos ? titulos[i] : rotulos[i])}</b><br>${dt(cor, nome, v)}`)}/>`;
  });
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
}
// minigráfico dos cartões
function sparkline(valores, cor) {
  const vs = valores.map(v => v || 0); if (vs.length < 2) return '';
  const W = 200, H = 38, mn = Math.min(0, ...vs), mx = Math.max(...vs, mn + 1);
  const p = vs.map((v, i) => [i * W / (vs.length - 1), 3 + (H - 6) * (1 - (v - mn) / (mx - mn))]);
  const d = p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(''), id = 's' + Math.random().toString(36).slice(2, 7);
  return `<svg class="sp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".35"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${W},${H}L0,${H}z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${cor}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
// rosca com legenda; até 6 fatias, o resto vira "Outros"
const CORES_K = ['var(--k1)', 'var(--k2)', 'var(--k3)', 'var(--k4)', 'var(--k5)', 'var(--k6)'];
function agrupar(itens, max = 6) {
  const o = [...itens].filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
  if (o.length <= max) return o;
  const resto = o.slice(max - 1); return [...o.slice(0, max - 1), { nome: `Outros (${resto.length})`, valor: resto.reduce((s, x) => s + x.valor, 0), outros: true }];
}
function rosca(itens, centro) {
  const lst = agrupar(itens), tot = lst.reduce((s, x) => s + x.valor, 0);
  if (!tot) return '<div class="note">Nada neste período.</div>';
  const r = 54, C = 2 * Math.PI * r; let acc = 0;
  const segs = lst.map((x, i) => {
    const cor = x.outros ? 'var(--k0)' : (x.cor || CORES_K[i]); x._cor = cor;
    const len = C * x.valor / tot, gap = lst.length > 1 ? Math.min(3, len * .4) : 0;
    const s = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${cor}" stroke-width="20" stroke-dasharray="${Math.max(.01, len - gap)} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)" style="cursor:pointer" ${dica(dt(cor, x.nome, x.valor) + ` · ${(x.valor / tot * 100).toFixed(1).replace('.', ',')}%`)}/>`;
    acc += len; return s;
  }).join('');
  return `<div class="rosca"><svg viewBox="0 0 140 140" class="ch">${segs}<text x="70" y="64" text-anchor="middle" style="font-size:10px">${esc(centro || 'Total')}</text><text x="70" y="82" text-anchor="middle" class="ct"><tspan style="font-size:14px;font-weight:700;fill:var(--ink)">${compacto(tot)}</tspan></text></svg>
    <div class="lgl">${lst.map(x => `<div class="r"><i style="background:${x._cor}"></i><span title="${esc(x.nome)}">${esc(x.nome)}</span><b>${R(x.valor)}</b><em>${Math.round(x.valor / tot * 100)}%</em></div>`).join('')}</div></div>`;
}
function barrasH(itens, cor, sufixo) {
  const lst = [...itens].sort((a, b) => b.valor - a.valor).slice(0, 7), mx = lst[0]?.valor || 1;
  if (!lst.length) return '<div class="note">Nada neste período.</div>';
  return `<div class="barh">${lst.map(x => `<div class="r" ${dica(`<b>${esc(x.nome)}</b><br>${R(x.valor)}${x.qtd ? ` · ${x.qtd} ${x.qtd === 1 ? 'vez' : 'vezes'}` : ''}`)}><span>${esc(x.nome)}</span><span class="b"><i style="width:${x.valor / mx * 100}%;--c:${cor}"></i></span><b>${R(x.valor)}</b></div>`).join('')}</div>`;
}
const somarPor = (rows, f) => { const m = {}; rows.forEach(r => { const k = f(r) || '—'; m[k] = m[k] || { nome: k, valor: 0, qtd: 0 }; m[k].valor += N(r.valor); m[k].qtd++; }); return Object.values(m); };
const variacao = (a, b, inverso) => { if (!b) return ''; const p = (a - b) / Math.abs(b) * 100, bom = inverso ? p <= 0 : p >= 0; return `<b class="${bom ? 'up' : 'dn'}">${p >= 0 ? '↑' : '↓'} ${Math.abs(p).toFixed(0)}%</b>`; };
const vsAnt = (a, b, inv, l) => { const v = variacao(a, b, inv); return v ? `${v} vs ${l} · ` : ''; };
function kpi({ titulo, valor, icone, cor, det = '', spark, cls = '' }) {
  return `<div class="card kc ${cls}"><div class="kh"><span>${titulo}</span><span class="ib" style="--c:${cor}">${icone}</span></div><div class="v">${valor}</div><div class="d">${det}</div>${spark ? sparkline(spark, cor) : ''}</div>`;
}

/* ---------- usuário logado ---------- */
const NIVEL_COR = { admin: 'var(--k1)', gerente: 'var(--k2)', operador: 'var(--k3)', consulta: 'var(--k4)' };
const iniciais = n => { const p = String(n || '?').trim().split(/\s+/).filter(x => !/^(de|da|do|dos|das|e)$/i.test(x)); return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); };
const avatar = (nome, nv, cls = '') => `<span class="av ${cls}" style="--c:${NIVEL_COR[nv] || 'var(--k0)'}">${esc(iniciais(nome))}</span>`;
function mostrarEu() {
  const nome = eu.perfil.nome || eu.email;
  $('#meName').textContent = nome;
  $('#meLevel').textContent = NIVEIS[nivel];
  $('#euAv').outerHTML = `<span class="av" id="euAv" style="--c:${NIVEL_COR[nivel]}">${esc(iniciais(nome))}</span>`;
}
function menuEu(el) {
  const m = $('#euMenu');
  if (!m.classList.contains('hide')) { m.classList.add('hide'); return; }
  const nome = eu.perfil.nome || eu.email, claro = document.documentElement.dataset.theme === 'light';
  m.innerHTML = `<div class="eu-h">${avatar(nome, nivel, 'lg')}<div style="min-width:0"><b>${esc(nome)}</b><small>${esc(eu.email || '')}</small><span class="nivel-tag" style="--c:${NIVEL_COR[nivel]}">${NIVEIS[nivel]}${eu.perfil.dono ? ' · dono do sistema' : ''}</span></div></div>
    <button class="mi" data-mi="tema">${claro ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>Modo escuro' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>Modo claro'}</button>
    <button class="mi" data-mi="senha">${I.chave}Trocar senha</button>
    <button class="mi" data-mi="ajustes">${I.ajustes}${(pode.cadastros() || pode.admin()) ? 'Ajustes' : 'Mais opções'}</button>
    <button class="mi sair" data-mi="sair">${I.sair}Sair</button>
    <div class="credito" style="padding:8px 0 2px">Created by A.F. de Souza · versão ${VERSAO_APP}</div>`;
  m.classList.remove('hide');
  const r = el.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  let x = Math.min(innerWidth - w - 8, Math.max(8, r.left)), y = r.top - h - 8; if (y < 8) y = r.bottom + 8;
  if (r.top < 120) x = Math.max(8, r.right - w);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.querySelectorAll('[data-mi]').forEach(b => b.onclick = () => { m.classList.add('hide'); ({ tema: () => alternarTema(), senha: trocarSenha, ajustes: () => ir('ajustes'), sair }[b.dataset.mi])(); });
}
document.addEventListener('click', e => { const m = $('#euMenu'); if (m && !m.classList.contains('hide') && !e.target.closest('#euMenu,#euCard,.eu-btn')) m.classList.add('hide'); });

/* ---------- painel financeiro (no estilo do modelo) ---------- */
async function telaPainel() {
  const main = $('#main');
  main.innerHTML = cabecalho('Painel', seletorMes()) + '<div class="empty">Carregando…</div>';
  ligarMes();
  const ini = S.mes + '-01', fim = fimMes(S.mes);
  const [res, sai, ent] = await Promise.all([resumo(),
    db.from('saidas').select('data,categoria,credor,descricao,valor,forma').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false }),
    db.from('entradas').select('data,tipo,descricao,valor,forma,pessoa,criado_em,pacientes(nome)').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false })]);
  if (sai.error) throw sai.error; if (ent.error) throw ent.error;
  const vazio = { ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0, acum: null, qe: 0, qs: 0 };
  const r = res.find(x => x.ym === S.mes) || { ...vazio, ym: S.mes }, ant = res.find(x => x.ym === somaMes(S.mes, -1)) || vazio;
  const acumAte = ym => { const x = [...res].reverse().find(q => q.ym <= ym && q.acum !== null); return x ? x.acum : null; };
  const meses = []; for (let i = 11; i >= 0; i--) meses.push(somaMes(S.mes, -i));
  const d12 = meses.map(m => res.find(x => x.ym === m) || { ...vazio, ym: m });
  const acum = acumAte(S.mes), acumAnt = acumAte(somaMes(S.mes, -1));
  const ac12 = meses.map(m => acumAte(m));
  const mAnt = mesCurto(somaMes(S.mes, -1));
  const ultimos = [...(ent.data || []).map(e => ({ e: 1, data: e.data, nome: e.pacientes?.nome || e.pessoa || e.tipo, sub: e.descricao || e.tipo, valor: e.valor, forma: e.forma })),
    ...(sai.data || []).map(s => ({ e: 0, data: s.data, nome: s.credor || s.descricao || s.categoria, sub: s.categoria, valor: s.valor, forma: s.forma }))].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 6);
  const procs = somarPor((ent.data || []).filter(e => e.tipo === 'Odontológico'), e => e.descricao);
  const tot = Math.abs(r.prof) + Math.abs(r.caixa) || 1;
  main.innerHTML = cabecalho('Painel', seletorMes() + (pode.lancar() ? `<button class="btn pri" id="nE">${I.mais}Entrada</button><button class="btn acc" id="nS">${I.mais}Saída</button>` : '')) + `
  <div class="dash kp">
    <div class="c3">${kpi({ titulo: 'Entradas do mês', valor: R(r.ent), icone: I.entradas, cor: 'var(--s-ent)', det: `${vsAnt(r.ent, ant.ent, 0, mAnt)}${r.qe} lançamentos`, spark: d12.map(x => x.ent) })}</div>
    <div class="c3">${kpi({ titulo: 'Saídas do mês', valor: R(r.sai), icone: I.saidas, cor: 'var(--s-sai)', det: `${vsAnt(r.sai, ant.sai, 1, mAnt)}${r.qs} lançamentos`, spark: d12.map(x => x.sai) })}</div>
    <div class="c3">${kpi({ titulo: 'Valor bruto', valor: `<span class="${r.bruto < 0 ? 'neg' : ''}">${R(r.bruto)}</span>`, icone: I.demo, cor: 'var(--s-cx)', det: `${vsAnt(r.bruto, ant.bruto, 0, mAnt)}entradas − saídas`, spark: d12.map(x => x.bruto) })}</div>
    <div class="c3">${kpi({ titulo: 'Caixa acumulado', valor: acum === null ? '—' : R(acum), icone: I.cofre, cor: 'var(--s-prof)', det: acum !== null && acumAnt !== null ? vsAnt(acum, acumAnt, 0, mAnt).replace(/ · $/, '') : (S.cfg.saldo_inicial ? '' : 'Defina o saldo inicial em Ajustes'), spark: ac12.map(x => x || 0), cls: 'dest' })}</div>
  </div>
  <div class="dash">
    <div class="card pad c8"><div class="cardh"><h3>Entradas e saídas · 12 meses</h3><div class="leg"><span><i style="background:var(--s-ent)"></i>Entradas</span><span><i style="background:var(--s-sai)"></i>Saídas</span></div></div>
      ${barras({ rotulos: meses.map(mesCurto), titulos: meses.map(mesNome), series: [{ nome: 'Entradas', cor: 'var(--s-ent)', valores: d12.map(x => x.ent) }, { nome: 'Saídas', cor: 'var(--s-sai)', valores: d12.map(x => x.sai) }], atual: 11, clique: 1 })}
      <div class="note" style="margin-top:6px">Toque num mês para ver o painel dele.</div></div>
    <div class="card pad c4"><div class="cardh"><h3>Divisão do resultado</h3><span class="sub">${mesNome(S.mes)}</span></div>
      <div style="font-size:13px;color:var(--muted)">Valor bruto</div><div style="font-size:28px;font-weight:700;font-variant-numeric:tabular-nums" class="${r.bruto < 0 ? 'neg' : ''}">${R(r.bruto)}</div>
      <div class="split-b" style="margin-top:14px" ${dica(dt('var(--s-prof)', `Profissional ${pct()}%`, r.prof) + '<br>' + dt('var(--s-cx)', `Caixa ${100 - pct()}%`, r.caixa))}><i style="width:${Math.abs(r.prof) / tot * 100}%;background:var(--s-prof)"></i><i style="width:${Math.abs(r.caixa) / tot * 100}%;background:var(--s-cx)"></i></div>
      <div class="split-l"><div><small><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--s-prof);margin-right:5px"></i>Retirada da Dra. · ${pct()}%</small><b>${R(r.prof)}</b></div><div class="dir"><small><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--s-cx);margin-right:5px"></i>Caixa do consultório · ${100 - pct()}%</small><b>${R(r.caixa)}</b></div></div>
      ${r.bruto < 0 ? '<div class="note warn" style="margin-top:10px">As saídas passaram das entradas neste mês.</div>' : ''}
      <div style="border-top:1px solid var(--line);margin-top:16px;padding-top:12px;display:grid;gap:8px;font-size:13.5px">
        <div style="display:flex;justify-content:space-between"><span style="color:var(--muted)">Entradas</span><b style="font-variant-numeric:tabular-nums">${R(r.ent)}</b></div>
        <div style="display:flex;justify-content:space-between"><span style="color:var(--muted)">Saídas</span><b style="font-variant-numeric:tabular-nums">− ${R(r.sai)}</b></div>
        <div style="display:flex;justify-content:space-between"><span style="color:var(--muted)">Ticket médio por entrada</span><b style="font-variant-numeric:tabular-nums">${r.qe ? R(r.ent / r.qe) : '—'}</b></div></div></div>
  </div>
  <div class="dash">
    <div class="card pad c4"><div class="cardh"><h3>Saídas por categoria</h3></div>${rosca(somarPor(sai.data || [], s => s.categoria), 'Saídas')}</div>
    <div class="card pad c4"><div class="cardh"><h3>Recebido por forma</h3></div>${rosca(somarPor(ent.data || [], e => e.forma || 'Não informada'), 'Entradas')}</div>
    <div class="card pad c4"><div class="cardh"><h3>Últimos lançamentos</h3><button class="btn sm ghost" id="verTudo">Ver entradas</button></div>
      ${ultimos.length ? ultimos.map(u => `<div class="tr"><span class="ib" style="--c:${u.e ? 'var(--s-ent)' : 'var(--s-sai)'}">${u.e ? I.entradas : I.saidas}</span><div style="min-width:0"><div class="t">${esc(u.nome)}</div><div class="s">${dCurto(u.data)} · ${esc(u.sub || '')}</div></div><div class="v">${u.e ? '+' : '−'} ${R(u.valor)}<small>${esc(u.forma || '')}</small></div></div>`).join('') : '<div class="note">Nenhum lançamento neste mês.</div>'}</div>
  </div>
  <div class="dash">
    <div class="card pad c6"><div class="cardh"><h3>Procedimentos do mês</h3><span class="sub">por valor recebido</span></div>${barrasH(procs, 'var(--s-ent)')}</div>
    <div class="card pad c6"><div class="cardh"><h3>Caixa acumulado · 12 meses</h3></div>${linha({ rotulos: meses.map(mesCurto), titulos: meses.map(mesNome), valores: ac12, cor: 'var(--s-cx)', nome: 'Caixa acumulado', atual: 11, W: 560, alt: 230 })}</div>
  </div>`;
  ligarMes();
  document.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { S.mes = meses[+b.dataset.bi]; render(); });
  $('#nE') && ($('#nE').onclick = () => formEntrada());
  $('#nS') && ($('#nS').onclick = () => formSaida());
  $('#verTudo').onclick = () => ir('entradas');
}

/* ---------- entradas e saídas ---------- */
const DSEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
async function telaLancamentos(tab) {
  const ent = tab === 'entradas', main = $('#main'), titulo = ent ? 'Entradas' : 'Saídas';
  const cor = ent ? 'var(--s-ent)' : 'var(--s-sai)';
  S.vis = S.vis || {}; S.fil = S.fil || { entradas: {}, saidas: {} };
  if (S.fil[tab]._mes !== S.mes) S.fil[tab] = { _mes: S.mes };
  const vis = S.vis[tab] || 'cards';
  main.innerHTML = cabecalho(titulo, seletorMes() + `<div class="seg mini"><button data-vis="cards" class="${vis === 'cards' ? 'on' : ''}">Visual</button><button data-vis="tabela" class="${vis === 'tabela' ? 'on' : ''}">Tabela</button></div><button class="btn sm" id="xls" title="Baixar Excel">${I.xls}Excel</button>` + (pode.lancar() ? `<button class="btn ${ent ? 'pri' : 'acc'}" id="novo">${I.mais}${ent ? 'Nova entrada' : 'Nova saída'}</button>` : '')) + '<div id="corpo"><div class="empty">Carregando…</div></div>';
  ligarMes();
  document.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { S.vis[tab] = b.dataset.vis; render(); });
  $('#novo') && ($('#novo').onclick = () => ent ? formEntrada() : formSaida());
  const ini = S.mes + '-01', fim = fimMes(S.mes);
  const q = ent ? db.from('entradas').select('*, pacientes(nome)').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false }).order('criado_em', { ascending: false })
    : db.from('saidas').select('*').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false }).order('criado_em', { ascending: false });
  const [{ data, error }, res] = await Promise.all([q, resumo().catch(() => [])]); if (error) throw error;
  const ant = res.find(x => x.ym === somaMes(S.mes, -1)), atualRes = res.find(x => x.ym === S.mes);
  $('#xls').onclick = () => exportarMes(tab, data);
  const atendDe = r => r.tipo !== 'Odontológico' ? r.tipo : r.atendimento ? atendTxt(r.atendimento, r.convenio) : 'Não informado';
  const grupos = ent ? [['tipo', 'Tipo', r => r.tipo], ['atend', 'Atendimento', atendDe], ['forma', 'Forma', r => r.forma || 'Não informada']] : [['categoria', 'Categoria', r => r.categoria], ['forma', 'Forma', r => r.forma || 'Não informada']];
  const nomeDe = r => ent ? (r.pacientes?.nome || r.pessoa || r.tipo) : (r.credor || r.descricao || r.categoria);
  const desenhar = () => {
    const F = S.fil[tab], b = norm(S.busca);
    const rows = data.filter(r => (!b || norm([r.pacientes?.nome, r.pessoa, r.descricao, r.forma, r.categoria, r.credor, r.tipo, r.obs].join(' ')).includes(b))
      && grupos.every(([k, , f]) => !F[k] || f(r) === F[k]) && (!F.dia || r.data === F.dia));
    const filtrado = rows.length !== data.length;
    const tot = rows.reduce((s, r) => s + N(r.valor), 0), n = rows.length;
    const diasMes = new Date(+S.mes.slice(0, 4), +S.mes.slice(5, 7), 0).getDate();
    const porDia = Array.from({ length: diasMes }, () => 0); rows.forEach(r => { if (r.data.slice(0, 7) === S.mes) porDia[+r.data.slice(8, 10) - 1] += N(r.valor); });
    const diaSel = F.dia && F.dia.slice(0, 7) === S.mes ? +F.dia.slice(8, 10) - 1 : -1;
    // cartões de resumo
    let k;
    if (ent) {
      const pacs = new Set(rows.filter(r => r.paciente).map(r => r.paciente)).size;
      const descTot = rows.reduce((t, r) => t + (r.desconto_pct > 0 ? N(r.valor_tabela) - N(r.valor) : 0), 0), nDesc = rows.filter(r => r.desconto_pct > 0).length;
      k = [kpi({ titulo: filtrado ? 'Total filtrado' : 'Total recebido', valor: R(tot), icone: I.entradas, cor, det: (!filtrado && ant ? vsAnt(tot, ant.ent, 0, mesCurto(somaMes(S.mes, -1))) : '') + mesNome(S.mes) }),
        kpi({ titulo: 'Lançamentos', valor: n, icone: I.lista, cor: 'var(--k1)', det: nDesc ? `<span style="color:var(--warn)">descontos: ${R(descTot)} em ${nDesc} ${nDesc === 1 ? 'lançamento' : 'lançamentos'}</span>` : `em ${new Set(rows.map(r => r.data)).size} dias com movimento` }),
        kpi({ titulo: 'Ticket médio', valor: n ? R(tot / n) : '—', icone: I.ticket, cor: 'var(--k2)', det: 'valor médio por lançamento' }),
        kpi({ titulo: 'Pacientes atendidos', valor: pacs, icone: I.pacientes, cor: 'var(--k5)', det: pacs ? `${R(tot / pacs)} por paciente` : '' })];
    } else {
      const cats = somarPor(rows, r => r.categoria).sort((a, b) => b.valor - a.valor), entM = atualRes?.ent || 0;
      k = [kpi({ titulo: filtrado ? 'Total filtrado' : 'Total pago', valor: R(tot), icone: I.saidas, cor, det: (!filtrado && ant ? vsAnt(tot, ant.sai, 1, mesCurto(somaMes(S.mes, -1))) : '') + mesNome(S.mes) }),
        kpi({ titulo: 'Lançamentos', valor: n, icone: I.lista, cor: 'var(--k1)', det: `em ${new Set(rows.map(r => r.data)).size} dias com pagamento` }),
        kpi({ titulo: 'Maior categoria', valor: cats[0] ? esc(cats[0].nome) : '—', icone: I.etiqueta, cor: 'var(--k2)', det: cats[0] ? `${R(cats[0].valor)} · ${Math.round(cats[0].valor / (tot || 1) * 100)}% das saídas` : '' }),
        kpi({ titulo: 'Peso sobre as entradas', valor: entM ? Math.round(tot / entM * 100) + '%' : '—', icone: I.demo, cor: 'var(--k5)', det: entM ? `entradas do mês: ${R(entM)}` : 'sem entradas no mês' })];
    }
    const chips = grupos.map(([k2, rot, f]) => { const vs = somarPor(data, f).sort((a, b) => b.qtd - a.qtd); return vs.length > 1 || F[k2] ? `<div class="chips"><span class="rot">${rot}</span>${vs.map(v => `<button class="chip ${F[k2] === v.nome ? 'on' : ''}" data-fk="${k2}" data-fv="${esc(v.nome)}">${esc(v.nome)} <em>${v.qtd}</em></button>`).join('')}</div>` : ''; }).join('<span class="sep"></span>');
    const limpar = filtrado && (Object.keys(F).some(x => x !== '_mes' && F[x]) || S.busca) ? `<button class="chip on" id="limpa" style="--c:var(--bad)">${F.dia ? 'Dia ' + dCurto(F.dia) + ' · ' : ''}Limpar filtros ${I.x.replace('<svg', '<svg class="x"')}</button>` : '';
    const graf = `<div class="dash">
      <div class="card pad ${ent ? 'c6' : 'c5'}"><div class="cardh"><h3>${ent ? 'Recebido' : 'Pago'} por dia</h3><span class="sub">toque num dia para filtrar</span></div>${barras({ rotulos: porDia.map((_, i) => String(i + 1)), titulos: porDia.map((_, i) => `${i + 1} de ${MESES[+S.mes.slice(5) - 1]} · ${DSEM[new Date(+S.mes.slice(0, 4), +S.mes.slice(5) - 1, i + 1).getDay()]}`), series: [{ nome: ent ? 'Recebido' : 'Pago', cor, valores: porDia }], atual: diaSel, alt: 250, clique: 1, W: 470 })}</div>
      <div class="card pad ${ent ? 'c6' : 'c4'}"><div class="cardh"><h3>${ent ? 'Por forma de pagamento' : 'Por categoria'}</h3></div>${rosca(somarPor(rows, ent ? r => r.forma || 'Não informada' : r => r.categoria), ent ? 'Recebido' : 'Pago')}</div>
      ${ent ? `</div><div class="dash"><div class="card pad c6"><div class="cardh"><h3>Por atendimento</h3><span class="sub">particular e convênios</span></div>${rosca(somarPor(rows, atendDe), 'Recebido')}</div>` : ''}
      <div class="card pad ${ent ? 'c6' : 'c3'}"><div class="cardh"><h3>${ent ? 'Por procedimento' : 'Principais credores'}</h3></div>${barrasH(somarPor(rows, ent ? r => r.descricao || r.tipo : r => r.credor || r.descricao || r.categoria), cor)}</div></div>`;
    let lista;
    if (!rows.length) lista = `<div class="card"><div class="empty">Nenhum${ent ? 'a entrada' : 'a saída'} em ${mesNome(S.mes)}${filtrado ? ' com esses filtros' : ''}.</div></div>`;
    else if ((S.vis[tab] || 'cards') === 'tabela') {
      lista = `<div class="card tbl-wrap"><table class="t"><thead><tr>${ent ? '<th class="l">Data</th><th class="l">Tipo</th><th class="l">Atendimento</th><th class="l">Paciente / pessoa</th><th class="l">Procedimento / descrição</th><th class="l">Forma</th><th>Desconto</th><th>Valor</th><th class="l">Observação</th>' : '<th class="l">Data</th><th class="l">Conta em</th><th class="l">Categoria</th><th class="l">Credor</th><th class="l">Descrição</th><th class="l">Forma</th><th class="l">Parcelas</th><th>Valor</th>'}</tr></thead><tbody>
        ${rows.map(r => ent ? `<tr data-id="${r.id}"><td class="l">${dBR(r.data)}</td><td class="l">${esc(r.tipo)}</td><td class="l">${esc(r.tipo === 'Odontológico' ? atendTxt(r.atendimento, r.convenio) : '')}</td><td class="l">${esc(r.pacientes?.nome || r.pessoa || '')}</td><td class="l wrap">${esc(r.descricao || '')}</td><td class="l">${esc(r.forma || '')}</td><td>${r.desconto_pct > 0 ? `${N(r.desconto_pct)}% (${R(N(r.valor_tabela) - N(r.valor))})` : ''}</td><td>${R(r.valor)}</td><td class="l wrap">${esc(r.obs || '')}</td></tr>`
        : `<tr data-id="${r.id}"><td class="l">${dBR(r.data)}</td><td class="l" style="text-transform:capitalize">${mesCurto(r.competencia.slice(0, 7))}/${r.competencia.slice(2, 4)}</td><td class="l">${esc(r.categoria)}</td><td class="l">${esc(r.credor || '')}</td><td class="l wrap">${esc(r.descricao || '')}</td><td class="l">${esc(r.forma || '')}</td><td class="l">${esc(r.parcelas || '')}</td><td>${R(r.valor)}</td></tr>`).join('')}
        <tr class="tot"><td class="l" colspan="7">${n} ${n === 1 ? 'lançamento' : 'lançamentos'}</td><td>${R(tot)}</td>${ent ? '<td></td>' : ''}</tr></tbody></table></div>`;
    } else {
      const dias = {}; rows.forEach(r => (dias[r.data] = dias[r.data] || []).push(r));
      lista = Object.keys(dias).sort().reverse().map(d => { const it = dias[d], t = it.reduce((s, r) => s + N(r.valor), 0), dd = dataDe(d);
        return `<div class="dia-g"><div class="dia-h"><b>${DSEM[dd.getDay()]}, ${dd.getDate()} de ${MESES[dd.getMonth()]}${d.slice(0, 4) !== S.mes.slice(0, 4) ? ' de ' + d.slice(0, 4) : ''}</b><span>${it.length} ${it.length === 1 ? 'lançamento' : 'lançamentos'} · <strong>${R(t)}</strong></span></div><div class="lcs">
        ${it.map(r => ent ? `<button class="lc" data-id="${r.id}" style="--c:var(--s-ent)"><span class="ib" style="--c:var(--s-ent)">${esc(iniciais(nomeDe(r)))}</span><span style="min-width:0"><div class="t">${esc(nomeDe(r))}</div><div class="s">${esc(r.descricao || '—')}${r.tipo !== 'Odontológico' ? ` <span class="tag ${r.tipo === 'Venda' ? 'acc' : 'gray'}">${esc(r.tipo)}</span>` : r.atendimento === 'convenio' ? ` <span class="tag">${esc(convNome(r.convenio))}</span>` : ''}${r.desconto_pct > 0 ? ` <span class="tag warn">−${N(r.desconto_pct)}%</span>` : ''}</div></span><span class="v">${R(r.valor)}<small>${esc(r.forma || '')}</small></span></button>`
          : `<button class="lc" data-id="${r.id}" style="--c:var(--s-sai)"><span class="ib" style="--c:var(--s-sai)">${esc(iniciais(r.categoria))}</span><span style="min-width:0"><div class="t">${esc(nomeDe(r))}</div><div class="s">${esc(r.categoria)}${r.credor && r.descricao ? ' · ' + esc(r.descricao) : ''}${r.data.slice(0, 7) !== S.mes ? ` <span class="tag warn">pago em ${dBR(r.data)}</span>` : ''}</div></span><span class="v">${R(r.valor)}<small>${esc(r.forma || '')}${r.parcelas && r.parcelas !== 'À vista' ? ' · ' + esc(r.parcelas) : ''}</small></span></button>`).join('')}</div></div>`; }).join('');
    }
    $('#corpo').innerHTML = `<div class="dash kp">${k.map(x => `<div class="c3">${x}</div>`).join('')}</div>${graf}
      <div class="barra"><input class="search" id="busca" placeholder="Buscar ${ent ? 'paciente, procedimento…' : 'credor, descrição…'}" value="${esc(S.busca)}">${chips}${limpar}</div>${lista}`;
    document.querySelectorAll('[data-fk]').forEach(c => c.onclick = () => { F[c.dataset.fk] = F[c.dataset.fk] === c.dataset.fv ? null : c.dataset.fv; desenhar(); });
    document.querySelectorAll('[data-bi]').forEach(c => c.onclick = () => { const d = S.mes + '-' + String(+c.dataset.bi + 1).padStart(2, '0'); F.dia = F.dia === d ? null : d; desenhar(); });
    $('#limpa') && ($('#limpa').onclick = () => { S.fil[tab] = { _mes: S.mes }; S.busca = ''; desenhar(); });
    document.querySelectorAll('#corpo [data-id]').forEach(el => el.onclick = () => { const r = data.find(x => x.id === el.dataset.id); ent ? formEntrada(r) : formSaida(r); });
    const bu = $('#busca'); bu.oninput = e => { S.busca = e.target.value; const pos = e.target.selectionStart; desenhar(); const nb = $('#busca'); nb.focus(); nb.setSelectionRange(pos, pos); };
  };
  desenhar();
}

/* ---------- demonstrativo ---------- */
async function telaDemo() {
  const main = $('#main'), vis = S.vis?.demo || 'cards';
  main.innerHTML = cabecalho('Demonstrativo', `<div class="mes"><button data-a="-1" aria-label="Ano anterior">‹</button><b>${S.ano}</b><button data-a="1" aria-label="Próximo ano">›</button></div><div class="seg mini"><button data-vis="cards" class="${vis === 'cards' ? 'on' : ''}">Visual</button><button data-vis="tabela" class="${vis === 'tabela' ? 'on' : ''}">Tabela</button></div><button class="btn sm" id="xls">${I.xls}Excel do ano</button>`) + '<div class="empty">Carregando…</div>';
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { S.ano += +b.dataset.a; render(); });
  document.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { S.vis = S.vis || {}; S.vis.demo = b.dataset.vis; render(); });
  const res = await resumo();
  const ultimoAcum = ym => { const r = [...res].reverse().find(x => x.ym <= ym && x.acum !== null); return r ? r.acum : null; };
  const linhas = []; for (let m = 1; m <= 12; m++) { const ym = S.ano + '-' + String(m).padStart(2, '0'); const r = res.find(x => x.ym === ym) || { ym, ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0, qe: 0, qs: 0 }; linhas.push({ ...r, acum: r.acum ?? (S.cfg.saldo_inicial && ym >= S.cfg.saldo_inicial.mes && ym <= mesAtual() ? ultimoAcum(ym) : null) }); }
  const t = linhas.reduce((a, r) => ({ ent: a.ent + r.ent, sai: a.sai + r.sai, bruto: a.bruto + r.bruto, prof: a.prof + r.prof, caixa: a.caixa + r.caixa }), { ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0 });
  const antT = res.filter(x => x.ym.startsWith(String(S.ano - 1))).reduce((a, r) => ({ ent: a.ent + r.ent, sai: a.sai + r.sai, bruto: a.bruto + r.bruto }), { ent: 0, sai: 0, bruto: 0 });
  const comMov = linhas.filter(r => r.ent || r.sai), acumFim = [...linhas].reverse().find(r => r.acum !== null)?.acum ?? null;
  const td = v => `<td class="${v < 0 ? 'neg' : ''}">${R(v)}</td>`, atual = mesAtual().startsWith(String(S.ano)) ? +mesAtual().slice(5) - 1 : -1;
  const corpo = vis === 'tabela' ? `<div class="card tbl-wrap"><table class="t"><thead><tr><th class="l">Mês</th><th>Entradas</th><th>Saídas</th><th>Valor bruto</th><th>Profissional ${pct()}%</th><th>Caixa ${100 - pct()}%</th><th>Caixa acumulado</th></tr></thead><tbody>
    ${linhas.map(r => `<tr class="${r.ym === mesAtual() ? 'cur' : ''}" data-ym="${r.ym}"><td class="l" style="text-transform:capitalize">${MESES[+r.ym.slice(5) - 1]}</td>${td(r.ent)}${td(r.sai)}${td(r.bruto)}${td(r.prof)}${td(r.caixa)}<td>${r.acum === null ? '—' : R(r.acum)}</td></tr>`).join('')}
    <tr class="tot"><td class="l">Total ${S.ano}</td>${td(t.ent)}${td(t.sai)}${td(t.bruto)}${td(t.prof)}${td(t.caixa)}<td></td></tr></tbody></table></div>`
    : `<div class="meses">${linhas.map(r => { const tt = Math.abs(r.prof) + Math.abs(r.caixa) || 1, vz = !r.ent && !r.sai; return `<button class="card mcard ${r.ym === mesAtual() ? 'cur' : ''} ${vz ? 'vazio' : ''}" data-ym="${r.ym}">
      <div class="mh"><b>${MESES[+r.ym.slice(5) - 1]}</b><span>${r.qe || 0} entradas · ${r.qs || 0} saídas</span></div>
      <div class="lin"><span><i style="background:var(--s-ent)"></i>Entradas</span><b>${R(r.ent)}</b></div><div class="lin"><span><i style="background:var(--s-sai)"></i>Saídas</span><b>${R(r.sai)}</b></div>
      <div><div style="font-size:12px;color:var(--muted)">Valor bruto</div><div class="bruto ${r.bruto < 0 ? 'neg' : ''}">${R(r.bruto)}</div></div>
      ${vz ? '' : `<div class="split-b" style="height:10px" ${dica(dt('var(--s-prof)', `Profissional ${pct()}%`, r.prof) + '<br>' + dt('var(--s-cx)', `Caixa ${100 - pct()}%`, r.caixa))}><i style="width:${Math.abs(r.prof) / tt * 100}%;background:var(--s-prof)"></i><i style="width:${Math.abs(r.caixa) / tt * 100}%;background:var(--s-cx)"></i></div>
      <div class="lin"><span><i style="background:var(--s-prof)"></i>Dra. ${pct()}%</span><b>${R(r.prof)}</b></div><div class="lin"><span><i style="background:var(--s-cx)"></i>Caixa ${100 - pct()}%</span><b>${R(r.caixa)}</b></div>`}
      <div class="acum"><span>Caixa acumulado</span><b>${r.acum === null ? '—' : R(r.acum)}</b></div></button>`; }).join('')}</div>`;
  main.innerHTML = main.innerHTML.replace('<div class="empty">Carregando…</div>', '') + `
  <div class="dash kp">
    <div class="c3">${kpi({ titulo: `Entradas de ${S.ano}`, valor: R(t.ent), icone: I.entradas, cor: 'var(--s-ent)', det: `${vsAnt(t.ent, antT.ent, 0, S.ano - 1)}média ${R(comMov.length ? t.ent / comMov.length : 0)}/mês`, spark: linhas.map(r => r.ent) })}</div>
    <div class="c3">${kpi({ titulo: `Saídas de ${S.ano}`, valor: R(t.sai), icone: I.saidas, cor: 'var(--s-sai)', det: `${vsAnt(t.sai, antT.sai, 1, S.ano - 1)}média ${R(comMov.length ? t.sai / comMov.length : 0)}/mês`, spark: linhas.map(r => r.sai) })}</div>
    <div class="c3">${kpi({ titulo: 'Valor bruto do ano', valor: `<span class="${t.bruto < 0 ? 'neg' : ''}">${R(t.bruto)}</span>`, icone: I.demo, cor: 'var(--s-prof)', det: `Dra. ${R(t.prof)} · caixa ${R(t.caixa)}`, spark: linhas.map(r => r.bruto) })}</div>
    <div class="c3">${kpi({ titulo: 'Caixa acumulado', valor: acumFim === null ? '—' : R(acumFim), icone: I.cofre, cor: 'var(--s-cx)', det: acumFim === null ? '' : 'no último mês com saldo', spark: linhas.map(r => r.acum || 0), cls: 'dest' })}</div>
  </div>
  <div class="dash">
    <div class="card pad c8"><div class="cardh"><h3>Mês a mês</h3><div class="leg"><span><i style="background:var(--s-ent)"></i>Entradas</span><span><i style="background:var(--s-sai)"></i>Saídas</span></div></div>
      ${barras({ rotulos: linhas.map(r => mesCurto(r.ym)), titulos: linhas.map(r => mesNome(r.ym)), series: [{ nome: 'Entradas', cor: 'var(--s-ent)', valores: linhas.map(r => r.ent) }, { nome: 'Saídas', cor: 'var(--s-sai)', valores: linhas.map(r => r.sai) }], atual, clique: 1 })}</div>
    <div class="card pad c4"><div class="cardh"><h3>Caixa acumulado</h3></div>${linha({ rotulos: linhas.map(r => mesCurto(r.ym)), titulos: linhas.map(r => mesNome(r.ym)), valores: linhas.map(r => r.acum), cor: 'var(--s-cx)', nome: 'Caixa acumulado', atual, alt: 300, W: 400 })}</div>
  </div>
  <h3 class="sec">Os 12 meses de ${S.ano}</h3>${corpo}
  <p class="note" style="margin-top:12px">Entradas contam no mês da data do pagamento. Saídas contam no mês indicado em "Conta no mês de". Toque num mês para abrir o painel dele.</p>`;
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { S.ano += +b.dataset.a; render(); });
  document.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { S.vis = S.vis || {}; S.vis.demo = b.dataset.vis; render(); });
  document.querySelectorAll('[data-ym]').forEach(tr => tr.onclick = () => { S.mes = tr.dataset.ym; ir('painel'); });
  document.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { S.mes = linhas[+b.dataset.bi].ym; ir('painel'); });
  $('#xls').onclick = () => exportarAno(linhas, t);
}

/* ---------- ajustes em 4 grupos ---------- */
function gruposAjustes() {
  const g = [
    { n: 'Agenda', ic: I.agenda, itens: [['horarios', 'Horários de atendimento', 'Dias e horários em que a Dra. atende, almoço, funcionamento da clínica e duração padrão da consulta.'], ['cores', 'Cores da agenda', 'Cor de cada situação da consulta e dos horários bloqueados.'], ['feriados', 'Feriados', 'Feriados nacionais, pontos facultativos e feriados de Morrinhos que aparecem na agenda.']] },
    { n: 'Financeiro', ic: I.cofre, itens: [['procedimentos', 'Procedimentos', 'Valor no Particular e em cada convênio, e duração na agenda.'], ['convenios', 'Convênios', 'Convênios aceitos no atendimento (Uniodonto e outros).'], ['categorias', 'Categorias', 'Categorias das saídas e tipos de entrada.'], ['formas', 'Formas de pagamento', 'Toque numa forma para ativar ou desativar.']] },
    { n: 'Equipe e acessos', ic: I.pacientes, itens: [] },
    { n: 'Sistema', ic: I.ajustes, itens: [] }];
  if (pode.cadastros() || pode.financeiro()) g[1].itens.push(['fixas', 'Despesas fixas', 'Contas que se repetem todo mês, lançadas com um toque.']);
  if (pode.financeiro()) g[1].itens.push(['divisao', 'Divisão e caixa', `Retirada da profissional (${pct()}%), caixa do consultório (${100 - pct()}%) e saldo inicial do caixa.`]);
  if (pode.admin()) g[2].itens.push(['pessoas', 'Pessoas e acessos', 'Quem pode entrar no Oralis e com qual nível.']);
  g[2].itens.push(['niveis', 'O que cada nível pode', eu.perfil.dono ? 'Permissões de cada nível e exceções para cada pessoa.' : 'Resumo das permissões de Administrador, Dentista, Operador e Consulta.']);
  if (pode.admin()) g[3].itens.push(['consultorio', 'Consultório', 'Nome do consultório e limite de pessoas com acesso.']);
  if (pode.historico()) g[3].itens.push(['historico', 'Histórico', 'Quem incluiu, alterou ou excluiu cada coisa, e quando.']);
  g[3].itens.push(['sobre', 'Sobre o Oralis', 'Versão e créditos.']);
  return g.filter(x => x.itens.length);
}
async function telaAjustes() {
  const gs = gruposAjustes(), todos = gs.flatMap(g => g.itens);
  if (!todos.find(a => a[0] === S.aba)) S.aba = (pode.admin() && S.abaPend ? 'pessoas' : todos[0][0]);
  const at = todos.find(a => a[0] === S.aba);
  $('#main').innerHTML = cabecalho((pode.cadastros() || pode.admin()) ? 'Ajustes' : 'Mais') + `<div class="aj-lay">
    <nav class="card aj-nav">${gs.map(g => `<div class="aj-g"><div>${g.ic}${g.n}</div>${g.itens.map(([k, n]) => `<button class="aj-i ${k === S.aba ? 'on' : ''}" data-aba="${k}"><span>${n}</span>${k === 'pessoas' && S.abaPend ? `<span class="tag warn">${S.abaPend}</span>` : ''}</button>`).join('')}</div>`).join('')}</nav>
    <section><select class="aj-sel" id="ajSel">${gs.map(g => `<optgroup label="${g.n}">${g.itens.map(([k, n]) => `<option value="${k}" ${k === S.aba ? 'selected' : ''}>${n}</option>`).join('')}</optgroup>`).join('')}</select>
      <h2 class="aj-tit">${at[1]}</h2><p class="aj-desc">${at[2]}</p><div id="aba"><div class="card"><div class="empty">Carregando…</div></div></div></section></div>`;
  document.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { S.aba = b.dataset.aba; render(); });
  $('#ajSel').onchange = e => { S.aba = e.target.value; render(); };
  await ({ horarios: abaHorarios, cores: abaCores, procedimentos: abaProcs, convenios: abaConvenios, feriados: abaFeriados, categorias: abaCats, formas: abaFormas, fixas: abaFixas, divisao: abaDivisao, pessoas: abaPessoas, niveis: abaNiveis, consultorio: abaConsultorio, historico: abaHistorico, sobre: abaSobre }[S.aba])();
}
function abaCores() {
  const ed = pode.cadastros();
  $('#aba').innerHTML = `<div class="card form-card">${Object.entries(NOMES_COR).map(([k, n]) => `<label class="cor-l"><input type="color" data-cor="${k}" value="${corSit(k)}" ${ed ? '' : 'disabled'}><span>${n}</span><em class="ag-ev-ex${k === 'bloqueio' ? ' bl' : ''}" style="--c:${corSit(k)}">${k === 'bloqueio' ? '12:00 Folga' : '08:00 Paciente'}</em></label>`).join('')}
    ${ed ? '<div class="pill-row"><button class="btn pri" id="corSalvar">Salvar cores</button><button class="btn" id="corPadrao">Restaurar padrão</button></div>' : '<div class="note">Seu acesso não permite mudar as cores.</div>'}</div>`;
  document.querySelectorAll('[data-cor]').forEach(i => i.oninput = () => i.closest('label').querySelector('em').style.setProperty('--c', i.value));
  $('#corPadrao') && ($('#corPadrao').onclick = () => document.querySelectorAll('[data-cor]').forEach(i => { i.value = CORES_PADRAO[i.dataset.cor]; i.dispatchEvent(new Event('input')); }));
  $('#corSalvar') && ($('#corSalvar').onclick = async () => { const v = {}; document.querySelectorAll('[data-cor]').forEach(i => v[i.dataset.cor] = i.value); const { error } = await db.from('config').update({ valor: v }).eq('chave', 'agenda_cores'); if (error) return erro(error); S.cfg.agenda_cores = v; toast('Cores salvas.'); });
}
async function salvarConfig(pares) { for (const [chave, valor] of pares) { const { error } = await db.from('config').update({ valor }).eq('chave', chave); if (error) throw error; } await carregarBase(); }
function abaDivisao() {
  const ad = pode.admin(), dis = ad ? '' : 'disabled', si = S.cfg.saldo_inicial || { mes: mesAtual(), valor: 0 };
  $('#aba').innerHTML = `<div class="card form-card">
    <label class="f">Retirada da profissional (%)<input id="cP" type="number" min="0" max="100" step="1" value="${pct()}" ${dis}><span class="h" id="cPh">O restante (${100 - pct()}%) vai para o caixa do consultório.</span></label>
    <div class="split-b"><i id="bP" style="width:${pct()}%;background:var(--s-prof)"></i><i id="bC" style="width:${100 - pct()}%;background:var(--s-cx)"></i></div>
    <div class="grid g2"><label class="f">Saldo inicial do caixa em<input id="cSm" type="month" value="${si.mes}" ${dis}></label><label class="f">Valor (R$)<input id="cSv" inputmode="decimal" value="${fmtValorInput(si.valor)}" ${dis}></label></div>
    <span class="note">O caixa acumulado começa no mês escolhido: é o saldo de antes do mês somado ao caixa daquele mês. Hoje está igual à planilha: R$ 29.593,40 antes de março de 2026, que dá R$ 30.770,60 no fim de março.</span>
    ${ad ? '<div><button class="btn pri" id="cS">Salvar</button></div>' : '<div class="note warn">Só o Administrador pode mudar estes valores.</div>'}</div>`;
  $('#cP').oninput = () => { const p = Math.min(100, Math.max(0, +$('#cP').value || 0)); $('#bP').style.width = p + '%'; $('#bC').style.width = (100 - p) + '%'; $('#cPh').textContent = `O restante (${100 - p}%) vai para o caixa do consultório.`; };
  $('#cS') && ($('#cS').onclick = async () => { const p = Math.min(100, Math.max(0, +$('#cP').value)), v = parseValor($('#cSv').value || '0'); try { await salvarConfig([['pct_profissional', p], ['saldo_inicial', { mes: $('#cSm').value, valor: isNaN(v) ? 0 : v }]]); toast('Salvo.'); } catch (e) { erro(e); } });
}
function abaConsultorio() {
  $('#aba').innerHTML = `<div class="card form-card">
    <label class="f">Nome do consultório<input id="cN" value="${esc(S.cfg.consultorio || '')}"></label>
    <label class="f">Limite de pessoas com acesso<input id="cM" type="number" min="1" max="50" value="${N(S.cfg.max_usuarios || 8)}"><span class="h">Conta quem tem um nível liberado. Quem está aguardando não conta.</span></label>
    <div><button class="btn pri" id="cS">Salvar</button></div></div>`;
  $('#cS').onclick = async () => { try { await salvarConfig([['consultorio', $('#cN').value.trim() || 'Consultório'], ['max_usuarios', Math.max(1, +$('#cM').value || 8)]]); toast('Salvo.'); } catch (e) { erro(e); } };
}
function abaSobre() {
  $('#aba').innerHTML = `<div class="card form-card" style="justify-items:start"><div style="display:flex;gap:16px;align-items:center"><img src="icone.png" alt="" style="width:72px;border-radius:18px"><div><h3 style="font-size:22px">Oralis</h3><div class="note">Agenda e financeiro do ${esc(S.cfg.consultorio || 'consultório')}</div></div></div>
    <div class="note">Versão ${VERSAO_APP}. O app se atualiza sozinho quando sai uma versão nova.</div><div class="credito" style="text-align:left">Created by A.F. de Souza</div></div>`;
}
const DESC_NIVEL = { admin: 'Tudo, inclusive liberar pessoas e mudar as configurações.', gerente: 'Tudo, menos liberar pessoas e mudar as configurações. Pode mudar horários, cores e feriados da agenda.', operador: 'Marca consultas e lança entradas, saídas e pacientes. Não altera nem exclui lançamentos e não vê Painel nem Demonstrativo.', consulta: 'Vê tudo, inclusive a agenda, e não altera nada.' };
async function abaNiveis() {
  const dono = !!eu.perfil.dono;
  let pessoas = [];
  if (dono) { const { data, error } = await db.from('perfis').select('*').order('nome'); if (error) throw error; pessoas = data.filter(p => p.nivel && !p.dono); }
  const excecoes = p => PERM_ITENS.filter(([k]) => typeof (p.permissoes || {})[k] === 'boolean' && p.permissoes[k] !== PERM_PADRAO[k].includes(p.nivel)).length;
  $('#aba').innerHTML = `<div class="niveis">${Object.entries(NIVEIS).map(([k, n]) => `<div class="card nv" style="--c:${NIVEL_COR[k]}"><div style="display:flex;gap:10px;align-items:center">${avatar(n, k, 'sm')}<b>${n}</b></div><p>${DESC_NIVEL[k]}</p></div>`).join('')}</div>
    <h3 class="sec">Permissões de cada nível</h3><div class="card tbl-wrap"><table class="t matriz"><thead><tr><th>O que</th>${Object.values(NIVEIS).map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody>${PERM_ITENS.map(([k, o]) => `<tr><td>${o}</td>${Object.keys(NIVEIS).map(nv => `<td>${PERM_PADRAO[k].includes(nv) ? '<span class="sim">✓</span>' : '<span class="nao">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${dono ? `<h3 class="sec">Permissões de cada pessoa</h3>
      <p class="note" style="margin:-4px 0 12px">Cada pessoa começa com as permissões do nível dela. Toque em "Ajustar" para liberar ou tirar algo só daquela pessoa. A regra vale também no banco de dados, não só na tela. Só você, dono do sistema, vê e muda esta parte.</p>
      <div class="pps">${pessoas.map(p => { const n = excecoes(p); return `<div class="pp"><div class="ph">${avatar(p.nome || p.email, p.nivel)}<div><b>${esc(p.nome || '(sem nome)')}</b><small>${NIVEIS[p.nivel]}${n ? ` · <span style="color:var(--warn)">${n} ${n === 1 ? 'exceção' : 'exceções'}</span>` : ' · padrão do nível'}</small></div></div><div class="pa"><button class="btn sm" data-perm="${p.id}">Ajustar</button></div></div>`; }).join('') || '<div class="card"><div class="empty">Nenhuma outra pessoa com acesso.</div></div>'}</div>` : ''}
    <p class="note" style="margin-top:12px">Novas pessoas se cadastram pela tela de entrada do Oralis e ficam aguardando até o Administrador liberar em Equipe e acessos → Pessoas e acessos.</p>`;
  document.querySelectorAll('[data-perm]').forEach(b => b.onclick = () => {
    const p = pessoas.find(x => x.id === b.dataset.perm);
    const linha = ([k, o]) => { const pad = PERM_PADRAO[k].includes(p.nivel), ef = permDe(p, k); return `<label class="perm-l${ef !== pad ? ' exc' : ''}"><input type="checkbox" data-pk="${k}" ${ef ? 'checked' : ''}><span>${o}</span><em>${pad ? 'padrão: sim' : 'padrão: não'}</em></label>`; };
    abrirModal(`Permissões de ${esc(p.nome || p.email)}`, `<div class="note">Nível: <b>${NIVEIS[p.nivel]}</b>. Os itens marcados em laranja são diferentes do padrão do nível.</div><div class="perm-lista">${PERM_ITENS.map(linha).join('')}</div>
      <div class="note">Se o nível da pessoa mudar depois, as exceções marcadas aqui continuam valendo.</div>`,
      [{ t: 'Salvar', c: 'pri', f: async () => {
        const perm = {}; document.querySelectorAll('[data-pk]').forEach(c => { if (c.checked !== PERM_PADRAO[c.dataset.pk].includes(p.nivel)) perm[c.dataset.pk] = c.checked; });
        const { error } = await db.from('perfis').update({ permissoes: perm }).eq('id', p.id); if (error) throw error; fecharModal(); toast('Permissões salvas. Valem na hora, no aparelho da pessoa.'); abaNiveis(); } }],
      [{ t: 'Voltar ao padrão do nível', f: async () => { const { error } = await db.from('perfis').update({ permissoes: {} }).eq('id', p.id); if (error) throw error; fecharModal(); toast('Permissões de volta ao padrão.'); abaNiveis(); } }]);
    document.querySelectorAll('[data-pk]').forEach(c => c.onchange = () => c.closest('label').classList.toggle('exc', c.checked !== PERM_PADRAO[c.dataset.pk].includes(p.nivel)));
  });
}
async function abaPessoas() {
  const { data, error } = await db.from('perfis').select('*').order('criado_em'); if (error) throw error;
  const ativos = data.filter(p => p.nivel || p.dono), max = N(S.cfg.max_usuarios || 8), pend = data.filter(p => !p.nivel && !p.dono);
  S.abaPend = pend.length;
  const cont = k => ativos.filter(p => (p.dono ? 'admin' : p.nivel) === k).length;
  const sel = (p, vazio) => `<select data-niv="${p.id}" ${p.id === eu.id ? 'disabled' : ''}>${vazio ? `<option value="">${vazio}</option>` : '<option value="">Sem acesso</option>'}${Object.entries(NIVEIS).map(([k, n]) => `<option value="${k}" ${p.nivel === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const cartao = p => { const nv = p.dono ? 'admin' : p.nivel; return `<div class="pp"><div class="ph">${avatar(p.nome || p.email, nv)}<div><b>${esc(p.nome || '(sem nome)')}</b><small>${esc(p.email || '')}</small>${p.id === eu.id ? '<span class="voce">você</span>' : ''}</div></div>
    <div class="pa">${p.dono ? `<span class="nivel-tag" style="--c:${NIVEL_COR.admin};margin:0">Administrador · dono do sistema</span>` : sel(p)}${eu.perfil.dono && !p.dono ? `<button class="btn sm" data-ed="${p.id}">Editar</button>` : ''}</div></div>`; };
  $('#aba').innerHTML = `<div class="eq-res">
      <div class="card kc"><div class="kh"><span>Vagas usadas</span></div><div class="v">${ativos.length} <span style="font-size:15px;color:var(--muted);font-weight:500">de ${max}</span></div><div class="vagas"><i style="width:${Math.min(100, ativos.length / max * 100)}%"></i></div></div>
      ${Object.entries(NIVEIS).map(([k, n]) => `<div class="card kc"><div class="kh"><span>${n}</span><span class="ib" style="--c:${NIVEL_COR[k]};width:28px;height:28px">${I.pacientes}</span></div><div class="v">${cont(k)}</div></div>`).join('')}
      <div class="card kc" style="${pend.length ? 'border-color:var(--warn)' : ''}"><div class="kh"><span>Aguardando</span></div><div class="v">${pend.length}</div></div></div>
    ${pend.length ? `<div class="card pend"><h3>${I.relogio}${pend.length} ${pend.length === 1 ? 'pessoa aguardando' : 'pessoas aguardando'} liberação</h3><div class="pps">${pend.map(p => `<div class="pp"><div class="ph">${avatar(p.nome || p.email)}<div><b>${esc(p.nome || '(sem nome)')}</b><small>${esc(p.email || '')} · desde ${new Date(p.criado_em).toLocaleDateString('pt-BR')}</small></div></div><div class="pa"><select data-lib="${p.id}"><option value="">Escolha o nível…</option>${Object.entries(NIVEIS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><button class="btn sm pri" data-libok="${p.id}">Liberar</button>${eu.perfil.dono ? `<button class="btn sm ghost" data-ed="${p.id}">Editar</button>` : ''}</div></div>`).join('')}</div></div>` : ''}
    <h3 class="sec" style="margin-top:4px">Com acesso</h3><div class="pps">${ativos.map(cartao).join('')}</div>
    <p class="note" style="margin-top:14px">Para tirar o acesso de alguém, escolha "Sem acesso". ${eu.perfil.dono ? 'Em "Editar" você muda o nome e o e-mail ou apaga o cadastro.' : ''}</p>`;
  const mudar = async (id, v) => { const { error } = await db.from('perfis').update({ nivel: v || null }).eq('id', id); if (error) { erro(error); return abaPessoas(); } toast(v ? 'Acesso atualizado.' : 'Acesso retirado.'); render(); };
  document.querySelectorAll('[data-niv]').forEach(s => s.onchange = () => mudar(s.dataset.niv, s.value));
  document.querySelectorAll('[data-libok]').forEach(b => b.onclick = () => { const v = document.querySelector(`[data-lib="${b.dataset.libok}"]`).value; if (!v) return toast('Escolha o nível de acesso.', true); if (ativos.length >= max) return toast(`O limite de ${max} pessoas foi atingido. Aumente em Sistema → Consultório.`, true); mudar(b.dataset.libok, v); });
  document.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const p = data.find(x => x.id === b.dataset.ed);
    abrirModal('Editar pessoa', `<label class="f">Nome<input id="xN" value="${esc(p.nome || '')}"></label><label class="f">E-mail<input id="xE" type="email" value="${esc(p.email || '')}"></label>`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const { error } = await db.rpc('editar_pessoa', { p_id: p.id, p_nome: $('#xN').value, p_email: $('#xE').value }); if (error) throw error; fecharModal(); toast('Salvo.'); abaPessoas(); } }],
      [{ t: 'Apagar cadastro', c: 'danger', f: async () => { if (!await confirmar(`Apagar o cadastro de ${esc(p.nome)}? A pessoa perde o acesso e precisará se cadastrar de novo. Os lançamentos feitos por ela continuam.`, 'Apagar')) return; const { error } = await db.rpc('remover_pessoa', { p_id: p.id }); if (error) return erro(error); toast('Cadastro apagado.'); abaPessoas(); } }]); });
}

/* ---------- modal ---------- */
function abrirModal(titulo, corpo, botoes = [], esquerda = []) {
  const m = $('#modal');
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true"><div class="mh"><h2>${titulo}</h2><button class="btn ghost sm" id="mx" aria-label="Fechar">${I.x}</button></div><div class="mb">${corpo}</div>
    ${botoes.length || esquerda.length ? `<div class="mf">${esquerda.map((b, i) => `<button class="btn ${b.c || ''} l" data-l="${i}">${b.t}</button>`).join('')}<button class="btn ghost" id="mc">Cancelar</button>${botoes.map((b, i) => `<button class="btn ${b.c || ''}" data-b="${i}">${b.t}</button>`).join('')}</div>` : ''}</div>`;
  m.classList.remove('hide');
  $('#mx').onclick = fecharModal; $('#mc') && ($('#mc').onclick = fecharModal);
  m.onclick = e => { if (e.target === m) fecharModal(); };
  const run = (b, el) => async () => { el.disabled = true; try { await b.f(); } catch (e) { erro(e); } finally { el.disabled = false; } };
  m.querySelectorAll('[data-b]').forEach(el => el.onclick = run(botoes[+el.dataset.b], el));
  m.querySelectorAll('[data-l]').forEach(el => el.onclick = run(esquerda[+el.dataset.l], el));
  const first = m.querySelector('.mb input:not([type=hidden]),.mb select'); if (first && window.innerWidth > 820) first.focus();
}
function fecharModal() { $('#modal').classList.add('hide'); $('#modal').innerHTML = ''; }
function confirmar(texto, okTxt = 'Excluir') {
  return new Promise(res => {
    abrirModal('Confirmar', `<p style="margin:0">${texto}</p>`, [{ t: okTxt, c: 'danger', f: async () => { fecharModal(); res(true); } }]);
    $('#mc').addEventListener('click', () => res(false)); $('#mx').addEventListener('click', () => res(false));
  });
}
const opts = (lista, sel, vazio) => (vazio !== undefined ? `<option value="">${vazio}</option>` : '') + lista.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

/* ---------- entrada ---------- */
function formEntrada(r, pre) {
  const novo = !r?.id, ro = !novo && !pode.alterar();
  if (novo) S.posEntrada = pre?.depois || null;
  if (novo) r = Object.assign({ data: hoje(), tipo: 'Odontológico', forma: 'Pix', atendimento: 'particular' }, r || {}, pre || {});
  const nomeAtual = r.pacientes?.nome || r.pessoa || '';
  const tipos = S.cats.filter(c => c.tipo === 'entrada' && (c.ativo || c.nome === r.tipo)).map(c => c.nome);
  const formas = S.formas.filter(f => f.ativo || f.nome === r.forma).map(f => f.nome);
  const corpo = `
    <div class="seg" id="tipoSeg">${tipos.map(t => `<button type="button" data-t="${esc(t)}" class="${t === r.tipo ? 'on' : ''}" ${ro ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>
    <div class="grid g2"><label class="f">Data do pagamento<input type="date" id="eData" value="${r.data}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Valor (R$)<input id="eValor" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(r.desconto_pct ? r.valor_tabela : r.valor)}" class="money" ${ro ? 'disabled' : ''}></label></div>
    <div class="grid g2" id="eDescW"><label class="f">Desconto (%)<input id="eDescP" type="number" min="0" max="${descMax()}" step="1" placeholder="0" value="${r.desconto_pct || ''}" ${ro ? 'disabled' : ''}><span class="h">Só no Particular, até ${descMax()}%.</span></label><div class="f"><span>Valor cobrado</span><b id="eFinal" style="font-size:18px;padding-top:8px"></b></div></div>
    <label class="f"><span id="lPessoa">Paciente</span><input id="ePessoa" list="dlPac" autocomplete="off" value="${esc(nomeAtual)}" ${ro ? 'disabled' : ''}><span class="h" id="hPessoa"></span></label>
    <datalist id="dlPac">${S.pacs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>
    <label class="f">Procedimento / descrição<input id="eDesc" list="dlProc" autocomplete="off" value="${esc(r.descricao || '')}" ${ro ? 'disabled' : ''}></label>
    <datalist id="dlProc">${S.procs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">${p.valor_padrao ? R(p.valor_padrao) : ''}</option>`).join('')}</datalist>
    <div id="eAtW">${camposAtend('e', r.atendimento, r.convenio, ro ? 'disabled' : '', false)}</div>
    <label class="f">Forma de pagamento<select id="eForma" ${ro ? 'disabled' : ''}>${opts(formas, r.forma, '—')}</select></label>
    <label class="f">Observação<input id="eObs" value="${esc(r.obs || '')}" ${ro ? 'disabled' : ''}></label>
    ${!novo ? `<div class="note">Lançado em ${new Date(r.criado_em).toLocaleString('pt-BR')}${r.atualizado_em && r.atualizado_em !== r.criado_em ? ' · alterado em ' + new Date(r.atualizado_em).toLocaleString('pt-BR') : ''}</div>` : ''}
    ${ro ? '<div class="note warn">Seu acesso não permite alterar ou excluir lançamentos.</div>' : ''}`;
  const botoes = ro ? [] : [{ t: novo ? 'Lançar entrada' : 'Salvar', c: 'pri', f: () => salvarEntrada(r, novo, false) }];
  if (novo && !ro) botoes.unshift({ t: 'Lançar e fazer outra', f: () => salvarEntrada(r, novo, true) });
  abrirModal(novo ? 'Nova entrada' : 'Entrada', corpo, botoes, !novo && pode.alterar() ? [{ t: 'Excluir', c: 'danger', f: () => excluir('entradas', r.id, 'esta entrada') }] : []);
  let tipo = r.tipo;
  // desconto só no Odontológico + Particular
  function mostraFinal() { const w = $('#eDescW'); if (!w) return; const part = tipo === 'Odontológico' && $('#eAt')?.value === 'particular';
    w.style.display = part ? '' : 'none'; const b = parseValor($('#eValor').value), d = N($('#eDescP').value);
    $('#eFinal').textContent = b > 0 ? R(aplicaDesc(b, Math.min(Math.max(d, 0), 100))) + (d > 0 ? ` (−${R(b - aplicaDesc(b, d))})` : '') : '—'; }
  const atualizaPessoa = () => {
    const pac = tipo === 'Odontológico';
    $('#lPessoa').textContent = pac ? 'Paciente' : (tipo === 'Venda' ? 'Comprador' : 'Recebido de');
    $('#ePessoa').setAttribute('list', pac ? 'dlPac' : '');
    $('#eAtW').style.display = pac ? '' : 'none'; mostraFinal();
    const v = $('#ePessoa').value.trim();
    $('#hPessoa').textContent = pac && v && !acharPaciente(v) ? 'Paciente novo: será cadastrado ao salvar.' : '';
  };
  document.querySelectorAll('#tipoSeg button').forEach(b => b.onclick = () => { tipo = b.dataset.t; document.querySelectorAll('#tipoSeg button').forEach(x => x.classList.toggle('on', x === b)); atualizaPessoa(); });
  $('#ePessoa').oninput = atualizaPessoa; atualizaPessoa();
  // valor sugerido conforme procedimento e atendimento (Particular ou convênio); só troca o que o próprio app sugeriu
  let sugerido = novo && r.valor != null ? fmtValorInput(r.valor) : null;
  const sugerir = () => { const { atendimento: at, convenio: cv } = lerAtend('e'); const v = precoProc($('#eDesc').value, at || 'particular', cv);
    if (v != null && v > 0 && (!$('#eValor').value || $('#eValor').value === sugerido)) { sugerido = fmtValorInput(v); $('#eValor').value = sugerido; } };
  $('#eDesc').onchange = sugerir; ligarAtend('e', () => { sugerir(); mostraFinal(); });
  $('#eValor').addEventListener('input', mostraFinal); $('#eDescP').oninput = mostraFinal; mostraFinal();
  formEntrada.tipo = () => tipo;
}
const acharPaciente = nome => S.pacs.find(p => norm(p.nome) === norm(nome));
async function salvarEntrada(r, novo, outra) {
  const tipo = formEntrada.tipo(), data = $('#eData').value, base = parseValor($('#eValor').value), nome = $('#ePessoa').value.trim();
  if (!data) return toast('Informe a data.', true);
  if (!(base > 0)) return toast('Informe um valor maior que zero.', true);
  const dPct = tipo === 'Odontológico' && $('#eAt')?.value === 'particular' ? N($('#eDescP').value) : 0;
  if (dPct < 0 || dPct > descMax()) return toast(`O desconto vai de 0 a ${descMax()}%.`, true);
  const valor = aplicaDesc(base, dPct);
  if (tipo === 'Odontológico' && !nome) return toast('Informe o paciente.', true);
  const at = tipo === 'Odontológico' ? lerAtend('e') : { atendimento: null, convenio: null };
  if (tipo === 'Odontológico' && !at.atendimento && (novo || r.atendimento)) return toast('Escolha o atendimento: Particular ou Convênio.', true);
  if (at.atendimento === 'convenio' && !at.convenio) return toast('Escolha o convênio.', true);
  let paciente = null, pessoa = null;
  if (tipo === 'Odontológico') {
    let p = acharPaciente(nome);
    if (!p) { const { data: np, error } = await db.from('pacientes').insert({ nome }).select('id,nome,ativo').single(); if (error) throw error; p = np; S.pacs.push(p); S.pacs.sort((a, b) => a.nome.localeCompare(b.nome)); }
    paciente = p.id;
  } else pessoa = nome || null;
  const row = { data, tipo, paciente, pessoa, valor, descricao: $('#eDesc').value.trim() || null, forma: $('#eForma').value || null, obs: $('#eObs').value.trim() || null, atendimento: at.atendimento, convenio: at.convenio, valor_tabela: dPct > 0 ? base : null, desconto_pct: dPct > 0 ? dPct : null };
  if (!novo && data.slice(0, 7) !== (r.data || '').slice(0, 7)) row.competencia = data.slice(0, 7) + '-01';
  const q = novo ? db.from('entradas').insert(row).select('id').single() : db.from('entradas').update(row).eq('id', r.id);
  const { data: salvo, error } = await q; if (error) throw error;
  toast(novo ? 'Entrada lançada.' : 'Entrada salva.');
  if (novo && S.posEntrada) { const f = S.posEntrada; S.posEntrada = null; try { await f(salvo.id); } catch (e) { erro(e); } if (!outra) { fecharModal(); if (S.view === 'inicio') render(); return; } }
  if (outra) { formEntrada({ data, tipo, forma: row.forma, atendimento: row.atendimento || 'particular', convenio: row.convenio }); } else fecharModal();
  if (['entradas', 'painel'].includes(S.view)) { if (data.slice(0, 7) !== S.mes && S.view === 'entradas') S.mes = data.slice(0, 7); render(); }
}

/* ---------- saída ---------- */
function formSaida(r) {
  const novo = !r?.id, ro = !novo && !pode.alterar();
  if (novo) r = Object.assign({ data: hoje(), forma: 'Pix', parcelas: 'À vista' }, r || {});
  const comp = (r.competencia || r.data).slice(0, 7);
  const cats = S.cats.filter(c => c.tipo === 'saida' && (c.ativo || c.nome === r.categoria)).map(c => c.nome);
  const formas = S.formas.filter(f => f.ativo || f.nome === r.forma).map(f => f.nome);
  const corpo = `
    <div class="grid g2"><label class="f">Data do pagamento<input type="date" id="sData" value="${r.data}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Valor (R$)<input id="sValor" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(r.valor)}" class="money" ${ro ? 'disabled' : ''}></label></div>
    <div class="grid g2"><label class="f">Categoria<select id="sCat" ${ro ? 'disabled' : ''}>${opts(cats, r.categoria, 'Escolha…')}</select></label>
      <label class="f">Conta no mês de<input type="month" id="sComp" value="${comp}" ${ro ? 'disabled' : ''}><span class="h">Mês em que a despesa entra no demonstrativo.</span></label></div>
    <label class="f">Credor (para quem pagou)<input id="sCred" list="dlCred" autocomplete="off" value="${esc(r.credor || '')}" ${ro ? 'disabled' : ''}></label>
    <datalist id="dlCred"></datalist>
    <label class="f">Descrição<input id="sDesc" value="${esc(r.descricao || '')}" ${ro ? 'disabled' : ''}></label>
    <div class="grid g2"><label class="f">Forma de pagamento<select id="sForma" ${ro ? 'disabled' : ''}>${opts(formas, r.forma, '—')}</select></label>
      <label class="f">Parcelamento<input id="sParc" list="dlParc" value="${esc(r.parcelas || '')}" placeholder="À vista" ${ro ? 'disabled' : ''}></label></div>
    <datalist id="dlParc"><option value="À vista">${[2, 3, 4, 5, 6, 10, 12].map(n => `<option value="${n}x">`).join('')}</datalist>
    <label class="f">Observação<input id="sObs" value="${esc(r.obs || '')}" ${ro ? 'disabled' : ''}></label>
    ${!novo ? `<div class="note">Lançado em ${new Date(r.criado_em).toLocaleString('pt-BR')}</div>` : ''}
    ${ro ? '<div class="note warn">Seu acesso não permite alterar ou excluir lançamentos.</div>' : ''}`;
  const botoes = ro ? [] : [{ t: novo ? 'Lançar saída' : 'Salvar', c: 'acc', f: () => salvarSaida(r, novo, false) }];
  if (novo && !ro) botoes.unshift({ t: 'Lançar e fazer outra', f: () => salvarSaida(r, novo, true) });
  abrirModal(novo ? 'Nova saída' : 'Saída', corpo, botoes, !novo && pode.alterar() ? [{ t: 'Excluir', c: 'danger', f: () => excluir('saidas', r.id, 'esta saída') }] : []);
  let compMexido = !novo && comp !== r.data.slice(0, 7);
  $('#sComp').oninput = () => compMexido = true;
  $('#sData').onchange = () => { if (!compMexido && $('#sData').value) $('#sComp').value = $('#sData').value.slice(0, 7); };
  db.from('saidas').select('credor').not('credor', 'is', null).order('data', { ascending: false }).limit(400).then(({ data }) => {
    const u = [...new Set((data || []).map(x => x.credor.trim()))]; const dl = $('#dlCred'); if (dl) dl.innerHTML = u.map(c => `<option value="${esc(c)}">`).join('');
  });
}
async function salvarSaida(r, novo, outra) {
  const data = $('#sData').value, valor = parseValor($('#sValor').value), categoria = $('#sCat').value, comp = $('#sComp').value;
  if (!data) return toast('Informe a data.', true);
  if (!(valor > 0)) return toast('Informe um valor maior que zero.', true);
  if (!categoria) return toast('Escolha a categoria.', true);
  const parc = $('#sParc').value.trim() || 'À vista';
  const nParc = parseInt(parc);
  const row = { data, categoria, competencia: (comp || data.slice(0, 7)) + '-01', credor: $('#sCred').value.trim() || null, descricao: $('#sDesc').value.trim() || null, valor, forma: $('#sForma').value || null, parcelas: parc, valor_parcela: nParc > 1 ? valor : null, obs: $('#sObs').value.trim() || null };
  const q = novo ? db.from('saidas').insert(row) : db.from('saidas').update(row).eq('id', r.id);
  const { error } = await q; if (error) throw error;
  toast(novo ? 'Saída lançada.' : 'Saída salva.');
  if (outra) formSaida({ data, forma: row.forma, parcelas: 'À vista' }); else fecharModal();
  if (['saidas', 'painel'].includes(S.view)) { if (S.view === 'saidas') S.mes = row.competencia.slice(0, 7); render(); }
}
async function excluir(tabela, id, oque) {
  if (!await confirmar(`Excluir ${oque}? Fica registrado no histórico quem excluiu.`)) return;
  const { error } = await db.from(tabela).delete().eq('id', id); if (error) return erro(error);
  toast('Excluído.'); fecharModal(); render();
}

/* ---------- pacientes ---------- */
async function telaPacientes() {
  const main = $('#main');
  main.innerHTML = cabecalho('Pacientes', `<input class="search" id="busca" placeholder="Buscar paciente…" value="${esc(S.busca)}">` + (pode.lancar() ? `<button class="btn pri" id="novoP">${I.mais}Paciente</button>` : '')) + '<div class="card" id="lista"><div class="empty">Carregando…</div></div>';
  let all = [], from = 0;
  while (true) { const { data, error } = await db.from('pacientes_resumo').select('*').order('nome').range(from, from + 999); if (error) throw error; all = all.concat(data); if (data.length < 1000) break; from += 1000; }
  const desenhar = () => {
    const b = norm(S.busca);
    const rows = all.filter(p => (!b || norm(p.nome + ' ' + (p.cpf || '') + ' ' + (p.telefone || '') + ' ' + (p.responsavel || '') + ' ' + (p.telefone2 || '') + ' ' + (p.mae || '') + ' ' + (p.pai || '')).includes(b)) && (p.ativo || b));
    const lim = rows.slice(0, 300);
    $('#lista').innerHTML = `<div class="listhead"><span>${rows.length} pacientes${rows.length > 300 ? ' (mostrando 300; use a busca)' : ''}</span><span>Total recebido <b>${R(rows.reduce((s, p) => s + N(p.total), 0))}</b></span></div>` +
      (lim.length ? '<div class="list">' + lim.map(p => `<div class="it" data-id="${p.id}"><div class="d">${p.ultima ? dBR(p.ultima) : '—'}</div><div style="min-width:0"><div class="t">${esc(p.nome)} ${p.ativo ? '' : '<span class="tag gray">inativo</span>'}</div><div class="sub">${p.atendimentos} ${p.atendimentos === 1 ? 'lançamento' : 'lançamentos'}${p.telefone ? ' · ' + esc(p.telefone) : ''}</div></div><div class="val">${R(p.total)}</div></div>`).join('') + '</div>' : '<div class="empty">Nenhum paciente encontrado.</div>');
    document.querySelectorAll('#lista .it').forEach(el => el.onclick = () => fichaPaciente(all.find(p => p.id === el.dataset.id)));
  };
  desenhar();
  $('#busca').oninput = e => { S.busca = e.target.value; desenhar(); };
  $('#novoP') && ($('#novoP').onclick = () => fichaPaciente(null));
}
async function fichaPaciente(p) {
  const novo = !p, ed = novo ? pode.lancar() : pode.alterar();
  p = p || { ativo: true };
  let hist = [], agds = [];
  if (!novo) {
    const [e, g] = await Promise.all([db.from('entradas').select('data,descricao,valor,forma').eq('paciente', p.id).order('data', { ascending: false }),
      db.from('agendamentos').select('data,hora_ini,procedimento,situacao').eq('paciente', p.id).gte('data', hoje()).neq('situacao', 'desmarcado').order('data').order('hora_ini').limit(5)]);
    hist = e.data || []; agds = g.data || [];
  }
  const dis = ed ? '' : 'disabled';
  abrirModal(novo ? 'Novo paciente' : esc(p.nome), `
    <label class="f">Nome<input id="pNome" value="${esc(p.nome || '')}" ${dis}></label>
    <div class="grid g2"><label class="f">Telefone<input id="pTel" inputmode="tel" value="${esc(p.telefone || '')}" ${dis}></label><label class="f">CPF<input id="pCpf" inputmode="numeric" value="${esc(p.cpf || '')}" ${dis}></label></div>
    <div class="grid g2"><label class="f">Nascimento<input id="pNasc" type="date" value="${p.nascimento || ''}" ${dis}></label><label class="f">Responsável<input id="pResp" value="${esc(p.responsavel || '')}" ${dis}></label></div>
    <div class="grid g2"><label class="f">Outro telefone<input id="pTel2" inputmode="tel" value="${esc(p.telefone2 || '')}" ${dis}></label><label class="f">CEP<input id="pCep" inputmode="numeric" value="${esc(p.cep || '')}" ${dis}></label></div>
    <div class="grid g2"><label class="f">Rua<input id="pRua" value="${esc(p.rua || '')}" ${dis}></label><label class="f">Número<input id="pNum" value="${esc(p.numero || '')}" ${dis}></label></div>
    <div class="grid g2"><label class="f">Bairro<input id="pBairro" value="${esc(p.bairro || '')}" ${dis}></label><label class="f">Cidade<input id="pCidade" value="${esc(p.cidade || '')}" ${dis}></label></div>
    <div class="grid g2"><label class="f">Nome do pai<input id="pPai" value="${esc(p.pai || '')}" ${dis}></label><label class="f">Nome da mãe<input id="pMae" value="${esc(p.mae || '')}" ${dis}></label></div>
    <label class="f">Observação<input id="pObs" value="${esc(p.obs || '')}" ${dis}></label>
    ${!novo && pode.alterar() ? `<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="pAtivo" style="width:auto;min-height:0" ${p.ativo ? 'checked' : ''}> Ativo (aparece na lista ao lançar)</label>` : ''}
    ${!novo ? `<div><h3 style="font-size:16px;margin:6px 0">Lançamentos · ${R(hist.reduce((s, h) => s + N(h.valor), 0))}</h3>${hist.length ? `<div class="scroll" style="max-height:240px"><table class="t"><tbody>${hist.map(h => `<tr><td>${dBR(h.data)}</td><td style="text-align:left;white-space:normal">${esc(h.descricao || '')}</td><td>${R(h.valor)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="note">Nenhum lançamento.</div>'}</div>` : ''}
    ${!novo ? `<div><h3 style="font-size:16px;margin:6px 0">Próximas consultas</h3>${agds.length ? agds.map(g => `<div class="note">${dataLonga(g.data)} às ${hm(g.hora_ini)}${g.procedimento ? ' · ' + esc(g.procedimento) : ''} · ${SITU[g.situacao]}</div>`).join('') : '<div class="note">Nenhuma consulta marcada.</div>'}</div>` : ''}
    <div class="pill-row">${pode.marcar() && !novo ? `<button class="btn" id="pAg">${I.agenda}Marcar consulta</button>` : ''}${pode.lancar() ? `<button class="btn" id="pLanc">${I.mais}Lançar entrada para este paciente</button>` : ''}</div>`,
    ed ? [{ t: 'Salvar', c: 'pri', f: async () => {
      const row = { nome: $('#pNome').value.trim(), telefone: $('#pTel').value.trim() || null, cpf: $('#pCpf').value.trim() || null, nascimento: $('#pNasc').value || null, responsavel: $('#pResp').value.trim() || null, obs: $('#pObs').value.trim() || null };
      for (const [k, id] of [['telefone2', 'pTel2'], ['cep', 'pCep'], ['rua', 'pRua'], ['numero', 'pNum'], ['bairro', 'pBairro'], ['cidade', 'pCidade'], ['pai', 'pPai'], ['mae', 'pMae']]) row[k] = $('#' + id).value.trim() || null;
      if (!row.nome) return toast('Informe o nome.', true);
      if ($('#pAtivo')) row.ativo = $('#pAtivo').checked;
      const { error } = novo ? await db.from('pacientes').insert(row) : await db.from('pacientes').update(row).eq('id', p.id);
      if (error) { if (/duplicate|unique/i.test(error.message)) return toast('Já existe um paciente com esse nome.', true); throw error; }
      await carregarPacientes(); toast('Paciente salvo.'); fecharModal(); if (S.view === 'pacientes') render();
    } }] : [],
    !novo && pode.alterar() && !hist.length ? [{ t: 'Excluir', c: 'danger', f: () => excluir('pacientes', p.id, 'este paciente') }] : []);
  $('#pAg') && ($('#pAg').onclick = () => formConsulta(null, { data: hoje(), hora_ini: '08:00', pacientes: { nome: p.nome } }));
  $('#pLanc') && ($('#pLanc').onclick = () => { if (novo && !$('#pNome').value.trim()) return toast('Informe o nome.', true); const nome = novo ? $('#pNome').value.trim() : p.nome; formEntrada(); $('#ePessoa').value = nome; $('#ePessoa').dispatchEvent(new Event('input')); });
}

/* ---------- demonstrativo ---------- */
/* ---------- Excel ---------- */
async function precisaXLSX() { for (let i = 0; i < 30 && !window.XLSX; i++) await new Promise(r => setTimeout(r, 200)); if (!window.XLSX) throw new Error('Não foi possível carregar o gerador de Excel. Verifique a internet.'); }
function baixarXLSX(abas, nome) { const wb = XLSX.utils.book_new(); abas.forEach(([n, linhas]) => { const ws = XLSX.utils.json_to_sheet(linhas); ws['!cols'] = Object.keys(linhas[0] || {}).map(k => ({ wch: Math.max(10, k.length + 2) })); XLSX.utils.book_append_sheet(wb, ws, n); }); XLSX.writeFile(wb, nome); }
const linhaE = r => ({ Data: dBR(r.data), Tipo: r.tipo, Atendimento: r.tipo === 'Odontológico' ? atendTxt(r.atendimento, r.convenio) : '', 'Paciente/Pessoa': r.pacientes?.nome || r.pessoa || '', 'Descrição': r.descricao || '', 'Valor de tabela (R$)': r.desconto_pct > 0 ? N(r.valor_tabela) : N(r.valor), 'Desconto (%)': N(r.desconto_pct), 'Valor (R$)': N(r.valor), 'Forma de pagamento': r.forma || '', 'Observação': r.obs || '' });
const linhaS = r => ({ 'Mês': mesNome(r.competencia.slice(0, 7)), Data: dBR(r.data), Categoria: r.categoria, Credor: r.credor || '', 'Descrição': r.descricao || '', 'Valor (R$)': N(r.valor), 'Forma de pagamento': r.forma || '', Parcelamento: r.parcelas || '', 'Observação': r.obs || '' });
async function exportarMes(tab, data) { try { await precisaXLSX(); baixarXLSX([[tab === 'entradas' ? 'Entradas' : 'Saídas', data.map(tab === 'entradas' ? linhaE : linhaS)]], `Oralis ${tab} ${S.mes}.xlsx`); } catch (e) { erro(e); } }
async function exportarAno(linhas, t) {
  try {
    await precisaXLSX();
    const ini = S.ano + '-01-01', fim = (S.ano + 1) + '-01-01';
    const [e, s] = await Promise.all([db.from('entradas').select('*, pacientes(nome)').gte('competencia', ini).lt('competencia', fim).order('data'), db.from('saidas').select('*').gte('competencia', ini).lt('competencia', fim).order('data')]);
    if (e.error) throw e.error; if (s.error) throw s.error;
    const dem = linhas.map(r => ({ 'Mês': mesNome(r.ym), 'Entradas': r.ent, 'Saídas': r.sai, 'Valor bruto': r.bruto, [`Profissional ${pct()}%`]: r.prof, [`Caixa ${100 - pct()}%`]: r.caixa, 'Caixa acumulado': r.acum ?? '' }));
    dem.push({ 'Mês': 'Total', 'Entradas': t.ent, 'Saídas': t.sai, 'Valor bruto': t.bruto, [`Profissional ${pct()}%`]: t.prof, [`Caixa ${100 - pct()}%`]: t.caixa, 'Caixa acumulado': '' });
    baixarXLSX([['Demonstrativo', dem], ['Entradas', e.data.map(linhaE)], ['Saídas', s.data.map(linhaS)]], `Oralis ${S.ano}.xlsx`);
  } catch (err) { erro(err); }
}

/* ---------- ajustes ---------- */
async function abaProcs() {
  const [{ data }, pr, cv] = await Promise.all([db.from('procedimentos').select('*').order('nome'), db.from('procedimento_precos').select('*'), db.from('convenios').select('*').order('ordem').order('nome')]);
  S.procs = data || []; S.precos = pr.data || []; S.convs = cv.data || [];
  const convs = S.convs.filter(c => c.ativo), preco = (p, c) => S.precos.find(x => x.procedimento === p.id && x.convenio === c.id);
  const col = `grid-template-columns:minmax(140px,1fr) repeat(${convs.length + 1},minmax(86px,auto))`;
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>${S.procs.length} procedimentos · o valor do atendimento escolhido é sugerido ao lançar e ao agendar</span>${pode.cadastros() ? `<button class="btn sm pri" id="nv">${I.mais}Novo</button>` : ''}</div>
    <div class="it proc-cab" style="${col};cursor:default"><div>Procedimento</div><div class="val">Particular</div>${convs.map(c => `<div class="val">${esc(c.nome)}</div>`).join('')}</div>
    <div class="list">${S.procs.map(p => `<div class="it" data-id="${p.id}" style="${col}"><div class="t">${esc(p.nome)} ${p.ativo ? '' : '<span class="tag gray">inativo</span>'}<small style="display:block;color:var(--muted);font-weight:400">${p.duracao_min ? p.duracao_min + ' min' : 'duração padrão'}</small></div><div class="val">${p.valor_padrao != null ? R(p.valor_padrao) : '<span class="note">—</span>'}</div>${convs.map(c => { const x = preco(p, c); return `<div class="val">${x ? R(x.valor) : '<span class="note">—</span>'}</div>`; }).join('')}</div>`).join('')}</div></div>
    <div class="card pad" style="margin-top:12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:220px"><b>Desconto máximo no Particular: ${descMax()}%</b><div class="note">Vale ao lançar o pagamento de uma consulta e numa nova entrada. Acima disso o Oralis não deixa lançar.</div></div>${pode.cadastros() ? '<button class="btn sm" id="dMax">Mudar</button>' : ''}</div>
    <p class="note" style="margin-top:12px">Cortesia e Social não têm valor: essas consultas não geram lançamento de entrada. Os convênios são cadastrados em Financeiro → Convênios.</p>`;
  const form = p => {
    if (!pode.cadastros()) return; p = p || { ativo: true };
    const todos = S.convs.filter(c => c.ativo || preco(p, c));
    abrirModal(p.id ? 'Procedimento' : 'Novo procedimento', `<label class="f">Nome<input id="xN" value="${esc(p.nome || '')}"></label>
      <label class="f">Duração na agenda (min)<input id="xDu" type="number" min="5" max="600" step="5" placeholder="${duracaoPadrao()}" value="${p.duracao_min || ''}"></label>
      <div style="font-size:13px;font-weight:600;color:var(--muted)">Valor por atendimento (R$)</div>
      <div class="grid g2"><label class="f">Particular<input id="xV" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(p.valor_padrao)}"></label>
      ${todos.map(c => `<label class="f">${esc(c.nome)}${c.ativo ? '' : ' (inativo)'}<input data-pc="${c.id}" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(p.id ? preco(p, c)?.valor : null)}"></label>`).join('')}</div>
      <span class="h" style="font-size:12px;color:var(--muted)">Deixe em branco quando não houver valor definido.</span>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${p.ativo ? 'checked' : ''}> Ativo</label>`,
      [{ t: 'Salvar', c: 'pri', f: async () => {
        const lv = el => { const t = el.value.trim(); if (!t) return null; const v = parseValor(t); return isNaN(v) || v < 0 ? NaN : v; };
        const v = lv($('#xV')); if (Number.isNaN(v)) return toast('Confira o valor Particular.', true);
        const du = Math.round(+$('#xDu').value) || null; if (du && (du < 5 || du > 600)) return toast('A duração deve ficar entre 5 e 600 minutos.', true);
        const pcs = [...document.querySelectorAll('[data-pc]')].map(el => ({ convenio: el.dataset.pc, valor: lv(el) }));
        if (pcs.some(x => Number.isNaN(x.valor))) return toast('Confira os valores dos convênios.', true);
        const row = { nome: $('#xN').value.trim(), valor_padrao: v, duracao_min: du, ativo: $('#xA').checked }; if (!row.nome) return toast('Informe o nome.', true);
        const { data: sv, error } = p.id ? await db.from('procedimentos').update(row).eq('id', p.id).select('id').single() : await db.from('procedimentos').insert(row).select('id').single(); if (error) throw error;
        const up = pcs.filter(x => x.valor != null).map(x => ({ procedimento: sv.id, convenio: x.convenio, valor: x.valor })), del = pcs.filter(x => x.valor == null).map(x => x.convenio);
        if (up.length) { const { error: e2 } = await db.from('procedimento_precos').upsert(up); if (e2) throw e2; }
        if (del.length) { const { error: e3 } = await db.from('procedimento_precos').delete().eq('procedimento', sv.id).in('convenio', del); if (e3) throw e3; }
        fecharModal(); toast('Salvo.'); abaProcs(); } }],
      p.id ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir este procedimento da lista? Os lançamentos antigos não mudam.')) return; const { error } = await db.from('procedimentos').delete().eq('id', p.id); if (error) return erro(error); toast('Excluído.'); abaProcs(); } }] : []);
  };
  $('#nv') && ($('#nv').onclick = () => form());
  $('#dMax') && ($('#dMax').onclick = () => abrirModal('Desconto máximo', `<label class="f">Desconto máximo no Particular (%)<input id="xDm" type="number" min="0" max="100" step="1" value="${descMax()}"></label>`,
    [{ t: 'Salvar', c: 'pri', f: async () => { const v = Math.round(+$('#xDm').value); if (!(v >= 0 && v <= 100)) return toast('Use um número de 0 a 100.', true); await salvarConfig([['desconto_max', v]]); fecharModal(); toast('Limite salvo.'); abaProcs(); } }]));
  document.querySelectorAll('#aba .list .it').forEach(el => el.onclick = () => form(S.procs.find(p => p.id === el.dataset.id)));
}
async function abaConvenios() {
  const { data, error } = await db.from('convenios').select('*').order('ordem').order('nome'); if (error) throw error; S.convs = data || [];
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>${S.convs.length} ${S.convs.length === 1 ? 'convênio' : 'convênios'}</span>${pode.cadastros() ? `<button class="btn sm pri" id="nv">${I.mais}Novo</button>` : ''}</div><div class="list">${S.convs.map(c => `<div class="it" data-id="${c.id}" style="grid-template-columns:1fr auto"><div class="t">${esc(c.nome)}</div><div>${c.ativo ? '<span class="tag">ativo</span>' : '<span class="tag gray">inativo</span>'}</div></div>`).join('') || '<div class="empty">Nenhum convênio.</div>'}</div></div>
    <p class="note" style="margin-top:12px">Os convênios ativos aparecem no campo Atendimento da consulta e da entrada. Os preços de cada convênio ficam em Financeiro → Procedimentos.</p>`;
  const form = c => {
    if (!pode.cadastros()) return; c = c || { ativo: true, ordem: S.convs.length + 1 };
    abrirModal(c.id ? 'Convênio' : 'Novo convênio', `<label class="f">Nome<input id="xN" value="${esc(c.nome || '')}"></label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${c.ativo ? 'checked' : ''}> Ativo</label>${c.id ? '<div class="note">Inativo: deixa de aparecer para novas consultas e lançamentos; os antigos continuam com ele.</div>' : ''}`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const row = { nome: $('#xN').value.trim(), ativo: $('#xA').checked, ordem: c.ordem }; if (!row.nome) return toast('Informe o nome.', true); const { error } = c.id ? await db.from('convenios').update(row).eq('id', c.id) : await db.from('convenios').insert(row); if (error) throw /duplicate|23505/.test(error.message) ? new Error('Já existe um convênio com esse nome.') : error; fecharModal(); toast('Salvo.'); abaConvenios(); } }],
      c.id ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir este convênio? Só é possível se nenhuma consulta ou entrada usar ele; se já foi usado, deixe-o inativo.')) return; const { error } = await db.from('convenios').delete().eq('id', c.id); if (error) return erro(error); toast('Excluído.'); abaConvenios(); } }] : []);
  };
  $('#nv') && ($('#nv').onclick = () => form());
  document.querySelectorAll('#aba .it').forEach(el => el.onclick = () => form(S.convs.find(c => c.id === el.dataset.id)));
}
async function abaFeriados() {
  const { data, error } = await db.from('feriados').select('*').order('mes').order('dia'); if (error) throw error;
  S.feriados = data || []; FER_CACHE = {};
  const y = S.ferAno || new Date().getFullYear(), ed = pode.cadastros(), dis = ed ? '' : 'disabled';
  const lista = feriadosAnoTodos(y);
  $('#aba').innerHTML = `<div class="card pad" style="margin-bottom:12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <div class="mes"><button data-fa="-1" aria-label="Ano anterior">‹</button><b style="min-width:60px;text-align:center">${y}</b><button data-fa="1" aria-label="Próximo ano">›</button></div>
      <label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="fFac" style="width:auto;min-height:0" ${S.cfg.feriados_facultativos !== false ? 'checked' : ''} ${dis}> Mostrar pontos facultativos (Carnaval, Cinzas e Corpus Christi)</label>
      <span style="flex:1"></span>${ed ? `<button class="btn sm pri" id="fNovo">${I.mais}Novo feriado</button>` : ''}</div>
    <div class="card"><div class="listhead"><span>${lista.filter(f => !f.oculto).length} feriados em ${y} · aparecem na agenda e geram aviso ao marcar consulta</span></div><div class="list">
    ${lista.map(f => `<div class="it" ${f.local ? `data-fid="${f.id}"` : ''} style="grid-template-columns:70px 1fr auto;${f.local ? '' : 'cursor:default'}${f.oculto ? ';opacity:.55' : ''}"><div class="d">${dCurto(f.data)}<small style="display:block;color:var(--muted)">${DIAS_C[diaSem(f.data)]}</small></div><div class="t">${esc(f.nome)} <span class="tag ${f.tipo === 'nacional' ? '' : f.tipo === 'facultativo' ? 'gray' : 'warn'}">${FER_TIPO[f.tipo]}</span>${f.local && S.feriados.find(x => x.id === f.id)?.ano ? ' <span class="tag gray">só em ' + y + '</span>' : ''}</div>
      <div>${f.local ? (ed ? '<span class="note">editar ›</span>' : '') : `<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-ocu="${f.data}|${esc(f.nome)}" style="width:auto;min-height:0" ${f.oculto ? '' : 'checked'} ${dis}> mostrar</label>`}</div></div>`).join('')}</div></div>
    <p class="note" style="margin-top:12px">Os feriados nacionais e os pontos facultativos são calculados sozinhos para cada ano (inclusive Carnaval, Sexta-feira Santa e Corpus Christi). Os de Morrinhos e os que você incluir ficam na lista e podem ser editados. Quando um decreto mudar a data num ano, abra o feriado e use "Mudar a data só em ${y}".</p>`;
  document.querySelectorAll('[data-fa]').forEach(b => b.onclick = () => { S.ferAno = y + +b.dataset.fa; abaFeriados(); });
  $('#fFac').onchange = async e => { try { await salvarConfig([['feriados_facultativos', e.target.checked]]); S.cfg.feriados_facultativos = e.target.checked; FER_CACHE = {}; abaFeriados(); } catch (er) { erro(er); } };
  document.querySelectorAll('[data-ocu]').forEach(c => c.onchange = async () => { const k = c.dataset.ocu; let o = (S.cfg.feriados_ocultos || []).filter(x => x !== k); if (!c.checked) o.push(k); try { await salvarConfig([['feriados_ocultos', o]]); S.cfg.feriados_ocultos = o; FER_CACHE = {}; abaFeriados(); } catch (er) { erro(er); } });
  const form = f => {
    if (!ed) return; f = f || { tipo: 'municipal', ativo: true };
    const recorrente = !f.ano;
    abrirModal(f.id ? 'Feriado' : 'Novo feriado', `<label class="f">Nome<input id="xN" value="${esc(f.nome || '')}" placeholder="Ex.: Aniversário da cidade"></label>
      <div class="grid g3"><label class="f">Dia<input id="xD" type="number" min="1" max="31" value="${f.dia || ''}"></label><label class="f">Mês<select id="xM">${MESES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label class="f">Tipo<select id="xT">${['municipal', 'estadual', 'outro'].map(t => `<option value="${t}" ${f.tipo === t ? 'selected' : ''}>${FER_TIPO[t]}</option>`).join('')}</select></label></div>
      <label class="f">Vale<select id="xR"><option value="">Todo ano</option><option value="${f.ano || y}" ${f.ano ? 'selected' : ''}>Só em ${f.ano || y}</option></select></label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${f.ativo ? 'checked' : ''}> Mostrar na agenda</label>
      ${f.id && recorrente && (f.pula_anos || []).length ? `<div class="note">Data fixa não vale em: ${f.pula_anos.join(', ')}.</div>` : ''}`,
      [{ t: 'Salvar', c: 'pri', f: async () => {
        const row = { nome: $('#xN').value.trim(), dia: +$('#xD').value, mes: +$('#xM').value, tipo: $('#xT').value, ano: $('#xR').value ? +$('#xR').value : null, ativo: $('#xA').checked };
        if (!row.nome) return toast('Informe o nome.', true);
        if (!(row.dia >= 1 && row.dia <= 31) || dataDe(`2024-${String(row.mes).padStart(2, '0')}-${String(row.dia).padStart(2, '0')}`).getDate() !== row.dia) return toast('Confira o dia e o mês.', true);
        const { error } = f.id ? await db.from('feriados').update(row).eq('id', f.id) : await db.from('feriados').insert(row); if (error) throw error;
        fecharModal(); toast('Salvo.'); abaFeriados(); } }],
      f.id ? [...(recorrente ? [{ t: `Mudar a data só em ${y}`, f: async () => {
        const padrao = `${y}-${String(f.mes).padStart(2, '0')}-${String(f.dia).padStart(2, '0')}`;
        abrirModal(`Mudar a data em ${y}`, `<p style="margin:0">"${esc(f.nome)}" costuma ser em ${dCurto(padrao)}. Escolha a data em que ele vai valer só em ${y} (por exemplo, quando um decreto transferir o feriado). Nos outros anos continua igual.</p><label class="f">Nova data<input type="date" id="xNd" min="${y}-01-01" max="${y}-12-31" value="${padrao}"></label>`,
          [{ t: 'Mudar', c: 'pri', f: async () => {
            const nd = $('#xNd').value; if (!nd || nd.slice(0, 4) !== String(y)) return toast(`Escolha uma data em ${y}.`, true);
            const { error: e1 } = await db.from('feriados').insert({ nome: f.nome, dia: +nd.slice(8, 10), mes: +nd.slice(5, 7), ano: y, tipo: f.tipo }); if (e1) throw e1;
            const { error: e2 } = await db.from('feriados').update({ pula_anos: [...new Set([...(f.pula_anos || []), y])] }).eq('id', f.id); if (e2) throw e2;
            fecharModal(); toast(`Em ${y}, "${f.nome}" fica em ${dCurto(nd)}.`); abaFeriados(); } }]);
      } }] : []),
        { t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar(`Excluir o feriado "${esc(f.nome)}"${recorrente ? ' de todos os anos' : ''}?`)) return; const { error } = await db.from('feriados').delete().eq('id', f.id); if (error) return erro(error); toast('Excluído.'); abaFeriados(); } }] : []);
  };
  $('#fNovo') && ($('#fNovo').onclick = () => form());
  document.querySelectorAll('[data-fid]').forEach(el => el.onclick = () => form(S.feriados.find(x => x.id === el.dataset.fid)));
}
async function abaCats() {
  const { data } = await db.from('categorias').select('*').order('tipo').order('nome'); S.cats = data || [];
  const bloco = (tipo, tit) => `<div class="card" style="margin-bottom:12px"><div class="listhead"><span>${tit}</span>${pode.cadastros() ? `<button class="btn sm" data-nv="${tipo}">${I.mais}Nova</button>` : ''}</div><div class="list">${S.cats.filter(c => c.tipo === tipo).map(c => `<div class="it" data-id="${c.id}" style="grid-template-columns:1fr auto"><div class="t">${esc(c.nome)}</div><div>${c.ativo ? '<span class="tag">ativa</span>' : '<span class="tag gray">inativa</span>'}</div></div>`).join('')}</div></div>`;
  $('#aba').innerHTML = bloco('saida', 'Categorias de saída') + bloco('entrada', 'Tipos de entrada');
  const form = c => {
    if (!pode.cadastros()) return;
    abrirModal(c.id ? 'Categoria' : 'Nova categoria', `<label class="f">Nome<input id="xN" value="${esc(c.nome || '')}"></label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${c.ativo !== false ? 'checked' : ''}> Ativa</label>${c.id ? '<div class="note">Renomear muda só a lista; lançamentos antigos mantêm o nome que tinham.</div>' : ''}`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const row = { nome: $('#xN').value.trim(), ativo: $('#xA').checked, tipo: c.tipo }; if (!row.nome) return toast('Informe o nome.', true); const { error } = c.id ? await db.from('categorias').update(row).eq('id', c.id) : await db.from('categorias').insert(row); if (error) throw error; fecharModal(); toast('Salvo.'); abaCats(); } }]);
  };
  document.querySelectorAll('[data-nv]').forEach(b => b.onclick = () => form({ tipo: b.dataset.nv }));
  document.querySelectorAll('#aba .it').forEach(el => el.onclick = () => form(S.cats.find(c => c.id === el.dataset.id)));
}
async function abaFormas() {
  const { data } = await db.from('formas_pagamento').select('*').order('ordem'); S.formas = data || [];
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>Formas de pagamento</span>${pode.cadastros() ? `<button class="btn sm" id="nv">${I.mais}Nova</button>` : ''}</div><div class="list">${S.formas.map(f => `<div class="it" data-n="${esc(f.nome)}" style="grid-template-columns:1fr auto"><div class="t">${esc(f.nome)}</div><div>${f.ativo ? '<span class="tag">ativa</span>' : '<span class="tag gray">inativa</span>'}</div></div>`).join('')}</div></div>`;
  $('#nv') && ($('#nv').onclick = () => abrirModal('Nova forma de pagamento', `<label class="f">Nome<input id="xN"></label>`, [{ t: 'Salvar', c: 'pri', f: async () => { const nome = $('#xN').value.trim(); if (!nome) return; const { error } = await db.from('formas_pagamento').insert({ nome, ordem: S.formas.length + 1 }); if (error) throw error; fecharModal(); abaFormas(); } }]));
  if (pode.cadastros()) document.querySelectorAll('#aba .it').forEach(el => el.onclick = async () => { const f = S.formas.find(x => x.nome === el.dataset.n); const { error } = await db.from('formas_pagamento').update({ ativo: !f.ativo }).eq('nome', f.nome); if (error) return erro(error); toast(f.ativo ? 'Desativada.' : 'Ativada.'); abaFormas(); });
}
async function abaFixas() {
  const { data, error } = await db.from('recorrentes').select('*').order('dia'); if (error) throw error;
  const tot = data.filter(r => r.ativo).reduce((s, r) => s + N(r.valor), 0);
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>Despesas que se repetem todo mês · ${R(tot)}/mês</span><span class="pill-row">${pode.cadastros() ? `<button class="btn sm" id="ger">Gerar no mês…</button><button class="btn sm pri" id="nv">${I.mais}Nova</button>` : ''}</span></div>
    ${data.length ? `<div class="list">${data.map(r => `<div class="it" data-id="${r.id}"><div class="d">dia ${r.dia}</div><div style="min-width:0"><div class="t">${esc(r.credor || r.descricao || r.categoria)} ${r.ativo ? '' : '<span class="tag gray">pausada</span>'}</div><div class="sub"><span class="tag">${esc(r.categoria)}</span> ${esc(r.credor ? r.descricao || '' : '')}</div></div><div class="val out">${R(r.valor)}</div></div>`).join('')}</div>` : '<div class="empty">Cadastre aqui o aluguel, salários, marketing e outras contas fixas. Depois, com um toque, o Oralis lança todas no mês (sem duplicar as que já foram lançadas).</div>'}</div>`;
  const form = r => {
    if (!pode.cadastros()) return; r = r || { dia: 5, ativo: true, forma: 'Pix' };
    abrirModal(r.id ? 'Despesa fixa' : 'Nova despesa fixa', `
      <div class="grid g2"><label class="f">Categoria<select id="xC">${opts(S.cats.filter(c => c.tipo === 'saida' && c.ativo).map(c => c.nome), r.categoria, 'Escolha…')}</select></label><label class="f">Valor (R$)<input id="xV" inputmode="decimal" value="${fmtValorInput(r.valor)}"></label></div>
      <label class="f">Credor<input id="xCr" value="${esc(r.credor || '')}"></label><label class="f">Descrição<input id="xD" value="${esc(r.descricao || '')}"></label>
      <div class="grid g2"><label class="f">Dia do pagamento<input id="xDia" type="number" min="1" max="28" value="${r.dia}"></label><label class="f">Forma<select id="xF">${opts(S.formas.filter(f => f.ativo).map(f => f.nome), r.forma, '—')}</select></label></div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${r.ativo ? 'checked' : ''}> Ativa</label>`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const row = { categoria: $('#xC').value, valor: parseValor($('#xV').value), credor: $('#xCr').value.trim() || null, descricao: $('#xD').value.trim() || null, dia: Math.min(28, Math.max(1, +$('#xDia').value || 5)), forma: $('#xF').value || null, ativo: $('#xA').checked }; if (!row.categoria || !(row.valor > 0)) return toast('Informe categoria e valor.', true); const { error } = r.id ? await db.from('recorrentes').update(row).eq('id', r.id) : await db.from('recorrentes').insert(row); if (error) throw error; fecharModal(); toast('Salvo.'); abaFixas(); } }],
      r.id ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir esta despesa fixa? As saídas já lançadas continuam.')) return; const { error } = await db.from('recorrentes').delete().eq('id', r.id); if (error) return erro(error); toast('Excluída.'); abaFixas(); } }] : []);
  };
  $('#nv') && ($('#nv').onclick = () => form());
  $('#ger') && ($('#ger').onclick = () => abrirModal('Gerar despesas fixas', `<label class="f">Mês<input type="month" id="gM" value="${mesAtual()}"></label><div class="note">Lança as despesas fixas ativas nesse mês, na data do dia combinado. As que já existirem no mês (mesma categoria, credor e descrição) não são lançadas de novo.</div>`,
    [{ t: 'Gerar', c: 'pri', f: async () => { const { data: n, error } = await db.rpc('gerar_recorrentes', { p_mes: $('#gM').value + '-01' }); if (error) throw error; fecharModal(); toast(n ? `${n} saída(s) lançada(s).` : 'Nada novo para lançar nesse mês.'); } }]));
  document.querySelectorAll('#aba .it').forEach(el => el.onclick = () => form(data.find(r => r.id === el.dataset.id)));
}
async function abaHistorico() {
  const { data, error } = await db.from('historico').select('*').order('em', { ascending: false }).limit(200); if (error) throw error;
  const nomes = { entradas: 'Entrada', saidas: 'Saída', pacientes: 'Paciente', procedimentos: 'Procedimento', convenios: 'Convênio', feriados: 'Feriado', recorrentes: 'Despesa fixa', perfis: 'Pessoa', categorias: 'Categoria', agendamentos: 'Agenda' };
  const ign = ['id', 'criado_em', 'criado_por', 'atualizado_em', 'competencia', 'paciente', 'entrada'];
  const rotulo = r => { const o = r.depois || r.antes || {}; return o.nome || o.pessoa || o.credor || o.descricao || o.categoria || (o.hora_ini ? (o.tipo === 'bloqueio' ? 'bloqueio ' : '') + dBR(o.data) + ' ' + hm(o.hora_ini) + (o.procedimento ? ' · ' + o.procedimento : '') : '') || ''; };
  const dif = r => {
    if (r.acao !== 'alteração') { const o = r.depois || r.antes || {}; return [o.data ? dBR(o.data) : '', o.valor ? R(o.valor) : '', o.descricao || '', o.nivel ? 'nível: ' + (NIVEIS[o.nivel] || o.nivel) : ''].filter(Boolean).map(esc).join(' · '); }
    return Object.keys(r.depois || {}).filter(k => !ign.includes(k) && JSON.stringify(r.antes[k]) !== JSON.stringify(r.depois[k])).map(k => `${esc(k)}: <b>${esc(fmtH(k, r.antes[k]))}</b> → <b>${esc(fmtH(k, r.depois[k]))}</b>`).join(' · ');
  };
  const fmtH = (k, v) => v == null || v === '' ? '(vazio)' : k === 'valor' ? R(v) : k === 'data' ? dBR(v) : k === 'nivel' ? (NIVEIS[v] || v) : k === 'situacao' ? (SITU[v] || v) : /^hora_/.test(k) ? hm(v) : String(v);
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>Últimas 200 alterações</span></div>${data.length ? `<div class="list">${data.map(r => `<div class="it" style="grid-template-columns:120px 1fr;cursor:default"><div class="d">${new Date(r.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}</div><div style="min-width:0"><div><b>${esc(r.usuario_nome || 'Sistema')}</b> · <span class="tag ${r.acao === 'exclusão' ? 'acc' : r.acao === 'inclusão' ? '' : 'warn'}">${r.acao}</span> ${nomes[r.tabela] || r.tabela} ${esc(rotulo(r))}</div><div class="diff">${dif(r)}</div></div></div>`).join('')}</div>` : '<div class="empty">Nenhuma alteração registrada ainda. Os dados importados da planilha não aparecem aqui.</div>'}</div>`;
}

/* =====================================================================
   AGENDA — consultas e bloqueios da Dra. Ana Clara
   ===================================================================== */
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const DIAS_C = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const SITU = { agendado: 'Agendado', confirmado: 'Confirmado', atendido: 'Atendido', faltou: 'Faltou', desmarcado: 'Desmarcado' };
const CORES_PADRAO = { agendado: '#7a5e8b', confirmado: '#2f9e5a', atendido: '#c4467a', faltou: '#d64545', desmarcado: '#9a8fa3', bloqueio: '#5b6b8c' };
const NOMES_COR = { ...SITU, bloqueio: 'Horário bloqueado' };
const corSit = s => { const c = (S.cfg.agenda_cores || {})[s]; return /^#[0-9a-f]{6}$/i.test(c || '') ? c : CORES_PADRAO[s]; };
const hm = t => (t || '').slice(0, 5);
const aMin = t => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const deMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const isoDe = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dataDe = iso => new Date(iso + 'T12:00:00');
const somaDias = (iso, n) => { const d = dataDe(iso); d.setDate(d.getDate() + n); return isoDe(d); };
const diaSem = iso => dataDe(iso).getDay();
const inicioSemana = iso => somaDias(iso, -((diaSem(iso) + 6) % 7)); // semana começa na segunda
const dataLonga = iso => { const d = dataDe(iso); return DIAS[d.getDay()].replace('-feira', '') + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()]; };
const duracaoPadrao = () => N(S.cfg.agenda_duracao) || 30;
const abre = () => aMin(S.cfg.clinica_abre || '07:00'), fecha = () => aMin(S.cfg.clinica_fecha || '21:00');
const PPM = 1.8; // pixels por minuto na grade

async function carregarHorarios() {
  const { data, error } = await db.from('agenda_horarios').select('*').order('dia'); if (error) throw error;
  S.horarios = data || []; return S.horarios;
}
const horarioDia = iso => (S.horarios || []).find(h => h.dia === diaSem(iso));
// faixas em que a profissional atende num dia (em minutos)
function faixasDia(iso) {
  const h = horarioDia(iso); if (!h || !h.disponivel) return [];
  const a = aMin(hm(h.inicio)), f = aMin(hm(h.fim));
  if (h.almoco_ini && h.almoco_fim) return [[a, aMin(hm(h.almoco_ini))], [aMin(hm(h.almoco_fim)), f]].filter(x => x[1] > x[0]);
  return [[a, f]];
}
const dentroDoHorario = (iso, ini, fim) => faixasDia(iso).some(([a, f]) => ini >= a && fim <= f);

async function telaAgenda() {
  if (!S.agDia) S.agDia = hoje();
  if (!S.agModo) S.agModo = window.innerWidth > 820 ? 'semana' : 'dia';
  if (S.agModo === 'mes') return telaAgendaMes();
  const semana = S.agModo === 'semana';
  const ini = semana ? inicioSemana(S.agDia) : S.agDia, fim = semana ? somaDias(ini, 6) : S.agDia;
  const titulo = semana ? `${dataDe(ini).getDate()} ${MESES[dataDe(ini).getMonth()].slice(0, 3)} – ${dataDe(fim).getDate()} ${MESES[dataDe(fim).getMonth()].slice(0, 3)}` : dataLonga(S.agDia);
  const extra = `<div class="ag-ctl">
      <div class="mes"><button data-ad="-1" aria-label="Anterior">‹</button><b class="ag-tit">${titulo}</b><button data-ad="1" aria-label="Próximo">›</button></div>
      <button class="btn sm" id="agHoje">Hoje</button>
      ${segModoAgenda()}
      ${pode.marcar() ? `<button class="btn sm" id="agBloq">Bloquear horário</button><button class="btn sm pri" id="agNova">${I.mais}Consulta</button>` : ''}
    </div>`;
  $('#main').innerHTML = cabecalho('Agenda', extra) + `<div class="ag-lay"><div class="card" id="agWrap"><div class="empty">Carregando…</div></div>
    ${ladoAgenda()}</div>`;
  ligarLadoAgenda(semana ? ini : S.agDia, semana ? fim : S.agDia);
  document.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => { S.agDia = somaDias(S.agDia, +b.dataset.ad * (semana ? 7 : 1)); render(); });
  $('#agNova') && ($('#agNova').onclick = () => formConsulta(null, { data: semana && (S.agDia < ini || S.agDia > fim) ? ini : S.agDia }));

  const [, ag] = await Promise.all([carregarHorarios(), db.from('agendamentos').select('*, pacientes(nome,telefone,telefone2)').gte('data', ini).lte('data', fim).order('data').order('hora_ini')]);
  if (ag.error) throw ag.error;
  const todos = ag.data || [];
  S.agLista = todos.filter(a => a.situacao !== 'desmarcado');
  const desm = todos.filter(a => a.tipo === 'consulta' && a.situacao === 'desmarcado');
  let dias = [];
  for (let d = ini; d <= fim; d = somaDias(d, 1)) dias.push(d);
  if (semana) dias = dias.filter(d => faixasDia(d).length || S.agLista.some(a => a.data === d) || d === hoje());

  // limites da grade: funcionamento da clínica, ampliado se houver consulta fora dele
  let gIni = abre(), gFim = fecha();
  S.agLista.forEach(a => { gIni = Math.min(gIni, aMin(hm(a.hora_ini))); gFim = Math.max(gFim, aMin(hm(a.hora_fim))); });
  gIni = Math.floor(gIni / 60) * 60; gFim = Math.ceil(gFim / 60) * 60;
  const alt = (gFim - gIni) * PPM;

  const consultas = S.agLista.filter(a => a.tipo === 'consulta' && a.situacao !== 'desmarcado');
  const resumoTxt = `${consultas.length} ${consultas.length === 1 ? 'consulta' : 'consultas'}` + (consultas.length ? ` · ${consultas.filter(a => a.situacao === 'confirmado').length} confirmadas · ${consultas.filter(a => a.situacao === 'atendido').length} atendidas` : '');

  const horas = []; for (let m = gIni; m < gFim; m += 60) horas.push(m);
  const coluna = d => {
    const livres = faixasDia(d);
    // sombra das horas em que a profissional não atende
    let sombras = '', cur = gIni;
    livres.forEach(([a, f]) => { if (a > cur) sombras += `<div class="ag-off" style="top:${(cur - gIni) * PPM}px;height:${(a - cur) * PPM}px"></div>`; cur = Math.max(cur, f); });
    if (cur < gFim) sombras += `<div class="ag-off" style="top:${(cur - gIni) * PPM}px;height:${(gFim - cur) * PPM}px">${!livres.length && cur === gIni ? '<span>Não atende</span>' : ''}</div>`;
    // consultas do dia lado a lado quando se sobrepõem
    const itens = S.agLista.filter(a => a.data === d).map(a => ({ a, i: aMin(hm(a.hora_ini)), f: aMin(hm(a.hora_fim)) })).sort((x, y) => x.i - y.i || y.f - x.f);
    const grupos = []; let g = null;
    itens.forEach(x => { if (!g || x.i >= g.fim) { g = { itens: [], fim: x.f }; grupos.push(g); } g.itens.push(x); g.fim = Math.max(g.fim, x.f); });
    grupos.forEach(gr => { const lanes = []; gr.itens.forEach(x => { let l = lanes.findIndex(e => e <= x.i); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = x.f; x.l = l; }); gr.itens.forEach(x => x.n = lanes.length); });
    const blocos = itens.map(({ a, i, f, l, n }) => {
      const h = (f - i) * PPM, linhas = Math.floor((h - 6) / 15), cls = a.tipo === 'bloqueio' ? 'bloq' : a.situacao;
      const nome = a.tipo === 'bloqueio' ? (a.obs || 'Horário bloqueado') : (a.pacientes?.nome || 'Paciente');
      return `<button class="ag-ev ${cls}" data-ag="${a.id}" style="--c:${corSit(a.tipo === 'bloqueio' ? 'bloqueio' : a.situacao)};top:${(i - gIni) * PPM}px;height:${Math.max(h, 18)}px;left:calc(${l * 100 / n}% + 2px);width:calc(${100 / n}% - 4px)" title="${esc(hm(a.hora_ini) + ' ' + nome + (a.procedimento ? ' · ' + a.procedimento : '') + (a.atendimento ? ' · ' + atendTxt(a.atendimento, a.convenio) : ''))}">
        <b>${hm(a.hora_ini)}${n === 1 ? '–' + hm(a.hora_fim) : ''}</b><span class="n">${esc(nome)}</span>${linhas >= 3 && a.procedimento ? `<span class="p">${esc(a.procedimento)}</span>` : ''}${a.tipo === 'consulta' && a.situacao !== 'agendado' && linhas >= (a.procedimento ? 4 : 3) ? `<i>${SITU[a.situacao]}</i>` : ''}</button>`;
    }).join('');
    const agora = d === hoje() ? (() => { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); return m >= gIni && m <= gFim ? `<div class="ag-agora" style="top:${(m - gIni) * PPM}px"></div>` : ''; })() : '';
    return `<div class="ag-col${feriadosDo(d).length ? ' fer' : ''}" data-dia="${d}" style="height:${alt}px">${horas.map(m => `<div class="ag-linha" style="top:${(m - gIni) * PPM}px"></div><div class="ag-linha meia" style="top:${(m + 30 - gIni) * PPM}px"></div>`).join('')}${sombras}${agora}${blocos}</div>`;
  };

  $('#agWrap').innerHTML = `<div class="listhead"><span>${resumoTxt}</span></div>
    <div class="ag-scroll"><div class="ag-grade" style="--ncol:${dias.length}">
      <div class="ag-cab"><div></div>${dias.map(d => `<div class="${d === hoje() ? 'hoje' : ''}${feriadosDo(d).length ? ' fer' : ''}"${semana ? ` data-vd="${d}"` : ''}><small>${DIAS_C[diaSem(d)]}</small><b>${dataDe(d).getDate()}</b>${feriadosDo(d).length ? `<em class="ag-fer" title="${esc(feriadoTxt(d))}">${esc(feriadosDo(d)[0].nome)}</em>` : ''}</div>`).join('')}</div>
      <div class="ag-corpo"><div class="ag-horas" style="height:${alt}px">${horas.map(m => `<span style="top:${(m - gIni) * PPM}px">${deMin(m)}</span>`).join('')}</div>${dias.map(coluna).join('')}</div>
    </div></div>
    ${!dias.length ? '<div class="empty">A profissional não atende nesta semana.</div>' : ''}
    ${desm.length ? `<div class="ag-desm"><span>Desmarcadas:</span> ${desm.map(a => `<button class="tag gray" style="--c:${corSit('desmarcado')}" data-dm="${a.id}">${semana ? dCurto(a.data) + ' ' : ''}${hm(a.hora_ini)} ${esc(a.pacientes?.nome || '')}</button>`).join(' ')}</div>` : ''}`;
  document.querySelectorAll('[data-dm]').forEach(b => b.onclick = () => formConsulta(desm.find(a => a.id === b.dataset.dm)));

  document.querySelectorAll('[data-vd]').forEach(el => el.onclick = () => { S.agDia = el.dataset.vd; S.agModo = 'dia'; render(); });
  document.querySelectorAll('.ag-ev').forEach(el => el.onclick = e => { e.stopPropagation(); const a = S.agLista.find(x => x.id === el.dataset.ag); a.tipo === 'bloqueio' ? formBloqueio(a) : formConsulta(a); });
  if (pode.marcar()) document.querySelectorAll('.ag-col').forEach(col => col.onclick = e => {
    if (e.target.closest('.ag-ev')) return;
    const y = e.clientY - col.getBoundingClientRect().top, m = gIni + Math.floor(y / PPM / 15) * 15;
    formConsulta(null, { data: col.dataset.dia, hora_ini: deMin(m) });
  });
  // rola até o horário de início do expediente (ou até agora, se for hoje)
  const sc = $('.ag-scroll'); if (sc && dias.length) { const prim = Math.min(...dias.map(d => faixasDia(d)[0]?.[0] ?? 1440), ...S.agLista.filter(x => dias.includes(x.data)).map(x => aMin(hm(x.hora_ini)))); sc.scrollTop = Math.max(0, ((prim < 1440 ? prim : 480) - 30 - gIni) * PPM); }
}

/* ----- partes comuns da agenda ----- */
function segModoAgenda() {
  const m = S.agModo;
  return `<div class="seg mini"><button data-am="dia" class="${m === 'dia' ? 'on' : ''}">Dia</button><button data-am="semana" class="${m === 'semana' ? 'on' : ''}">Semana</button><button data-am="mes" class="${m === 'mes' ? 'on' : ''}">Mês</button></div>`;
}
function ladoAgenda() {
  return `<aside class="ag-lado"><details class="card ag-calc" id="agCalc" ${window.innerWidth > 1100 ? 'open' : ''}><summary>${I.agenda}<span>Calendário</span></summary><div id="agCal"></div></details>
      <div class="card pad ag-cores"><div class="ag-cores-h"><h3>Situações</h3>${pode.cadastros() ? '<button class="btn sm ghost" id="agCores">Mudar cores</button>' : ''}</div>
      ${Object.entries(SITU).map(([k, n]) => `<div class="ag-sw"><i style="background:${corSit(k)}"></i>${n}</div>`).join('')}<div class="ag-sw"><i class="bl" style="--c:${corSit('bloqueio')}"></i>Horário bloqueado</div><div class="ag-sw"><i class="fe"></i>Feriado</div></div></aside>`;
}
function ligarLadoAgenda(selIni, selFim) {
  $('#agCores') && ($('#agCores').onclick = formCores);
  if (!S.calMes || S.calDe !== S.agDia) { S.calMes = S.agDia.slice(0, 7); S.calDe = S.agDia; }
  miniCal(selIni, selFim).catch(erro);
  $('#agHoje').onclick = () => { S.agDia = hoje(); render(); };
  document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { S.agModo = b.dataset.am; render(); });
  $('#agBloq') && ($('#agBloq').onclick = () => formBloqueio(null, { data: S.agDia }));
}

/* ----- visão por mês ----- */
async function telaAgendaMes() {
  const ym = S.agDia.slice(0, 7), prim = ym + '-01', ultimo = somaDias(fimMes(ym), -1);
  const ini = inicioSemana(prim), fim = somaDias(inicioSemana(ultimo), 6);
  const extra = `<div class="ag-ctl">
      <div class="mes"><button data-ad="-1" aria-label="Mês anterior">‹</button><b class="ag-tit" style="text-transform:capitalize">${mesNome(ym)}</b><button data-ad="1" aria-label="Próximo mês">›</button></div>
      <button class="btn sm" id="agHoje">Hoje</button>
      ${segModoAgenda()}
      ${pode.marcar() ? `<button class="btn sm" id="agBloq">Bloquear horário</button><button class="btn sm pri" id="agNova">${I.mais}Consulta</button>` : ''}
    </div>`;
  $('#main').innerHTML = cabecalho('Agenda', extra) + `<div class="ag-lay"><div class="card" id="agWrap"><div class="empty">Carregando…</div></div>${ladoAgenda()}</div>`;
  ligarLadoAgenda(prim, ultimo);
  document.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => { const n = somaMes(ym, +b.dataset.ad); S.agDia = n === mesAtual() ? hoje() : n + '-01'; render(); });
  $('#agNova') && ($('#agNova').onclick = () => formConsulta(null, { data: S.agDia }));

  const [, ag] = await Promise.all([carregarHorarios(), db.from('agendamentos').select('*, pacientes(nome,telefone,telefone2)').gte('data', ini).lte('data', fim).neq('situacao', 'desmarcado').order('data').order('hora_ini')]);
  if (ag.error) throw ag.error;
  S.agLista = ag.data || [];
  const cons = S.agLista.filter(a => a.tipo === 'consulta' && a.data.slice(0, 7) === ym);
  const MAX = window.innerWidth <= 820 ? 2 : 4;
  const cel = []; for (let d = ini; d <= fim; d = somaDias(d, 1)) cel.push(d);
  const celula = d => {
    const it = S.agLista.filter(a => a.data === d), fer = feriadosDo(d), off = !faixasDia(d).length;
    const linhas = it.slice(0, MAX).map(a => {
      const bl = a.tipo === 'bloqueio', nome = bl ? (a.obs || 'Bloqueado') : (a.pacientes?.nome || 'Paciente');
      return `<button class="am-ev${bl ? ' bl' : ''}" data-ag="${a.id}" style="--c:${corSit(bl ? 'bloqueio' : a.situacao)}" title="${esc(hm(a.hora_ini) + '–' + hm(a.hora_fim) + ' ' + nome + (a.procedimento ? ' · ' + a.procedimento : '') + (a.atendimento ? ' · ' + atendTxt(a.atendimento, a.convenio) : '') + (bl ? '' : ' · ' + SITU[a.situacao]))}"><b>${hm(a.hora_ini)}</b> ${esc(nome)}</button>`;
    }).join('');
    return `<div class="am-d${d.slice(0, 7) !== ym ? ' fora' : ''}${d === hoje() ? ' hoje' : ''}${fer.length ? ' fer' : ''}${off ? ' off' : ''}" data-md="${d}">
      <div class="am-h"><span class="am-n">${dataDe(d).getDate()}</span>${fer.length ? `<em title="${esc(feriadoTxt(d))}">${esc(fer[0].nome)}</em>` : ''}</div>
      ${linhas}${it.length > MAX ? `<button class="am-mais" data-md2="${d}">+${it.length - MAX}<span class="am-o"> ${it.length - MAX === 1 ? 'outra' : 'outras'}</span></button>` : ''}</div>`;
  };
  $('#agWrap').innerHTML = `<div class="listhead"><span>${cons.length} ${cons.length === 1 ? 'consulta' : 'consultas'} em ${mesNome(ym)} · ${cons.filter(a => a.situacao === 'atendido').length} atendidas</span><span class="note">Toque num dia para abrir a visão do dia</span></div>
    <div class="am-g">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(x => `<div class="am-w">${x}</div>`).join('')}${cel.map(celula).join('')}</div>`;
  document.querySelectorAll('[data-md]').forEach(el => el.onclick = e => { if (e.target.closest('.am-ev')) return; S.agDia = el.dataset.md; S.agModo = 'dia'; render(); });
  document.querySelectorAll('.am-ev').forEach(el => el.onclick = e => { e.stopPropagation(); const a = S.agLista.find(x => x.id === el.dataset.ag); a.tipo === 'bloqueio' ? formBloqueio(a) : formConsulta(a); });
}

/* ----- consulta ----- */
async function formConsulta(a, pre) {
  const novo = !a, ed = pode.marcar(), dis = ed ? '' : 'disabled';
  a = a || Object.assign({ data: hoje(), hora_ini: '08:00', situacao: 'agendado', tipo: 'consulta' }, pre || {});
  const ini = hm(a.hora_ini), fim = hm(a.hora_fim) || deMin(aMin(ini) + duracaoPadrao());
  const procs = S.procs.filter(p => p.ativo);
  let entrada = null;
  if (!novo && a.situacao === 'atendido') {
    const { data } = await db.from('entradas').select('id,valor,forma,data,agendamento').or(`agendamento.eq.${a.id}${a.entrada ? ',id.eq.' + a.entrada : ''}`);
    if (data?.length) entrada = { valor: data.reduce((t, e) => t + N(e.valor), 0), forma: [...new Set(data.map(e => e.forma).filter(Boolean))].join(', '), qtd: data.length };
  }
  const linhaProc = n => `<div class="proc-r"><input class="cProcI" list="dlProcA" autocomplete="off" placeholder="Procedimento" value="${esc(n || '')}" ${dis}>${ed ? '<button type="button" class="btn sm ghost proc-x" aria-label="Tirar procedimento">×</button>' : ''}</div>`;
  const corpo = `
    <label class="f">Paciente<input id="cPac" list="dlPacA" autocomplete="off" value="${esc(a.pacientes?.nome || '')}" ${dis}><span class="h" id="hPac"></span></label>
    <datalist id="dlPacA">${S.pacs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>
    <div class="f"><span>Procedimentos</span><div id="cProcs" class="procs-l">${(listaProcs(a).length ? listaProcs(a) : ['']).map(linhaProc).join('')}</div>${ed ? `<button type="button" class="btn sm ghost" id="cProcAdd" style="justify-self:start">${I.mais}Adicionar procedimento</button>` : ''}</div>
    <datalist id="dlProcA">${procs.map(p => `<option value="${esc(p.nome)}">${p.duracao_min ? p.duracao_min + ' min' : ''}</option>`).join('')}</datalist>
    ${camposAtend('c', a.atendimento, a.convenio, dis, true)}<div class="note" id="cPreco" style="margin-top:-6px"></div>
    <div class="grid g3"><label class="f">Data<input type="date" id="cData" value="${a.data}" ${dis}></label><label class="f">Início<input type="time" step="300" id="cIni" value="${ini}" ${dis}></label><label class="f">Fim<input type="time" step="300" id="cFim" value="${fim}" ${dis}></label></div>
    <div class="note" id="cAviso"></div>
    ${!novo ? `<div><div style="font-size:13px;font-weight:600;color:var(--muted);margin-bottom:6px">Situação</div><div class="seg sit" id="cSit">${Object.entries(SITU).map(([k, n]) => `<button type="button" data-s="${k}" style="--c:${corSit(k)}" class="${k === a.situacao ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div></div>` : ''}
    <label class="f">Observação<input id="cObs" value="${esc(a.obs || '')}" ${dis}></label>
    ${!novo && a.situacao === 'atendido' ? `<div class="ag-acoes">
      ${a.situacao === 'atendido' ? (entrada ? `<span class="tag ok">Pagamento lançado: ${R(entrada.valor)}${entrada.qtd > 1 ? ` (${entrada.qtd} lançamentos)` : ''}${entrada.forma ? ' · ' + esc(entrada.forma) : ''}</span>` : semFinanceiro(a.atendimento) ? `<span class="tag gray">${ATEND[a.atendimento]}: sem lançamento financeiro</span>` : pode.lancar() ? `<button class="btn sm" id="cPag">${I.mais}Lançar pagamento</button>` : '') : ''}
    </div>` : ''}
    ${!novo ? `<div class="note">Marcado em ${new Date(a.criado_em).toLocaleString('pt-BR')}</div>` : ''}
    ${!ed ? '<div class="note warn">Seu nível de acesso só permite ver a agenda.</div>' : ''}`;
  abrirModal(novo ? 'Nova consulta' : 'Consulta', corpo, ed ? [{ t: novo ? 'Marcar consulta' : 'Salvar', c: 'pri', f: () => salvarConsulta(a, novo) }] : [],
    !novo && pode.excluirAg() ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir esta consulta da agenda? Para manter o registro de que o paciente desmarcou, use a situação "Desmarcado".')) return; const { error } = await db.from('agendamentos').delete().eq('id', a.id); if (error) return erro(error); toast('Consulta excluída.'); render(); } }] : []);
  let sit = a.situacao, fimMexido = !novo;
  document.querySelectorAll('#cSit button').forEach(b => b.onclick = () => { sit = b.dataset.s; document.querySelectorAll('#cSit button').forEach(x => x.classList.toggle('on', x === b)); });
  formConsulta.sit = () => sit;
  const avisos = () => {
    const d = $('#cData').value, i = aMin($('#cIni').value), f = aMin($('#cFim').value), msgs = [];
    const nm = $('#cPac').value.trim();
    $('#hPac').textContent = nm && !acharPaciente(nm) ? 'Paciente novo: será cadastrado ao salvar.' : '';
    if (d && i != null && f != null) {
      if (f <= i) msgs.push('O fim precisa ser depois do início.');
      else if (!faixasDia(d).length) msgs.push(`A profissional não atende ${DIAS[diaSem(d)].toLowerCase()}.`);
      else if (!dentroDoHorario(d, i, f)) msgs.push('Fora do horário de atendimento (ou no almoço).');
    }
    if (d && feriadosDo(d).length) msgs.unshift('Feriado: ' + feriadoTxt(d) + '.');
    $('#cAviso').textContent = msgs.join(' '); $('#cAviso').className = 'note' + (msgs.length ? ' warn' : '');
  };
  // o fim fica por conta de quem marca: ao mudar o início, só mantém a mesma duração
  let iniAnt = $('#cIni').value;
  $('#cIni').onchange = () => { const dur = Math.max(5, (aMin($('#cFim').value) ?? aMin(iniAnt) + duracaoPadrao()) - aMin(iniAnt)); if ($('#cIni').value) $('#cFim').value = deMin(Math.min(1439, aMin($('#cIni').value) + dur)); iniAnt = $('#cIni').value; avisos(); };
  $('#cFim').onchange = () => { fimMexido = true; avisos(); };
  $('#cData').onchange = avisos; $('#cPac').oninput = avisos; avisos();
  const mostraPreco = () => { const { atendimento: at, convenio: cv } = lerAtend('c'), el = $('#cPreco'); if (!el) return;
    if (semFinanceiro(at)) { el.textContent = `${ATEND[at]}: não gera lançamento de entrada.`; return; }
    const ps = lerProcs(); if (!ps.length || !at || (at === 'convenio' && !cv)) { el.textContent = ''; return; }
    const vs = ps.map(n => [n, precoProc(n, at, cv)]), tot = vs.reduce((t, [, v]) => t + N(v), 0);
    el.textContent = `Valor ${at === 'convenio' ? 'no ' + convNome(cv) : 'particular'}: ` + vs.map(([n, v]) => `${n} ${v != null ? R(v) : '(sem valor)'}`).join(' + ') + (vs.length > 1 ? ` = ${R(tot)}` : ''); };
  const ligarProcs = () => { document.querySelectorAll('.cProcI').forEach(i => i.onchange = mostraPreco); document.querySelectorAll('.proc-x').forEach(b => b.onclick = () => { if (document.querySelectorAll('.proc-r').length > 1) b.closest('.proc-r').remove(); else b.closest('.proc-r').querySelector('input').value = ''; mostraPreco(); }); };
  $('#cProcAdd') && ($('#cProcAdd').onclick = () => { $('#cProcs').insertAdjacentHTML('beforeend', linhaProc('')); ligarProcs(); [...document.querySelectorAll('.cProcI')].pop().focus(); });
  ligarAtend('c', mostraPreco); ligarProcs(); mostraPreco();
  $('#cPag') && ($('#cPag').onclick = () => lancarPagamento(a));
}

const lerProcs = () => [...document.querySelectorAll('.cProcI')].map(i => i.value.trim()).filter(Boolean);
async function salvarConsulta(a, novo) {
  const nome = $('#cPac').value.trim(), data = $('#cData').value, hi = $('#cIni').value, hf = $('#cFim').value;
  if (!nome) return toast('Informe o paciente.', true);
  if (!data || !hi || !hf) return toast('Informe a data e os horários.', true);
  if (aMin(hf) <= aMin(hi)) return toast('O fim precisa ser depois do início.', true);
  const at = lerAtend('c'), procs = lerProcs(), proc = procs.join(' + ') || null, obs = ($('#cObs')?.value || '').trim() || null; // lidos antes do aviso de encaixe, que fecha o formulário
  if (!at.atendimento && (novo || a.atendimento)) return toast('Escolha o atendimento: Particular, Convênio, Cortesia ou Social.', true);
  if (at.atendimento === 'convenio' && !at.convenio) return toast('Escolha o convênio.', true);
  const sit = novo ? 'agendado' : formConsulta.sit();
  // conflitos com outras consultas ou bloqueios
  const { data: mesmoDia, error: e1 } = await db.from('agendamentos').select('id,tipo,hora_ini,hora_fim,obs,situacao,pacientes(nome)').eq('data', data); if (e1) throw e1;
  const choques = (mesmoDia || []).filter(x => x.id !== a.id && x.situacao !== 'desmarcado' && aMin(hm(x.hora_ini)) < aMin(hf) && aMin(hm(x.hora_fim)) > aMin(hi));
  const avisos = [];
  if (choques.length) avisos.push('Já existe neste horário: ' + choques.map(x => `${hm(x.hora_ini)}–${hm(x.hora_fim)} ${x.tipo === 'bloqueio' ? 'bloqueio' + (x.obs ? ' (' + x.obs + ')' : '') : x.pacientes?.nome || ''}`).map(esc).join('; ') + '.');
  if (sit !== 'desmarcado' && !dentroDoHorario(data, aMin(hi), aMin(hf))) avisos.push('O horário fica fora do atendimento da profissional (ou no almoço).');
  if (sit !== 'desmarcado' && feriadosDo(data).length && (novo || data !== a.data)) avisos.push('Este dia é feriado: ' + esc(feriadoTxt(data)) + '.');
  if (avisos.length && !await confirmar(avisos.join('<br><br>') + '<br><br>Marcar assim mesmo (encaixe)?', 'Marcar assim mesmo')) { const vals = { data, hora_ini: hi, hora_fim: hf, procedimento: proc, procedimentos: procs, obs, situacao: sit, ...at, pacientes: { ...(a.pacientes || {}), nome } }; novo ? formConsulta(null, vals) : formConsulta({ ...a, ...vals }); return; }
  let p = acharPaciente(nome);
  if (!p) { const { data: np, error } = await db.from('pacientes').insert({ nome }).select('id,nome,ativo').single(); if (error) throw error; p = np; S.pacs.push(p); S.pacs.sort((x, y) => x.nome.localeCompare(y.nome)); }
  const row = { data, hora_ini: hi, hora_fim: hf, tipo: 'consulta', paciente: p.id, procedimento: proc, procedimentos: procs.length ? procs : null, situacao: sit, obs, atendimento: at.atendimento, convenio: at.convenio };
  const q = novo ? db.from('agendamentos').insert(row).select('*, pacientes(nome,telefone,telefone2)').single() : db.from('agendamentos').update(row).eq('id', a.id).select('*, pacientes(nome,telefone,telefone2)').single();
  const { data: salvo, error } = await q; if (error) throw error;
  fecharModal(); toast(novo ? 'Consulta marcada.' : 'Consulta salva.');
  S.agDia = data; if (S.view === 'inicio') render();
  if (sit === 'atendido' && a.situacao !== 'atendido' && !salvo.entrada && pode.lancar() && !semFinanceiro(salvo.atendimento)) lancarPagamento(salvo);
}

// Ao marcar Atendido: um lançamento por procedimento, com desconto em % só no Particular
function lancarPagamento(a) {
  if (semFinanceiro(a.atendimento)) return;
  const at = a.atendimento || 'particular', cv = a.convenio || null, part = at === 'particular', mx = descMax();
  const formas = S.formas.filter(f => f.ativo).map(f => f.nome);
  const linha = n => { const v = precoProc(n, at, cv); return `<div class="pg-r"><input class="pgN" list="dlProcP" autocomplete="off" placeholder="Procedimento" value="${esc(n || '')}" aria-label="Procedimento">
    <input class="pgV money" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(v)}" aria-label="Valor">
    ${part ? `<input class="pgD" type="number" min="0" max="${mx}" step="1" placeholder="% desc." aria-label="Desconto em %">` : '<span class="pg-sd">—</span>'}
    <b class="pgF"></b><button type="button" class="btn sm ghost pg-x" aria-label="Tirar">×</button></div>`; };
  const procs = listaProcs(a).length ? listaProcs(a) : [''];
  abrirModal('Lançar pagamento', `<div class="note">${esc(a.pacientes?.nome || '')} · consulta de ${dBR(a.data)} às ${hm(a.hora_ini)} · <b>${esc(atendTxt(at, cv))}</b></div>
    <datalist id="dlProcP">${S.procs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>
    <div class="pg-cab"><span>Procedimento</span><span>Valor (R$)</span><span>Desconto (%)</span><span>Cobrado</span><span></span></div>
    <div id="pgL">${procs.map(linha).join('')}</div>
    <button type="button" class="btn sm ghost" id="pgAdd" style="justify-self:start">${I.mais}Adicionar procedimento</button>
    <div class="pg-tot" id="pgTot"></div>
    <div class="note">${part ? `Desconto em % sobre o valor de cada procedimento, até ${mx}%.` : 'No convênio vale o valor da tabela, sem desconto.'} Cada procedimento vira um lançamento em Entradas.</div>
    <div class="grid g2"><label class="f">Data do pagamento<input type="date" id="pgData" value="${hoje()}"></label><label class="f">Forma de pagamento<select id="pgForma">${opts(formas, 'Pix', '—')}</select></label></div>
    <label class="f">Observação<input id="pgObs" value="Consulta de ${dBR(a.data)} às ${hm(a.hora_ini)}"></label>`,
    [{ t: 'Lançar pagamento', c: 'pri', f: async () => {
      const it = [...document.querySelectorAll('.pg-r')].map(r => ({ nome: r.querySelector('.pgN').value.trim(), base: parseValor(r.querySelector('.pgV').value), d: part ? N(r.querySelector('.pgD').value) : 0 })).filter(x => x.nome || x.base > 0);
      if (!it.length) return toast('Informe ao menos um procedimento.', true);
      if (it.some(x => !x.nome)) return toast('Informe o nome de cada procedimento.', true);
      if (it.some(x => !(x.base > 0))) return toast('Informe o valor de cada procedimento.', true);
      if (it.some(x => x.d < 0 || x.d > mx)) return toast(`O desconto vai de 0 a ${mx}%.`, true);
      const data = $('#pgData').value; if (!data) return toast('Informe a data.', true);
      const rows = it.map(x => ({ data, tipo: 'Odontológico', paciente: a.paciente, descricao: x.nome, valor: aplicaDesc(x.base, x.d), valor_tabela: x.d > 0 ? x.base : null, desconto_pct: x.d > 0 ? x.d : null, forma: $('#pgForma').value || null, obs: $('#pgObs').value.trim() || null, atendimento: at, convenio: cv, agendamento: a.id }));
      const { data: sv, error } = await db.from('entradas').insert(rows).select('id'); if (error) throw error;
      const { error: e2 } = await db.from('agendamentos').update({ entrada: sv[0].id }).eq('id', a.id); if (e2) throw e2;
      fecharModal(); toast(rows.length > 1 ? `${rows.length} lançamentos feitos em Entradas.` : 'Pagamento lançado.'); render();
    } }]);
  const conta = () => { let tot = 0, desc = 0;
    document.querySelectorAll('.pg-r').forEach(r => { const b = parseValor(r.querySelector('.pgV').value), d = part ? N(r.querySelector('.pgD').value) : 0, ok = b > 0, f = ok ? aplicaDesc(b, Math.min(Math.max(d, 0), 100)) : 0;
      r.querySelector('.pgF').textContent = ok ? R(f) : '—'; r.classList.toggle('erro', part && (d < 0 || d > mx)); if (ok) { tot += f; desc += b - f; } });
    $('#pgTot').innerHTML = `Total a receber: <b>${R(tot)}</b>${desc > 0 ? ` <span>· descontos ${R(desc)}</span>` : ''}`; };
  const ligar = () => { document.querySelectorAll('.pg-r input').forEach(i => i.oninput = conta);
    document.querySelectorAll('.pgN').forEach(i => i.onchange = () => { const v = precoProc(i.value, at, cv), vi = i.closest('.pg-r').querySelector('.pgV'); if (v != null && !vi.value) vi.value = fmtValorInput(v); conta(); });
    document.querySelectorAll('.pg-x').forEach(b => b.onclick = () => { if (document.querySelectorAll('.pg-r').length > 1) b.closest('.pg-r').remove(); conta(); }); };
  $('#pgAdd').onclick = () => { $('#pgL').insertAdjacentHTML('beforeend', linha('')); ligar(); conta(); };
  ligar(); conta();
  toast('Consulta atendida. Confira valores e descontos e lance o pagamento.');
}

/* ----- bloqueio (folga, feriado, curso, compromisso) ----- */
function formBloqueio(a, pre) {
  const novo = !a, ed = pode.marcar(), dis = ed ? '' : 'disabled';
  a = a || Object.assign({ data: hoje(), tipo: 'bloqueio' }, pre || {});
  const diaTodo = novo || (aMin(hm(a.hora_ini)) <= abre() && aMin(hm(a.hora_fim)) >= fecha());
  const corpo = `
    <label class="f">Motivo<input id="bMot" placeholder="Ex.: folga, feriado, curso, consulta médica" value="${esc(a.obs || '')}" ${dis}></label>
    <div class="grid g2"><label class="f">${novo ? 'De' : 'Data'}<input type="date" id="bIni" value="${a.data}" ${dis}></label>${novo ? `<label class="f">Até<input type="date" id="bFim" value="${a.data}" ${dis}><span class="h">Para vários dias seguidos (férias, por exemplo).</span></label>` : ''}</div>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="bTodo" style="width:auto;min-height:0" ${diaTodo ? 'checked' : ''} ${dis}> O dia inteiro</label>
    <div class="grid g2" id="bHoras"><label class="f">Das<input type="time" step="300" id="bHi" value="${hm(a.hora_ini) || '12:00'}" ${dis}></label><label class="f">Até<input type="time" step="300" id="bHf" value="${hm(a.hora_fim) || '13:00'}" ${dis}></label></div>`;
  abrirModal(novo ? 'Bloquear horário' : 'Horário bloqueado', corpo, ed ? [{ t: novo ? 'Bloquear' : 'Salvar', c: 'pri', f: async () => {
    const d1 = $('#bIni').value, d2 = novo ? $('#bFim').value || d1 : d1, todo = $('#bTodo').checked;
    const hi = todo ? deMin(abre()) : $('#bHi').value, hf = todo ? deMin(Math.min(1439, fecha())) : $('#bHf').value;
    if (!d1 || d2 < d1) return toast('Confira as datas.', true);
    if (aMin(hf) <= aMin(hi)) return toast('O fim precisa ser depois do início.', true);
    const base = { tipo: 'bloqueio', hora_ini: hi, hora_fim: hf, obs: $('#bMot').value.trim() || null, situacao: 'agendado', paciente: null };
    if (novo) {
      const linhas = []; for (let d = d1; d <= d2; d = somaDias(d, 1)) linhas.push({ ...base, data: d });
      if (linhas.length > 62) return toast('Bloqueie no máximo 2 meses de uma vez.', true);
      const { error } = await db.from('agendamentos').insert(linhas); if (error) throw error;
      const { data: choc } = await db.from('agendamentos').select('id').eq('tipo', 'consulta').neq('situacao', 'desmarcado').gte('data', d1).lte('data', d2).lt('hora_ini', hf).gt('hora_fim', hi);
      toast(choc?.length ? `Bloqueado. Atenção: ${choc.length} consulta(s) já marcada(s) nesse período.` : 'Horário bloqueado.', !!choc?.length);
    } else { const { error } = await db.from('agendamentos').update({ ...base, data: d1 }).eq('id', a.id); if (error) throw error; toast('Salvo.'); }
    fecharModal(); S.agDia = d1; render();
  } }] : [], !novo && pode.marcar() ? [{ t: 'Desbloquear', c: 'danger', f: async () => { const { error } = pode.excluirAg() ? await db.from('agendamentos').delete().eq('id', a.id) : await db.from('agendamentos').update({ situacao: 'desmarcado' }).eq('id', a.id); if (error) return erro(error); fecharModal(); toast('Horário liberado.'); render(); } }] : []);
  const t = () => $('#bHoras').classList.toggle('hide', $('#bTodo').checked); $('#bTodo').onchange = t; t();
}

/* ----- calendário do mês (ao lado da agenda) ----- */
async function miniCal(selIni, selFim) {
  const ym = S.calMes, prim = ym + '-01', ini = inicioSemana(prim), fimM = somaDias(fimMes(ym), -1), fim = somaDias(inicioSemana(fimM), 6);
  const { data, error } = await db.from('agendamentos').select('data').eq('tipo', 'consulta').neq('situacao', 'desmarcado').gte('data', ini).lte('data', fim);
  if (error) throw error;
  const qtd = {}; (data || []).forEach(r => qtd[r.data] = (qtd[r.data] || 0) + 1);
  const cel = []; for (let d = ini; d <= fim; d = somaDias(d, 1)) cel.push(d);
  const el = $('#agCal'); if (!el) return;
  el.innerHTML = `<div class="mc-h"><button data-cm="-1" aria-label="Mês anterior">‹</button><b>${mesNome(ym)}</b><button data-cm="1" aria-label="Próximo mês">›</button></div>
    <div class="mc-g">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<span class="mc-w">${x}</span>`).join('')}
    ${cel.map(d => `<button data-cd="${d}" class="mc-d${d.slice(0, 7) !== ym ? ' fora' : ''}${d === hoje() ? ' hoje' : ''}${d >= selIni && d <= selFim ? ' sel' : ''}${d === selIni ? ' s1' : ''}${d === selFim ? ' s2' : ''}${!faixasDia(d).length ? ' off' : ''}${feriadosDo(d).length ? ' fer' : ''}" title="${dataLonga(d)}${feriadosDo(d).length ? ' · ' + esc(feriadoTxt(d)) : ''}${qtd[d] ? ' · ' + qtd[d] + (qtd[d] === 1 ? ' consulta' : ' consultas') : ''}">${dataDe(d).getDate()}${qtd[d] ? '<i></i>' : ''}</button>`).join('')}</div>
    <div class="mc-r"><span><i class="hj"></i>Hoje</span><span><i class="pt"></i>Tem consulta</span><span><i class="fe"></i>Feriado</span></div>`;
  el.querySelectorAll('[data-cm]').forEach(b => b.onclick = e => { e.preventDefault(); S.calMes = somaMes(S.calMes, +b.dataset.cm); miniCal(selIni, selFim).catch(erro); });
  el.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { S.agDia = b.dataset.cd; S.calMes = S.agDia.slice(0, 7); S.calDe = S.agDia; if (window.innerWidth <= 1100) S.calAberto = false; render(); });
}

/* ----- cores das situações ----- */
function formCores() {
  if (!pode.cadastros()) return;
  abrirModal('Cores da agenda', `<div class="note">Escolha a cor de cada situação e dos horários bloqueados. Ela aparece nas consultas da agenda, para todas as pessoas.</div>
    ${Object.entries(NOMES_COR).map(([k, n]) => `<label class="cor-l"><input type="color" data-cor="${k}" value="${corSit(k)}"><span>${n}</span><em class="ag-ev-ex${k === 'bloqueio' ? ' bl' : ''}" style="--c:${corSit(k)}">${k === 'bloqueio' ? '12:00 Folga' : '08:00 Paciente'}</em></label>`).join('')}`,
    [{ t: 'Salvar cores', c: 'pri', f: async () => {
      const v = {}; document.querySelectorAll('[data-cor]').forEach(i => v[i.dataset.cor] = i.value);
      const { error } = await db.from('config').update({ valor: v }).eq('chave', 'agenda_cores'); if (error) throw error;
      S.cfg.agenda_cores = v; fecharModal(); toast('Cores salvas.'); render();
    } }],
    [{ t: 'Restaurar padrão', f: async () => { document.querySelectorAll('[data-cor]').forEach(i => { i.value = CORES_PADRAO[i.dataset.cor]; i.dispatchEvent(new Event('input')); }); } }]);
  document.querySelectorAll('[data-cor]').forEach(i => i.oninput = () => i.closest('label').querySelector('em').style.setProperty('--c', i.value));
}

/* ----- Ajustes → Horários ----- */
async function abaHorarios() {
  await carregarHorarios();
  const ed = pode.cadastros(), dis = ed ? '' : 'disabled';
  const linha = h => `<div class="hr-l ${h.disponivel ? '' : 'off'}" data-dia="${h.dia}">
      <div class="hr-dia">${DIAS[h.dia]}</div>
      <label class="sw"><input type="checkbox" data-k="disponivel" ${h.disponivel ? 'checked' : ''} ${dis}><span></span><em>${h.disponivel ? 'Sim' : 'Não'}</em></label>
      <label><small>Hora inicial</small><input type="time" step="300" data-k="inicio" value="${hm(h.inicio)}" ${dis}></label>
      <label class="alm"><small>Início do almoço</small><input type="time" step="300" data-k="almoco_ini" value="${hm(h.almoco_ini)}" ${dis}></label>
      <label class="alm"><small>Fim do almoço</small><input type="time" step="300" data-k="almoco_fim" value="${hm(h.almoco_fim)}" ${dis}></label>
      <label><small>Hora final</small><input type="time" step="300" data-k="fim" value="${hm(h.fim)}" ${dis}></label>
    </div>`;
  const ord = [1, 2, 3, 4, 5, 6, 0].map(d => S.horarios.find(h => h.dia === d)).filter(Boolean);
  $('#aba').innerHTML = `
    <div class="hr-top">
      <h3 style="margin:0;font-size:20px">Dias que a profissional atende</h3>
      <div class="card hr-func"><div class="ic">${I.relogio}</div><div><small>Funcionamento da clínica</small>
        <div class="hr-fx"><input type="time" step="300" id="fAbre" value="${hm(S.cfg.clinica_abre || '07:00')}" ${dis}> às <input type="time" step="300" id="fFecha" value="${hm(S.cfg.clinica_fecha || '21:00')}" ${dis}></div>
        <span>Este intervalo limita os horários da profissional e da agenda.</span></div></div>
    </div>
    <div class="card hr-tab"><div class="hr-l hr-h"><div>Dia da semana</div><div>Disponível?</div><div>Hora inicial</div><div class="alm">Início do almoço</div><div class="alm">Fim do almoço</div><div>Hora final</div></div>${ord.map(linha).join('')}</div>
    <div class="card pad grid" style="margin-top:12px;max-width:560px"><label class="f">Duração padrão de uma consulta (minutos)<input id="fDur" type="number" min="5" max="600" step="5" value="${duracaoPadrao()}" ${dis}><span class="h">Usada quando o procedimento não tem duração própria. A duração de cada procedimento fica em Ajustes → Procedimentos.</span></label></div>
    ${ed ? '<div style="margin-top:12px"><button class="btn pri" id="hrSalvar">Salvar horários</button></div>' : '<div class="note" style="margin-top:12px">Seu acesso não permite mudar os horários.</div>'}`;
  document.querySelectorAll('.hr-l [data-k=disponivel]').forEach(c => c.onchange = () => { const l = c.closest('.hr-l'); l.classList.toggle('off', !c.checked); l.querySelector('em').textContent = c.checked ? 'Sim' : 'Não'; });
  $('#hrSalvar') && ($('#hrSalvar').onclick = async () => {
    const fa = $('#fAbre').value, ff = $('#fFecha').value, dur = Math.round(+$('#fDur').value);
    if (!fa || !ff || aMin(ff) <= aMin(fa)) return toast('Confira o funcionamento da clínica.', true);
    if (!(dur >= 5 && dur <= 600)) return toast('A duração padrão deve ficar entre 5 e 600 minutos.', true);
    const linhas = [];
    for (const l of document.querySelectorAll('.hr-l[data-dia]')) {
      const v = k => l.querySelector(`[data-k=${k}]`), nome = DIAS[+l.dataset.dia];
      const r = { dia: +l.dataset.dia, disponivel: v('disponivel').checked, inicio: v('inicio').value || null, almoco_ini: v('almoco_ini').value || null, almoco_fim: v('almoco_fim').value || null, fim: v('fim').value || null };
      if (r.disponivel) {
        if (!r.inicio || !r.fim || aMin(r.fim) <= aMin(r.inicio)) return toast(`${nome}: confira a hora inicial e a final.`, true);
        if (aMin(r.inicio) < aMin(fa) || aMin(r.fim) > aMin(ff)) return toast(`${nome}: o horário precisa ficar dentro do funcionamento da clínica (${fa} às ${ff}).`, true);
        if (!!r.almoco_ini !== !!r.almoco_fim) return toast(`${nome}: preencha o início e o fim do almoço, ou deixe os dois em branco.`, true);
        if (r.almoco_ini && (aMin(r.almoco_fim) <= aMin(r.almoco_ini) || aMin(r.almoco_ini) <= aMin(r.inicio) || aMin(r.almoco_fim) >= aMin(r.fim))) return toast(`${nome}: o almoço precisa ficar dentro do horário do dia.`, true);
      } else if (!!r.almoco_ini !== !!r.almoco_fim) { r.almoco_ini = r.almoco_fim = null; }
      if (r.disponivel === false && r.inicio && r.fim && aMin(r.fim) <= aMin(r.inicio)) r.fim = null;
      linhas.push(r);
    }
    for (const [chave, valor] of [['clinica_abre', fa], ['clinica_fecha', ff], ['agenda_duracao', dur]]) { const { error } = await db.from('config').update({ valor }).eq('chave', chave); if (error) return erro(error); }
    for (const r of linhas) { const { error } = await db.from('agenda_horarios').update(r).eq('dia', r.dia); if (error) return erro(error); }
    await carregarBase(); toast('Horários salvos.'); abaHorarios();
  });
}
