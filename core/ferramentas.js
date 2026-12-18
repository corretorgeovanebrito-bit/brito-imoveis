'use strict';
// Tudo o que o programa faz, em forma de ferramentas que a IA do Assistente pode usar.
// tipo: 'ler' (só consulta; roda direto) | 'interno' (altera dados do programa) | 'externo' (publica, gasta crédito de IA ou fala com o mundo: SEMPRE pede permissão)
const L = require('./logic');
const { Agenda } = require('./agenda');
const C = require('./contratos');

const resumoReg = (r) => ({ id: r.id, nome: r.nome, tipo: L.TIPOS[r.tipo] || r.tipo, imovel: r.imovel, cidade: r.cidade, preco: r.preco, contato: r.contato || '', etapa: r.etapa || 'novo', origem: r.origem, rede: r.rede || '', link: r.link || '', faixa: r.nota && r.nota.f, parceiro: r.categoria === 'parceiro' ? (r.parceria || 'possivel') : '' });
const corta = (a, n = 25) => a.slice(0, n);

function criar({ store, act, imv, agenda }) {
  const { Financas } = require('./financas');
  const M = require('./manual');
  const MM = require('./modelosmsg');
  const F = {};
  const def = (nome, tipo, descr, args, run) => { F[nome] = { nome, tipo, descr, args, run }; };

  // ----- consultas -----
  def('resumo_geral', 'ler', 'Números gerais: quantos interessados, clientes, parceiros, imóveis, compromissos e gasto de IA no mês.', '{}', () => {
    const rs = store.records;
    return { interessados: rs.filter((r) => r.origem === 'varredura' && r.categoria !== 'parceiro' && !r.descartado).length, carteira: rs.filter((r) => r.origem !== 'varredura' && r.categoria !== 'parceiro').length, parceiros: rs.filter((r) => r.categoria === 'parceiro').length, imoveis: store.data.imoveis.length, compromissosAbertos: agenda.all.filter((e) => !e.feito && Date.parse(e.quando) > Date.now()).length, gastoIAmes: store.usage() };
  });
  def('listar_pessoas', 'ler', 'Lista interessados, clientes da carteira ou parceiros. Filtros opcionais.', '{"categoria":"interessado|carteira|parceiro","tipo":"quer_comprar|quer_vender|quer_alugar|oferece_aluguel|quer_avaliar","q":"texto (nome, cidade)","faixa":"Quente|Bom|Morno|Incerto","comTelefone":true}', (a) => corta(act.list({ categoria: a.categoria, tipo: a.tipo, q: a.q, faixa: a.faixa, comTelefone: a.comTelefone ? '1' : '' }).map(resumoReg)));
  def('listar_imoveis', 'ler', 'Lista os imóveis captados (com valor, comissão e status).', '{"tipo":"casa|apartamento|terreno|sitio|chacara|fazenda|comercial","status":"captado|anunciado|em_negociacao|vendido|suspenso"}', (a) => corta(imv.list().filter((i) => (!a.tipo || i.tipo === a.tipo) && (!a.status || i.status === a.status)).map((i) => ({ id: i.id, titulo: i.titulo, tipo: i.tipo, cidade: i.cidade, preco: i.preco, status: i.status, comissao: i.comissaoCalc, parceria: i.parceiro.tem ? i.parceiro.nome : '', fotos: i.fotos.length }))));
  def('ver_agenda', 'ler', 'Lista os compromissos abertos a partir de agora.', '{"dias":14}', (a) => { const lim = Date.now() + (Number(a.dias) || 14) * 864e5; return corta(agenda.list().filter((e) => !e.feito && Date.parse(e.quando) > Date.now() - 36e5 && Date.parse(e.quando) < lim).map((e) => ({ id: e.id, titulo: e.titulo, tipo: e.tipo, quando: e.quando, local: e.local, contato: e.contatoNome, telefone: e.contatoTelefone }))); });
  def('compradores_do_imovel', 'ler', 'Compradores da carteira que combinam com um imóvel captado.', '{"imovelId":""}', (a) => imv.compradores(a.imovelId));
  def('combinacoes', 'ler', 'Cruza compradores e vendedores dentro do raio de km e devolve os melhores pares.', '{"raio":200}', (a) => { const m = act.matches({ raio: a.raio }); return corta(Array.isArray(m) ? m : (m.pares || m.matches || []), 10); });
  def('modelos_de_contrato', 'ler', 'Lista os modelos de contrato disponíveis.', '{}', () => C.listar().map((m) => ({ id: m.id, titulo: m.titulo })));
  def('ver_caixa', 'ler', 'Fluxo de caixa de um período: saldo inicial, entrou, saiu e saldo final.', '{"de":"AAAA-MM-DD","ate":"AAAA-MM-DD"}', (a) => { const x = new Financas(store).fluxo(a.de, a.ate, 'todas'); return { de: x.de, ate: x.ate, saldoInicial: x.saldoInicial, entrou: x.entradas, saiu: x.saidas, saldoFinal: x.saldoFinal, saidasPorCategoria: x.saidasPorCategoria }; });
  def('links_de_busca', 'ler', 'Monta links de busca (Google, Facebook, OLX, Marketplace, etc.) para um tipo de imóvel e cidade, sem usar IA.', '{"tipo":"quer_comprar|quer_vender|quer_alugar|oferece_aluguel","imovel":"sitio|fazenda|chacara|casa|apartamento|terreno|comercial","cidade":"","extra":""}', (a) => M.linksBusca(a));
  def('mensagem_pronta', 'ler', 'Escreve uma mensagem de WhatsApp a partir de um modelo pronto (saudacao, fotos, visita, confirmar, documentos, proposta, retorno, agradecer, indicacao) e devolve o link. Não envia.', '{"modelo":"saudacao","nome":"","imovel":"","cidade":"","telefone":""}', (a) => {
    const m = MM.MODELOS.find((x) => x.id === a.modelo) || MM.MODELOS[0]; const c = store.config; const r = a.nome ? act.find(a.nome) : null;
    const texto = MM.preencher(m.texto, { nome: a.nome || (r && r.nome), imovel: a.imovel || (r && r.imovel), cidade: a.cidade || (r && r.cidade), corretor: (c.aparencia && c.aparencia.nome) || (c.empresa && c.empresa.resp) || '', imobiliaria: c.nomeImobiliaria });
    const tel = a.telefone || (r && r.contato) || '';
    return { modelo: m.titulo, texto, whatsapp: L.waLink(tel, texto), semTelefone: L.soDigitos(tel).length < 10 };
  });

  // ----- ações internas (alteram dados do programa) -----
  def('lancar_caixa', 'interno', 'Lança uma entrada ou saída no fluxo de caixa (Finanças).', '{"tipo":"entrada|saida","valor":0,"data":"AAAA-MM-DD","categoria":"","descricao":"","conta":"empresa|pessoal"}', (a) => { const l = new Financas(store).add(a); return { resumo: (l.tipo === 'entrada' ? 'Entrada de R$ ' : 'Saída de R$ ') + l.valor.toFixed(2).replace('.', ',') + ' lançada (' + l.categoria + ') em ' + l.data.split('-').reverse().join('/') + '.' }; });
  def('cadastrar_pessoa', 'interno', 'Cadastra cliente, interessado ou parceiro.', '{"nome":"","tipo":"quer_comprar|quer_vender|quer_alugar|oferece_aluguel|quer_avaliar","contato":"telefone","imovel":"qualquer|sitio|fazenda|chacara|casa|apartamento|terreno|comercial","cidade":"","areaMin":null,"areaMax":null,"preco":null,"obs":"","parceiro":false}', async (a) => { const r = await act.save({ ...a, origem: 'carteira', categoria: a.parceiro ? 'parceiro' : '' }); return { resumo: 'Cadastrado: ' + r.nome }; });
  def('mudar_etapa', 'interno', 'Muda a etapa do negócio de uma pessoa.', '{"nome":"","etapa":"novo|contatado|visita|proposta|fechado|perdido"}', (a) => { const r = act.setEtapa(a.nome, a.etapa); return { resumo: r.nome + ' → ' + r.etapa }; });
  def('descartar_pessoa', 'interno', 'Esconde um interessado que não serve.', '{"nome":""}', (a) => { const r = act.find(a.nome); if (!r) throw new Error('Não achei "' + a.nome + '".'); act.setDescartado(r.id, true); return { resumo: 'Descartado: ' + r.nome }; });
  def('cadastrar_imovel', 'interno', 'Cadastra um imóvel captado.', '{"tipo":"casa|apartamento|terreno|sitio|chacara|fazenda|comercial","titulo":"","cidade":"","bairro":"","endereco":"","area":null,"areaUnidade":"m2|alqueire|hectare","quartos":null,"preco":null,"comissaoPct":6,"descricao":"","proprietario":{"nome":"","telefone":""},"parceiro":{"tem":false,"nome":"","telefone":"","creci":"","divisaoPct":50}}', (a) => { const i = imv.save(a); return { resumo: 'Imóvel cadastrado: ' + i.titulo + (i.comissaoCalc ? ' (comissão total R$ ' + i.comissaoCalc.total + ')' : '') }; });
  def('mudar_status_imovel', 'interno', 'Muda a situação de um imóvel captado.', '{"imovelId":"","status":"captado|anunciado|em_negociacao|vendido|suspenso"}', (a) => { const i = imv.setStatus(a.imovelId, a.status); return { resumo: i.titulo + ' → ' + i.status }; });
  def('criar_compromisso', 'interno', 'Marca um compromisso na agenda (os avisos de 24 h e 1 h antes são automáticos).', '{"titulo":"","tipo":"visita|assinatura|reuniao|avaliacao|outro","quando":"AAAA-MM-DDTHH:MM:00-03:00","local":"","contatoNome":"","contatoTelefone":"","obs":""}', (a) => { const e = agenda.save(a); return { resumo: 'Agendado: ' + e.titulo + ' em ' + new Date(e.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) }; });
  def('concluir_compromisso', 'interno', 'Marca um compromisso como concluído.', '{"id":""}', (a) => { const e = agenda.setFeito(a.id, true); return { resumo: 'Concluído: ' + e.titulo }; });
  def('escrever_mensagem', 'interno', 'Escreve uma mensagem de WhatsApp para uma pessoa cadastrada e devolve o link (quem aperta enviar é o corretor).', '{"nome":"","instrucao":"o que dizer"}', async (a) => { const m = await act.message(a.nome, a.instrucao); return { resumo: 'Mensagem pronta para ' + m.nome + (m.semTelefone ? ' (sem telefone cadastrado)' : ''), texto: m.texto, link: m.whatsapp }; });
  def('montar_contrato', 'interno', 'Monta um contrato com os dados que o corretor passou, e diz o que falta. Modelos: autorizacao, exclusividade, compra_venda, locacao_res, locacao_nres, avaliacao.', '{"modelo":"","texto":"dados do cliente e do imóvel em palavras normais","telefoneChave":"campo do telefone, ex.: inq_telefone"}', async (a) => { const ia = await act.contratoIA({ modelo: a.modelo, texto: a.texto }); const c = C.montar(a.modelo, ia.dados, store.config); return { resumo: c.titulo + ': ' + (c.faltando.length ? 'faltam ' + c.faltando.length + ' dados (' + c.faltando.slice(0, 6).map((f) => f.rotulo).join('; ') + ')' : 'completo') + '. Abra a aba Contratos para conferir e imprimir.', preenchido: ia.dados }; });
  def('escrever_legendas', 'interno', 'Cria a descrição (se faltar) e as legendas das 5 redes para um imóvel, SEM publicar.', '{"imovelId":""}', async (a) => { const r = await act.divulgar({ imovelId: a.imovelId, publicarFacebook: false }); return { resumo: 'Legendas prontas para ' + r.imovel + ' (veja na aba Redes → Publicar um imóvel).', texto: r.legendas.facebook }; });

  // ----- ações externas (sempre pedem permissão) -----
  def('publicar_facebook', 'externo', 'Publica na página do Facebook o texto do imóvel, com as fotos. Aparece para o público.', '{"imovelId":"","texto":"(opcional; se vazio a IA escreve)","comFotos":true}', async (a) => { let t = a.texto; if (!String(t || '').trim()) t = (await act.legendaImovel(a.imovelId, 'facebook')).texto; const r = await act.publicarFacebook({ imovelId: a.imovelId, texto: t, comFotos: a.comFotos !== false }); return { resumo: 'Publicado no Facebook (' + r.id + ').', texto: t }; });
  def('responder_comentario', 'externo', 'Publica uma resposta pública a um comentário de interessado (id do interessado).', '{"id":"","texto":""}', async (a) => { await act.publicarResposta(a.id, a.texto); return { resumo: 'Resposta publicada.' }; });
  def('rodar_busca', 'externo', 'Roda uma busca por interessados na internet (gasta créditos da chave de IA).', '{"tipo":"quer_comprar|quer_vender|quer_alugar|oferece_aluguel|quer_avaliar","imovel":"qualquer|sitio|...","regiao":"cidade UF","raio":60}', async (a) => { const r = await act.scan({ tipo: a.tipo, imovel: a.imovel, regiao: a.regiao, raio: a.raio }); return { resumo: 'Busca feita: ' + r.totalNovos || 0 + ' interessado(s) novo(s).' }; });
  def('backup_agora', 'interno', 'Faz o backup na pasta da nuvem agora.', '{}', async () => { const { Backup } = require('./backup'); const b = await new Backup(store, store.dir).executar(); return { resumo: b.erro ? 'Backup falhou: ' + b.erro : 'Backup feito.' }; });
  return F;
}

module.exports = { criar };
