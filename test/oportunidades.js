'use strict';
// Testes da inteligência comercial: cruzamento carteira × carteira, carteira × internet, nos dois sentidos, incremental.
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { start } = require('../core/server');
const dia = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('pt-BR'); const esp = (ms = 200) => new Promise((ok) => setTimeout(ok, ms));
(async () => {
  const s = await start({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gbi-op-')), port: 48710, fetchImpl: async () => { throw new Error('sem internet'); } });
  const call = async (m, p, b) => { const r = await fetch('http://127.0.0.1:' + s.port + p, { method: m, headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const OP = s.act.oport; const PR = s.act.prospeccao; const ops = (f) => OP.listar(f || {});
  const avisos = () => s.store.data.avisos.map((a) => a.texto);
  // base: um comprador de fazenda (150 a 250 ha) na carteira
  const comp = (await call('POST', '/api/registros', { nome: 'Carlos Comprador', tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaranésia MG', areaMin: 31, areaMax: 52, contato: '35 99999-1111', obs: 'quer fazenda para criação de gado' })).j.registro; await esp();
  assert.strictEqual(ops().length, 0, 'sem imóvel ainda, sem oportunidade');

  // TESTE 1: cadastrar uma fazenda → acha comprador compatível da carteira
  const faz = (await call('POST', '/api/imoveis', { tipo: 'fazenda', titulo: 'Fazenda 200 hectares', cidade: 'Guaxupé MG', area: 200, areaUnidade: 'hectare', preco: 5e6, proprietario: { nome: 'Zé Vendedor', telefone: '35 98888-0000' } })).j.imovel; await esp();
  let o1 = ops().filter((o) => o.imovel.id === faz.id && o.comprador.id === comp.id); assert.strictEqual(o1.length, 1, '1) comprador existente aparece para a fazenda nova'); assert.strictEqual(o1[0].tipo, 'carteira'); assert.ok(['Alto', 'Muito alto'].includes(o1[0].grau), o1[0].grau + o1[0].pontos); assert.ok(o1[0].motivos.some((m) => /faixa/.test(m)), 'motivo explica a faixa de área: ' + o1[0].motivos);
  assert.ok(avisos().some((a) => /comprador na sua carteira que pode ter interesse neste imóvel/.test(a)), '14) notificação: ' + avisos()[0]); assert.strictEqual(o1[0].vendedor.nome, 'Zé Vendedor'); assert.ok(o1[0].identificadaEm && o1[0].comprador.status && o1[0].imovel.situacao);
  const n1 = ops().length; await call('POST', '/api/imoveis', { ...faz, id: faz.id }); await esp(); assert.strictEqual(ops().length, n1, 'reprocessar não duplica oportunidade nem aviso'); assert.strictEqual(avisos().filter((a) => /neste imóvel/.test(a)).length, 1);

  // TESTE 2: cadastrar comprador → acha imóvel já cadastrado (comprador → imóvel)
  const c2 = (await call('POST', '/api/registros', { nome: 'Maria Fazendeira', tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaxupé MG', areaMin: 40, areaMax: 45 })).j.registro; await esp();
  assert.ok(ops().some((o) => o.comprador.id === c2.id && o.imovel.id === faz.id), '2) novo comprador encontra imóvel já cadastrado'); assert.ok(avisos().some((a) => /imóvel já cadastrado corresponde ao que um cliente está procurando/.test(a)));
  const c2b = (await call('POST', '/api/registros', { nome: 'Pedro Apto', tipo: 'quer_comprar', imovel: 'apartamento', cidade: 'Guaxupé MG' })).j.registro; await esp(); assert.ok(!ops().some((o) => o.comprador.id === c2b.id), 'tipo diferente não combina');

  // TESTE 3: cadastrar vendedor com imóvel → oportunidade comprador × vendedor (e vários imóveis analisados separadamente)
  const v3 = (await call('POST', '/api/registros', { nome: 'Vendedor Sítio', tipo: 'quer_vender', imovel: 'fazenda', cidade: 'Guaranésia MG', areaMin: 38, areaMax: 38, preco: 4e6 })).j.registro; await esp();
  const dv = ops().filter((o) => o.imovel.id === v3.id); assert.ok(dv.length >= 2 && dv.every((o) => o.imovel.kind === 'vendedor' && o.vendedor.nome === 'Vendedor Sítio'), '3) vendedor novo gera oportunidades: ' + dv.length); assert.ok(avisos().some((a) => /comprador e um vendedor da sua carteira/.test(a)));
  const iv2 = (await call('POST', '/api/imoveis', { tipo: 'apartamento', titulo: 'Apto centro', cidade: 'Guaxupé MG', area: 80, preco: 3e5, proprietario: { nome: 'Zé Vendedor' } })).j.imovel; await esp(); assert.ok(ops().some((o) => o.imovel.id === iv2.id && o.comprador.id === c2b.id), '3) segundo imóvel do mesmo vendedor é analisado à parte'); assert.ok(!ops().some((o) => o.imovel.id === iv2.id && o.comprador.id === comp.id));

  // TESTE 4: atualizar preferências do comprador → novas combinações
  const mud = (await call('POST', '/api/registros', { id: c2b.id, nome: 'Pedro Apto', tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaxupé MG', areaMin: 40, areaMax: 42 })).j.registro; await esp(); assert.ok(ops().some((o) => o.comprador.id === mud.id && o.imovel.id === faz.id), '4) preferência nova gera combinação'); assert.ok(!ops().some((o) => o.comprador.id === mud.id && o.imovel.id === iv2.id), 'a antiga (apartamento) deixa de valer');

  // TESTE 5: comprador encontrado na internet → corresponde a imóvel da carteira (misto) + relação com cliente existente
  const col = PR.importarComentarios({ texto: 'Lead Externo | ' + dia(2) + ' | Quero comprar uma fazenda de 200 hectares em Guaxupé MG, qual o valor?', link: 'https://www.facebook.com/x/posts/5', publicacao: 'fazenda MG' }); await esp();
  const lx = PR.listarLeads({ q: 'Lead Externo' })[0]; const o5 = ops().filter((o) => o.comprador.id === lx.id); assert.ok(o5.length >= 1 && o5.every((o) => o.tipo === 'mista') && o5.some((o) => o.imovel.id === faz.id), '5) comprador da internet × imóvel da carteira: ' + JSON.stringify(o5.map((o) => o.tipo))); assert.ok(avisos().some((a) => /pesquisa externa encontrou um possível comprador para um imóvel já cadastrado/i.test(a)));
  // identidade: mesmo telefone = relaciona; mesmo nome = só sugere duplicidade
  PR.importarComentarios({ texto: 'Qualquer Nome | ' + dia(1) + ' | Quero comprar fazenda, me chama no zap 35 99999-1111', link: 'https://www.facebook.com/x/posts/6' }); await esp(); const ph = PR.listarLeads({ q: 'Qualquer Nome' })[0]; assert.strictEqual(ph.carteiraId, comp.id, '7) mesmo telefone relaciona ao cliente existente'); assert.ok(!ops().some((o) => o.comprador.id === ph.id), 'não conta duas vezes a mesma pessoa');
  PR.importarComentarios({ texto: 'Maria Fazendeira | ' + dia(1) + ' | Tenho interesse em comprar fazenda', link: 'https://www.facebook.com/x/posts/7' }); await esp(); const mf = PR.listarLeads({ q: 'Maria Fazendeira' })[0]; assert.ok(mf.possivelDuplicidade && mf.possivelDuplicidade.id === c2.id && !mf.carteiraId, '7) só o nome: mostra possível duplicidade para conferir, não funde');
  const sv = (await call('POST', '/api/prospeccao/leads/' + mf.id + '/carteira', {})).j; assert.ok(sv.possivelDuplicidade && /Confira/.test(sv.aviso), 'não cria cadastro duplicado sem conferência'); const nRec = s.store.records.length;
  const sv2 = (await call('POST', '/api/prospeccao/leads/' + lx.id + '/carteira', {})).j; assert.ok(sv2.registro && sv2.registro.tipo === 'quer_comprar' && sv2.registro.areaMin != null && /Link: https:\/\/www.facebook/.test(sv2.registro.obs), '8) salvar na carteira sem digitar de novo'); assert.strictEqual(s.store.records.length, nRec + 1); assert.strictEqual((await call('POST', '/api/prospeccao/leads/' + lx.id + '/carteira', {})).j.jaExistia, true, 'segunda vez não cria outro'); await esp();
  assert.strictEqual(ops().filter((o) => o.comprador.id === lx.id).length, 0, 'depois de virar cliente, a oportunidade passa a ser do cadastro (sem repetir)');

  // TESTE 6: imóvel encontrado na internet → compradores da carteira
  const nAv = avisos().length; PR.guardarVenda([{ url: 'https://olx.com.br/fazenda-ext', titulo: 'Fazenda 210 hectares Minas', tipoImovel: 'fazenda', preco: 6e6, cidadeAn: 'Guaranésia MG', perfil: 'particular', fonte: 'OLX', rascunho: {} }], {}); await esp();
  const ext = ops().filter((o) => /ex:/.test(o.imovel.key)); assert.ok(ext.length >= 1 && ext.some((o) => o.comprador.id === comp.id) && ext.every((o) => o.tipo === 'mista' || o.tipo === 'internet'), '6) anúncio da internet encontra compradores da carteira'); assert.ok(avisos().length > nAv);
  // anúncio que já está na carteira não vira oportunidade duplicada
  PR.guardarVenda([{ url: 'https://olx.com.br/dup', titulo: 'Fazenda 200 hectares Guaxupé', tipoImovel: 'fazenda', preco: 5e6, cidadeAn: 'Guaxupé MG', perfil: 'particular', fonte: 'OLX', telefone: '35988880000', rascunho: {} }], {}); await esp(); const dup = PR.d.vendaResultados.find((x) => x.url.includes('/dup')); assert.strictEqual(dup.naCarteira, true, '10) anúncio já cadastrado é relacionado, não duplicado'); assert.ok(!ops().some((o) => o.imovel.key === 'ex:' + dup.id));

  // TESTE 8: vendido → deixa de aparecer como oportunidade disponível
  assert.ok(ops().some((o) => o.imovel.id === faz.id)); await call('POST', '/api/imoveis/' + faz.id + '/status', { status: 'vendido' }).catch(() => {}); s.act.imv ? 0 : 0; const im = (await call('GET', '/api/imoveis')).j.imoveis.find((x) => x.id === faz.id); if (im.status !== 'vendido') { const r = await fetch('http://127.0.0.1:' + s.port + '/api/imoveis/' + faz.id, { method: 'POST', headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: JSON.stringify({ ...im, status: 'vendido' }) }); assert.ok(r.ok); } await esp();
  assert.ok(!ops().some((o) => o.imovel.id === faz.id), '8) imóvel vendido sai das oportunidades'); const enc = s.store.data.oportunidades.find((o) => o.imovel.id === faz.id); assert.ok(enc && !enc.ativa && /indisponível \(vendido\)/.test(enc.motivoInativo), 'fica no histórico como encerrada: ' + (enc && enc.motivoInativo));
  // comprador que desistiu
  await call('POST', '/api/registros', { id: comp.id, nome: comp.nome, tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaranésia MG', areaMin: 31, areaMax: 52, etapa: 'perdido' }); await esp(); assert.ok(!ops().some((o) => o.comprador.id === comp.id), 'comprador que não procura mais sai');
  await call('POST', '/api/imoveis/' + faz.id, { ...im, status: 'anunciado' }); const r2 = await fetch('http://127.0.0.1:' + s.port + '/api/imoveis', { method: 'POST', headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: JSON.stringify({ ...im, status: 'anunciado' }) }); assert.ok(r2.ok); await esp(); assert.ok(ops().some((o) => o.imovel.id === faz.id), 'voltou a ficar disponível: oportunidade reativa');

  // marcar, filtros, API, incremental
  const alvo = ops()[0]; assert.strictEqual((await call('POST', '/api/oportunidades/' + alvo.id, { status: 'acompanhada' })).j.oportunidade.status, 'acompanhada'); assert.ok((await call('GET', '/api/oportunidades?tipo=mista')).j.oportunidades.every((o) => o.tipo === 'mista')); assert.ok((await call('GET', '/api/oportunidades')).j.resumo.total >= 3);
  const t0 = Date.now(); const v = OP.verificar([{ tipo: 'oferta', key: 'im:' + faz.id }]); assert.ok(v.analisados <= OP.demandas().length, 'incremental: só compara o registro afetado com os demais'); assert.ok(Date.now() - t0 < 1500);
  // 9: tarefas seguem rodando
  const tb = (await call('POST', '/api/prospeccao/compra', { imovel: 'fazenda', cidade: 'Guaranésia MG', nivel: 'rapida' })).j; await call('POST', '/api/registros', { nome: 'Outro Comprador', tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaxupé MG' }); await esp(); let e; for (let i = 0; i < 100 && !(e && e.fim); i++) { e = (await call('GET', '/api/prospeccao/compra/' + tb.id)).j; await esp(50); } assert.ok(e.fim && !e.cancelado, '9) cruzamento não interrompe tarefa em andamento'); assert.ok(e.contadores && e.contadores.encontrados >= 0 && 'analisados' in e.contadores && 'validados' in e.contadores && Array.isArray(e.etapas), 'contadores reais');
  // gbizinho
  const orr = await s.act.ferramentas.oportunidades_da_carteira.run({ limite: 3 }); assert.ok(orr.resumo.total >= 1 && orr.oportunidades[0].motivos && orr.oportunidades[0].origem);
  // padronização dos nomes e do progresso na tela
  const ui = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf8'); assert.ok(/Busca de vendedores/.test(ui) && /Busca de compradores/.test(ui) && !/Busca de venda"/.test(ui.replace(/Busca de vendedores/g, '')) , 'nomes padronizados');
  console.log('OPORTUNIDADES: TODOS OS TESTES PASSARAM'); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
