'use strict';
// WhatsApp por dentro do programa: a IA/Gbizinho PREPARA a mensagem; só o corretor APROVA (botão na tela); o programa envia
// pelo WhatsApp Web que o próprio corretor conectou. Nada de envio em massa: cada mensagem é individual e aprovada.
const fs = require('fs'); const path = require('path'); const L = require('./logic');
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const digitos = (t) => String(t || '').replace(/\D/g, '');
const foneBR = (t) => { let d = digitos(t); if (d.startsWith('00')) d = d.slice(2); if (d.length === 10 || d.length === 11) d = '55' + d; return d; };
const foneOk = (d) => /^55\d{10,11}$/.test(d) || /^\d{11,15}$/.test(d);
const mascara = (d) => d.startsWith('55') && d.length >= 12 ? '+55 (' + d.slice(2, 4) + ') ' + d.slice(4, d.length - 4) + '-' + d.slice(-4) : '+' + d;
const ESTADOS_FIM = ['enviada', 'entregue', 'lida', 'falhou', 'cancelada'];
const LIMITE_HORA = 20, INTERVALO_MS = 8000;

class Whatsapp {
  constructor(act, dataDir, deps = {}) { this.act = act; this.arq = path.join(dataDir, 'whatsapp-envios.json'); this.deps = deps; this.itens = []; this.ultEnvio = 0; try { this.itens = JSON.parse(fs.readFileSync(this.arq, 'utf8')).itens || []; } catch (e) { this.itens = []; }
    for (const i of this.itens) if (i.estado === 'enviando') { i.estado = 'falhou'; i.erro = 'O programa fechou durante o envio. Confira no WhatsApp antes de reenviar.'; } this._salvar(); this.n = this.itens.length; }
  _salvar() { try { this.itens = this.itens.slice(-500); fs.writeFileSync(this.arq, JSON.stringify({ itens: this.itens }, null, 1)); } catch (e) { /* histórico é opcional */ } }
  _pessoas() {
    const out = []; const st = this.act.store;
    for (const r of st.records || []) { if (r.descartado) continue; const f = foneBR(L.soDigitos ? L.soDigitos(r.contato) : r.contato); if (f && foneOk(f)) out.push({ id: 'r:' + r.id, nome: r.nome || '', telefone: f, origem: r.parceiro ? 'parceiro' : 'carteira', detalhe: [r.tipo, r.cidade].filter(Boolean).join(' · ') }); }
    try { for (const i of new (require('./imoveis').Imoveis)(st, st.dir).list()) { const p = i.proprietario || {}; const f = foneBR(p.telefone); if (p.nome && f && foneOk(f)) out.push({ id: 'i:' + i.id, nome: p.nome, telefone: f, origem: 'proprietário', detalhe: i.titulo || '' }); } } catch (e) { /* sem imóveis */ }
    return out;
  }
  buscarContato(q) {
    const k = norm(q); if (!k) throw new Error('Diga o nome (ou parte do nome) do contato.');
    const ws = k.split(' ').filter((w) => w.length >= 2); const seen = new Set(); const achados = [];
    for (const p of this._pessoas()) { const nn = norm(p.nome); if (!ws.every((w) => nn.includes(w))) continue; const ch = p.telefone + '|' + nn; if (seen.has(ch)) continue; seen.add(ch); achados.push({ ...p, telefone_mascarado: mascara(p.telefone), exato: nn === k }); }
    achados.sort((a, b) => (b.exato ? 1 : 0) - (a.exato ? 1 : 0)); return achados.slice(0, 10);
  }
  _novo(o) { const it = { id: 'w' + (++this.n) + '-' + Date.now().toString(36), quando: new Date().toISOString(), estado: 'aguardando', erro: '', ...o }; this.itens.push(it); this._salvar(); return it; }
  _ver(id) { const it = this.itens.find((x) => x.id === id); if (!it) throw new Error('Mensagem não encontrada.'); return it; }
  _pub(it) { return { id: it.id, estado: it.estado, contato: it.contato, telefone: mascara(it.telefone), texto: it.texto, ia: it.ia, quando: it.quando, aprovadoEm: it.aprovadoEm || '', enviadoEm: it.enviadoEm || '', erro: it.erro || '' }; }
  // A IA/Gbizinho prepara. Nunca envia.
  preparar({ contato_id, contato, telefone, texto, ia }) {
    texto = String(texto || '').trim(); if (!texto) throw new Error('Falta o texto da mensagem.'); if (texto.length > 3000) throw new Error('Texto longo demais (máximo 3000 letras).');
    let alvo = null;
    if (contato_id) alvo = this._pessoas().find((p) => p.id === contato_id); else if (telefone) { const f = foneBR(telefone); if (!foneOk(f)) throw new Error('Número inválido. Use DDD + número.'); const dono = this._pessoas().find((p) => p.telefone === f); alvo = { id: dono ? dono.id : '', nome: dono ? dono.nome : (contato || 'Número informado'), telefone: f }; }
    else { const lista = this.buscarContato(contato); if (!lista.length) throw new Error('Não achei "' + contato + '" na carteira, nos parceiros nem entre os proprietários. Informe o telefone.'); const ex = lista.filter((p) => p.exato); if (lista.length > 1 && ex.length !== 1) return { precisa_escolher: true, aviso: 'Achei mais de um contato. Pergunte ao corretor qual é e chame de novo com contato_id.', opcoes: lista.map((p) => ({ contato_id: p.id, nome: p.nome, telefone: p.telefone_mascarado, origem: p.origem, detalhe: p.detalhe })) }; alvo = ex[0] || lista[0]; }
    if (!alvo) throw new Error('Contato não encontrado.');
    const it = this._novo({ contato: alvo.nome, contato_id: alvo.id || '', telefone: alvo.telefone, texto, ia: ia || 'Gbizinho' });
    return { ...this._pub(it), aviso: 'NÃO foi enviada. O corretor precisa aprovar na tela do GBI IMOB (botões Enviar, Editar e Cancelar). Use whatsapp_status para saber o resultado.' };
  }
  pendentes() { return this.itens.filter((i) => i.estado === 'aguardando').map((i) => this._pub(i)); }
  historico(n = 50) { return this.itens.slice(-n).reverse().map((i) => this._pub(i)); }
  editar(id, texto) { const it = this._ver(id); if (it.estado !== 'aguardando') throw new Error('Esta mensagem já foi ' + it.estado + '.'); texto = String(texto || '').trim(); if (!texto) throw new Error('Texto vazio.'); it.texto = texto.slice(0, 3000); this._salvar(); return this._pub(it); }
  cancelar(id) { const it = this._ver(id); if (!ESTADOS_FIM.includes(it.estado) && it.estado !== 'enviando') { it.estado = 'cancelada'; this._salvar(); } return this._pub(it); }
  // Só o corretor (botão na tela) chega aqui.
  async aprovar(id, texto) {
    const it = this._ver(id); if (it.estado !== 'aguardando') throw new Error('Esta mensagem já foi ' + it.estado + '.'); if (texto && String(texto).trim()) it.texto = String(texto).trim().slice(0, 3000);
    const hora = this.itens.filter((x) => x.enviadoEm && Date.now() - Date.parse(x.enviadoEm) < 3600e3).length; if (hora >= LIMITE_HORA) throw new Error('Limite de ' + LIMITE_HORA + ' mensagens por hora, para o WhatsApp não bloquear o seu número. Tente mais tarde.');
    if (typeof this.deps.enviar !== 'function') throw new Error('O envio direto só funciona no programa instalado, com o WhatsApp conectado (menu Assistente › WhatsApp).');
    it.estado = 'enviando'; it.aprovadoEm = new Date().toISOString(); this._salvar();
    const espera = this.ultEnvio + INTERVALO_MS - Date.now(); if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    try { const r = await this.deps.enviar({ telefone: it.telefone, texto: it.texto }); this.ultEnvio = Date.now(); it.estado = r && r.estado ? r.estado : 'enviada'; it.enviadoEm = new Date().toISOString(); if (r && r.aviso) it.aviso = r.aviso; }
    catch (e) { it.estado = 'falhou'; it.erro = String(e.message || e).slice(0, 300); }
    this._salvar(); return this._pub(it);
  }
  status(id) { if (!id) return { ultimas: this.historico(10) }; return this._pub(this._ver(id)); }
  async lerConversa({ contato_id, contato, telefone, quantas }) {
    let f = telefone ? foneBR(telefone) : ''; let nome = contato || '';
    if (!f) { const p = contato_id ? this._pessoas().find((x) => x.id === contato_id) : this.buscarContato(contato)[0]; if (!p) throw new Error('Contato não encontrado.'); f = p.telefone; nome = p.nome; }
    if (typeof this.deps.ler !== 'function') throw new Error('A leitura de conversa só funciona no programa instalado, com o WhatsApp conectado.');
    const r = await this.deps.ler({ telefone: f, quantas: Math.max(1, Math.min(50, Number(quantas) || 20)) }); return { contato: nome, telefone: mascara(f), ...r };
  }
}
module.exports = { Whatsapp, foneBR, mascara };
