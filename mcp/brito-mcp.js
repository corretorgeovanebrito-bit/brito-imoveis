#!/usr/bin/env node
'use strict';
// Conector MCP (stdio) do Brito Imóveis. Sem dependências: só precisa do Node.js.
// A IA (ex.: Claude Desktop) chama estas ferramentas; elas falam com o programa aberto no computador.
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

let dir = process.env.BRITO_DATA_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'brito-imoveis');

function conexao() {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'conexao.json'), 'utf8')); }
  catch (e) { throw new Error('O programa Brito Imóveis não está aberto. Abra o programa e tente de novo.'); }
}

function api(method, p, body) {
  const c = conexao();
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: '127.0.0.1', port: c.porta, path: p, method, headers: {
      'x-bm-token': c.token, 'content-type': 'application/json', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let d = '';
      res.on('data', (x) => (d += x));
      res.on('end', () => {
        let j = {}; try { j = JSON.parse(d); } catch (e) {}
        if (res.statusCode >= 400) reject(new Error(j.erro || 'erro ' + res.statusCode)); else resolve(j);
      });
    });
    req.on('error', () => reject(new Error('O programa Brito Imóveis não está aberto. Abra o programa e tente de novo.')));
    req.setTimeout(240000, () => req.destroy());
    if (data) req.write(data);
    req.end();
  });
}

const qs = (o) => '?' + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''))).toString();
const TIPO = { type: 'string', enum: ['quer_comprar', 'quer_vender', 'quer_alugar', 'oferece_aluguel', 'quer_avaliar'] };
const IMOVEL = { type: 'string', enum: ['qualquer', 'sitio', 'fazenda', 'chacara', 'casa', 'apartamento', 'terreno', 'comercial'] };

const TOOLS = [
  { name: 'bm_listar', description: 'Lista clientes da carteira, interessados da busca e parceiros (corretores), com nota (Quente/Bom/Morno/Incerto). Filtros opcionais.',
    inputSchema: { type: 'object', properties: { categoria: { type: 'string', enum: ['interessado', 'carteira', 'parceiro'] }, comTelefone: { type: 'string', enum: ['1'], description: 'só quem tem telefone' }, origem: { type: 'string', enum: ['carteira', 'varredura'] }, tipo: TIPO, etapa: { type: 'string' }, faixa: { type: 'string', enum: ['Quente', 'Bom', 'Morno', 'Incerto'] }, q: { type: 'string', description: 'texto: nome, cidade...' } } },
    run: (a) => api('GET', '/api/registros' + qs(a)) },
  { name: 'bm_cadastrar', description: 'Cadastra um cliente ou imóvel na carteira (quer comprar, vender, alugar ou oferece aluguel). Áreas em alqueires, preço em reais.',
    inputSchema: { type: 'object', required: ['nome', 'tipo'], properties: { nome: { type: 'string' }, tipo: TIPO, contato: { type: 'string' }, imovel: IMOVEL, cidade: { type: 'string', description: 'cidade e UF, ex.: Guaxupé MG' }, areaMin: { type: 'number' }, areaMax: { type: 'number' }, preco: { type: 'number' }, obs: { type: 'string' } } },
    run: (a) => api('POST', '/api/registros', { ...a, origem: 'carteira' }) },
  { name: 'bm_mudar_etapa', description: 'Muda a etapa do funil de um cliente/lead: novo, contatado, visita, proposta, fechado, perdido.',
    inputSchema: { type: 'object', required: ['nome', 'etapa'], properties: { nome: { type: 'string' }, etapa: { type: 'string', enum: ['novo', 'contatado', 'visita', 'proposta', 'fechado', 'perdido'] } } },
    run: (a) => api('POST', '/api/etapa', a) },
  { name: 'bm_cruzamentos', description: 'Cruza quem quer comprar x quem quer vender (e inquilino x proprietário) por tipo, área, preço e raio em km a partir de uma cidade-base.',
    inputSchema: { type: 'object', properties: { base: { type: 'string', description: 'ex.: Guaranésia MG' }, raio: { type: 'number', description: 'km, padrão 200' }, dias: { type: 'number', description: 'idade máxima dos leads, padrão 180' } } },
    run: (a) => api('GET', '/api/cruzamentos' + qs(a)) },
  { name: 'bm_varredura', description: 'Roda a varredura por IA em publicações públicas (Facebook, Instagram, TikTok, LinkedIn, YouTube, portais) e salva os leads. Gasta créditos da API; pode levar minutos.',
    inputSchema: { type: 'object', required: ['tipo', 'regiao'], properties: { tipo: TIPO, imovel: IMOVEL, regiao: { type: 'string' }, extra: { type: 'string' }, raio: { type: 'number', description: 'km: busca também nas cidades próximas' }, evitar: { type: 'string', description: 'palavras a ignorar' }, parceiros: { type: 'boolean', description: 'incluir corretores que procuram imóvel para cliente' }, exigirTelefone: { type: 'boolean' }, redes: { type: 'array', items: { type: 'string', enum: ['facebook', 'instagram', 'tiktok', 'linkedin', 'youtube', 'portais'] } }, langs: { type: 'array', items: { type: 'string', enum: ['pt', 'en', 'es'] } } } },
    run: (a) => api('POST', '/api/varredura', a) },
  { name: 'buscar_compradores', description: 'ABRE a aba "Busca de compradores" e pesquisa QUEM QUER COMPRAR (pessoas procurando imóvel) na internet. NÃO traz anúncios de venda: para isso use buscar_vendedores. O raio é OBRIGATÓRIO e é respeitado exatamente (km; 0 = sem limite). Roda em segundo plano: devolve id e raioUsado; leia com bm_busca_resultados. Só pesquisa conteúdo público; não contata ninguém.',
    inputSchema: { type: 'object', required: ['imovel', 'cidade', 'raio'], properties: { imovel: { type: 'string', description: 'sitio, fazenda, casa, terreno…' }, cidade: { type: 'string', description: 'ex.: Guaxupé MG' }, estado: { type: 'string' }, raio: { type: 'number', description: 'km, exatamente o que o corretor pediu' }, preco: { type: 'number' }, area: { type: 'number', description: 'hectares' }, extra: { type: 'string' } } },
    run: (a) => api('POST', '/api/prospeccao/compra', a) },
  { name: 'buscar_vendedores', description: 'ABRE a aba "Busca de vendedores" e pesquisa QUEM ESTÁ VENDENDO / imóveis À VENDA na internet (anúncios). NÃO serve para achar quem quer comprar: para isso use buscar_compradores. O raio é OBRIGATÓRIO e respeitado exatamente (km; 0 = sem limite). Devolve id e raioUsado; leia com bm_busca_resultados (modo "vendedores").',
    inputSchema: { type: 'object', required: ['imovel', 'cidade', 'raio'], properties: { imovel: { type: 'string' }, cidade: { type: 'string' }, raio: { type: 'number', description: 'km, exatamente o que o corretor pediu' }, preco: { type: 'number', description: 'preço máximo' }, area: { type: 'number', description: 'hectares' }, extra: { type: 'string' } } },
    run: (a) => api('POST', '/api/busca/auto', { ...a, tipo: 'quer_vender', alvo: 'imoveis' }) },
  { name: 'buscar_combinacoes', description: 'ABRE a aba "Combinações" e cruza QUEM QUER COMPRAR (compradores achados e carteira) com QUEM ESTÁ VENDENDO (imóveis), por tipo, tamanho, preço e distância. Só cruza o que já existe: se não houver pares, diz que não há. Não inicia buscas novas.',
    inputSchema: { type: 'object', properties: { raio: { type: 'number', description: 'km máximos entre comprador e imóvel (0 = sem limite)' }, temperatura: { type: 'array', items: { type: 'string' }, description: 'muito_quente, quente, morno, frio' } } },
    run: (a) => api('POST', '/api/prospeccao/combinar', { raio: Number(a.raio) || 0, temp: Array.isArray(a.temperatura) && a.temperatura.length ? a.temperatura : undefined }) },
  { name: 'bm_busca_resultados', description: 'LÊ os resultados de uma busca: modo "compradores" (potenciais compradores, com temperatura e contato público) ou "vendedores" (imóveis/anúncios achados). Informe o id devolvido ao iniciar (sem id, usa a última). Mostra andamento, avisos e a lista. Esta é a ferramenta certa para ver resultados de buscas; bm_listar só mostra a carteira.',
    inputSchema: { type: 'object', required: ['modo'], properties: { modo: { type: 'string', enum: ['compradores', 'vendedores'] }, id: { type: 'string' }, temperatura: { type: 'string', description: 'quente|morno|frio (compradores)' } } },
    run: async (a) => {
      if (a.modo === 'vendedores') { if (!a.id) throw new Error('Informe o id devolvido por buscar_vendedores.'); return api('GET', '/api/busca/auto/' + encodeURIComponent(a.id)); }
      const e = await api('GET', '/api/prospeccao/compra' + (a.id ? '?id=' + encodeURIComponent(a.id) : '')).catch(() => null); const l = await api('GET', '/api/prospeccao/leads' + (a.temperatura ? '?temp=' + encodeURIComponent(a.temperatura) : ''));
      return { andamento: e ? { id: e.id, pct: e.pct, etapa: e.etapa, terminou: !!e.fim, erro: e.erro || '', avisos: e.avisos, contadores: e.contadores } : null, total: l.total, porTemperatura: l.porTemp, leads: (l.leads || []).slice(0, 40) };
    } },
  { name: 'bm_parceiro', description: 'Cadastra um corretor como possível parceiro (ou parceiro).',
    inputSchema: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' }, contato: { type: 'string' }, cidade: { type: 'string' }, obs: { type: 'string' }, parceria: { type: 'string', enum: ['possivel', 'parceiro'] } } },
    run: (a) => api('POST', '/api/registros', { ...a, origem: 'carteira', categoria: 'parceiro' }) },
  { name: 'bm_descartar', description: 'Descarta (esconde) um interessado para ele não aparecer de novo. Use o id do registro (bm_listar).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, descartado: { type: 'boolean' } } },
    run: (a) => api('POST', '/api/descartar', a) },
  { name: 'bm_avisos', description: 'Mostra os avisos do programa (novas combinações, resultados das buscas automáticas).',
    inputSchema: { type: 'object', properties: {} },
    run: () => api('GET', '/api/avisos') },
  { name: 'bm_agenda', description: 'Lista os compromissos da agenda (visitas, assinaturas, reuniões), do mais próximo ao mais distante.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => { const r = await api('GET', '/api/agenda'); return r.eventos.filter((e) => !e.feito).map((e) => ({ id: e.id, titulo: e.titulo, tipo: e.tipo, quando: e.quando, local: e.local, contato: e.contatoNome, avisosMinAntes: e.lembretes })); } },
  { name: 'bm_agenda_criar', description: 'Cria um compromisso na agenda do corretor. Os avisos (24 h e 1 h antes por padrão) são programados sozinhos e aparecem no computador. quando: ISO 8601 com fuso, ex.: 2026-12-18T09:00:00-03:00.',
    inputSchema: { type: 'object', required: ['titulo', 'quando'], properties: { titulo: { type: 'string' }, tipo: { type: 'string', description: 'visita, assinatura, reuniao, avaliacao ou outro' }, quando: { type: 'string' }, local: { type: 'string' }, contatoNome: { type: 'string' }, contatoTelefone: { type: 'string' }, obs: { type: 'string' }, lembretes: { type: 'array', items: { type: 'number' }, description: 'minutos antes do evento; opcional' } } },
    run: (a) => api('POST', '/api/agenda', a) },
  { name: 'bm_divulgar', description: 'Divulga um imóvel captado: cria a descrição (se faltar), escreve as legendas de Facebook, Instagram, TikTok, Kwai e YouTube e, se publicarFacebook=true (use SÓ se o corretor pediu para publicar), publica na página do Facebook com as fotos. Use o id de bm_imoveis.',
    inputSchema: { type: 'object', required: ['imovelId'], properties: { imovelId: { type: 'string' }, publicarFacebook: { type: 'boolean' } } },
    run: (a) => api('POST', '/api/divulgar', a) },
  { name: 'bm_imoveis', description: 'Lista os imóveis captados (que os proprietários passaram para a imobiliária vender), com tipo, valor, comissão e status.',
    inputSchema: { type: 'object', properties: { tipo: { type: 'string' } } },
    run: async (a) => { const r = await api('GET', '/api/imoveis'); return r.imoveis.filter((i) => !a.tipo || i.tipo === a.tipo).map((i) => ({ id: i.id, titulo: i.titulo, tipo: i.tipo, cidade: i.cidade, preco: i.preco, status: i.status, comissao: i.comissaoCalc, parceiro: i.parceiro.tem ? i.parceiro.nome : '', fotos: i.fotos.length })); } },
  { name: 'bm_imovel_cadastrar', description: 'Cadastra um imóvel captado. tipo: casa|apartamento|terreno|sitio|chacara|fazenda|comercial. Se houver corretor parceiro, parceiro.tem=true (comissão dividida, 50% por padrão).',
    inputSchema: { type: 'object', required: ['tipo'], properties: { titulo: { type: 'string' }, tipo: { type: 'string' }, cidade: { type: 'string' }, endereco: { type: 'string' }, area: { type: 'number' }, areaUnidade: { type: 'string', description: 'm2, alqueire ou hectare' }, preco: { type: 'number' }, comissaoPct: { type: 'number' }, descricao: { type: 'string' }, proprietario: { type: 'object', properties: { nome: { type: 'string' }, telefone: { type: 'string' } } }, parceiro: { type: 'object', properties: { tem: { type: 'boolean' }, nome: { type: 'string' }, telefone: { type: 'string' }, creci: { type: 'string' }, divisaoPct: { type: 'number' } } } } },
    run: (a) => api('POST', '/api/imoveis', a) },
  { name: 'bm_contrato', description: 'Monta um contrato (modelos: autorizacao, exclusividade, compra_venda, locacao_res, locacao_nres, avaliacao) com os dados da empresa já preenchidos. Receba os dados em texto livre; devolve o texto, os campos que ainda faltam e, se houver telefone, o link do WhatsApp. NÃO envia nada.',
    inputSchema: { type: 'object', required: ['modelo', 'texto'], properties: { modelo: { type: 'string' }, texto: { type: 'string', description: 'dados do cliente e do imóvel, em linguagem normal' }, telefoneChave: { type: 'string', description: 'campo do telefone do cliente, ex.: inq_telefone, comp_telefone, prop_telefone' } } },
    run: async (a) => { const ia = await api('POST', '/api/contratos/ia', { modelo: a.modelo, texto: a.texto }); const r = await api('POST', '/api/contratos/gerar', { modelo: a.modelo, dados: ia.dados, telefoneChave: a.telefoneChave }); return { titulo: r.titulo, preenchido: ia.dados, faltando: r.faltando.map((f) => f.rotulo), whatsapp: r.whatsapp, mensagem: r.mensagem, texto: r.texto }; } },
  { name: 'bm_mensagem', description: 'Escreve uma mensagem de abordagem para um cliente/lead e devolve o link do WhatsApp já com o texto. NÃO envia: o corretor abre o link e aperta enviar.',
    inputSchema: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' }, instrucao: { type: 'string', description: 'o que a mensagem deve dizer' } } },
    run: (a) => api('POST', '/api/mensagem', a) },
  { name: 'bm_caixa_lancar', description: 'Lança uma entrada ou saída no fluxo de caixa (Finanças). Use quando o corretor disser quanto recebeu ou gastou. A data e a hora vêm do relógio do computador se você não informar.',
    inputSchema: { type: 'object', required: ['tipo', 'valor'], properties: { tipo: { type: 'string', enum: ['entrada', 'saida'] }, valor: { type: 'number', description: 'em reais' }, data: { type: 'string', description: 'AAAA-MM-DD' }, categoria: { type: 'string', description: 'entrada: comissao, aluguel_recebido, salario, outros. saída: moradia, alimentacao, transporte, saude, educacao, lazer, anuncios, combustivel, taxas_creci, contador, impostos, outros' }, descricao: { type: 'string' }, conta: { type: 'string', enum: ['empresa', 'pessoal'] } } },
    run: (a) => api('POST', '/api/financas/lancamento', a) },
  { name: 'bm_caixa_fluxo', description: 'Relatório do fluxo de caixa de um período: saldo inicial, entrou, saiu, saldo final, dia a dia e por categoria.',
    inputSchema: { type: 'object', properties: { de: { type: 'string', description: 'AAAA-MM-DD' }, ate: { type: 'string', description: 'AAAA-MM-DD' }, conta: { type: 'string', enum: ['todas', 'empresa', 'pessoal'] } } },
    run: (a) => api('GET', '/api/financas/fluxo' + qs(a)) },
];

if (require.main === module) {
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');

async function handle(msg) {
  const { id, method, params } = msg;
  const isNote = id === undefined || id === null;
  try {
    if (method === 'initialize') {
      return send({ jsonrpc: '2.0', id, result: { protocolVersion: (params && params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'brito-imoveis', version: '0.1.0' } } });
    }
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
    }
    if (method === 'tools/call') {
      const t = TOOLS.find((x) => x.name === params.name);
      if (!t) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'ferramenta desconhecida' } });
      try {
        const r = await t.run(params.arguments || {});
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] } });
      } catch (e) {
        return send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: e.message }] } });
      }
    }
    if (!isNote) send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'método não suportado' } });
  } catch (e) {
    if (!isNote) send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line) { try { handle(JSON.parse(line)); } catch (e) { /* ignora linha inválida */ } }
  }
});

}
module.exports = { TOOLS, api, setDir: (d) => { dir = d; } };
