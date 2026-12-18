'use strict';
// Recibo e comprovante de serviço para imprimir. NÃO é nota fiscal: nota fiscal só sai na prefeitura/SEFAZ.
const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function ate999(n) {
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, p = [];
  if (c) p.push(C[c]);
  if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
  return p.join(' e ');
}
function inteiro(n) {
  if (n === 0) return 'zero';
  const m = Math.floor(n / 1e6), k = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
  if (m) p.push(ate999(m) + (m === 1 ? ' milhão' : ' milhões'));
  if (k) p.push(k === 1 ? 'mil' : ate999(k) + ' mil');
  if (r) p.push(ate999(r));
  // "e" entre as partes só quando a última parte é menor que 100 ou múltiplo de 100
  return p.reduce((a, x, i) => (i === 0 ? x : a + ((i === p.length - 1 && (r < 100 || r % 100 === 0) && (r || k)) ? ' e ' : ', ') + x), '');
}
function porExtenso(v) {
  const t = Math.round(Number(v) * 100), r = Math.floor(t / 100), c = t % 100, o = [];
  if (r) o.push(inteiro(r) + (r === 1 ? ' real' : (r % 1e6 === 0 ? ' de reais' : ' reais')));
  if (c) o.push(inteiro(c) + (c === 1 ? ' centavo' : ' centavos'));
  return o.join(' e ') || 'zero real';
}
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = (n) => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function reciboHtml(x, cfg) {
  const e = cfg.empresa || {}, valor = Number(String(x.valor).replace(',', '.'));
  if (!(valor > 0)) throw new Error('Informe um valor maior que zero.');
  const comp = x.tipo === 'comprovante';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(x.data || '') ? new Date(x.data + 'T12:00:00') : new Date();
  const dataExt = `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
  const emissor = x.emissor === 'pessoal' ? { nome: String(x.nomeEmissor || '').trim() || e.resp || '', doc: String(x.docEmissor || '').trim() } : { nome: e.razao || cfg.nomeImobiliaria || '', doc: 'CNPJ ' + (e.cnpj || '') + (e.creci ? ' · CRECI ' + e.creci : '') };
  const titulo = comp ? 'COMPROVANTE DE SERVIÇO' : 'RECIBO';
  const num = esc(x.numero || d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(Math.floor(Math.random() * 900 + 100)));
  const texto = comp
    ? `Comprovamos que prestamos a <b>${esc(x.pagador || '________________')}</b>${x.doc ? ' (' + esc(x.doc) + ')' : ''} o serviço de <b>${esc(x.referente || 'intermediação imobiliária')}</b>, no valor de <b>${brl(valor)}</b> (${esc(porExtenso(valor))}).`
    : `Recebi de <b>${esc(x.pagador || '________________')}</b>${x.doc ? ' (' + esc(x.doc) + ')' : ''} a quantia de <b>${brl(valor)}</b> (${esc(porExtenso(valor))}), referente a <b>${esc(x.referente || '________________')}</b>. Por ser verdade, firmo o presente, dando plena quitação.`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo} ${num}</title><style>
body{font:15px/1.6 system-ui,Segoe UI,Arial;margin:0;padding:30px;color:#111}.box{max-width:720px;margin:0 auto;border:2px solid #222;border-radius:6px;padding:26px 30px}
h1{font-size:24px;letter-spacing:2px;margin:0}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;border-bottom:1px solid #999;padding-bottom:10px;margin-bottom:16px}
.v{font-size:20px;font-weight:700;border:2px solid #222;padding:6px 14px;border-radius:6px;white-space:nowrap}.mu{color:#555;font-size:13px}
.as{margin-top:56px;text-align:center}.as div{border-top:1px solid #222;width:320px;margin:0 auto;padding-top:4px}
.nf{margin-top:18px;font-size:12px;color:#a00;text-align:center}button{padding:8px 16px;margin:0 auto 14px;display:block}@media print{button{display:none}body{padding:0}}</style></head><body>
<button onclick="print()">Imprimir / salvar em PDF</button>
<div class="box"><div class="top"><div><h1>${titulo}</h1><div class="mu">Nº ${num}</div></div><div class="v">${brl(valor)}</div></div>
<p>${texto}</p>
${x.obs ? '<p class="mu">' + esc(x.obs) + '</p>' : ''}
<p>${esc(e.cidade || '')}, ${dataExt}.</p>
<div class="as"><div>${esc(emissor.nome)}</div><span class="mu">${esc(emissor.doc)}</span></div>
${comp ? '<div class="nf">Documento sem valor fiscal. Não substitui a nota fiscal de serviço, que é emitida na prefeitura.</div>' : ''}
</div></body></html>`;
}
module.exports = { porExtenso, reciboHtml };
