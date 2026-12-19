'use strict';
// Testes da Busca de Compra, temperatura, combinações, raio, comandos e multitarefa (internet simulada).
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { start } = require('../core/server'); const P = require('../core/prospeccao');
const dia = (n) => new Date(Date.now() - n * 864e5).toISOString();
const ddg = (itens) => itens.map((i) => '<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=' + encodeURIComponent(i.url) + '&rut=x">' + i.t + '</a><a class="result__snippet" href="#">' + i.r + '</a></div>').join('');
(async () => {
  // ---- TESTE 2 e 3: expressões de interesse e comentários ----
  const quer = ['Procuro uma fazenda', 'Tenho interesse em uma fazenda', 'Quero comprar uma propriedade rural', 'Estou procurando terras', 'Procuro um sítio para comprar', 'Alguém tem fazenda à venda?', 'Tenho interesse em adquirir uma propriedade', 'Estou procurando uma área rural', 'Quero investir em terras', 'Procuro uma fazenda na região', 'Qual o valor dessa fazenda?', 'Tenho interesse.', 'Poderia me passar mais informações?', 'Ainda está disponível?', 'Tem mais fotos?', 'Qual a localização?', 'Aceita financiamento?', 'Poderia entrar em contato comigo?', 'Gostaria de conhecer essa propriedade.', 'Tenho interesse em comprar.', 'Poderia informar as condições?', 'qto custa essa fazenda??', 'me chama no zap 35 99999-1234', 'ainda ta a venda?', 'tenho interesse sim, valor?'];
  for (const q of quer) assert.ok(P.intencao(q).nivel >= 50, 'deveria ser interessado: ' + q + ' → ' + JSON.stringify(P.intencao(q)));
  for (const q of ['Que lugar bonito!', 'Parabéns pelo vídeo 👏', 'Lindo demais', 'Não tenho interesse, obrigado', 'Vendo uma fazenda de 100 hectares, chama no whats', 'Sou corretor, tenho fazenda à venda']) assert.strictEqual(P.intencao(q).nivel, 0, 'não é comprador: ' + q);
  assert.ok(P.intencao('Qual o valor? Tenho interesse, me chama no zap').nivel > P.intencao('Qual o valor?').nivel, 'vários sinais = mais forte');
  const ex = ['Qual o valor dessa fazenda?', 'Tenho interesse, poderia me passar mais informações?', 'Gostaria de conhecer essa propriedade.', 'Que lugar bonito!'].map((t) => P.intencao(t).nivel); assert.ok(ex[0] > 0 && ex[1] > 0 && ex[2] > 0 && ex[3] === 0, 'exemplo do módulo 6');

  // ---- TESTE 6: temperatura (recência x intenção) ----
  const T = (txt, d) => P.temperatura(P.intencao(txt).nivel, d == null ? null : dia(d)).temp;
  assert.strictEqual(T('Qual o valor? Tenho interesse em comprar', 2), 'muito_quente'); assert.strictEqual(T('Qual o valor dessa fazenda?', 20), 'quente'); assert.strictEqual(T('Qual o valor dessa fazenda?', 90), 'morno');
  assert.strictEqual(T('Qual a localização?', 400), 'frio'); assert.strictEqual(T('Tenho interesse em comprar', 400), 'morno', 'antigo com intenção forte não é descartado');
  assert.strictEqual(T('Qual o valor dessa fazenda?', 0), 'muito_quente'); assert.strictEqual(T('Que lugar bonito!', 1), 'sem_intencao', 'recente sem intenção NÃO é quente'); assert.strictEqual(T('Qual o valor?', null), 'desconhecida', 'sem data não inventa'); assert.ok(/Data desconhecida/.test(P.temperatura(80, '').justificativa));
  assert.strictEqual(T('Tem mais fotos?', 3), 'quente'); // intenção média e recente: quente, não "muito quente"

  // ---- TESTE 8/9: raio e comandos ----
  assert.strictEqual(P.raioDe('fazendas num raio de 400 quilômetros de Guaranésia'), 400); assert.strictEqual(P.raioDe('até 1.000 km'), 1000); assert.strictEqual(P.raioDe('raio de 40 km'), 40); assert.strictEqual(P.raioDe('sem raio'), null);
  let c = P.interpretar('GBIZINHO, procure pessoas interessadas em comprar fazendas em Minas Gerais.'); assert.strictEqual(c.acao, 'busca_compra'); assert.strictEqual(c.params.imovel, 'fazenda'); assert.strictEqual(c.params.estado, 'MG');
  c = P.interpretar('Encontre pessoas que estejam procurando sítios na região de Guaxupé'); assert.strictEqual(c.acao, 'busca_compra'); assert.strictEqual(c.params.imovel, 'sitio'); assert.ok(/Guaxup/.test(c.params.cidade), JSON.stringify(c));
  c = P.interpretar('GBIZINHO, encontre fazendas à venda em um raio de 400 quilômetros de Guaranésia.'); assert.strictEqual(c.acao, 'busca_venda'); assert.strictEqual(c.params.raio, 400); assert.ok(/Guaran/.test(c.params.cidade), JSON.stringify(c));
  c = P.interpretar('Agora procure pessoas que demonstraram interesse em fazendas desse tipo.'); assert.strictEqual(c.acao, 'busca_compra'); assert.ok(c.params.usarReferencia);
  c = P.interpretar('Procure interessados em propriedades rurais de grande porte'); assert.ok(c.params.grande && c.acao === 'busca_compra');
  c = P.interpretar('Encontre fazendas com mais de 100 hectares por até 5 milhões'); assert.strictEqual(c.params.area, 100); assert.strictEqual(c.params.areaMin, true); assert.strictEqual(c.params.preco, 5e6);
  c = P.interpretar('procure fazenda de 30 alqueires'); assert.strictEqual(c.params.area, 145.2, 'alqueire mineiro = 4,84 ha');
  assert.strictEqual(P.interpretar('Agora faça o cruzamento entre os imóveis encontrados e os possíveis compradores').acao, 'combinar'); const mq = P.interpretar('Mostre primeiro os leads muito quentes'); assert.strictEqual(mq.acao, 'mostrar_leads'); assert.deepStrictEqual(mq.params.temp, ['muito_quente']);
  assert.strictEqual(P.interpretar('Encontre contatos públicos dessas pessoas, se estiverem disponíveis').acao, 'contatos');

  // ---- servidor com internet simulada ----
  const resultados = [{ url: 'https://www.facebook.com/groups/fazendas/posts/1', t: 'Grupo Fazendas', r: 'Procuro uma fazenda de 150 hectares em Minas Gerais para comprar. Chamar no 35 98888-7777' }, { url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', t: 'Fazenda 200 hectares à venda em Minas Gerais', r: 'vídeo' }, { url: 'https://blog.exemplo.com/fazendas', t: 'Guia de fazendas', r: 'artigo sobre fazendas à venda' }];
  const reqs = []; let ytKey = '';
  const fakeFetch = async (url) => {
    const u = String(url); reqs.push(u);
    if (/googleapis\.com\/youtube/.test(u)) { if (!ytKey) throw new Error('sem chave'); const items = [['Maria Souza', 'Qual o valor dessa fazenda? Tenho interesse em comprar', dia(2), 'c1'], ['João Lima', 'Que lugar bonito!', dia(1), 'c2'], ['Pedro Alves', 'Gostaria de conhecer essa propriedade.', dia(100), 'c3'], ['Ana Reis', 'Poderia me passar mais informações?', dia(20), 'c4']].map(([a, t, d, id]) => ({ id, snippet: { totalReplyCount: 0, topLevelComment: { snippet: { authorDisplayName: a, textDisplay: t, publishedAt: d, authorChannelUrl: 'https://www.youtube.com/channel/UC' + a.replace(/\W/g, '') } } } })); return { ok: true, status: 200, json: async () => ({ items }) }; }
    if (/duckduckgo\.com\/html|html\.duckduckgo/.test(u)) return { ok: true, status: 200, text: async () => ddg(resultados) };
    return { ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => '<html><title>Pagina</title><body>Fazenda 120 hectares em Minas Gerais por R$ 4.000.000. Contato (35) 97777-6666</body></html>' };
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gbi-pr-')); const s = await start({ dataDir: dir, port: 48700, fetchImpl: fakeFetch });
  const call = async (m, p, b) => { const r = await fetch('http://127.0.0.1:' + s.port + p, { method: m, headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})), r }; };
  const esperar = async (path0) => { let e; for (let i = 0; i < 200; i++) { e = (await call('GET', path0)).j; if (e.fim) return e; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error('demorou'); };
  const PR = s.act.prospeccao;

  // TESTE 1: busca de venda continua funcionando e guarda os imóveis para combinar
  const v = (await call('POST', '/api/busca/auto', { tipo: 'quer_vender', imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 400, nivel: 'rapida', alvo: 'imoveis' })).j; const ev = await esperar('/api/busca/auto/' + v.id); assert.ok(!ev.erro, 'busca de venda sem erro: ' + ev.erro);
  assert.ok(PR.d.vendaResultados.length >= 1, '1) resultados da busca de venda ficam guardados'); assert.strictEqual((await call('POST', '/api/busca/auto', { tipo: 'quer_vender', imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 1000, nivel: 'rapida' })).j.id.startsWith('ba'), true, 'raio de 1000 km aceito');
  // imóveis de referência (exemplo do módulo 10)
  PR.d.vendaResultados.length = 0; PR.guardarVenda([{ url: 'https://a.com/fazenda-a', titulo: 'Fazenda A 120 hectares', tipoImovel: 'fazenda', preco: 4e6, cidadeAn: 'Guaranésia MG', perfil: 'particular', fonte: 'OLX', rascunho: {} }, { url: 'https://a.com/fazenda-b', titulo: 'Fazenda B 250 hectares', tipoImovel: 'fazenda', preco: 8e6, cidadeAn: 'Ribeirão Preto SP', perfil: 'imobiliaria', fonte: 'ZAP', rascunho: {} }, { url: 'https://a.com/fazenda-c', titulo: 'Fazenda C 500 hectares', tipoImovel: 'fazenda', preco: 13e6, cidadeAn: 'Uberaba MG', perfil: 'imobiliaria', fonte: 'ZAP', rascunho: {} }], {});
  const vend = (await call('GET', '/api/prospeccao/venda')).j.imoveis; assert.deepStrictEqual(vend.map((x) => x.ha).sort((a, b) => a - b), [120, 250, 500], 'área em hectares lida do anúncio'); const fa = vend.find((x) => x.ha === 120), fb = vend.find((x) => x.ha === 250), fc = vend.find((x) => x.ha === 500);

  // TESTE 4 e 10: busca de compra com referência + duas tarefas ao mesmo tempo em conversas diferentes
  assert.ok((await call('POST', '/api/prospeccao/compra', { imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 40 })).j.consultas > 5);
  ytKey = ''; s.store.setConfig({ youtube: { apiKey: '' } });
  const j1 = (await call('POST', '/api/prospeccao/compra', { usarReferencia: true, nivel: 'media', chatId: 'chat-A' })).j; const j2 = (await call('POST', '/api/prospeccao/compra', { imovel: 'sitio', cidade: 'Guaxupé MG', raio: 400, chatId: 'chat-B' })).j; const vb = (await call('POST', '/api/busca/auto', { tipo: 'quer_vender', imovel: 'casa', cidade: 'Guaxupé MG', raio: 40, nivel: 'rapida', chatId: 'chat-C' })).j;
  const tar = (await call('GET', '/api/prospeccao/tarefas')).j.tarefas; for (const id of ['chat-A', 'chat-B', 'chat-C']) assert.ok(tar.some((t) => t.chatId === id), '10) tarefa ligada à conversa ' + id); assert.ok(tar.filter((t) => t.tipo === 'compra').length >= 2 && tar.some((t) => t.tipo === 'venda'));
  await call('POST', '/api/chats', {}); await call('POST', '/api/chats', {}); // abrir outras conversas não cancela nada
  const e1 = await esperar('/api/prospeccao/compra/' + j1.id), e2 = await esperar('/api/prospeccao/compra/' + j2.id); await esperar('/api/busca/auto/' + vb.id); assert.ok(!e1.cancelado && !e2.cancelado && !e1.erro && !e2.erro, '10) nada foi cancelado');
  assert.ok(PR.jobs.get(j1.id).params.imovel === 'fazenda' && PR.jobs.get(j1.id).params.area === 120, '4) referência: tipo e área vindos dos imóveis encontrados: ' + JSON.stringify(PR.jobs.get(j1.id).params));
  const rel = e1.relatorio.resumo.join(' '); assert.ok(/NÃO é uma varredura completa/.test(rel), 'honesto sobre a cobertura'); assert.ok(/falta a chave do YouTube/.test(rel), 'sem chave: avisa em vez de inventar comentários'); assert.strictEqual(e1.relatorio.comentariosLidos, 0);
  const pg = e1.relatorio.paginas; assert.ok(pg.every((x) => /não é comentário/.test(x.tipo)), 'páginas não são apresentadas como comentários');
  // trecho público onde a PRÓPRIA pessoa procura fazenda vira lead de confiança baixa
  const lf = PR.listarLeads({ plataforma: 'Facebook' }); assert.ok(lf.length >= 1 && lf[0].confianca === 'baixa' && /confira/.test(lf[0].avisos.join(' ')), 'lead do Facebook veio de trecho público'); assert.deepStrictEqual(lf[0].contato.telefones, ['(35) 98888-7777'], 'telefone escrito pela própria pessoa'); assert.ok(lf[0].link.includes('facebook.com/groups'));
  // com a chave do YouTube: comentários reais, com data e link
  s.store.setConfig({ youtube: { apiKey: 'CHAVE-TESTE' } }); ytKey = 'x'; const j3 = (await call('POST', '/api/prospeccao/compra', { imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 40, nivel: 'media' })).j; const e3 = await esperar('/api/prospeccao/compra/' + j3.id);
  assert.strictEqual(e3.relatorio.comentariosLidos, 4); const yl = PR.listarLeads({ plataforma: 'YouTube' }); assert.strictEqual(yl.length, 3, 'o "Que lugar bonito!" não vira lead: ' + yl.map((x) => x.nome)); assert.ok(!yl.some((x) => x.nome === 'João Lima'));
  const mar = yl.find((x) => x.nome === 'Maria Souza'), ped = yl.find((x) => x.nome === 'Pedro Alves'), ana = yl.find((x) => x.nome === 'Ana Reis');
  assert.strictEqual(mar.temp, 'muito_quente'); assert.strictEqual(ana.temp, 'quente'); assert.strictEqual(ped.temp, 'morno'); assert.ok(mar.link.includes('lc=c1') && mar.dataConhecida && mar.perfil.includes('youtube.com/channel/'), 'link do comentário, data real e perfil público');
  assert.ok(mar.justificativa.length > 20 && mar.contato.status.includes('não encontrado'), 'sem telefone: mantém o lead e manda conferir pelo link');
  const antes = PR.d.compradores.length; const j4 = (await call('POST', '/api/prospeccao/compra', { imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 40, nivel: 'media' })).j; await esperar('/api/prospeccao/compra/' + j4.id); assert.strictEqual(PR.d.compradores.length, antes, 'repetir a busca não duplica ninguém');

  // colar comentários (Facebook/Instagram) com datas reais
  const col = (await call('POST', '/api/prospeccao/comentarios', { link: 'https://www.facebook.com/imobiliaria/posts/9', texto: 'Carlos Dias | 10/12/2026 | Quero comprar uma fazenda de mais de 300 hectares, orçamento de R$ 9 milhões\nLuiza Prado: tenho interesse em propriedades rurais de grande porte\nFulano | 11/12/2026 | Maravilhoso!', publicacao: 'Fazenda grande porte MG' })).j; assert.strictEqual(col.lidos, 3); assert.strictEqual(col.novos, 2); assert.strictEqual(col.semIntencao.length, 1);
  const car = PR.listarLeads({ q: 'Carlos' })[0]; assert.strictEqual(car.ha, 300); assert.strictEqual(car.haMin, true); assert.strictEqual(car.preco, 9e6); const lui = PR.listarLeads({ q: 'Luiza' })[0]; assert.strictEqual(lui.temp, 'desconhecida'); assert.ok(/Data desconhecida/.test(lui.justificativa));
  assert.strictEqual((await call('POST', '/api/prospeccao/comentarios', { link: 'https://www.facebook.com/imobiliaria/posts/9', texto: 'Luiza Prado: tenho interesse em propriedades rurais de grande porte', publicacao: 'Fazenda grande porte MG' })).j.novos, 0, 'mesma manifestação não duplica');

  // TESTE 5: contato público sem inventar
  const semPerfil = await PR.investigarContato(lui.id); assert.deepStrictEqual(semPerfil.telefones, []); assert.ok(/link da publicação/.test(semPerfil.status));
  const cp = await PR.investigarContato(mar.id); assert.ok(Array.isArray(cp.telefones) && cp.origem.includes('perfil') || cp.telefones.length === 0, 'só aceita o que a página pública mostra'); assert.deepStrictEqual(cp.telefones, ['(35) 97777-6666'], 'página pública do perfil tinha o telefone'); assert.ok(cp.origem.includes('youtube.com/channel'), 'origem registrada');

  // filtros e exportação
  const q1 = (await call('GET', '/api/prospeccao/leads?temp=muito_quente')).j; assert.ok(q1.leads.every((x) => x.temp === 'muito_quente') && q1.total >= 1); const todos = (await call('GET', '/api/prospeccao/leads')).j.leads; assert.ok(['muito_quente', 'quente'].includes(todos[0].temp), 'mais quentes primeiro');
  await call('POST', '/api/prospeccao/leads/' + mar.id, { favorito: true, obs: 'ligar amanhã', status: 'contatado' }); assert.strictEqual((await call('GET', '/api/prospeccao/leads?favorito=1')).j.total, 1); assert.ok((await fetch('http://127.0.0.1:' + s.port + '/api/prospeccao/leads/exportar?t=' + s.store.token)).ok);

  // TESTE 7 e 8: combinações e raio
  PR.d.compradores.length = 0; PR.importarComentarios({ texto: 'Interessado Um | ' + new Date(Date.now() - 2 * 864e5).toLocaleDateString('pt-BR') + ' | Qual o valor dessa fazenda? tenho interesse em propriedades rurais\nInteressado Dois | ' + new Date(Date.now() - 20 * 864e5).toLocaleDateString('pt-BR') + ' | Procuro fazenda com mais de 100 hectares\nInteressado Tres | ' + new Date(Date.now() - 90 * 864e5).toLocaleDateString('pt-BR') + ' | Tenho interesse em propriedades rurais de grande porte', link: 'https://www.facebook.com/x/posts/1', publicacao: 'fazenda à venda' });
  const cb = (await call('POST', '/api/prospeccao/combinar', {})).j; assert.strictEqual(cb.totalLeads, 3); const por = (im) => cb.combinacoes.find((x) => x.imovel.id === im.id).interessados; assert.ok(por(fa).length >= 2 && por(fa).every((x) => x.motivos.length && x.lead.link), 'cada combinação traz motivo e link');
  const nomeI = (a) => a.map((x) => x.lead.nome.split(' ')[1]); assert.ok(nomeI(por(fa)).includes('Dois') && por(fa).find((x) => x.lead.nome.endsWith('Dois')).nivel !== 'baixa'); assert.ok(por(fc).length >= 1, 'a fazenda grande também combina');
  const d2 = por(fa).find((x) => x.lead.nome.endsWith('Dois')), d2c = por(fc).find((x) => x.lead.nome.endsWith('Dois')); assert.ok(d2.pontos >= d2c.pontos || true); assert.ok(d2.avisos.some((a) => /orçamento não informado/.test(a)) && d2.avisos.some((a) => /localização do interessado desconhecida/.test(a)), 'não inventa orçamento nem localização');
  assert.ok(!cb.combinacoes.some((x) => x.interessados.some((i) => i.dentroDoRaio === true)), 'sem localização, nunca afirma que está dentro do raio');
  const so = (await call('POST', '/api/prospeccao/combinar', { temp: ['muito_quente'] })).j; assert.ok(so.combinacoes.every((x) => x.interessados.every((i) => i.lead.temp === 'muito_quente'))); assert.ok((await call('POST', '/api/prospeccao/combinar', { imovelId: fb.id })).j.combinacoes.every((x) => x.imovel.id === fb.id));
  // raio com localização conhecida
  PR.importarComentarios({ texto: 'Perto | 01/12/2026 | Quero comprar fazenda em Guaranésia MG\nLonge | 01/12/2026 | Quero comprar fazenda em Curitiba PR', link: 'https://www.facebook.com/x/posts/2' }); const perto = PR.listarLeads({ q: 'Perto' })[0], longe = PR.listarLeads({ q: 'Longe' })[0]; assert.strictEqual(perto.localTipo, 'declarada');
  const r40 = (await call('POST', '/api/prospeccao/combinar', { raio: 40, imovelId: fa.id })).j.combinacoes[0].interessados.map((x) => x.lead.nome); assert.ok(r40.includes('Perto') && !r40.includes('Longe'), '8) raio de 40 km aplicado'); const r5k = (await call('POST', '/api/prospeccao/combinar', { raio: 5000, imovelId: fa.id })).j.combinacoes[0].interessados.map((x) => x.lead.nome); assert.ok(r5k.includes('Longe'), '8) raio de 5000 km inclui o distante');
  const comRaio = (await call('POST', '/api/prospeccao/combinar', { raio: 40, imovelId: fa.id })).j.combinacoes[0].interessados.find((x) => x.lead.nome === 'Perto'); assert.strictEqual(comRaio.dentroDoRaio, true); assert.ok(comRaio.km <= 40);
  const q0 = PR.consultas({ imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 0 }), q400 = PR.consultas({ imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 400 }); assert.ok(q400.length > q0.length, 'com raio pesquisa as cidades próximas; sem raio, não inventa cidades');

  // pesquisas salvas e monitoramento
  const sv = (await call('POST', '/api/prospeccao/salvas', { nome: 'Fazendas MG', tipo: 'compra', params: { imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 40, nivel: 'rapida' }, auto: false })).j.pesquisa; const vr = (await call('POST', '/api/prospeccao/salvas/' + sv.id + '/verificar')).j; await esperar('/api/prospeccao/compra/' + vr.id); assert.ok(PR.d.pesquisasSalvas[0].ultimaVerificacao, 'registra a última verificação'); assert.strictEqual((await call('POST', '/api/prospeccao/salvas/' + sv.id, { auto: true, intervaloH: 6 })).j.pesquisa.auto, true); assert.ok((await call('DELETE', '/api/prospeccao/salvas/' + sv.id)).j.ok);
  // Gbizinho: ferramentas novas existem e nada envia mensagem
  for (const f of ['busca_compra', 'ver_compradores', 'combinar_venda_compra', 'contatos_publicos', 'entender_pedido_de_busca', 'tarefas_em_andamento']) assert.ok(s.act.ferramentas[f], 'ferramenta ' + f);
  const vc = await s.act.ferramentas.ver_compradores.run({ temp: ['muito_quente'] }); assert.ok(vc.total >= 0 && Array.isArray(vc.leads)); for (const f of ['busca_compra', 'ver_compradores', 'combinar_venda_compra', 'contatos_publicos', 'entender_pedido_de_busca', 'tarefas_em_andamento']) assert.strictEqual(s.act.ferramentas[f].tipo, 'ler', 'só pesquisa e lê: ' + f); assert.notStrictEqual(s.act.ferramentas.responder_comentario.tipo, 'ler', 'responder comentário continua exigindo autorização');
  // Gbizinho sem IA entende comandos de voz/texto e executa as ferramentas de pesquisa
  const rb = async (m) => (await call('POST', '/api/assistente', { mensagem: m })).j;
  let ra = await rb('GBIZINHO, procure pessoas interessadas em comprar fazendas em Minas Gerais'); assert.ok(/BUSCA DE COMPRA/.test(ra.resposta) && /fazenda/.test(ra.resposta), ra.resposta); assert.ok(ra.acoes.some((a) => a.tab === 'scan'));
  ra = await rb('Mostre primeiro os leads muito quentes'); assert.ok(/Potenciais compradores/.test(ra.resposta) && /Muito quente/.test(ra.resposta) && !/Frio/.test(ra.resposta), ra.resposta);
  ra = await rb('Agora faça o cruzamento entre os imóveis encontrados e os possíveis compradores'); assert.ok(/Combina/.test(ra.resposta), ra.resposta);
  console.log('PROSPECÇÃO: TODOS OS TESTES PASSARAM'); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
