'use strict';
// "mande para [contato]: [texto]" — o Gbizinho PREPARA; o corretor aprova na tela (Enviar / Editar / Cancelar).
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
async function tratar(act, orig, s, out) {
  const w = act.wpp; if (!w) return null;
  const m = /^\s*(?:por favor,?\s*)?(?:mand\w+|envi\w+)\s+(?:uma?\s+)?(?:mensagem|msg|whats\w*|zap)?\s*(?:no whats\w*|pelo whats\w*|no zap|por whats\w*)?\s*(?:para|pra|pro|ao|a)\s+(?:o\s+|a\s+)?([^:,;]{2,60}?)\s*(?::|;|,|\s-\s|\s+dizendo(?:\s+que)?\s+|\s+avisando(?:\s+que)?\s+)\s*([\s\S]{2,1500})$/i.exec(orig);
  if (!m || /\b(corretor|parceiro)s?\s+(?:todos|todas)\b|\btodos\b/.test(n(m[1]))) return null;
  const nome = m[1].trim(); const texto = m[2].trim();
  const num = /^\+?[\d\s().-]{10,18}$/.test(nome);
  let r; try { r = num ? w.preparar({ telefone: nome, texto, ia: 'Gbizinho' }) : w.preparar({ contato: nome, texto, ia: 'Gbizinho' }); } catch (e) { return 'Não preparei: ' + e.message; }
  if (r.precisa_escolher) return 'Achei mais de um contato parecido com "' + nome + '". Qual deles?\n' + r.opcoes.map((o, i) => (i + 1) + ') ' + o.nome + ' — ' + o.telefone + ' (' + o.origem + (o.detalhe ? ', ' + o.detalhe : '') + ')').join('\n') + '\nDiga, por exemplo: "mande para ' + r.opcoes[0].nome + ': ..." com o nome completo.';
  out.acoes.push({ texto: 'Ver mensagem para aprovar', tab: 'assist' });
  return 'Preparei a mensagem para ' + r.contato + ' (' + r.telefone + '). Ela NÃO foi enviada: aprove na tela com o botão Enviar (ou Editar/Cancelar).';
}
module.exports = { tratar };
