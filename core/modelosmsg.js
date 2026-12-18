'use strict';
// Mensagens prontas de WhatsApp. Variáveis: {nome} {imovel} {cidade} {corretor} {imobiliaria}
const MODELOS = [
  { id: 'saudacao', titulo: 'Primeiro contato', texto: 'Olá, {nome}! Aqui é {corretor}, da {imobiliaria}. Vi que você tem interesse em {imovel}{cidade}. Posso te ajudar? Me conta o que você procura que eu separo as melhores opções.' },
  { id: 'fotos', titulo: 'Enviar fotos e valores', texto: 'Oi, {nome}! Segue as fotos e as informações do {imovel}{cidade}. Qualquer dúvida é só me chamar. Posso agendar uma visita para você conhecer pessoalmente?' },
  { id: 'visita', titulo: 'Agendar visita', texto: 'Oi, {nome}! Vamos marcar a visita ao {imovel}{cidade}? Me diga qual dia e horário ficam melhores para você que eu confirmo por aqui.' },
  { id: 'confirmar', titulo: 'Confirmar visita', texto: 'Oi, {nome}! Passando para confirmar a nossa visita ao {imovel}. Está tudo certo para você? Qualquer imprevisto me avise.' },
  { id: 'documentos', titulo: 'Pedir documentos', texto: 'Oi, {nome}! Para dar andamento, preciso de cópia do seu RG, CPF, comprovante de residência e estado civil. Pode me enviar por aqui mesmo?' },
  { id: 'proposta', titulo: 'Enviar proposta', texto: 'Oi, {nome}! Conversei com a outra parte sobre o {imovel}{cidade} e tenho uma proposta para te apresentar. Podemos conversar hoje?' },
  { id: 'retorno', titulo: 'Retomar contato', texto: 'Oi, {nome}, tudo bem? Passando para saber se você ainda tem interesse em {imovel}{cidade}. Surgiram novas opções e posso te mostrar.' },
  { id: 'agradecer', titulo: 'Agradecer após a visita', texto: 'Oi, {nome}! Obrigado por ter visitado o {imovel}. O que você achou? Se quiser, já vejo outras opções parecidas para você comparar.' },
  { id: 'indicacao', titulo: 'Pedir indicação', texto: 'Oi, {nome}! Foi um prazer te atender. Se você conhecer alguém que queira comprar, vender ou alugar um imóvel, pode me indicar. Atendo com todo cuidado.' },
];
function preencher(texto, v = {}) {
  const imovel = (v.imovel && v.imovel !== 'qualquer') ? v.imovel : 'imóvel';
  return String(texto)
    .replace(/\{nome\}/g, (v.nome || '').trim().split(/\s+/)[0] || 'tudo bem')
    .replace(/\{imovel\}/g, imovel)
    .replace(/\{cidade\}/g, v.cidade ? ' em ' + v.cidade : '')
    .replace(/\{corretor\}/g, v.corretor || '')
    .replace(/\{imobiliaria\}/g, v.imobiliaria || '')
    .replace(/\s+([,.!?])/g, '$1').replace(/ {2,}/g, ' ').replace(/Olá, tudo bem!/, 'Olá!').replace(/Oi, tudo bem!/, 'Oi!');
}
module.exports = { MODELOS, preencher };
