'use strict';
// Conversas do Gbizinho: vários chats independentes, classificação (imobiliária / geral / dúvida),
// retenção de 48 h só para conversa GERAL, e exclusão automática segura.
// Cada chat é um arquivo próprio (CHATS/<id>.jsonl, uma mensagem por linha) + um índice leve (CHATS/indice.json),
// para abrir rápido e carregar o histórico aos poucos.
const fs = require('fs');
const path = require('path');
const { norm } = require('./logic');

const HORA = 36e5;
const dia = (d) => d.toISOString().slice(0, 10);

class Chats {
  constructor(store, dir, act) { this.store = store; this.act = act; this.dir = path.join(dir, 'CHATS'); this.idx = null; fs.mkdirSync(this.dir, { recursive: true }); this._carrega(); }
  get retencaoMs() { const h = Number(this.store.config.retencaoChatsHoras); return (Number.isFinite(h) && h > 0 ? h : 48) * HORA; }
  _carrega() { try { this.idx = JSON.parse(fs.readFileSync(path.join(this.dir, 'indice.json'), 'utf8')); } catch (e) { this.idx = { chats: [] }; } if (!Array.isArray(this.idx.chats)) this.idx.chats = []; }
  _salva() { const t = path.join(this.dir, 'indice.json.tmp'); fs.writeFileSync(t, JSON.stringify(this.idx)); fs.renameSync(t, path.join(this.dir, 'indice.json')); }
  _arq(id) { return path.join(this.dir, path.basename(id) + '.jsonl'); }
  get(id) { return this.idx.chats.find((c) => c.id === id) || null; }

  criar(titulo) {
    const c = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), titulo: String(titulo || 'Nova conversa').slice(0, 80), criada: new Date().toISOString(), ultima: new Date().toISOString(), categoria: 'duvida', importante: false, manualImob: false, vinculos: { imoveis: [], pessoas: [] }, n: 0, sinais: { imob: 0, geral: 0, duvida: 0 } };
    this.idx.chats.unshift(c); this._salva(); return c;
  }

  // ---- classificação ----
  sinal(texto, r) { // 'imob' | 'geral' | 'duvida' para UMA mensagem
    const e = this.act.escopo; const s = e.sinais ? e.sinais(texto) : { imovel: false, fora: false };
    const vinc = this._vinculos(texto);
    if (s.imovel || vinc.imoveis.length || vinc.pessoas.length) return 'imob';
    if (r && (r.propostas && r.propostas.length || r.passos && r.passos.length)) return 'imob';
    if (r && r.modo === 'geral' && s.fora) return 'geral';
    if (r && r.modo === 'geral') return 'geral';
    return 'duvida';
  }
  _vinculos(texto) {
    const n = norm(texto); const out = { imoveis: [], pessoas: [] }; if (!n) return out;
    for (const i of this.store.data.imoveis || []) { const t = norm(i.titulo || ''); if (t.length >= 5 && n.includes(t)) out.imoveis.push(i.id); }
    for (const p of this.store.records || []) { const t = norm(p.nome || ''); if (t.length >= 6 && t.includes(' ') && n.includes(t)) out.pessoas.push(p.id); }
    return out;
  }
  _reclassifica(c) {
    if (c.manualImob || c.sinais.imob > 0 || c.vinculos.imoveis.length || c.vinculos.pessoas.length) c.categoria = 'imobiliaria'; // sticky: nunca volta a "geral"
    else if (c.sinais.geral > 0 && c.sinais.duvida === 0) c.categoria = 'geral';
    else c.categoria = 'duvida'; // na dúvida: preserva
  }
  exclusaoPrevista(c) { return c.categoria === 'geral' && !c.importante ? new Date(Date.parse(c.ultima) + this.retencaoMs).toISOString() : null; }

  // ---- mensagens ----
  adicionar(id, papel, texto, extra = {}) { const c = this.get(id); if (!c) return null; const m = { p: papel, t: String(texto || '').slice(0, 8000), q: new Date().toISOString(), ...extra }; fs.appendFileSync(this._arq(id), JSON.stringify(m) + '\n'); c.n++; return m; }
  registrarTurno(id, mensagem, r) { // chamado depois que o Gbizinho respondeu
    let c = id ? this.get(id) : null; if (!c) c = this.criar(String(mensagem).slice(0, 48));
    const sig = this.sinal(mensagem, r); c.sinais[sig]++;
    const v = this._vinculos(mensagem + ' ' + (r && r.resposta || '')); for (const k of ['imoveis', 'pessoas']) for (const x of v[k]) if (!c.vinculos[k].includes(x)) c.vinculos[k].push(x);
    if (c.n === 0 && /^nova conversa$/i.test(c.titulo)) c.titulo = String(mensagem).replace(/\s+/g, ' ').slice(0, 48);
    this.adicionar(c.id, 'eu', mensagem); this.adicionar(c.id, 'ia', r && r.resposta || '', { modo: r && r.modo || '', estado: r && r.estado || '' });
    c.ultima = new Date().toISOString(); // cada interação renova as 48 h
    const antes = c.categoria; this._reclassifica(c); this._salva();
    return { chatId: c.id, categoria: c.categoria, reclassificada: antes !== c.categoria, exclusaoPrevista: this.exclusaoPrevista(c) };
  }
  mensagens(id, { antes, limite = 30 } = {}) { // paginação: devolve as últimas `limite` anteriores ao índice `antes`
    const c = this.get(id); if (!c) return null; let linhas = []; try { linhas = fs.readFileSync(this._arq(id), 'utf8').split('\n').filter(Boolean); } catch (e) { /* vazio */ }
    const fim = antes == null ? linhas.length : Math.max(0, Math.min(Number(antes), linhas.length)); const ini = Math.max(0, fim - limite);
    const msgs = linhas.slice(ini, fim).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
    return { mensagens: msgs, inicio: ini, total: linhas.length, temMais: ini > 0 };
  }
  ultimas(id, n = 8) { const r = this.mensagens(id, { limite: n }); return r ? r.mensagens.map((m) => ({ papel: m.p, texto: m.t })) : []; }

  // ---- lista, busca, edição ----
  listar({ q, limite = 60, offset = 0 } = {}) {
    let l = this.idx.chats.slice().sort((a, b) => (a.ultima < b.ultima ? 1 : -1));
    if (q) { const k = norm(q); l = l.filter((c) => norm(c.titulo).includes(k) || this._achaTexto(c.id, k)); }
    return { total: l.length, chats: l.slice(offset, offset + limite).map((c) => this.vista(c)) };
  }
  _achaTexto(id, k) { try { return norm(fs.readFileSync(this._arq(id), 'utf8')).includes(k); } catch (e) { return false; } }
  vista(c) { return { id: c.id, titulo: c.titulo, criada: c.criada, ultima: c.ultima, categoria: c.categoria, importante: !!c.importante, mensagens: c.n, exclusaoPrevista: this.exclusaoPrevista(c), vinculos: { imoveis: c.vinculos.imoveis.length, pessoas: c.vinculos.pessoas.length } }; }
  renomear(id, t) { const c = this.get(id); if (!c) throw new Error('Conversa não encontrada.'); c.titulo = String(t || '').trim().slice(0, 80) || c.titulo; this._salva(); return this.vista(c); }
  marcar(id, { importante, imobiliaria }) { const c = this.get(id); if (!c) throw new Error('Conversa não encontrada.'); if (typeof importante === 'boolean') c.importante = importante; if (imobiliaria === true) c.manualImob = true; this._reclassifica(c); this._salva(); return this.vista(c); }
  excluir(id, origem = 'manual') { const c = this.get(id); if (!c) return false; this.idx.chats = this.idx.chats.filter((x) => x.id !== id); try { fs.unlinkSync(this._arq(id)); } catch (e) { /* sem arquivo */ } this._salva(); this._registro(origem, c); return true; }
  _registro(origem, c) { try { const d = this.store.data; d.execucoes = d.execucoes || []; d.execucoes.unshift({ quando: new Date().toISOString(), ferramenta: 'excluir_conversa', estado: 'concluida', detalhe: origem + ': "' + c.titulo + '" (' + c.categoria + ', ' + c.n + ' msgs)', args: c.id }); d.execucoes.length = Math.min(d.execucoes.length, 100); this.store.save({ semBackup: true }); } catch (e) { /* ok */ } }
  exportar(id) { const c = this.get(id); if (!c) return null; const todas = this.mensagens(id, { limite: 1e9 }).mensagens; return 'GBI IMOB · Conversa: ' + c.titulo + '\nCriada em ' + c.criada + ' · Categoria: ' + c.categoria + '\n\n' + todas.map((m) => '[' + new Date(m.q).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + '] ' + (m.p === 'ia' ? 'Gbizinho' : 'Você') + ': ' + m.t).join('\n\n') + '\n'; }
  exportarTudo() { return { exportadoEm: new Date().toISOString(), conversas: this.idx.chats.map((c) => ({ ...this.vista(c), mensagens: this.mensagens(c.id, { limite: 1e9 }).mensagens })) }; }

  // ---- limpeza automática segura (só conversa GERAL vencida) ----
  limpar(agora = Date.now()) {
    const out = { excluidas: 0, preservadas: 0 };
    for (const c of this.idx.chats.slice()) {
      const ult = Date.parse(c.ultima);
      const podeExcluir = Number.isFinite(ult) && agora - ult > this.retencaoMs // 1-2) prazo passou, contando da última interação
        && c.categoria === 'geral' // 3) classificada como geral
        && !c.importante && !c.manualImob // 4) não importante
        && c.sinais && c.sinais.duvida === 0 && c.sinais.imob === 0 // 5) sem dúvida de classificação
        && !c.vinculos.imoveis.length && !c.vinculos.pessoas.length; // 6) sem vínculo com imóvel/negociação/pessoa
      if (podeExcluir) { this.excluir(c.id, 'automática (48 h sem interação)'); out.excluidas++; } else if (agora - ult > this.retencaoMs) out.preservadas++;
    }
    return out;
  }
  agendar() { this.limpar(); const t = setInterval(() => { try { this.limpar(); } catch (e) { /* tenta na próxima */ } }, HORA / 2); if (t.unref) t.unref(); }
}
module.exports = { Chats };
