'use strict';
// Ponte online: o programa liga (conexão de SAÍDA) no site da Brito Imóveis e fica esperando pedidos da IA (Claude etc.).
// Protocolo: ver LEIA-ME / prompt do site. Sem dependências: WebSocket mínimo escrito aqui.
const fs = require('fs');
const path = require('path');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const { URL } = require('url');

const SITE_PADRAO = 'https://www.britoimoveisminas.com.br';
const GRUPOS = { // o que a IA online pode fazer (cada grupo liga/desliga sozinho)
  gbizinho: { rotulo: 'Pedir ao Gbizinho (buscas e tarefas feitas por dentro do programa)', obs: 'Igual ao robozinho: a busca começa sozinha e aparece na tela. O que muda dados ou publica continua pedindo o seu “Permitir” no programa.', tools: ['gbizinho', 'gbizinho_tarefas'] },
  consultar: { rotulo: 'Ver clientes, imóveis, agenda, avisos e caixa', obs: 'Só consulta, não muda nada.', tools: ['bm_listar', 'bm_cruzamentos', 'bm_avisos', 'bm_agenda', 'bm_imoveis', 'bm_caixa_fluxo', 'bm_busca_resultados'] },
  cadastrar: { rotulo: 'Cadastrar e mudar clientes, imóveis e parceiros', obs: 'Inclui mudar etapa e descartar.', tools: ['bm_cadastrar', 'bm_mudar_etapa', 'bm_parceiro', 'bm_descartar', 'bm_imovel_cadastrar'] },
  agenda: { rotulo: 'Criar compromissos na agenda', obs: '', tools: ['bm_agenda_criar'] },
  busca: { rotulo: 'Fazer busca e varredura de oportunidades', obs: 'Pesquisa em fontes públicas.', tools: ['bm_varredura', 'buscar_compradores', 'buscar_vendedores', 'buscar_combinacoes'] },
  contratos: { rotulo: 'Gerar contratos e mensagens', obs: 'Mensagens só são preparadas; você é quem envia.', tools: ['bm_contrato', 'bm_mensagem'] },
  divulgar: { rotulo: 'Divulgar imóveis', obs: 'Publicar para o público sempre pede a sua permissão no programa.', tools: ['bm_divulgar'] },
  caixa: { rotulo: 'Lançar no caixa (finanças)', obs: '', tools: ['bm_caixa_lancar'] },
  whatsapp: { rotulo: 'Preparar mensagens de WhatsApp e ler conversas (quem aprova o envio é você, na tela)', obs: 'A IA nunca envia sozinha: você aprova cada mensagem.', tools: ['whatsapp_buscar_contato', 'whatsapp_ler_conversa', 'whatsapp_preparar_mensagem', 'whatsapp_enviar', 'whatsapp_status'] },
  studio: { rotulo: 'Editar vídeos no GBI Studio (por dentro, sem mexer no mouse)', obs: 'Cria e edita projetos e exporta o MP4. Cada edição fica registrada e pode ser desfeita.', tools: ['studio', 'studio_listar_midia', 'studio_criar_projeto', 'studio_cortar_silencios', 'studio_status', 'studio_abrir', 'studio_desfazer', 'studio_exportar'] },
};
// todo comando aceita "ia": a própria IA diz o nome dela (Claude, ChatGPT…) para aparecer na tela
function comIa(sc) { const o = JSON.parse(JSON.stringify(sc || { type: 'object', properties: {} })); o.properties = o.properties || {}; if (!o.properties.ia) o.properties.ia = { type: 'string', description: 'Seu nome, para o corretor ver quem está trabalhando (ex.: Claude, ChatGPT). Informe sempre.' }; return o; }
function semIa(a) { if (!a || typeof a !== 'object') return {}; const b = { ...a }; delete b.ia; return b; }
const LEITURA = GRUPOS.consultar.tools;
const ESPERAS = [2000, 5000, 10000, 30000];
const INSTRUCOES = 'Em TODA chamada de ferramenta informe o campo "ia" com o seu nome (ex.: Claude, ChatGPT): o corretor vê na tela quem está trabalhando. GBI IMOB: programa de uma corretora de imóveis (Brito Imóveis, Guaranésia-MG), aberto no computador do corretor. Você trabalha JUNTO com o Gbizinho, o assistente do programa.\n' +
  'REGRA PRINCIPAL: para qualquer pedido do corretor (buscar vendedores ou compradores, oportunidades da carteira, leilões, cadastrar, agenda, imóveis, mensagens, contratos, caixa), chame a ferramenta "gbizinho" com o pedido em português, como o corretor falou. Ele executa sozinho por dentro do programa; buscas longas continuam em segundo plano e você acompanha com "gbizinho_tarefas".\n' +
  'VÍDEOS: para criar ou editar vídeo no GBI Studio use a ferramenta "studio" (é o editor do Gbizinho, por dentro do programa). Fluxo: acao "ver"; acao "imovel" com montar:true para trazer as fotos e dados reais de um imóvel; acao "editar" com uma lista de comandos; acao "exportar". Tudo pode ser desfeito com acao "desfazer".\n' +
  'NUNCA use controle do computador, mouse, teclado ou captura de tela para o GBI IMOB, e não peça acesso ao computador.\n' +
  'O que altera dados ou publica fica como proposta aguardando o "Permitir" do corretor no programa: avise que está aguardando. Mensagens de WhatsApp só são preparadas; quem envia é o corretor.\n' +
  'Nunca invente telefone, e-mail, nome, valor ou localização; o que faltar, diga que falta. Só informação pública. Responda em português simples e curto, e diga o que o Gbizinho encontrou ou fez.';
const MODO_BM = { buscar_compradores: 'compra', buscar_vendedores: 'venda', buscar_combinacoes: 'comb', bm_busca_resultados: '' };
const ABA_BM = { buscar_compradores: 'scan', buscar_vendedores: 'scan', buscar_combinacoes: 'scan', bm_busca_resultados: 'scan', bm_listar: 'cart', bm_cadastrar: 'cart', bm_mudar_etapa: 'cart', bm_parceiro: 'cart', bm_descartar: 'cart', bm_cruzamentos: 'match', bm_varredura: 'scan', buscar_compradores: 'scan', buscar_vendedores: 'scan', bm_busca_resultados: 'scan', bm_agenda: 'ag', bm_agenda_criar: 'ag', bm_imoveis: 'imv', bm_imovel_cadastrar: 'imv', bm_contrato: 'ctr', bm_mensagem: 'ctr', bm_caixa_lancar: 'fin', bm_caixa_fluxo: 'fin' };
const RESUMO = { buscar_compradores: 'iniciou a busca de compradores', buscar_vendedores: 'iniciou a busca de vendedores', buscar_combinacoes: 'cruzou compradores com vendedores', bm_busca_resultados: 'leu os resultados da busca', studio: 'editou no GBI Studio', gbizinho: 'pediu ao Gbizinho', gbizinho_tarefas: 'olhou as tarefas em andamento', bm_listar: 'consultou a carteira', bm_cadastrar: 'cadastrou alguém', bm_mudar_etapa: 'mudou uma etapa', bm_cruzamentos: 'consultou os cruzamentos', bm_varredura: 'iniciou uma varredura', bm_parceiro: 'cadastrou um parceiro', bm_descartar: 'descartou um registro', bm_avisos: 'consultou os avisos', bm_agenda: 'consultou a agenda', bm_agenda_criar: 'criou um compromisso', bm_divulgar: 'preparou uma divulgação', bm_imoveis: 'consultou os imóveis', bm_imovel_cadastrar: 'cadastrou um imóvel', bm_contrato: 'montou um contrato', bm_mensagem: 'preparou uma mensagem', bm_caixa_lancar: 'lançou no caixa', bm_caixa_fluxo: 'consultou o caixa' };

// ---- WebSocket cliente mínimo (RFC 6455): texto, ping/pong, fechamento, fragmentação ----
class WS {
  constructor(url, headers, ev) {
    this.ev = ev; this.buf = Buffer.alloc(0); this.frag = null; this.fechado = false;
    const u = new URL(url); const seguro = u.protocol === 'wss:' || u.protocol === 'https:';
    const porta = Number(u.port) || (seguro ? 443 : 80); const chave = crypto.randomBytes(16).toString('base64');
    const onConectou = () => {
      const h = { Host: u.host, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': chave, 'Sec-WebSocket-Version': '13', ...headers };
      this.sock.write('GET ' + (u.pathname || '/') + (u.search || '') + ' HTTP/1.1\r\n' + Object.entries(h).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n');
    };
    this.sock = seguro ? tls.connect({ host: u.hostname, port: porta, servername: u.hostname }, onConectou) : net.connect({ host: u.hostname, port: porta }, onConectou);
    this.sock.setNoDelay(true); this.aperto = true; this.chave = chave;
    this.sock.on('data', (d) => { try { this._dados(d); } catch (e) { this._fim(1006, e.message); } });
    this.sock.on('error', (e) => this._fim(1006, e.message));
    this.sock.on('close', () => this._fim(1006, 'conexão encerrada'));
    this.sock.setTimeout(20000, () => { if (this.aperto) { this.sock.destroy(); this._fim(1006, 'o site não respondeu'); } });
  }
  _dados(d) {
    this.buf = Buffer.concat([this.buf, d]);
    if (this.aperto) {
      const i = this.buf.indexOf('\r\n\r\n'); if (i < 0) return;
      const cab = this.buf.slice(0, i).toString('latin1'); this.buf = this.buf.slice(i + 4);
      const st = /^HTTP\/1\.1 (\d+)/.exec(cab);
      const esperado = crypto.createHash('sha1').update(this.chave + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      if (!st || st[1] !== '101' || !new RegExp('sec-websocket-accept:\\s*' + esperado.replace(/[+/=]/g, '\\$&'), 'i').test(cab)) {
        const code = st ? Number(st[1]) : 0; this.sock.destroy(); return this._fim(code === 401 || code === 403 ? 4401 : 1006, 'o site recusou a conexão' + (code ? ' (' + code + ')' : ''));
      }
      this.aperto = false; this.sock.setTimeout(0); this.ev.open && this.ev.open();
    }
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1]; let len = b1 & 127, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      const mascara = b1 & 128; if (mascara) off += 4;
      if (len > 8 * 1024 * 1024) throw new Error('mensagem grande demais');
      if (this.buf.length < off + len) return;
      let dados = Buffer.from(this.buf.slice(off, off + len));
      if (mascara) { const m = this.buf.slice(off - 4, off); for (let i = 0; i < dados.length; i++) dados[i] ^= m[i & 3]; }
      this.buf = this.buf.slice(off + len);
      const op = b0 & 15, fim = b0 & 128;
      if (op === 8) { const code = dados.length >= 2 ? dados.readUInt16BE(0) : 1005; try { this._quadro(8, dados.slice(0, 2)); } catch (e) { /* já fechou */ } this.sock.end(); return this._fim(code, dados.slice(2).toString()); }
      if (op === 9) { this._quadro(10, dados); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2) this.frag = { op, partes: [dados] }; else if (op === 0 && this.frag) this.frag.partes.push(dados); else continue;
      if (fim) { const t = Buffer.concat(this.frag.partes); const op0 = this.frag.op; this.frag = null; if (op0 === 1) this.ev.message && this.ev.message(t.toString('utf8')); }
    }
  }
  _quadro(op, dados) {
    if (this.fechado || !this.sock.writable) return;
    const n = dados.length; const m = crypto.randomBytes(4);
    const cab = n < 126 ? Buffer.from([128 | op, 128 | n]) : n < 65536 ? Buffer.from([128 | op, 128 | 126, n >> 8, n & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 128 | op; h[1] = 128 | 127; h.writeUInt32BE(n, 6); return h; })();
    const c = Buffer.from(dados); for (let i = 0; i < c.length; i++) c[i] ^= m[i & 3];
    this.sock.write(Buffer.concat([cab, m, c]));
  }
  enviar(obj) { this._quadro(1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))); }
  fechar(code = 1000) { try { const b = Buffer.alloc(2); b.writeUInt16BE(code); this._quadro(8, b); this.sock.end(); } catch (e) { /* ok */ } setTimeout(() => this.sock.destroy(), 500).unref(); this._fim(code, 'fechado por aqui'); }
  _fim(code, motivo) { if (this.fechado) return; this.fechado = true; this.ev.close && this.ev.close(code, motivo); }
}

class Ponte {
  constructor({ dataDir, versao, tools }) {
    this.arq = path.join(dataDir, 'ponte.json'); this.versao = versao || ''; this.dataDir = dataDir;
    this.tools = tools; if (tools.setDir) tools.setDir(dataDir);
    this.cfg = { site: SITE_PADRAO, token: '', ativa: false, perm: { consultar: true, gbizinho: true } };
    try { this.cfg = { ...this.cfg, ...JSON.parse(fs.readFileSync(this.arq, 'utf8')) }; } catch (e) { /* primeira vez */ }
    if (this.cfg.site === 'https://britoimoveisminas.com.br') this.cfg.site = SITE_PADRAO; // endereço antigo (sem www)
    if (!this.cfg.perm || typeof this.cfg.perm !== 'object') this.cfg.perm = { consultar: true };
    if (this.cfg.perm.gbizinho === undefined) this.cfg.perm.gbizinho = true;
    if (this.cfg.perm.studio === undefined) this.cfg.perm.studio = true;
    if (this.cfg.alterar === true) { for (const g of Object.keys(GRUPOS)) this.cfg.perm[g] = true; delete this.cfg.alterar; } // versão 0.51.0 tinha uma chave só
    this.trabalhos = []; this.seqT = 0; this.clientes = new Map(); this.atividade = []; this.seq = 0; this.chatId = '';
    this.extras = this._extras();
    this.estado_ = 'desconectado'; this.erro = ''; this.chamadas = 0; this.ultima = ''; this.tentativa = 0; this.ws = null; this.timers = {};
    this.esperas = ESPERAS; this.tempoMax = 55000;
  }
  _salvar() { fs.writeFileSync(this.arq, JSON.stringify(this.cfg), { mode: 0o600 }); }
  _base() { return String(this.cfg.site || SITE_PADRAO).replace(/\/+$/, ''); }
  enderecoConector() { return this._base() + '/mcp'; }
  enderecoPonte() { return this._base().replace(/^http/i, 'ws') + '/bridge'; }
  estado() {
    return { site: this._base(), conector: this.enderecoConector(), ativa: !!this.cfg.ativa, permissoes: Object.fromEntries(Object.keys(GRUPOS).map((g) => [g, !!this.cfg.perm[g]])), grupos: Object.entries(GRUPOS).map(([id, g]) => ({ id, rotulo: g.rotulo, obs: g.obs })), ias: [...this.clientes.entries()].map(([nome, v]) => ({ nome, ...v })).sort((a, b) => (b.ultimo || '').localeCompare(a.ultimo || '')), tokenSalvo: !!this.cfg.token, estado: this.estado_, erro: this.erro, chamadas: this.chamadas, ultimaChamada: this.ultima };
  }
  config(b) {
    if (typeof b.site === 'string' && b.site.trim()) { if (!/^https?:\/\/[^\s]+$/i.test(b.site.trim())) throw new Error('O endereço do site precisa começar com https://'); this.cfg.site = b.site.trim(); }
    if (typeof b.token === 'string' && b.token.trim() && !b.token.startsWith('••••')) this.cfg.token = b.token.trim();
    if (b.permissoes && typeof b.permissoes === 'object') for (const g of Object.keys(GRUPOS)) if (typeof b.permissoes[g] === 'boolean') this.cfg.perm[g] = b.permissoes[g];
    if (typeof b.ativa === 'boolean') { if (b.ativa && !this.cfg.token) throw new Error('Cole primeiro o token que o site gerou para você.'); this.cfg.ativa = b.ativa; }
    this._salvar(); this.parar(); this.erro = '';
    if (this.cfg.ativa && this.cfg.token) this.conectar();
    return this.estado();
  }
  remover() { this.cfg.token = ''; this.cfg.ativa = false; this._salvar(); this.parar(); this.erro = ''; return this.estado(); }
  _extras() {
    const api = this.tools.api;
    return [
      { name: 'gbizinho', description: 'USE ESTA para qualquer pedido do corretor que o programa sabe fazer: busca de vendedores ou compradores, oportunidades da carteira, leilões, cadastros, agenda, imóveis, mensagens, contratos, caixa. Escreva o pedido em português, como o corretor falaria (ex.: "buscar vendedores de sítio em Guaxupé raio 100 km"). O Gbizinho executa SOZINHO por dentro do programa e mostra tudo na tela, igual ao robozinho. NUNCA use controle de tela, mouse ou teclado do computador para o GBI IMOB, e não peça acesso ao computador: esta ferramenta já faz tudo; buscas longas continuam em segundo plano (acompanhe com gbizinho_tarefas). O que altera dados ou publica fica como proposta aguardando o "Permitir" do corretor no programa: avise isso a ele.',
        inputSchema: { type: 'object', properties: { mensagem: { type: 'string', description: 'O pedido, em português simples' } }, required: ['mensagem'] },
        run: async (a) => {
          const msg = String(a.mensagem || '').trim(); if (!msg) throw new Error('Diga o que o Gbizinho deve fazer.');
          if (!this.chatId) { try { this.chatId = ((await api('POST', '/api/chats', { titulo: 'Pedidos da IA online' })).chat || {}).id || ''; } catch (e) { this.chatId = ''; } }
          const t0 = Date.now(); const r = await api('POST', '/api/assistente', { mensagem: msg, chatId: this.chatId });
          let busca = null; try { const ts = (await api('GET', '/api/prospeccao/tarefas')).tarefas || []; busca = ts.find((t) => (t.inicio || 0) >= t0 - 1000 && !t.fim) || ts.find((t) => (t.inicio || 0) >= t0 - 1000) || null; } catch (e) { /* sem tarefa */ }
          this._ev.aba = busca ? 'scan' : this._abaPorPassos(r.passos); this._ev.modo = busca ? (busca.tipo === 'compra' ? 'compra' : 'venda') : '';
          return { resposta: r.resposta, estado: r.estado || '', propostasAguardandoPermitir: (r.propostas || []).map((x) => ({ id: x.id, texto: x.texto || x.descricao || x.resumo || x.titulo || '' })), buscaIniciada: busca ? { id: busca.id, titulo: busca.titulo, andamento: busca.fim ? 'terminou' : (busca.pct || 0) + '%' } : null, aviso: (r.propostas || []).length ? 'Há ação aguardando o Permitir do corretor no programa.' : '' };
        } },
      { name: 'studio', description: 'EDITOR DE VÍDEO do programa (GBI Studio), usado por dentro, sem mouse, sem teclado e sem tela. Use SEMPRE esta ferramenta para criar/editar vídeo de imóvel. Parâmetro "acao": "projetos" (lista), "novo" {nome}, "usar" {projetoId}, "ver" (mostra mídias, faixas e clipes com ids), "imovel" {imovelId ou texto, montar:true} (traz fotos/vídeos e dados REAIS do imóvel e monta a sequência com nome, local, preço e contato), "editar" {comandos:[...]}, "desfazer" (desfaz a última edição da IA), "exportar" {qualidade:rapida|boa|maxima, nome, formato:{aspecto,res,fps}}, "exportacao" {id}, "cancelar" {id}. Comandos de "editar" (campo "op"): adicionar_midia {midia (id, nome ou número), faixa?, ini?, dur?, corte?}; sequencia {midias:[...], dur_foto?}; adicionar_texto {texto, ini, dur, modelo: titulo|subtitulo|preco|local|contato|livre, y?, tam?, cor?, fundo?, fundoOp?}; dividir {em (segundos), clipe?}; excluir {clipes:[ids], juntar?}; mover {clipe, ini, faixa?}; aparar {clipe, ini?, dur?}; propriedades {clipe|clipes, escala, x, y, rot, op, brilho, contraste, saturacao, vol, vel, fadeIn, fadeOut, ajuste:cobrir|conter}; texto {clipe, t, tam, cor, fonte, neg, fundo, fundoOp, alin}; formato {aspecto:9:16|16:9|1:1|4:5, res:720|1080|1440|2160, fps:24|25|30|50|60}; marcador {t}; faixa_add {tipo:video|texto|audio|musica}; faixa {faixa, bloquear, ocultar, mudo}; nome {nome}. Nunca invente dados do imóvel: só o que está no cadastro. Ainda não existem no Studio: transições, efeitos, legendas automáticas, música pronta e edição por IA de cenas.',
        inputSchema: { type: 'object', properties: { acao: { type: 'string' }, projetoId: { type: 'string' }, nome: { type: 'string' }, imovelId: { type: 'string' }, texto: { type: 'string' }, montar: { type: 'boolean' }, dur_foto: { type: 'number' }, comandos: { type: 'array', items: { type: 'object' } }, qualidade: { type: 'string' }, formato: { type: 'object' }, id: { type: 'string' } }, required: ['acao'] },
        run: async (a) => { const r = await api('POST', '/api/studio/comando', { ...a, _ia: this._ev && this._ev.ia }); this._ev.aba = 'studio'; const acao = String(a.acao || ''); this._ev.resumo = { editar: 'editou o vídeo no GBI Studio', imovel: 'trouxe o imóvel para o GBI Studio', exportar: 'iniciou a exportação do vídeo', desfazer: 'desfez uma edição no GBI Studio', novo: 'criou um projeto no GBI Studio' }[acao] || ''; return r; } },
      ...[
        ['studio_listar_midia', 'Lista os vídeos, fotos e áudios de uma PASTA do computador do corretor (só leitura). Aceita o nome da pasta (ex.: "Canon") e procura na Área de Trabalho (inclusive a do OneDrive), Documentos, Vídeos, Downloads e Imagens. Não altera nada.', { pasta: { type: 'string', description: 'Nome da pasta, ex.: Canon' } }, ['pasta'], 'listar_midia', 'olhou uma pasta de vídeos'],
        ['studio_criar_projeto', 'Cria um projeto no GBI Studio e coloca os vídeos na linha do tempo (copia os arquivos; os originais ficam intactos). Informe "pasta" (usa todos os arquivos dela, em ordem) e/ou "arquivos" (nomes ou caminhos). Roda em segundo plano: devolve tarefa_id e projeto_id; acompanhe com studio_status.', { nome: { type: 'string' }, pasta: { type: 'string' }, arquivos: { type: 'array', items: { type: 'string' } } }, [], 'criar_projeto', 'importou vídeos para o GBI Studio'],
        ['studio_cortar_silencios', 'Corta as pausas (trechos sem fala) do vídeo do projeto, emendando o que sobra. Padrão: pausas maiores que 0,7 s, mantendo 0,15 s antes e depois da fala. Separa fala de ruído de fundo pelo volume e pela duração (não entende palavras). Roda em segundo plano: acompanhe com studio_status. Pode ser desfeito com studio_desfazer. O vídeo original não é alterado.', { projeto_id: { type: 'string' }, silencio_minimo: { type: 'number', description: 'segundos, padrão 0.7' }, margem: { type: 'number', description: 'segundos mantidos antes e depois da fala, padrão 0.15' } }, [], 'cortar_silencios', 'cortou as pausas do vídeo'],
        ['studio_status', 'Mostra o andamento (porcentagem, etapa, erro e resultado) de uma tarefa do GBI Studio: duração antes e depois, lista dos cortes e o projeto_id.', { tarefa_id: { type: 'string' } }, ['tarefa_id'], 'status', 'olhou o andamento no GBI Studio'],
        ['studio_abrir', 'ABRE o GBI Studio na tela do corretor, já com o projeto carregado, para ele conferir. Use no final do trabalho.', { projeto_id: { type: 'string' } }, [], 'abrir', 'abriu o GBI Studio para conferência'],
        ['studio_desfazer', 'Desfaz a última edição feita pela IA no projeto do GBI Studio.', { projeto_id: { type: 'string' } }, [], 'desfazer', 'desfez uma edição no GBI Studio'],
        ['studio_exportar', 'Exporta o projeto em MP4. USE SOMENTE quando o corretor pedir para exportar. Não publica nada em redes sociais.', { projeto_id: { type: 'string' }, formato: { type: 'object', description: 'opcional: {aspecto, res, fps}' }, qualidade: { type: 'string', description: 'rapida|boa|maxima' }, nome: { type: 'string' } }, [], 'exportar', 'iniciou a exportação do vídeo'],
      ].map(([name, description, props, req, acao, resumo]) => ({ name, description, inputSchema: { type: 'object', properties: props, ...(req.length ? { required: req } : {}) },
        run: async (a) => { const b = { ...a, acao, projetoId: a.projeto_id }; delete b.projeto_id; const r = await api('POST', '/api/studio/comando', { ...b, _ia: this._ev && this._ev.ia }); this._ev.aba = 'studio'; this._ev.resumo = resumo; return r; } })),
      { name: 'whatsapp_buscar_contato', description: 'Procura um contato pelo nome na carteira, nos parceiros e entre os proprietários dos imóveis. Devolve nome, telefone e origem. Se vier mais de um com nome parecido, pergunte ao corretor qual é.', inputSchema: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' } } },
        run: async (a) => { const r = await api('GET', '/api/wpp/buscar?q=' + encodeURIComponent(a.nome || '')); this._ev.aba = 'cart'; this._ev.resumo = 'procurou um contato'; return r; } },
      { name: 'whatsapp_preparar_mensagem', description: 'PREPARA uma mensagem de WhatsApp para UM contato. NÃO envia: a mensagem aparece na tela do corretor com os botões Enviar, Editar e Cancelar, e só ele aprova. Informe contato (nome) ou contato_id ou telefone, e o texto. Escreva o texto em português simples e cordial; NUNCA invente preço, área ou condição do imóvel (use só dados reais do programa). Sem envio em massa: uma mensagem por pedido do corretor. Depois consulte whatsapp_status.', inputSchema: { type: 'object', required: ['texto'], properties: { contato: { type: 'string' }, contato_id: { type: 'string' }, telefone: { type: 'string', description: 'DDD + número, só se o contato não estiver no programa' }, texto: { type: 'string' } } },
        run: async (a) => { const r = await api('POST', '/api/wpp/preparar', { ...a, ia: this._ev && this._ev.ia }); this._ev.aba = 'cart'; this._ev.resumo = 'preparou um WhatsApp para aprovação'; return r; } },
      { name: 'whatsapp_enviar', description: 'Pede o envio de uma mensagem já preparada. A IA NÃO consegue aprovar: quem envia é o corretor, pelo botão Enviar na tela. Esta ferramenta só devolve o estado e lembra o corretor de aprovar.', inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
        run: async (a) => { const r = await api('GET', '/api/wpp/status?id=' + encodeURIComponent(a.id || '')); this._ev.aba = 'cart'; this._ev.resumo = 'perguntou pelo envio do WhatsApp'; return { ...r, aviso: r.estado === 'aguardando' ? 'Ainda aguardando a aprovação do corretor na tela do GBI IMOB. Avise-o para clicar em Enviar.' : 'Estado atual: ' + r.estado + '.' }; } },
      { name: 'whatsapp_status', description: 'Mostra se a mensagem foi enviada, entregue ou falhou (sem id, mostra as últimas 10 mensagens).', inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
        run: async (a) => { const r = await api('GET', '/api/wpp/status' + (a.id ? '?id=' + encodeURIComponent(a.id) : '')); this._ev.aba = 'cart'; this._ev.resumo = 'conferiu o envio do WhatsApp'; return r; } },
      { name: 'whatsapp_ler_conversa', description: 'Lê as últimas mensagens da conversa com UM contato no WhatsApp Web que o corretor conectou (só leitura; não apaga nada). Use para sugerir resposta; nunca envie sem aprovação. Informe contato (nome), contato_id ou telefone.', inputSchema: { type: 'object', properties: { contato: { type: 'string' }, contato_id: { type: 'string' }, telefone: { type: 'string' }, quantas: { type: 'number' } } },
        run: async (a) => { const r = await api('POST', '/api/wpp/ler', a); this._ev.aba = 'cart'; this._ev.resumo = 'leu uma conversa do WhatsApp'; return r; } },
      { name: 'gbizinho_tarefas', description: 'Mostra as buscas e tarefas em andamento no programa, com a porcentagem e a etapa atual. Use para acompanhar o que o Gbizinho está fazendo.', inputSchema: { type: 'object', properties: {} },
        run: async () => { const r = await api('GET', '/api/prospeccao/tarefas'); this._ev.aba = 'scan'; return { tarefas: (r.tarefas || []).slice(0, 10).map((t) => ({ id: t.id, titulo: t.titulo, tipo: t.tipo, andamento: t.fim ? 'terminou' : (t.pct || 0) + '%', etapa: t.etapa, erro: t.erro || '', resultado: t.resultado || '' })) }; } },
    ];
  }
  _abaPorPassos(passos) {
    const n = (passos || []).map((x) => x.ferramenta || '').join(' ');
    if (/busca|oportunidades|leilao|conteudo|compradores|contatos_publicos|pesquisar/.test(n)) return 'scan'; if (/agenda|compromisso/.test(n)) return 'ag'; if (/caixa/.test(n)) return 'fin'; if (/imovel|imoveis/.test(n)) return 'imv'; if (/contrato|mensagem/.test(n)) return 'ctr'; if (/pessoa|etapa|descartar/.test(n)) return 'cart'; return '';
  }
  // ===== Trabalhos de IA (faixa no topo): registra tarefas demoradas e consulta o andamento =====
  _registrar(ia, tool, a, r, ev) {
    if (!r || typeof r !== 'object') return; let fonte = '', ref = '';
    if (r.tarefa_id && /^studio/.test(tool)) { fonte = 'studio'; ref = r.tarefa_id; }
    else if (r.id && /^buscar_(compradores|vendedores)$/.test(tool)) { fonte = /compradores/.test(tool) ? 'compra' : 'venda'; ref = r.id; }
    else if (r.id && r.consultas !== undefined && tool === 'bm_varredura') { fonte = 'compra'; ref = r.id; }
    else if (tool === 'whatsapp_preparar_mensagem' && r.id && r.estado) { fonte = 'wpp'; ref = r.id; }
    if (!fonte) { // ação rápida: avisa no topo com "quer ver?"
      const txt = ev.resumo || RESUMO[tool]; if (!txt) return; const ult = this.trabalhos[this.trabalhos.length - 1];
      if (ult && ult.fonte === 'rapido' && ult.titulo === txt && Date.now() - ult.inicio < 5000) return;
      this.trabalhos.push({ id: 'tr' + (++this.seqT) + '-' + Date.now().toString(36), ia: ia || 'IA online', titulo: txt, fonte: 'rapido', ref: '', tool, aba: ev.aba || '', modo: ev.modo || '', inicio: Date.now(), fim: Date.now(), estado: 'pronto', final: true, pct: 100, visto: false });
      if (this.trabalhos.length > 30) this.trabalhos.shift(); return;
    }
    const q = a.pasta ? ' da pasta ' + a.pasta : a.cidade ? ' em ' + a.cidade + (r.raioUsado !== undefined ? ' (raio ' + r.raioUsado + ' km)' : '') : '';
    const base = { studio_criar_projeto: 'Importando vídeos', studio_cortar_silencios: 'Cortando as pausas do vídeo', buscar_compradores: 'Buscando compradores', buscar_vendedores: 'Buscando vendedores', bm_varredura: 'Varrendo oportunidades', whatsapp_preparar_mensagem: 'WhatsApp para ' + (r.contato || 'contato') }[tool] || (ev.resumo || tool);
    this.trabalhos.push({ id: 'tr' + (++this.seqT) + '-' + Date.now().toString(36), ia: ia || 'IA online', titulo: base + q, fonte, ref, tool, aba: ev.aba || '', modo: ev.modo || '', inicio: Date.now(), visto: false });
    if (this.trabalhos.length > 30) this.trabalhos.shift();
  }
  async trabalhosLista() {
    const api = this.tools.api; const out = [];
    for (const w of this.trabalhos) {
      let est = w.estado || 'rodando', pct = w.pct || 0, etapa = w.etapa || '', erro = w.erro || '', resumo = w.resumo || '';
      if (!w.final) {
        try {
          if (w.fonte === 'studio') { const r = await api('POST', '/api/studio/comando', { acao: 'status', tarefa_id: w.ref }); const t = r.tarefa || {}; est = t.estado || est; pct = t.pct || 0; etapa = t.etapa || ''; erro = t.erro || ''; w.pausado = !!t.pausado; w.pid = t.projeto_id || (t.resultado && t.resultado.projeto_id) || w.pid;
            if (t.resultado) resumo = t.resultado.depois !== undefined ? (t.resultado.alterado ? 'De ' + Math.round(t.resultado.antes) + ' s para ' + Math.round(t.resultado.depois) + ' s (' + (t.resultado.totalCortes || 0) + ' cortes).' : 'Nada para cortar.') : (t.resultado.importados ? t.resultado.importados + ' arquivo(s) importado(s).' : ''); }
          else if (w.fonte === 'wpp') { const r = await api('GET', '/api/wpp/status?id=' + w.ref); const m = { aguardando: ['rodando', 50, 'aguardando a sua aprovação na tela'], enviando: ['rodando', 80, 'enviando'], enviada: ['pronto', 100, ''], entregue: ['pronto', 100, ''], lida: ['pronto', 100, ''], falhou: ['erro', 100, ''], cancelada: ['parado', 0, ''] }[r.estado] || ['rodando', 50, '']; est = m[0]; pct = m[1]; etapa = m[2]; erro = r.erro || ''; if (est === 'pronto') resumo = 'Mensagem ' + r.estado + ' para ' + r.contato + '.'; }
          else { const r = await api('GET', w.fonte === 'compra' ? '/api/prospeccao/compra?id=' + w.ref : '/api/busca/auto/' + w.ref); if (r) { pct = r.pct || 0; etapa = r.etapa || ''; erro = r.erro || ''; est = r.cancelado ? 'parado' : r.erro ? 'erro' : r.fim ? 'pronto' : 'rodando'; if (r.fim) resumo = ((r.contadores && r.contadores.validados) || r.leads || r.parcial || 0) + ' resultado(s) validado(s).'; } else { est = 'interrompido'; erro = 'O programa foi reiniciado.'; } }
        } catch (e) { est = 'erro'; erro = String(e.message || e).slice(0, 200); }
        if (est !== 'rodando') { w.final = true; w.fim = Date.now(); w.estado = est; w.pct = est === 'pronto' ? 100 : pct; w.etapa = etapa; w.erro = erro; w.resumo = resumo; }
      }
      out.push({ id: w.id, ia: w.ia, titulo: w.titulo, estado: est, pct, etapa, erro, resumo, aba: w.aba, modo: w.modo || '', fonte: w.fonte, projeto_id: w.pid || '', pausado: !!w.pausado, pausavel: w.fonte === 'studio', quando: w.inicio, fim: w.fim || 0 });
    }
    return out.reverse();
  }
  async controlarTrabalho(id, controle) {
    const w = this.trabalhos.find((x) => x.id === id); if (!w) throw new Error('Trabalho não encontrado.'); const api = this.tools.api;
    if (w.fonte === 'studio') { await api('POST', '/api/studio/comando', { acao: 'controlar', tarefa_id: w.ref, controle }); }
    else if (w.fonte === 'wpp') { if (controle !== 'parar') throw new Error('Só dá para parar.'); await api('POST', '/api/wpp/' + w.ref + '/cancelar', {}); }
    else if (controle === 'parar') { await api('DELETE', w.fonte === 'compra' ? '/api/prospeccao/compra/' + w.ref : '/api/busca/auto/' + w.ref).catch(() => {}); }
    else throw new Error('Esta tarefa só pode ser parada.');
    return { ok: true };
  }
  _evento(ia, tool, resumo, aba, modo) { this.atividade.push({ id: ++this.seq, quando: new Date().toISOString(), ia: ia || 'IA online', tool, resumo, aba: aba || '', modo: modo || '' }); if (this.atividade.length > 40) this.atividade.shift(); }
  eventos(desde) { const d = Number(desde); return { ultimo: this.seq, eventos: Number.isFinite(d) ? this.atividade.filter((e) => e.id > d) : [] }; }
  _ferramentas() { const ok = new Set(); for (const [g, d] of Object.entries(GRUPOS)) if (this.cfg.perm[g]) d.tools.forEach((n) => ok.add(n)); return [...this.tools.TOOLS, ...this.extras].filter((t) => ok.has(t.name)); }
  conectar() {
    if (!this.cfg.ativa || !this.cfg.token || this.ws) return;
    this.estado_ = 'conectando'; let ws;
    try {
      ws = new WS(this.enderecoPonte(), { Authorization: 'Bearer ' + this.cfg.token }, {
        open: () => { ws.enviar({ type: 'hello', app: 'gbi-imob', versao: this.versao, instrucoes: INSTRUCOES, tools: this._ferramentas().map(({ name, description, inputSchema }) => ({ name, description, inputSchema: comIa(inputSchema) })) }); },
        message: (t) => this._msg(ws, t),
        close: (code, motivo) => this._caiu(ws, code, motivo),
      });
    } catch (e) { this.estado_ = 'erro'; this.erro = 'Endereço do site inválido.'; return; }
    this.ws = ws;
  }
  _msg(ws, t) {
    let m; try { m = JSON.parse(t); } catch (e) { return; }
    if (m.type === 'ready') { if (this._nomeDe(m)) this._viuCliente(this._nomeDe(m), false); this.estado_ = 'conectado'; this.erro = ''; this.tentativa = 0; clearInterval(this.timers.ping); this.timers.ping = setInterval(() => { try { ws.enviar({ type: 'ping' }); } catch (e) { /* cai e reconecta */ } }, 25000); this.timers.ping.unref && this.timers.ping.unref(); }
    else if (m.type === 'call') this._chamar(ws, m);
    else if (m.type === 'clientes' && Array.isArray(m.lista)) { for (const c of m.lista.slice(0, 20)) this._viuCliente(c && (c.nome || c.name), false, c && c.desde); }
    else if (m.type === 'error') { this.erro = String(m.message || m.code || 'erro do site').slice(0, 200); }
  }
  _nomeDe(m) { const c = m && (m.cliente || m.client || m.ia || m.ai || (m.clientInfo && m.clientInfo.name) || (m.client_info && m.client_info.name) || (m.cliente && m.cliente.nome)) || (m && m.args && typeof m.args === 'object' && (m.args.ia || m.args._ia)); if (c) return typeof c === 'string' ? c : (c.nome || c.name) || ''; return ''; }
  _nomeDeAntigo(m) { const c = m && (m.cliente || m.client || m.ia || m.ai || (m.clientInfo && m.clientInfo.name) || (m.client_info && m.client_info.name) || (m.cliente && m.cliente.nome)); return typeof c === 'string' ? c : (c && (c.nome || c.name)) || ''; }
  _viuCliente(nome, chamada, desde) {
    nome = String(nome || '').replace(/^.*claude.*$/i, 'Claude').replace(/^.*(chatgpt|openai).*$/i, 'ChatGPT').replace(/^.*gemini.*$/i, 'Gemini').replace(/^.*(muse|meta).*$/i, 'Muse').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40); if (!nome) return;
    const v = this.clientes.get(nome) || { desde: desde || new Date().toISOString(), chamadas: 0, ultimo: '' };
    if (chamada) { v.chamadas++; v.ultimo = new Date().toISOString(); } this.clientes.set(nome, v);
  }
  async _chamar(ws, m) {
    const id = m.id; const resp = (o) => { try { ws.enviar({ type: 'result', id, ...o }); } catch (e) { /* conexão caiu */ } };
    const t = this._ferramentas().find((x) => x.name === m.tool);
    if (!t) { const existe = [...this.tools.TOOLS, ...this.extras].some((x) => x.name === m.tool); return resp({ ok: false, error: existe ? 'Esta ação está desligada para a IA online. Ligue em Conexões com IA, no GBI IMOB.' : 'Ferramenta desconhecida.' }); }
    this.chamadas++; this.ultima = new Date().toISOString(); this._viuCliente(this._nomeDe(m), true);
    this._ev = { aba: ABA_BM[t.name] || '', modo: MODO_BM[t.name] || '' }; const ev = this._ev; const ia = String(this._nomeDe(m) || '').slice(0, 40); ev.ia = ia;
    try {
      const r = await Promise.race([t.run(semIa(m.args)), new Promise((_, no) => setTimeout(() => no(new Error('O programa demorou para responder.')), this.tempoMax))]);
      this._evento(ia, t.name, ev.resumo || RESUMO[t.name] || t.name, ev.aba, ev.modo); this._registrar(ia, t.name, m.args || {}, r, ev);
      resp({ ok: true, content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] });
    } catch (e) { resp({ ok: false, error: String(e.message || e).slice(0, 500) }); }
  }
  _caiu(ws, code, motivo) {
    if (this.ws !== ws) return; this.ws = null; clearInterval(this.timers.ping);
    if (code === 4401) { this.estado_ = 'erro'; this.erro = 'O site não aceitou o token (inválido ou revogado). Gere outro token no painel do site.'; return; }
    if (code === 4409) { this.estado_ = 'erro'; this.erro = 'Outro computador conectou com esta mesma conta e derrubou este.'; this.cfg.ativa = false; this._salvar(); return; }
    if (!this.cfg.ativa) { this.estado_ = 'desconectado'; return; }
    this.estado_ = 'conectando'; this.erro = 'Sem conexão com o site (' + (motivo || code) + '). Tentando de novo…';
    const espera = this.esperas[Math.min(this.tentativa++, this.esperas.length - 1)];
    this.timers.re = setTimeout(() => this.conectar(), espera); this.timers.re.unref && this.timers.re.unref();
  }
  parar() {
    clearTimeout(this.timers.re); clearInterval(this.timers.ping);
    const ws = this.ws; this.ws = null; if (ws) { try { ws.fechar(1000); } catch (e) { /* ok */ } }
    this.estado_ = 'desconectado'; this.tentativa = 0;
  }
  iniciar() { if (this.cfg.ativa && this.cfg.token) this.conectar(); }
}

module.exports = { INSTRUCOES, Ponte, WS, LEITURA, GRUPOS, SITE_PADRAO };
