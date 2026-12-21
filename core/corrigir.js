'use strict';
// Corrige o que a pessoa escreveu ou falou (erros de digitação, sem acento, tudo minúsculo)
// antes do robozinho entender: palavras do programa, cidades e nomes próprios.
const L = require('./logic');
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const VOCAB = ('computador celular programa programas aplicativo notebook internet navegador arquivo arquivos senha instala instalar baixa baixar abre abrir executa executar contato contatos telefone cancela remarca reagenda apaga tira remove exclui passa muda troca atualiza anota salva guarda marca marcar agenda agendar visita visitas amanhã hoje semana mês cadastra cadastrar cadastre cliente clientes interessado interessados comprador compradores vendedor vendedores parceiro parceiros imóvel imóveis sítio sítios chácara chácaras fazenda fazendas casa casas apartamento terreno terrenos comercial pesquisa pesquisar procura procurar busca buscar encontre contrato contratos locação aluguel alugar venda vender compra comprar permuta arrendamento comodato autorização exclusividade avaliação proposta recibo sinal distrato aditivo vistoria finanças financeiro caixa entrada saída gastei paguei recebi comissão gasolina mercado mensagem mensagens whatsapp facebook instagram youtube publica publicar divulgar resumo ajuda backup carteira combinações cruzar documentos fotos preço valor milhão mil reais proprietário dono matrícula telefone endereço nome completo gerar pular cancelar continuar quero fazer preciso consultar compromissos compromisso quais quanto como onde estão minhas meus alqueires alqueire hectare hectares área').split(/\s+/);
const VN = new Map(VOCAB.map((w) => [n(w), w]));
const STOP = new Set('de do da dos das e em no na nos nas por para com que quer tel telefone cel celular whatsapp zap ate a o os as um uma ao aos amanha hoje ontem preco valor mil reais real quero comprar vender alugar comprador vendedor sitio casa terreno fazenda chacara apartamento imovel cliente'.split(' '));
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let min = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < min) min = cur[j]; }
    if (min > max) return max + 1; prev = cur;
  }
  return prev[b.length];
}
function palavra(w) { // devolve a palavra corrigida (ou a mesma)
  const core = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''); if (!core || core.length < 4 || /\d/.test(core)) return w;
  const k = n(core); if (VN.has(k)) return w.replace(core, VN.get(k));
  if (VN.has(k.replace(/s$/, '')) || VN.has(k + 's')) return w; // plural/singular
  const max = k.length >= 8 ? 2 : 1; let melhor = null, d = 9;
  for (const [vk, v] of VN) { if (Math.abs(vk.length - k.length) > max || vk.length < 5) continue; const x = lev(k, vk, max); if (x < d) { d = x; melhor = v; } }
  return melhor && d <= max && k.length >= 5 ? w.replace(core, melhor) : w;
}
const maiuscula = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
function corrigir(texto, conhecidos) {
  const CONH = new Map(); for (const nm of conhecidos || []) for (const w of String(nm || '').split(/\s+/)) if (w.length >= 3) CONH.set(n(w), w);
  let t = String(texto || '').replace(/\s+/g, ' ').trim(); if (!t) return t;
  // 1) cidades conhecidas (com ou sem acento, minúsculas, com um errinho)
  const nomes = L.CITIES.map((c) => c[0]).sort((a, b) => b.length - a.length);
  const pal = t.split(' ');
  for (let i = 0; i < pal.length; i++) {
    for (const c of nomes) {
      const k = c.split(' ').length; if (i + k > pal.length) continue;
      const seg = pal.slice(i, i + k).join(' '); const m = /^(.*?)([,.;!?]*)$/.exec(seg); const nn = n(m[1]), nc = n(c);
      if (nn === nc || (nc.length >= 7 && nn.length >= 6 && L.CIDADES_BASE.has(c) && lev(nn, nc, 1) <= 1 && !VN.has(nn))) { pal.splice(i, k, c + m[2]); break; }
    }
  }
  // 2) palavras do programa com erro de digitação
  const antesNome = /^(para|com|do|da|dona|seu|sr|sra|cliente|comprador|vendedor|chamado|chamada|cadastra|cadastre|cadastrar)$/;
  for (let i = 0; i < pal.length; i++) { if (i > 0 && antesNome.test(n(pal[i - 1]))) continue; if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(pal[i]) && i > 0) continue; pal[i] = palavra(pal[i]); }
  // 3) nomes próprios depois de "cadastra", "para o", "com a", "dona"...
  const gat = /^(cadastra\w*|cliente|comprador|vendedor|interessado|parceiro|propriet\w+|inquilino|chamad[oa]|dona|dono|seu|sr|sra|para|com)$/;
  for (let i = 0; i < pal.length - 1; i++) {
    if (!gat.test(n(pal[i]))) continue;
    let j = i + 1; while (j < pal.length && /^(o|a|um|uma|novo|nova|cliente|comprador|vendedor|interessado|parceiro|propriet\w+|chamad[oa])$/.test(n(pal[j]))) j++;
    let cont = 0;
    while (j < pal.length && cont < 4) {
      const core = pal[j].replace(/[,.;!?]+$/, ''), pt = pal[j].slice(core.length), k = n(core);
      if (!core || /\d/.test(core) || (STOP.has(k) && !/^(da|de|do|dos|das)$/.test(k)) || VN.has(k) || L.findCity(core)) break;
      if (/^(da|de|do|dos|das|e)$/.test(k)) { if (cont === 0 || j + 1 >= pal.length || /\d|^(quer|que|tel)/.test(n(pal[j + 1]))) break; pal[j] = k; j++; continue; }
      pal[j] = (CONH.get(k) || maiuscula(core)) + pt; cont++; j++; if (pt) break;
    }
  }
  return pal.join(' ');
}
module.exports = { corrigir };
