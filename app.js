/* Oralis — controle financeiro do consultório da Dra. Ana Clara Modesto
   Criado por Alex Ferreira de Souza. */
'use strict';
const C = window.ORALIS_CONFIG;
const VERSAO_APP = '15/12/2026 16:50';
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
const pode = { ver: () => !!nivel, lancar: () => ['admin', 'gerente', 'operador'].includes(nivel), editar: () => ['admin', 'gerente'].includes(nivel), admin: () => nivel === 'admin', financeiro: () => ['admin', 'gerente', 'consulta'].includes(nivel) };
const pct = () => N(S.cfg.pct_profissional ?? 40);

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
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'
};

/* ---------- início ---------- */
document.addEventListener('DOMContentLoaded', iniciar);

async function iniciar() {
  ['#versaoApp', '#versaoLogin'].forEach(s => { const e = $(s); if (e) e.textContent = 'Versão ' + VERSAO_APP; });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // quando sair versão nova do app, recarrega uma vez sozinho para usá-la
    let recarregou = false; const tinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou || !tinha) return; recarregou = true; location.reload(); });
  }
  db = window.supabase.createClient(C.url, C.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  $('#btnSair').onclick = sair;
  $('#btnSenha').onclick = trocarSenha;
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
  $('#meName').textContent = eu.perfil.nome || eu.email;
  $('#meLevel').textContent = (eu.perfil.dono ? 'Dono do sistema · ' : '') + NIVEIS[nivel];
  await carregarBase();
  montarNav();
  ouvirMudancas();
  ir(pode.financeiro() ? 'inicio' : 'agenda');
}

async function carregarBase() {
  const [cfg, procs, cats, formas, pacs] = await Promise.all([
    db.from('config').select('*'), db.from('procedimentos').select('*').order('nome'),
    db.from('categorias').select('*').order('nome'), db.from('formas_pagamento').select('*').order('ordem'),
    carregarPacientes(true)
  ]);
  S.cfg = Object.fromEntries((cfg.data || []).map(r => [r.chave, r.valor]));
  S.procs = procs.data || []; S.cats = cats.data || []; S.formas = formas.data || [];
  carregarHorarios().catch(() => {});
  const nome = S.cfg.consultorio || 'Consultório';
  $('#sideClinic').textContent = nome; $('#authSub').textContent = nome;
}
async function carregarPacientes(silencioso) {
  let all = [], from = 0;
  while (true) { const { data, error } = await db.from('pacientes').select('id,nome,ativo').order('nome').range(from, from + 999); if (error) { if (!silencioso) erro(error); break; } all = all.concat(data); if (data.length < 1000) break; from += 1000; }
  S.pacs = all; return all;
}

/* ---------- navegação ---------- */
function telas() {
  const t = [];
  if (pode.financeiro()) t.push(['inicio', 'Início']);
  t.push(['agenda', 'Agenda']);
  t.push(['entradas', 'Entradas'], ['saidas', 'Saídas'], ['pacientes', 'Pacientes']);
  if (pode.financeiro()) t.push(['demo', 'Demonstrativo']);
  t.push(['ajustes', pode.editar() ? 'Ajustes' : 'Mais']);
  return t;
}
function montarNav() {
  const html = telas().map(([k, n]) => `<button class="nav" data-v="${k}">${I[k]}<span>${n}</span></button>`).join('');
  $('#navSide').innerHTML = html; $('#bottom').innerHTML = html;
  document.querySelectorAll('.nav').forEach(b => b.onclick = () => ir(b.dataset.v));
}
function ir(v) {
  S.view = v; S.busca = '';
  $('#main').classList.toggle('largo', v === 'agenda');
  document.querySelectorAll('.nav').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  window.scrollTo(0, 0);
  render();
}
function render() {
  const f = { inicio: telaInicio, agenda: telaAgenda, entradas: () => telaLancamentos('entradas'), saidas: () => telaLancamentos('saidas'), pacientes: telaPacientes, demo: telaDemo, ajustes: telaAjustes }[S.view];
  f && f().catch(erro);
}
function cabecalho(titulo, extra = '') {
  return `<div class="mobile-head"><img src="marca.png" alt=""><b>Oralis</b><span class="sp"></span><button type="button" class="tema" aria-label="Alternar modo claro e escuro" title="Modo claro / escuro" onclick="alternarTema()"><svg class="sol" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg><svg class="lua" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></button><button class="btn sm ghost" onclick="trocarSenha()">Senha</button><button class="btn sm ghost" onclick="sair()">Sair</button></div>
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, () => { clearTimeout(t); t = setTimeout(() => { if (!$('#modal').classList.contains('hide') || S.view !== 'agenda') return; render(); }, 700); })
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

async function telaInicio() {
  const main = $('#main');
  main.innerHTML = cabecalho('Início', seletorMes()) + '<div class="empty">Carregando…</div>';
  ligarMes();
  const [res, sai] = await Promise.all([resumo(), db.from('saidas').select('categoria,valor').eq('competencia', S.mes + '-01')]);
  const r = res.find(x => x.ym === S.mes) || { ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0, acum: null, qe: 0, qs: 0 };
  const ant = res.find(x => x.ym === somaMes(S.mes, -1));
  const varE = ant && ant.ent ? ((r.ent - ant.ent) / ant.ent * 100) : null;
  const ultimo = [...res].reverse().find(x => x.ym <= S.mes && x.acum !== null);
  const acum = r.acum ?? (ultimo ? ultimo.acum : null);
  // gráfico 12 meses
  const meses = []; for (let i = 11; i >= 0; i--) meses.push(somaMes(S.mes, -i));
  const dados = meses.map(m => res.find(x => x.ym === m) || { ym: m, ent: 0, sai: 0 });
  const max = Math.max(1, ...dados.map(d => Math.max(d.ent, d.sai)));
  const W = 640, H = 210, pb = 22, bw = (W - 20) / 12;
  const bars = dados.map((d, i) => {
    const x = 10 + i * bw, he = (H - pb - 10) * d.ent / max, hs = (H - pb - 10) * d.sai / max;
    return `<g><title>${mesNome(d.ym)} — Entradas ${R(d.ent)} · Saídas ${R(d.sai)}</title>
      <rect x="${x + bw * .14}" y="${H - pb - he}" width="${bw * .34}" height="${he}" rx="3" fill="var(--pri)" opacity="${d.ym === S.mes ? 1 : .55}"/>
      <rect x="${x + bw * .52}" y="${H - pb - hs}" width="${bw * .34}" height="${hs}" rx="3" fill="var(--acc)" opacity="${d.ym === S.mes ? 1 : .55}"/>
      <text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" ${d.ym === S.mes ? 'style="fill:var(--ink);font-weight:700"' : ''}>${mesCurto(d.ym)}</text></g>`;
  }).join('');
  const porCat = {}; (sai.data || []).forEach(s => porCat[s.categoria] = (porCat[s.categoria] || 0) + N(s.valor));
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]); const cmax = cats[0]?.[1] || 1;
  main.innerHTML = cabecalho('Início', seletorMes() + (pode.lancar() ? `<button class="btn pri" id="nE">${I.mais}Entrada</button><button class="btn acc" id="nS">${I.mais}Saída</button>` : '')) + `
  <div class="kpis">
    <div class="card kpi in"><small>Entradas</small><div class="v">${R(r.ent)}</div><div class="s">${r.qe} lançamentos${varE !== null ? ` · ${varE >= 0 ? '+' : ''}${varE.toFixed(0)}% vs mês anterior` : ''}</div></div>
    <div class="card kpi out"><small>Saídas</small><div class="v">${R(r.sai)}</div><div class="s">${r.qs} lançamentos</div></div>
    <div class="card kpi"><small>Valor bruto</small><div class="v" style="color:${r.bruto < 0 ? 'var(--bad)' : 'inherit'}">${R(r.bruto)}</div><div class="s">Entradas − saídas</div></div>
    <div class="card kpi split"><small>Retirada da profissional · ${pct()}%</small><div class="v">${R(r.prof)}</div><div class="s">Salário da Dra.</div></div>
    <div class="card kpi split" style="background:var(--pri-2);border-color:var(--pri-2)"><small>Caixa do consultório · ${100 - pct()}%</small><div class="v">${R(r.caixa)}</div><div class="s">Vai para o caixa no mês</div></div>
    <div class="card kpi"><small>Caixa acumulado</small><div class="v">${acum === null ? '—' : R(acum)}</div><div class="s">${S.cfg.saldo_inicial ? 'Desde ' + mesNome(S.cfg.saldo_inicial.mes) : 'Defina o saldo inicial em Ajustes'}</div></div>
  </div>
  <div class="row2">
    <div class="card pad"><h3>Últimos 12 meses</h3><svg class="chart" viewBox="0 0 ${W} ${H}">${bars}</svg>
      <div class="legend"><span><i style="background:var(--pri)"></i>Entradas</span><span><i style="background:var(--acc)"></i>Saídas</span></div></div>
    <div class="card pad"><h3>Saídas por categoria</h3><div class="cats">${cats.length ? cats.map(([n, v]) => `<div class="r"><span class="n">${esc(n)}</span><span class="b"><i style="width:${v / cmax * 100}%"></i></span><span class="v">${R(v)}</span></div>`).join('') : '<div class="note">Nenhuma saída neste mês.</div>'}</div></div>
  </div>`;
  ligarMes();
  $('#nE') && ($('#nE').onclick = () => formEntrada());
  $('#nS') && ($('#nS').onclick = () => formSaida());
}

/* ---------- lançamentos ---------- */
async function telaLancamentos(tab) {
  const ent = tab === 'entradas', main = $('#main');
  const titulo = ent ? 'Entradas' : 'Saídas';
  main.innerHTML = cabecalho(titulo, seletorMes() + `<input class="search" id="busca" placeholder="Buscar…" value="${esc(S.busca)}">` + `<button class="btn sm" id="xls" title="Baixar Excel">${I.xls}Excel</button>`) + '<div class="card" id="lista"><div class="empty">Carregando…</div></div>' +
    (pode.lancar() ? `<div class="fab"><button class="btn ${ent ? 'pri' : 'acc'}" id="novo">${I.mais}${ent ? 'Nova entrada' : 'Nova saída'}</button></div>` : '');
  ligarMes();
  $('#novo') && ($('#novo').onclick = () => ent ? formEntrada() : formSaida());
  const ini = S.mes + '-01', fim = fimMes(S.mes);
  const q = ent ? db.from('entradas').select('*, pacientes(nome)').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false }).order('criado_em', { ascending: false })
    : db.from('saidas').select('*').gte('competencia', ini).lt('competencia', fim).order('data', { ascending: false }).order('criado_em', { ascending: false });
  const { data, error } = await q; if (error) throw error;
  const desenhar = () => {
    const b = norm(S.busca);
    const rows = data.filter(r => !b || norm([r.pacientes?.nome, r.pessoa, r.descricao, r.forma, r.categoria, r.credor, r.tipo, r.obs].join(' ')).includes(b));
    const tot = rows.reduce((s, r) => s + N(r.valor), 0);
    $('#lista').innerHTML = `<div class="listhead"><span>${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}</span><span>Total <b>${R(tot)}</b></span></div>` +
      (rows.length ? '<div class="list">' + rows.map(r => ent ? `
        <div class="it" data-id="${r.id}"><div class="d">${dCurto(r.data)}</div><div style="min-width:0"><div class="t">${esc(r.pacientes?.nome || r.pessoa || '—')}</div><div class="sub">${esc(r.descricao || '')}${r.tipo !== 'Odontológico' ? ` <span class="tag ${r.tipo === 'Venda' ? 'acc' : 'gray'}">${esc(r.tipo)}</span>` : ''}</div></div><div class="val in">${R(r.valor)}<small>${esc(r.forma || '')}</small></div></div>` : `
        <div class="it" data-id="${r.id}"><div class="d">${dCurto(r.data)}</div><div style="min-width:0"><div class="t">${esc(r.credor || r.descricao || r.categoria)}</div><div class="sub"><span class="tag">${esc(r.categoria)}</span> ${esc(r.credor ? r.descricao || '' : '')}${r.data.slice(0, 7) !== S.mes ? ` <span class="tag warn">pago em ${dBR(r.data)}</span>` : ''}</div></div><div class="val out">${R(r.valor)}<small>${esc(r.forma || '')}</small></div></div>`).join('') + '</div>'
        : `<div class="empty">Nenhum${ent ? 'a entrada' : 'a saída'} em ${mesNome(S.mes)}${S.busca ? ' com essa busca' : ''}.</div>`);
    document.querySelectorAll('#lista .it').forEach(el => el.onclick = () => { const r = data.find(x => x.id === el.dataset.id); ent ? formEntrada(r) : formSaida(r); });
  };
  desenhar();
  $('#busca').oninput = e => { S.busca = e.target.value; desenhar(); };
  $('#xls').onclick = () => exportarMes(tab, data);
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
  const novo = !r?.id, ro = !novo && !pode.editar();
  if (novo) S.posEntrada = pre?.depois || null;
  if (novo) r = Object.assign({ data: hoje(), tipo: 'Odontológico', forma: 'Pix' }, r || {}, pre || {});
  const nomeAtual = r.pacientes?.nome || r.pessoa || '';
  const tipos = S.cats.filter(c => c.tipo === 'entrada' && (c.ativo || c.nome === r.tipo)).map(c => c.nome);
  const formas = S.formas.filter(f => f.ativo || f.nome === r.forma).map(f => f.nome);
  const corpo = `
    <div class="seg" id="tipoSeg">${tipos.map(t => `<button type="button" data-t="${esc(t)}" class="${t === r.tipo ? 'on' : ''}" ${ro ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>
    <div class="grid g2"><label class="f">Data do pagamento<input type="date" id="eData" value="${r.data}" ${ro ? 'disabled' : ''}></label>
      <label class="f">Valor (R$)<input id="eValor" inputmode="decimal" placeholder="0,00" value="${fmtValorInput(r.valor)}" class="money" ${ro ? 'disabled' : ''}></label></div>
    <label class="f"><span id="lPessoa">Paciente</span><input id="ePessoa" list="dlPac" autocomplete="off" value="${esc(nomeAtual)}" ${ro ? 'disabled' : ''}><span class="h" id="hPessoa"></span></label>
    <datalist id="dlPac">${S.pacs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>
    <label class="f">Procedimento / descrição<input id="eDesc" list="dlProc" autocomplete="off" value="${esc(r.descricao || '')}" ${ro ? 'disabled' : ''}></label>
    <datalist id="dlProc">${S.procs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">${p.valor_padrao ? R(p.valor_padrao) : ''}</option>`).join('')}</datalist>
    <label class="f">Forma de pagamento<select id="eForma" ${ro ? 'disabled' : ''}>${opts(formas, r.forma, '—')}</select></label>
    <label class="f">Observação<input id="eObs" value="${esc(r.obs || '')}" ${ro ? 'disabled' : ''}></label>
    ${!novo ? `<div class="note">Lançado em ${new Date(r.criado_em).toLocaleString('pt-BR')}${r.atualizado_em && r.atualizado_em !== r.criado_em ? ' · alterado em ' + new Date(r.atualizado_em).toLocaleString('pt-BR') : ''}</div>` : ''}
    ${ro ? '<div class="note warn">Somente Administrador e Dentista podem alterar ou excluir lançamentos.</div>' : ''}`;
  const botoes = ro ? [] : [{ t: novo ? 'Lançar entrada' : 'Salvar', c: 'pri', f: () => salvarEntrada(r, novo, false) }];
  if (novo && !ro) botoes.unshift({ t: 'Lançar e fazer outra', f: () => salvarEntrada(r, novo, true) });
  abrirModal(novo ? 'Nova entrada' : 'Entrada', corpo, botoes, !novo && pode.editar() ? [{ t: 'Excluir', c: 'danger', f: () => excluir('entradas', r.id, 'esta entrada') }] : []);
  let tipo = r.tipo;
  const atualizaPessoa = () => {
    const pac = tipo === 'Odontológico';
    $('#lPessoa').textContent = pac ? 'Paciente' : (tipo === 'Venda' ? 'Comprador' : 'Recebido de');
    $('#ePessoa').setAttribute('list', pac ? 'dlPac' : '');
    const v = $('#ePessoa').value.trim();
    $('#hPessoa').textContent = pac && v && !acharPaciente(v) ? 'Paciente novo: será cadastrado ao salvar.' : '';
  };
  document.querySelectorAll('#tipoSeg button').forEach(b => b.onclick = () => { tipo = b.dataset.t; document.querySelectorAll('#tipoSeg button').forEach(x => x.classList.toggle('on', x === b)); atualizaPessoa(); });
  $('#ePessoa').oninput = atualizaPessoa; atualizaPessoa();
  $('#eDesc').onchange = () => { const p = S.procs.find(x => norm(x.nome) === norm($('#eDesc').value)); if (p?.valor_padrao && !$('#eValor').value) $('#eValor').value = fmtValorInput(p.valor_padrao); };
  formEntrada.tipo = () => tipo;
}
const acharPaciente = nome => S.pacs.find(p => norm(p.nome) === norm(nome));
async function salvarEntrada(r, novo, outra) {
  const tipo = formEntrada.tipo(), data = $('#eData').value, valor = parseValor($('#eValor').value), nome = $('#ePessoa').value.trim();
  if (!data) return toast('Informe a data.', true);
  if (!(valor > 0)) return toast('Informe um valor maior que zero.', true);
  if (tipo === 'Odontológico' && !nome) return toast('Informe o paciente.', true);
  let paciente = null, pessoa = null;
  if (tipo === 'Odontológico') {
    let p = acharPaciente(nome);
    if (!p) { const { data: np, error } = await db.from('pacientes').insert({ nome }).select('id,nome,ativo').single(); if (error) throw error; p = np; S.pacs.push(p); S.pacs.sort((a, b) => a.nome.localeCompare(b.nome)); }
    paciente = p.id;
  } else pessoa = nome || null;
  const row = { data, tipo, paciente, pessoa, valor, descricao: $('#eDesc').value.trim() || null, forma: $('#eForma').value || null, obs: $('#eObs').value.trim() || null };
  if (!novo && data.slice(0, 7) !== (r.data || '').slice(0, 7)) row.competencia = data.slice(0, 7) + '-01';
  const q = novo ? db.from('entradas').insert(row).select('id').single() : db.from('entradas').update(row).eq('id', r.id);
  const { data: salvo, error } = await q; if (error) throw error;
  toast(novo ? 'Entrada lançada.' : 'Entrada salva.');
  if (novo && S.posEntrada) { const f = S.posEntrada; S.posEntrada = null; try { await f(salvo.id); } catch (e) { erro(e); } if (!outra) { fecharModal(); if (S.view === 'agenda') render(); return; } }
  if (outra) { formEntrada({ data, tipo, forma: row.forma }); } else fecharModal();
  if (S.view === 'entradas' || S.view === 'inicio') { if (data.slice(0, 7) !== S.mes && S.view === 'entradas') S.mes = data.slice(0, 7); render(); }
}

/* ---------- saída ---------- */
function formSaida(r) {
  const novo = !r?.id, ro = !novo && !pode.editar();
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
    ${ro ? '<div class="note warn">Somente Administrador e Dentista podem alterar ou excluir lançamentos.</div>' : ''}`;
  const botoes = ro ? [] : [{ t: novo ? 'Lançar saída' : 'Salvar', c: 'acc', f: () => salvarSaida(r, novo, false) }];
  if (novo && !ro) botoes.unshift({ t: 'Lançar e fazer outra', f: () => salvarSaida(r, novo, true) });
  abrirModal(novo ? 'Nova saída' : 'Saída', corpo, botoes, !novo && pode.editar() ? [{ t: 'Excluir', c: 'danger', f: () => excluir('saidas', r.id, 'esta saída') }] : []);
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
  if (S.view === 'saidas' || S.view === 'inicio') { if (S.view === 'saidas') S.mes = row.competencia.slice(0, 7); render(); }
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
  const novo = !p, ed = novo ? pode.lancar() : pode.editar();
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
    ${!novo && pode.editar() ? `<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="pAtivo" style="width:auto;min-height:0" ${p.ativo ? 'checked' : ''}> Ativo (aparece na lista ao lançar)</label>` : ''}
    ${!novo ? `<div><h3 style="font-size:16px;margin:6px 0">Lançamentos · ${R(hist.reduce((s, h) => s + N(h.valor), 0))}</h3>${hist.length ? `<div class="scroll" style="max-height:240px"><table class="t"><tbody>${hist.map(h => `<tr><td>${dBR(h.data)}</td><td style="text-align:left;white-space:normal">${esc(h.descricao || '')}</td><td>${R(h.valor)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="note">Nenhum lançamento.</div>'}</div>` : ''}
    ${!novo ? `<div><h3 style="font-size:16px;margin:6px 0">Próximas consultas</h3>${agds.length ? agds.map(g => `<div class="note">${dataLonga(g.data)} às ${hm(g.hora_ini)}${g.procedimento ? ' · ' + esc(g.procedimento) : ''} · ${SITU[g.situacao]}</div>`).join('') : '<div class="note">Nenhuma consulta marcada.</div>'}</div>` : ''}
    <div class="pill-row">${pode.lancar() && !novo ? `<button class="btn" id="pAg">${I.agenda}Marcar consulta</button>` : ''}${pode.lancar() ? `<button class="btn" id="pLanc">${I.mais}Lançar entrada para este paciente</button>` : ''}</div>`,
    ed ? [{ t: 'Salvar', c: 'pri', f: async () => {
      const row = { nome: $('#pNome').value.trim(), telefone: $('#pTel').value.trim() || null, cpf: $('#pCpf').value.trim() || null, nascimento: $('#pNasc').value || null, responsavel: $('#pResp').value.trim() || null, obs: $('#pObs').value.trim() || null };
      for (const [k, id] of [['telefone2', 'pTel2'], ['cep', 'pCep'], ['rua', 'pRua'], ['numero', 'pNum'], ['bairro', 'pBairro'], ['cidade', 'pCidade'], ['pai', 'pPai'], ['mae', 'pMae']]) row[k] = $('#' + id).value.trim() || null;
      if (!row.nome) return toast('Informe o nome.', true);
      if ($('#pAtivo')) row.ativo = $('#pAtivo').checked;
      const { error } = novo ? await db.from('pacientes').insert(row) : await db.from('pacientes').update(row).eq('id', p.id);
      if (error) { if (/duplicate|unique/i.test(error.message)) return toast('Já existe um paciente com esse nome.', true); throw error; }
      await carregarPacientes(); toast('Paciente salvo.'); fecharModal(); if (S.view === 'pacientes') render();
    } }] : [],
    !novo && pode.editar() && !hist.length ? [{ t: 'Excluir', c: 'danger', f: () => excluir('pacientes', p.id, 'este paciente') }] : []);
  $('#pAg') && ($('#pAg').onclick = () => formConsulta(null, { data: hoje(), hora_ini: '08:00', pacientes: { nome: p.nome } }));
  $('#pLanc') && ($('#pLanc').onclick = () => { if (novo && !$('#pNome').value.trim()) return toast('Informe o nome.', true); const nome = novo ? $('#pNome').value.trim() : p.nome; formEntrada(); $('#ePessoa').value = nome; $('#ePessoa').dispatchEvent(new Event('input')); });
}

/* ---------- demonstrativo ---------- */
async function telaDemo() {
  const main = $('#main');
  main.innerHTML = cabecalho('Demonstrativo mensal', `<div class="mes"><button data-a="-1">‹</button><b>${S.ano}</b><button data-a="1">›</button></div><button class="btn" id="xls">${I.xls}Baixar Excel do ano</button>`) + '<div class="card"><div class="empty">Carregando…</div></div>';
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { S.ano += +b.dataset.a; render(); });
  const res = await resumo();
  const ultimoAcum = ym => { const r = [...res].reverse().find(x => x.ym <= ym && x.acum !== null); return r ? r.acum : null; };
  const linhas = []; for (let m = 1; m <= 12; m++) { const ym = S.ano + '-' + String(m).padStart(2, '0'); const r = res.find(x => x.ym === ym) || { ym, ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0 }; linhas.push({ ...r, acum: r.acum ?? (S.cfg.saldo_inicial && ym >= S.cfg.saldo_inicial.mes ? ultimoAcum(ym) : null) }); }
  const t = linhas.reduce((a, r) => ({ ent: a.ent + r.ent, sai: a.sai + r.sai, bruto: a.bruto + r.bruto, prof: a.prof + r.prof, caixa: a.caixa + r.caixa }), { ent: 0, sai: 0, bruto: 0, prof: 0, caixa: 0 });
  const td = v => `<td class="${v < 0 ? 'neg' : ''}">${R(v)}</td>`;
  main.querySelector('.card').outerHTML = `<div class="card scroll"><table class="t"><thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Valor bruto</th><th>Profissional ${pct()}%</th><th>Caixa ${100 - pct()}%</th><th>Caixa acumulado</th></tr></thead><tbody>
    ${linhas.map(r => `<tr class="${r.ym === mesAtual() ? 'cur' : ''}" data-ym="${r.ym}" style="cursor:pointer"><td style="text-transform:capitalize">${MESES[+r.ym.slice(5) - 1]}</td>${td(r.ent)}${td(r.sai)}${td(r.bruto)}${td(r.prof)}${td(r.caixa)}<td>${r.acum === null ? '—' : R(r.acum)}</td></tr>`).join('')}
    <tr class="tot"><td>Total ${S.ano}</td>${td(t.ent)}${td(t.sai)}${td(t.bruto)}${td(t.prof)}${td(t.caixa)}<td></td></tr></tbody></table></div>
    <p class="note" style="margin-top:10px">Entradas contam no mês da data do pagamento. Saídas contam no mês indicado em "Conta no mês de". Toque num mês para ver o resumo dele.</p>`;
  document.querySelectorAll('tr[data-ym]').forEach(tr => tr.onclick = () => { S.mes = tr.dataset.ym; ir('inicio'); });
  $('#xls').onclick = () => exportarAno(linhas, t);
}

/* ---------- Excel ---------- */
async function precisaXLSX() { for (let i = 0; i < 30 && !window.XLSX; i++) await new Promise(r => setTimeout(r, 200)); if (!window.XLSX) throw new Error('Não foi possível carregar o gerador de Excel. Verifique a internet.'); }
function baixarXLSX(abas, nome) { const wb = XLSX.utils.book_new(); abas.forEach(([n, linhas]) => { const ws = XLSX.utils.json_to_sheet(linhas); ws['!cols'] = Object.keys(linhas[0] || {}).map(k => ({ wch: Math.max(10, k.length + 2) })); XLSX.utils.book_append_sheet(wb, ws, n); }); XLSX.writeFile(wb, nome); }
const linhaE = r => ({ Data: dBR(r.data), Tipo: r.tipo, 'Paciente/Pessoa': r.pacientes?.nome || r.pessoa || '', 'Descrição': r.descricao || '', 'Valor (R$)': N(r.valor), 'Forma de pagamento': r.forma || '', 'Observação': r.obs || '' });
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
async function telaAjustes() {
  const abas = [['horarios', 'Horários'], ['procedimentos', 'Procedimentos'], ['categorias', 'Categorias'], ['formas', 'Formas de pagamento']];
  if (pode.editar() || nivel === 'consulta') abas.push(['fixas', 'Despesas fixas']);
  if (pode.admin()) abas.push(['pessoas', 'Pessoas e acessos'], ['config', 'Configurações']);
  if (pode.editar()) abas.push(['historico', 'Histórico']);
  if (!abas.find(a => a[0] === S.aba)) S.aba = abas[0][0];
  $('#main').innerHTML = cabecalho(pode.editar() ? 'Ajustes' : 'Mais') + `<div class="tabs">${abas.map(([k, n]) => `<button data-aba="${k}" class="${k === S.aba ? 'on' : ''}">${n}</button>`).join('')}</div><div id="aba"><div class="card"><div class="empty">Carregando…</div></div></div><div class="note" style="margin-top:18px;text-align:center">Oralis · versão ${VERSAO_APP}</div>`;
  document.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { S.aba = b.dataset.aba; render(); });
  await ({ horarios: abaHorarios, procedimentos: abaProcs, categorias: abaCats, formas: abaFormas, fixas: abaFixas, pessoas: abaPessoas, config: abaConfig, historico: abaHistorico }[S.aba])();
}
async function abaProcs() {
  const { data } = await db.from('procedimentos').select('*').order('nome'); S.procs = data || [];
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>${S.procs.length} procedimentos · valor e duração são sugeridos ao lançar e ao agendar</span>${pode.editar() ? `<button class="btn sm pri" id="nv">${I.mais}Novo</button>` : ''}</div><div class="list">${S.procs.map(p => `<div class="it" data-id="${p.id}" style="grid-template-columns:1fr auto"><div class="t">${esc(p.nome)} ${p.ativo ? '' : '<span class="tag gray">inativo</span>'}</div><div class="val">${p.valor_padrao ? R(p.valor_padrao) : '<span class="note">sem valor</span>'}<small>${p.duracao_min ? p.duracao_min + ' min' : 'duração padrão'}</small></div></div>`).join('')}</div></div>`;
  const form = p => {
    if (!pode.editar()) return; p = p || { ativo: true };
    abrirModal(p.id ? 'Procedimento' : 'Novo procedimento', `<label class="f">Nome<input id="xN" value="${esc(p.nome || '')}"></label><div class="grid g2"><label class="f">Valor padrão (R$)<input id="xV" inputmode="decimal" value="${fmtValorInput(p.valor_padrao)}"></label><label class="f">Duração na agenda (min)<input id="xDu" type="number" min="5" max="600" step="5" placeholder="${duracaoPadrao()}" value="${p.duracao_min || ''}"></label></div><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${p.ativo ? 'checked' : ''}> Ativo</label>`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const v = $('#xV').value.trim() ? parseValor($('#xV').value) : null; const du = Math.round(+$('#xDu').value) || null; if (du && (du < 5 || du > 600)) return toast('A duração deve ficar entre 5 e 600 minutos.', true); const row = { nome: $('#xN').value.trim(), valor_padrao: isNaN(v) ? null : v, duracao_min: du, ativo: $('#xA').checked }; if (!row.nome) return toast('Informe o nome.', true); const { error } = p.id ? await db.from('procedimentos').update(row).eq('id', p.id) : await db.from('procedimentos').insert(row); if (error) throw error; fecharModal(); toast('Salvo.'); abaProcs(); } }],
      p.id ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir este procedimento da lista? Os lançamentos antigos não mudam.')) return; const { error } = await db.from('procedimentos').delete().eq('id', p.id); if (error) return erro(error); toast('Excluído.'); abaProcs(); } }] : []);
  };
  $('#nv') && ($('#nv').onclick = () => form());
  document.querySelectorAll('#aba .it').forEach(el => el.onclick = () => form(S.procs.find(p => p.id === el.dataset.id)));
}
async function abaCats() {
  const { data } = await db.from('categorias').select('*').order('tipo').order('nome'); S.cats = data || [];
  const bloco = (tipo, tit) => `<div class="card" style="margin-bottom:12px"><div class="listhead"><span>${tit}</span>${pode.editar() ? `<button class="btn sm" data-nv="${tipo}">${I.mais}Nova</button>` : ''}</div><div class="list">${S.cats.filter(c => c.tipo === tipo).map(c => `<div class="it" data-id="${c.id}" style="grid-template-columns:1fr auto"><div class="t">${esc(c.nome)}</div><div>${c.ativo ? '<span class="tag">ativa</span>' : '<span class="tag gray">inativa</span>'}</div></div>`).join('')}</div></div>`;
  $('#aba').innerHTML = bloco('saida', 'Categorias de saída') + bloco('entrada', 'Tipos de entrada');
  const form = c => {
    if (!pode.editar()) return;
    abrirModal(c.id ? 'Categoria' : 'Nova categoria', `<label class="f">Nome<input id="xN" value="${esc(c.nome || '')}"></label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xA" style="width:auto;min-height:0" ${c.ativo !== false ? 'checked' : ''}> Ativa</label>${c.id ? '<div class="note">Renomear muda só a lista; lançamentos antigos mantêm o nome que tinham.</div>' : ''}`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const row = { nome: $('#xN').value.trim(), ativo: $('#xA').checked, tipo: c.tipo }; if (!row.nome) return toast('Informe o nome.', true); const { error } = c.id ? await db.from('categorias').update(row).eq('id', c.id) : await db.from('categorias').insert(row); if (error) throw error; fecharModal(); toast('Salvo.'); abaCats(); } }]);
  };
  document.querySelectorAll('[data-nv]').forEach(b => b.onclick = () => form({ tipo: b.dataset.nv }));
  document.querySelectorAll('#aba .it').forEach(el => el.onclick = () => form(S.cats.find(c => c.id === el.dataset.id)));
}
async function abaFormas() {
  const { data } = await db.from('formas_pagamento').select('*').order('ordem'); S.formas = data || [];
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>Formas de pagamento</span>${pode.editar() ? `<button class="btn sm" id="nv">${I.mais}Nova</button>` : ''}</div><div class="list">${S.formas.map(f => `<div class="it" data-n="${esc(f.nome)}" style="grid-template-columns:1fr auto"><div class="t">${esc(f.nome)}</div><div>${f.ativo ? '<span class="tag">ativa</span>' : '<span class="tag gray">inativa</span>'}</div></div>`).join('')}</div></div>`;
  $('#nv') && ($('#nv').onclick = () => abrirModal('Nova forma de pagamento', `<label class="f">Nome<input id="xN"></label>`, [{ t: 'Salvar', c: 'pri', f: async () => { const nome = $('#xN').value.trim(); if (!nome) return; const { error } = await db.from('formas_pagamento').insert({ nome, ordem: S.formas.length + 1 }); if (error) throw error; fecharModal(); abaFormas(); } }]));
  if (pode.editar()) document.querySelectorAll('#aba .it').forEach(el => el.onclick = async () => { const f = S.formas.find(x => x.nome === el.dataset.n); const { error } = await db.from('formas_pagamento').update({ ativo: !f.ativo }).eq('nome', f.nome); if (error) return erro(error); toast(f.ativo ? 'Desativada.' : 'Ativada.'); abaFormas(); });
}
async function abaFixas() {
  const { data, error } = await db.from('recorrentes').select('*').order('dia'); if (error) throw error;
  const tot = data.filter(r => r.ativo).reduce((s, r) => s + N(r.valor), 0);
  $('#aba').innerHTML = `<div class="card"><div class="listhead"><span>Despesas que se repetem todo mês · ${R(tot)}/mês</span><span class="pill-row">${pode.editar() ? `<button class="btn sm" id="ger">Gerar no mês…</button><button class="btn sm pri" id="nv">${I.mais}Nova</button>` : ''}</span></div>
    ${data.length ? `<div class="list">${data.map(r => `<div class="it" data-id="${r.id}"><div class="d">dia ${r.dia}</div><div style="min-width:0"><div class="t">${esc(r.credor || r.descricao || r.categoria)} ${r.ativo ? '' : '<span class="tag gray">pausada</span>'}</div><div class="sub"><span class="tag">${esc(r.categoria)}</span> ${esc(r.credor ? r.descricao || '' : '')}</div></div><div class="val out">${R(r.valor)}</div></div>`).join('')}</div>` : '<div class="empty">Cadastre aqui o aluguel, salários, marketing e outras contas fixas. Depois, com um toque, o Oralis lança todas no mês (sem duplicar as que já foram lançadas).</div>'}</div>`;
  const form = r => {
    if (!pode.editar()) return; r = r || { dia: 5, ativo: true, forma: 'Pix' };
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
async function abaPessoas() {
  const { data, error } = await db.from('perfis').select('*').order('criado_em'); if (error) throw error;
  const ativos = data.filter(p => p.nivel || p.dono).length, max = N(S.cfg.max_usuarios || 8);
  const pend = data.filter(p => !p.nivel && !p.dono);
  $('#aba').innerHTML = (pend.length ? `<div class="card pad" style="margin-bottom:12px;border-color:var(--warn)"><b>${pend.length} ${pend.length === 1 ? 'pessoa aguardando' : 'pessoas aguardando'} liberação.</b> <span class="note">Escolha o nível de acesso ao lado do nome.</span></div>` : '') + `
  <div class="card"><div class="listhead"><span>${ativos} de ${max} pessoas com acesso</span></div><div class="list">${data.map(p => `
    <div class="it" style="grid-template-columns:1fr auto;cursor:default"><div style="min-width:0"><div class="t">${esc(p.nome || '')} ${p.dono ? '<span class="tag acc">dono</span>' : ''} ${!p.nivel && !p.dono ? '<span class="tag warn">aguardando</span>' : ''}</div><div class="sub">${esc(p.email || '')}</div></div>
    <div class="pill-row">${p.dono ? '<span class="tag">Administrador</span>' : `<select data-niv="${p.id}" style="min-height:34px;padding:5px 8px;width:auto" ${p.id === eu.id ? 'disabled' : ''}><option value="">Sem acesso</option>${Object.entries(NIVEIS).map(([k, n]) => `<option value="${k}" ${p.nivel === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`}
    ${eu.perfil.dono && !p.dono ? `<button class="btn sm ghost" data-ed="${p.id}">Editar</button>` : ''}</div></div>`).join('')}</div></div>
  <div class="card pad" style="margin-top:12px"><h3>O que cada nível pode fazer</h3><div class="note" style="font-size:13.5px;line-height:1.7"><b>Administrador</b>: tudo, inclusive liberar pessoas e mudar as configurações.<br><b>Dentista</b>: tudo, menos liberar pessoas e mudar as configurações.<br><b>Operador</b>: marca, remarca e muda a situação das consultas na agenda; lança entradas, saídas e pacientes; não altera nem exclui lançamentos, não exclui consultas e não vê o Início nem o Demonstrativo.<br><b>Consulta</b>: vê tudo, inclusive a agenda, e não altera nada.<br>Novas pessoas se cadastram pela tela de entrada do app e aparecem aqui como "aguardando".</div></div>`;
  document.querySelectorAll('[data-niv]').forEach(s => s.onchange = async () => { const { error } = await db.from('perfis').update({ nivel: s.value || null }).eq('id', s.dataset.niv); if (error) { erro(error); return abaPessoas(); } toast('Acesso atualizado.'); abaPessoas(); });
  document.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { const p = data.find(x => x.id === b.dataset.ed);
    abrirModal('Editar pessoa', `<label class="f">Nome<input id="xN" value="${esc(p.nome || '')}"></label><label class="f">E-mail<input id="xE" type="email" value="${esc(p.email || '')}"></label>`,
      [{ t: 'Salvar', c: 'pri', f: async () => { const { error } = await db.rpc('editar_pessoa', { p_id: p.id, p_nome: $('#xN').value, p_email: $('#xE').value }); if (error) throw error; fecharModal(); toast('Salvo.'); abaPessoas(); } }],
      [{ t: 'Apagar cadastro', c: 'danger', f: async () => { if (!await confirmar(`Apagar o cadastro de ${esc(p.nome)}? A pessoa perde o acesso e precisará se cadastrar de novo. Os lançamentos feitos por ela continuam.`, 'Apagar')) return; const { error } = await db.rpc('remover_pessoa', { p_id: p.id }); if (error) return erro(error); toast('Cadastro apagado.'); abaPessoas(); } }]); });
}
async function abaConfig() {
  const si = S.cfg.saldo_inicial || { mes: mesAtual(), valor: 0 };
  $('#aba').innerHTML = `<div class="card pad grid" style="max-width:560px">
    <label class="f">Nome do consultório<input id="cN" value="${esc(S.cfg.consultorio || '')}"></label>
    <label class="f">Retirada da profissional (%)<input id="cP" type="number" min="0" max="100" step="1" value="${pct()}"><span class="h">O restante (${100 - pct()}%) vai para o caixa do consultório.</span></label>
    <div class="grid g2"><label class="f">Saldo inicial do caixa em<input id="cSm" type="month" value="${si.mes}"></label><label class="f">Valor (R$)<input id="cSv" inputmode="decimal" value="${fmtValorInput(si.valor)}"></label></div>
    <span class="note">O caixa acumulado começa no mês escolhido. Ele é o saldo antes do mês somado ao caixa daquele mês. Hoje está igual à planilha: R$ 29.593,40 antes de março de 2026, que dá R$ 30.770,60 no fim de março.</span>
    <label class="f">Limite de pessoas com acesso<input id="cM" type="number" min="1" max="50" value="${N(S.cfg.max_usuarios || 8)}"></label>
    <div><button class="btn pri" id="cS">Salvar configurações</button></div></div>`;
  $('#cS').onclick = async () => {
    const p = Math.min(100, Math.max(0, +$('#cP').value)), v = parseValor($('#cSv').value || '0');
    const ups = [['consultorio', $('#cN').value.trim() || 'Consultório'], ['pct_profissional', p], ['saldo_inicial', { mes: $('#cSm').value, valor: isNaN(v) ? 0 : v }], ['max_usuarios', Math.max(1, +$('#cM').value || 8)]];
    for (const [chave, valor] of ups) { const { error } = await db.from('config').update({ valor }).eq('chave', chave); if (error) return erro(error); }
    await carregarBase(); toast('Configurações salvas.');
  };
}
async function abaHistorico() {
  const { data, error } = await db.from('historico').select('*').order('em', { ascending: false }).limit(200); if (error) throw error;
  const nomes = { entradas: 'Entrada', saidas: 'Saída', pacientes: 'Paciente', procedimentos: 'Procedimento', recorrentes: 'Despesa fixa', perfis: 'Pessoa', categorias: 'Categoria', agendamentos: 'Agenda' };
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
  const semana = S.agModo === 'semana';
  const ini = semana ? inicioSemana(S.agDia) : S.agDia, fim = semana ? somaDias(ini, 6) : S.agDia;
  const titulo = semana ? `${dataDe(ini).getDate()} ${MESES[dataDe(ini).getMonth()].slice(0, 3)} – ${dataDe(fim).getDate()} ${MESES[dataDe(fim).getMonth()].slice(0, 3)}` : dataLonga(S.agDia);
  const extra = `<div class="ag-ctl">
      <div class="mes"><button data-ad="-1" aria-label="Anterior">‹</button><b class="ag-tit">${titulo}</b><button data-ad="1" aria-label="Próximo">›</button></div>
      <button class="btn sm" id="agHoje">Hoje</button>
      <div class="seg mini"><button data-am="dia" class="${!semana ? 'on' : ''}">Dia</button><button data-am="semana" class="${semana ? 'on' : ''}">Semana</button></div>
      ${pode.lancar() ? `<button class="btn sm" id="agBloq">Bloquear horário</button><button class="btn sm pri" id="agNova">${I.mais}Consulta</button>` : ''}
    </div>`;
  $('#main').classList.add('largo');
  $('#main').innerHTML = cabecalho('Agenda', extra) + `<div class="ag-lay"><div class="card" id="agWrap"><div class="empty">Carregando…</div></div>
    <aside class="ag-lado"><details class="card ag-calc" id="agCalc" ${window.innerWidth > 1100 ? 'open' : ''}><summary>${I.agenda}<span>Calendário</span></summary><div id="agCal"></div></details>
      <div class="card pad ag-cores"><div class="ag-cores-h"><h3>Situações</h3>${pode.editar() ? '<button class="btn sm ghost" id="agCores">Mudar cores</button>' : ''}</div>
      ${Object.entries(SITU).map(([k, n]) => `<div class="ag-sw"><i style="background:${corSit(k)}"></i>${n}</div>`).join('')}<div class="ag-sw"><i class="bl" style="--c:${corSit('bloqueio')}"></i>Horário bloqueado</div></div></aside></div>`;
  $('#agCores') && ($('#agCores').onclick = formCores);
  if (!S.calMes || S.calDe !== S.agDia) { S.calMes = S.agDia.slice(0, 7); S.calDe = S.agDia; }
  miniCal(semana ? ini : S.agDia, semana ? fim : S.agDia).catch(erro);
  document.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => { S.agDia = somaDias(S.agDia, +b.dataset.ad * (semana ? 7 : 1)); render(); });
  $('#agHoje').onclick = () => { S.agDia = hoje(); render(); };
  document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { S.agModo = b.dataset.am; render(); });
  $('#agNova') && ($('#agNova').onclick = () => formConsulta(null, { data: semana && (S.agDia < ini || S.agDia > fim) ? ini : S.agDia }));
  $('#agBloq') && ($('#agBloq').onclick = () => formBloqueio(null, { data: S.agDia }));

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
      return `<button class="ag-ev ${cls}" data-ag="${a.id}" style="--c:${corSit(a.tipo === 'bloqueio' ? 'bloqueio' : a.situacao)};top:${(i - gIni) * PPM}px;height:${Math.max(h, 18)}px;left:calc(${l * 100 / n}% + 2px);width:calc(${100 / n}% - 4px)" title="${esc(hm(a.hora_ini) + ' ' + nome)}">
        <b>${hm(a.hora_ini)}${n === 1 ? '–' + hm(a.hora_fim) : ''}</b><span class="n">${esc(nome)}</span>${linhas >= 3 && a.procedimento ? `<span class="p">${esc(a.procedimento)}</span>` : ''}${a.tipo === 'consulta' && a.situacao !== 'agendado' && linhas >= (a.procedimento ? 4 : 3) ? `<i>${SITU[a.situacao]}</i>` : ''}</button>`;
    }).join('');
    const agora = d === hoje() ? (() => { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); return m >= gIni && m <= gFim ? `<div class="ag-agora" style="top:${(m - gIni) * PPM}px"></div>` : ''; })() : '';
    return `<div class="ag-col" data-dia="${d}" style="height:${alt}px">${horas.map(m => `<div class="ag-linha" style="top:${(m - gIni) * PPM}px"></div><div class="ag-linha meia" style="top:${(m + 30 - gIni) * PPM}px"></div>`).join('')}${sombras}${agora}${blocos}</div>`;
  };

  $('#agWrap').innerHTML = `<div class="listhead"><span>${resumoTxt}</span></div>
    <div class="ag-scroll"><div class="ag-grade" style="--ncol:${dias.length}">
      <div class="ag-cab"><div></div>${dias.map(d => `<div class="${d === hoje() ? 'hoje' : ''}"${semana ? ` data-vd="${d}"` : ''}><small>${DIAS_C[diaSem(d)]}</small><b>${dataDe(d).getDate()}</b></div>`).join('')}</div>
      <div class="ag-corpo"><div class="ag-horas" style="height:${alt}px">${horas.map(m => `<span style="top:${(m - gIni) * PPM}px">${deMin(m)}</span>`).join('')}</div>${dias.map(coluna).join('')}</div>
    </div></div>
    ${!dias.length ? '<div class="empty">A profissional não atende nesta semana.</div>' : ''}
    ${desm.length ? `<div class="ag-desm"><span>Desmarcadas:</span> ${desm.map(a => `<button class="tag gray" style="--c:${corSit('desmarcado')}" data-dm="${a.id}">${semana ? dCurto(a.data) + ' ' : ''}${hm(a.hora_ini)} ${esc(a.pacientes?.nome || '')}</button>`).join(' ')}</div>` : ''}`;
  document.querySelectorAll('[data-dm]').forEach(b => b.onclick = () => formConsulta(desm.find(a => a.id === b.dataset.dm)));

  document.querySelectorAll('[data-vd]').forEach(el => el.onclick = () => { S.agDia = el.dataset.vd; S.agModo = 'dia'; render(); });
  document.querySelectorAll('.ag-ev').forEach(el => el.onclick = e => { e.stopPropagation(); const a = S.agLista.find(x => x.id === el.dataset.ag); a.tipo === 'bloqueio' ? formBloqueio(a) : formConsulta(a); });
  if (pode.lancar()) document.querySelectorAll('.ag-col').forEach(col => col.onclick = e => {
    if (e.target.closest('.ag-ev')) return;
    const y = e.clientY - col.getBoundingClientRect().top, m = gIni + Math.floor(y / PPM / 15) * 15;
    formConsulta(null, { data: col.dataset.dia, hora_ini: deMin(m) });
  });
  // rola até o horário de início do expediente (ou até agora, se for hoje)
  const sc = $('.ag-scroll'); if (sc && dias.length) { const prim = Math.min(...dias.map(d => faixasDia(d)[0]?.[0] ?? 1440), ...S.agLista.filter(x => dias.includes(x.data)).map(x => aMin(hm(x.hora_ini)))); sc.scrollTop = Math.max(0, ((prim < 1440 ? prim : 480) - 30 - gIni) * PPM); }
}

/* ----- consulta ----- */
async function formConsulta(a, pre) {
  const novo = !a, ed = pode.lancar(), dis = ed ? '' : 'disabled';
  a = a || Object.assign({ data: hoje(), hora_ini: '08:00', situacao: 'agendado', tipo: 'consulta' }, pre || {});
  const ini = hm(a.hora_ini), fim = hm(a.hora_fim) || deMin(aMin(ini) + duracaoPadrao());
  const procs = S.procs.filter(p => p.ativo);
  let entrada = null;
  if (a.entrada) { const { data } = await db.from('entradas').select('valor,forma,data').eq('id', a.entrada).maybeSingle(); entrada = data; }
  const corpo = `
    <label class="f">Paciente<input id="cPac" list="dlPacA" autocomplete="off" value="${esc(a.pacientes?.nome || '')}" ${dis}><span class="h" id="hPac"></span></label>
    <datalist id="dlPacA">${S.pacs.filter(p => p.ativo).map(p => `<option value="${esc(p.nome)}">`).join('')}</datalist>
    <label class="f">Procedimento<input id="cProc" list="dlProcA" autocomplete="off" value="${esc(a.procedimento || '')}" ${dis}><span class="h" id="hProc"></span></label>
    <datalist id="dlProcA">${procs.map(p => `<option value="${esc(p.nome)}">${p.duracao_min ? p.duracao_min + ' min' : ''}</option>`).join('')}</datalist>
    <div class="grid g3"><label class="f">Data<input type="date" id="cData" value="${a.data}" ${dis}></label><label class="f">Início<input type="time" step="300" id="cIni" value="${ini}" ${dis}></label><label class="f">Fim<input type="time" step="300" id="cFim" value="${fim}" ${dis}></label></div>
    <div class="note" id="cAviso"></div>
    ${!novo ? `<div><div style="font-size:13px;font-weight:600;color:var(--muted);margin-bottom:6px">Situação</div><div class="seg sit" id="cSit">${Object.entries(SITU).map(([k, n]) => `<button type="button" data-s="${k}" style="--c:${corSit(k)}" class="${k === a.situacao ? 'on' : ''}" ${dis}>${n}</button>`).join('')}</div></div>` : ''}
    <label class="f">Observação<input id="cObs" value="${esc(a.obs || '')}" ${dis}></label>
    ${!novo && a.situacao === 'atendido' ? `<div class="ag-acoes">
      ${a.situacao === 'atendido' ? (entrada ? `<span class="tag ok">Pagamento lançado: ${R(entrada.valor)}${entrada.forma ? ' · ' + esc(entrada.forma) : ''}</span>` : pode.lancar() ? `<button class="btn sm" id="cPag">${I.mais}Lançar pagamento</button>` : '') : ''}
    </div>` : ''}
    ${!novo ? `<div class="note">Marcado em ${new Date(a.criado_em).toLocaleString('pt-BR')}</div>` : ''}
    ${!ed ? '<div class="note warn">Seu nível de acesso só permite ver a agenda.</div>' : ''}`;
  abrirModal(novo ? 'Nova consulta' : 'Consulta', corpo, ed ? [{ t: novo ? 'Marcar consulta' : 'Salvar', c: 'pri', f: () => salvarConsulta(a, novo) }] : [],
    !novo && pode.editar() ? [{ t: 'Excluir', c: 'danger', f: async () => { if (!await confirmar('Excluir esta consulta da agenda? Para manter o registro de que o paciente desmarcou, use a situação "Desmarcado".')) return; const { error } = await db.from('agendamentos').delete().eq('id', a.id); if (error) return erro(error); toast('Consulta excluída.'); render(); } }] : []);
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
    $('#cAviso').textContent = msgs.join(' '); $('#cAviso').className = 'note' + (msgs.length ? ' warn' : '');
  };
  $('#cProc').onchange = () => {
    const p = S.procs.find(x => norm(x.nome) === norm($('#cProc').value));
    $('#hProc').textContent = p?.duracao_min ? `Duração: ${p.duracao_min} min` : '';
    if (p?.duracao_min && $('#cIni').value) { $('#cFim').value = deMin(aMin($('#cIni').value) + p.duracao_min); avisos(); }
  };
  $('#cIni').onchange = () => { const p = S.procs.find(x => norm(x.nome) === norm($('#cProc').value)); const dur = !fimMexido ? (p?.duracao_min || duracaoPadrao()) : Math.max(5, aMin(fim) - aMin(ini)); if ($('#cIni').value) $('#cFim').value = deMin(Math.min(1439, aMin($('#cIni').value) + dur)); avisos(); };
  $('#cFim').onchange = () => { fimMexido = true; avisos(); };
  $('#cData').onchange = avisos; $('#cPac').oninput = avisos; avisos();
  $('#cPag') && ($('#cPag').onclick = () => lancarPagamento(a));
}

async function salvarConsulta(a, novo) {
  const nome = $('#cPac').value.trim(), data = $('#cData').value, hi = $('#cIni').value, hf = $('#cFim').value;
  if (!nome) return toast('Informe o paciente.', true);
  if (!data || !hi || !hf) return toast('Informe a data e os horários.', true);
  if (aMin(hf) <= aMin(hi)) return toast('O fim precisa ser depois do início.', true);
  const sit = novo ? 'agendado' : formConsulta.sit();
  // conflitos com outras consultas ou bloqueios
  const { data: mesmoDia, error: e1 } = await db.from('agendamentos').select('id,tipo,hora_ini,hora_fim,obs,situacao,pacientes(nome)').eq('data', data); if (e1) throw e1;
  const choques = (mesmoDia || []).filter(x => x.id !== a.id && x.situacao !== 'desmarcado' && aMin(hm(x.hora_ini)) < aMin(hf) && aMin(hm(x.hora_fim)) > aMin(hi));
  const avisos = [];
  if (choques.length) avisos.push('Já existe neste horário: ' + choques.map(x => `${hm(x.hora_ini)}–${hm(x.hora_fim)} ${x.tipo === 'bloqueio' ? 'bloqueio' + (x.obs ? ' (' + x.obs + ')' : '') : x.pacientes?.nome || ''}`).map(esc).join('; ') + '.');
  if (sit !== 'desmarcado' && !dentroDoHorario(data, aMin(hi), aMin(hf))) avisos.push('O horário fica fora do atendimento da profissional (ou no almoço).');
  if (avisos.length && !await confirmar(avisos.join('<br><br>') + '<br><br>Marcar assim mesmo (encaixe)?', 'Marcar assim mesmo')) { const vals = { data, hora_ini: hi, hora_fim: hf, procedimento: $('#cProc')?.value, obs: $('#cObs')?.value, situacao: sit, pacientes: { ...(a.pacientes || {}), nome } }; novo ? formConsulta(null, vals) : formConsulta({ ...a, ...vals }); return; }
  let p = acharPaciente(nome);
  if (!p) { const { data: np, error } = await db.from('pacientes').insert({ nome }).select('id,nome,ativo').single(); if (error) throw error; p = np; S.pacs.push(p); S.pacs.sort((x, y) => x.nome.localeCompare(y.nome)); }
  const row = { data, hora_ini: hi, hora_fim: hf, tipo: 'consulta', paciente: p.id, procedimento: ($('#cProc')?.value || '').trim() || null, situacao: sit, obs: ($('#cObs')?.value || '').trim() || null };
  const q = novo ? db.from('agendamentos').insert(row).select('*, pacientes(nome,telefone,telefone2)').single() : db.from('agendamentos').update(row).eq('id', a.id).select('*, pacientes(nome,telefone,telefone2)').single();
  const { data: salvo, error } = await q; if (error) throw error;
  fecharModal(); toast(novo ? 'Consulta marcada.' : 'Consulta salva.');
  S.agDia = data; if (S.view === 'agenda') render();
  if (sit === 'atendido' && a.situacao !== 'atendido' && !salvo.entrada && pode.lancar()) lancarPagamento(salvo);
}

function lancarPagamento(a) {
  const proc = S.procs.find(x => norm(x.nome) === norm(a.procedimento || ''));
  formEntrada(null, { data: hoje(), tipo: 'Odontológico', pacientes: { nome: a.pacientes?.nome || '' }, descricao: a.procedimento || '', valor: proc?.valor_padrao || null, obs: `Consulta de ${dBR(a.data)} às ${hm(a.hora_ini)}`,
    depois: async id => { const { error } = await db.from('agendamentos').update({ entrada: id }).eq('id', a.id); if (error) throw error; } });
  toast('Consulta atendida. Lance o pagamento.');
}

/* ----- bloqueio (folga, feriado, curso, compromisso) ----- */
function formBloqueio(a, pre) {
  const novo = !a, ed = pode.lancar(), dis = ed ? '' : 'disabled';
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
  } }] : [], !novo && pode.lancar() ? [{ t: 'Desbloquear', c: 'danger', f: async () => { const { error } = pode.editar() ? await db.from('agendamentos').delete().eq('id', a.id) : await db.from('agendamentos').update({ situacao: 'desmarcado' }).eq('id', a.id); if (error) return erro(error); fecharModal(); toast('Horário liberado.'); render(); } }] : []);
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
    ${cel.map(d => `<button data-cd="${d}" class="mc-d${d.slice(0, 7) !== ym ? ' fora' : ''}${d === hoje() ? ' hoje' : ''}${d >= selIni && d <= selFim ? ' sel' : ''}${d === selIni ? ' s1' : ''}${d === selFim ? ' s2' : ''}${!faixasDia(d).length ? ' off' : ''}" title="${dataLonga(d)}${qtd[d] ? ' · ' + qtd[d] + (qtd[d] === 1 ? ' consulta' : ' consultas') : ''}">${dataDe(d).getDate()}${qtd[d] ? '<i></i>' : ''}</button>`).join('')}</div>
    <div class="mc-r"><span><i class="hj"></i>Hoje</span><span><i class="pt"></i>Tem consulta</span></div>`;
  el.querySelectorAll('[data-cm]').forEach(b => b.onclick = e => { e.preventDefault(); S.calMes = somaMes(S.calMes, +b.dataset.cm); miniCal(selIni, selFim).catch(erro); });
  el.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { S.agDia = b.dataset.cd; S.calMes = S.agDia.slice(0, 7); S.calDe = S.agDia; if (window.innerWidth <= 1100) S.calAberto = false; render(); });
}

/* ----- cores das situações ----- */
function formCores() {
  if (!pode.editar()) return;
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
  const ed = pode.editar(), dis = ed ? '' : 'disabled';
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
    ${ed ? '<div style="margin-top:12px"><button class="btn pri" id="hrSalvar">Salvar horários</button></div>' : '<div class="note" style="margin-top:12px">Só Administrador e Dentista podem mudar os horários.</div>'}`;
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
