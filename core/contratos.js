'use strict';
// Modelos de contrato. Cada modelo é uma lista de cláusulas com {{campos}}.
// Dados da empresa vêm da configuração; dados do cliente/imóvel são preenchidos na hora (à mão ou pela IA).
// IMPORTANTE: são MODELOS. Um advogado deve revisar uma vez antes do uso (ver LEIA-ME).

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- valor por extenso (R$) ----------
const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function ate999(n) {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, p = [];
  if (c) p.push(C[c]);
  if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
  return p.join(' e ');
}
function inteiroExtenso(n) {
  if (n === 0) return 'zero';
  const g = [[1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões'], [1e3, 'mil', 'mil']];
  const partes = [];
  let resto = n;
  for (const [v, s, pl] of g) {
    const q = Math.floor(resto / v);
    if (q) { partes.push(v === 1e3 && q === 1 ? 'mil' : ate999(q) + ' ' + (q === 1 ? s : pl)); resto %= v; }
  }
  if (resto) partes.push(ate999(resto));
  // "e" antes do último bloco se ele for < 100 ou múltiplo de 100
  if (partes.length > 1) { const u = partes.pop(); const ultimo = resto || 0; return partes.join(', ') + (ultimo && (ultimo < 100 || ultimo % 100 === 0) ? ' e ' : ', ') + u; }
  return partes[0];
}
function numero(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}
function moeda(v) { const n = numero(v); return Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : ''; }
function reaisExtenso(v) {
  const n = numero(v);
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return '';
  const cent = Math.round(n * 100), r = Math.floor(cent / 100), c = cent % 100;
  const parteR = r ? inteiroExtenso(r) + (r === 1 ? ' real' : (r >= 1e6 && r % 1e6 === 0 ? ' de reais' : ' reais')) : '';
  const parteC = c ? inteiroExtenso(c) + (c === 1 ? ' centavo' : ' centavos') : '';
  return [parteR, parteC].filter(Boolean).join(' e ') || 'zero real';
}

// ---------- campos ----------
const PESSOA = (p, rot) => [
  [p + '_nome', rot + ' — nome completo'], [p + '_nacionalidade', rot + ' — nacionalidade', 'brasileiro(a)'],
  [p + '_estadocivil', rot + ' — estado civil'], [p + '_profissao', rot + ' — profissão'],
  [p + '_rg', rot + ' — RG'], [p + '_cpf', rot + ' — CPF'], [p + '_endereco', rot + ' — endereço completo'],
  [p + '_telefone', rot + ' — WhatsApp/telefone'], [p + '_email', rot + ' — e-mail'],
];
const CAMPOS = {};
function def(lista) { for (const [k, rotulo, padrao, tipo] of lista) CAMPOS[k] = { k, rotulo, padrao: padrao || '', tipo: tipo || 'texto' }; }
for (const [p, r] of [['prop', 'Proprietário'], ['vend', 'Vendedor'], ['comp', 'Comprador'], ['loc', 'Locador'], ['inq', 'Locatário'], ['fia', 'Fiador'], ['cont', 'Contratante']]) def(PESSOA(p, r));
def([
  ['imovel_desc', 'Imóvel — descrição (tipo, área, benfeitorias)'], ['imovel_end', 'Imóvel — endereço/localização'],
  ['imovel_matricula', 'Imóvel — matrícula nº'], ['imovel_cartorio', 'Imóvel — cartório de registro'],
  ['imovel_cadastro', 'Imóvel — inscrição municipal ou CCIR/INCRA/NIRF (rural)'],
  ['valor', 'Valor (R$)', '', 'moeda'], ['comissao', 'Comissão (%)', '6'], ['prazo_dias', 'Prazo (dias)', '90', 'numero'],
  ['cauda_dias', 'Prazo após o fim para clientes apresentados (dias)', '90', 'numero'], ['relatorio_dias', 'Relatório de divulgação a cada (dias)', '15', 'numero'],
  ['sinal', 'Sinal / arras (R$)', '', 'moeda'], ['forma_pagamento', 'Forma de pagamento do saldo (ex.: à vista na escritura; financiamento; parcelas)'],
  ['prazo_escritura', 'Escritura em até (dias)', '60', 'numero'], ['data_posse', 'Entrega da posse (data ou condição)'],
  ['venda_tipo', 'Venda por medida (ad mensuram) ou como coisa certa (ad corpus)', 'ad corpus'],
  ['ressalvas', 'Ônus/ressalvas declarados pelo vendedor', 'nenhum'], ['multa', 'Multa por descumprimento (%)', '10'],
  ['comissao_pagador', 'Comissão paga por', 'vendedor'],
  ['aluguel', 'Aluguel mensal (R$)', '', 'moeda'], ['dia_venc', 'Dia do vencimento', '10', 'numero'], ['prazo_meses', 'Prazo da locação (meses)', '30', 'numero'],
  ['data_inicio', 'Início da locação (data)', '', 'data'], ['indice', 'Índice de reajuste anual', 'IPCA'], ['multa_rescisao', 'Multa por rescisão antecipada (nº de aluguéis)', '3'],
  ['adm', 'Taxa de administração (% do aluguel)', '10'], ['garantia', 'Garantia (fiador, caução, seguro-fiança ou título de capitalização)', 'fiador'],
  ['garantia_detalhe', 'Detalhe da garantia (ex.: caução de 3 aluguéis; apólice nº ...)'], ['atividade', 'Atividade a ser exercida no imóvel'],
  ['finalidade', 'Finalidade da avaliação (venda, locação, partilha, garantia...)'], ['honorarios', 'Honorários (R$)', '', 'moeda'],
  ['prazo_entrega', 'Prazo de entrega do parecer (dias úteis)', '10', 'numero'], ['validade_dias', 'Validade do parecer (dias)', '180', 'numero'],
  ['local_data', 'Local e data da assinatura (deixe vazio para usar a data de hoje)'],
  ['t1_nome', 'Testemunha 1 — nome'], ['t1_cpf', 'Testemunha 1 — CPF'], ['t2_nome', 'Testemunha 2 — nome'], ['t2_cpf', 'Testemunha 2 — CPF'],
]);

// ---------- blocos de texto ----------
const pessoa = (p, papel) => `**${papel}**: {{${p}_nome}}, {{${p}_nacionalidade}}, {{${p}_estadocivil}}, {{${p}_profissao}}, portador(a) do RG nº {{${p}_rg}} e inscrito(a) no CPF sob o nº {{${p}_cpf}}, residente e domiciliado(a) em {{${p}_endereco}}, telefone {{${p}_telefone}}, e-mail {{${p}_email}}`;
const IMOBILIARIA = (papel) => `**${papel}**: {{emp_razao}}, nome fantasia **{{emp_fantasia}}**, pessoa jurídica de direito privado inscrita no CNPJ sob o nº {{emp_cnpj}}, com sede em {{emp_endereco}}, registrada no Conselho Regional de Corretores de Imóveis da 4ª Região (CRECI-MG) sob o nº {{emp_creci}}, sob a responsabilidade técnica do corretor de imóveis {{emp_resp}}, CRECI-MG nº {{emp_creci_resp}}, representada neste ato por {{emp_representante}}, telefone {{emp_telefone}}, e-mail {{emp_email}}`;
const IMOVEL = 'Imóvel: {{imovel_desc}}, situado em {{imovel_end}}, matriculado sob o nº {{imovel_matricula}} no {{imovel_cartorio}}, cadastro {{imovel_cadastro}} (doravante "IMÓVEL").';
const LGPD = ['Proteção de dados (LGPD)', ['As partes tratarão os dados pessoais uma da outra exclusivamente para a execução deste contrato, para o cumprimento de obrigações legais e regulatórias e para o exercício regular de direitos, em conformidade com a Lei nº 13.709/2018 (LGPD), adotando medidas de segurança adequadas e não os compartilhando com terceiros, salvo quando necessário à finalidade contratada (por exemplo, cartório, instituição financeira, administradora, órgãos públicos).', 'Os titulares poderão exercer seus direitos previstos na LGPD por solicitação à IMOBILIÁRIA, pelos contatos indicados no preâmbulo.']];
const FINAIS = (foro = true) => ['Disposições gerais', [
  'Este instrumento obriga as partes e seus sucessores, e só pode ser alterado por escrito, assinado por todos.',
  'A tolerância de uma parte quanto ao descumprimento de qualquer cláusula não implica renúncia nem novação.',
  'As partes concordam que este contrato e seus anexos podem ser assinados de forma eletrônica, com assinatura avançada ou qualificada (Lei nº 14.063/2020 e Medida Provisória nº 2.200-2/2001), e reconhecem a validade das comunicações feitas por WhatsApp e e-mail nos endereços e números indicados no preâmbulo, salvo para notificações que a lei exija por outro meio.',
  ...(foro ? ['Fica eleito o foro da Comarca de {{emp_foro}}, com renúncia a qualquer outro, por mais privilegiado que seja, para dirimir questões deste contrato, ressalvada a competência do foro do imóvel quando a lei assim determinar.'] : []),
]];
const DOCS = (papel) => ['Documentos e regularidade do imóvel', [
  'O(A) {{PAPEL}} declara que é legítimo(a) titular do IMÓVEL, que ele se encontra livre e desembaraçado de ônus, dívidas, penhoras, ações ou restrições, ressalvado o seguinte: {{ressalvas}}, e que fornecerá, quando solicitado, matrícula atualizada, certidões negativas pessoais e do imóvel, comprovantes de IPTU/ITR e, se rural, CCIR, ITR, CAR e demais documentos exigidos em lei, inclusive o georreferenciamento quando obrigatório.',
  'Sendo casado(a) ou vivendo em união estável, o(a) cônjuge ou companheiro(a) deverá assinar ou anuir por escrito, nos termos do art. 1.647 do Código Civil.',
  'A responsabilidade pela veracidade das informações prestadas é de quem as prestou, devendo a IMOBILIÁRIA esclarecer ao cliente, com prudência, tudo o que souber sobre a segurança e o risco do negócio (art. 723 do Código Civil).',
].map((t) => t.replace('{{PAPEL}}', papel))];

// ---------- modelos ----------
const COM_PROP = (p) => [
  ['Objeto', [`Por este instrumento, o(a) PROPRIETÁRIO(A) autoriza a IMOBILIÁRIA a promover a intermediação para a venda do ${IMOVEL}`, 'Valor pretendido para a venda: {{valor}} ({{valor_extenso}}), podendo ser negociado conforme as propostas recebidas, desde que o(a) PROPRIETÁRIO(A) as aceite expressamente.']],
];
const M = {
  autorizacao: {
    titulo: 'Autorização de Venda de Imóvel (sem exclusividade)',
    resumo: 'O proprietário permite que a imobiliária ofereça o imóvel, sem exclusividade.',
    campos: [...PESSOA('prop', 'x').map((c) => c[0]), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'valor', 'comissao', 'prazo_dias', 'cauda_dias', 'ressalvas', 'local_data', 't1_nome', 't1_cpf', 't2_nome', 't2_cpf'],
    partes: [pessoa('prop', 'PROPRIETÁRIO(A)'), IMOBILIARIA('IMOBILIÁRIA')],
    abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE AUTORIZAÇÃO DE VENDA E INTERMEDIAÇÃO IMOBILIÁRIA, regido pelos arts. 722 a 729 do Código Civil, pela Lei nº 6.530/1978 e seu Decreto regulamentador nº 81.871/1978, mediante as cláusulas seguintes:',
    clausulas: [
      ...COM_PROP(),
      ['Natureza não exclusiva', ['A presente autorização é concedida SEM EXCLUSIVIDADE. O(A) PROPRIETÁRIO(A) pode autorizar outros corretores e pode vender o IMÓVEL diretamente, sem que, nesses casos, seja devida comissão à IMOBILIÁRIA, salvo se o comprador tiver sido apresentado ou apontado pela IMOBILIÁRIA durante a vigência.', 'Obriga-se o(a) PROPRIETÁRIO(A) a comunicar à IMOBILIÁRIA, em até 48 horas, a venda do IMÓVEL por outro meio, para a retirada da divulgação.']],
      ['Prazo', ['A autorização vigora por {{prazo_dias}} dias a contar da assinatura, podendo ser renovada somente por escrito.', 'Se, em até {{cauda_dias}} dias após o término ou a rescisão, o IMÓVEL for vendido a pessoa que a IMOBILIÁRIA apresentou ao(à) PROPRIETÁRIO(A) durante a vigência, a comissão será devida (art. 727 do Código Civil).']],
      ['Comissão', ['A IMOBILIÁRIA fará jus à comissão de {{comissao}}% (por cento) sobre o valor efetivo da venda.', 'A comissão é devida quando o resultado útil da intermediação for alcançado, isto é, quando as partes firmarem proposta aceita, promessa ou contrato de compra e venda, ou quando for pago o sinal, ainda que o negócio depois não se conclua por arrependimento das partes (art. 725 do Código Civil), e será paga proporcionalmente ao que o(a) PROPRIETÁRIO(A) for recebendo, ou de uma só vez no ato do primeiro recebimento, conforme combinado por escrito.', 'Não será devida comissão se o negócio não se realizar por culpa exclusiva da IMOBILIÁRIA.']],
      ['Obrigações da IMOBILIÁRIA', ['Divulgar o IMÓVEL, receber e conduzir visitas, apresentar ao(à) PROPRIETÁRIO(A) todas as propostas recebidas, prestar informações sobre o andamento e auxiliar na regularização da documentação, agindo com diligência e prudência.', 'Guardar sigilo sobre os dados do(a) PROPRIETÁRIO(A) e não fazer oferta em nome dele(a) sem autorização expressa.']],
      ['Obrigações do(a) PROPRIETÁRIO(A)', ['Fornecer informações verdadeiras e os documentos necessários, permitir visitas previamente combinadas e comunicar à IMOBILIÁRIA qualquer proposta que receber diretamente.']],
      DOCS('PROPRIETÁRIO'),
      ['Divulgação', ['O(A) PROPRIETÁRIO(A) autoriza a IMOBILIÁRIA a fotografar o IMÓVEL, instalar placas e divulgá-lo em portais, redes sociais e outros meios, sem divulgar dados pessoais do(a) PROPRIETÁRIO(A).']],
      ['Despesas', ['As despesas de divulgação correm por conta da IMOBILIÁRIA. Impostos (ITBI), escritura, registro e certidões do negócio correm por conta do comprador, salvo ajuste diverso; os débitos do IMÓVEL anteriores à entrega da posse correm por conta do(a) PROPRIETÁRIO(A).']],
      ['Rescisão', ['Qualquer parte pode encerrar a autorização, mediante aviso por escrito com 5 (cinco) dias de antecedência, ficando ressalvada a comissão por negócios já encaminhados na forma acima.']],
      LGPD, FINAIS(),
    ],
    assinam: ['prop', 'imobiliaria'],
  },
};

M.exclusividade = {
  titulo: 'Autorização de Venda de Imóvel com Exclusividade',
  resumo: 'Só a imobiliária pode vender, por prazo certo.',
  campos: M.autorizacao.campos.concat(['relatorio_dias']),
  partes: M.autorizacao.partes,
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE AUTORIZAÇÃO DE VENDA COM EXCLUSIVIDADE E INTERMEDIAÇÃO IMOBILIÁRIA, regido pelos arts. 722 a 729 do Código Civil, pela Lei nº 6.530/1978 e pelo Decreto nº 81.871/1978, mediante as cláusulas seguintes:',
  clausulas: [
    ...COM_PROP(),
    ['Exclusividade e prazo certo', ['O(A) PROPRIETÁRIO(A) concede à IMOBILIÁRIA a EXCLUSIVIDADE na intermediação da venda do IMÓVEL pelo prazo determinado de {{prazo_dias}} dias, a contar da assinatura. Durante esse prazo, o(a) PROPRIETÁRIO(A) não oferecerá o IMÓVEL por si nem por outro corretor ou imobiliária, e encaminhará à IMOBILIÁRIA todo interessado que o procurar.', 'Havendo exclusividade ajustada por escrito, a IMOBILIÁRIA terá direito à remuneração integral se o negócio for realizado durante o prazo, ainda que sem a sua mediação, salvo se o(a) PROPRIETÁRIO(A) comprovar a inércia ou a ociosidade da IMOBILIÁRIA (art. 726 do Código Civil).', 'Concluído o negócio após o prazo com pessoa apresentada ou apontada pela IMOBILIÁRIA durante a vigência, ou em até {{cauda_dias}} dias após o término, a comissão também será devida (art. 727 do Código Civil).']],
    ['Plano de divulgação e prestação de contas', ['Em contrapartida, a IMOBILIÁRIA compromete-se a: (i) anunciar o IMÓVEL com fotos e descrição em, no mínimo, portais imobiliários e redes sociais; (ii) instalar placa quando permitido; (iii) realizar as visitas agendadas; e (iv) enviar ao(à) PROPRIETÁRIO(A), a cada {{relatorio_dias}} dias, relatório simples com visitas, propostas e retornos do mercado.']],
    ['Comissão', ['A IMOBILIÁRIA fará jus à comissão de {{comissao}}% (por cento) sobre o valor efetivo da venda, devida quando as partes firmarem proposta aceita, promessa ou contrato de compra e venda, ou quando for pago o sinal, ainda que o negócio depois não se conclua por arrependimento das partes (art. 725 do Código Civil), e paga no ato do primeiro recebimento pelo(a) PROPRIETÁRIO(A), salvo ajuste diverso por escrito.']],
    ['Preço e propostas', ['O preço pretendido é de {{valor}} ({{valor_extenso}}). Qualquer proposta será levada ao(à) PROPRIETÁRIO(A), a quem cabe a decisão final de aceitar, recusar ou contrapropor.', 'Se o(a) PROPRIETÁRIO(A) recusar proposta que atenda integralmente às condições de preço e pagamento por ele(a) fixadas por escrito, a comissão será devida como se o negócio tivesse sido concluído.']],
    ['Obrigações do(a) PROPRIETÁRIO(A)', ['Fornecer informações verdadeiras e documentos necessários, permitir visitas combinadas, não fazer reformas relevantes sem avisar e comunicar imediatamente qualquer contato recebido de interessados.']],
    DOCS('PROPRIETÁRIO'),
    ['Divulgação', ['O(A) PROPRIETÁRIO(A) autoriza fotografias, placas e anúncios do IMÓVEL em quaisquer meios, sem divulgação de seus dados pessoais.']],
    ['Despesas', ['As despesas de divulgação correm por conta da IMOBILIÁRIA. ITBI, escritura, registro e certidões do negócio correm por conta do comprador, salvo ajuste diverso; os débitos do IMÓVEL anteriores à entrega da posse correm por conta do(a) PROPRIETÁRIO(A).']],
    ['Rescisão', ['A exclusividade não pode ser revogada antes do prazo sem justo motivo. Havendo descumprimento grave pela IMOBILIÁRIA (inércia comprovada, falta de divulgação ou de prestação de contas após notificação por escrito sem solução em 10 dias), o(a) PROPRIETÁRIO(A) poderá rescindir sem ônus. A rescisão imotivada pelo(a) PROPRIETÁRIO(A) obriga ao pagamento da comissão se o IMÓVEL for vendido durante o prazo original.']],
    LGPD, FINAIS(),
  ],
  assinam: ['prop', 'imobiliaria'],
};
M.compra_venda = {
  titulo: 'Instrumento Particular de Promessa de Compra e Venda de Imóvel',
  resumo: 'Vendedor e comprador acertam o negócio, com a imobiliária como intermediadora.',
  campos: [...PESSOA('vend', 'x').map((c) => c[0]), ...PESSOA('comp', 'x').map((c) => c[0]), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'valor', 'sinal', 'forma_pagamento', 'prazo_escritura', 'data_posse', 'venda_tipo', 'ressalvas', 'multa', 'comissao', 'comissao_pagador', 'local_data', 't1_nome', 't1_cpf', 't2_nome', 't2_cpf'],
  partes: [pessoa('vend', 'PROMITENTE VENDEDOR(A)'), pessoa('comp', 'PROMITENTE COMPRADOR(A)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente INSTRUMENTO PARTICULAR DE PROMESSA DE COMPRA E VENDA DE IMÓVEL, com intermediação imobiliária, nos termos dos arts. 481 e seguintes e 463 e seguintes do Código Civil, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`O(A) PROMITENTE VENDEDOR(A) promete vender ao(à) PROMITENTE COMPRADOR(A), que promete comprar, o ${IMOVEL}`, 'A venda é feita em caráter {{venda_tipo}}: sendo "ad corpus", as áreas e medidas são meramente enunciativas e não dão direito a complemento ou abatimento de preço; sendo "ad mensuram", aplica-se o art. 500 do Código Civil.', 'O IMÓVEL é adquirido no estado de conservação em que se encontra, tendo o(a) COMPRADOR(A) declarado que o visitou e conhece suas condições.']],
    ['Preço e forma de pagamento', ['O preço total é de {{valor}} ({{valor_extenso}}).', 'A título de sinal e princípio de pagamento (arras confirmatórias, art. 417 do Código Civil), o(a) COMPRADOR(A) paga neste ato {{sinal}} ({{sinal_extenso}}), cuja quitação será dada em recibo próprio.', 'O saldo será pago da seguinte forma: {{forma_pagamento}}.', 'Se o saldo depender de financiamento, a recusa do crédito por culpa do(a) COMPRADOR(A) não o(a) exime das penalidades deste contrato.']],
    ['Escritura, registro e posse', ['A escritura pública de compra e venda, exigida por lei nos negócios de valor superior a 30 (trinta) salários mínimos (art. 108 do Código Civil), será lavrada em até {{prazo_escritura}} dias, após a apresentação de toda a documentação e a quitação das parcelas devidas, em cartório escolhido pelo(a) COMPRADOR(A), que providenciará o registro na matrícula.', 'A posse será transferida em: {{data_posse}}.', 'ITBI, escritura, registro, certidões e demais despesas da transferência correm por conta do(a) COMPRADOR(A). IPTU/ITR, condomínio, água, energia e demais débitos relativos ao IMÓVEL até a data da transferência da posse correm por conta do(a) VENDEDOR(A).']],
    ['Declarações do(a) vendedor(a)', ['O(A) VENDEDOR(A) declara ser legítimo(a) titular do IMÓVEL, livre e desembaraçado de ônus, dívidas, penhoras, ações e restrições, ressalvado o seguinte: {{ressalvas}}, e responde pela evicção (arts. 447 e seguintes do Código Civil). Sendo casado(a) ou em união estável, o(a) cônjuge ou companheiro(a) comparece ou anui por escrito (art. 1.647 do Código Civil).', 'Tratando-se de imóvel rural, o(a) VENDEDOR(A) fornecerá CCIR, ITR quitado, CAR e, quando exigível, georreferenciamento certificado (Lei nº 10.267/2001), e as partes observarão as restrições legais de aquisição por estrangeiros (Lei nº 5.709/1971), se aplicáveis.']],
    ['Inadimplemento', ['Se o(a) COMPRADOR(A) desistir ou der causa à rescisão, perderá o sinal em favor do(a) VENDEDOR(A). Se o(a) VENDEDOR(A) desistir ou der causa à rescisão, devolverá o sinal em dobro, corrigido monetariamente (art. 418 do Código Civil). Havendo valores além do sinal já pagos, a eles se aplica o art. 413 do Código Civil.', 'O atraso em qualquer pagamento sujeita a parte inadimplente a multa de {{multa}}% (por cento) sobre o valor em atraso, juros de 1% ao mês e correção monetária pelo IPCA, sem prejuízo da rescisão após notificação de 15 (quinze) dias sem purga da mora.', 'A multa referida acima não afasta o direito à execução específica da obrigação, quando cabível.']],
    ['Intermediação e comissão', ['A INTERMEDIADORA participou e aproximou as partes, fazendo jus à comissão de {{comissao}}% (por cento) sobre o preço da venda, a ser paga pelo(a) {{comissao_pagador}}, no ato do pagamento do sinal, ou conforme recibo próprio.', 'A comissão é devida mesmo que o negócio não se conclua por arrependimento de qualquer das partes (art. 725 do Código Civil), e não será devolvida em caso de rescisão por culpa das partes.', 'A INTERMEDIADORA não é parte na compra e venda e não garante o cumprimento das obrigações das partes, devendo, porém, prestar-lhes esclarecimentos sobre a segurança e o risco do negócio, nos termos do art. 723 do Código Civil.']],
    ['Irrevogabilidade e cessão', ['A presente promessa é celebrada em caráter irrevogável, ressalvado o disposto na cláusula de inadimplemento, e a cessão dos direitos pelo(a) COMPRADOR(A) depende de anuência escrita do(a) VENDEDOR(A).']],
    LGPD, FINAIS(),
  ],
  assinam: ['vend', 'comp', 'imobiliaria'],
};

const LOCACAO = (res) => ({
  titulo: res ? 'Contrato de Locação Residencial' : 'Contrato de Locação Não Residencial',
  resumo: res ? 'Aluguel de casa ou apartamento para morar (Lei do Inquilinato).' : 'Aluguel de imóvel para comércio, serviço ou outra atividade.',
  campos: [...PESSOA('loc', 'x').map((c) => c[0]), ...PESSOA('inq', 'x').map((c) => c[0]), ...PESSOA('fia', 'x').map((c) => c[0]), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'aluguel', 'dia_venc', 'prazo_meses', 'data_inicio', 'indice', 'multa_rescisao', 'adm', 'garantia', 'garantia_detalhe', ...(res ? [] : ['atividade']), 'local_data', 't1_nome', 't1_cpf', 't2_nome', 't2_cpf'],
  partes: [pessoa('loc', 'LOCADOR(A)'), pessoa('inq', 'LOCATÁRIO(A)'), pessoa('fia', 'FIADOR(A) (quando houver)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: `As partes abaixo qualificadas celebram o presente CONTRATO DE LOCAÇÃO ${res ? 'RESIDENCIAL' : 'NÃO RESIDENCIAL'}, regido pela Lei nº 8.245/1991 (Lei do Inquilinato) e, no que for omissa, pelo Código Civil, mediante as cláusulas seguintes:`,
  clausulas: [
    ['Objeto e destinação', [`O(A) LOCADOR(A) dá em locação ao(à) LOCATÁRIO(A) o ${IMOVEL}`, res ? 'O imóvel destina-se exclusivamente ao uso RESIDENCIAL do(a) LOCATÁRIO(A) e de sua família, vedada a mudança de destinação.' : 'O imóvel destina-se exclusivamente ao exercício da seguinte atividade: {{atividade}}, vedada a mudança de destinação sem consentimento escrito do(a) LOCADOR(A). Alvarás, licenças, alvará de funcionamento e adequações exigidas para a atividade são de responsabilidade do(a) LOCATÁRIO(A).']],
    ['Prazo', ['A locação é por prazo determinado de {{prazo_meses}} meses, com início em {{data_inicio}}, findando-se independentemente de notificação ao final do prazo.', res ? 'Findo o prazo, se o(a) LOCATÁRIO(A) permanecer no imóvel por mais de 30 dias sem oposição do(a) LOCADOR(A), a locação prorroga-se por prazo indeterminado, mantidas as demais cláusulas (art. 46, § 1º, da Lei nº 8.245/1991).' : 'Findo o prazo, se o(a) LOCATÁRIO(A) permanecer no imóvel por mais de 30 dias sem oposição do(a) LOCADOR(A), a locação prorroga-se por prazo indeterminado. Se preenchidos os requisitos do art. 51 da Lei nº 8.245/1991 (contrato escrito por prazo determinado, prazo mínimo ininterrupto de 5 anos somando-se contratos e exploração do mesmo ramo por 3 anos), o(a) LOCATÁRIO(A) poderá pedir a renovação judicial, exercida no prazo legal.']],
    ['Aluguel e forma de pagamento', ['O aluguel mensal é de {{aluguel}} ({{aluguel_extenso}}), vencendo todo dia {{dia_venc}} do mês seguinte ao vencido, pago por boleto, PIX ou transferência para a conta indicada pela ADMINISTRADORA {{emp_pix}}, sendo o comprovante a prova do pagamento.', 'Os aluguéis serão reajustados a cada 12 (doze) meses, pelo índice {{indice}} ou, na sua extinção, por outro que o substitua, respeitada a periodicidade mínima anual (Lei nº 10.192/2001).', 'O atraso sujeita o(a) LOCATÁRIO(A) a multa moratória de 10% (dez por cento) sobre o valor devido, juros de 1% ao mês e correção monetária pelo mesmo índice do reajuste, além de, em caso de cobrança, honorários advocatícios e custas.']],
    ['Encargos', ['Correm por conta do(a) LOCATÁRIO(A), a partir da entrega das chaves e até a devolução do imóvel: consumo de água, energia, gás, internet e telefone; IPTU/TRSD e demais taxas municipais; condomínio ordinário (se houver); e o seguro contra incêndio, quando exigido.', 'O(A) LOCATÁRIO(A) deve apresentar os comprovantes de quitação sempre que solicitado, e a falta de pagamento de qualquer encargo caracteriza descumprimento contratual.', 'As despesas extraordinárias de condomínio e as obras estruturais correm por conta do(a) LOCADOR(A), nos termos da lei.']],
    ['Administração e intermediação', ['O(A) LOCADOR(A) contrata a ADMINISTRADORA para receber os aluguéis e encargos, repassando-os ao(à) LOCADOR(A) após a dedução da taxa de administração de {{adm}}% (por cento) do valor do aluguel efetivamente recebido, além das despesas autorizadas, prestando contas mensais. A taxa de intermediação da locação é de um aluguel, a cargo do(a) LOCADOR(A), salvo ajuste diverso por escrito.']],
    ['Garantia', ['Para garantia das obrigações, o(a) LOCATÁRIO(A) oferece a seguinte garantia, única, nos termos do art. 37 da Lei nº 8.245/1991: {{garantia}} — {{garantia_detalhe}}.', 'Sendo fiança, o(a) FIADOR(A) responde solidariamente por todas as obrigações do contrato, inclusive nas prorrogações por prazo indeterminado, até a efetiva entrega das chaves, renunciando expressamente aos benefícios de ordem, divisão e exoneração (arts. 827, 835 e 838 do Código Civil e art. 39 da Lei nº 8.245/1991), e o(a) cônjuge do(a) FIADOR(A) deve anuir por escrito (art. 1.647 do Código Civil).', 'Sendo caução em dinheiro, o valor, limitado a 3 (três) aluguéis, será depositado em caderneta de poupança e devolvido ao final, com os rendimentos, após a vistoria e a quitação dos débitos (art. 38 da Lei nº 8.245/1991).']],
    ['Conservação, vistoria e benfeitorias', ['O imóvel é entregue conforme o laudo de vistoria assinado pelas partes, que passa a integrar este contrato, e deve ser devolvido nas mesmas condições, salvo o desgaste natural do uso.', 'Os pequenos reparos de conservação (pintura interna, fechaduras, torneiras, instalações elétricas e hidráulicas de uso, vidros) são do(a) LOCATÁRIO(A). As benfeitorias necessárias, ainda que não autorizadas, são indenizáveis; as úteis só se autorizadas por escrito; as voluptuárias não são indenizáveis e poderão ser retiradas desde que sem danos (arts. 35 e 36 da Lei nº 8.245/1991).', 'Danos e débitos apurados na devolução serão pagos pelo(a) LOCATÁRIO(A) antes da entrega das chaves ou descontados da garantia.']],
    ['Sublocação, cessão e uso', ['É vedada a sublocação, total ou parcial, a cessão ou o empréstimo do imóvel sem consentimento prévio e escrito do(a) LOCADOR(A) (art. 13 da Lei nº 8.245/1991). O(A) LOCATÁRIO(A) deve respeitar as normas do condomínio e da vizinhança e permitir vistorias com aviso prévio.']],
    ['Rescisão antecipada e multa', ['Se o(a) LOCATÁRIO(A) devolver o imóvel antes do fim do prazo, pagará multa de {{multa_rescisao}} aluguéis vigentes, reduzida proporcionalmente ao tempo já cumprido do contrato (art. 4º da Lei nº 8.245/1991). A multa não é devida se a devolução decorrer de transferência de emprego, nos termos do parágrafo único do art. 4º, mediante notificação prévia de 30 dias.', 'Se o(a) LOCADOR(A) pedir o imóvel antes do fim do prazo, pagará a mesma multa, salvo nos casos legais de retomada.', 'A falta de pagamento ou o descumprimento contratual autoriza a rescisão e a ação de despejo, na forma da lei.']],
    ['Venda do imóvel', ['Em caso de venda, cessão ou doação do imóvel durante a locação, o(a) LOCATÁRIO(A) tem direito de preferência, nos termos dos arts. 27 e seguintes da Lei nº 8.245/1991. Para que a locação seja respeitada pelo adquirente, este contrato deve conter cláusula de vigência e estar averbado na matrícula do imóvel (art. 8º da mesma lei).']],
    ['Devolução', ['Ao desocupar, o(a) LOCATÁRIO(A) comunicará a ADMINISTRADORA por escrito, agendará a vistoria, apresentará as contas de consumo quitadas e entregará as chaves, só se considerando entregue o imóvel após a vistoria e o recebimento das chaves.']],
    LGPD, FINAIS(),
  ],
  assinam: ['loc', 'inq', 'fia', 'imobiliaria'],
});
M.locacao_res = LOCACAO(true);
M.locacao_nres = LOCACAO(false);

M.avaliacao = {
  titulo: 'Contrato de Prestação de Serviços de Avaliação de Imóvel',
  resumo: 'Parecer de avaliação mercadológica do valor do imóvel.',
  campos: [...PESSOA('cont', 'x').map((c) => c[0]), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'finalidade', 'honorarios', 'prazo_entrega', 'validade_dias', 'local_data', 't1_nome', 't1_cpf', 't2_nome', 't2_cpf'],
  partes: [pessoa('cont', 'CONTRATANTE'), IMOBILIARIA('CONTRATADA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE AVALIAÇÃO MERCADOLÓGICA DE IMÓVEL, regido pelos arts. 593 e seguintes do Código Civil, pela Lei nº 6.530/1978, pelo Decreto nº 81.871/1978 e pela Resolução COFECI nº 957/2006, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`A CONTRATADA prestará o serviço de avaliação mercadológica, mediante Parecer Técnico de Avaliação Mercadológica (PTAM), do ${IMOVEL}`, 'A finalidade da avaliação é: {{finalidade}}. O parecer só deve ser usado para essa finalidade.']],
    ['Natureza e limites do parecer', ['O PTAM expressa a opinião fundamentada do corretor de imóveis responsável sobre o valor provável de mercado do IMÓVEL, por método comparativo de dados de mercado, vistoria do imóvel e pesquisa de ofertas e vendas semelhantes, em data-base determinada.', 'O parecer NÃO é laudo de avaliação de engenharia ou arquitetura nos moldes da ABNT NBR 14653, não substitui perícia judicial nem avaliação exigida por instituições financeiras ou órgãos públicos que demandem profissional habilitado em engenharia/arquitetura, e não garante que o IMÓVEL será vendido, alugado ou financiado pelo valor indicado.']],
    ['Honorários', ['Pelos serviços, a CONTRATANTE pagará à CONTRATADA honorários fixos de {{honorarios}} ({{honorarios_extenso}}), no ato da assinatura ou conforme combinado por escrito, sendo devidos independentemente do resultado da avaliação e de qualquer futura venda ou locação.', 'A avaliação não gera comissão de corretagem. Caso a CONTRATANTE queira posteriormente contratar a intermediação do IMÓVEL, isso dependerá de contrato próprio.']],
    ['Prazo e validade', ['A CONTRATADA entregará o parecer em até {{prazo_entrega}} dias úteis contados da vistoria e do recebimento dos documentos. O parecer tem validade de {{validade_dias}} dias da data-base, por oscilações naturais do mercado.']],
    ['Obrigações da CONTRATANTE', ['Garantir o acesso ao IMÓVEL em data combinada; fornecer matrícula, planta, IPTU/ITR, CCIR (se rural), e informar com veracidade benfeitorias, reformas, ônus, ações, problemas estruturais e demais fatores que influenciem o valor.', 'A CONTRATADA não responde por informações incorretas ou omitidas pela CONTRATANTE, nem por vícios ocultos que não possam ser constatados em vistoria visual comum.']],
    ['Obrigações da CONTRATADA', ['Executar o serviço com independência, imparcialidade e diligência, declarando no parecer não ter interesse na venda do IMÓVEL em condições que comprometam a avaliação, apontar as fontes e a metodologia usadas, e guardar sigilo sobre os dados da CONTRATANTE.']],
    ['Rescisão', ['Qualquer parte pode rescindir mediante aviso por escrito. Se a vistoria já tiver sido realizada, os honorários serão devidos proporcionalmente ao trabalho executado, no mínimo 50% (cinquenta por cento).']],
    LGPD, FINAIS(),
  ],
  assinam: ['cont', 'imobiliaria'],
};

// ===== modelos adicionais =====
const P = (p) => PESSOA(p, 'x').map((c) => c[0]);
const IMV = ['imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro'];
const ASS = ['local_data', 't1_nome', 't1_cpf', 't2_nome', 't2_cpf'];
const IMOV2 = 'Imóvel 2: {{imovel2_desc}}, situado em {{imovel2_end}}, matriculado sob o nº {{imovel2_matricula}} (doravante "IMÓVEL 2").';

M.proposta_compra = {
  titulo: 'Proposta de Compra de Imóvel',
  resumo: 'O interessado formaliza, por escrito, quanto oferece e como pretende pagar.',
  campos: [...P('comp'), ...P('vend'), ...IMV, 'valor', 'sinal', 'forma_pagamento', 'validade_proposta', 'data_posse', 'comissao', 'comissao_pagador', ...ASS],
  partes: [pessoa('comp', 'PROPONENTE (COMPRADOR[A])'), pessoa('vend', 'PROPRIETÁRIO(A) (VENDEDOR[A])'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'O(A) PROPONENTE apresenta, por intermédio da INTERMEDIADORA, a presente PROPOSTA DE COMPRA, nos termos dos arts. 427 a 435 do Código Civil, mediante as condições seguintes:',
  clausulas: [
    ['Objeto', [`O(A) PROPONENTE propõe comprar o ${IMOVEL}`]],
    ['Preço e forma de pagamento', ['Valor oferecido: {{valor}} ({{valor_extenso}}).', 'Sinal e princípio de pagamento (arras): {{sinal}} ({{sinal_extenso}}), a ser pago em até 2 (dois) dias após a aceitação, mediante recibo.', 'Saldo e forma de pagamento: {{forma_pagamento}}.', 'Se o pagamento depender de financiamento bancário, a aprovação do crédito é condição do negócio e o(a) PROPONENTE declara ter ciência de que a avaliação do banco pode diferir do preço ofertado.']],
    ['Validade e aceitação', ['Esta proposta é irrevogável e obriga o(a) PROPONENTE por {{validade_proposta}} dias a contar de sua assinatura (art. 427 do Código Civil). Aceita por escrito pelo(a) PROPRIETÁRIO(A) dentro desse prazo, as partes assinarão o contrato de promessa de compra e venda em até 5 (cinco) dias. Não aceita no prazo, a proposta perde a eficácia, sem direito a qualquer indenização.']],
    ['Posse e documentos', ['Entrega da posse: {{data_posse}}.', 'O(A) PROPRIETÁRIO(A) apresentará matrícula atualizada, certidões negativas e comprovantes de quitação de IPTU/ITR e condomínio, e declara que o IMÓVEL está livre de ônus, salvo o que informar por escrito.']],
    ['Comissão', ['A comissão de corretagem é de {{comissao}}% sobre o valor da venda, a cargo do(a) {{comissao_pagador}}, devida com a aceitação da proposta ou o pagamento do sinal, ainda que o negócio depois não se conclua por arrependimento das partes (art. 725 do Código Civil).']],
    ['Aceite do(a) proprietário(a)', ['O(A) PROPRIETÁRIO(A), ao assinar abaixo, declara ter lido e ACEITA integralmente esta proposta, comprometendo-se a firmar o contrato definitivo nas condições acima.']],
    LGPD, FINAIS(),
  ],
  assinam: ['comp', 'vend', 'imobiliaria'],
};

M.recibo_sinal = {
  titulo: 'Recibo de Sinal e Princípio de Pagamento (Arras)',
  resumo: 'Comprovante do sinal pago na compra de um imóvel.',
  campos: [...P('comp'), ...P('vend'), ...IMV, 'valor', 'sinal', 'forma_pagamento', 'forma_recebimento', 'data_pgto', ...ASS],
  partes: [pessoa('vend', 'RECEBEDOR(A) (VENDEDOR[A])'), pessoa('comp', 'PAGADOR(A) (COMPRADOR[A])'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'O(A) RECEBEDOR(A) declara, para todos os fins de direito, que recebeu do(a) PAGADOR(A) a quantia abaixo, a título de SINAL E PRINCÍPIO DE PAGAMENTO (arras confirmatórias, arts. 417 a 420 do Código Civil):',
  clausulas: [
    ['Valor recebido', ['Valor do sinal: {{sinal}} ({{sinal_extenso}}), recebido em {{data_pgto}}, por {{forma_recebimento}}, dando-se plena e geral quitação do valor recebido.']],
    ['Negócio a que se refere', [`O sinal refere-se à compra do ${IMOVEL}`, 'Preço total ajustado: {{valor}} ({{valor_extenso}}). Saldo e forma de pagamento: {{forma_pagamento}}.']],
    ['Efeitos do sinal', ['O sinal é parte do preço. Se o(a) PAGADOR(A) desistir, perde o valor dado; se o(a) RECEBEDOR(A) desistir ou der causa à rescisão, devolverá o sinal em dobro, corrigido monetariamente (art. 418 do Código Civil). O contrato definitivo de promessa de compra e venda será firmado em até 5 (cinco) dias.']],
    LGPD, FINAIS(false),
  ],
  assinam: ['vend', 'comp', 'imobiliaria'],
};

M.recibo_aluguel = {
  titulo: 'Recibo de Aluguel',
  resumo: 'Comprovante de pagamento do aluguel de um mês.',
  campos: [...P('loc'), ...P('inq'), 'imovel_desc', 'imovel_end', 'aluguel', 'mes_ref', 'data_pgto', 'forma_recebimento', 'encargos_valor', ...ASS],
  partes: [pessoa('loc', 'LOCADOR(A)'), pessoa('inq', 'LOCATÁRIO(A)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: 'Declaramos ter recebido do(a) LOCATÁRIO(A) a importância abaixo, referente ao aluguel do imóvel locado, na forma da Lei nº 8.245/1991:',
  clausulas: [
    ['Pagamento', ['Valor do aluguel de {{mes_ref}}: {{aluguel}} ({{aluguel_extenso}}); encargos/outros valores pagos junto: {{encargos_valor}}.', 'Recebido em {{data_pgto}}, por {{forma_recebimento}}, dando-se quitação do valor recebido.']],
    ['Imóvel', ['Imóvel: {{imovel_desc}}, situado em {{imovel_end}}.', 'Este recibo comprova apenas o pagamento aqui descrito e não quita períodos anteriores ou posteriores, nem outros débitos eventualmente existentes. A quitação de um mês não presume a de meses anteriores.']],
  ],
  assinam: ['imobiliaria'],
};

M.recibo_comissao = {
  titulo: 'Recibo de Comissão de Corretagem',
  resumo: 'A imobiliária comprova o recebimento da comissão.',
  campos: [...P('cont'), ...IMV, 'valor', 'comissao', 'referente', 'data_pgto', 'forma_recebimento', ...ASS],
  partes: [pessoa('cont', 'PAGADOR(A)'), IMOBILIARIA('RECEBEDORA')],
  abertura: 'A RECEBEDORA declara ter recebido do(a) PAGADOR(A) a importância abaixo, a título de comissão de corretagem (arts. 722 a 729 do Código Civil e Lei nº 6.530/1978):',
  clausulas: [
    ['Valor', ['Valor recebido: {{valor}} ({{valor_extenso}}), em {{data_pgto}}, por {{forma_recebimento}}, dando-se plena quitação do valor recebido.']],
    ['Referência', ['Refere-se à intermediação: {{referente}} (comissão de {{comissao}}%).', `Imóvel: {{imovel_desc}}, situado em {{imovel_end}}.`]],
  ],
  assinam: ['imobiliaria'],
};

M.locacao_temporada = {
  titulo: 'Contrato de Locação por Temporada',
  resumo: 'Aluguel de curta duração (até 90 dias), para férias, eventos ou obras.',
  campos: [...P('loc'), ...P('inq'), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'periodo_ini', 'periodo_fim', 'valor_temp', 'caucao', 'lotacao', 'finalidade_temp', 'multa_rescisao', 'adm', ...ASS],
  partes: [pessoa('loc', 'LOCADOR(A)'), pessoa('inq', 'LOCATÁRIO(A)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE LOCAÇÃO POR TEMPORADA, regido pelos arts. 48 a 50 da Lei nº 8.245/1991 (Lei do Inquilinato), mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto e finalidade', [`O(A) LOCADOR(A) dá em locação por temporada ao(à) LOCATÁRIO(A) o ${IMOVEL}`, 'A locação destina-se exclusivamente a: {{finalidade_temp}} (por exemplo, lazer, férias, eventos, reforma da residência do locatário), sendo vedado outro uso.']],
    ['Prazo', ['A locação é por prazo certo, de {{periodo_ini}} a {{periodo_fim}}, não superior a 90 (noventa) dias (art. 48 da Lei nº 8.245/1991), encerrando-se na data final independentemente de aviso. A permanência após o fim sem oposição não converte a locação em contrato por prazo indeterminado com direito a renovação.']],
    ['Preço e pagamento', ['O valor total da temporada é de {{valor_temp}} ({{valor_temp_extenso}}), podendo ser cobrado antecipadamente, assim como os encargos (art. 49 da Lei nº 8.245/1991).', 'Caução (garantia contra danos e débitos de consumo): {{caucao}} ({{caucao_extenso}}), devolvida em até 7 (sete) dias após a vistoria de saída, descontados os danos e débitos comprovados.']],
    ['Lotação e uso', ['Fica limitada a {{lotacao}} pessoas. É vedada sublocação, festas não autorizadas, animais sem consentimento e perturbação do sossego, devendo ser respeitado o regulamento do condomínio e da vizinhança.']],
    ['Entrega, vistoria e devolução', ['O imóvel e os bens que o guarnecem são entregues conforme vistoria assinada na entrada e devem ser devolvidos no mesmo estado, na data final, limpos e com as chaves. Danos e extravios serão ressarcidos pelo(a) LOCATÁRIO(A).']],
    ['Encargos e despesas', ['Salvo ajuste em contrário, as contas de consumo extraordinário, o IPTU e as taxas ordinárias do condomínio são do(a) LOCADOR(A); o(a) LOCATÁRIO(A) paga o consumo que exceder o razoável e as despesas decorrentes do seu uso.']],
    ['Rescisão e multa', ['Havendo desistência do(a) LOCATÁRIO(A), serão retidos {{multa_rescisao}}% do valor total a título de multa compensatória, devolvendo-se o restante. Descumprida qualquer cláusula, o(a) LOCADOR(A) poderá rescindir e reaver o imóvel, sendo devida a multa e a reparação de danos.']],
    ['Intermediação', ['A INTERMEDIADORA fez a aproximação das partes e fará jus à comissão de {{adm}}% sobre o valor total da temporada, a cargo do(a) LOCADOR(A), salvo ajuste diverso por escrito.']],
    LGPD, FINAIS(),
  ],
  assinam: ['loc', 'inq', 'imobiliaria'],
};

M.adm_locacao = {
  titulo: 'Contrato de Administração e Autorização para Locação de Imóvel',
  resumo: 'O proprietário contrata a imobiliária para alugar e administrar o imóvel.',
  campos: [...P('prop'), ...IMV, 'aluguel', 'adm', 'comissao_loc', 'prazo_meses', 'indice', 'dia_repasse', 'garantia', 'ressalvas', ...ASS],
  partes: [pessoa('prop', 'PROPRIETÁRIO(A)/LOCADOR(A)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE ADMINISTRAÇÃO E AUTORIZAÇÃO PARA LOCAÇÃO DE IMÓVEL, regido pelos arts. 653 e seguintes e 722 a 729 do Código Civil, pela Lei nº 6.530/1978 e pela Lei nº 8.245/1991, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`O(A) PROPRIETÁRIO(A) autoriza a ADMINISTRADORA a divulgar, intermediar a locação e administrar o ${IMOVEL}`, 'Aluguel mensal pretendido: {{aluguel}} ({{aluguel_extenso}}), que poderá ser ajustado conforme o mercado, mediante aprovação do(a) PROPRIETÁRIO(A). Garantias aceitas: {{garantia}}.']],
    ['Poderes', ['A ADMINISTRADORA poderá: selecionar e analisar candidatos, preparar e assinar contratos de locação em nome do(a) PROPRIETÁRIO(A), fazer vistorias de entrada e saída, receber aluguéis e encargos, cobrar inadimplentes, reajustar o aluguel conforme o índice {{indice}}, contratar pequenos reparos de urgência e pagar despesas autorizadas, prestando contas.', 'Reformas, ações judiciais e despesas extraordinárias acima de valor razoável dependem de autorização prévia do(a) PROPRIETÁRIO(A). A ADMINISTRADORA não é fiadora do locatário.']],
    ['Remuneração', ['Taxa de administração: {{adm}}% sobre o aluguel efetivamente recebido, mensalmente.', 'Intermediação da locação: {{comissao_loc}} (por exemplo, um aluguel integral, uma única vez) sobre o primeiro contrato e novos contratos, a ser descontada do primeiro repasse.', 'Eventuais despesas de cobrança e honorários judiciais correm por conta do(a) locatário(a) inadimplente e, na impossibilidade, do(a) PROPRIETÁRIO(A).']],
    ['Prestação de contas e repasse', ['A ADMINISTRADORA repassará o aluguel líquido ao(à) PROPRIETÁRIO(A) até o dia {{dia_repasse}} de cada mês, após o recebimento do locatário, enviando extrato mensal. Não se obriga ao repasse de valores não recebidos, salvo se tiver garantido o pagamento por escrito.']],
    ['Prazo e rescisão', ['O contrato vigora por {{prazo_meses}} meses, renovando-se por igual período se nenhuma parte se opuser por escrito com 30 dias de antecedência. Pode ser rescindido a qualquer tempo, com aviso de 30 dias, sem prejuízo das comissões e taxas já devidas e dos contratos de locação em curso, que a ADMINISTRADORA continuará administrando até seu fim, salvo acordo diverso.']],
    ['Obrigações do(a) proprietário(a)', ['Entregar o imóvel em condições de uso, manter IPTU e seguros em dia quando a seu cargo, fornecer documentos e informar qualquer fato que afete o imóvel. Ressalvas conhecidas: {{ressalvas}}.']],
    LGPD, FINAIS(),
  ],
  assinam: ['prop', 'imobiliaria'],
};

M.distrato_locacao = {
  titulo: 'Distrato de Contrato de Locação',
  resumo: 'Locador e locatário encerram a locação de comum acordo.',
  campos: [...P('loc'), ...P('inq'), 'imovel_desc', 'imovel_end', 'data_original', 'data_distrato', 'data_entrega', 'valor_acerto', 'forma_acerto', ...ASS],
  partes: [pessoa('loc', 'LOCADOR(A)'), pessoa('inq', 'LOCATÁRIO(A)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente DISTRATO DE LOCAÇÃO, por acordo mútuo (art. 9º, I, da Lei nº 8.245/1991 e art. 472 do Código Civil), mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', ['As partes firmaram, em {{data_original}}, contrato de locação do imóvel {{imovel_desc}}, situado em {{imovel_end}}, e resolvem encerrá-lo de comum acordo, em {{data_distrato}}.']],
    ['Entrega do imóvel', ['O(A) LOCATÁRIO(A) entregará o imóvel e as chaves em {{data_entrega}}, após vistoria de saída, sendo responsável por eventuais danos acima do desgaste natural e pelos consumos e encargos até a data da entrega.']],
    ['Acerto financeiro', ['Valor do acerto (aluguéis, encargos, multa, caução, conforme combinado): {{valor_acerto}} ({{valor_acerto_extenso}}). Forma: {{forma_acerto}}. A multa de rescisão antecipada {{multa_distrato}}.']],
    ['Quitação', ['Cumpridas as obrigações acima, as partes se dão mútua e plena quitação, nada mais havendo a reclamar quanto à locação, ressalvados débitos de consumo e encargos posteriores não conhecidos e danos ocultos que venham a ser verificados.']],
    LGPD, FINAIS(),
  ],
  assinam: ['loc', 'inq', 'imobiliaria'],
};
CAMPOS.multa_distrato = { k: 'multa_distrato', rotulo: 'Multa no distrato (ex.: fica dispensada / será de X aluguéis)', padrao: 'fica dispensada', tipo: 'texto' };
M.distrato_locacao.campos.push('multa_distrato');

M.distrato_compra = {
  titulo: 'Distrato de Promessa de Compra e Venda de Imóvel',
  resumo: 'Vendedor e comprador desfazem o negócio e acertam a devolução de valores.',
  campos: [...P('vend'), ...P('comp'), ...IMV, 'data_original', 'valor', 'valor_pago', 'retencao_pct', 'devolucao_forma', 'prazo_devolucao', 'comissao_distrato', ...ASS],
  partes: [pessoa('vend', 'VENDEDOR(A)'), pessoa('comp', 'COMPRADOR(A)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente DISTRATO, que obedece à mesma forma do contrato desfeito (art. 472 do Código Civil), mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`As partes firmaram, em {{data_original}}, promessa de compra e venda do ${IMOVEL}`, 'Resolvem, de comum acordo, desfazer o negócio, que fica sem efeito, bem como cancelar eventual procuração, posse ou registro dele decorrente.']],
    ['Valores pagos e devolução', ['Preço original: {{valor}}. Valores já pagos pelo(a) COMPRADOR(A): {{valor_pago}} ({{valor_pago_extenso}}).', 'Do valor pago, o(a) VENDEDOR(A) reterá {{retencao_pct}}% a título de despesas e compensação pela rescisão, observado o que a lei determinar para o tipo de negócio, e devolverá o restante {{devolucao_forma}}, em até {{prazo_devolucao}} dias.']],
    ['Devolução do imóvel', ['Se houve entrega da posse, o(a) COMPRADOR(A) devolverá o imóvel livre de pessoas e coisas, nas condições em que o recebeu, quitando taxas e tributos do período em que o ocupou.']],
    ['Comissão', ['Quanto à comissão da INTERMEDIADORA: {{comissao_distrato}}.']],
    ['Quitação', ['Cumpridas as obrigações acima, as partes se dão plena e mútua quitação, nada mais tendo a reclamar uma da outra quanto ao negócio desfeito.']],
    LGPD, FINAIS(),
  ],
  assinam: ['vend', 'comp', 'imobiliaria'],
};
CAMPOS.comissao_distrato = { k: 'comissao_distrato', rotulo: 'Comissão no distrato (ex.: mantida / devolvida / dispensada)', padrao: 'mantida, por já ter sido alcançado o resultado útil da intermediação (art. 725 do Código Civil)', tipo: 'texto' };

M.aditivo_locacao = {
  titulo: 'Aditivo de Prorrogação e Reajuste de Locação',
  resumo: 'Renova o prazo e/ou muda o aluguel de uma locação existente.',
  campos: [...P('loc'), ...P('inq'), ...P('fia'), 'imovel_desc', 'imovel_end', 'data_original', 'novo_aluguel', 'dia_venc', 'nova_vigencia', 'indice', 'alteracoes', ...ASS],
  partes: [pessoa('loc', 'LOCADOR(A)'), pessoa('inq', 'LOCATÁRIO(A)'), pessoa('fia', 'FIADOR(A) (quando houver)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: 'As partes abaixo qualificadas, que firmaram em {{data_original}} contrato de locação do imóvel {{imovel_desc}}, situado em {{imovel_end}}, celebram o presente ADITIVO, mediante as cláusulas seguintes:',
  clausulas: [
    ['Prorrogação', ['O prazo da locação fica prorrogado por mais {{nova_vigencia}}, mantidas as demais cláusulas.']],
    ['Novo aluguel', ['A partir da data da prorrogação, o aluguel mensal passa a ser de {{novo_aluguel}} ({{novo_aluguel_extenso}}), com vencimento todo dia {{dia_venc}}, reajustável anualmente pelo índice {{indice}}, respeitada a periodicidade mínima legal de 12 meses (Lei nº 10.192/2001).']],
    ['Outras alterações', ['{{alteracoes}}']],
    ['Garantia', ['O(A) FIADOR(A), se houver, declara estar ciente e de acordo com esta prorrogação e permanece responsável por todas as obrigações do contrato, inclusive neste período, renunciando ao benefício do art. 835 do Código Civil enquanto durar a locação, nos termos do contrato original.']],
    ['Ratificação', ['Ficam ratificadas todas as demais cláusulas e condições do contrato original que não tenham sido alteradas por este aditivo, que dele passa a fazer parte integrante.']],
    FINAIS(),
  ],
  assinam: ['loc', 'inq', 'fia', 'imobiliaria'],
};
CAMPOS.alteracoes = { k: 'alteracoes', rotulo: 'Outras alterações (escreva "Não há outras alterações." se não houver)', padrao: 'Não há outras alterações.', tipo: 'texto' };

M.vistoria = {
  titulo: 'Termo de Vistoria do Imóvel',
  resumo: 'Registra o estado do imóvel na entrada ou na saída do inquilino.',
  campos: [...P('inq'), 'imovel_desc', 'imovel_end', 'vistoria_tipo', 'data_vistoria', 'vistoria_itens', 'chaves', 'medidores', 'observacoes', ...ASS],
  partes: [pessoa('inq', 'LOCATÁRIO(A)'), IMOBILIARIA('ADMINISTRADORA')],
  abertura: 'Foi realizada a VISTORIA DE {{vistoria_tipo}} do imóvel abaixo, em {{data_vistoria}}, na forma dos arts. 22, V, e 23, III, da Lei nº 8.245/1991, com o seguinte resultado:',
  clausulas: [
    ['Imóvel', ['{{imovel_desc}}, situado em {{imovel_end}}.']],
    ['Estado de conservação', ['Descrição por cômodo e item (paredes, pintura, pisos, portas, janelas, instalações elétricas e hidráulicas, louças, armários, quintal etc.): {{vistoria_itens}}']],
    ['Chaves e medidores', ['Chaves entregues: {{chaves}}. Leitura dos medidores (água, energia, gás): {{medidores}}.']],
    ['Observações', ['{{observacoes}}']],
    ['Valor do termo', ['Este termo, assinado pelas partes e acompanhado de fotografias (anexas ou arquivadas pela ADMINISTRADORA), faz parte do contrato de locação. Na devolução do imóvel, ele será comparado com a vistoria de saída para apuração de eventuais reparos, observado o desgaste natural do uso.']],
  ],
  assinam: ['inq', 'imobiliaria'],
};
CAMPOS.vistoria_tipo = { k: 'vistoria_tipo', rotulo: 'Vistoria de (ENTRADA ou SAÍDA)', padrao: 'ENTRADA', tipo: 'texto' };
CAMPOS.vistoria_itens = { k: 'vistoria_itens', rotulo: 'Estado do imóvel (cômodo por cômodo)', padrao: '', tipo: 'texto' };
CAMPOS.observacoes = { k: 'observacoes', rotulo: 'Observações', padrao: 'Sem observações.', tipo: 'texto' };

M.parceria_corretores = {
  titulo: 'Contrato de Parceria entre Corretores (partilha de comissão)',
  resumo: 'Dois corretores ou imobiliárias dividem a comissão de um negócio.',
  campos: [...P('parc'), 'parc_creci', ...IMV, 'valor', 'comissao', 'divisao_pct', 'prazo_dias', 'forma_divisao', 'tipo_negocio', ...ASS],
  partes: [IMOBILIARIA('PARCEIRO(A) 1 — CAPTADOR(A) OU ADMINISTRADOR(A) DO IMÓVEL'), pessoa('parc', 'PARCEIRO(A) 2'), 'Registro do(a) PARCEIRO(A) 2 no CRECI sob o nº {{parc_creci}}'],
  abertura: 'As partes abaixo qualificadas, corretores de imóveis regularmente inscritos, celebram o presente CONTRATO DE PARCERIA PARA INTERMEDIAÇÃO IMOBILIÁRIA, nos termos dos arts. 722 a 729 do Código Civil e da Lei nº 6.530/1978, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`As partes unem esforços para a intermediação ({{tipo_negocio}}) do ${IMOVEL}`, 'Valor de referência do negócio: {{valor}} ({{valor_extenso}}).']],
    ['Comissão e divisão', ['A comissão total ajustada com o cliente é de {{comissao}}% sobre o valor do negócio, e será dividida entre os parceiros: {{divisao_pct}}% para o(a) PARCEIRO(A) 2 e o restante para o(a) PARCEIRO(A) 1. {{forma_divisao}}', 'A parte de cada parceiro é calculada sobre a comissão efetivamente recebida, líquida de impostos, e paga em até 5 (cinco) dias úteis do recebimento, por PIX ou transferência, com recibo.']],
    ['Responsabilidades', ['Cada parceiro age com lealdade e boa-fé, respeita a exclusividade eventualmente existente com o proprietário, não contata diretamente os clientes do outro para negociar sem aviso, e responde por seus atos e informações prestadas.', 'O parceiro que detém a autorização do imóvel conduz a documentação e o contrato com o cliente; o outro apresenta compradores/locatários e participa das negociações.']],
    ['Prazo', ['A parceria vale por {{prazo_dias}} dias, prorrogável por escrito. Concluído o negócio com cliente apresentado por qualquer das partes dentro do prazo, ou nos 90 dias seguintes ao término, a divisão acima é devida.']],
    ['Sigilo e dados', ['Os dados de proprietários e clientes são compartilhados somente para este negócio e não podem ser repassados a terceiros ou usados para outros fins (Lei nº 13.709/2018 — LGPD).']],
    ['Rescisão', ['Qualquer parceiro pode encerrar a parceria por aviso escrito, mantidos os direitos sobre clientes já apresentados e negócios já encaminhados.']],
    FINAIS(),
  ],
  assinam: ['imobiliaria', 'parc'],
};
CAMPOS.forma_divisao = { k: 'forma_divisao', rotulo: 'Observação sobre a divisão (opcional)', padrao: 'A divisão incide sobre a comissão total, sem desconto de despesas de divulgação, salvo ajuste escrito.', tipo: 'texto' };
CAMPOS.tipo_negocio = { k: 'tipo_negocio', rotulo: 'Tipo de negócio (venda ou locação)', padrao: 'venda', tipo: 'texto' };
def([['divisao_pct', 'Parte do parceiro 2 (%)', '50']]);

M.arrendamento_rural = {
  titulo: 'Contrato de Arrendamento Rural',
  resumo: 'Aluguel de sítio, chácara ou fazenda para plantar ou criar gado.',
  campos: [...P('arr'), ...P('ate'), 'imovel_desc', 'imovel_end', 'imovel_matricula', 'imovel_cartorio', 'imovel_cadastro', 'area_ha', 'finalidade_rural', 'prazo_anos', 'data_inicio', 'renda', 'periodicidade_renda', 'indice', 'adm', ...ASS],
  partes: [pessoa('arr', 'ARRENDADOR(A)'), pessoa('ate', 'ARRENDATÁRIO(A)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE ARRENDAMENTO RURAL, regido pela Lei nº 4.504/1964 (Estatuto da Terra), pelo Decreto nº 59.566/1966 e, no que forem omissos, pelo Código Civil, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`O(A) ARRENDADOR(A) cede ao(à) ARRENDATÁRIO(A), para uso e gozo, o ${IMOVEL}`, 'Área arrendada: {{area_ha}} hectares, para a atividade: {{finalidade_rural}}. O(A) ARRENDATÁRIO(A) declara ter examinado o imóvel e recebê-lo em condições de uso para o fim ajustado, conforme termo de vistoria e inventário de benfeitorias, instalações e pastagens anexo.']],
    ['Prazo', ['O arrendamento é por {{prazo_anos}} anos, com início em {{data_inicio}}, respeitados os prazos mínimos do Decreto nº 59.566/1966 (em regra, 3 anos para lavoura temporária e pecuária de grande porte, 5 anos para lavoura permanente e pecuária de médio porte, e 7 anos para exploração florestal) e a colheita pendente na data final.', 'O contrato se prorroga se o(a) ARRENDADOR(A) não notificar o(a) ARRENDATÁRIO(A) com 6 (seis) meses de antecedência do fim do prazo, nos termos da legislação.']],
    ['Renda (aluguel)', ['A renda anual é de {{renda}} ({{renda_extenso}}), paga {{periodicidade_renda}}, em dinheiro, reajustável anualmente pelo índice {{indice}}.', 'O valor não pode exceder os limites da legislação (em regra, 15% do valor cadastral do imóvel, incluídas as benfeitorias que o integram), sendo nula cláusula que fixe renda em quantidade de produto ou percentual da produção, salvo as exceções legais.']],
    ['Obrigações do(a) arrendatário(a)', ['Usar a terra conforme o fim ajustado e com práticas de conservação do solo e das águas; manter cercas, aceiros e benfeitorias; não subarrendar nem ceder o contrato sem consentimento escrito; pagar o ITR proporcional apenas se assim ajustado por escrito; cumprir a legislação trabalhista e ambiental da sua atividade; e restituir o imóvel ao final no estado em que o recebeu.']],
    ['Obrigações do(a) arrendador(a)', ['Garantir o uso pacífico da área, manter o CCIR e o ITR em dia (salvo ajuste), responder por vícios e evicção, e indenizar benfeitorias necessárias e úteis previamente autorizadas, conforme a lei.']],
    ['Benfeitorias e meio ambiente', ['Benfeitorias úteis só serão indenizadas se autorizadas por escrito. O(A) ARRENDATÁRIO(A) responde por danos ambientais causados por sua atividade (queimadas, desmatamento sem licença, uso irregular de água ou agrotóxicos), devendo respeitar a reserva legal e as áreas de preservação permanente (Lei nº 12.651/2012).']],
    ['Rescisão', ['O descumprimento de obrigação essencial, após notificação e prazo de 30 dias para correção, permite a rescisão e a retomada, sem prejuízo de perdas e danos. A morte de qualquer parte não extingue o contrato, que passa aos herdeiros.']],
    ['Intermediação', ['A INTERMEDIADORA fez a aproximação das partes e fará jus à comissão de {{adm}}% sobre a renda do primeiro ano, a cargo do(a) ARRENDADOR(A), salvo ajuste diverso por escrito.']],
    LGPD, FINAIS(),
  ],
  assinam: ['arr', 'ate', 'imobiliaria'],
};
CAMPOS.area_ha = { k: 'area_ha', rotulo: 'Área arrendada (hectares)', padrao: '', tipo: 'texto' };
CAMPOS.finalidade_rural = { k: 'finalidade_rural', rotulo: 'Atividade rural (ex.: lavoura de café, pastagem para gado de corte)', padrao: '', tipo: 'texto' };
CAMPOS.prazo_anos = { k: 'prazo_anos', rotulo: 'Prazo (anos)', padrao: '3', tipo: 'numero' };
CAMPOS.periodicidade_renda = { k: 'periodicidade_renda', rotulo: 'Como será paga a renda (ex.: em duas parcelas, em maio e novembro)', padrao: 'em parcelas anuais', tipo: 'texto' };
CAMPOS.renda = { k: 'renda', rotulo: 'Renda anual (R$)', padrao: '', tipo: 'moeda' };

M.comodato = {
  titulo: 'Contrato de Comodato de Imóvel (empréstimo gratuito)',
  resumo: 'Empréstimo do imóvel sem cobrança de aluguel.',
  campos: [...P('cmd'), ...P('cmt'), ...IMV, 'finalidade_comodato', 'prazo_comodato', 'data_inicio', ...ASS],
  partes: [pessoa('cmd', 'COMODANTE'), pessoa('cmt', 'COMODATÁRIO(A)'), IMOBILIARIA('INTERVENIENTE')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE COMODATO, regido pelos arts. 579 a 585 do Código Civil, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto e destinação', [`O(A) COMODANTE empresta gratuitamente ao(à) COMODATÁRIO(A) o ${IMOVEL}`, 'O imóvel só pode ser usado para: {{finalidade_comodato}}, vedados outro uso, sublocação, cessão ou empréstimo a terceiros.']],
    ['Prazo', ['O comodato é por {{prazo_comodato}}, a contar de {{data_inicio}}. Findo o prazo, o(a) COMODATÁRIO(A) devolverá o imóvel imediatamente; se permanecer após notificação, pagará aluguel arbitrado pelo(a) COMODANTE, sem prejuízo da responsabilidade por perdas e danos (art. 582 do Código Civil).']],
    ['Despesas', ['Todas as despesas de uso e conservação (água, energia, gás, internet, taxas de condomínio, IPTU/TRSD salvo ajuste em contrário e pequenos reparos) são do(a) COMODATÁRIO(A), que não poderá cobrar do(a) COMODANTE as despesas feitas com o uso e gozo da coisa (art. 584 do Código Civil).']],
    ['Conservação e devolução', ['O(A) COMODATÁRIO(A) conservará o imóvel como se fosse seu e o devolverá no estado em que o recebeu, respondendo pelos danos a que der causa, inclusive por fortuito ou força maior se, correndo risco o imóvel, preferir salvar bens próprios (art. 583 do Código Civil).']],
    ['Natureza do contrato', ['As partes declaram que o contrato é gratuito, não gera vínculo locatício nem direito à renovação ou à indenização por benfeitorias, e que a INTERVENIENTE apenas auxiliou na elaboração do instrumento.']],
    LGPD, FINAIS(),
  ],
  assinam: ['cmd', 'cmt', 'imobiliaria'],
};
CAMPOS.finalidade_comodato = { k: 'finalidade_comodato', rotulo: 'Uso permitido (ex.: moradia do comodatário e família)', padrao: '', tipo: 'texto' };
CAMPOS.prazo_comodato = { k: 'prazo_comodato', rotulo: 'Prazo do comodato (ex.: 12 meses; ou "prazo indeterminado, enquanto durar a necessidade")', padrao: '12 meses', tipo: 'texto' };

M.permuta = {
  titulo: 'Contrato de Permuta de Imóveis',
  resumo: 'Troca de um imóvel por outro, com ou sem volta em dinheiro.',
  campos: [...P('vend'), ...P('comp'), ...IMV, 'imovel2_desc', 'imovel2_end', 'imovel2_matricula', 'valor', 'valor2', 'torna', 'forma_pagamento', 'prazo_escritura', 'data_posse', 'comissao', 'comissao_pagador', 'ressalvas', ...ASS],
  partes: [pessoa('vend', 'PERMUTANTE 1 (dono do IMÓVEL 1)'), pessoa('comp', 'PERMUTANTE 2 (dono do IMÓVEL 2)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE PERMUTA DE IMÓVEIS, regido pelo art. 533 do Código Civil e, no que couber, pelas regras da compra e venda, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`O(A) PERMUTANTE 1 transfere ao(à) PERMUTANTE 2 o ${IMOVEL}`, `Em troca, o(a) PERMUTANTE 2 transfere ao(à) PERMUTANTE 1 o ${IMOV2}`, 'Valor atribuído ao IMÓVEL 1: {{valor}} ({{valor_extenso}}). Valor atribuído ao IMÓVEL 2: {{valor2}} ({{valor2_extenso}}). Essa avaliação serve para tributos, comissão e cálculo de eventual torna.']],
    ['Torna (volta em dinheiro)', ['Diferença a ser paga entre as partes, se houver: {{torna}} ({{torna_extenso}}), na forma: {{forma_pagamento}}. Se não houver diferença, as partes declaram a troca em valores equivalentes, nada mais tendo a pagar uma à outra.']],
    ['Escritura, registro e despesas', ['A escritura pública será lavrada em até {{prazo_escritura}} dias, após a apresentação das certidões de ambos os imóveis. Salvo ajuste diverso, as despesas da escritura, tributos (ITBI incide sobre cada transmissão) e registros são divididos igualmente entre as partes, cada uma suportando o imposto da transmissão que recebe (art. 533, I, do Código Civil).']],
    ['Posse', ['A posse dos imóveis será trocada em {{data_posse}}, livre de pessoas e coisas, salvo ajuste diverso.']],
    ['Declarações das partes', ['Cada permutante declara ser legítimo(a) titular do respectivo imóvel, livre e desembaraçado de ônus, dívidas, penhoras, ações e restrições, ressalvado: {{ressalvas}}, e responde pela evicção. Sendo casado(a) ou em união estável, o(a) cônjuge ou companheiro(a) deve anuir (art. 1.647 do Código Civil). Os imóveis foram vistoriados e aceitos no estado em que se encontram.']],
    ['Intermediação e comissão', ['A INTERMEDIADORA aproximou as partes e fará jus à comissão de {{comissao}}% sobre o maior valor atribuído aos imóveis, a cargo do(a) {{comissao_pagador}}, devida com a assinatura deste contrato, ainda que o negócio depois não se conclua por arrependimento das partes (art. 725 do Código Civil).']],
    ['Inadimplemento', ['A parte que descumprir este contrato pagará à outra multa de 10% (dez por cento) sobre o valor do imóvel que deixou de transferir, sem prejuízo de perdas e danos.']],
    LGPD, FINAIS(),
  ],
  assinam: ['vend', 'comp', 'imobiliaria'],
};
def([['imovel2_desc', 'Imóvel 2 — descrição'], ['imovel2_end', 'Imóvel 2 — endereço/localização'], ['imovel2_matricula', 'Imóvel 2 — matrícula nº'], ['valor2', 'Valor do imóvel 2 (R$)', '', 'moeda'], ['torna', 'Torna / diferença em dinheiro (R$)', '', 'moeda']]);

M.cessao_direitos = {
  titulo: 'Contrato de Cessão de Direitos de Promessa de Compra e Venda',
  resumo: 'O comprador passa a outra pessoa o seu lugar num negócio já fechado.',
  campos: [...P('ced'), ...P('ces'), ...P('vend'), ...IMV, 'data_original', 'valor_cessao', 'valor_pago', 'saldo_devedor', 'forma_pagamento', 'comissao', ...ASS],
  partes: [pessoa('ced', 'CEDENTE'), pessoa('ces', 'CESSIONÁRIO(A)'), pessoa('vend', 'PROMITENTE VENDEDOR(A) (ANUENTE)'), IMOBILIARIA('INTERMEDIADORA')],
  abertura: 'As partes abaixo qualificadas celebram o presente CONTRATO DE CESSÃO DE DIREITOS, regido pelos arts. 286 a 298 do Código Civil, mediante as cláusulas seguintes:',
  clausulas: [
    ['Objeto', [`O(A) CEDENTE, promitente comprador(a) do ${IMOVEL}, nos termos do contrato de promessa de compra e venda firmado em {{data_original}} com o(a) PROMITENTE VENDEDOR(A), cede e transfere ao(à) CESSIONÁRIO(A) todos os direitos e obrigações dele decorrentes.`]],
    ['Preço da cessão', ['A cessão é feita pelo valor de {{valor_cessao}} ({{valor_cessao_extenso}}), pago na forma: {{forma_pagamento}}.', 'Até esta data o(a) CEDENTE pagou ao(à) PROMITENTE VENDEDOR(A) {{valor_pago}}. O saldo devedor do contrato original, de {{saldo_devedor}}, passa a ser obrigação do(a) CESSIONÁRIO(A), que se sub-roga em todos os direitos e deveres do contrato.']],
    ['Declarações do(a) cedente', ['O(A) CEDENTE declara que o contrato está em dia, que não há dívida, ônus ou ação sobre o direito cedido, que não o cedeu a outra pessoa, e que responde pela existência do crédito ao tempo da cessão (art. 295 do Código Civil).']],
    ['Anuência do(a) promitente vendedor(a)', ['O(A) PROMITENTE VENDEDOR(A) declara ter conhecimento da cessão, concorda com ela, aceita o(a) CESSIONÁRIO(A) como novo(a) comprador(a) e dá plena quitação ao(à) CEDENTE do que já foi pago, passando a exigir as obrigações restantes do(a) CESSIONÁRIO(A). A cessão só vale perante o(a) PROMITENTE VENDEDOR(A) com sua anuência escrita (art. 290 do Código Civil).']],
    ['Taxas e transferência', ['Taxas de transferência cobradas pelo promitente vendedor, tributos e despesas decorrentes desta cessão são do(a) CESSIONÁRIO(A), salvo ajuste diverso.']],
    ['Intermediação e comissão', ['A INTERMEDIADORA fará jus à comissão de {{comissao}}% sobre o valor da cessão, a cargo do(a) CEDENTE, devida com a assinatura deste contrato.']],
    LGPD, FINAIS(),
  ],
  assinam: ['ced', 'ces', 'vend', 'imobiliaria'],
};
def([['valor_cessao', 'Valor da cessão (R$)', '', 'moeda'], ['valor_pago', 'Valor já pago (R$)', '', 'moeda'], ['saldo_devedor', 'Saldo devedor (R$)', '', 'moeda']]);

M.ficha_visita = {
  titulo: 'Ficha de Visita a Imóvel',
  resumo: 'O interessado confirma que foi apresentado ao imóvel pela imobiliária (protege sua comissão).',
  campos: [...P('comp'), ...IMV, 'data_visita', 'valor', 'comissao', ...ASS],
  partes: [pessoa('comp', 'VISITANTE'), IMOBILIARIA('IMOBILIÁRIA')],
  abertura: 'O(A) VISITANTE declara que, na data abaixo, visitou o imóvel descrito, acompanhado(a) por corretor da IMOBILIÁRIA, que o apresentou e prestou as informações pedidas:',
  clausulas: [
    ['Imóvel visitado', [`${IMOVEL}`, 'Data da visita: {{data_visita}}. Valor anunciado: {{valor}}.']],
    ['Ciência da intermediação', ['O(A) VISITANTE reconhece que o imóvel lhe foi APRESENTADO pela IMOBILIÁRIA e que, caso venha a comprar ou alugar este imóvel, direta ou indiretamente (inclusive por cônjuge, parente, sócio ou empresa), durante o período em que o imóvel estiver sob a intermediação da IMOBILIÁRIA e por até 180 dias depois, será devida a comissão de corretagem ajustada com o proprietário, de {{comissao}}%, conforme os arts. 722 a 729 do Código Civil.']],
    ['Informações', ['As informações sobre o imóvel (área, preço, estado, documentação) foram dadas com base nos dados fornecidos pelo proprietário e podem mudar; a negociação só se conclui por escrito, com proposta aceita ou contrato. Recomenda-se conferir a matrícula e as certidões antes de fechar negócio.']],
    ['Autorização de contato', ['O(A) VISITANTE autoriza a IMOBILIÁRIA a contatá-lo(a) por telefone, WhatsApp e e-mail sobre este e outros imóveis, podendo revogar a autorização a qualquer momento (Lei nº 13.709/2018 — LGPD).']],
  ],
  assinam: ['comp', 'imobiliaria'],
};
CAMPOS.data_visita = { k: 'data_visita', rotulo: 'Data e hora da visita', padrao: '', tipo: 'texto' };

def([['validade_proposta', 'Validade da proposta (dias)', '5', 'numero'], ['mes_ref', 'Mês de referência (ex.: março/2027)'], ['data_pgto', 'Data do pagamento', '', 'data'], ['forma_recebimento', 'Forma de recebimento (PIX, dinheiro, transferência, boleto)', 'PIX'],
  ['encargos_valor', 'Encargos/outros valores pagos junto (ex.: R$ 120,00 de condomínio, ou "nenhum")', 'nenhum'], ['periodo_ini', 'Início da temporada', '', 'data'], ['periodo_fim', 'Fim da temporada', '', 'data'], ['valor_temp', 'Valor total da temporada (R$)', '', 'moeda'],
  ['caucao', 'Caução (R$)', '', 'moeda'], ['lotacao', 'Nº máximo de pessoas', ''], ['finalidade_temp', 'Finalidade da temporada (ex.: lazer e férias da família)'], ['comissao_loc', 'Comissão de intermediação da locação (ex.: 1 aluguel integral)', '1 (um) aluguel integral'], ['dia_repasse', 'Dia do repasse ao proprietário', '10', 'numero'],
  ['data_original', 'Data do contrato original', '', 'data'], ['data_distrato', 'Data do distrato (fim da locação)', '', 'data'], ['data_entrega', 'Data da entrega das chaves', '', 'data'], ['valor_acerto', 'Valor do acerto financeiro (R$)', '', 'moeda'], ['forma_acerto', 'Forma de pagamento do acerto'],
  ['retencao_pct', 'Percentual retido pelo vendedor (%)', '10'], ['devolucao_forma', 'Forma de devolução (ex.: em parcela única por PIX)', 'em parcela única'], ['prazo_devolucao', 'Prazo para devolução (dias)', '30', 'numero'],
  ['novo_aluguel', 'Novo aluguel mensal (R$)', '', 'moeda'], ['nova_vigencia', 'Novo prazo (ex.: 12 meses, a contar de 01/04/2027)'], ['data_vistoria', 'Data da vistoria', '', 'data'], ['chaves', 'Chaves entregues (quantidade e tipos)'], ['medidores', 'Leitura dos medidores'],
  ['parc_creci', 'Parceiro 2 — nº do CRECI'], ['referente', 'Referente a (ex.: venda do imóvel X; locação do imóvel Y)'], ['valor_pago_ref', 'Valor pago']]);
for (const k of ['valor_pago']) CAMPOS[k] = CAMPOS[k] || { k, rotulo: 'Valor já pago (R$)', padrao: '', tipo: 'moeda' };
for (const [p, r] of [['arr', 'Arrendador(a)'], ['ate', 'Arrendatário(a)'], ['cmd', 'Comodante'], ['cmt', 'Comodatário(a)'], ['parc', 'Parceiro(a) 2'], ['ced', 'Cedente'], ['ces', 'Cessionário(a)']]) def(PESSOA(p, r));


const MODELOS = M;

// ---------- montagem ----------
function empresaDe(cfg) {
  const e = (cfg && cfg.empresa) || {};
  return {
    emp_razao: e.razao || 'J. V. DE BRITO INTERMEDIACOES IMOBILIARIAS LTDA',
    emp_fantasia: e.fantasia || (cfg && cfg.nomeImobiliaria) || 'Brito Imóveis',
    emp_cnpj: e.cnpj || '58.786.306/0001-03',
    emp_creci: e.creci || 'MGJ0010781',
    emp_resp: e.resp || 'GEOVANE LUIS DE BRITO',
    emp_creci_resp: e.creciResp || 'MGF0031541',
    emp_representante: e.representante || 'GEOVANE LUIS DE BRITO, corretor de imóveis',
    emp_endereco: e.endereco || '',
    emp_telefone: e.telefone || (cfg && cfg.whatsappImobiliaria) || '',
    emp_email: e.email || '',
    emp_pix: e.pix ? '(chave PIX: ' + e.pix + ')' : '',
    emp_foro: e.foro || 'Guaranésia/MG',
    emp_cidade: e.cidade || 'Guaranésia/MG',
  };
}

function hoje() {
  const m = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const d = new Date();
  return `${d.getDate()} de ${m[d.getMonth()]} de ${d.getFullYear()}`;
}

function listar() {
  return Object.entries(MODELOS).map(([id, m]) => ({ id, titulo: m.titulo, resumo: m.resumo, campos: [...new Set(m.campos)].map((k) => CAMPOS[k]).filter(Boolean) }));
}

function montar(id, dados, cfg) {
  const m = MODELOS[id];
  if (!m) throw new Error('Modelo de contrato não existe: ' + id);
  const emp = empresaDe(cfg);
  const v = { ...emp };
  for (const k of m.campos) { const c = CAMPOS[k]; if (c && c.padrao) v[k] = c.padrao; }
  for (const [k, x] of Object.entries(dados || {})) if (x != null && String(x).trim() !== '') v[k] = String(x).trim();
  for (const k of Object.keys(CAMPOS)) if (CAMPOS[k].tipo === 'moeda' && v[k] && CAMPOS[k]) { const f = moeda(v[k]); if (f) { v[k + '_extenso'] = reaisExtenso(v[k]); v[k] = f; } }
  for (const k of ['valor', 'sinal', 'aluguel', 'honorarios']) if (!v[k + '_extenso']) v[k + '_extenso'] = '';
  const nomeEmp = { emp_endereco: 'Endereço da empresa', emp_email: 'E-mail da empresa', emp_telefone: 'Telefone da empresa' };
  const faltando = new Map();
  const usados = new Set();
  const trocar = (txt, html) => String(txt).replace(/\{\{(\w+)\}\}/g, (_, k) => {
    usados.add(k);
    const val = v[k];
    if (val != null && String(val).trim() !== '') return html ? esc(val) : val;
    if (/_extenso$/.test(k) && !v[k.replace('_extenso', '')]) { /* depende do campo base */ }
    const rot = (CAMPOS[k] && CAMPOS[k].rotulo) || nomeEmp[k] || k;
    faltando.set(k, rot);
    return html ? `<mark>[${esc(rot)}]</mark>` : `[${rot}]`;
  });
  const negrito = (s) => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const semNegrito = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1');

  const linhasHtml = [], linhasTxt = [];
  linhasHtml.push(`<p class="ab">${trocar(m.abertura, true)}</p>`); linhasTxt.push(trocar(m.abertura, false));
  linhasHtml.push('<h3>PARTES</h3>'); linhasTxt.push('', 'PARTES');
  const temFiador = !id.startsWith('locacao') || /fiador|fian[cç]a/i.test(v.garantia || '');
  const partes = m.partes.filter((p) => temFiador || !/FIADOR/.test(p));
  partes.forEach((p, i) => { linhasHtml.push(`<p>${i + 1}. ${negrito(trocar(p, true))}.</p>`); linhasTxt.push(`${i + 1}. ${semNegrito(trocar(p, false))}.`); });
  m.clausulas.forEach(([tit, pars], i) => {
    linhasHtml.push(`<h3>CLÁUSULA ${i + 1}ª — ${esc(tit.toUpperCase())}</h3>`); linhasTxt.push('', `CLÁUSULA ${i + 1}ª — ${tit.toUpperCase()}`);
    pars.forEach((t, j) => { const n = `${i + 1}.${j + 1}`; linhasHtml.push(`<p>${n} ${negrito(trocar(t, true))}</p>`); linhasTxt.push(`${n} ${semNegrito(trocar(t, false))}`); });
  });
  const dataLocal = v.local_data || `${emp.emp_cidade}, ${hoje()}`;
  const assinatura = (nome, linha2) => `<div class="as"><div class="ln"></div><b>${nome}</b><br>${linha2}</div>`;
  const quem = {
    prop: () => assinatura(trocar('{{prop_nome}}', true), 'PROPRIETÁRIO(A) — CPF ' + trocar('{{prop_cpf}}', true)),
    vend: () => assinatura(trocar('{{vend_nome}}', true), 'VENDEDOR(A) — CPF ' + trocar('{{vend_cpf}}', true)),
    comp: () => assinatura(trocar('{{comp_nome}}', true), 'COMPRADOR(A) — CPF ' + trocar('{{comp_cpf}}', true)),
    loc: () => assinatura(trocar('{{loc_nome}}', true), 'LOCADOR(A) — CPF ' + trocar('{{loc_cpf}}', true)),
    inq: () => assinatura(trocar('{{inq_nome}}', true), 'LOCATÁRIO(A) — CPF ' + trocar('{{inq_cpf}}', true)),
    fia: () => (temFiador ? assinatura(trocar('{{fia_nome}}', true), 'FIADOR(A) — CPF ' + trocar('{{fia_cpf}}', true)) : ''),
    cont: () => assinatura(trocar('{{cont_nome}}', true), 'CONTRATANTE — CPF ' + trocar('{{cont_cpf}}', true)),
    arr: () => assinatura(trocar('{{arr_nome}}', true), 'ARRENDADOR(A) — CPF ' + trocar('{{arr_cpf}}', true)),
    ate: () => assinatura(trocar('{{ate_nome}}', true), 'ARRENDATÁRIO(A) — CPF ' + trocar('{{ate_cpf}}', true)),
    cmd: () => assinatura(trocar('{{cmd_nome}}', true), 'COMODANTE — CPF ' + trocar('{{cmd_cpf}}', true)),
    cmt: () => assinatura(trocar('{{cmt_nome}}', true), 'COMODATÁRIO(A) — CPF ' + trocar('{{cmt_cpf}}', true)),
    parc: () => assinatura(trocar('{{parc_nome}}', true), 'PARCEIRO(A) 2 — CRECI ' + trocar('{{parc_creci}}', true)),
    ced: () => assinatura(trocar('{{ced_nome}}', true), 'CEDENTE — CPF ' + trocar('{{ced_cpf}}', true)),
    ces: () => assinatura(trocar('{{ces_nome}}', true), 'CESSIONÁRIO(A) — CPF ' + trocar('{{ces_cpf}}', true)),
    imobiliaria: () => assinatura(esc(emp.emp_razao), `${esc(emp.emp_fantasia)} — CRECI-MG ${esc(emp.emp_creci)}<br>${esc(emp.emp_representante)}`),
  };
  linhasHtml.push(`<p class="dt">E por estarem de acordo, as partes assinam este instrumento em ${esc(dataLocal)}, em duas vias de igual teor, na presença das testemunhas abaixo.</p>`);
  linhasTxt.push('', `E por estarem de acordo, as partes assinam este instrumento em ${dataLocal}, em duas vias de igual teor, na presença das testemunhas abaixo.`);
  linhasHtml.push('<div class="ass">' + m.assinam.map((q) => quem[q]()).join('') + '</div>');
  linhasHtml.push('<p><b>Testemunhas</b></p><div class="ass">' + assinatura(esc(v.t1_nome || ''), 'CPF ' + esc(v.t1_cpf || '')) + assinatura(esc(v.t2_nome || ''), 'CPF ' + esc(v.t2_cpf || '')) + '</div>');
  linhasTxt.push('', 'Testemunhas: ' + (v.t1_nome || '________') + ' / ' + (v.t2_nome || '________'));
  // campos de extenso que dependem de campo base vazio não contam como faltando duas vezes
  for (const k of [...faltando.keys()]) if (/_extenso$/.test(k) && faltando.has(k.replace('_extenso', ''))) faltando.delete(k);
  return {
    id, titulo: m.titulo, texto: linhasTxt.join('\n'),
    corpo: linhasHtml.join('\n'),
    faltando: [...faltando].map(([k, rotulo]) => ({ k, rotulo })),
  };
}

function paginaHtml(c, { logoDataUrl, fantasia, razao, cnpj, creci }) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(c.titulo)}</title>
<style>
@page{size:A4;margin:22mm 20mm}
body{font:12pt/1.5 "Times New Roman",Georgia,serif;color:#111;margin:0 auto;max-width:800px;padding:24px}
header{text-align:center;border-bottom:2px solid #b8862e;padding-bottom:10px;margin-bottom:18px}
header img{height:70px}header div{font:600 10pt system-ui,sans-serif;color:#444}
h1{font-size:15pt;text-align:center;margin:10px 0 14px}
h3{font-size:11.5pt;margin:16px 0 4px;break-after:avoid}
p{margin:4px 0;text-align:justify}
mark{background:#fff2a8;padding:0 2px}
.dt{margin-top:22px}
.ass{display:flex;flex-wrap:wrap;gap:26px;margin:26px 0 8px}
.as{flex:1 1 42%;text-align:center;font-size:10.5pt;break-inside:avoid}
.ln{border-top:1px solid #111;margin-bottom:4px;margin-top:34px}
@media print{mark{background:none}}
</style></head><body>
<header>${logoDataUrl ? `<img src="${logoDataUrl}" alt="">` : ''}<div>${esc(razao)} — ${esc(fantasia)}<br>CNPJ ${esc(cnpj)} · CRECI-MG ${esc(creci)}</div></header>
<h1>${esc(c.titulo.toUpperCase())}</h1>
${c.corpo}
</body></html>`;
}

module.exports = { MODELOS, CAMPOS, listar, montar, paginaHtml, reaisExtenso, moeda, empresaDe, numero };
