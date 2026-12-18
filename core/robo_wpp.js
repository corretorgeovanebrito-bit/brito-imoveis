'use strict';
// WhatsApp assistido (sem robô no WhatsApp): o corretor cola a mensagem do cliente, o robô escreve a resposta
// e monta o aviso para outro corretor. Quem aperta "enviar" é sempre a pessoa.
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fone = (t) => { const m = /(?:\+?55\s*)?\(?\b(\d{2})\)?\s*9?\d{4}[-\s]?\d{4}\b/.exec(String(t)); return m ? String(m[0]).replace(/\D/g, '') : ''; };
const link = (tel, txt) => { let d = String(tel || '').replace(/\D/g, ''); if (d && d.length <= 11) d = '55' + d; return 'https://wa.me/' + d + '?text=' + encodeURIComponent(txt); };

const ehAviso = (s) => /\b(avis\w+|notific\w+|manda\w* (um )?aviso|informa\w*)\b/.test(s) && /\bcorretor|parceiro\b/.test(s);
const ehResposta = (s) => s.length > 25 && (/\b(respond\w+|resposta|o que (eu )?(respondo|falo|digo)|chegou (uma )?mensagem)\b/.test(s) || (/\b(mandou|perguntou|escreveu|disse|falou)\b/.test(s) && /\b(cliente|ele|ela|pessoa|comprador|interessad\w+|corretor)\b/.test(s)));

function resposta(texto, ctx) {
  const k = n(texto), nome = ctx.nome ? ' ' + ctx.nome.split(' ')[0] : '', im = ctx.imovel;
  const ref = im ? ' sobre ' + (im.titulo || 'o imóvel') : '';
  const emp = ctx.empresa ? ' Aqui é da ' + ctx.empresa + '.' : '';
  if (/\b(valor|preco|quanto|custa|pedem)\b/.test(k)) return `Olá${nome}! Tudo bem?${emp} ${im && im.preco ? 'O valor' + ref + ' é ' + brl(im.preco) + '.' : 'Vou confirmar o valor atualizado' + ref + ' e já te retorno.'} Posso te enviar as fotos e mais detalhes? Se quiser, também marcamos uma visita.`;
  if (/\b(visita|conhecer|ver o|ir ai|ir ver|horario)\b/.test(k)) return `Olá${nome}!${emp} Vamos marcar sim a visita${ref}. Qual dia e horário ficam melhores para você? Assim eu já confirmo com o proprietário.`;
  if (/\b(foto|fotos|video|imagem)\b/.test(k)) return `Olá${nome}!${emp} Claro! Já te envio as fotos${ref}. Posso te mandar também o endereço e os detalhes?`;
  if (/\b(documento|documentacao|escritura|matricula|registro|itbi)\b/.test(k)) return `Olá${nome}!${emp} Sobre a documentação${ref}, vou confirmar a situação atualizada com o proprietário e te explico tudo direitinho. Pode ser ainda hoje?`;
  if (/\b(financia\w*|financiamento|entrada|parcela\w*|aceita troca|permuta|carro)\b/.test(k)) return `Olá${nome}!${emp} Sobre a forma de pagamento${ref}, vou verificar com o proprietário o que ele aceita e já te retorno. Você teria uma ideia de entrada e de como pretende pagar?`;
  if (/\b(ainda (esta|ta)|disponivel|vendido|continua)\b/.test(k)) return `Olá${nome}!${emp} Sim, o imóvel${ref ? ref.replace(' sobre', '') : ''} segue disponível. Quer que eu envie as informações completas ou marque uma visita?`;
  if (/\b(onde|localizacao|endereco|chegar)\b/.test(k)) return `Olá${nome}!${emp} Posso te passar a localização${ref}. Prefere que eu envie o ponto no mapa ou combinamos de eu te acompanhar na visita?`;
  return `Olá${nome}! Tudo bem?${emp} Recebi sua mensagem${ref} e já vou te ajudar. Para eu te atender melhor, me conta o que você procura (tipo de imóvel, região e faixa de valor)?`;
}
function responder(robo, orig, s, out, H) {
  const act = robo.act; const recs = (act.store.records || []).filter((r) => !r.descartado);
  const pal = new Set(s.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
  const pes = recs.map((r) => ({ r, p: n(r.nome).split(/\s+/).filter((w) => w.length >= 3 && pal.has(w)).length })).filter((x) => x.p).sort((a, b) => b.p - a.p)[0];
  const lista = new (require('./imoveis').Imoveis)(act.store, act.store.dir).list();
  const im = lista.map((i) => ({ i, p: n((i.titulo || '') + ' ' + (i.cidade || '')).split(/\s+/).filter((w) => w.length >= 4 && pal.has(w)).length })).filter((x) => x.p).sort((a, b) => b.p - a.p)[0];
  const aspas = /[:"“]\s*(.{8,})$/.exec(orig); const msg = aspas ? aspas[1].replace(/["”]$/, '') : orig;
  const r = resposta(msg, { nome: pes && pes.r.nome, imovel: im && im.i, empresa: act.store.config.nomeImobiliaria });
  const tel = pes ? pes.r.contato : fone(orig);
  out.acoes.push({ texto: 'Copiar a resposta', copiar: r });
  out.acoes.push({ texto: tel ? 'Abrir no WhatsApp com a resposta' : 'Abrir o WhatsApp com a resposta', url: link(tel, r) });
  return 'Sugestão de resposta' + (pes ? ' para ' + pes.r.nome : '') + ':\n\n' + r + '\n\nConfira, ajuste se quiser e toque em enviar. Eu não envio sozinho para ninguém.';
}
function avisar(robo, orig, s, out) {
  const act = robo.act; const recs = (act.store.records || []);
  const tel = fone(orig); let alvo = tel;
  if (!alvo) { const pal = new Set(s.split(/[^a-z0-9]+/).filter((w) => w.length >= 3)); const c = recs.filter((r) => r.tipo === 'parceiro' || r.categoria === 'parceiro' || true).map((r) => ({ r, p: n(r.nome).split(/\s+/).filter((w) => w.length >= 3 && pal.has(w)).length })).filter((x) => x.p).sort((a, b) => b.p - a.p)[0]; if (c) alvo = c.r.contato; }
  const quem = /(?:de|do|da|cliente)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ÿ]+)?)/.exec(orig); const sobre = /\b(?:sobre|falando de|querendo|interessad[oa] em)\s+(.{4,80}?)(?:[.,]|$)/i.exec(orig);
  const t = `Aviso da ${act.store.config.nomeImobiliaria || 'imobiliária'}: chegou uma mensagem${quem ? ' de ' + quem[1] : ''} no WhatsApp da imobiliária${sobre ? ', sobre ' + sobre[1].trim() : ''}. Por favor, entre em contato com o cliente o quanto antes.`;
  out.acoes.push({ texto: 'Copiar o aviso', copiar: t });
  out.acoes.push({ texto: alvo ? 'Abrir o aviso no WhatsApp' : 'Escolher o corretor no WhatsApp', url: link(alvo, t) });
  return 'Aviso pronto para o corretor:\n\n' + t + (alvo ? '' : '\n\nNão achei o número do corretor. Diga o número junto (ex.: "avisa o corretor 35 99999-1111 que chegou mensagem de Maria sobre o sítio") ou escolha no WhatsApp.');
}
module.exports = { ehAviso, ehResposta, responder, avisar };
