#!/usr/bin/env node
'use strict';
// Conector MCP (stdio) do Brito Imóveis. Sem dependências: só precisa do Node.js.
// A IA (ex.: Claude Desktop) chama estas ferramentas; elas falam com o programa aberto no computador.
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const dir = process.env.BRITO_DATA_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'brito-imoveis');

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
  { name: 'bm_parceiro', description: 'Cadastra um corretor como possível parceiro (ou parceiro).',
    inputSchema: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' }, contato: { type: 'string' }, cidade: { type: 'string' }, obs: { type: 'string' }, parceria: { type: 'string', enum: ['possivel', 'parceiro'] } } },
    run: (a) => api('POST', '/api/registros', { ...a, origem: 'carteira', categoria: 'parceiro' }) },
  { name: 'bm_descartar', description: 'Descarta (esconde) um interessado para ele não aparecer de novo. Use o id do registro (bm_listar).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, descartado: { type: 'boolean' } } },
    run: (a) => api('POST', '/api/descartar', a) },
  { name: 'bm_avisos', description: 'Mostra os avisos do programa (novas combinações, resultados das buscas automáticas).',
    inputSchema: { type: 'object', properties: {} },
    run: () => api('GET', '/api/avisos') },
  { name: 'bm_mensagem', description: 'Escreve uma mensagem de abordagem para um cliente/lead e devolve o link do WhatsApp já com o texto. NÃO envia: o corretor abre o link e aperta enviar.',
    inputSchema: { type: 'object', required: ['nome'], properties: { nome: { type: 'string' }, instrucao: { type: 'string', description: 'o que a mensagem deve dizer' } } },
    run: (a) => api('POST', '/api/mensagem', a) },
];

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
