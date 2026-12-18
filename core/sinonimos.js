'use strict';
// Deixa o jeito de falar de cada pessoa na forma que o robozinho já entende ("põe o José na agenda" -> "cadastra cliente José").
const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ADD = 'adiciona|adicione|adicionar|adiciono|poe|poem|por|coloca|coloque|colocar|acrescenta|acrescente|acrescentar|anota|anote|anotar|salva|salve|salvar|guarda|guarde|guardar|registra|registre|registrar|inclui|inclua|incluir|insere|insira|inserir|bota|bote|botar|cadastra|cadastre|cadastrar|cria|crie|criar|abre|abra|lanca|lance';
const MAKE = 'monta|monte|montar|faz|faca|fazer|ajeita|ajeite|ajeitar|cria|crie|criar|gera|gere|gerar|prepara|prepare|preparar|elabora|elabore|elaborar|redige|redija|redigir|arruma|arrume|arrumar|escreve|escreva|escrever|emite|emita|emitir|produz|produza|confecciona|confeccione|desenvolve|desenvolva|me da|me de|me faz|me faca|quero|preciso de|preciso|necessito de|gostaria de';
const PESSOA = /\b(cliente|contato|pessoa|comprador|vendedor|parceiro|corretor|inquilino|proprietario|interessado|lead)\b/;
const COMPROM = /\b(visita|reuniao|compromisso|lembrete|evento|consulta|assinatura|avaliacao|dentista|medico|encontro|ligacao|almoco|jantar|aniversario|vistoria)\b/;
const NAO_PESSOA = /\b(imovel|imoveis|contrato|recibo|despesa|entrada|saida|gasto|receita|comissao|post|postagem|arte|legenda|mensagem|sitio|fazenda|chacara|casa|apartamento|terreno)\b/;
const TEL = /\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/;

function simplificar(orig) {
  const partes = String(orig || '').split(/\s*;\s*|\s+e depois\s+|,\s*e\s+(?=(?:marca|cadastra|lan[cç]a|pesquisa|procura|monta|faz|cria|anota|p[õo]e|coloca|bota|adiciona|acrescenta|salva)\b)/i);
  if (partes.length > 1) return partes.map(um).join('; ');
  return um(orig);
}
function um(orig) {
  let t = String(orig || '').trim(); if (!t) return t;
  // enchimentos que não mudam o sentido
  const NOME = '(?:ia\\s+)?(?:gbizinho|gbi|imobzinho|robozinho)';
  t = t.replace(/\b(?:g\.?\s?b\.?\s?i\.?\s?zinho|gi\s?bi\s?zinho|ji\s?bi\s?zinho|gebizinho|gbisinho|jibizinho|gibizinho)\b/gi, 'gbizinho');
  t = t.replace(new RegExp('^\\s*(oi|ola|ei|ô|opa|bom dia|boa tarde|boa noite)[,!.\\s]+(?:' + NOME + ')?[,!.\\s]*', 'i'), '').replace(new RegExp('^\\s*' + NOME + '(?=[\\s,!.:]|$)[,!.:\\s]*', 'i'), '');
  t = t.replace(/(?<![\wÀ-ÿ])(por favor|pfv|pf|rapidinho|rapido|a[ií]|l[aá]|ent[aã]o|tipo assim|assim)(?![\wÀ-ÿ])[,]?/gi, ' ').replace(/(?<![\wÀ-ÿ])(para|pra) mim(?![\wÀ-ÿ])/gi, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(eu )?(queria|quero|gostaria de|preciso|pode|poderia|consegue|voce pode|vc pode|da pra|dá pra|tem como|bora|vamos)( que (voce|vc))?\s+(?=(?:(?:' + ADD + '|' + MAKE + '|agende|agendar|marque|marcar|reserve|reservar|programe|programar|abrir|ir|ver)\b))/i, '');
  t = t.replace(/^(agende|agendar|marque|marcar|reserve|reservar|programe|programar)\b/i, 'marca').replace(/^(vai|v[aá]|ir|entra|entre|me leva|leva)\s+(para|pra|na|no|em)\s+(a |o |as |os )?/i, 'abre ').replace(/^(abrir)\s+/i, 'abre ');
  const s = sem(t); const verbo = new RegExp('^(' + ADD + ')\\b'); const tel = TEL.test(t);
  const mk = new RegExp('^(' + MAKE + ')\\b');
  // contratos e recibos: "monta/ajeita/faz um contrato ..."
  if (/\b(contrato|recibo|distrato|procuracao|autorizacao|termo)\b/.test(s) && (mk.test(s) || verbo.test(s)) && !/\b(mensagem|whatsapp)\b/.test(s)) {
    const i = s.search(/\b(contrato|recibo|distrato|procuracao|autorizacao|termo)\b/); const rest = t.slice(i);
    return 'faz um ' + (/^(um|uma|o|a)\s/i.test(rest) ? rest.replace(/^(um|uma|o|a)\s/i, '') : rest);
  }
  if (verbo.test(s)) {
    const resto = t.replace(/^\S+\s*/, '');
    const rs = sem(resto);
    const hora = /\b(\d{1,2}\s*(h|:|horas?)|amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d{1,2}|\d{1,2}\/\d{1,2})\b/.test(rs);
    // compromisso: "coloca visita amanhã 10h", "bota na agenda dentista terça 8h"
    if ((COMPROM.test(rs) || (/\b(na agenda|no calendario|na minha agenda)\b/.test(rs) && hora)) && !(tel && !hora)) {
      return 'marca ' + resto.replace(/\b(na|no|em|para a|pra a)\s+(minha\s+)?(agenda|calend[aá]rio)\b/gi, ' ').replace(/^(um|uma|o|a)\s+/i, '').replace(/\s+/g, ' ').trim();
    }
    // pessoa: "adiciona na agenda o José Vitor, telefone é 35..."
    if ((tel || PESSOA.test(rs) || /\b(na agenda|nos contatos|na carteira|na lista|no programa|no sistema|no cadastro)\b/.test(rs)) && (!NAO_PESSOA.test(rs) || PESSOA.test(rs) || tel) && !COMPROM.test(rs) && !/^(abre|abra|lanca|lance)\b/.test(s)) {
      let r = resto.replace(/\b(na|no|nos|em|para a|pra a|para o|pra o|para|pra)\s+(minha\s+)?(agenda|contatos?|carteira|lista|programa|sistema|cadastro)\b/gi, ' ').replace(/\b(telefone|fone|numero|celular|zap|whats(app)?|contato|tel)\s*(e|eh|é|:|=)?\s*(?=\(?\d)/gi, 'tel ').replace(/\s+/g, ' ').trim();
      if (!PESSOA.test(sem(r))) r = r.replace(/^(um|uma|o|a)\s+/i, ''); const tipo = PESSOA.test(sem(r)) ? '' : 'cliente ';
      return 'cadastra ' + tipo + r.replace(/^(o|a|um|uma)\s+(?=(cliente|contato|pessoa|comprador|vendedor|parceiro|corretor|inquilino|interessado))/i, '').replace(/^contato\b\s*(de\s+)?/i, 'cliente ').replace(/^(cliente|contato|pessoa|comprador|vendedor|parceiro|corretor|inquilino|interessado)\s+(do|da|de|dos|das)\s+/i, '$1 ').replace(/^(do|da|de)\s+/i, 'cliente ');
    }
  }
  // dinheiro entrando e saindo
  if (/\b(caiu (na conta|o pix)|me pagaram|o cliente pagou|pagaram|fez o pix|pix de)\b/.test(s)) t = t.replace(/\b(caiu (na conta|o pix)|me pagaram|o cliente pagou|pagaram|fez o pix|pix de)\b/i, 'recebi');
  if (/\b(foi gasto|gasto de|comprei|deu)\b/.test(s) && /\d/.test(s) && !/\bimovel|sitio|fazenda|casa\b/.test(s)) t = t.replace(/\b(foi gasto|gasto de|comprei|deu)\b/i, 'gastei');
  if (/\b(lucro|quanto (eu )?tenho|como (esta|estao) (o )?(meu )?(caixa|financeiro|financas|dinheiro)|financeiro|situacao financeira)\b/.test(s) && !/\b(recebi|gastei|paguei)\b/.test(s)) t = 'saldo do mes';
  // pedir para ver
  t = t.replace(/^me\s+(?=(mostra|mostre|exibe|exiba|fala|diz|diga)\b)/i, '');
  t = t.replace(/^(me )?(fala|diz|diga|exibe|exiba|da uma olhada em|d[aá] uma olhada nos?|deixa eu ver|quero ver|me mostre|mostre)\b/i, 'mostra');
  return t;
}
module.exports = { simplificar };
