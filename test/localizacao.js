'use strict';
// Pente fino de localização: o anúncio tem de ser mesmo da região pedida
const assert = require('assert'); const L = require('../core/logic'); const { ufDe, paginaGenerica, resolverLocal, foraDaRegiao } = require('../core/busca_auto');
const sp = L.findCity('São Paulo SP'); assert.ok(sp, 'São Paulo na base');
const corpoRuido = 'Menu Belo Horizonte Belo Horizonte Belo Horizonte Imóveis em Belo Horizonte MG outros anúncios ' + 'x '.repeat(50);
// 1) página de listagem do OLX não é anúncio
assert.ok(paginaGenerica({ titulo: '"fazenda 100 alqueires" - Terrenos, sítios e fazendas no Brasil - OLX', url: 'https://www.olx.com.br/imoveis/terrenos' }), 'listagem genérica');
assert.ok(paginaGenerica({ titulo: 'Fazendas à venda', url: 'https://www.olx.com.br/busca/fazenda' }), 'URL de busca');
assert.ok(!paginaGenerica({ titulo: 'Fazenda 100 Alqueires - Queluz - SP | Vida Nova Consultoria', url: 'https://vidanovaimob.com.br/imovel/123' }), 'anúncio de verdade passa');
// 2) estado vem do próprio anúncio
assert.strictEqual(ufDe('https://sp.olx.com.br/vale-do-paraiba/imoveis/x-123', 'Fazenda - OLX'), 'SP'); assert.strictEqual(ufDe('https://mg.olx.com.br/belo-horizonte/x', ''), 'MG'); assert.strictEqual(ufDe('https://site.com/x', 'Fazenda · Queluz · SP | Vida Nova'), 'SP'); assert.strictEqual(ufDe('https://site.com/x', 'Fazenda SE vende TO bem'), '', 'palavras soltas não viram estado');
// 3) o caso da foto: anúncio de Silveiras (SP) que citava Belo Horizonte no menu da página
const x1 = { titulo: 'Fazenda com 100 Alqueires à Venda em Silveiras no Vale do Paraíba - OLX', resumo: '', url: 'https://sp.olx.com.br/vale-do-paraiba-e-litoral/imoveis/fazenda-com-100-alqueires-a-venda-em-silveiras-1234' };
const l1 = resolverLocal(x1, corpoRuido, { cidade: 'Belo Horizonte MG' }); assert.ok(!/Belo Horizonte/.test(l1.cidade) && l1.uf === 'SP', 'não pega Belo Horizonte do menu: ' + JSON.stringify(l1));
// 4) anúncio que mora em BH, pedido em São Paulo: fora
const x2 = { titulo: 'Fazenda 100 alqueires - Belo Horizonte MG', resumo: '', url: 'https://mg.olx.com.br/belo-horizonte-e-regiao/imoveis/fazenda-9' }; const l2 = resolverLocal(x2, '', {}); assert.strictEqual(l2.cidade, 'Belo Horizonte MG'); assert.strictEqual(l2.conf, 'alta'); const r2 = foraDaRegiao(l2, sp, 0); assert.strictEqual(r2.fora, true); assert.ok(r2.km > 400, r2.km); assert.strictEqual(foraDaRegiao(l2, sp, 600).fora, false, 'com raio de 600 km entra');
// 5) anúncio de dentro da região
const x3 = { titulo: 'Chácara 20 alqueires em Guarulhos SP', resumo: '', url: 'https://sp.olx.com.br/grande-sao-paulo/imoveis/chacara-77' }; const l3 = resolverLocal(x3, corpoRuido, {}); assert.ok(/Guarulhos/.test(l3.cidade), JSON.stringify(l3)); assert.strictEqual(foraDaRegiao(l3, sp, 100).fora, false);
// 6) estado de outro lugar e cidade desconhecida: descarta; sem pista nenhuma: mantém, mas com "local não confirmado"
const l4 = { cidade: '', uf: 'MG', conf: 'estado' }; assert.strictEqual(foraDaRegiao(l4, sp, 0).fora, true, 'outro estado, sem cidade'); const l5 = { cidade: '', uf: '', conf: 'nenhuma' }; assert.strictEqual(foraDaRegiao(l5, sp, 0).fora, false);
// 7) cidade só tirada do texto (pouco confiável) longe: fica como dúvida, não some
const l6 = { cidade: 'Belo Horizonte MG', uf: 'MG', conf: 'baixa' }; assert.strictEqual(foraDaRegiao(l6, sp, 0).fora, 'duvida');
console.log('LOCALIZAÇÃO: TODOS OS TESTES PASSARAM');
