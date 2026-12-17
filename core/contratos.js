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
