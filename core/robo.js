'use strict';
// Robozinho: entende comandos em português por regras (sem IA) e usa as mesmas ferramentas do assistente.
// Escreve só nas áreas internas (agenda, caixa, cadastros). Nada vai para o público: publicar e responder comentário ficam com a IA/aprovação.
const L = require('./logic');
const { MODELOS } = require('./modelosmsg');
const AJ = require('./ajuda');
const RC = require('./robo_contrato');
const RP = require('./robo_post');
const RW = require('./robo_wpp');
const TELA = { ia: 'Assistente', leads: 'Clientes achados na busca', parc: 'Parceiros', scan: 'Busca', cart: 'Carteira', imv: 'Imóveis', ag: 'Agenda', fin: 'Finanças', red: 'Redes', match: 'Combinações', ctr: 'Contratos', lic: 'Licenças', cfg: 'Configurações' };

const n = (t) => L.norm(String(t || '')).replace(/[^a-z0-9$,.:/\s-]/g, ' ').replace(/\s+/g, ' ').trim();
const p2 = (x) => String(x).padStart(2, '0');
const isoDia = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdata = (s) => s.split('-').reverse().join('/');
const DIAS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const IMV = [['sitio', 'sitio'], ['fazenda', 'fazenda'], ['chacara', 'chacara'], ['apartamento', 'apartamento'], ['apto', 'apartamento'], ['casa', 'casa'], ['terreno', 'terreno'], ['lote', 'terreno'], ['galpao', 'comercial'], ['sala comercial', 'comercial'], ['comercial', 'comercial'], ['haras', 'fazenda'], ['gleba', 'fazenda']];

function valor(t) { // devolve número em reais ou null
  const s = n(t).replace(/r\$\s*/g, '');
  let m = /(\d+(?:[.,]\d+)?)\s*(milhao|milhoes|mi\b)/.exec(s); if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
  m = /(\d+(?:[.,]\d+)?)\s*(mil\b|k\b)/.exec(s); if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e3);
  m = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/.exec(s.replace(/\d{2}\)?\s?9?\d{4}-?\d{4}/g, '').replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, '').replace(/\d{1,2}\s?(h|:)\s?\d{0,2}/g, ''));
  if (!m) return null; const v = parseFloat(m[1].replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : null;
}
function dataDe(t, base = new Date()) {
  const s = n(t); const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (/depois de amanha/.test(s)) { d.setDate(d.getDate() + 2); return d; }
  if (/\bamanha\b/.test(s)) { d.setDate(d.getDate() + 1); return d; }
  if (/anteontem/.test(s)) { d.setDate(d.getDate() - 2); return d; }
  if (/\bontem\b/.test(s)) { d.setDate(d.getDate() - 1); return d; }
  if (/\bhoje\b/.test(s)) return d;
  let m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(s);
  if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : d.getFullYear(); return new Date(y, +m[2] - 1, +m[1]); }
  m = /\bdia (\d{1,2})\b/.exec(s);
  if (m) { let x = new Date(d.getFullYear(), d.getMonth(), +m[1]); if (x < d) x = new Date(d.getFullYear(), d.getMonth() + 1, +m[1]); return x; }
  for (const [k, v] of Object.entries(DIAS)) if (new RegExp('\\b' + k + '(-feira)?\\b').test(s)) { const x = new Date(d); let add = (v - d.getDay() + 7) % 7; if (add === 0) add = 7; x.setDate(d.getDate() + add); return x; }
  return null;
}
function horaDe(t) {
  const s = n(t); let m = /\b(?:as|a)?\s*(\d{1,2})\s*(?:h|:|horas?)\s*(\d{2})?\b/.exec(s.replace(/\d{1,2}\/\d{1,2}(\/\d+)?/g, ''));
  if (m && +m[1] < 24) return [+m[1], m[2] ? +m[2] : 0];
  m = /\b(?:as|a)\s+(\d{1,2})(?:\s*(?:e|:)\s*(\d{2}))?(?![\d/]|\s*(?:reais|mil|real|r\$|k\b))/.exec(s.replace(/\d{1,2}\/\d{1,2}(\/\d+)?/g, ''));
  if (m && +m[1] >= 1 && +m[1] < 24) { let hh = +m[1]; if (hh >= 1 && hh <= 6 && /\b(tarde)\b/.test(s)) hh += 12; return [hh, m[2] ? +m[2] : 0]; }
  if (/meio[- ]dia/.test(s)) return [12, 0];
  if (/de manha/.test(s)) return [9, 0]; if (/a tarde/.test(s)) return [14, 0]; if (/a noite/.test(s)) return [19, 0];
  return null;
}
function iso(d, h, mi) { const off = -d.getTimezoneOffset(), sg = off >= 0 ? '+' : '-'; return `${isoDia(d)}T${p2(h)}:${p2(mi)}:00${sg}${p2(Math.floor(Math.abs(off) / 60))}:${p2(Math.abs(off) % 60)}`; }
const precoDe = (t) => { const m = /(?:por|valor|preco|pre[cç]o|at[eé]|r\$)\s*(?:de\s+)?(?:r\$\s*)?(\d[\d.,]*\s*(?:mil\b|milh\w+|k\b)|\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d{4,}(?:,\d{2})?)/i.exec(String(t)); return m ? valor(m[1]) : null; };
const NOME_IMV = { sitio: 'Sítio', fazenda: 'Fazenda', chacara: 'Chácara', casa: 'Casa', apartamento: 'Apartamento', terreno: 'Terreno', comercial: 'Imóvel comercial' };
const imovelDe = (s) => { const x = n(s); for (const [k, v] of IMV) if (new RegExp('\\b' + k + 's?\\b').test(x)) return v; return ''; };
const cidadeDe = (t) => { const m = /\b(?:em|na regi[ãa]o d[eao]|km\s+d[eao]|regi[ãa]o d[eao]|perto d[eao]|na cidade d[eao]|cidade d[eao])\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+){0,2})(?:\s*[-/,]?\s*([A-Z]{2})\b)?/.exec(t); return m ? (m[1] + (m[2] ? ' ' + m[2] : '')).trim() : ''; };
// "pesquisa rápida / média / avançada" e jeitos parecidos de falar
const nivelDe = (s) => /\b(rapid\w*|por cima|simples|basic\w*|express\w*|veloz|agil|dar uma olhada|olhadinha|so uma olhada)\b/.test(s) ? 'rapida' : /\b(avancad\w*|complet\w*|profund\w*|a fundo|pente fino|detalhad\w*|minucios\w*|caprichad\w*|bem feit\w*|varredura|total|exaustiv\w*|tudo|esgot\w+|capricha)\b/.test(s) ? 'avancada' : /\b(medi[ao]\w*|normal|padrao|intermediari\w*|razoavel|equilibrad\w*)\b/.test(s) ? 'media' : 'avancada';
const consultaWeb = (orig, s, tipo, imovel, cidade) => { // texto que uma pessoa digitaria no Google
  const alug = /alugar|aluguel|inquilino/.test(s); const pr = /ate\s+(?:r\$\s*)?([\d.,]+)\s*(mil|milhao|milhoes|mi\b)?/.exec(s);
  let preco = ''; if (pr) { const un = /milh|^mi$/.test(pr[2] || '') ? 'milhões' : (pr[2] ? 'mil' : ''); preco = 'até R$ ' + pr[1] + (un ? ' ' + un : ''); }
  const ti = imovel && imovel !== 'qualquer' ? imovel : 'imóvel';
  return [ti, alug ? 'para alugar' : 'à venda', cidade || '', cidade ? '' : (/minas/.test(s) ? 'Minas Gerais' : ''), preco].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
};
const telDe = (t) => { const m = /(\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4})/.exec(t); return m ? m[1].trim() : ''; };
const tipoNeg = (s) => /oferece aluguel|aluga (a |o |um |uma )?(casa|apart|sitio|imovel)|tem (casa|apartamento|imovel) (para|pra) alugar/.test(s) ? 'oferece_aluguel' : /avali/.test(s) ? 'quer_avaliar' : /(quer|querendo|deseja|procura|busca) alugar|inquilino|para alugar/.test(s) ? 'quer_alugar' : /vender|vendedor|vende\b|quer vender|a venda/.test(s) ? 'quer_vender' : /comprar|comprador|compra\b|procura|interessado em/.test(s) ? 'quer_comprar' : '';
const TIPOTXT = { quer_comprar: 'quer comprar', quer_vender: 'quer vender', quer_alugar: 'quer alugar', oferece_aluguel: 'oferece aluguel', quer_avaliar: 'quer avaliar' };
const CAT_SAIDA = [[/gasolina|combust|diesel|etanol|posto/, 'combustivel'], [/mercado|comida|almoco|janta|restaurante|lanche|padaria|feira/, 'alimentacao'], [/aluguel|condominio|luz|agua|internet|energia|iptu/, 'moradia'], [/farmacia|remedio|medico|dentista|consulta|exame/, 'saude'], [/escola|curso|faculdade|livro/, 'educacao'], [/anuncio|trafego|impulsion|propaganda|olx|zap/, 'anuncios'], [/creci|anuidade/, 'taxas_creci'], [/contador|contabil/, 'contador'], [/imposto|das\b|darf|inss|simples/, 'impostos'], [/uber|onibus|passagem|pedagio|oficina|pneu|manutencao do carro|carro/, 'transporte'], [/cinema|lazer|viagem|passeio|bar\b|cerveja|festa/, 'lazer']];
const pessoalSaida = (s) => /mercado|farmacia|remedio|medico|escola|lazer|cinema|restaurante|almoco|janta|lanche|viagem|padaria|feira|dentista|aluguel de casa|condominio/.test(s);

class Robo {
  constructor(act) { this.act = act; }
  get F() { return this.act.ferramentas; }

  _propor(out, ferramenta, args, descricao) {
    const act = this.act; act.pend = act.pend || new Map();
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    act.pend.set(id, { id, ferramenta, tipo: this.F[ferramenta].tipo, args, descricao, criado: Date.now() });
    out.propostas.push({ id, ferramenta, tipo: this.F[ferramenta].tipo, descricao, estado: 'pendente' });
    return id;
  }
  async _executarSePuder(out) { // no modo "interno" o assistente já faz as ações internas sozinho; aqui também
    if (this.act.store.config.assistente.modo !== 'interno') return;
    for (const p of out.propostas) if (p.tipo === 'interno' && p.estado === 'pendente') Object.assign(p, await this.act.assistenteExecutar(p.id, true));
  }
  _ler(nome, args) { return this.act._rodarFerramenta(nome, args || {}); }

  // Raciocínio simples: vários pedidos numa frase, "ele/ela" = última pessoa, "e amanhã?" continua o assunto anterior.
  async responder(msg) {
    const act = this.act; let m = String(msg || '').trim(); const sn = n(m);
    const ocupado = act._ctr || act._post;
    if (!ocupado) {
      const seg = /^e\s+(hoje|amanha|semana|esta semana|este mes|mes|ano|ontem|depois de amanha)\s*\??$/.exec(sn);
      if (seg && act._ult) m = act._ult === 'agenda' ? 'o que tenho na agenda ' + (seg[1].includes('semana') ? 'esta semana' : seg[1]) : 'quanto entrou e saiu ' + (/mes|ano|ontem|hoje|semana/.test(seg[1]) ? (seg[1] === 'mes' ? 'este mes' : seg[1] === 'ano' ? 'este ano' : seg[1]) : 'este mes');
      const partes = m.split(/\s*(?:;|\be depois\b|\bdepois\b|\be tamb[eé]m\b|,?\s+e(?=\s+(?:marca|cadastra|lan[cç]a|pesquisa|procura|manda|avisa|publica|abre|anota|agenda|gera|faz|mostra|me mostra)\b))\s*/i).map((x) => x.trim()).filter((x) => x.length >= 6);
      if (partes.length > 1 && partes.length <= 4) {
        const tudo = { resposta: '', propostas: [], acoes: [], modo: 'robo', _orig: m }; const tx = [];
        for (const [i, pp] of partes.entries()) { const p = this._pron(pp); const r = await this._responder1(p); this._lembrar(p); tx.push((partes.length > 1 ? (i + 1) + ') ' : '') + r.resposta); tudo.propostas.push(...r.propostas); for (const a of r.acoes) { if (i > 0 && a.auto) delete a.auto; tudo.acoes.push(a); } if (act._ctr || act._post) { break; } }
        tudo.resposta = tx.join('\n\n'); return tudo;
      }
    }
    m = this._pron(m); const r = await this._responder1(m); this._lembrar(m);
    return r;
  }
  async _web(q, max) { try { return { web: await require('./web').buscar(this.act.fetch, q, max || 6, this.act.navegador) }; } catch (e) { return { web: [], erro: e.message }; } }
  _textoWeb(web, out) { for (const w of web) { out.acoes.push({ texto: '🔎 ' + w.titulo.slice(0, 60), url: w.url }); out.acoes.push({ texto: '📥 Ler e cadastrar', ler: w.url }); } return 'Pesquisei na internet e achei:\n' + web.map((w, i) => (i + 1) + '. ' + w.titulo + (w.resumo ? ' — ' + w.resumo.slice(0, 120) : '')).join('\n') + '\n\nToque em "Ler e cadastrar" para eu ler o anúncio e montar o cadastro.'; }
  _pron(m) { const a = this.act; return a._pessoa && /\b(com|para|pra|pro|de|do|da|a)\s+(ele|ela|esse cliente|essa pessoa|ele mesmo)\b/i.test(m) ? m.replace(/\b(ele mesmo|ele|ela|esse cliente|essa pessoa)\b/i, a._pessoa) : m; }
  _lembrar(m) { const act = this.act; const k = n(m);
    if (/\b(agenda|compromisso\w*|visitas?)\b/.test(k) && !/\b(marc|cri)/.test(k)) act._ult = 'agenda'; else if (/\b(entrou|saiu|saldo|caixa|fluxo|gastei|recebi)\b/.test(k)) act._ult = 'caixa';
    const regs = (act.store.records || []).filter((x) => x.nome && n(x.nome).split(' ')[0].length >= 3 && k.includes(n(x.nome).split(' ')[0]));
    if (regs.length) act._pessoa = regs[0].nome; else { const c = /cadastr\w+\s+(?:o |a |um |uma )?(?:cliente |comprador |vendedor )?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+)?)/.exec(m); if (c) act._pessoa = c[1]; } }
  async _responder1(msg) {
    const orig = (msg && msg.__r) ? String(msg).trim() : require('./sinonimos').simplificar(String(msg || '').trim()); const s = n(orig);
    const out = { resposta: '', propostas: [], acoes: [], modo: 'robo', _orig: orig };
    const R = (t) => { out.resposta = t; return out; };
    const has = (re) => re.test(s);
    const hoje = new Date();

    if (!s) return R('Escreva ou fale um comando.');
    { const sw = await require('./wpp_voz').tratar(this.act, orig, s, out); if (typeof sw === 'string') return R(sw); }
    { const sv = await require('./studio_voz').tratar(this.act, orig, s, out); if (typeof sv === 'string') return R(sv); }
    if (this.act._ctr) { const t = RC.tratar(this.act, orig, s, out, precoDe); if (typeof t === 'string') return R(t); }
    const HP = { imovelDe, cidadeDe, precoDe };
    if (this.act._post) { const t = await RP.tratar(this, orig, s, out, HP, L); if (typeof t === 'string') return R(t); }
    { // busca de compra, combinações e leads por temperatura (sem IA)
      const PX = require('./prospeccao'); const it = PX.interpretar(orig); const F = this.act.ferramentas;
      if (F && it.acao === 'busca_compra' && /(procur|encontr|pesquis|busc|busqu|ach[ae]|localiz|descobr|levant|rastre|varr|mapei|me (traga|traz|mostr|list)|quero (ver|saber)|^(quem|compradores|interessad|pessoas))/.test(s) && !/(meus|minha carteira|cadastrad|eu tenho)/.test(s)) { const q = it.params; const r = await F.busca_compra.run({ imovel: q.imovel, cidade: q.cidade, estado: q.estado, raio: q.raio, area: q.area, areaMin: q.areaMin, preco: q.preco, grande: q.grande, usarReferencia: q.usarReferencia, nivel: q.nivel }); out.acoes.push({ texto: '🙋 Abrir a Busca de compradores', tab: 'scan', modo: 'compra', auto: true }); return R('Comecei a BUSCA DE COMPRADORES (' + (it.entendi.join(' · ') || 'sem critérios específicos') + '). Rodo em segundo plano; abra Busca › Busca de compra para acompanhar. ' + r.aviso); }
      if (F && it.acao === 'radar' && /(radar|monitor)/.test(s)) { const r = await F.salvar_no_radar.run({}); return R(r.aviso); }
      if (F && it.acao === 'combinar' && /(cruzamento|combinac|potenciais compradores|possiveis compradores|leads)/.test(s) && !/meus clientes/.test(s)) { const r = await F.combinar_venda_compra.run({ temp: it.params.temp }); if (r.aviso) return R(r.aviso); return R('Combinações: ' + (r.imoveis.length ? r.imoveis.map((i) => '• ' + i.imovel + ' → ' + i.interessados.map((x) => x.nome + ' (' + x.temperatura + ', compat. ' + x.compatibilidade + ')').join(', ')).join('\n') : 'nenhuma por enquanto.') + '\nVeja os detalhes e os links em Busca › Combinações.'); }
      if (F && it.acao === 'mostrar_leads' && /(leads|potenciais compradores|interessados)/.test(s) && !/(eu tenho|meus)/.test(s)) { const r = await F.ver_compradores.run({ temp: it.params.temp }); return R(r.total ? 'Potenciais compradores (' + r.total + '):\n' + r.leads.map((l) => '• ' + l.nome + ' — ' + l.temperatura + ' (' + l.data + ', ' + l.plataforma + '): ' + l.comentario).join('\n') : 'Ainda não há potenciais compradores. Faça uma busca de compra ou cole comentários em Busca › Busca de compra.'); }
    }
    if (RW.ehAviso(s)) return R(RW.avisar(this, orig, s, out));
    if (RP.ehDescricao(orig, s) && !RW.ehResposta(s)) return R(RP.comecar(this, orig, s, out, HP, L));
    if (RW.ehResposta(s)) return R(RW.responder(this, orig, s, out, HP));
    if (/\b(continu\w+|retom\w+)\b.*\bcontrato\b/.test(s)) return R(RC.retomar(this.act, out));
    if (RC.ehContrato(orig)) return R(RC.comecar(this.act, orig, s, out, precoDe));
    if (has(/^(oi|ola|bom dia|boa tarde|boa noite|e ai|gbizinho|ia gbizinho|gbi)\b/) && s.split(' ').length <= 3) return R('Olá! Eu sou o Gbizinho, seu assistente inteligente da GBI Soluções. Pode me pedir, por exemplo: "marca visita amanhã às 9h com o João", "recebi 3 mil de comissão", "pesquisa sítio em Guaxupé no Google" ou "resumo do meu dia".');
    if (has(/\b(ajuda|o que voce (faz|sabe)|comandos)\b/)) return this._ajuda(out);

    // dúvidas sobre o programa: explica em passos
    const buscaImovel = imovelDe(s) && has(/\b(onde (tem|acho|encontro)|tem (algum|alguma|um|uma)|ve se|existe)\b/) && !has(/\b(programa|tela|aba|botao|cadastro|carteira)\b/);
    if (!buscaImovel && (has(/^(como|onde|o que e|o que sao|para que serve|pra que serve|nao consigo|nao acho|me ensina|me explica|como eu|qual o jeito)\b/) || has(/\b(como (faco|eu faco|posso|se faz|funciona|uso|usar|conecto)|onde fica|onde encontro|nao sei)\b/))) {
      const a = AJ.buscar(orig);
      if (a) { out.ajuda = true; out.acoes.push({ texto: 'Abrir ' + TELA[a.tab], tab: a.tab }); return R(a.t + ':\n' + a.r); }
      return R('Não achei uma explicação para isso. Eu explico estes assuntos:\n' + AJ.AJUDA.map((x) => '• ' + x.t).join('\n') + '\n\nPergunte, por exemplo: "como cadastro um cliente?".');
    }
    // abrir telas
    const tela = has(/\b(abr[ae]|ir para|va para|ver|mostra|mostrar)\b/) && !has(/\b(quais|quem)\b/) ? [['financas', 'fin', 'Finanças'], ['agenda', 'ag', 'Agenda'], ['carteira', 'cart', 'Carteira'], ['parceiros', 'parc', 'Parceiros'], ['interessados', 'leads', 'Interessados'], ['imoveis', 'imv', 'Imóveis'], ['contratos', 'ctr', 'Contratos'], ['redes', 'red', 'Redes'], ['combinacoes', 'match', 'Combinações'], ['configuracoes', 'cfg', 'Configurações'], ['busca', 'scan', 'Busca']].find(([k]) => s.includes(k)) : null;
    if (tela && s.split(' ').length <= 4) { out.acoes.push({ texto: 'Abrir ' + tela[2], tab: tela[1] }); return R('Certo. Toque no botão para abrir ' + tela[2] + '.'); }


    // abrir WhatsApp / site
    if (has(/\b(abr[ae]|abrir|ir (no|para o)|va (no|para o))\b/) && has(/\bwhats\w*|\bzap\b/)) { out.acoes.push({ texto: 'Abrir WhatsApp', whatsapp: true }); return R('Toque para abrir o WhatsApp aqui dentro. Eu deixo as mensagens prontas; quem aperta enviar é você.'); }
    if (has(/\b(abr[ae]|abrir|ir (no|para o)|va (no|para o))\b/) && has(/\b(meu )?site\b/)) { const u = (this.act.store.config.redes || {}).site; if (!u) return R('Você ainda não cadastrou o seu site. Vá em Redes › Meu site e cole o endereço.'); out.acoes.push({ texto: 'Abrir meu site', url: /^https?:/i.test(u) ? u : 'https://' + u }); return R('Pronto, toque para abrir o seu site.'); }
    // arte e roteiro de vídeo (precisam de IA)
    if (has(/\b(arte|imagem|banner|capa|criativo|roteiro|video|reels|story|stories)\b/) && has(/\b(gera\w*|cri[ae]\w*|faz\w*|mont\w+|quero|preciso|prepar\w+)\b/) && !has(/\b(contrato|recibo)\b/)) {
      const video = has(/\b(roteiro|video|reels)\b/);
      if (!this.act.temIA()) return R('Gerar ' + (video ? 'roteiro de vídeo' : 'arte') + ' precisa de uma IA conectada. Conecte uma em Assistente › Conectar a IA' + (video ? '.' : ' (com a chave do ChatGPT eu faço uma imagem; com Claude ou Muse eu desenho uma arte com o texto do anúncio).') + '\nEnquanto isso, posso organizar o texto da postagem: mande a descrição do imóvel.');
      const lista = await this._ler('listar_imoveis', {}); const pal = s.replace(/\b(gera\w*|cri[ae]\w*|faz\w*|mont\w+|quero|preciso|prepar\w+|uma|um|arte|imagem|banner|capa|criativo|roteiro|video|reels|story|stories|para|pra|do|da|de|o|a|imovel|divulgar|divulgacao)\b/g, ' ').split(' ').filter((w) => w.length > 2);
      const ach = lista.map((i) => ({ i, p: pal.filter((w) => n((i.titulo || '') + ' ' + (i.cidade || '') + ' ' + (i.tipo || '')).includes(w)).length })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p)[0];
      try {
        if (video) { const t = await this.act.roteiroVideo({ imovelId: ach && ach.i.id, instrucao: orig }); out.acoes.push({ texto: 'Copiar o roteiro', copiar: t }); return R('Roteiro de vídeo' + (ach ? ' — ' + ach.i.titulo : '') + ':\n\n' + t + '\n\nObs.: eu escrevo o roteiro; o vídeo em si você grava (ou usa um editor/gerador de vídeo).'); }
        out.arte = await this.act.gerarArte({ imovelId: ach && ach.i.id, instrucao: orig });
        return R('Pronto! Fiz esta arte' + (ach ? ' para "' + ach.i.titulo + '"' : '') + '. Confira, e se quiser mudar é só pedir (ex.: "gera outra arte do sítio com tom mais claro"). Para postar, baixe a imagem e use o texto organizado da postagem.');
      } catch (e) { return R('Não consegui gerar agora: ' + e.message); }
    }

    // legenda / texto de divulgação de um imóvel cadastrado
    if (has(/\b(legendas?|post|postagem|texto de divulgacao|descricao|texto do anuncio|anuncio)\b/) && has(/\b(gera\w*|faz\w*|cri\w+|escrev\w+|prepar\w+|mont\w+|quero|preciso|elabor\w+)\b/) && !has(/\b(contrato|recibo|mensagem|arte|imagem|video|roteiro)\b/) && !this.act._post) {
      const lista = await this._ler('listar_imoveis', {}); const pal = s.replace(/\b(gera\w*|faz\w*|cri\w+|escrev\w+|prepar\w+|mont\w+|quero|preciso|elabor\w+|uma|um|legendas?|post|postagem|texto|de|do|da|para|pra|pro|o|a|anuncio|divulgacao|descricao|imovel)\b/g, ' ').split(' ').filter((w) => w.length > 2);
      const ach = lista.map((i) => ({ i, p: pal.filter((w) => n((i.titulo || '') + ' ' + (i.cidade || '') + ' ' + (i.tipo || '')).includes(w)).length })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p)[0];
      if (ach) { this._propor(out, 'escrever_legendas', { imovelId: ach.i.id }, 'Escrever as legendas de ' + ach.i.titulo); await this._executarSePuder(out); return R('Escrevi as legendas de "' + ach.i.titulo + '". Elas ficam em Redes › Publicações, e nada é publicado sem você mandar.'); }
      return R('Me mande a descrição do imóvel do seu jeito (tipo, cidade, tamanho, preço, o que tem de bom) que eu organizo o texto do post com 3 hashtags e pergunto se está ok para postar.');
    }
    // publicar um imóvel no Facebook (sempre pede a sua permissão)
    if (has(/\b(publica\w*|post[ae]\w*|divulg\w+)\b/)) {
      const lista = await this._ler('listar_imoveis', {}); const palavras = s.replace(/\b(publica\w*|post[ae]\w*|divulg\w+|o|a|os|as|no|na|nos|nas|do|da|de|facebook|instagram|redes?|sociais?|imovel|para|pra|minha|meu|pagina)\b/g, ' ').split(' ').filter((w) => w.length > 2);
      const achados = lista.map((i) => ({ i, pts: palavras.filter((w) => n((i.titulo || '') + ' ' + (i.cidade || '') + ' ' + (i.tipo || '')).includes(w)).length })).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts);
      if (!achados.length) return R('Qual imóvel? Diga o nome ou a cidade, por exemplo: "publica o sítio de Guaxupé no Facebook". Os imóveis cadastrados aparecem em Imóveis.');
      const im = achados[0].i; const c = this.act.store.config; const wa = L.soDigitos(c.whatsappImobiliaria);
      const texto = [`🏡 ${im.titulo || 'Imóvel à venda'}`, im.cidade ? `📍 ${im.cidade}` : '', im.preco ? `💰 ${brl(im.preco)}` : '', im.descricao || '', wa.length >= 10 ? `📲 Fale comigo: https://wa.me/${wa.length <= 11 ? '55' + wa : wa}` : '', c.nomeImobiliaria || ''].filter(Boolean).join('\n');
      this._propor(out, 'publicar_facebook', { imovelId: im.id, texto, comFotos: true }, 'Publicar na página do Facebook: ' + (im.titulo || 'imóvel'));
      return R('Montei o texto para publicar "' + (im.titulo || 'o imóvel') + '" no Facebook (sem dados do dono e sem comissão):\n\n' + texto + '\n\nIsso aparece para o público, então só publico se você tocar em Permitir.');
    }

    // combinar o que foi achado na busca com meus clientes
    if (has(/\b(combin\w+|cruz\w+|casa(r|m)|acha\w* alguem|ach[ae] (um )?(cliente|comprador)|quem (quer|procura|se interessa|combina)|da certo|serve pra|interessad\w+ (em|nesse|nessa))\b/) && has(/\b(esse|essa|esses|essas|desse|dessa|desses|dessas|que voce (achou|encontrou)|achad\w+|encontrad\w+|da busca|resultado|nesse tipo|desse tipo)\b/) && this.act.buscaAuto.ultimo) {
      const e = this.act.buscaAuto.estado(this.act.buscaAuto.ultimo);
      if (e && !e.fim) { out.acoes.push({ texto: '📋 Ver a busca andando', buscaAuto: this.act.buscaAuto.ultimo, auto: true }); return R('A busca ainda está rodando (' + e.pct + '%). Quando terminar, eu cruzo o que achei com os seus clientes.'); }
      const itens = ((e && e.relatorio) || {}).itens || []; const com = itens.filter((x) => (x.combina || []).length);
      out.acoes.push({ texto: '📋 Ver o relatório', buscaAuto: this.act.buscaAuto.ultimo, auto: true });
      if (!itens.length) return R('A última busca não achou anúncios para cruzar.');
      if (!com.length) return R('Cruzei os ' + itens.length + ' anúncio(s) da última busca com os seus cadastros e ninguém combinou (olhei tipo de imóvel, valor e distância). Cadastre mais clientes na Carteira ou aumente o raio.');
      return R('Cruzei a última busca com os seus cadastros:\n' + com.slice(0, 5).map((x) => '• ' + (x.titulo || 'Anúncio').slice(0, 60) + ' → ' + x.combina.slice(0, 3).map((c) => c.nome + ' (' + c.pontos + ')').join(', ')).join('\n') + '\n\nOs detalhes e o WhatsApp de cada um estão no relatório em Busca.');
    }
    // resumo do dia
    if (has(/\b(resumo|meu dia|o que tenho (pra|para) hoje|panorama)\b/)) return this._resumo(out);

    // pesquisa em sites
    const site = [['google', 'https://www.google.com/search?q='], ['youtube', 'https://www.youtube.com/results?search_query='], ['olx', 'https://www.olx.com.br/imoveis?q='], ['marketplace', 'https://www.facebook.com/marketplace/search/?query='], ['facebook', 'https://www.google.com/search?q=site:facebook.com+'], ['instagram', 'https://www.google.com/search?q=site:instagram.com+'], ['tiktok', 'https://www.tiktok.com/search?q='], ['mercado livre', 'https://lista.mercadolivre.com.br/'], ['linkedin', 'https://www.google.com/search?q=site:linkedin.com+']].find(([k]) => has(new RegExp('\\b(no|na|pelo|pela|do|da|em)\\s+' + k)));
    if (site && has(/\b(busca\w*|pesquis\w*|procur\w*|ach[ae]\w*|encontr\w*)\b/)) {
      let q = orig.replace(/^(eu )?(queria|quero|gostaria de|preciso|pode|poderia|voce pode)?\s*(que voce )?/i, '').replace(/\b(busc\w+|pesquis\w+|procur\w+|ach[ae]\w*|encontr\w+)\b( para mim| pra mim)?/i, '').replace(new RegExp('\\b(no|na|pelo|pela|do|da|em)\\s+' + site[0].replace(' ', '\\s'), 'i'), '').replace(/\s+/g, ' ').replace(/^(por|para|pra|o|a|um|uma)\s+/i, '').trim();
      if (!q) return R('O que você quer pesquisar? Diga, por exemplo: "pesquisa sítio à venda em Guaxupé no Google".');
      const url = site[1] + (site[0] === 'mercado livre' ? q.replace(/\s+/g, '-') : encodeURIComponent(q));
      out.acoes.push({ texto: 'Abrir ' + site[0].replace(/^./, (c) => c.toUpperCase()) + ': ' + q, url });
      if (site[0] === 'google') { const w = await this._web(q, 6); if (w.web.length) return R(this._textoWeb(w.web, out) + '\nTambém deixei o botão para abrir a pesquisa no Google.'); return R('Montei a pesquisa "' + q + '".' + (w.erro ? ' Não consegui trazer os resultados aqui (' + w.erro + '), mas o botão abre no navegador.' : '') + ' Toque no botão para abrir.'); }
      return R('Montei a pesquisa "' + q + '". Toque no botão para abrir no navegador.');
    }
    // buscar imóveis/clientes na internet (sem IA): gera os links
    if (has(/\b(busca\w*|pesquis\w*|procur\w*|encontr\w*|ach(e|ar|a|em)|localiz\w*|consig\w+ (um|uma|achar|encontrar)|veja|ver se tem|mostre|mostra|traga|traz|quero (ver|um|uma)|preciso de (um|uma)|me (arruma|arranja|consegue)|arrum\w+|arranj\w+|raio|\d+\s*km|tem (algum|alguma|um|uma|algo)|existe|ve se|vê se|dispon\w+|busco|estou atras|to atras|quero comprar|quero alugar|comprar (um|uma)|alugar (um|uma)|descubra|descobr\w+|levant\w+|garimp\w+|cade|onde (tem|acho|encontro))\b/) && (imovelDe(s) || has(/\b(imove(l|is)|propriedades?|terras?|rural|rurais|area rural)\b/)) && !has(/\b(carteira|cadastrad)/)) {
      const tipo = tipoNeg(s) || (has(/\b(a venda|venda)\b/) ? 'quer_vender' : 'quer_comprar');
      const cidade = cidadeDe(orig); const r = await this._ler('links_de_busca', { tipo: has(/\b(a venda|venda|vendendo)\b/) ? 'quer_vender' : tipo, imovel: imovelDe(s) || 'qualquer', cidade });
      const pedeCli = has(/\b(clientes?|compradores?|interessad\w+|quem (quer|procura|esta procurando)|pessoas? (que|procurando)|inquilinos?)\b/); const tp = pedeCli ? (has(/\b(alug\w+|inquilin\w+)\b/) ? 'quer_alugar' : 'quer_comprar') : (has(/\b(alug\w+)\b/) ? 'oferece_aluguel' : 'quer_vender'); const im = imovelDe(s) || 'qualquer';
      const rm = /(?:raio|ate|até|uns|cerca de|perto)\D{0,12}(\d{2,3})\s*(?:km|quil[oô]metros?)/i.exec(orig) || /(\d{2,3})\s*(?:km|quil[oô]metros?)/i.exec(orig); const raio = rm ? Number(rm[1]) : 40;
      const extra = (/\b(represa|rio|riacho|nascente|pasto|curral|mata|caf[eé]|gado|alqueires?)\b/i.exec(orig) || [''])[0];
      const pv = precoDe(orig.replace(/\bBRL\b/i, '').replace(/(\d)\s*reais/i, '$1')) || (/(\d{4,})\s*(?:brl|reais)/i.exec(orig) ? Number(/(\d{4,})\s*(?:brl|reais)/i.exec(orig)[1]) : null); const cid2 = cidade || this.act.store.config.baseCidade || '';
      const job = this.act.buscaAuto.iniciar({ tipo: tp, imovel: im === 'qualquer' ? '' : im, cidade: cid2, preco: /(^|\s)(ate|até|max\w*|no maximo|no máximo|abaixo de|menos de)(\s|$)/i.test(orig) ? pv : null, raio, extra, nivel: nivelDe(s), fino: nivelDe(s) === 'avancada', evitar: '', parceiros: false, alvo: (tp === 'quer_comprar' || tp === 'quer_alugar') ? 'clientes' : 'imoveis' });
      out.acoes.push({ texto: '📋 Ver a busca andando', buscaAuto: job.id, auto: true });
      out.acoes.push({ texto: 'Abrir a Busca de vendedores', tab: 'scan', modo: 'venda', busca: { tipo: tp, imovel: im === 'qualquer' ? '' : im, cidade: cid2, raio, extra } });
      return R('Comecei a pesquisa ' + ({ rapida: 'rápida', media: 'média', avancada: 'avançada (pente fino)' }[nivelDe(s)]) + ': pesquiso no Google, Facebook (Marketplace, grupos e comentários públicos), Instagram, portais (ZAP, VivaReal, OLX, Lugar Certo…) e imobiliárias' + (cid2 ? ' (' + cid2 + ' e cidades até ' + raio + ' km' + (pv ? ', até R$ ' + pv.toLocaleString('pt-BR') : '') + ')' : '') + '. Toque em "Ver a busca andando": o relatório aparece em Busca, com preço, telefone e cidade de cada anúncio.');
    }

    // agenda: ver
    if (has(/\b(agenda|compromissos?|visitas?)\b/) && has(/\b(o que|quais|tenho|ver|mostra|lista|tem)\b/) && !has(/\b(marc|agend(a|e|ar) (uma|um|visita)|cri(a|e)|lembr)/)) {
      const dias = has(/\bhoje\b/) ? 1 : has(/\bamanha\b/) ? 2 : has(/\bsemana\b/) ? 7 : 14;
      const lista = (await this._ler('ver_agenda', { dias })).filter((e) => !has(/\bhoje\b/) || isoDia(new Date(e.quando)) === isoDia(hoje)).filter((e) => !has(/\bamanha\b/) || isoDia(new Date(e.quando)) === isoDia(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1)));
      if (!lista.length) return R('Nenhum compromisso ' + (has(/\bhoje\b/) ? 'para hoje' : has(/\bamanha\b/) ? 'para amanhã' : 'nos próximos dias') + '.');
      out.acoes.push({ texto: 'Abrir Agenda', tab: 'ag' });
      return R('Seus compromissos:\n' + lista.map((e) => '• ' + new Date(e.quando).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' — ' + e.titulo + (e.local ? ' (' + e.local + ')' : '')).join('\n'));
    }

    // apagar / remarcar / mudar dados (sempre pede a sua permissão)
    { const r = await this._editar(orig, s, out, hoje); if (r) return r; }
    // agenda: criar
    if (has(/\b(marc[ae]\w*|agend[ae]\w*|cri[ae]\w* (um )?(compromisso|lembrete|visita)|lembr[ae]\w*|me avis[ae])\b/) && !has(/\b(mensagem|whatsapp)\b/)) {
      const d = dataDe(orig, hoje), h = horaDe(orig);
      if (!d) return R('Para qual dia? Diga, por exemplo: "marca visita amanhã às 9h com o João" ou "dia 20 às 15h".');
      const tipo = has(/\bvisita/) ? 'visita' : has(/assinatura|assinar/) ? 'assinatura' : has(/avalia/) ? 'avaliacao' : has(/reuniao/) ? 'reuniao' : 'outro';
      let titulo = orig.replace(/^(marc[ae]\w*|agend[ae]\w*|cri[ae]\w*|lembr[ae]\w*|me avis[ae])\s+(para mim |pra mim )?(uma |um |o |a )?/i, '').replace(/(?<![\wÀ-ÿ])(amanh[ãa]|hoje|depois de amanh[ãa])(?![\wÀ-ÿ])/gi, '').replace(/\b(dia \d{1,2}|\d{1,2}\/\d{1,2}(\/\d+)?)\b/gi, '').replace(/(?<![\wÀ-ÿ])[àa]s?\s*\d{1,2}\s*(h|:)\s*\d{0,2}\s*(horas?)?/gi, '').replace(/\b\d{1,2}\s*horas?\b/gi, '').replace(/\b(de manh[ãa]|[àa] tarde|[àa] noite|meio[- ]dia)\b/gi, '').replace(/\s+/g, ' ').replace(/^(de |da |do |para |pra )/i, '').trim();
      titulo = titulo.replace(/\s+(na|no|em|com|de|do|da|para|pra|as|às|a)$/i, '').replace(/\b(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(-feira)?\b/gi, '').replace(/(?<![\wÀ-ÿ])[àa]s?\s+\d{1,2}(\s*h(oras?)?)?(?![\wÀ-ÿ])/gi, '').replace(/(?<![\wÀ-ÿ])\d{1,2}\s*h(oras?)?(?![\wÀ-ÿ])/gi, '').replace(/\s+/g, ' ').trim();
      titulo = titulo.replace(/\s+(na|no|em|com|de|do|da|para|pra|as|às|a|na)$/i, '').replace(/^(gostaria de agendar|agendar|marcar)\s+/i, '').trim();
      titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1) || 'Compromisso';
      const hh = h || [9, 0]; const quando = iso(d, hh[0], hh[1]);
      this._propor(out, 'criar_compromisso', { titulo, tipo, quando }, `Marcar "${titulo}" para ${fdata(isoDia(d))} às ${p2(hh[0])}:${p2(hh[1])}`);
      await this._executarSePuder(out);
      return R(`Vou marcar: ${titulo}, ${fdata(isoDia(d))} às ${p2(hh[0])}:${p2(hh[1])}.` + (h ? '' : ' Como você não disse a hora, coloquei 9h.') + ' Os avisos de 24 h e 1 h antes são automáticos.');
    }

    // finanças: consultar
    if (has(/\b(saldo|fluxo|quanto (eu )?(entrou|saiu|gastei|recebi|ganhei|sobrou)|relatorio financeiro|meu caixa|extrato)\b/)) {
      let de, ate = isoDia(hoje), rot = 'neste mês';
      if (has(/\bhoje\b/)) { de = ate; rot = 'hoje'; } else if (has(/\bsemana\b/)) { const x = new Date(hoje); x.setDate(x.getDate() - 6); de = isoDia(x); rot = 'nos últimos 7 dias'; }
      else if (has(/\bano\b/)) { de = hoje.getFullYear() + '-01-01'; rot = 'neste ano'; } else if (has(/mes passado/)) { const a = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1), b = new Date(hoje.getFullYear(), hoje.getMonth(), 0); de = isoDia(a); ate = isoDia(b); rot = 'no mês passado'; }
      const r = await this._ler('ver_caixa', { de, ate }); out.acoes.push({ texto: 'Abrir Finanças', tab: 'fin' });
      return R(`Fluxo ${rot}:\n• Entrou: ${brl(r.entrou)}\n• Saiu: ${brl(r.saiu)}\n• Saldo do período: ${brl(r.entrou - r.saiu)}\n• Saldo final em caixa: ${brl(r.saldoFinal)}`);
    }
    // finanças: lançar
    if (has(/\b(recebi|ganhei|entrou|gastei|paguei|saiu|despesa|receita|comissao de|vendi|entrada|saida|lanc\w+ (uma )?(entrada|saida|despesa|receita))\b/) && valor(orig)) {
      const v = valor(orig); const ent = has(/\b(recebi|ganhei|entrou|receita|comissao de|vendi|entrada)\b/) && !has(/\b(gastei|paguei|saiu|despesa|saida)\b/);
      const d = dataDe(orig, hoje) || hoje;
      let cat = ent ? (has(/aluguel/) ? 'aluguel_recebido' : has(/salario/) ? 'salario' : 'comissao') : ((CAT_SAIDA.find(([re]) => re.test(s)) || [0, 'outros'])[1]);
      const conta = ent ? (cat === 'salario' ? 'pessoal' : 'empresa') : (pessoalSaida(s) ? 'pessoal' : 'empresa');
      const desc = orig.replace(/\b(recebi|ganhei|gastei|paguei)\b/ig, '').replace(/r\$\s*[\d.,]+|\b\d[\d.,]*\s*(mil|k|milh[ãa]o|milh[õo]es)?\b/ig, '').replace(/\b(hoje|ontem|anteontem)\b/ig, '').replace(/\s+/g, ' ').replace(/^(de|com|em|no|na|do|da)\s+/i, '').trim().slice(0, 80);
      this._propor(out, 'lancar_caixa', { tipo: ent ? 'entrada' : 'saida', valor: v, data: isoDia(d), categoria: cat, descricao: desc, conta }, `${ent ? 'Entrada' : 'Saída'} de ${brl(v)} (${cat}) em ${fdata(isoDia(d))}`);
      await this._executarSePuder(out);
      return R(`Vou lançar ${ent ? 'uma entrada' : 'uma saída'} de ${brl(v)}, categoria ${cat}, em ${fdata(isoDia(d))}, na conta ${conta === 'pessoal' ? 'pessoal' : 'da imobiliária'}.`);
    }

    // cruzar informações
    if (has(/\b(cruz\w+|combin\w+|casa(r|mento) (compradores|clientes)|quem combina|matches?)\b/)) {
      const r = await this._ler('combinacoes', {}); out.acoes.push({ texto: 'Abrir Combinações', tab: 'scan', modo: 'comb', auto: true });
      if (!r.length) return R('Ainda não achei pares entre quem quer comprar e quem quer vender. Cadastre mais interessados e imóveis.');
      return R('Melhores combinações:\n' + r.slice(0, 6).map((m, i) => `${i + 1}. ${m.comprador || m.a || ''} ↔ ${m.vendedor || m.b || ''}${m.dist != null ? ' (' + Math.round(m.dist) + ' km)' : ''}`).join('\n'));
    }

    // contratos
    if (has(/\b(contrato|recibo de|distrato|procuracao|autorizacao)\b/) && has(/\b(fazer|faz|gera\w*|mont\w+|cri\w+|prepar\w+|preciso|quero|novo)\b/)) {
      const ms = [['locacao', 'locacao_res'], ['aluguel', 'locacao_res'], ['compra e venda', 'compra_venda'], ['venda', 'compra_venda'], ['autorizacao', 'autorizacao'], ['exclusividade', 'exclusividade'], ['avaliacao', 'avaliacao'], ['recibo', 'recibo_sinal'], ['distrato', 'distrato_locacao'], ['permuta', 'permuta'], ['comodato', 'comodato']].find(([k]) => s.includes(k));
      out.acoes.push({ texto: 'Abrir Contratos' + (ms ? ' (' + ms[0] + ')' : ''), tab: 'ctr', modelo: ms ? ms[1] : '' });
      return R('Tem 22 modelos de contrato. Toque no botão, escolha o modelo, preencha os campos e imprima.');
    }

    // mensagem pronta / WhatsApp
    if (has(/\b(mensagem|mensagens|whatsapp|zap|responder?|escrev\w+ para|manda\w* (um )?(oi|ola))\b/)) {
      if (has(/\b(prontas?|modelos|opcoes|quais)\b/) && !has(/\bpara\b/)) { out.acoes.push({ texto: 'Abrir Redes › WhatsApp', tab: 'red' }); return R('Mensagens prontas:\n' + MODELOS.map((m) => '• ' + m.titulo).join('\n') + '\n\nDiga, por exemplo: "mensagem de visita para o João".'); }
      const modelo = (has(/visita/) && has(/confirm/) ? 'confirmar' : has(/visita|agendar/) ? 'visita' : has(/foto|valor|detalhe/) ? 'fotos' : has(/document/) ? 'documentos' : has(/proposta/) ? 'proposta' : has(/retom|retorno|sumiu|ainda tem interesse/) ? 'retorno' : has(/agradec|obrigad/) ? 'agradecer' : has(/indica/) ? 'indicacao' : 'saudacao');
      const nm = /\b(?:para|pra|ao|a|pro)\s+(?:o |a |os |as )?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+){0,2})/.exec(orig);
      const r = await this._ler('mensagem_pronta', { modelo, nome: nm ? nm[1] : '', imovel: imovelDe(s), cidade: cidadeDe(orig), telefone: telDe(orig) });
      if (r.whatsapp) out.acoes.push({ texto: 'Abrir no WhatsApp', url: r.whatsapp });
      out.acoes.push({ texto: 'Copiar mensagem', copiar: r.texto });
      return R('Mensagem pronta (' + r.modelo + '):\n\n' + r.texto + '\n\n' + (nm ? (r.semTelefone ? 'Não achei o telefone dessa pessoa; copie o texto e cole no WhatsApp.' : 'Toque em "Abrir no WhatsApp" e aperte enviar.') : 'Diga para quem é (ex.: "para o João") que eu coloco o nome e o telefone.'));
    }

    // mudar etapa
    const et = /(?:muda\w*|passa\w*|coloca\w*|move\w*)\s+(?:o |a )?(.+?)\s+(?:para|pra|na|no)\s+(?:a etapa\s+)?(novo|contatado|visita|proposta|fechado|perdido)\b/i.exec(orig);
    if (et) { const nome = et[1]; this._propor(out, 'mudar_etapa', { nome, etapa: et[2] }, `Mudar ${nome} para ${et[2]}`); await this._executarSePuder(out); return R(`Vou mudar ${nome} para a etapa "${et[2]}".`); }

    // cadastrar imóvel / pessoa
    if (has(/\b(cadastr\w+|adicion\w+|inclu\w+|registr\w+|anot\w+|novo|nova)\b/) && !has(/\b(lembrete|compromisso)\b/) && !has(/\b(quais|quem|quantos|quantas)\b.*\b(cadastrad\w+|registrad\w+)\b/)) {
      const ehPessoa = has(/\b(cliente|interessado|parceiro|corretor|comprador|vendedor|inquilino|propriet\w+|quer|procura)\b/) || !has(/\bimove(l|is)\b/);
      if (!ehPessoa || (has(/\bimove(l|is)\b/) && !has(/\b(cliente|interessado|parceiro|comprador|vendedor|inquilino)\b/))) {
        const tipo = imovelDe(s) || 'casa'; const cidade = cidadeDe(orig); const preco = precoDe(orig);
        const area = /(\d+(?:[.,]\d+)?)\s*(alqueires?|hectares?|ha\b|m2|m²|metros)/i.exec(orig);
        const un = area ? (/alq/i.test(area[2]) ? 'alqueire' : /hect|ha/i.test(area[2]) ? 'hectare' : 'm2') : 'm2';
        const titulo = (NOME_IMV[tipo] || 'Imóvel') + (area ? ' de ' + area[1] + ' ' + (un === 'alqueire' ? 'alqueires' : un === 'hectare' ? 'hectares' : 'm²') : '') + (cidade ? ' em ' + cidade : '');
        this._propor(out, 'cadastrar_imovel', { tipo, titulo, cidade, area: area ? parseFloat(area[1].replace(',', '.')) : null, areaUnidade: un, preco }, 'Cadastrar imóvel: ' + titulo + (preco ? ' por ' + brl(preco) : ''));
        await this._executarSePuder(out); out.acoes.push({ texto: 'Abrir Imóveis', tab: 'imv' });
        return R(`Vou cadastrar o imóvel: ${titulo}${preco ? ', ' + brl(preco) : ''}. Depois, na aba Imóveis, você coloca as fotos e o dono.`);
      }
      const nome = (/(?:cadastr\w+|adicion\w+|inclu\w+|registr\w+|anot\w+|novo|nova)\s+(?:o |a |um |uma )?(?:novo |nova )?(?:cliente|interessado|parceiro|corretor|comprador|vendedor|inquilino|propriet\w+)?\s*(?:chamad[oa]\s+)?(?:o |a )?([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+){0,3})/.exec(orig) || [])[1];
      if (!nome) return R('Qual o nome da pessoa? Diga, por exemplo: "cadastra João Silva, quer comprar sítio em Guaxupé, telefone 35 99999-1111, até 500 mil".');
      const parceiro = has(/\b(parceiro|corretor)\b/); const tipo = tipoNeg(s) || 'quer_comprar'; const args = { nome, tipo, contato: telDe(orig), imovel: imovelDe(s) || 'qualquer', cidade: cidadeDe(orig), preco: precoDe(orig), parceiro };
      this._propor(out, 'cadastrar_pessoa', args, `Cadastrar ${parceiro ? 'parceiro' : 'cliente'} ${nome} (${TIPOTXT[tipo]}${args.imovel !== 'qualquer' ? ', ' + args.imovel : ''}${args.cidade ? ', ' + args.cidade : ''})`);
      await this._executarSePuder(out); out.acoes.push({ texto: 'Abrir ' + (parceiro ? 'Parceiros' : 'Carteira'), tab: parceiro ? 'parc' : 'cart' });
      return R(`Vou cadastrar ${nome} (${TIPOTXT[tipo]}).` + (args.contato ? '' : ' Sem telefone por enquanto; você completa depois.'));
    }

    // listar
    if (has(/\b(quais|quem|lista\w*|mostra\w*|meus|minhas|quantos|quantas)\b/)) {
      if (has(/\bimove(l|is)\b/)) { const r = await this._ler('listar_imoveis', {}); out.acoes.push({ texto: 'Abrir Imóveis', tab: 'imv' }); return R(r.length ? 'Seus imóveis:\n' + r.slice(0, 12).map((i) => '• ' + (i.titulo || i.tipo) + (i.preco ? ' — ' + brl(i.preco) : '') + (i.status ? ' (' + i.status + ')' : '')).join('\n') : 'Nenhum imóvel cadastrado ainda.'); }
      const cat = has(/\bparceiros?\b|\bcorretores\b/) ? 'parceiro' : has(/\b(carteira|clientes)\b/) ? 'carteira' : has(/\binteressados?\b|\bleads?\b/) ? 'interessado' : '';
      const tipo = has(/\bcompradores?\b|\bquer(em)? comprar\b/) ? 'quer_comprar' : has(/\bvendedores?\b|\bquer(em)? vender\b/) ? 'quer_vender' : has(/\binquilinos?\b|\bquer(em)? alugar\b/) ? 'quer_alugar' : '';
      if (cat || tipo) {
        let r = await this._ler('listar_pessoas', { categoria: cat || undefined, tipo: tipo || undefined }); const im = imovelDe(s); if (im) r = r.filter((x) => !x.imovel || x.imovel === im || x.imovel === 'qualquer');
        out.acoes.push({ texto: 'Abrir ' + (cat === 'parceiro' ? 'Parceiros' : cat === 'carteira' ? 'Carteira' : 'Clientes achados na busca'), tab: cat === 'parceiro' ? 'parc' : cat === 'carteira' ? 'cart' : 'leads' });
        return R(r.length ? r.length + ' encontrado(s):\n' + r.slice(0, 12).map((x) => '• ' + x.nome + ' — ' + (x.tipo || '') + (x.imovel && x.imovel !== 'qualquer' ? ', ' + x.imovel : '') + (x.cidade ? ' em ' + x.cidade : '') + (x.preco ? ', ' + brl(x.preco) : '') + (x.contato ? ' · ' + x.contato : '')).join('\n') : 'Não achei ninguém com esse filtro.');
      }
    }

    // backup
    if (has(/\b(backup|copia de seguranca)\b/)) { this._propor(out, 'backup_agora', {}, 'Fazer backup agora'); await this._executarSePuder(out); return R('Vou fazer o backup na pasta da nuvem.'); }

    if (!msg.__r && imovelDe(s) && !has(/\b(carteira|cadastrad\w*|contrato|agenda|visita|financ\w*|caixa)\b/)) return this._responder1(Object.assign(new String('procura ' + orig), { __r: 1 }));
    if (has(/\b(pesquis\w+|procur\w+|busc\w+|encontr\w+)\b/) || has(/\b(na internet|na web|online)\b/)) {
      const q = orig.replace(/\b(pesquis\w+|procur\w+|busc\w+|encontr\w+)\b( para mim| pra mim)?/i, '').replace(/\b(na internet|na web|online|no google|pra mim|para mim)\b/ig, '').replace(/\s+/g, ' ').replace(/^(por|para|pra|o|a|um|uma|me|eu)\s+/i, '').trim();
      if (q.length >= 3) { const w = await this._web(q, 6); out.acoes.push({ texto: 'Abrir no Google: ' + q.slice(0, 40), url: 'https://www.google.com/search?q=' + encodeURIComponent(q) }); if (w.web.length) return R(this._textoWeb(w.web, out)); return R('Não consegui trazer os resultados aqui' + (w.erro ? ' (' + w.erro + ')' : '') + '. O botão abaixo abre a pesquisa no navegador.'); }
    }
    return this._naoEntendi(out);
  }

  async _resumo(out) {
    const g = await this._ler('resumo_geral', {}); const hoje = isoDia(new Date());
    const ag = (await this._ler('ver_agenda', { dias: 2 })).filter((e) => isoDia(new Date(e.quando)) === hoje);
    const fx = await this._ler('ver_caixa', { de: hoje.slice(0, 8) + '01', ate: hoje });
    out.acoes.push({ texto: 'Abrir Agenda', tab: 'ag' });
    out.resposta = `Seu dia (${fdata(hoje)}):\n` + (ag.length ? ag.map((e) => '• ' + new Date(e.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' — ' + e.titulo).join('\n') : '• Nenhum compromisso hoje') + `\n\nNúmeros: ${g.interessados} interessados, ${g.carteira} na carteira, ${g.parceiros} parceiros, ${g.imoveis} imóveis.\nCaixa do mês: entrou ${brl(fx.entrou)}, saiu ${brl(fx.saiu)}, saldo ${brl(fx.saldoFinal)}.`;
    return out;
  }
  _pessoaDe(s) { // acha, entre os cadastrados, quem a frase cita
    const toks = new Set(s.split(' ').filter((w) => w.length > 1)); let best = null, pts = 0;
    for (const r of this.act.store.records) { const nm = n(r.nome).split(' ').filter((w) => w.length > 1); if (!nm.length) continue; const ok = nm.filter((w) => toks.has(w)).length; const p = ok === nm.length ? ok + 5 : (ok && nm[0] && toks.has(nm[0]) ? ok : 0); if (p > pts) { pts = p; best = r; } }
    return best;
  }
  async _editar(orig, s, out, hoje) {
    const R = (t) => { out.resposta = t; return out; }; const has = (re) => re.test(s);
    const DEL = /^(apag\w+|tir[ae]|remov\w+|exclu\w+|delet\w+|elimin\w+|descart\w+|retir\w+|cancel\w+|joga fora|some com)\b/; const EDIT = /^(mud[ae]\w*|troc\w+|alter\w+|corrig\w+|atualiz\w+|edit\w+|ajust\w+|remarc\w+|reagend\w+|adi[ae]\w*|antecip\w+|transfir\w+|pass[ae]|mov[ae]\w*)\b/;
    const agendaPal = has(/\b(agenda|compromisso|visita|reuniao|lembrete|consulta|assinatura|avaliacao)\b/);
    const compromissoDe = async () => { const lista = await this._ler('ver_agenda', { dias: 90 }); const pal = s.replace(/\b(apag\w+|tir[ae]|remov\w+|exclu\w+|delet\w+|cancel\w+|remarc\w+|reagend\w+|adi[ae]\w*|mud[ae]\w*|troc\w+|da|do|de|a|o|na|no|agenda|compromisso|visita|reuniao|lembrete|para|pra|dia|as|amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|\d+\w*)\b/g, ' ').split(' ').filter((w) => w.length > 2); const pt = lista.map((e) => ({ e, p: pal.filter((w) => n((e.titulo || '') + ' ' + (e.contatoNome || '')).includes(w)).length })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p); return pt.length ? pt[0].e : (lista.length === 1 ? lista[0] : null); };
    if (/^(mostra\w*|quem e|dados d\w+|ficha d\w+|qual (e )?o (telefone|contato|numero|zap)|telefone d\w+|contato d\w+|informacoes d\w+|info d\w+)\b/.test(s)) { const r = this._pessoaDe(s); if (r) { const d = L.soDigitos(r.contato); if (d.length >= 10) out.acoes.push({ texto: 'WhatsApp de ' + r.nome.split(' ')[0], url: 'https://wa.me/' + (d.length <= 11 ? '55' + d : d) }); out.acoes.push({ texto: 'Abrir Carteira', tab: 'cart' }); return R(r.nome + '\n• Telefone: ' + (r.contato || 'não informado') + '\n• Procura: ' + (TIPOTXT[r.tipo] || r.tipo || '—') + (r.imovel && r.imovel !== 'qualquer' ? ' ' + r.imovel : '') + '\n• Cidade: ' + (r.cidade || '—') + '\n• Etapa: ' + (r.etapa || 'novo') + (r.obs ? '\n• Obs.: ' + r.obs : '')); } }
    const agendaPal0 = has(/\b(agenda|compromisso|reuniao|lembrete|consulta|assinatura|avaliacao)\b/) || has(/\bvisita (do|da|de|com)\b/);
    if (EDIT.test(s) && !agendaPal0 && has(/\b(para|pra)\s+(novo|contatad\w+|visita|proposta|fechad\w+|perdid\w+|negociacao)\b|\betapa\b/)) { const r = this._pessoaDe(s); const et = has(/\bfechad/) ? 'fechado' : has(/\bperdid/) ? 'perdido' : has(/\bproposta|negocia/) ? 'proposta' : has(/\bvisita/) ? 'visita' : has(/\bcontatad/) ? 'contatado' : has(/\bnovo\b/) ? 'novo' : ''; if (r && et) { this._propor(out, 'mudar_etapa', { nome: r.nome, etapa: et }, r.nome + ' → ' + et); await this._executarSePuder(out); return R('Pronto, ' + r.nome + ' agora está em "' + et + '".'); } }
    if (DEL.test(s) && agendaPal) { const e = await compromissoDe(); if (!e) return R('Qual compromisso? Diga o nome, por exemplo: "cancela a visita do João".'); this._propor(out, 'cancelar_compromisso', { id: e.id }, 'Cancelar "' + e.titulo + '" (' + new Date(e.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + ')'); return R('Vou cancelar "' + e.titulo + '". Toque em Permitir para confirmar.'); }
    if (DEL.test(s) && !has(/\b(imovel|imoveis|contrato|busca|conversa|historico|mensagem)\b/)) { const r = this._pessoaDe(s); if (r) { this._propor(out, 'descartar_pessoa', { nome: r.nome }, 'Tirar da lista: ' + r.nome); return R('Vou tirar ' + r.nome + ' da lista (ele fica escondido, não é apagado de vez). Toque em Permitir para confirmar.'); } if (has(/\b(cliente|contato|pessoa|interessado|parceiro)\b/)) return R('Não achei essa pessoa. Diga o nome como está cadastrado.'); }
    if (EDIT.test(s) && agendaPal && has(/\b(remarc\w+|reagend\w+|adi[ae]\w*|antecip\w+|mud\w+|troc\w+|passa\w*|transfir\w+|mov\w+)\b/)) { const e = await compromissoDe(); const d = dataDe(orig, hoje), h = horaDe(orig); if (!e) return R('Qual compromisso? Diga o nome, por exemplo: "remarca a visita do João para quinta às 10h".'); if (!d && !h) return R('Para quando? Diga, por exemplo: "remarca a visita do João para quinta às 10h".'); const ant = new Date(e.quando); const dd = d || ant; const hh = h || [ant.getHours(), ant.getMinutes()]; const quando = iso(dd, hh[0], hh[1]); this._propor(out, 'remarcar_compromisso', { id: e.id, quando }, 'Remarcar "' + e.titulo + '" para ' + fdata(isoDia(dd)) + ' às ' + p2(hh[0]) + ':' + p2(hh[1])); return R('Vou remarcar "' + e.titulo + '" para ' + fdata(isoDia(dd)) + ' às ' + p2(hh[0]) + ':' + p2(hh[1]) + '. Toque em Permitir.'); }
    if (EDIT.test(s) && has(/\b(telefone|fone|numero|celular|zap|whats\w*|contato|cidade)\b/) && !agendaPal) { const r = this._pessoaDe(s); const tel = telDe(orig); const cid = has(/\bcidade\b/) ? cidadeDe(orig.replace(/\b(para|pra)\s+/i, 'em ')) : ''; if (r && (tel || cid)) { this._propor(out, 'editar_pessoa', { nome: r.nome, contato: cid ? '' : tel, cidade: cid }, 'Atualizar ' + r.nome + ': ' + (cid ? 'cidade ' + cid : 'telefone ' + tel)); return R('Vou atualizar ' + r.nome + '. Toque em Permitir para confirmar.'); } if (!r) return R('Não achei essa pessoa. Diga o nome como está cadastrado.'); return R('Qual é o novo ' + (cid ? 'nome da cidade' : 'telefone') + '?'); }
    return null;
  }
  _ajuda(out) {
    out.resposta = 'Eu sou o Gbizinho, no modo simples (sem IA). Entendo comandos assim:\n• "pesquisa sítio à venda em Guaxupé no Google" (ou OLX, Marketplace, YouTube…)\n• "marca visita amanhã às 9h com o João"\n• "o que tenho na agenda esta semana?"\n• "recebi 3 mil de comissão" / "gastei 180 de gasolina ontem"\n• "quanto entrou este mês?"\n• "cadastra João Silva, quer comprar sítio em Guaxupé, 35 99999-1111, até 500 mil"\n• "cadastra imóvel sítio de 3 alqueires em Guaxupé por 700 mil"\n• "quais compradores de sítio eu tenho?"\n• "cruzar compradores e vendedores"\n• "mensagem de visita para o João"\n• "gera contrato de locação"\n• "resumo do meu dia"';
    return out;
  }
  _naoEntendi(out) { const a = AJ.buscar(out._orig || ''); if (a) { out.ajuda = true; out.acoes.push({ texto: 'Abrir ' + TELA[a.tab], tab: a.tab }); out.resposta = 'Não tenho certeza do que você quer fazer, mas talvez isto ajude:\n\n' + a.t + ':\n' + a.r + '\n\nSe não era isso, tente de outro jeito (digite "ajuda" para ver os comandos).'; return out; } out.resposta = 'Não entendi esse comando. Tente de outro jeito, por exemplo: "marca visita amanhã às 9h", "recebi 3 mil de comissão" ou "pesquisa casa em Guaxupé no Google". Digite "ajuda" para ver tudo o que eu sei fazer. Se quiser conversar sem regras, conecte uma IA.'; return out; }
}
module.exports = { Robo, _util: { valor, dataDe, horaDe } };
