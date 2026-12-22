'use strict';
// Armazenamento em arquivo JSON no computador do usuário (sem banco, sem servidor).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_CONFIG = {
  ai: {
    provider: 'claude', // 'claude' | 'openai' | 'meta' (Muse)
    claudeKey: '', claudeModel: 'claude-sonnet-5-5', claudeQuickModel: 'claude-haiku-5-5',
    claudeSearchTool: 'web_search_20250305',
    openaiKey: '', openaiModel: '', openaiQuickModel: '',
    metaKey: '', metaModel: 'muse-spark-1.1', metaQuickModel: '',
    geminiKey: '', geminiModel: 'gemini-3.8-flash', geminiQuickModel: '',
    groqKey: '', groqModel: 'llama-3.3-70b-versatile', groqQuickModel: '',
  },
  // Preços em USD por milhão de tokens (confira nas páginas oficiais; usados só para estimar o gasto).
  precos: { claude: { in: 2, out: 10, search: 0.01 }, openai: { in: 2.5, out: 10, search: 0.01 }, meta: { in: 1.25, out: 4.25, search: 0.01 }, gemini: { in: 0, out: 0, search: 0 }, groq: { in: 0, out: 0, search: 0 } },
  limiteMensalUSD: 30,
  baseCidade: 'Guaranésia MG',
  raioPadrao: 200,
  nomeImobiliaria: 'Brito Imóveis',
  whatsappImobiliaria: '',
  empresa: { razao: 'J. V. DE BRITO INTERMEDIACOES IMOBILIARIAS LTDA', fantasia: 'Brito Imóveis', cnpj: '58.786.306/0001-03', creci: 'MGJ0010781', resp: 'GEOVANE LUIS DE BRITO', creciResp: 'MGF0031541', representante: 'GEOVANE LUIS DE BRITO, corretor de imóveis', endereco: '', cidade: 'Guaranésia/MG', foro: 'Guaranésia/MG', telefone: '', email: '', pix: '' },
  assistente: { modo: 'perguntar' },
  licencas: { githubToken: '' },
  financas: { modo: 'separado', regime: 'simples', aliquota: 6, reservaMeses: 6, divisao: { reserva: 20, contas: 35, investir: 15, metas: 15, lazer: 15 }, backup: false },
  aparencia: { cor: '', cor2: '', nome: '', funcao: '', foto: 0 },
  backup: { pasta: '', externo: '', ativo: true, ultimo: '', erro: '', fotosCopiadas: 0 },
  permissoes: { conversaGeral: true, pesquisaWeb: true, consultaInterna: true, executar: true, integracoesExternas: true, mensagens: true, publicacoes: true, alteracoes: true },
  retencaoGeralMin: 60,
  retencaoChatsHoras: 48,
  armazenamento: { aviso: 60, atencao: 75, elevado: 85, critico: 90, manterOffline: [] },
  agenda: { lembretes: [1440, 60], avisarContato: true, telefones: [] },
  redes: { facebook: '', instagram: '', youtube: '', tiktok: '', kwai: '', linkedin: '', whatsapp: '', site: '' },
  youtube: { apiKey: '', canais: [], videosPorCanal: 99999, semente: 0 },
  metaPerfil: { token: '', pageId: '', igId: '' }, // comentários dos SEUS perfis (Meta Graph API)
};

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    try { // cópia de segurança antes de abrir uma versão nova do programa (nada do que você salvou se perde numa atualização)
      const vf = path.join(dir, 'versao.txt'); const nova = require('../package.json').version; const velha = fs.existsSync(vf) ? fs.readFileSync(vf, 'utf8').trim() : '';
      const f0 = path.join(dir, 'dados.json');
      if (velha !== nova && fs.existsSync(f0)) { const bd = path.join(dir, 'copias-de-atualizacao'); fs.mkdirSync(bd, { recursive: true }); fs.copyFileSync(f0, path.join(bd, 'dados-antes-da-' + nova + '-' + Date.now() + '.json')); const arqs = fs.readdirSync(bd).filter((x) => /^dados-antes/.test(x)).sort(); while (arqs.length > 6) fs.unlinkSync(path.join(bd, arqs.shift())); }
      fs.writeFileSync(vf, nova);
    } catch (e) { /* cópia é extra; nunca impede abrir */ }
    this.file = path.join(dir, 'dados.json');
    this.data = { records: [], imoveis: [], agenda: [], licencas: [], financas: { lancamentos: [], metas: [], guardados: [] }, config: DEFAULT_CONFIG, usage: {}, execucoes: [], memoria: [], habitos: {}, avisos: [], paresVistos: [], buscas: [] };
    if (fs.existsSync(this.file)) {
      try {
        const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data.records = Array.isArray(d.records) ? d.records : [];
        this.data.imoveis = Array.isArray(d.imoveis) ? d.imoveis : [];
        this.data.agenda = Array.isArray(d.agenda) ? d.agenda : [];
        this.data.licencas = Array.isArray(d.licencas) ? d.licencas : [];
        this.data.bloqueios = Array.isArray(d.bloqueios) ? d.bloqueios.slice(0, 200) : [];
        const fi = d.financas || {};
        this.data.financas = { lancamentos: Array.isArray(fi.lancamentos) ? fi.lancamentos : [], metas: Array.isArray(fi.metas) ? fi.metas : [], guardados: Array.isArray(fi.guardados) ? fi.guardados : [] };
        this.data.publicacoes = Array.isArray(d.publicacoes) ? d.publicacoes : [];
        this.data.oportunidades = Array.isArray(d.oportunidades) ? d.oportunidades.slice(0, 2000) : [];
        this.data.leiloes = Array.isArray(d.leiloes) ? d.leiloes.slice(0, 1500) : [];
        this.data.fontes = d.fontes && typeof d.fontes === 'object' ? d.fontes : {};
        this.data.leilaoRadares = Array.isArray(d.leilaoRadares) ? d.leilaoRadares.slice(0, 50) : [];
        this.data.compradores = Array.isArray(d.compradores) ? d.compradores : [];
        this.data.vendaResultados = Array.isArray(d.vendaResultados) ? d.vendaResultados.slice(0, 400) : [];
        this.data.pesquisasSalvas = Array.isArray(d.pesquisasSalvas) ? d.pesquisasSalvas : [];
        this.data.historicoPesquisas = Array.isArray(d.historicoPesquisas) ? d.historicoPesquisas.slice(0, 150) : [];
        this.data.disponibilidade = d.disponibilidade && typeof d.disponibilidade === 'object' ? d.disponibilidade : {};
        this.data.execucoes = Array.isArray(d.execucoes) ? d.execucoes.slice(0, 100) : [];
        this.data.feedback = Array.isArray(d.feedback) ? d.feedback.slice(0, 100) : [];
        this.data.memoria = Array.isArray(d.memoria) ? d.memoria.slice(0, 200) : [];
        this.data.habitos = d.habitos && typeof d.habitos === 'object' ? d.habitos : {};
        this.data.usage = d.usage || {};
        this.data.avisos = Array.isArray(d.avisos) ? d.avisos : [];
        this.data.paresVistos = Array.isArray(d.paresVistos) ? d.paresVistos : [];
        this.data.buscas = Array.isArray(d.buscas) ? d.buscas : [];
        this.data.config = { ...DEFAULT_CONFIG, ...(d.config || {}),
          ai: { ...DEFAULT_CONFIG.ai, ...((d.config || {}).ai || {}) },
          precos: { ...DEFAULT_CONFIG.precos, ...((d.config || {}).precos || {}) },
          financas: { ...DEFAULT_CONFIG.financas, ...((d.config || {}).financas || {}), divisao: { ...DEFAULT_CONFIG.financas.divisao, ...(((d.config || {}).financas || {}).divisao || {}) } },
          licencas: { ...DEFAULT_CONFIG.licencas, ...((d.config || {}).licencas || {}) },
          assistente: { ...DEFAULT_CONFIG.assistente, ...((d.config || {}).assistente || {}) },
          aparencia: { ...DEFAULT_CONFIG.aparencia, ...((d.config || {}).aparencia || {}) },
          backup: { ...DEFAULT_CONFIG.backup, ...((d.config || {}).backup || {}) },
          agenda: { ...DEFAULT_CONFIG.agenda, ...((d.config || {}).agenda || {}) },
          redes: { ...DEFAULT_CONFIG.redes, ...((d.config || {}).redes || {}) },
          empresa: { ...DEFAULT_CONFIG.empresa, ...((d.config || {}).empresa || {}) },
          youtube: { ...DEFAULT_CONFIG.youtube, ...((d.config || {}).youtube || {}) },
          metaPerfil: { ...DEFAULT_CONFIG.metaPerfil, ...((d.config || {}).metaPerfil || {}) } };
        if (this.data.config.ai && ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-2.0-flash-001'].includes(this.data.config.ai.geminiModel)) this.data.config.ai.geminiModel = DEFAULT_CONFIG.ai.geminiModel; // modelos aposentados pelo Google
      } catch (e) {
        fs.copyFileSync(this.file, this.file + '.corrompido-' + Date.now());
      }
    }
    try { const c = this.data.config; c.youtube = { ...c.youtube, canais: [...(c.youtube.canais || [])] }; if (require('./yt_semente').aplicar(c)) this.save({ semBackup: true }); } catch (e) { /* ok */ }
    const tf = path.join(dir, 'token.txt');
    this.token = fs.existsSync(tf) ? fs.readFileSync(tf, 'utf8').trim() : '';
    if (!this.token) { this.token = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(tf, this.token, { mode: 0o600 }); }
  }
  // Salva sem travar: junta vários pedidos seguidos em UMA gravação (a cada ~3 s) e grava no fim se o programa fechar.
  saveSoon() {
    this._sujo = true; if (this._tSalvar) return;
    if (!this._exitHook) { this._exitHook = true; process.on('exit', () => { try { if (this._sujo) this.save({ semBackup: true }); } catch (e) { /* ok */ } }); }
    this._tSalvar = setTimeout(() => { this._tSalvar = null; try { this.save(); } catch (e) { /* tenta de novo no próximo */ } }, 3000); if (this._tSalvar.unref) this._tSalvar.unref();
  }
  save(opts) {
    this._sujo = false; if (this._tSalvar) { clearTimeout(this._tSalvar); this._tSalvar = null; }
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    // cópia de segurança simples, no máximo uma por dia
    const b = path.join(this.dir, 'backup-' + new Date().toISOString().slice(0, 10) + '.json');
    if (!fs.existsSync(b)) fs.copyFileSync(this.file, b);
    if (this.onSave && !(opts && opts.semBackup)) { try { this.onSave(); } catch (e) {} }
  }
  get records() { return this.data.records; }
  get config() { return this.data.config; }
  upsert(r) {
    const i = this.data.records.findIndex((x) => x.id === r.id);
    if (i >= 0) this.data.records[i] = r; else this.data.records.push(r);
    this.save();
    if (this.onMudanca) { try { this.onMudanca('registro', r.id); } catch (e) { /* ok */ } }
    return r;
  }
  remove(id) {
    const n = this.data.records.length;
    this.data.records = this.data.records.filter((x) => x.id !== id);
    this.save();
    if (this.onMudanca) { try { this.onMudanca('registro', id); } catch (e) { /* ok */ } }
    return n !== this.data.records.length;
  }
  addAviso(texto, tipo = 'info', acoes = []) {
    this.data.avisos.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), quando: new Date().toISOString(), texto, tipo, lido: false, acoes });
    this.data.avisos = this.data.avisos.slice(0, 100);
    this.save();
  }
  marcarAvisosLidos() { for (const a of this.data.avisos) a.lido = true; this.save(); }
  get buscas() { return this.data.buscas; }
  month() { return new Date().toISOString().slice(0, 7); }
  usage() { return this.data.usage[this.month()] || { usd: 0, calls: 0, searches: 0, inTok: 0, outTok: 0 }; }
  addUsage(u) {
    const m = this.month();
    const c = this.data.usage[m] || { usd: 0, calls: 0, searches: 0, inTok: 0, outTok: 0 };
    for (const k of Object.keys(u)) c[k] = (c[k] || 0) + u[k];
    this.data.usage[m] = c;
    this.save();
  }
  setConfig(patch) {
    const c = this.data.config;
    if (patch.ai) c.ai = { ...c.ai, ...patch.ai };
    if (typeof patch.limiteMensalUSD === 'number') c.limiteMensalUSD = patch.limiteMensalUSD;
    if (typeof patch.baseCidade === 'string') c.baseCidade = patch.baseCidade;
    if (patch.precos) c.precos = { ...c.precos, ...patch.precos };
    if (typeof patch.raioPadrao === 'number' && patch.raioPadrao > 0) c.raioPadrao = patch.raioPadrao;
    if (typeof patch.nomeImobiliaria === 'string') c.nomeImobiliaria = patch.nomeImobiliaria;
    if (typeof patch.whatsappImobiliaria === 'string') c.whatsappImobiliaria = patch.whatsappImobiliaria;
    if (patch.empresa) { const e = { ...c.empresa }; for (const k of Object.keys(DEFAULT_CONFIG.empresa)) if (typeof patch.empresa[k] === 'string') e[k] = patch.empresa[k].trim(); c.empresa = e; }
    if (patch.financas) {
      const f = { ...c.financas, divisao: { ...c.financas.divisao } }, p = patch.financas, n = (v) => { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) ? x : null; };
      if (['separado', 'junto'].includes(p.modo)) f.modo = p.modo;
      if (['mei', 'simples', 'presumido', 'autonomo', 'nenhum'].includes(p.regime)) f.regime = p.regime;
      if (n(p.aliquota) != null && n(p.aliquota) >= 0 && n(p.aliquota) <= 60) f.aliquota = n(p.aliquota);
      if (n(p.reservaMeses) != null && n(p.reservaMeses) >= 1 && n(p.reservaMeses) <= 36) f.reservaMeses = n(p.reservaMeses);
      if (typeof p.backup === 'boolean') f.backup = p.backup;
      if (p.divisao) { const d = { ...f.divisao }; for (const k of ['reserva', 'contas', 'investir', 'metas', 'lazer']) if (n(p.divisao[k]) != null && n(p.divisao[k]) >= 0) d[k] = n(p.divisao[k]); const t = Object.values(d).reduce((a, b) => a + b, 0); if (Math.abs(t - 100) > 0.01) throw new Error('A divisão precisa somar 100%. Agora soma ' + Math.round(t * 100) / 100 + '%.'); f.divisao = d; }
      c.financas = f;
    }
    if (patch.licencas && typeof patch.licencas.githubToken === 'string') c.licencas = { githubToken: patch.licencas.githubToken.trim() };
    if (patch.assistente && ['perguntar', 'interno'].includes(patch.assistente.modo)) c.assistente = { modo: patch.assistente.modo };
    if (patch.aparencia) {
      const a = { ...c.aparencia }, hex = (v) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : '');
      if (typeof patch.aparencia.cor === 'string') a.cor = hex(patch.aparencia.cor);
      if (typeof patch.aparencia.cor2 === 'string') a.cor2 = hex(patch.aparencia.cor2);
      if (typeof patch.aparencia.nome === 'string') a.nome = patch.aparencia.nome.trim().slice(0, 60);
      if (typeof patch.aparencia.funcao === 'string') a.funcao = patch.aparencia.funcao.trim().slice(0, 40);
      c.aparencia = a;
    }
    if (patch.permissoes) { const pm = { ...DEFAULT_CONFIG.permissoes, ...(c.permissoes || {}) }; for (const k of Object.keys(DEFAULT_CONFIG.permissoes)) if (typeof patch.permissoes[k] === 'boolean') pm[k] = patch.permissoes[k]; c.permissoes = pm; }
    if (Number.isFinite(Number(patch.retencaoChatsHoras)) && patch.retencaoChatsHoras !== '' && patch.retencaoChatsHoras !== null) c.retencaoChatsHoras = Math.min(720, Math.max(1, Number(patch.retencaoChatsHoras)));
    if (Number.isFinite(Number(patch.retencaoGeralMin)) && patch.retencaoGeralMin !== null && patch.retencaoGeralMin !== '') c.retencaoGeralMin = Math.min(1440, Math.max(0, Number(patch.retencaoGeralMin)));
    if (patch.armazenamento) { const a = { aviso: 60, atencao: 75, elevado: 85, critico: 90, manterOffline: [], ...(c.armazenamento || {}) }; for (const k of ['aviso', 'atencao', 'elevado', 'critico']) { const v = Number(patch.armazenamento[k]); if (Number.isFinite(v) && v >= 10 && v <= 99) a[k] = v; } if (Array.isArray(patch.armazenamento.manterOffline)) a.manterOffline = patch.armazenamento.manterOffline.map(String).slice(0, 500); if (a.aviso >= a.atencao) a.aviso = a.atencao - 1; if (a.atencao >= a.elevado) a.atencao = a.elevado - 1; if (a.elevado >= a.critico) a.elevado = a.critico - 1; c.armazenamento = a; }
    if (patch.backup) {
      const b = { ...c.backup };
      if (typeof patch.backup.pasta === 'string') b.pasta = patch.backup.pasta.trim().slice(0, 400);
      if (typeof patch.backup.ativo === 'boolean') b.ativo = patch.backup.ativo;
      if (typeof patch.backup.externo === 'string') b.externo = patch.backup.externo.trim().slice(0, 400);
      c.backup = b;
    }
    if (patch.agenda) {
      const a = { ...c.agenda };
      if (Array.isArray(patch.agenda.lembretes)) a.lembretes = [...new Set(patch.agenda.lembretes.map((n) => Math.round(Number(n))).filter((n) => n > 0 && n <= 43200))].sort((x, y) => y - x);
      if (typeof patch.agenda.avisarContato === 'boolean') a.avisarContato = patch.agenda.avisarContato;
      if (Array.isArray(patch.agenda.telefones)) a.telefones = patch.agenda.telefones.slice(0, 10).map((t) => ({ nome: String(t.nome || '').trim().slice(0, 60), telefone: String(t.telefone || '').trim().slice(0, 30) })).filter((t) => t.telefone);
      c.agenda = a;
    }
    if (patch.redes) { const r = { ...c.redes }; for (const k of Object.keys(DEFAULT_CONFIG.redes)) if (typeof patch.redes[k] === 'string') r[k] = patch.redes[k].trim().slice(0, 300); c.redes = r; }
    if (patch.youtube) c.youtube = { ...c.youtube, ...patch.youtube };
    if (patch.metaPerfil) c.metaPerfil = { ...c.metaPerfil, ...patch.metaPerfil };
    this.save();
  }
}

module.exports = { Store, DEFAULT_CONFIG };
