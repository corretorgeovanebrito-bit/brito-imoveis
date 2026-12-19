'use strict';
// Imóveis captados: os imóveis que os proprietários (ou corretores parceiros) passaram para a imobiliária vender.
const fs = require('fs');
const path = require('path');
const L = require('./logic');

const TIPOS = ['casa', 'apartamento', 'terreno', 'sitio', 'chacara', 'fazenda', 'comercial'];
const STATUS = ['captado', 'anunciado', 'em_negociacao', 'vendido', 'suspenso'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : null; };
const txt = (v, n = 300) => String(v == null ? '' : v).trim().slice(0, n);

class Imoveis {
  constructor(store, dir) { this.store = store; this.dir = path.join(dir, 'fotos'); }
  get all() { return this.store.data.imoveis; }
  get(id) { return this.all.find((x) => x.id === id) || null; }
  _muda(id) { if (this.store.onMudanca) { try { this.store.onMudanca('imovel', id); } catch (e) { /* ok */ } } }

  comissao(i) {
    const v = num(i.preco), pct = num(i.comissaoPct);
    if (v == null || pct == null) return null;
    const total = Math.round(v * pct) / 100;
    const parc = i.parceiro && i.parceiro.tem;
    const div = parc ? (num(i.parceiro.divisaoPct) ?? 50) : 0;
    const parte = Math.round(total * (100 - div)) / 100;
    return { total, nossa: parte, parceiro: Math.round((total - parte) * 100) / 100 };
  }

  view(i) { return { ...i, comissaoCalc: this.comissao(i) }; }
  list() { return this.all.map((i) => this.view(i)); }

  save(d) {
    const tipo = TIPOS.includes(d.tipo) ? d.tipo : 'casa';
    if (!txt(d.titulo) && !txt(d.endereco) && !txt(d.cidade)) throw new Error('Informe ao menos o título, o endereço ou a cidade do imóvel.');
    const old = d.id ? this.get(d.id) : null;
    const parc = d.parceiro || {};
    const r = {
      id: old ? old.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      criadoEm: old ? old.criadoEm : new Date().toISOString(),
      tipo, titulo: txt(d.titulo, 120) || (tipo + ' em ' + txt(d.cidade, 60)),
      status: STATUS.includes(d.status) ? d.status : 'captado',
      cidade: txt(d.cidade, 80), bairro: txt(d.bairro, 80), endereco: txt(d.endereco, 200),
      area: num(d.area), areaUnidade: ['m2', 'alqueire', 'hectare'].includes(d.areaUnidade) ? d.areaUnidade : 'm2',
      quartos: num(d.quartos), banheiros: num(d.banheiros), vagas: num(d.vagas),
      preco: num(d.preco), precoMinimo: num(d.precoMinimo),
      comissaoPct: num(d.comissaoPct), exclusividade: !!d.exclusividade, ateExclusividade: txt(d.ateExclusividade, 20),
      matricula: txt(d.matricula, 60), descricao: txt(d.descricao, 3000), obs: txt(d.obs, 2000),
      proprietario: { nome: txt((d.proprietario || {}).nome, 120), telefone: txt((d.proprietario || {}).telefone, 40), email: txt((d.proprietario || {}).email, 120) },
      parceiro: { tem: !!parc.tem, nome: txt(parc.nome, 120), telefone: txt(parc.telefone, 40), creci: txt(parc.creci, 30), divisaoPct: num(parc.divisaoPct) ?? 50 },
      fotos: old ? old.fotos : [],
      videos: old ? (old.videos || []) : [],
      videoLink: txt(d.videoLink, 300),
    };
    if (old) this.all[this.all.indexOf(old)] = r; else this.all.push(r);
    this.store.save(); this._muda(r.id);
    return this.view(r);
  }

  setStatus(id, status) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    if (!STATUS.includes(status)) throw new Error('Status inválido.');
    i.status = status; this.store.save(); this._muda(id); return this.view(i);
  }

  remove(id) {
    const n = this.all.length;
    this.store.data.imoveis = this.all.filter((x) => x.id !== id);
    try { fs.rmSync(path.join(this.dir, path.basename(id)), { recursive: true, force: true }); } catch (e) {}
    this.store.save(); this._muda(id);
    return n !== this.all.length;
  }

  addFoto(id, dataUrl) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
    if (!m) throw new Error('Foto inválida.');
    if (i.fotos.length >= 20) throw new Error('Máximo de 20 fotos por imóvel.');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 6e6) throw new Error('Foto grande demais.');
    const nome = Date.now().toString(36) + Math.random().toString(36).slice(2, 4) + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    const d = path.join(this.dir, path.basename(id));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, nome), buf);
    i.fotos.push(nome); this.store.save();
    return this.view(i);
  }
  delFoto(id, nome) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    i.fotos = i.fotos.filter((f) => f !== nome);
    try { fs.unlinkSync(path.join(this.dir, path.basename(id), path.basename(nome))); } catch (e) {}
    this.store.save(); return this.view(i);
  }
  fotoPath(id, nome) {
    if (!/^[a-z0-9]+\.(jpg|png|webp)$/.test(nome || '')) return null;
    const i = this.get(id); if (!i || !i.fotos.includes(nome)) return null;
    const p = path.join(this.dir, path.basename(id), nome);
    return fs.existsSync(p) ? p : (this.nuvem ? this.nuvem(id, nome) : null);
  }

  videoDir(id) { return path.join(this.dir, path.basename(id)); }
  novoVideo(id, nomeOriginal) { // devolve {caminho, nome}; o servidor grava o arquivo por streaming
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    const ext = (/\.(mp4|mov|webm|m4v)$/i.exec(nomeOriginal || '') || [])[1];
    if (!ext) throw new Error('Use um vídeo .mp4, .mov, .webm ou .m4v.');
    if ((i.videos || []).length >= 5) throw new Error('Máximo de 5 vídeos por imóvel.');
    const nome = Date.now().toString(36) + Math.random().toString(36).slice(2, 4) + '.' + ext.toLowerCase();
    fs.mkdirSync(this.videoDir(id), { recursive: true });
    return { caminho: path.join(this.videoDir(id), nome), nome };
  }
  addVideo(id, nome) { const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.'); (i.videos = i.videos || []).push(nome); this.store.save(); return this.view(i); }
  delVideo(id, nome) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    i.videos = (i.videos || []).filter((v) => v !== nome);
    try { fs.unlinkSync(path.join(this.videoDir(id), path.basename(nome))); } catch (e) {}
    this.store.save(); return this.view(i);
  }
  videoPath(id, nome) {
    if (!/^[a-z0-9]+\.(mp4|mov|webm|m4v)$/.test(nome || '')) return null;
    const i = this.get(id); if (!i || !(i.videos || []).includes(nome)) return null;
    const p = path.join(this.videoDir(id), nome); return fs.existsSync(p) ? p : (this.nuvem ? this.nuvem(id, nome) : null);
  }

  // Compradores da carteira/busca que combinam com o imóvel (tipo, preço e distância).
  compradores(id, raioKm) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    const raio = raioKm || this.store.config.raioPadrao || 200;
    const c0 = L.findCity(i.cidade);
    const a = c0 ? { lat: c0[2], lng: c0[3] } : null;
    const out = [];
    for (const r of this.store.records) {
      if (r.tipo !== 'quer_comprar' || r.descartado || r.categoria === 'parceiro') continue;
      if (r.imovel && r.imovel !== 'qualquer' && r.imovel !== i.tipo) continue;
      if (r.preco && i.preco && i.preco > r.preco * 1.1) continue;
      let km = null;
      const c1 = L.findCity(r.cidade);
      if (a && c1) { km = Math.round(L.dist(a, { lat: c1[2], lng: c1[3] })); if (km > raio) continue; }
      out.push({ id: r.id, nome: r.nome, contato: r.contato || '', cidade: r.cidade || '', preco: r.preco || null, km, origem: r.origem || '' });
    }
    return out.sort((x, y) => (x.km ?? 9999) - (y.km ?? 9999));
  }

  // Ficha para mandar ao comprador: SEM dados do proprietário e SEM comissão.
  ficha(id, { logoDataUrl, nome, whatsapp, fotosDataUrls }) {
    const i = this.get(id); if (!i) throw new Error('Imóvel não encontrado.');
    const un = { m2: 'm²', alqueire: 'alqueires', hectare: 'hectares' }[i.areaUnidade];
    const preco = i.preco != null ? i.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Consulte';
    const lin = [i.area != null ? `Área: ${i.area.toLocaleString('pt-BR')} ${un}` : '', i.quartos ? `${i.quartos} quarto(s)` : '', i.banheiros ? `${i.banheiros} banheiro(s)` : '', i.vagas ? `${i.vagas} vaga(s)` : ''].filter(Boolean);
    const local = [i.bairro, i.cidade].filter(Boolean).join(', ');
    const texto = `*${i.titulo}*\n${local}\n${lin.join(' · ')}\nValor: ${preco}\n${i.descricao ? '\n' + i.descricao + '\n' : ''}\nFale com ${nome}${whatsapp ? ': ' + whatsapp : ''}`;
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(i.titulo)}</title><style>
@page{size:A4;margin:14mm}body{font:14px/1.5 system-ui,Segoe UI,sans-serif;color:#17301c;max-width:780px;margin:0 auto;padding:18px}
header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #b8862e;padding-bottom:8px}header img{height:56px}header b{font-size:18px}
h1{margin:14px 0 2px;font-size:24px}.l{color:#5d6a5c}.p{font-size:26px;font-weight:700;color:#1f5a2e;margin:8px 0}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.g img{width:100%;height:210px;object-fit:cover;border-radius:10px}
.i{display:inline-block;background:#f1ece0;border-radius:20px;padding:3px 12px;margin:2px 4px 2px 0}footer{margin-top:18px;padding-top:8px;border-top:1px solid #ddd;font-size:13px}</style></head><body>
<header>${logoDataUrl ? `<img src="${logoDataUrl}" alt="">` : ''}<b>${esc(nome)}</b></header>
<h1>${esc(i.titulo)}</h1><div class="l">${esc(local)}</div><div class="p">${esc(preco)}</div>
<div>${lin.map((x) => `<span class="i">${esc(x)}</span>`).join('')}</div>
<div class="g">${(fotosDataUrls || []).map((u) => `<img src="${u}" alt="">`).join('')}</div>
<p>${esc(i.descricao).replace(/\n/g, '<br>')}</p>
<footer>Agende uma visita: <b>${esc(nome)}</b>${whatsapp ? ' — WhatsApp ' + esc(whatsapp) : ''}</footer></body></html>`;
    return { html, texto };
  }
}

module.exports = { Imoveis, TIPOS, STATUS };
