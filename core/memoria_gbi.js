'use strict';
// GBI Memory: memória permanente (conversas em arquivos), pasta organizada por imóvel,
// catálogo de arquivos, monitor de espaço e liberação segura de cópias locais.
// Não duplica o cadastro: fotos e vídeos continuam onde estão; as pastas IMOVEIS/ apontam para eles (link físico, sem gastar espaço).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { norm } = require('./logic');

const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
const DOC_EXT = /\.(pdf|docx?|txt|xlsx?|odt|rtf|jpe?g|png|webp)$/i;
const tamDir = (d) => { let n = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); n += e.isDirectory() ? tamDir(p) : fs.statSync(p).size; } } catch (e) { /* pasta inexistente */ } return n; };
const contaArq = (d) => { let n = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) n += e.isDirectory() ? contaArq(path.join(d, e.name)) : 1; } catch (e) { /* ok */ } return n; };
const sha = (f) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (c) => h.update(c)).on('end', () => ok(h.digest('hex'))).on('error', no); });

class MemoriaGbi {
  constructor(store, dir, nomeBackup) { this.store = store; this.dir = dir; this.nomeBackup = nomeBackup; this.raizM = path.join(dir, 'MEMORIA'); this.raizI = path.join(dir, 'IMOVEIS'); this.fotos = path.join(dir, 'fotos'); this.diaAviso = ''; }
  get cfg() { const c = this.store.config; const a = c.armazenamento = Object.assign({ aviso: 60, atencao: 75, elevado: 85, critico: 90, manterOffline: [] }, c.armazenamento || {}); if (a.aviso === 70 && a.atencao === 85 && a.critico === 95 && a.elevado == null) { a.aviso = 60; a.atencao = 75; a.elevado = 85; a.critico = 90; } if (a.elevado == null) a.elevado = Math.min(a.critico - 1, Math.max(a.atencao + 1, 85)); return a; }
  _statfs() { return fs.statfsSync(this.dir); }

  // ---------- conversas ----------
  registrar(turno) { // {origem:'ia'|'robo'|'voz'|'texto', usuario, msg, resposta, estado, tela, links}
    try {
      const d = new Date(); const dd = path.join(this.raizM, 'CONVERSAS', String(d.getFullYear()), MESES[d.getMonth()]); fs.mkdirSync(dd, { recursive: true });
      const reg = { quando: d.toISOString(), usuario: 'local', ...turno, msg: String(turno.msg || '').slice(0, 3000), resposta: String(turno.resposta || '').slice(0, 6000) };
      fs.appendFileSync(path.join(dd, d.toISOString().slice(0, 10) + '.jsonl'), JSON.stringify(reg) + '\n');
      const links = (reg.msg + ' ' + reg.resposta).match(/https?:\/\/[^\s)"']+/g) || [];
      if (links.length) { const ld = path.join(this.raizM, 'SITES_E_LINKS'); fs.mkdirSync(ld, { recursive: true }); fs.appendFileSync(path.join(ld, d.toISOString().slice(0, 7) + '.jsonl'), links.slice(0, 10).map((u) => JSON.stringify({ quando: reg.quando, url: u, contexto: reg.msg.slice(0, 120) })).join('\n') + '\n'); }
    } catch (e) { /* a memória nunca derruba o assistente */ }
  }
  salvarPessoal(texto) { try { const d = path.join(this.raizM, 'PESSOAL_SALVO'); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, new Date().toISOString().slice(0, 7) + '.jsonl'), JSON.stringify({ quando: new Date().toISOString(), texto: String(texto).slice(0, 4000) }) + '\n'); return true; } catch (e) { return false; } }
  pessoal(q) { const k = norm(q || ''); const out = []; for (const f of this._arquivos('PESSOAL_SALVO')) for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l) continue; try { const r = JSON.parse(l); if (!k || norm(r.texto).includes(k)) out.push(r); } catch (e) { /* ok */ } } return out.slice(-10).reverse(); }
  _arquivos(sub, ext = '.jsonl') { const out = []; const ler = (d) => { try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) ler(p); else if (p.endsWith(ext)) out.push(p); } } catch (e) { /* vazio */ } }; ler(path.join(this.raizM, sub)); return out.sort(); }
  buscar(q, { de, ate, limite = 8 } = {}) {
    const pal = norm(q).split(' ').filter((w) => w.length > 2 && !['que', 'aquela', 'aquele', 'qual', 'quais', 'sobre', 'para', 'com', 'uma', 'lembra', 'voce', 'foi', 'era', 'nos', 'das', 'dos', 'pesquisamos', 'conversamos', 'semana', 'passada', 'ontem'].includes(w));
    const achados = [];
    for (const f of this._arquivos('CONVERSAS')) {
      const dia = path.basename(f, '.jsonl'); if ((de && dia < de) || (ate && dia > ate)) continue;
      for (const lin of fs.readFileSync(f, 'utf8').split('\n')) { if (!lin) continue; let r; try { r = JSON.parse(lin); } catch (e) { continue; } const t = norm(r.msg + ' ' + r.resposta); const pts = pal.filter((w) => t.includes(w)).length; if (pal.length ? pts : 1) achados.push({ pts: pal.length ? pts : 0, quando: r.quando, voce: r.msg, imobzinho: r.resposta.slice(0, 700), estado: r.estado || '' }); }
    }
    return achados.sort((a, b) => b.pts - a.pts || (a.quando < b.quando ? 1 : -1)).slice(0, limite).map(({ pts, ...r }) => r);
  }
  ultimos(n = 8) { const fs_ = this._arquivos('CONVERSAS').slice(-3); const todos = []; for (const f of fs_) for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (l) try { todos.push(JSON.parse(l)); } catch (e) { /* linha ruim */ } } return todos.slice(-n); }
  links(q) { const k = norm(q || ''); const out = []; for (const f of this._arquivos('SITES_E_LINKS')) for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l) continue; try { const r = JSON.parse(l); if (!k || norm(r.url + ' ' + r.contexto).includes(k)) out.push(r); } catch (e) { /* ok */ } } return out.slice(-15).reverse(); }

  // ---------- pastas por imóvel ----------
  codigo(i) { if (!i.codigo) { const n = Math.max(0, ...this.store.data.imoveis.map((x) => Number(/(\d+)$/.exec(x.codigo || '')?.[1]) || 0)) + 1; i.codigo = 'IMOVEL_' + String(n).padStart(4, '0'); this.store.save({ semBackup: true }); } return i.codigo; }
  pasta(i) { return path.join(this.raizI, this.codigo(i)); }
  _liga(orig, dest) { try { if (fs.existsSync(dest)) return; if (!fs.existsSync(orig)) return; try { fs.linkSync(orig, dest); } catch (e) { fs.copyFileSync(orig, dest); } } catch (e) { /* ok */ } }
  organizar(i) {
    const base = this.pasta(i); for (const s of ['FOTOS', 'VIDEOS', 'DOCUMENTOS', 'HISTORICO']) fs.mkdirSync(path.join(base, s), { recursive: true });
    for (const f of i.fotos || []) this._liga(path.join(this.fotos, path.basename(i.id), f), path.join(base, 'FOTOS', f));
    for (const v of i.videos || []) this._liga(path.join(this.fotos, path.basename(i.id), v), path.join(base, 'VIDEOS', v));
    // descrição com versões
    const dp = path.join(base, 'DESCRICAO.txt'); const nova = String(i.descricao || '').trim();
    let antiga = ''; try { antiga = fs.readFileSync(dp, 'utf8'); } catch (e) { /* primeira vez */ }
    if (nova && nova !== antiga.trim()) { if (antiga.trim()) fs.writeFileSync(path.join(base, 'HISTORICO', 'descricao_' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt'), antiga); fs.writeFileSync(dp, nova); }
    const info = ['Código: ' + i.codigo, 'Título: ' + (i.titulo || ''), 'Tipo: ' + (i.tipo || ''), 'Cidade: ' + (i.cidade || ''), 'Área: ' + (i.area ? i.area + ' ' + (i.areaUnidade || '') : ''), 'Valor: ' + (i.preco ? 'R$ ' + i.preco : ''), 'Situação: ' + (i.status || ''), 'Matrícula: ' + (i.matricula || ''), 'Observações: ' + (i.obs || ''), 'Atualizado em: ' + new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })].join('\n');
    const ip = path.join(base, 'INFORMACOES.txt'); let ia = ''; try { ia = fs.readFileSync(ip, 'utf8'); } catch (e) { /* novo */ }
    if (ia.replace(/Atualizado em:.*/, '') !== info.replace(/Atualizado em:.*/, '')) { if (ia) fs.writeFileSync(path.join(base, 'HISTORICO', 'informacoes_' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt'), ia); fs.writeFileSync(ip, info); }
    return base;
  }
  organizarTodos() { let n = 0; for (const i of this.store.data.imoveis) { try { this.organizar(i); n++; } catch (e) { /* segue */ } } return n; }
  versoesDescricao(i) { const h = path.join(this.pasta(i), 'HISTORICO'); let v = []; try { v = fs.readdirSync(h).filter((f) => f.startsWith('descricao_')).sort().reverse().map((f) => ({ arquivo: f, quando: f.slice(10, 29).replace(/-(\d\d)-(\d\d)$/, ':$1:$2'), texto: fs.readFileSync(path.join(h, f), 'utf8').slice(0, 1500) })); } catch (e) { /* sem versões */ } let atual = ''; try { atual = fs.readFileSync(path.join(this.pasta(i), 'DESCRICAO.txt'), 'utf8'); } catch (e) { /* ok */ } return { atual: atual || i.descricao || '', anteriores: v }; }

  // ---------- documentos ----------
  novoDoc(i, nomeOriginal) { if (!DOC_EXT.test(nomeOriginal || '')) throw new Error('Use PDF, Word, Excel, TXT ou imagem.'); const limpo = String(nomeOriginal).replace(/[^\w.\- À-ÿ]/g, '_').slice(-80); const d = path.join(this.pasta(i), 'DOCUMENTOS'); fs.mkdirSync(d, { recursive: true }); let nome = limpo, n = 1; while (fs.existsSync(path.join(d, nome))) nome = (n++) + '_' + limpo; return { caminho: path.join(d, nome), nome }; }
  docs(i) { const d = path.join(this.pasta(i), 'DOCUMENTOS'); try { return fs.readdirSync(d).map((f) => ({ nome: f, bytes: fs.statSync(path.join(d, f)).size })); } catch (e) { return []; } }
  docPath(i, nome) { const n = path.basename(nome || ''); const p = path.join(this.pasta(i), 'DOCUMENTOS', n); if (fs.existsSync(p)) return p; const b = this.store.config.backup || {};
    for (const base of [b.pasta, b.externo]) { if (!base) continue; const q = path.join(base, this.nomeBackup, 'atual', 'IMOVEIS', this.codigo(i), 'DOCUMENTOS', n); if (fs.existsSync(q)) return q; }
    const e = (this.store.data.indiceArquivos || []).find((x) => x.imovelId === i.id && x.nome === n && x.categoria === 'documento'); if (e) for (const d of Object.values(e.destinos)) if (fs.existsSync(d.caminho)) return d.caminho; return null; }
  delDoc(i, nome) { const p = this.docPath(i, nome); if (!p) throw new Error('Documento não encontrado.'); fs.unlinkSync(p); this.store.addAviso && 0; return true; }

  // ---------- catálogo e espaço ----------
  destinoNuvem() { const c = this.store.config.backup || {}; return c.pasta ? path.join(c.pasta, this.nomeBackup, 'atual') : ''; }
  async catalogo({ comHash = false } = {}) {
    const lib = this.store.data.liberados = this.store.data.liberados || []; const dn = this.destinoNuvem(); const out = [];
    for (const i of this.store.data.imoveis) {
      const cod = this.codigo(i);
      const add = async (cat, nome, localP, nuvemP) => { const loc = fs.existsSync(localP); const tam = loc ? fs.statSync(localP).size : (lib.find((x) => x.imovelId === i.id && x.nome === nome) || {}).bytes || 0; const nuv = !!(nuvemP && fs.existsSync(nuvemP) && (!loc || fs.statSync(nuvemP).size === tam)); out.push({ imovelId: i.id, codigo: cod, imovel: i.titulo, categoria: cat, nome, bytes: tam, local: loc, nuvem: nuv, caminhoLocal: loc ? localP : '', hash: comHash && loc ? await sha(localP) : undefined, manter: this.cfg.manterOffline.includes(i.id) }); };
      for (const f of i.fotos || []) await add('foto', f, path.join(this.fotos, path.basename(i.id), f), dn && path.join(dn, 'fotos', path.basename(i.id), f));
      for (const v of i.videos || []) await add('video', v, path.join(this.fotos, path.basename(i.id), v), dn && path.join(dn, 'fotos', path.basename(i.id), v));
      for (const d of this.docs(i)) await add('documento', d.nome, path.join(this.pasta(i), 'DOCUMENTOS', d.nome), dn && path.join(dn, 'IMOVEIS', cod, 'DOCUMENTOS', d.nome));
    }
    return out;
  }
  espaco() { // disco, categorias, alertas
    let total = 0, livre = 0; try { const s = this._statfs(); total = s.blocks * s.bsize; livre = s.bavail * s.bsize; } catch (e) { /* sistema sem statfs */ }
    const im = this.store.data.imoveis; const fotoB = 0; void fotoB;
    let fb = 0, vb = 0, nf = 0, nv = 0; for (const i of im) { for (const f of i.fotos || []) { try { fb += fs.statSync(path.join(this.fotos, path.basename(i.id), f)).size; nf++; } catch (e) { /* liberado */ } } for (const v of i.videos || []) { try { vb += fs.statSync(path.join(this.fotos, path.basename(i.id), v)).size; nv++; } catch (e) { /* liberado */ } } }
    const docsB = tamDir(this.raizI) - 0; const nd = im.reduce((s, i) => s + this.docs(i).length, 0);
    const conv = tamDir(path.join(this.raizM)); const nc = this._arquivos('CONVERSAS').reduce((s, f) => s + fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).length, 0);
    const bd = this.store.config.backup && this.store.config.backup.pasta ? path.join(this.store.config.backup.pasta, this.nomeBackup) : ''; const bkB = bd ? tamDir(bd) : 0;
    const pct = total ? Math.round((total - livre) / total * 100) : 0; const c = this.cfg;
    const nivel = pct >= c.critico ? 'critico' : pct >= c.elevado ? 'elevado' : pct >= c.atencao ? 'atencao' : pct >= c.aviso ? 'aviso' : 'ok';
    const msg = { critico: 'Alerta prioritário: seu espaço de armazenamento está próximo do limite recomendado. Você pode transferir arquivos para um HD externo ou configurar um armazenamento em nuvem.', elevado: 'Armazenamento elevado: para manter o bom funcionamento do GBI IMOB, transfira parte dos arquivos para um HD externo ou para a nuvem.', atencao: 'Atenção: seu armazenamento está ficando cheio. Recomendamos fazer um backup e transferir arquivos antigos.', aviso: 'Seu armazenamento está começando a ficar elevado. Para manter o bom funcionamento do GBI IMOB e evitar problemas futuros, recomendamos transferir parte dos arquivos para outro local de armazenamento.', ok: '' }[nivel];
    return { disco: { totalBytes: total, livreBytes: livre, usadoPct: pct }, nivel, alerta: msg, limites: { aviso: c.aviso, atencao: c.atencao, elevado: c.elevado, critico: c.critico }, imoveis: im.length, fotos: nf, videos: nv, documentos: nd, conversas: nc, bytes: { fotos: fb, videos: vb, documentos: docsB, memoria: conv, backups: bkB }, ultimoBackup: (this.store.config.backup || {}).ultimo || '', backupPasta: (this.store.config.backup || {}).pasta || '', externo: (this.store.config.backup || {}).externo || '', externoConectado: this.externoConectado(), bytesExterno: this.externoConectado() ? tamDir(path.join(this.store.config.backup.externo, this.nomeBackup)) : 0, bytesChats: tamDir(path.join(this.dir, 'CHATS')), transferencias: (this.store.data.transferencias || []).slice(0, 5) };
  }
  avisarSeCheio() { try { const e = this.espaco(); const hoje = new Date().toISOString().slice(0, 10); if (e.nivel !== 'ok' && this.diaAviso !== hoje + e.nivel) { this.diaAviso = hoje + e.nivel; this.store.addAviso(e.alerta, e.nivel === 'critico' || e.nivel === 'elevado' ? 'erro' : 'info'); } return e; } catch (err) { return null; } }



  // ---------- HD externo / nuvem: transferir com verificação ----------
  externoConectado() { const e = (this.store.config.backup || {}).externo; try { return !!e && fs.existsSync(e); } catch (x) { return false; } }
  destinos() { const b = this.store.config.backup || {}; return { nuvem: { pasta: b.pasta || '', ok: !!b.pasta && fs.existsSync(b.pasta) }, externo: { pasta: b.externo || '', ok: this.externoConectado() } }; }
  _raiz(destino) { const d = this.destinos()[destino]; if (!d || !d.pasta) throw new Error(destino === 'externo' ? 'Configure o HD externo primeiro.' : 'Configure a pasta da nuvem primeiro.'); if (!d.ok) throw new Error(destino === 'externo' ? 'O HD externo não está conectado. Conecte e tente de novo.' : 'A pasta da nuvem não está acessível agora.'); return path.join(d.pasta, 'GBI IMOB Arquivos'); }
  interromper() { this._parar = true; }
  async _copiaSegura(orig, dest) { // copia para .parte, confere tamanho e SHA-256, só então renomeia. O original nunca é tocado.
    fs.mkdirSync(path.dirname(dest), { recursive: true }); const tmp = dest + '.parte';
    await new Promise((ok, no) => { const r = fs.createReadStream(orig), w = fs.createWriteStream(tmp); r.on('data', () => { if (this._parar) { r.destroy(); w.destroy(); no(new Error('interrompida')); } }); r.on('error', no); w.on('error', no); w.on('finish', ok); r.pipe(w); });
    const [a, b] = await Promise.all([sha(orig), sha(tmp)]);
    if (a !== b || fs.statSync(orig).size !== fs.statSync(tmp).size) { try { fs.unlinkSync(tmp); } catch (e) { /* ok */ } throw new Error('a cópia não confere'); }
    fs.renameSync(tmp, dest); return a;
  }
  async transferir(destino, { imovelId } = {}) {
    const raiz = this._raiz(destino); this._parar = false; const idx = this.store.data.indiceArquivos = this.store.data.indiceArquivos || []; const r = { destino, copiados: 0, jaExistiam: 0, falhas: [], interrompida: false, bytes: 0 };
    const cat = (await this.catalogo()).filter((x) => x.local && (!imovelId || x.imovelId === imovelId));
    for (const x of cat) {
      if (this._parar) { r.interrompida = true; break; }
      const pasta = x.categoria === 'foto' ? 'FOTOS' : x.categoria === 'video' ? 'VIDEOS' : 'DOCUMENTOS'; const dest = path.join(raiz, 'IMOVEIS', x.codigo, pasta, x.nome);
      try {
        let hash; if (fs.existsSync(dest) && fs.statSync(dest).size === x.bytes && (await sha(dest)) === (hash = await sha(x.caminhoLocal))) r.jaExistiam++; else { hash = await this._copiaSegura(x.caminhoLocal, dest); r.copiados++; r.bytes += x.bytes; }
        let e = idx.find((i) => i.imovelId === x.imovelId && i.nome === x.nome && i.categoria === x.categoria); if (!e) { e = { imovelId: x.imovelId, codigo: x.codigo, imovel: x.imovel, nome: x.nome, categoria: x.categoria, bytes: x.bytes, destinos: {} }; idx.push(e); }
        e.sha = hash; e.destinos[destino] = { caminho: dest, quando: new Date().toISOString(), verificado: true };
      } catch (err) { if (err.message === 'interrompida') { r.interrompida = true; break; } r.falhas.push({ arquivo: x.nome, erro: err.message }); }
    }
    const t = this.store.data.transferencias = this.store.data.transferencias || []; t.unshift({ quando: new Date().toISOString(), destino, copiados: r.copiados, falhas: r.falhas.length, interrompida: r.interrompida }); t.length = Math.min(t.length, 30); this.store.save({ semBackup: true });
    return r;
  }
  indice(q) { const k = norm(q || ''); const d = this.destinos(); return (this.store.data.indiceArquivos || []).filter((e) => !k || norm(e.imovel + ' ' + e.nome + ' ' + e.codigo).includes(k)).map((e) => ({ codigo: e.codigo, imovel: e.imovel, nome: e.nome, categoria: e.categoria, bytes: e.bytes, onde: Object.entries(e.destinos).map(([k2, v]) => ({ lugar: k2 === 'externo' ? 'HD externo' : 'Nuvem', caminho: v.caminho, acessivel: d[k2].ok && fs.existsSync(v.caminho) })) })); }

  // ---------- liberar espaço (só a cópia local, só se a nuvem tem igual, só com confirmação) ----------
  async candidatos() { const cat = await this.catalogo(); const out = []; for (const x of cat) { if (!x.local || x.manter || x.categoria === 'foto' && false) continue; if (!x.nuvem) continue; const dn = this.destinoNuvem(); const np = x.categoria === 'documento' ? path.join(dn, 'IMOVEIS', x.codigo, 'DOCUMENTOS', x.nome) : path.join(dn, 'fotos', path.basename(x.imovelId), x.nome); let ok = false; try { ok = (await sha(np)) === (await sha(x.caminhoLocal)); } catch (e) { ok = false; } if (ok) out.push({ imovelId: x.imovelId, codigo: x.codigo, imovel: x.imovel, categoria: x.categoria, nome: x.nome, bytes: x.bytes }); }
    return out.sort((a, b) => b.bytes - a.bytes); }
  async liberar(itens, confirmar) {
    if (confirmar !== true) throw new Error('Confirme antes de liberar espaço.');
    const ok = await this.candidatos(); const lib = this.store.data.liberados = this.store.data.liberados || []; let n = 0, bytes = 0; const feitos = [];
    for (const it of itens || []) { const c = ok.find((x) => x.imovelId === it.imovelId && x.nome === it.nome && x.categoria === it.categoria); if (!c) continue; const p = c.categoria === 'documento' ? path.join(this.raizI, c.codigo, 'DOCUMENTOS', c.nome) : path.join(this.fotos, path.basename(c.imovelId), c.nome); try { fs.unlinkSync(p); try { fs.unlinkSync(path.join(this.raizI, c.codigo, c.categoria === 'foto' ? 'FOTOS' : 'VIDEOS', c.nome)); } catch (e) { /* ligação já não existia */ } lib.unshift({ quando: new Date().toISOString(), codigo: c.codigo, imovelId: c.imovelId, nome: c.nome, categoria: c.categoria, bytes: c.bytes }); n++; bytes += c.bytes; feitos.push(c.nome); } catch (e) { /* segue */ } }
    this.store.data.execucoes = this.store.data.execucoes || []; this.store.data.execucoes.unshift({ quando: new Date().toISOString(), ferramenta: 'liberar_espaco', estado: 'concluida', detalhe: n + ' cópia(s) locais removidas; originais na nuvem preservados', args: '' }); this.store.save({ semBackup: true });
    return { liberados: n, bytes, arquivos: feitos };
  }
  nuvemPath(imovelId, nome, categoria = 'foto') {
    const b = this.store.config.backup || {}; for (const base of [b.pasta, b.externo]) { if (!base) continue; const p = path.join(base, this.nomeBackup, 'atual', 'fotos', path.basename(imovelId), path.basename(nome)); if (fs.existsSync(p)) return p; }
    const i = this.store.data.imoveis.find((x) => x.id === imovelId); const e = (this.store.data.indiceArquivos || []).find((x) => x.imovelId === imovelId && x.nome === nome); // transferidos pela ferramenta de transferência
    if (e) for (const d of Object.values(e.destinos)) if (fs.existsSync(d.caminho)) return d.caminho; void i; return null;
  }
}
module.exports = { MemoriaGbi, DOC_EXT, tamDir };
