'use strict';
// GBI Studio — comandos estruturados. É por aqui que a IA (Gbizinho / Claude conectado) edita o vídeo POR DENTRO do programa,
// sem mouse, sem teclado e sem tela: cada comando mexe no projeto de verdade, fica registrado e pode ser desfeito.
const crypto = require('crypto');
const uid = () => 'c' + crypto.randomBytes(4).toString('hex');
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const lim = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const MODELOS = { titulo: { tam: 8.5, neg: 1, y: -30 }, subtitulo: { tam: 5, y: -20 }, preco: { tam: 7, neg: 1, y: 34, fundo: '#2e8b0f', fundoOp: 90 }, local: { tam: 5.5, neg: 1, y: -18 }, contato: { tam: 4.5, y: 44, fundo: '#000000', fundoOp: 55 }, livre: { tam: 6, y: 0 } };
const CAMPOS_CLIPE = { escala: [10, 500, 100], x: [-300, 300, 0], y: [-300, 300, 0], rot: [-360, 360, 0], op: [0, 100, 100], brilho: [-100, 100, 0], contraste: [-100, 100, 0], saturacao: [-100, 100, 0], vol: [0, 400, 100], fadeIn: [0, 60, 0], fadeOut: [0, 60, 0] };
const CAMPOS_TEXTO = { t: 's', fonte: 's', cor: 's', contorno: 's', fundo: 's', alin: 's', tam: [1, 40, 6], contornoL: [0, 20, 0], fundoOp: [0, 100, 0], larg: [20, 100, 88], neg: [0, 1, 0], it: [0, 1, 0], sombra: [0, 1, 1] };

function tipoDoClipe(p, c) { const f = p.faixas.find((x) => x.id === c.faixa); if (!f) return 'video'; if (f.tipo !== 'video') return f.tipo; const m = (p.midias || []).find((x) => x.id === c.midia); return m && m.tipo === 'imagem' ? 'imagem' : 'video'; }
const totalDe = (p) => p.clipes.reduce((a, c) => Math.max(a, c.ini + c.dur), 0);

function achaMidia(p, ref) {
  const L = p.midias || []; if (ref == null || ref === '') return null; if (typeof ref === 'number') return L[ref - 1] || null;
  const s = String(ref); let m = L.find((x) => x.id === s); if (m) return m; const k = norm(s);
  const ex = L.filter((x) => norm(x.nome) === k); if (ex.length === 1) return ex[0];
  const par = L.filter((x) => norm(x.nome).includes(k)); if (par.length === 1) return par[0]; if (par.length > 1) throw new Error('Mais de uma mídia combina com "' + s + '": ' + par.slice(0, 5).map((x) => x.nome).join(', ') + '. Use o id.');
  if (/^\d+$/.test(s) && L[Number(s) - 1]) return L[Number(s) - 1]; return null;
}
const achaClipe = (p, id) => { const c = p.clipes.find((x) => x.id === id); if (!c) throw new Error('Clipe "' + id + '" não existe. Use acao "ver" para listar os ids.'); return c; };
function faixaPara(p, tipo, ref) {
  if (ref) { const f = p.faixas.find((x) => x.id === ref || norm(x.nome) === norm(ref)); if (!f) throw new Error('Faixa "' + ref + '" não existe.'); return f; }
  return p.faixas.find((f) => f.tipo === tipo && !f.bloq) || p.faixas.find((f) => f.tipo === tipo);
}
function novoClipeMidia(p, m, o) {
  const ehAud = m.tipo === 'audio'; const f = o.faixa ? faixaPara(p, null, o.faixa) : faixaPara(p, ehAud ? 'musica' : 'video');
  if (!f) throw new Error('Não há faixa para esta mídia.'); if (f.bloq) throw new Error('A faixa "' + f.nome + '" está bloqueada.');
  if (ehAud !== (f.tipo === 'audio' || f.tipo === 'musica')) throw new Error('A mídia "' + m.nome + '" não cabe na faixa "' + f.nome + '" (áudio só em faixa de áudio/música; vídeo e foto em faixa de vídeo).');
  const fim = p.clipes.filter((c) => c.faixa === f.id).reduce((a, c) => Math.max(a, c.ini + c.dur), 0);
  const corte = ehAud || m.tipo === 'video' ? lim(o.corte, 0, Math.max(0, m.dur - 0.1), 0) : 0;
  const durMax = m.tipo === 'imagem' ? 600 : Math.max(0.1, m.dur - corte);
  const c = { id: uid(), faixa: f.id, midia: m.id, ini: o.ini != null ? Math.max(0, num(o.ini, 0)) : fim, dur: o.dur != null ? lim(o.dur, 0.1, durMax, durMax) : (m.tipo === 'imagem' ? lim(o.dur, 0.5, 600, 4) : durMax), corte, vel: 1, vol: ehAud && f.tipo === 'musica' ? 60 : 100, escala: 100, x: 0, y: 0, rot: 0, op: 100, ajuste: 'cobrir', fadeIn: 0, fadeOut: 0, brilho: 0, contraste: 0, saturacao: 0, nomeMidia: m.nome };
  if (ehAud) delete c.ajuste; return c;
}
function novoTexto(p, o) {
  const f = faixaPara(p, 'texto', o.faixa); if (!f) throw new Error('Não há faixa de texto.'); if (f.bloq) throw new Error('A faixa de texto está bloqueada.');
  const M = MODELOS[o.modelo] || MODELOS.livre; const t = String(o.texto == null ? '' : o.texto).slice(0, 400); if (!t.trim()) throw new Error('O texto está vazio.');
  const tx = { t, fonte: o.fonte || 'Arial', tam: lim(o.tam, 1, 40, M.tam), neg: o.neg != null ? (o.neg ? 1 : 0) : (M.neg || 0), it: 0, cor: o.cor || '#ffffff', contorno: '#000000', contornoL: 0, sombra: 1, fundo: o.fundo || M.fundo || '#000000', fundoOp: o.fundoOp != null ? lim(o.fundoOp, 0, 100, 0) : (M.fundoOp || 0), alin: o.alin || 'center', larg: 88 };
  return { id: uid(), faixa: f.id, ini: Math.max(0, num(o.ini, 0)), dur: lim(o.dur, 0.3, 3600, 3), x: lim(o.x, -300, 300, 0), y: lim(o.y, -300, 300, M.y), rot: 0, op: 100, fadeIn: lim(o.fadeIn, 0, 10, 0.3), fadeOut: lim(o.fadeOut, 0, 10, 0.3), texto: tx };
}
function dividirEm(p, t, ids) {
  const alvo = ids && ids.length ? ids.map((i) => achaClipe(p, i)) : p.clipes.slice(); let n = 0;
  for (const c of alvo) {
    const f = p.faixas.find((x) => x.id === c.faixa); if (f && f.bloq) continue; if (!(t > c.ini + 0.05 && t < c.ini + c.dur - 0.05)) continue;
    const d = t - c.ini; const k = JSON.parse(JSON.stringify(c)); k.id = uid(); k.ini = t; k.dur = c.dur - d; k.corte = num(c.corte, 0) + d * num(c.vel, 1); k.fadeIn = 0; c.dur = d; c.fadeOut = 0; p.clipes.push(k); n++;
  }
  if (!n) throw new Error('Nenhum clipe é atravessado pelo tempo ' + t + ' s.'); return n;
}

// aplica uma lista de comandos; devolve resumo do que foi feito. Lança erro (e o chamador NÃO grava nada) se algum falhar.
function aplicar(p, cmds) {
  const feito = [];
  for (const [i, c] of cmds.entries()) {
    const op = norm(c.op || c.acao || ''); const ctx = (m) => new Error('Comando ' + (i + 1) + ' (' + op + '): ' + m);
    try {
      if (op === 'adicionar_midia') { const m = achaMidia(p, c.midia); if (!m) throw new Error('mídia "' + c.midia + '" não está na biblioteca do projeto'); const k = novoClipeMidia(p, m, c); p.clipes.push(k); feito.push('Coloquei "' + m.nome + '" na linha do tempo (clipe ' + k.id + ', ' + k.ini.toFixed(1) + ' s por ' + k.dur.toFixed(1) + ' s).'); }
      else if (op === 'sequencia') { const durF = lim(c.dur_foto, 0.5, 60, 4); let n = 0; for (const r of c.midias || []) { const m = achaMidia(p, r); if (!m) throw new Error('mídia "' + r + '" não encontrada'); if (m.tipo === 'audio') continue; p.clipes.push(novoClipeMidia(p, m, { dur: m.tipo === 'imagem' ? durF : undefined, faixa: c.faixa })); n++; } feito.push(n + ' mídia(s) em sequência.'); }
      else if (op === 'adicionar_texto') { const k = novoTexto(p, c); p.clipes.push(k); feito.push('Texto "' + k.texto.t.slice(0, 30) + '" colocado (clipe ' + k.id + ').'); }
      else if (op === 'dividir') { const n = dividirEm(p, num(c.em, NaN), c.clipe ? [c.clipe] : (c.clipes || null)); feito.push('Dividi em ' + c.em + ' s (' + n + ' clipe(s)).'); }
      else if (op === 'excluir') { const ids = c.clipes || (c.clipe ? [c.clipe] : []); if (!ids.length) throw new Error('diga quais clipes'); for (const id of ids) { const k = achaClipe(p, id); const f = p.faixas.find((x) => x.id === k.faixa); if (f && f.bloq) throw new Error('faixa bloqueada'); if (c.juntar) for (const o of p.clipes) if (o.faixa === k.faixa && o !== k && o.ini >= k.ini + k.dur - 0.001 && !ids.includes(o.id)) o.ini = Math.max(0, o.ini - k.dur); p.clipes = p.clipes.filter((x) => x !== k); } feito.push(ids.length + ' clipe(s) removido(s) da linha do tempo (arquivos continuam na biblioteca).'); }
      else if (op === 'mover') { const k = achaClipe(p, c.clipe); if (c.ini != null) k.ini = Math.max(0, num(c.ini, k.ini)); if (c.faixa) { const f = faixaPara(p, null, c.faixa); const tp = tipoDoClipe(p, k); const ok = tp === 'texto' ? f.tipo === 'texto' : (tp === 'audio' || tp === 'musica') ? (f.tipo === 'audio' || f.tipo === 'musica') : f.tipo === 'video'; if (!ok) throw new Error('faixa incompatível'); k.faixa = f.id; } feito.push('Movi o clipe ' + k.id + ' para ' + k.ini.toFixed(1) + ' s.'); }
      else if (op === 'aparar') { const k = achaClipe(p, c.clipe); const m = (p.midias || []).find((x) => x.id === k.midia); const vel = num(k.vel, 1); if (c.ini != null) { const ni = Math.max(0, num(c.ini, k.ini)); const d = ni - k.ini; if (m && m.tipo !== 'imagem') { const nc = num(k.corte, 0) + d * vel; if (nc < 0) throw new Error('não dá para começar antes do início do arquivo'); k.corte = nc; } k.dur = Math.max(0.1, k.dur - d); k.ini = ni; } if (c.dur != null) { let nd = Math.max(0.1, num(c.dur, k.dur)); if (m && m.tipo !== 'imagem') nd = Math.min(nd, (m.dur - num(k.corte, 0)) / vel); k.dur = nd; } feito.push('Aparei o clipe ' + k.id + ' (começa em ' + k.ini.toFixed(1) + ' s, dura ' + k.dur.toFixed(1) + ' s).'); }
      else if (op === 'propriedades' || op === 'props') { const ids = c.clipes || [c.clipe]; for (const id of ids) { const k = achaClipe(p, id); for (const [campo, [a, b, d]] of Object.entries(CAMPOS_CLIPE)) if (c[campo] != null) k[campo] = lim(c[campo], a, b, d); if (c.ajuste === 'cobrir' || c.ajuste === 'conter') k.ajuste = c.ajuste; if (c.vel != null) { const m = (p.midias || []).find((x) => x.id === k.midia); if (m && m.tipo !== 'imagem') { const v = lim(c.vel, 0.1, 8, 1); const dsrc = k.dur * num(k.vel, 1); k.vel = v; k.dur = Math.max(0.1, dsrc / v); } } } feito.push('Ajustei as propriedades de ' + ids.length + ' clipe(s).'); }
      else if (op === 'texto') { const k = achaClipe(p, c.clipe); if (!k.texto) throw new Error('este clipe não é de texto'); for (const [campo, def] of Object.entries(CAMPOS_TEXTO)) if (c[campo] != null) k.texto[campo] = def === 's' ? String(c[campo]).slice(0, 400) : lim(c[campo], def[0], def[1], def[2]); feito.push('Editei o texto do clipe ' + k.id + '.'); }
      else if (op === 'formato') { const f = p.formato = p.formato || {}; if (c.aspecto) { if (!['9:16', '16:9', '1:1', '4:5', 'p'].includes(c.aspecto)) throw new Error('aspecto deve ser 9:16, 16:9, 1:1, 4:5 ou p (personalizado)'); f.aspecto = c.aspecto; } if (c.pw) f.pw = lim(c.pw, 1, 100, 16); if (c.ph) f.ph = lim(c.ph, 1, 100, 9); if (c.res) { if (![720, 1080, 1440, 2160].includes(Number(c.res))) throw new Error('res deve ser 720, 1080, 1440 (2K) ou 2160 (4K)'); f.res = Number(c.res); } if (c.fps) { if (![24, 25, 30, 50, 60].includes(Number(c.fps))) throw new Error('fps deve ser 24, 25, 30, 50 ou 60'); f.fps = Number(c.fps); } feito.push('Formato: ' + f.aspecto + ', ' + f.res + 'p, ' + f.fps + ' fps.'); }
      else if (op === 'marcador') { p.marcadores = p.marcadores || []; p.marcadores.push(Math.max(0, Math.round(num(c.t, 0) * 100) / 100)); feito.push('Marcador em ' + c.t + ' s.'); }
      else if (op === 'faixa_add') { if (!['video', 'texto', 'audio', 'musica'].includes(c.tipo)) throw new Error('tipo deve ser video, texto, audio ou musica'); const n = p.faixas.filter((f) => f.tipo === c.tipo).length + 1; const f = { id: c.tipo.slice(0, 2) + crypto.randomBytes(2).toString('hex'), tipo: c.tipo, nome: String(c.nome || { video: 'Vídeo', texto: 'Texto', audio: 'Áudio', musica: 'Música' }[c.tipo] + ' ' + n).slice(0, 30) }; const idx = c.tipo === 'texto' ? 0 : c.tipo === 'video' ? p.faixas.findIndex((x) => x.tipo === 'video') : p.faixas.length; p.faixas.splice(idx, 0, f); feito.push('Faixa "' + f.nome + '" adicionada (id ' + f.id + ').'); }
      else if (op === 'faixa') { const f = faixaPara(p, null, c.faixa); if (c.bloquear != null) f.bloq = !!c.bloquear; if (c.ocultar != null) f.oculta = !!c.ocultar; if (c.mudo != null) f.mudo = !!c.mudo; feito.push('Faixa "' + f.nome + '" atualizada.'); }
      else if (op === 'nome') { p.nome = String(c.nome || '').slice(0, 80) || p.nome; feito.push('Projeto chamado "' + p.nome + '".'); }
      else throw new Error('comando desconhecido. Use: adicionar_midia, sequencia, adicionar_texto, dividir, excluir, mover, aparar, propriedades, texto, formato, marcador, faixa_add, faixa, nome');
    } catch (e) { throw e.message.startsWith('Comando ') ? e : ctx(e.message); }
  }
  return feito;
}

// ---------- dados reais do imóvel (nada é inventado) ----------
const brl = (v) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function dadosImovel(i, emp) {
  const d = {}; const un = { m2: 'm²', alqueire: 'alqueire(s)', hectare: 'hectare(s)' }[i.areaUnidade] || 'm²';
  if (i.titulo) d.nome = i.titulo; if (i.preco) d.preco = brl(i.preco);
  const loc = [i.bairro, i.cidade].filter(Boolean).join(' - '); if (loc) d.local = loc; if (i.area) d.area = 'Área: ' + String(i.area).replace('.', ',') + ' ' + un;
  const q = []; if (i.quartos) q.push(i.quartos + (i.quartos > 1 ? ' quartos' : ' quarto')); if (i.banheiros) q.push(i.banheiros + (i.banheiros > 1 ? ' banheiros' : ' banheiro')); if (i.vagas) q.push(i.vagas + (i.vagas > 1 ? ' vagas' : ' vaga')); if (q.length) d.comodos = q.join('  ·  ');
  if (emp && emp.whatsapp) d.whatsapp = 'WhatsApp: ' + emp.whatsapp; if (emp && emp.creci) d.creci = 'CRECI ' + emp.creci; return d;
}
// fotos/vídeos do imóvel em sequência + nome, local, preço e contato (só o que existe no cadastro)
function montarImovel(p, i, emp, opcoes) {
  opcoes = opcoes || {}; const durF = lim(opcoes.dur_foto, 1, 30, 4); const fv = faixaPara(p, 'video'); const ft = faixaPara(p, 'texto');
  const midias = (p.midias || []).filter((m) => (m.tipo === 'imagem' || m.tipo === 'video') && (!opcoes.somenteIds || opcoes.somenteIds.includes(m.id)));
  if (!midias.length) throw new Error('Não há fotos nem vídeos do imóvel na biblioteca do projeto.');
  let at = p.clipes.filter((c) => c.faixa === fv.id).reduce((a, c) => Math.max(a, c.ini + c.dur), 0); const ini0 = at;
  for (const m of midias) { const dur = m.tipo === 'imagem' ? durF : Math.min(m.dur, 6); const k = novoClipeMidia(p, m, { ini: at, dur }); k.fadeOut = 0.3; p.clipes.push(k); at += dur; }
  const d = dadosImovel(i, emp); const tx = (modelo, texto, a, b) => { if (!texto) return; p.clipes.push(novoTexto(p, { modelo, texto, ini: a, dur: Math.max(1, b - a) })); };
  const topo = Math.min(4, at - ini0), base = Math.max(ini0, at - 4);
  tx('titulo', d.nome, ini0 + 0.3, ini0 + topo); tx('local', d.local, ini0 + 0.3, ini0 + topo); tx('preco', d.preco, base, at); tx('contato', d.whatsapp, base, at);
  return { fotos: midias.length, duracao: Math.round((at - ini0) * 10) / 10, usou: Object.keys(d) };
}

function descrever(p) {
  return {
    id: p.id, nome: p.nome, formato: p.formato, duracao: Math.round(totalDe(p) * 100) / 100, imovelId: p.imovelId || '', rev: p.rev || 0,
    midias: (p.midias || []).map((m, i) => ({ n: i + 1, id: m.id, nome: m.nome, tipo: m.tipo, dur: m.dur, w: m.w, h: m.h, temAudio: !!m.temAudio })),
    faixas: p.faixas.map((f) => ({ id: f.id, nome: f.nome, tipo: f.tipo, bloqueada: !!f.bloq, oculta: !!f.oculta, muda: !!f.mudo })),
    clipes: p.clipes.slice().sort((a, b) => a.ini - b.ini).map((c) => { const m = (p.midias || []).find((x) => x.id === c.midia); return { id: c.id, faixa: c.faixa, tipo: tipoDoClipe(p, c), nome: c.texto ? c.texto.t : (m ? m.nome : ''), ini: Math.round(c.ini * 100) / 100, dur: Math.round(c.dur * 100) / 100, vel: c.vel || 1, vol: c.vol, escala: c.escala, op: c.op }; }),
    marcadores: p.marcadores || [],
  };
}
module.exports = { aplicar, montarImovel, dadosImovel, descrever, achaMidia, totalDe };
