'use strict';
// Radar de Leilões + análise de conteúdo compartilhado. Só lê o que for público/fornecido; nunca inventa campo ausente.
const L = require('./logic'); const W = require('./web'); const P = require('./prospeccao');
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const brl = (s) => { const n = Number(String(s).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const dataBR = (s) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const NAO = 'não encontrado — verificar';
const RISCOS = [[/ocupad[oa]|sem desocupa|ocupacao por terceiros/i, 'imóvel pode estar ocupado'], [/d[ée]bitos? (de )?(condom|iptu|itr)|iptu em atraso|condom[ií]nio em atraso|d[ií]vidas? (do|de) im[oó]vel/i, 'há menção a débitos do imóvel (IPTU/condomínio/ITR)'], [/nua[- ]propriedade|usufruto/i, 'nua-propriedade/usufruto: direitos limitados'], [/penhora|hipoteca|aliena[cç][aã]o fiduci[aá]ria/i, 'ônus/penhora/alienação fiduciária citados'], [/2[ªa°º]? ?pra[cç]a|segunda pra[cç]a/i, 'é 2ª praça (a 1ª não teve arrematante)'], [/n[aã]o (ser[aá] )?permitid[ao] (a )?visita|sem visita/i, 'visita ao imóvel não permitida'], [/n[aã]o aceita financiamento|sem financiamento|vedado financiamento/i, 'financiamento não aceito'], [/vendido (no|em) estado|como est[aá]|no estado em que se encontra/i, 'venda no estado, sem garantias de reforma'], [/sem matr[ií]cula|matr[ií]cula n[aã]o|irregular|n[aã]o averbad/i, 'possível irregularidade documental']];
class Leiloes {
  constructor(act) { this.act = act; this.jobs = new Map(); }
  get store() { return this.act.store; } get lista() { return (this.store.data.leiloes = this.store.data.leiloes || []); } get rads() { return (this.store.data.leilaoRadares = this.store.data.leilaoRadares || []); }
  // ---------- leitura de um lote / edital / anúncio colado ----------
  lerLote(texto, { link = '', fonte = '', origem = 'colado' } = {}) {
    const t = String(texto || '').replace(/\s+/g, ' ').slice(0, 8000), n = L.norm(t); const faltam = [];
    const pega = (re) => { const m = re.exec(t); return m ? m[1] : null; };
    const aval = brl(pega(/(?:avalia[cç][aã]o|avaliado em|valor de avalia[cç][aã]o)[^R\d]{0,20}R\$\s?([\d.]+(?:,\d{2})?)/i)); const lance = brl(pega(/(?:lance (?:inicial|m[ií]nimo)|1[ªa°º]? ?(?:pra[cç]a|leil[aã]o)|valor m[ií]nimo)[^R\d]{0,20}R\$\s?([\d.]+(?:,\d{2})?)/i));
    const outro = brl(pega(/R\$\s?([\d.]+(?:,\d{2})?)/));
    let tipoI = null;
    const mapa = [['fazenda', /\bfazenda\b/], ['sitio', /\bsitio\b/], ['chacara', /\bchacara\b/], ['apartamento', /\b(apartamento|apto)\b/], ['casa', /\bcasa\b/], ['terreno', /\b(terreno|gleba|lote de terreno)\b/], ['comercial', /\b(sala|galpao|loja|comercial|industrial)\b/]]; tipoI = (mapa.find(([, re]) => re.test(n)) || [null])[0];
    const am = /(\d+(?:[.,]\d+)?)\s?(alqueires?|hectares?|ha\b|m²|m2)/i.exec(t); let ha = null, areaTxt = ''; if (am) { areaTxt = am[0]; const v = brl(am[1].replace(/\.(?=\d{3}\b)/g, '')) ?? Number(am[1].replace(',', '.')); const u = am[2].toLowerCase(); ha = /alq/.test(u) ? Math.round(v * 4.84 * 10) / 10 : /^h/.test(u) ? v : Math.round(v / 100) / 100; }
    const cid = L.findCity(t); const processo = pega(/(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})/); const matric = pega(/matr[ií]cula\s*(?:n[ºo°.]*)?\s*([\d.]{2,})/i);
    const datas = [...t.matchAll(/(\d{1,2}\/\d{1,2}\/\d{4})/g)].map((m) => dataBR(m[1]));
    const abre = dataBR(pega(/(?:abertura|in[ií]cio|1[ªa°º]? ?pra[cç]a)[^\d]{0,25}(\d{1,2}\/\d{1,2}\/\d{4})/i)) || ''; const fecha = dataBR(pega(/(?:encerramento|t[eé]rmino|fim|2[ªa°º]? ?pra[cç]a|data do leil[aã]o)[^\d]{0,25}(\d{1,2}\/\d{1,2}\/\d{4})/i)) || (datas.length > 1 ? datas[datas.length - 1] : datas[0] || '');
    const modal = /judicial/.test(n) && !/extrajudicial/.test(n) ? 'judicial' : /extrajudicial|fiduciaria/.test(n) ? 'extrajudicial' : /caixa|banco|bradesco|santander|itau|retomado/.test(n) ? 'banco' : /leilao/.test(n) ? 'particular/outro' : '';
    const sit = /cancelad/.test(n) ? 'cancelado' : /suspens/.test(n) ? 'suspenso' : /arrematad|vendido/.test(n) ? 'arrematado' : /encerrad/.test(n) ? 'encerrado' : /aberto|em andamento|receb(endo|e) lances/.test(n) ? 'aberto' : '';
    const ocup = /desocupad|livre de ocupa/.test(n) ? 'desocupado (declarado)' : /ocupad/.test(n) ? 'ocupado (declarado)' : '';
    const leiloeiro = pega(/leiloeiro(?: oficial)?[:\s-]+([A-ZÀ-Ú][\wÀ-ú.]+(?: [A-ZÀ-Ú][\wÀ-ú.]+){0,3})/); const instit = pega(/(?:comitente|vara|institui[cç][aã]o|vendedor)[:\s-]+([A-ZÀ-Ú][^.;|]{3,50})/i);
    const lanceF = lance != null ? lance : (aval == null ? outro : null); const desconto = aval && lance && aval > lance ? Math.round((1 - lance / aval) * 100) : null;
    const edital = /edital/i.test(t) ? (pega(/(https?:\/\/\S*edital\S*)/i) || 'citado no texto') : ''; const docs = (t.match(/https?:\/\/\S+\.pdf/gi) || []).slice(0, 5);
    const riscos = RISCOS.filter(([re]) => re.test(t)).map(([, m]) => m);
    const c = (v, nome) => { if (v == null || v === '') faltam.push(nome); return v == null || v === '' ? null : v; };
    const lote = { tipo: tipoI, cidade: cid ? cid[0] + ' ' + cid[1] : '', uf: cid ? cid[1] : '', ha, areaTexto: areaTxt, avaliacao: aval, lanceInicial: lanceF, desconto, abertura: abre, encerramento: fecha, modalidade: modal, situacao: sit, ocupacao: ocup, processo, matricula: matric, edital, documentos: docs, leiloeiro, instituicao: instit && instit.trim(), link, fonte, origem, riscos, texto: t.slice(0, 600) };
    for (const [k, nome] of [['tipo', 'tipo do imóvel'], ['cidade', 'cidade'], ['avaliacao', 'valor de avaliação'], ['lanceInicial', 'lance inicial'], ['encerramento', 'data de encerramento'], ['modalidade', 'modalidade'], ['ocupacao', 'informação de ocupação'], ['matricula', 'matrícula'], ['edital', 'edital']]) c(lote[k], nome);
    lote.faltam = faltam; lote.verificacao = 'não verificado'; lote.aviso = 'Desconto e avaliação são informativos: não são lucro garantido. Dívidas, ocupação e situação jurídica só podem ser confirmadas pelo edital, matrícula e certidões.'; return lote;
  }
  // ---------- base de lotes: dedupe, histórico e alertas ----------
  adicionar(l) {
    const chave = l.processo ? 'p:' + l.processo + '|' + (l.matricula || l.cidade) : l.link ? 'l:' + String(l.link).split('#')[0].split('?')[0] : 'h:' + hash([l.tipo, l.cidade, l.ha, l.avaliacao, l.lanceInicial].join('|'));
    const agora = new Date().toISOString(); let x = this.lista.find((z) => z.chave === chave); const alertas = [];
    if (!x) { x = { id: 'lt' + hash(chave), chave, criadoEm: agora, historico: [{ quando: agora, evento: 'encontrado' }], fontes: [], descartado: false, ...l }; if (l.link) x.fontes = [{ link: l.link, fonte: l.fonte, quando: agora }]; this.lista.unshift(x); alertas.push({ tipo: 'novo' }); }
    else {
      const mud = []; for (const [k, nome] of [['lanceInicial', 'lance/valor'], ['avaliacao', 'avaliação'], ['situacao', 'situação'], ['encerramento', 'data de encerramento'], ['edital', 'edital']]) if (l[k] && l[k] !== x[k]) { mud.push(nome + ': ' + (x[k] || '—') + ' → ' + l[k]); x.historico.unshift({ quando: agora, evento: nome + ' mudou de ' + (x[k] || '—') + ' para ' + l[k] }); if (k === 'situacao' && ['cancelado', 'suspenso'].includes(l[k])) alertas.push({ tipo: l[k] }); else if (k === 'edital') alertas.push({ tipo: 'edital' }); else if (k !== 'situacao') alertas.push({ tipo: 'valor', det: mud[mud.length - 1] }); x[k] = l[k]; }
      for (const k of Object.keys(l)) if ((x[k] == null || x[k] === '' || (Array.isArray(x[k]) && !x[k].length)) && l[k] != null && l[k] !== '') x[k] = l[k];
      if (l.link && !x.fontes.some((f) => f.link === l.link)) { x.fontes.push({ link: l.link, fonte: l.fonte, quando: agora }); x.historico.unshift({ quando: agora, evento: 'apareceu em outra fonte: ' + (l.fonte || l.link) }); }
      x.historico = x.historico.slice(0, 40); x.faltam = l.faltam; x.atualizadoEm = agora;
    }
    x.compat = this._cruzar(x); x.encerraEmDias = this._dias(x);
    if (x.encerraEmDias != null && x.encerraEmDias >= 0 && x.encerraEmDias <= 3 && !x.avisouEncerramento) { x.avisouEncerramento = true; alertas.push({ tipo: 'encerrando' }); }
    this._alertar(x, alertas); this.store.save(); return x;
  }
  _dias(x) { if (!x.encerramento) return null; return Math.ceil((Date.parse(x.encerramento + 'T23:59:00') - Date.now()) / 864e5); }
  _cruzar(x) { // compradores da carteira (e os da internet) compatíveis com o lote
    if (['cancelado', 'suspenso', 'arrematado', 'encerrado'].includes(x.situacao) || (this._dias(x) != null && this._dias(x) < 0)) return [];
    const op = this.act.oport; const s = { key: 'lt:' + x.id, ativo: true, tipo: x.tipo, ha: x.ha, preco: x.lanceInicial || x.avaliacao, cidade: x.cidade, uf: x.uf, fonte: 'externa' }; const out = [];
    for (const d of op.demandas()) { const r = op._par(s, d); if (r) out.push({ comprador: d.nome, compradorId: d.id, kind: d.kind, pontos: r.c.pontos, grau: r.c.grau, motivos: r.c.motivos, origem: d.fonte === 'carteira' ? 'carteira' : 'internet' }); }
    return out.sort((a, b) => b.pontos - a.pontos).slice(0, 10);
  }
  _alertar(x, al) {
    const nome = (x.tipo || 'Imóvel') + ' em ' + (x.cidade || 'local não identificado') + (x.ha ? ' (' + x.ha + ' ha)' : ''); const A = (t) => { try { this.store.addAviso(t, 'leilao', [{ texto: '🔨 Abrir Radar de Leilões', tab: 'scan' }]); } catch (e) { /* ok */ } };
    for (const a of al) { if (a.tipo === 'novo') A('Novo imóvel em leilão: ' + nome + (x.lanceInicial ? ' — lance inicial R$ ' + x.lanceInicial.toLocaleString('pt-BR') : '') + '.'); if (a.tipo === 'encerrando') A('Leilão perto do encerramento (' + x.encerramento.split('-').reverse().join('/') + '): ' + nome + '.'); if (a.tipo === 'valor') A('Mudou o valor/condição de um leilão que você acompanha: ' + nome + ' — ' + a.det + '.'); if (a.tipo === 'cancelado' || a.tipo === 'suspenso') A('Leilão ' + a.tipo + ': ' + nome + '.'); if (a.tipo === 'edital') A('O edital mudou: ' + nome + '. Confira as condições.'); }
    if (al.some((a) => a.tipo === 'novo') && x.compat.length) A('Leilão compatível com sua carteira: ' + nome + ' combina com ' + x.compat[0].comprador + ' (' + x.compat[0].grau + ').');
  }
  analisarTexto(texto, o = {}) { const l = this.lerLote(texto, o); return this.adicionar(l); }
  listar(f = {}) {
    let r = this.lista.filter((x) => !x.descartado); if (f.somenteAbertos !== false) r = r.filter((x) => !['cancelado', 'suspenso', 'arrematado', 'encerrado'].includes(x.situacao) && !(this._dias(x) != null && this._dias(x) < 0));
    if (f.q) { const q = L.norm(f.q); r = r.filter((x) => L.norm([x.tipo, x.cidade, x.leiloeiro, x.instituicao, x.texto].join(' ')).includes(q)); } if (f.tipo) r = r.filter((x) => x.tipo === f.tipo); if (f.modalidade) r = r.filter((x) => x.modalidade === f.modalidade); if (f.compativeis) r = r.filter((x) => x.compat && x.compat.length);
    return r.map((x) => ({ ...x, encerraEmDias: this._dias(x) })).sort((a, b) => (a.encerraEmDias ?? 999) - (b.encerraEmDias ?? 999));
  }
  marcar(id, p) { const x = this.lista.find((z) => z.id === id); if (!x) return null; if (p.descartado !== undefined) x.descartado = !!p.descartado; if (p.verificacao) x.verificacao = p.verificacao; if (p.obs !== undefined) x.obs = String(p.obs).slice(0, 500); this.store.save(); return x; }
  reavaliar() { let n = 0; for (const x of this.lista) { x.compat = this._cruzar(x); x.encerraEmDias = this._dias(x); n++; } this.store.save(); return n; }
  // ---------- pesquisa pública de leilões (trechos do buscador; nunca afirma ter lido o edital) ----------
  consultas({ tipo = 'fazenda', cidade = '', uf = 'MG' } = {}) {
    const t = tipo === 'qualquer' ? 'imóvel' : tipo, loc = (cidade || uf || '').trim(); const base = `leilão ${t} ${loc}`.trim();
    return [{ fonte: 'zuk', q: `${base} site:zukleiloes.com.br` }, { fonte: 'megaleiloes', q: `${base} site:megaleiloes.com.br` }, { fonte: 'sodre', q: `${base} site:sodresantoro.com.br` }, { fonte: 'caixa', q: `venda de imóveis Caixa ${t} ${loc}` }, { fonte: 'leiloeiros', q: `${base} edital lance inicial avaliação` }, { fonte: 'leiloeiros', q: `leilão judicial ${t} ${loc} matrícula edital` }, { fonte: 'bancos', q: `imóveis retomados banco ${t} ${loc} venda direta` }];
  }
  iniciar(p = {}) {
    const id = 'lj' + Date.now().toString(36); const job = { id, params: p, pct: 0, etapa: 'Começando…', etapas: [], contadores: { encontrados: 0, analisados: 0, validados: 0 }, parciais: [], avisos: [], fim: false, cancelado: false, inicio: new Date().toISOString(), relatorio: null }; this.jobs.set(id, job); this._rodar(job).catch((e) => { job.erro = e.message; job.fim = true; }); return job;
  }
  estado(id) { const j = this.jobs.get(id); return j || null; } cancelar(id) { const j = this.jobs.get(id); if (j) j.cancelado = true; return !!j; }
  async _rodar(job) {
    const act = this.act, qs = this.consultas(job.params); let falhas = 0; const novos = []; const cobertura = [];
    job.etapas.push('Pesquisar leiloeiros e bancos');
    for (let i = 0; i < qs.length; i++) {
      if (job.cancelado) break; const q = qs[i]; job.pct = Math.round((i / qs.length) * 90);
      if (!act.fontes.ativa(q.fonte)) { job.avisos.push(q.fonte + ': fonte desativada — não consultada.'); continue; }
      job.etapa = 'Consultando ' + (act.fontes.item(q.fonte) || {}).nome + '…';
      try {
        const r = await W.buscar(act.fetch, q.q, 10, act.navegador, 1); job.contadores.encontrados += r.length; let aprov = 0; cobertura.push({ fonte: q.fonte, achou: r.length });
        for (const x of r) { job.contadores.analisados++; const txt = (x.titulo || '') + '. ' + (x.resumo || ''); if (!/leil[aã]o|lance|hasta|pra[cç]a|retomad|venda direta|edital/i.test(L.norm(txt) + ' ' + txt)) continue; const lote = this.lerLote(txt, { link: x.url, fonte: act.fontes.idPorUrl(x.url) || q.fonte, origem: 'pesquisa' }); if (!lote.tipo && !lote.cidade && !lote.lanceInicial && !lote.avaliacao) continue; lote.verificacao = 'só trecho do buscador — abra o lote/edital para confirmar'; const antes = this.lista.length; const it = this.adicionar(lote); aprov++; job.contadores.validados++; if (this.lista.length > antes) novos.push(it); job.parciais.unshift({ nome: (it.tipo || 'Imóvel') + ' ' + (it.cidade || ''), fonte: it.fonte }); job.parciais = job.parciais.slice(0, 12); }
        act.fontes.registrar(q.fonte, { ok: true, encontrados: r.length, aproveitados: aprov });
      } catch (e) { falhas++; act.fontes.registrar(q.fonte, { ok: false, erro: e.message }); if (falhas <= 3) job.avisos.push(q.fonte + ': ' + String(e.message).slice(0, 100)); }
    }
    job.etapas.push('Analisar e cruzar com a carteira'); job.pct = 100; job.fim = true; job.etapa = job.cancelado ? 'Cancelada' : 'Concluída';
    job.relatorio = { novos: novos.length, total: this.listar({}).length, cobertura, falhas, aviso: falhas && !job.contadores.encontrados ? 'Nenhuma fonte respondeu (internet/bloqueio). Nada foi inventado.' : 'Dados vêm de trechos públicos; confirme no edital antes de qualquer decisão.' };
    const h = (this.store.data.historicoPesquisas = this.store.data.historicoPesquisas || []); h.unshift({ quando: job.inicio, titulo: 'Radar de Leilões — ' + (job.params.tipo || 'imóveis') + ' ' + (job.params.cidade || job.params.uf || ''), novos: novos.length, repetidos: job.contadores.validados - novos.length, duracaoS: Math.round((Date.now() - Date.parse(job.inicio)) / 1000), erro: falhas && !job.contadores.encontrados ? 'sem resposta' : '', cancelado: job.cancelado }); h.length = Math.min(h.length, 60); this.store.save();
  }
  // ---------- radar permanente de leilões ----------
  salvarRadar({ nome, params, intervaloH = 24 }) { const r = { id: 'lr' + Date.now().toString(36), nome: nome || 'Radar de leilões', params: params || {}, intervaloH, estado: 'ativo', execucoes: [], criadoEm: new Date().toISOString() }; this.rads.unshift(r); this.store.save(); return r; }
  configRadar(id, p) { const r = this.rads.find((x) => x.id === id); if (!r) return null; if (['ativo', 'pausado', 'encerrado'].includes(p.estado) && r.estado !== 'encerrado') r.estado = p.estado; if (p.intervaloH) r.intervaloH = Math.max(1, Number(p.intervaloH)); this.store.save(); return r; }
  radares() { return this.rads.map((r) => ({ ...r, proxima: r.estado === 'ativo' ? new Date((r.ultima ? Date.parse(r.ultima) : Date.now()) + r.intervaloH * 36e5).toISOString() : '' })); }
  async verificarRadar(id) { const r = this.rads.find((x) => x.id === id); if (!r || r.estado !== 'ativo') return null; const j = this.iniciar(r.params); while (!j.fim) await new Promise((ok) => setTimeout(ok, 30)); r.ultima = new Date().toISOString(); r.execucoes.unshift({ quando: r.ultima, novos: (j.relatorio || {}).novos || 0, conhecidos: j.contadores.validados - ((j.relatorio || {}).novos || 0), erro: (j.erro || '') || ((j.relatorio || {}).falhas ? 'fontes com falha: ' + j.relatorio.falhas : '') }); r.execucoes.length = Math.min(r.execucoes.length, 30); this.store.save(); return j; }
  agendar() { if (this.timer) return; this.timer = setInterval(() => { for (const r of this.rads) if (r.estado === 'ativo' && Date.now() - (r.ultima ? Date.parse(r.ultima) : 0) >= r.intervaloH * 36e5) this.verificarRadar(r.id).catch(() => {}); try { this.reavaliar(); } catch (e) { /* ok */ } }, 15 * 60 * 1000); if (this.timer.unref) this.timer.unref(); }
  // ---------- analisar conteúdo compartilhado (texto, comentários, link) ----------
  classificar(texto) {
    const t = String(texto || ''), n = L.norm(t); const int = P.intencao(t); const leilao = /leilao|lance inicial|1[ªa]? praca|edital/.test(n); const vende = /\b(vendo|a venda|vende se|a venda|a venda por|oportunidade)\b/.test(n) || /\b(vendo|\bvende-se|à venda)\b/i.test(t); const corretor = /creci|corretor|imobiliaria/.test(n); const procura = int.nivel > 0;
    let natureza = 'conteúdo sem relevância'; if (leilao) natureza = 'imóvel anunciado em leilão'; else if (procura && !vende) natureza = int.nivel >= 40 ? 'pessoa procurando imóvel (interessado em compra)' : 'interesse indireto / oportunidade comercial'; else if (vende && corretor) natureza = /imobiliaria/.test(n) ? 'imobiliária anunciando propriedade' : 'corretor oferecendo imóvel'; else if (vende) natureza = 'imóvel anunciado para venda (proprietário direto, se não houver CRECI)';
    return { natureza, intencaoCompra: int.nivel, sinais: (int.sinais || []).map((s) => s.tipo), leilao, venda: vende && !leilao, compra: procura && !vende };
  }
  async analisarConteudo({ texto = '', link = '', plataforma = '' } = {}) {
    let t = String(texto || '').trim(); const avisos = []; let leuLink = false;
    if (!t && link) { try { const r = await this.act.fetch(link, { headers: { 'user-agent': 'Mozilla/5.0' } }); if (!r.ok) throw new Error('HTTP ' + r.status); const html = await r.text(); const limpo = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); if (limpo.length < 80 || /(fa[cç]a login|entrar no facebook|log in to continue|you must log in)/i.test(limpo)) throw new Error('página pede login'); t = limpo.slice(0, 6000); leuLink = true; } catch (e) { return { lido: false, aviso: 'Não consegui abrir esse link (' + String(e.message).slice(0, 80) + '). Não vou dizer que li a publicação. Cole aqui o texto da publicação e/ou os comentários que eu analiso.' }; } }
    if (!t) return { lido: false, aviso: 'Cole o texto da publicação, os comentários ou um link para eu analisar.' };
    const cl = this.classificar(t); const out = { lido: true, origem: leuLink ? 'link aberto' : 'texto fornecido por você', link, plataforma, ...cl, avisos, cadastro: null, leilaoLote: null };
    if (cl.leilao) { out.leilaoLote = this.lerLote(t, { link, fonte: plataforma || 'colado' }); out.cadastro = { sugestao: 'Salvar como lote do Radar de Leilões', campos: out.leilaoLote }; }
    else { const r = require('./manual').lerAnuncio(t); const quem = cl.compra ? 'quer_comprar' : 'quer_vender'; out.cadastro = { sugestao: cl.compra ? 'Cadastrar como comprador na carteira' : cl.venda ? 'Cadastrar como imóvel/vendedor na carteira' : 'Sem cadastro sugerido', tipo: cl.compra || cl.venda ? quem : null, campos: { tipo: quem, imovel: r.imovel, cidade: r.cidade, preco: r.preco, areaMin: r.areaMin, contato: r.contato, obs: (link ? 'Link: ' + link + '. ' : '') + r.obs }, faltam: r.avisos }; if (!cl.compra && !cl.venda) out.cadastro.campos = null; }
    return out;
  }
}
module.exports = { Leiloes };
