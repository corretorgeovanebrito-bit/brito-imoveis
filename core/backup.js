'use strict';
// Cópia de segurança numa pasta sincronizada com a nuvem (Google Drive para computador, OneDrive, Dropbox...).
// Sem login e sem chave: o aplicativo da nuvem, já instalado no PC, envia a pasta.
// As chaves (IA, YouTube, Meta) NÃO vão para a nuvem.
const fs = require('fs');
const path = require('path');
const os = require('os');

const NOME = 'Brito Imoveis Backup';

function copiaSemSegredos(data) {
  const d = JSON.parse(JSON.stringify(data));
  const c = d.config || {};
  if (c.ai) for (const k of Object.keys(c.ai)) if (/key$/i.test(k)) c.ai[k] = '';
  if (c.youtube) c.youtube.apiKey = '';
  if (c.licencas) c.licencas.githubToken = '';
  if (!(c.financas && c.financas.backup)) delete d.financas; // finanças só vão para a nuvem se a pessoa permitir
  if (c.metaPerfil) c.metaPerfil.token = '';
  return d;
}

function listar(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listar(p, base, out); else out.push(path.relative(base, p));
  }
  return out;
}
function espelhar(origem, destino, filtro, preservar) {
  fs.mkdirSync(destino, { recursive: true });
  const src = listar(origem).filter((r) => !filtro || filtro(r)), set = new Set(src);
  let n = 0;
  for (const rel of src) {
    const a = path.join(origem, rel), b = path.join(destino, rel);
    const sa = fs.statSync(a);
    let precisa = true;
    if (fs.existsSync(b)) { const sb = fs.statSync(b); precisa = sb.size !== sa.size || sb.mtimeMs < sa.mtimeMs - 1000; }
    if (precisa) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); n++; }
  }
  for (const rel of listar(destino)) if (!set.has(rel) && !(filtro && !filtro(rel)) && !(preservar && preservar(rel))) { try { fs.unlinkSync(path.join(destino, rel)); } catch (e) {} }
  return n;
}

class Backup {
  constructor(store, dir) { this.store = store; this.dir = dir; this.timer = null; this.rodando = false; }
  get cfg() { return this.store.config.backup; }

  detectar() {
    const h = os.homedir(), c = [];
    const cand = [
      [h + '/Google Drive', 'Google Drive'], [h + '/Meu Drive', 'Google Drive'], [h + '/My Drive', 'Google Drive'],
      ['G:/Meu Drive', 'Google Drive'], ['G:/My Drive', 'Google Drive'], ['H:/Meu Drive', 'Google Drive'],
      [h + '/OneDrive', 'OneDrive'], [h + '/Dropbox', 'Dropbox'],
    ];
    for (const [p, nome] of cand) { try { if (fs.statSync(p).isDirectory()) c.push({ nome, pasta: p }); } catch (e) {} }
    return c;
  }

  status() { return { ...this.cfg, destino: this.cfg.pasta ? path.join(this.cfg.pasta, NOME) : '', sugestoes: this.detectar() }; }

  // agenda uma cópia 60 s depois da última gravação (junta várias gravações seguidas)
  agendar() {
    if (!this.cfg.ativo || !this.cfg.pasta) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.executar().catch(() => {}); }, 60000);
    if (this.timer.unref) this.timer.unref();
  }

  async executar() {
    if (this.rodando) return this.status();
    this.rodando = true;
    const c = this.cfg;
    try {
      if (!c.pasta) throw new Error('Escolha a pasta da nuvem primeiro.');
      if (!fs.existsSync(c.pasta)) throw new Error('Não achei a pasta. O Google Drive/OneDrive está aberto neste computador?');
      const json = JSON.stringify(copiaSemSegredos(this.store.data), null, 1);
      const alvos = [c.pasta]; if (c.externo) { if (fs.existsSync(c.externo)) alvos.push(c.externo); else c.erroExterno = 'O HD/pendrive não está conectado.'; }
      let fotos = 0;
      for (const base of alvos) {
        const dest = path.join(base, NOME);
        fs.mkdirSync(path.join(dest, 'atual'), { recursive: true });
        fs.mkdirSync(path.join(dest, 'diario'), { recursive: true });
        const tmp = path.join(dest, 'atual', 'dados.json.tmp');
        fs.writeFileSync(tmp, json); fs.renameSync(tmp, path.join(dest, 'atual', 'dados.json'));
        const pres = (rel) => (this.store.data.liberados || []).some((l) => path.basename(rel) === l.nome && (rel.includes(l.imovelId) || (l.codigo && rel.includes(l.codigo)))); // cópia só na nuvem: NUNCA apagar
        const nf = espelhar(path.join(this.dir, 'fotos'), path.join(dest, 'atual', 'fotos'), null, pres); if (base === c.pasta) fotos = nf;
        // memória (conversas, links) e pastas por imóvel (sem repetir fotos/vídeos, que já estão em atual/fotos)
        espelhar(path.join(this.dir, 'MEMORIA'), path.join(dest, 'atual', 'MEMORIA'));
        espelhar(path.join(this.dir, 'IMOVEIS'), path.join(dest, 'atual', 'IMOVEIS'), (r) => !/(^|[\\/])(FOTOS|VIDEOS)[\\/]/.test(r), pres);
        const perfil = path.join(this.dir, 'perfil.jpg');
        if (fs.existsSync(perfil)) fs.copyFileSync(perfil, path.join(dest, 'atual', 'perfil.jpg'));
        const dia = path.join(dest, 'diario', 'dados-' + new Date().toISOString().slice(0, 10) + '.json');
        if (!fs.existsSync(dia)) fs.writeFileSync(dia, json);
        const velhos = fs.readdirSync(path.join(dest, 'diario')).filter((f) => /^dados-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().slice(30);
        for (const f of velhos) fs.unlinkSync(path.join(dest, 'diario', f));
      }
      if (alvos.length > 1) c.erroExterno = '';
      c.historico = [{ quando: new Date().toISOString(), destinos: alvos.length, ok: true }].concat(c.historico || []).slice(0, 30);
      c.ultimo = new Date().toISOString(); c.erro = ''; c.fotosCopiadas = fotos;
    } catch (e) { c.erro = e.message; }
    finally { this.rodando = false; this.store.save({ semBackup: true }); }
    return this.status();
  }

  restaurar() {
    const c = this.cfg;
    if (!c.pasta) throw new Error('Escolha a pasta da nuvem primeiro.');
    const origem = path.join(c.pasta, NOME, 'atual');
    const arq = path.join(origem, 'dados.json');
    if (!fs.existsSync(arq)) throw new Error('Não achei backup nessa pasta.');
    let b;
    try { b = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { throw new Error('O arquivo de backup está danificado.'); }
    if (!b || !Array.isArray(b.records)) throw new Error('O arquivo de backup não parece ser do Brito Imóveis.');
    // cópia de segurança do que existe agora, antes de trocar
    fs.writeFileSync(path.join(this.dir, 'antes-de-restaurar-' + Date.now() + '.json'), JSON.stringify(this.store.data));
    const atual = this.store.data, cfgAtual = atual.config;
    const novo = { ...atual, ...b };
    novo.config = { ...cfgAtual, ...(b.config || {}), ai: { ...(b.config || {}).ai, ...pegaChaves(cfgAtual.ai) }, youtube: { ...(b.config || {}).youtube, apiKey: cfgAtual.youtube.apiKey }, metaPerfil: { ...(b.config || {}).metaPerfil, token: cfgAtual.metaPerfil.token }, backup: cfgAtual.backup };
    for (const k of Object.keys(novo)) atual[k] = novo[k];
    const n = espelharSoCopia(path.join(origem, 'fotos'), path.join(this.dir, 'fotos'));
    espelharSoCopia(path.join(origem, 'MEMORIA'), path.join(this.dir, 'MEMORIA')); espelharSoCopia(path.join(origem, 'IMOVEIS'), path.join(this.dir, 'IMOVEIS'));
    const perfil = path.join(origem, 'perfil.jpg');
    if (fs.existsSync(perfil)) fs.copyFileSync(perfil, path.join(this.dir, 'perfil.jpg'));
    this.store.save({ semBackup: true });
    return { registros: b.records.length, imoveis: (b.imoveis || []).length, fotos: n };
  }
}
function pegaChaves(ai) { const o = {}; for (const k of Object.keys(ai || {})) if (/key$/i.test(k)) o[k] = ai[k]; return o; }
function espelharSoCopia(origem, destino) {
  let n = 0;
  for (const rel of listar(origem)) { const b = path.join(destino, rel); fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(path.join(origem, rel), b); n++; }
  return n;
}

module.exports = { Backup, NOME, copiaSemSegredos };
