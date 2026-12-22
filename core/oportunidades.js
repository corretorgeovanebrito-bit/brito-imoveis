'use strict';
// Oportunidades da Carteira: cruzamento permanente comprador × imóvel/vendedor, dentro da carteira, na internet e misto.
// Roda sozinho quando algo muda (cadastro, preço, status, preferências, resultados de busca), só nos registros afetados.
// Não envia nenhuma mensagem: só avisa o corretor dentro do programa.
const crypto = require('crypto');
const L = require('./logic'); const P = require('./prospeccao');
const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
const norm = L.norm; const digitos = (s) => String(s || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
const ALQ = P.HA_ALQ;
const ATIVO_IMOVEL = new Set(['captado', 'anunciado', 'em_negociacao']);
const RURAL = new Set(['fazenda', 'sitio', 'chacara', 'rural']);

class Oportunidades {
  constructor(act) { this.act = act; this.timer = null; this.fila = new Set(); this.agendado = false; }
  get store() { return this.act.store; }
  get lista() { const d = this.store.data; d.oportunidades = d.oportunidades || []; return d.oportunidades; }
  _save() { try { this.store.save(); } catch (e) { /* ok */ } }
  // ---------- entidades normalizadas ----------
  _haImovel(i) { if (i.area == null) return null; return Math.round(i.area * (i.areaUnidade === 'alqueire' ? ALQ : i.areaUnidade === 'hectare' ? 1 : 0.0001) * 10) / 10; }
  _cid(c) { const x = L.findCity(c || ''); return { cidade: c || '', uf: x ? x[1] : '' }; }
  ofertas() {
    const out = [];
    for (const i of this.store.data.imoveis || []) { const ativo = ATIVO_IMOVEL.has(i.status); out.push({ key: 'im:' + i.id, fonte: 'carteira', kind: 'imovel', id: i.id, titulo: i.titulo, tipo: i.tipo, ha: this._haImovel(i), preco: i.preco || null, ...this._cid(i.cidade), vendedor: (i.proprietario || {}).nome || '', vendedorId: '', ativo, status: i.status, url: '' }); }
    for (const r of this.store.records) {
      if (r.tipo !== 'quer_vender' || r.categoria === 'parceiro') continue; const ativo = !r.descartado && !['perdido', 'fechado'].includes(r.etapa);
      const ha = r.areaMax || r.areaMin ? Math.round((r.areaMax || r.areaMin) * ALQ * 10) / 10 : null;
      out.push({ key: 'rg:' + r.id, fonte: r.origem === 'varredura' ? 'externa' : 'carteira', kind: 'vendedor', id: r.id, titulo: (r.nome || 'Vendedor') + (r.imovel && r.imovel !== 'qualquer' ? ' — ' + r.imovel : ''), tipo: r.imovel && r.imovel !== 'qualquer' ? r.imovel : null, ha, preco: r.preco || null, ...this._cid(r.cidade), vendedor: r.nome || '', vendedorId: r.id, ativo, status: r.etapa || 'novo', url: r.link || '' });
    }
    for (const v of this.act.prospeccao.d.vendaResultados || []) { if (v.naCarteira) continue; out.push({ key: 'ex:' + v.id, fonte: 'externa', kind: 'anuncio', id: v.id, titulo: v.titulo, tipo: v.tipo, ha: v.ha, preco: v.preco, cidade: v.cidade, uf: v.uf, vendedor: v.perfil || '', vendedorId: '', ativo: true, status: 'anúncio na internet', url: v.url }); }
    return out;
  }
  demandas() {
    const out = [];
    for (const r of this.store.records) {
      if (r.tipo !== 'quer_comprar' || r.categoria === 'parceiro') continue; const ativo = !r.descartado && !['perdido', 'fechado'].includes(r.etapa); const tp = r.imovel && r.imovel !== 'qualquer' ? r.imovel : null;
      const a = r.areaMin != null ? Math.round(r.areaMin * ALQ * 10) / 10 : null, b = r.areaMax != null ? Math.round(r.areaMax * ALQ * 10) / 10 : null; const faixa = a != null && b != null && b > a ? { min: a, max: b } : null;
      const txt = (r.obs || '') + ' ' + (r.imovel || ''); const c = this._cid(r.cidade);
      out.push({ key: 'rg:' + r.id, fonte: r.origem === 'varredura' ? 'externa' : 'carteira', kind: 'comprador', id: r.id, nome: r.nome || 'Comprador', status: r.etapa || 'novo', ativo, link: r.link || '', lead: { tipo: tp, rural: RURAL.has(tp) || /(fazenda|sitio|chacara|rural|gado|pecuaria|terra)/.test(norm(txt)), ha: faixa ? faixa.min : (a != null ? a : b), haMin: !faixa && a != null && b == null, haFaixa: faixa, preco: r.preco || null, cidade: c.cidade, uf: c.uf, localTipo: c.cidade ? 'declarada' : 'desconhecida' }, finalidade: P.finalidadeDe(txt) });
    }
    for (const l of this.act.prospeccao.listarLeads({})) { if (l.temp === 'sem_intencao' || l.status === 'descartado') continue; if (l.carteiraId) continue; out.push({ key: 'ld:' + l.id, fonte: 'externa', kind: 'lead', id: l.id, nome: l.nome, status: l.status, ativo: true, link: l.link, temp: l.temp, lead: { tipo: l.tipo, rural: l.rural, ha: l.ha, haMin: l.haMin, haFaixa: l.haFaixa, preco: l.preco, cidade: l.cidade, uf: l.uf, localTipo: l.localTipo }, finalidade: l.finalidade || [] }); }
    return out;
  }
  // ---------- cruzamento ----------
  _par(s, d) {
    if (!s.ativo || !d.ativo) return null; const c = P.compat({ id: s.key, tipo: s.tipo, ha: s.ha, preco: s.preco, cidade: s.cidade, uf: s.uf }, d.lead, 0); if (!c || c.pontos < 45) return null;
    const fin = (d.finalidade || []).length ? 'finalidade declarada: ' + d.finalidade.join(', ') : ''; return { c, fin };
  }
  _tipoOp(s, d) { return s.fonte === 'carteira' && d.fonte === 'carteira' ? 'carteira' : s.fonte === 'externa' && d.fonte === 'externa' ? 'internet' : 'mista'; }
  _podar() { const ti = this.lista.filter((x) => x.tipo === 'internet' && !x.favorita && (!x.status || x.status === 'nova')); if (ti.length > 400) { const fora = new Set(ti.sort((a, b) => (((b.historico || [])[0] || {}).pontos || 0) - (((a.historico || [])[0] || {}).pontos || 0)).slice(400).map((x) => x.id)); this.store.data.oportunidades = this.lista.filter((x) => !fora.has(x.id)); } }
  limparTudo() { const antes = this.lista.length; this.store.data.oportunidades = this.lista.filter((x) => x.tipo === 'carteira' || x.favorita || (x.status && x.status !== 'nova')); try { this.store.data.avisos = (this.store.data.avisos || []).filter((a) => !['oportunidade', 'lead', 'busca'].includes(a.tipo)); } catch (e) { /* ok */ } this._save(); return { removidas: antes - this.lista.length }; }
  _gravar(s, d, par, antes) {
    const id = 'op' + hash(s.key + '|' + d.key); let o = this.lista.find((x) => x.id === id); const base = { tipo: this._tipoOp(s, d), imovel: { key: s.key, kind: s.kind, id: s.id, titulo: s.titulo, tipo: s.tipo, ha: s.ha, preco: s.preco, cidade: s.cidade, url: s.url, fonte: s.fonte, situacao: s.status }, vendedor: { nome: s.vendedor, id: s.vendedorId }, comprador: { key: d.key, kind: d.kind, id: d.id, nome: d.nome, status: d.status, fonte: d.fonte, link: d.link, temp: d.temp || '' }, pontos: par.c.pontos, grau: par.c.grau, motivos: [...par.c.motivos, ...(par.fin ? [par.fin] : [])], avisos: par.c.avisos, ativa: true, motivoInativo: '' };
    if (o) { const reativou = !o.ativa; Object.assign(o, base, { atualizadaEm: new Date().toISOString() }); if (reativou) { o.reativadaEm = o.atualizadaEm; return { o, nova: true }; } return { o, nova: false }; }
    o = { id, ...base, identificadaEm: new Date().toISOString(), status: 'nova', historico: [{ quando: new Date().toISOString(), evento: 'identificada', pontos: par.c.pontos }] }; this.lista.unshift(o); if (this.lista.length > 3000) this._podar(); return { o, nova: true };
  }
  // verifica só as entidades afetadas: tipo 'oferta' (imóvel/vendedor/anúncio) ou 'demanda' (comprador/lead)
  verificar(eventos) {
    const sup = this.ofertas(), dem = this.demandas(); const novas = []; let analisados = 0;
    for (const ev of eventos) {
      if (ev.tipo === 'oferta') { const s = sup.find((x) => x.key === ev.key); if (!s) continue; for (const d of dem) { analisados++; const p = this._par(s, d); if (p) { const g = this._gravar(s, d, p); if (g.nova) novas.push({ ...g.o, _gatilho: ev }); } } }
      else { const d = dem.find((x) => x.key === ev.key); if (!d) continue; for (const s of sup) { analisados++; const p = this._par(s, d); if (p) { const g = this._gravar(s, d, p); if (g.nova) novas.push({ ...g.o, _gatilho: ev }); } } }
    }
    this.revalidar(sup, dem); this._avisar(novas); this._save(); return { novas: novas.length, analisados };
  }
  revalidar(sup, dem) { // vendido, descartado, comprador que não procura mais: deixa de ser oportunidade ativa
    sup = sup || this.ofertas(); dem = dem || this.demandas(); let mudou = 0;
    for (const o of this.lista) {
      const s = sup.find((x) => x.key === o.imovel.key), d = dem.find((x) => x.key === o.comprador.key); let motivo = '';
      if (!s) motivo = 'imóvel/vendedor não está mais cadastrado'; else if (!s.ativo) motivo = 'imóvel indisponível (' + s.status + ')'; else if (!d) motivo = 'comprador não está mais cadastrado'; else if (!d.ativo) motivo = 'comprador não está mais procurando (' + d.status + ')';
      if (!motivo) { const pp = this._par(s, d); if (!pp) motivo = 'não combina mais com as características/preferências atuais'; else { o.pontos = pp.c.pontos; o.grau = pp.c.grau; o.motivos = [...pp.c.motivos, ...(pp.fin ? [pp.fin] : [])]; o.avisos = pp.c.avisos; } }
      if (s) { o.imovel.situacao = s.status; o.imovel.preco = s.preco; o.imovel.ha = s.ha; o.imovel.titulo = s.titulo; } if (d) o.comprador.status = d.status;
      if (motivo && o.ativa) { o.ativa = false; o.motivoInativo = motivo; o.historico = [{ quando: new Date().toISOString(), evento: 'encerrada: ' + motivo }, ...(o.historico || [])].slice(0, 20); mudou++; }
      else if (!motivo && !o.ativa) { o.ativa = true; o.motivoInativo = ''; o.historico = [{ quando: new Date().toISOString(), evento: 'reativada' }, ...(o.historico || [])].slice(0, 20); mudou++; }
    }
    return mudou;
  }
  _frase(o) {
    const g = o._gatilho || {}; if (o.tipo === 'mista') return g.tipo === 'demanda' && o.comprador.fonte === 'externa' ? 'Uma pesquisa externa encontrou um possível comprador para um imóvel já cadastrado.' : g.tipo === 'oferta' && o.imovel.fonte === 'externa' ? 'Um imóvel encontrado na internet combina com um comprador da sua carteira.' : 'Oportunidade que combina dados da sua carteira e da internet.';
    if (o.tipo === 'internet') return 'Pesquisa externa: um comprador e um imóvel encontrados na internet combinam entre si.';
    if (o.imovel.kind === 'vendedor' && o.comprador.kind === 'comprador') return 'Foi identificada uma nova oportunidade entre um comprador e um vendedor da sua carteira.';
    return g.tipo === 'demanda' ? 'Um imóvel já cadastrado corresponde ao que um cliente está procurando.' : 'Foi encontrado um comprador na sua carteira que pode ter interesse neste imóvel.';
  }
  _avisar(novas) {
    if (!novas.length) return; const por = {}; for (const o of novas) { const f = this._frase(o); (por[f] = por[f] || []).push(o); }
    for (const [f, os] of Object.entries(por)) { const o = os[0]; try { this.store.data.avisos = (this.store.data.avisos || []).filter((a) => !(a.tipo === 'oportunidade' && !a.lido && String(a.texto).startsWith(f))); } catch (e) { /* ok */ } this.store.addAviso(f + ' ' + (os.length > 1 ? '(' + os.length + ' novas) Ex.: ' : '') + o.comprador.nome + ' × ' + (o.imovel.titulo || 'imóvel') + ' — compatibilidade ' + o.grau + '. Veja em Busca › Oportunidades.', 'oportunidade', [{ texto: '💼 Abrir oportunidades', tab: 'scan' }]); }
  }
  // chamada pelos ganchos (cadastro/edição/status/preço/preferências/novos resultados). Agrupa eventos do mesmo instante.
  aoMudar(kind, id) {
    const ev = []; const add = (tipo, key) => ev.push({ tipo, key });
    if (kind === 'registro') { const r = this.store.records.find((x) => x.id === id); if (r) { if (r.tipo === 'quer_vender') add('oferta', 'rg:' + id); else if (r.tipo === 'quer_comprar') add('demanda', 'rg:' + id); } }
    else if (kind === 'imovel') add('oferta', 'im:' + id); else if (kind === 'lead') add('demanda', 'ld:' + id); else if (kind === 'anuncio') add('oferta', 'ex:' + id);
    for (const e of ev) this.fila.add(JSON.stringify(e)); if (!this.agendado) { this.agendado = true; setImmediate(() => this.processar()); }
    if (!ev.length) { this.revalidar(); this._save(); }
  }
  processar() { this.agendado = false; const evs = [...this.fila].map((x) => JSON.parse(x)); this.fila.clear(); if (!evs.length) return; try { this.verificar(evs); } catch (e) { try { this.store.addAviso('Não consegui verificar oportunidades agora: ' + e.message, 'erro'); } catch (x) { /* ok */ } } }
  completa() { const sup = this.ofertas(), dem = this.demandas(); return this.verificar([...sup.map((s) => ({ tipo: 'oferta', key: s.key }))]); } // varredura periódica
  agendar() { if (this.timer) return; setTimeout(() => { try { this.completa(); } catch (e) { /* ok */ } }, 20000).unref(); this.timer = setInterval(() => { try { this.completa(); } catch (e) { /* ok */ } }, 6 * 3600 * 1000); if (this.timer.unref) this.timer.unref(); }
  // ---------- consulta ----------
  listar(f = {}) {
    let r = this.lista.slice(); if (f.ativas !== false) r = r.filter((x) => x.ativa); if (f.tipo) r = r.filter((x) => x.tipo === f.tipo); if (f.status) r = r.filter((x) => x.status === f.status); if (f.compat) { const min = { muito_alto: 85, alto: 70, moderado: 45 }[f.compat] || 0; r = r.filter((x) => x.pontos >= min); }
    if (f.q) r = r.filter((x) => norm([x.comprador.nome, x.imovel.titulo, x.vendedor.nome, x.imovel.cidade].join(' ')).includes(norm(f.q)));
    return r.sort((a, b) => b.pontos - a.pontos || String(b.identificadaEm).localeCompare(String(a.identificadaEm))).map((x) => ({ ...x, tipoRotulo: { carteira: 'Da carteira', internet: 'Da internet', mista: 'Carteira + internet' }[x.tipo] }));
  }
  marcar(id, status) { const o = this.lista.find((x) => x.id === id); if (!o) return null; if (!['nova', 'acompanhada', 'descartada', 'negociando'].includes(status)) throw new Error('Status inválido'); o.status = status; o.historico = [{ quando: new Date().toISOString(), evento: 'marcada como ' + status }, ...(o.historico || [])].slice(0, 20); this._save(); return o; }
  resumo() { const a = this.lista.filter((x) => x.ativa); return { carteira: a.filter((x) => x.tipo === 'carteira').length, internet: a.filter((x) => x.tipo === 'internet').length, mista: a.filter((x) => x.tipo === 'mista').length, acompanhadas: a.filter((x) => x.status === 'acompanhada').length, total: a.length }; }
  // ---------- identidade: lead da internet × cliente da carteira ----------
  relacionarLead(l) {
    const tels = (l.contato && l.contato.telefones || []).map(digitos).filter(Boolean); const nome = norm(l.nome || ''); let forte = null, possivel = null;
    for (const r of this.store.records) { if (r.descartado) continue; const rt = digitos(r.contato); if (rt && tels.some((t) => t === rt || (t.length >= 10 && rt.endsWith(t.slice(-10))))) { forte = r; break; } if (!possivel && nome.length > 5 && nome.split(' ').length >= 2 && norm(r.nome || '') === nome) possivel = r; }
    if (forte) return { id: forte.id, nome: forte.nome, forca: 'forte', motivo: 'mesmo telefone' }; if (possivel) return { id: possivel.id, nome: possivel.nome, forca: 'possivel', motivo: 'mesmo nome (conferir se é a mesma pessoa)' }; return null;
  }
  jaCadastrado(it) { // anúncio da internet que já existe na carteira de imóveis
    const tel = digitos(it.telefone); for (const i of this.store.data.imoveis || []) {
      if (tel && digitos((i.proprietario || {}).telefone) && digitos(i.proprietario.telefone).endsWith(tel.slice(-10))) return i; if (it.url && ((i.videoLink || '') + (i.descricao || '') + (i.obs || '')).includes(it.url)) return i;
      if (i.tipo === it.tipo && it.preco && i.preco === it.preco && norm(i.cidade || '') && norm(it.cidade || '').startsWith(norm(i.cidade).split(' ')[0]) && this._haImovel(i) != null && it.ha != null && Math.abs(this._haImovel(i) - it.ha) < 1) return i;
    } return null;
  }
}
module.exports = { Oportunidades };
