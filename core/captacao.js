'use strict';
// Gera uma página simples ("Quer vender seu sítio?") para você publicar onde quiser.
// Sem servidor: a pessoa preenche, autoriza o contato e o WhatsApp abre com tudo escrito, para ela mesma enviar.
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function paginaCaptacao({ nome, whatsapp, logoDataUrl }) {
  const num = String(whatsapp || '').replace(/\D/g, '');
  const n = num.length >= 10 && num.length <= 11 ? '55' + num : num;
  const nomeJs = JSON.stringify(String(nome || '')).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(nome)} — Fale com a gente</title>
<style>
:root{--g:#1f5a2e;--o:#b8862e;--bg:#f7f4ef;--tx:#17301c}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:520px;margin:0 auto;padding:24px 18px 48px}
header{text-align:center}header img{width:120px;height:120px;border-radius:50%;box-shadow:0 6px 18px rgba(23,48,28,.15)}
h1{font-size:24px;margin:12px 0 4px}p.s{margin:0 0 18px;color:#5d6a5c}
form{background:#fff;border:1px solid #e6e0d4;border-radius:18px;padding:18px;box-shadow:0 6px 18px rgba(23,48,28,.08)}
label{display:block;font-size:13px;color:#5d6a5c;margin:12px 0 4px}
input,select,textarea{width:100%;font:inherit;padding:11px;border:1px solid #e6e0d4;border-radius:10px;background:#fbfaf7}
.ck{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--tx);margin-top:14px}.ck input{width:auto;margin-top:3px}
button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:var(--g);color:#fff;font:600 16px inherit;cursor:pointer;box-shadow:0 0 0 2px var(--o) inset}
.f{font-size:12px;color:#7a8578;margin-top:14px;text-align:center}
</style></head><body><main>
<header>${logoDataUrl ? `<img src="${logoDataUrl}" alt="${esc(nome)}">` : ''}<h1>${esc(nome)}</h1><p class="s">Quer vender, comprar ou alugar um imóvel? Conte para a gente.</p></header>
<form id="f">
<label for="q">O que você quer?</label>
<select id="q"><option>Vender meu imóvel</option><option>Comprar um imóvel</option><option>Alugar um imóvel</option><option>Colocar meu imóvel para alugar</option></select>
<label for="n">Seu nome</label><input id="n" required>
<label for="w">Seu WhatsApp (com DDD)</label><input id="w" inputmode="tel" required>
<label for="t">Tipo de imóvel</label>
<select id="t"><option>Sítio</option><option>Fazenda</option><option>Chácara</option><option>Casa</option><option>Apartamento</option><option>Terreno</option><option>Comercial</option></select>
<label for="c">Cidade ou região</label><input id="c" required>
<label for="a">Tamanho (ex.: 3 alqueires, 200 m²)</label><input id="a">
<label for="v">Valor (quanto quer receber ou pagar)</label><input id="v">
<label for="m">Mais detalhes</label><textarea id="m" rows="3"></textarea>
<label class="ck"><input type="checkbox" id="ok" required><span>Autorizo ${esc(nome)} a entrar em contato comigo pelo WhatsApp sobre este assunto.</span></label>
<button type="submit">Enviar pelo WhatsApp</button>
<div class="f">Ao tocar no botão, o WhatsApp abre com sua mensagem pronta. É só enviar.</div>
</form></main>
<script>
document.getElementById('f').addEventListener('submit',function(e){e.preventDefault();
var g=function(i){return document.getElementById(i).value.trim()};
var t='Olá! Quero falar com a '+${nomeJs}+'.\\n'+'Interesse: '+g('q')+'\\nNome: '+g('n')+'\\nWhatsApp: '+g('w')+'\\nImóvel: '+g('t')+'\\nLocal: '+g('c')+(g('a')?'\\nTamanho: '+g('a'):'')+(g('v')?'\\nValor: '+g('v'):'')+(g('m')?'\\nDetalhes: '+g('m'):'')+'\\nAutorizo o contato pelo WhatsApp.';
location.href='https://wa.me/${n}?text='+encodeURIComponent(t);});
</script></body></html>`;
}

module.exports = { paginaCaptacao };
