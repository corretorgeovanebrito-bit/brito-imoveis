'use strict';
// Agenda de compromissos com avisos antes do evento (padrão: 24 h e 1 h), editáveis.
const L = require('./logic');
const TZ = 'America/Sao_Paulo';
const TIPOS = { visita: 'Visita ao imóvel', assinatura: 'Assinatura de contrato', reuniao: 'Reunião', avaliacao: 'Avaliação do imóvel', outro: 'Compromisso' };
const txt = (v, n = 200) => String(v == null ? '' : v).trim().slice(0, n);
const fone = (t) => { const d = L.soDigitos(t); return d.length >= 10 && d.length <= 11 ? '55' + d : d; };
const wa = (t, msg) => (fone(t).length >= 12 ? 'https://wa.me/' + fone(t) + '?text=' + encodeURIComponent(msg) : '');

function fmt(iso, opts) { return new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, ...opts }); }
const hora = (iso) => fmt(iso, { hour: '2-digit', minute: '2-digit' });
const dataCurta = (iso) => fmt(iso, { weekday: 'long', day: '2-digit', month: '2-digit' });
function ymd(iso) { return new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }); }
function quando(iso, now) {
  const dias = Math.round((Date.parse(ymd(iso) + 'T12:00:00Z') - Date.parse(ymd(new Date(now).toISOString()) + 'T12:00:00Z')) / 864e5);
  return (dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : dataCurta(iso)) + ' às ' + hora(iso);
}
function falta(min) {
  if (min >= 1440 && min % 1440 === 0) { const d = min / 1440; return d + (d === 1 ? ' dia' : ' dias'); }
  if (min >= 60 && min % 60 === 0) { const h = min / 60; return h + (h === 1 ? ' hora' : ' horas'); }
  return min + ' minutos';
}

class Agenda {
  constructor(store) { this.store = store; }
  get all() { return this.store.data.agenda; }
  get cfg() { return this.store.config.agenda; }
  get(id) { return this.all.find((x) => x.id === id) || null; }

  list() { return [...this.all].sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando)); }

  save(d) {
    const t = Date.parse(d.quando);
    if (!Number.isFinite(t)) throw new Error('Informe o dia e a hora.');
    if (!txt(d.titulo)) throw new Error('Informe o título do compromisso.');
    const old = d.id ? this.get(d.id) : null;
    const lem = Array.isArray(d.lembretes) ? d.lembretes : this.cfg.lembretes;
    const lembretes = [...new Set(lem.map((n) => Math.round(Number(n))).filter((n) => n > 0 && n <= 60 * 24 * 30))].sort((a, b) => b - a);
    const r = {
      id: old ? old.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      titulo: txt(d.titulo, 120), tipo: TIPOS[d.tipo] ? d.tipo : 'visita', quando: new Date(t).toISOString(),
      local: txt(d.local), contatoNome: txt(d.contatoNome, 100), contatoTelefone: txt(d.contatoTelefone, 40),
      imovelId: txt(d.imovelId, 40), obs: txt(d.obs, 1000), lembretes,
      avisarContato: d.avisarContato == null ? this.cfg.avisarContato : !!d.avisarContato,
      // lembretes já enviados (por antecedência). Mudou a data/hora? Reinicia.
      enviados: old && old.quando === new Date(t).toISOString() ? old.enviados : {},
      feito: old ? !!old.feito : false, criadoEm: old ? old.criadoEm : new Date().toISOString(),
    };
    if (old) this.all[this.all.indexOf(old)] = r; else this.all.push(r);
    this.store.save();
    return r;
  }
  remove(id) { const n = this.all.length; this.store.data.agenda = this.all.filter((x) => x.id !== id); this.store.save(); return n !== this.all.length; }
  setFeito(id, feito = true) { const r = this.get(id); if (!r) throw new Error('Compromisso não encontrado.'); r.feito = feito; this.store.save(); return r; }

  mensagemContato(r, now = Date.now()) {
    const nome = (r.contatoNome || '').split(' ')[0];
    const local = r.local ? ` (${r.local})` : '';
    return `Olá${nome ? ', ' + nome : ''}! Aqui é da ${this.store.config.nomeImobiliaria}. Passando para lembrar do nosso compromisso ${quando(r.quando, now)}: ${TIPOS[r.tipo].toLowerCase()} — ${r.titulo}${local}. Está tudo certo para você? Se precisar remarcar, é só me avisar por aqui.`;
  }
  mensagemEquipe(r, now = Date.now()) {
    return `Lembrete ${quando(r.quando, now)}: ${TIPOS[r.tipo]} — ${r.titulo}${r.local ? '. Local: ' + r.local : ''}${r.contatoNome ? '. Com ' + r.contatoNome + (r.contatoTelefone ? ' (' + r.contatoTelefone + ')' : '') : ''}.`;
  }

  // Chamado a cada minuto. Gera os avisos que já venceram e ainda não foram enviados.
  verificar(now = Date.now()) {
    let n = 0;
    for (const r of this.all) {
      if (r.feito) continue;
      const t = Date.parse(r.quando);
      if (t <= now) continue;
      const vencidos = r.lembretes.filter((m) => now >= t - m * 60000 && !r.enviados[m]);
      if (!vencidos.length) continue;
      const m = Math.min(...vencidos); // se o programa ficou fechado, avisa só o mais próximo
      for (const x of vencidos) r.enviados[x] = new Date(now).toISOString();
      const faltam = Math.max(1, Math.round((t - now) / 60000));
      const acoes = [];
      if (r.avisarContato && r.contatoTelefone) { const u = wa(r.contatoTelefone, this.mensagemContato(r, now)); if (u) acoes.push({ texto: 'WhatsApp para ' + (r.contatoNome || 'o contato'), url: u }); }
      for (const p of (this.cfg.telefones || [])) { const u = wa(p.telefone, this.mensagemEquipe(r, now)); if (u) acoes.push({ texto: 'Avisar ' + (p.nome || p.telefone), url: u }); }
      this.store.addAviso(`⏰ ${TIPOS[r.tipo]} ${quando(r.quando, now)} — ${r.titulo}${r.local ? ' (' + r.local + ')' : ''}. Faltam ${faltam > m + 5 ? 'cerca de ' : ''}${falta(m)}.`, 'agenda', acoes);
      n++;
    }
    if (n || this.all.some((r) => Object.keys(r.enviados).length)) this.store.save();
    return n;
  }

  ics(r) {
    const z = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const fim = new Date(Date.parse(r.quando) + 3600e3).toISOString();
    const e = (s) => String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const alarmes = r.lembretes.map((m) => `BEGIN:VALARM\r\nTRIGGER:-PT${m}M\r\nACTION:DISPLAY\r\nDESCRIPTION:${e(r.titulo)}\r\nEND:VALARM`).join('\r\n');
    return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Brito Imoveis//PT\r\nBEGIN:VEVENT\r\nUID:${r.id}@brito-imoveis\r\nDTSTAMP:${z(new Date().toISOString())}\r\nDTSTART:${z(r.quando)}\r\nDTEND:${z(fim)}\r\nSUMMARY:${e(TIPOS[r.tipo] + ' — ' + r.titulo)}\r\nLOCATION:${e(r.local)}\r\nDESCRIPTION:${e((r.contatoNome ? 'Contato: ' + r.contatoNome + ' ' + r.contatoTelefone + '\n' : '') + r.obs)}\r\n${alarmes}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  }
}

module.exports = { Agenda, TIPOS, falta };
