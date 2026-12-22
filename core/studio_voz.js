'use strict';
// Comandos de texto/voz do Gbizinho para o GBI Studio (sem IA): abrir o Studio e tirar vácuos de vídeos de uma pasta.
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (x) => { x = Math.round(x); return x >= 60 ? Math.floor(x / 60) + ' min ' + (x % 60) + ' s' : x + ' s'; };

function reg(act, tool, a, r) { try { act.ponte && act.ponte._registrar('Gbizinho', tool, a, r, { aba: 'studio' }); } catch (e) { /* faixa é opcional */ } }
async function esperar(st, id, limiteMs) {
  const ini = Date.now();
  for (;;) { const t = st.statusTarefa(id); if (t.estado !== 'rodando') return t; if (Date.now() - ini > limiteMs) return t; await dorme(400); }
}

// devolve texto de resposta, ou null se a frase não é do Studio
async function tratar(act, orig, s, out) {
  const st = act.studio; if (!st) return null;
  const falaStudio = /\b(gbi )?studio\b|\bestudio\b/.test(s);
  const abrir = /\b(abr\w+|inici\w+|ir para|vai para|va para|mostr\w+)\b/.test(s) && falaStudio && !/\b(pasta|tir\w+|cort\w+|edit\w+)\b/.test(s);
  if (abrir) { try { await st.comando({ acao: 'abrir' }, 'Gbizinho'); } catch (e) { return 'Não consegui abrir o GBI Studio: ' + e.message; } out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' }); return 'Pronto, abri o GBI Studio.'; }

  const ctx = falaStudio || /\b(video|videos|projeto|corte|cortes)\b/.test(s); const recente = st.atualId && st.atualId() && Date.now() - (act._studioUlt || 0) < 3 * 3600e3;
  if (recente && /^(por favor )?(desfaz\w*|volta\w*|cancela a edicao|desfazer)( isso| a edicao| o corte| os cortes| tudo| o video)?[.!]?$/.test(s.trim())) {
    try { const r = await st.comando({ acao: 'desfazer' }, 'Gbizinho'); return 'Desfeito. O vídeo voltou para ' + seg(r.projeto && r.projeto.duracao || 0) + '.'; } catch (e) { return 'Não deu para desfazer: ' + e.message; }
  }
  if (recente && /\b(exporta\w*|renderiz\w*|salva\w* o video|gera\w* o mp4)\b/.test(s) && ctx) {
    try { const r = await st.comando({ acao: 'exportar' }, 'Gbizinho'); out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' }); return 'Comecei a exportar o MP4 (roda aqui no seu computador, sem gastar créditos). Acompanhe no GBI Studio. Não publico nada em rede social sozinho.'; } catch (e) { return 'Não consegui exportar: ' + e.message; }
  }
  if (recente && /\b(reels|vertical|stories|tiktok|shorts|9 ?: ?16|quadrado|1 ?: ?1|4 ?: ?5|horizontal|16 ?: ?9)\b/.test(s) && /\b(formato|deix\w+|mud\w+|troc\w+|coloc\w+|po[eh]?|faz\w*)\b/.test(s)) {
    const asp = /\b(reels|vertical|stories|tiktok|shorts|9 ?: ?16)\b/.test(s) ? '9:16' : /\b(quadrado|1 ?: ?1)\b/.test(s) ? '1:1' : /4 ?: ?5/.test(s) ? '4:5' : '16:9';
    try { await st.comando({ acao: 'editar', comandos: [{ op: 'formato', aspecto: asp }] }, 'Gbizinho'); act._studioUlt = Date.now(); return 'Troquei o formato do projeto para ' + asp + '. Os vídeos ficam preenchendo o quadro (cortando as bordas); ajuste o enquadramento no Studio se precisar.'; } catch (e) { return 'Não consegui trocar o formato: ' + e.message; }
  }
  if ((ctx || recente) && /\b(legend\w+|transcre\w+|transcric\w+)\b/.test(s)) return 'Legenda automática ainda não existe no GBI Studio: ela precisa de transcrição da fala, que é a próxima etapa. Não vou inventar legenda. Posso tirar os vácuos, trocar o formato e exportar.';
  const importar = /\b(import\w+|traz\w*|coloc\w+|po[eh]?|carreg\w+|abr\w+)\b/.test(s) && /\bpasta\b/.test(s) && /\b(video|videos|filmagem|arquivos)\b/.test(s) && !/\b(vacuo\w*|pausas?|silenc\w+|tir\w+|cort\w+)\b/.test(s);

  const vacuo = /\b(vacuos?|pausas?|silencios?|partes sem fala|trechos sem fala|buracos?)\b/.test(s) && /\b(tir\w+|cort\w+|remov\w+|elimin\w+|apag\w+|limp\w+)\b/.test(s);
  const edit = /\b(edit\w+|monte|montar|corrig\w+|arrum\w+)\b/.test(s) && /\b(video|videos|pasta|filmagem)\b/.test(s);
  if (!vacuo && !edit && !importar) return null;

  // pasta: "da pasta Canon", "pasta de nome canon"
  const m = /\bpasta\s+(?:de nome |chamada |com nome )?["']?([a-z0-9_\- ]{2,40}?)["']?(?=\s+(?:da|do|na|no|e|que|pra|para|tire|tira|tirando|corte|corta|cortando|removendo|remov\w+|importe|importa|com|,)\b|[.,;!?]|$)/.exec(s);
  let pasta = m ? m[1].trim() : '';
  if (!pasta) return 'De qual pasta é o vídeo? Diga, por exemplo: "edite o vídeo da pasta Canon e tire os vácuos".';
  if (importar && !vacuo) { try { const r1 = await st.comando({ acao: 'criar_projeto', pasta }, 'Gbizinho'); reg(act, 'studio_criar_projeto', { pasta }, r1); const t1 = await esperar(st, r1.tarefa_id, 20 * 60000); if (t1.estado !== 'pronto') return 'A importação não terminou: ' + (t1.erro || 'demorou demais'); act._studioUlt = Date.now(); await st.comando({ acao: 'abrir', projetoId: r1.projeto_id }, 'Gbizinho').catch(() => {}); out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' }); return 'Importei (cópia) os vídeos da pasta "' + pasta + '" e abri o GBI Studio. O original não foi mexido.'; } catch (e) { return 'Não consegui importar: ' + e.message; } }
  if (!vacuo) return 'Entendi que é para editar a pasta "' + pasta + '". O que faço? Por enquanto sei tirar os vácuos (pausas). Diga: "tire os vácuos".';

  const num = (re) => { const x = re.exec(s.replace(',', '.')); return x ? Number(x[1]) : undefined; };
  const minimo = num(/(?:maior(?:es)? que|mais de|acima de|de)\s*(\d+(?:\.\d+)?)\s*(?:s\b|seg)/);
  let lista;
  try { lista = await st.comando({ acao: 'listar_midia', pasta }, 'Gbizinho'); } catch (e) { return 'Não achei essa pasta: ' + e.message; }
  const vids = (lista.arquivos || lista.midias || []).filter((x) => x.tipo === 'video');
  if (!vids.length) return 'Achei a pasta "' + pasta + '", mas não tem vídeo dentro.';
  let r1; try { r1 = await st.comando({ acao: 'criar_projeto', pasta }, 'Gbizinho'); } catch (e) { return 'Não consegui importar: ' + e.message; }
  reg(act, 'studio_criar_projeto', { pasta }, r1); const t1 = await esperar(st, r1.tarefa_id, 20 * 60000);
  if (t1.estado !== 'pronto') return 'A importação não terminou: ' + (t1.erro || 'demorou demais') + '. Seus vídeos originais continuam intactos.';
  const pid = r1.projeto_id;
  const r2 = await st.comando({ acao: 'cortar_silencios', projetoId: pid, silencio_minimo: minimo }, 'Gbizinho');
  reg(act, 'studio_cortar_silencios', { pasta }, r2); const t2 = await esperar(st, r2.tarefa_id, 30 * 60000);
  if (t2.estado !== 'pronto') return 'O corte das pausas não terminou: ' + (t2.erro || 'demorou demais') + '. Os originais continuam intactos.';
  act._studioUlt = Date.now(); const r = t2.resultado || {};
  try { await st.comando({ acao: 'abrir', projetoId: pid }, 'Gbizinho'); } catch (e) { /* tela pode não estar disponível */ }
  out.acoes.push({ texto: 'Abrir GBI Studio', tab: 'studio' });
  const info = vids.length + ' vídeo(s) da pasta "' + pasta + '" importado(s) (cópia; o original não foi mexido). ';
  if (!r.alterado) return info + 'Não cortei nada. ' + (r.aviso || 'Não achei pausas longas.') + ' Abri o projeto no GBI Studio.';
  return info + 'Tirei ' + (r.totalCortes || (r.cortes || []).length) + ' pausa(s): de ' + seg(r.antes) + ' para ' + seg(r.depois) + '. Abri o projeto no GBI Studio para você conferir. Para voltar, diga "desfaz" no Studio. ' + (r.aviso ? r.aviso + ' ' : '') + 'Obs.: o corte é por volume e tempo de silêncio, não entende palavras; confira as emendas.';
}
module.exports = { tratar };
