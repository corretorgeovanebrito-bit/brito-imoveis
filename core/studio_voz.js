'use strict';
// Comandos de texto/voz do Gbizinho para o GBI Studio (sem IA): abrir o Studio e tirar vácuos de vídeos de uma pasta.
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (x) => { x = Math.round(x); return x >= 60 ? Math.floor(x / 60) + ' min ' + (x % 60) + ' s' : x + ' s'; };

async function esperar(st, id, limiteMs) {
  const ini = Date.now();
  for (;;) { const t = st.statusTarefa(id); if (t.estado === 'pronto' || t.estado === 'erro') return t; if (Date.now() - ini > limiteMs) return t; await dorme(400); }
}

// devolve texto de resposta, ou null se a frase não é do Studio
async function tratar(act, orig, s, out) {
  const st = act.studio; if (!st) return null;
  const falaStudio = /\b(gbi )?studio\b|\bestudio\b/.test(s);
  const abrir = /\b(abr\w+|inici\w+|ir para|vai para|va para|mostr\w+)\b/.test(s) && falaStudio && !/\b(pasta|tir\w+|cort\w+|edit\w+)\b/.test(s);
  if (abrir) { try { await st.comando({ acao: 'abrir' }, 'Gbizinho'); } catch (e) { return 'Não consegui abrir o GBI Studio: ' + e.message; } out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' }); return 'Pronto, abri o GBI Studio.'; }

  const vacuo = /\b(vacuos?|pausas?|silencios?|partes sem fala|trechos sem fala|buracos?)\b/.test(s) && /\b(tir\w+|cort\w+|remov\w+|elimin\w+|apag\w+|limp\w+)\b/.test(s);
  const edit = /\b(edit\w+|monte|montar|corrig\w+|arrum\w+)\b/.test(s) && /\b(video|videos|pasta|filmagem)\b/.test(s);
  if (!vacuo && !edit) return null;

  // pasta: "da pasta Canon", "pasta de nome canon"
  const m = /\bpasta\s+(?:de nome |chamada |com nome )?["']?([a-z0-9_\- ]{2,40}?)["']?(?=\s+(?:da|do|na|no|e|que|pra|para|tire|tira|corte|corta|remov\w+|com|,)\b|[.,;!?]|$)/.exec(s);
  let pasta = m ? m[1].trim() : '';
  if (!pasta) return 'De qual pasta é o vídeo? Diga, por exemplo: "edite o vídeo da pasta Canon e tire os vácuos".';
  if (!vacuo) return 'Entendi que é para editar a pasta "' + pasta + '". O que faço? Por enquanto sei tirar os vácuos (pausas). Diga: "tire os vácuos".';

  const num = (re) => { const x = re.exec(s.replace(',', '.')); return x ? Number(x[1]) : undefined; };
  const minimo = num(/(?:maior(?:es)? que|mais de|acima de|de)\s*(\d+(?:\.\d+)?)\s*(?:s\b|seg)/);
  let lista;
  try { lista = await st.comando({ acao: 'listar_midia', pasta }, 'Gbizinho'); } catch (e) { return 'Não achei essa pasta: ' + e.message; }
  const vids = (lista.arquivos || lista.midias || []).filter((x) => x.tipo === 'video');
  if (!vids.length) return 'Achei a pasta "' + pasta + '", mas não tem vídeo dentro.';
  let r1; try { r1 = await st.comando({ acao: 'criar_projeto', pasta }, 'Gbizinho'); } catch (e) { return 'Não consegui importar: ' + e.message; }
  const t1 = await esperar(st, r1.tarefa_id, 20 * 60000);
  if (t1.estado !== 'pronto') return 'A importação não terminou: ' + (t1.erro || 'demorou demais') + '. Seus vídeos originais continuam intactos.';
  const pid = r1.projeto_id;
  const r2 = await st.comando({ acao: 'cortar_silencios', projetoId: pid, silencio_minimo: minimo }, 'Gbizinho');
  const t2 = await esperar(st, r2.tarefa_id, 30 * 60000);
  if (t2.estado !== 'pronto') return 'O corte das pausas não terminou: ' + (t2.erro || 'demorou demais') + '. Os originais continuam intactos.';
  const r = t2.resultado || {};
  try { await st.comando({ acao: 'abrir', projetoId: pid }, 'Gbizinho'); } catch (e) { /* tela pode não estar disponível */ }
  out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' });
  const info = vids.length + ' vídeo(s) da pasta "' + pasta + '" importado(s) (cópia; o original não foi mexido). ';
  if (!r.alterado) return info + 'Não cortei nada. ' + (r.aviso || 'Não achei pausas longas.') + ' Abri o projeto no GBI Studio.';
  return info + 'Tirei ' + (r.totalCortes || (r.cortes || []).length) + ' pausa(s): de ' + seg(r.antes) + ' para ' + seg(r.depois) + '. Abri o projeto no GBI Studio para você conferir. Para voltar, diga "desfaz" no Studio. ' + (r.aviso ? r.aviso + ' ' : '') + 'Obs.: o corte é por volume e tempo de silêncio, não entende palavras; confira as emendas.';
}
module.exports = { tratar };
