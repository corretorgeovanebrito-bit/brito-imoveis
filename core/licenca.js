'use strict';
// Licença por chave: presa ao e-mail e ao computador, com validade e lista de bloqueio.
// Assinatura digital Ed25519: só o administrador (dono da chave privada) consegue gerar chaves válidas.
// Enquanto CHAVE_PUBLICA estiver vazia, o programa roda livre (modo de desenvolvimento).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

// Chave pública do administrador (base64 DER). Preenchida na versão distribuída aos parceiros.
const CHAVE_PUBLICA = '';
const URL_BLOQUEIO = 'https://raw.githubusercontent.com/corretorgeovanebrito-bit/brito-imoveis/main/licencas-bloqueadas.json';
const REPO = { dono: 'corretorgeovanebrito-bit', nome: 'brito-imoveis', arquivo: 'licencas-bloqueadas.json' };
const TOLERANCIA_DIAS = 7;

const b64u = (b) => Buffer.from(b).toString('base64url');
const unb64u = (s) => Buffer.from(s, 'base64url');
const DIA = 864e5;

function codigoMaquina() {
  let id = '';
  try {
    if (process.platform === 'win32') {
      const o = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', timeout: 4000, windowsHide: true });
      id = (o.match(/MachineGuid\s+REG_SZ\s+(\S+)/i) || [])[1] || '';
    } else if (fs.existsSync('/etc/machine-id')) id = fs.readFileSync('/etc/machine-id', 'utf8').trim();
  } catch (e) {}
  if (!id) id = os.hostname() + '|' + os.platform() + '|' + os.arch();
  const h = crypto.createHash('sha256').update('brito-imoveis|' + id).digest('hex').slice(0, 12).toUpperCase();
  return h.match(/.{4}/g).join('-');
}
const normMaq = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function gerarChaves() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { publica: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privada: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}
function publicaDe(privadaPem) {
  return crypto.createPublicKey(crypto.createPrivateKey(privadaPem)).export({ type: 'spki', format: 'der' }).toString('base64');
}
function assinar(payload, privadaPem) {
  const corpo = b64u(JSON.stringify(payload));
  const sig = crypto.sign(null, Buffer.from(corpo), crypto.createPrivateKey(privadaPem));
  return corpo + '.' + b64u(sig);
}
function lerToken(token, publicaB64) {
  const [corpo, sig] = String(token || '').trim().split('.');
  if (!corpo || !sig) return null;
  try {
    const pub = crypto.createPublicKey({ key: Buffer.from(publicaB64, 'base64'), format: 'der', type: 'spki' });
    if (!crypto.verify(null, Buffer.from(corpo), pub, unb64u(sig))) return null;
    return JSON.parse(unb64u(corpo).toString('utf8'));
  } catch (e) { return null; }
}

class Licenca {
  constructor(dir, { publica = CHAVE_PUBLICA, fetchImpl, urlBloqueio = URL_BLOQUEIO, maquina } = {}) {
    this.dir = dir; this.publica = publica; this.fetch = fetchImpl || globalThis.fetch; this.url = urlBloqueio;
    this.maquina = maquina || codigoMaquina();
    this.arqLic = path.join(dir, 'licenca.json');
    this.arqAdmin = path.join(dir, 'chave-admin.json');
    this.arqCache = path.join(dir, 'bloqueio-cache.json');
    this.bloqueio = null;
    try { this.bloqueio = JSON.parse(fs.readFileSync(this.arqCache, 'utf8')); } catch (e) {}
  }
  exigida() { return !!this.publica; }

  admin() { try { return JSON.parse(fs.readFileSync(this.arqAdmin, 'utf8')); } catch (e) { return null; } }
  ehAdmin() {
    const a = this.admin();
    if (!a || !a.privada) return false;
    try { return !this.publica || publicaDe(a.privada) === this.publica; } catch (e) { return false; }
  }
  criarAdmin() {
    if (this.admin()) throw new Error('Este computador já tem chaves de administrador.');
    const k = gerarChaves();
    fs.writeFileSync(this.arqAdmin, JSON.stringify(k), { mode: 0o600 });
    return k.publica;
  }
  emitir({ email, maquina, dias }) {
    if (!this.ehAdmin()) throw new Error('Só o administrador emite chaves.');
    const e = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('E-mail inválido.');
    const m = normMaq(maquina);
    if (m.length !== 12) throw new Error('Código do computador inválido (são 12 letras e números).');
    const d = Math.round(Number(dias));
    if (!(d >= 1 && d <= 3660)) throw new Error('Informe os dias de validade (1 a 3660).');
    const agora = Date.now();
    const p = { v: 1, id: crypto.randomBytes(5).toString('hex'), email: e, maquina: m, emitida: new Date(agora).toISOString(), exp: new Date(agora + d * DIA).toISOString() };
    return { chave: assinar(p, this.admin().privada), registro: p };
  }

  salvarToken(token) { fs.writeFileSync(this.arqLic, JSON.stringify({ token: String(token).trim() }), { mode: 0o600 }); }
  lerSalvo() { try { return JSON.parse(fs.readFileSync(this.arqLic, 'utf8')); } catch (e) { return null; } }

  validar(token, email, agora = Date.now()) {
    const p = lerToken(token, this.publica);
    if (!p) return { ok: false, motivo: 'invalida', msg: 'Chave inválida.' };
    if (normMaq(p.maquina) !== normMaq(this.maquina)) return { ok: false, motivo: 'maquina', msg: 'Esta chave é de outro computador.' };
    if (email != null && String(email).trim().toLowerCase() !== p.email) return { ok: false, motivo: 'email', msg: 'O e-mail não confere com a chave.' };
    if (Date.parse(p.exp) <= agora) return { ok: false, motivo: 'expirada', msg: 'A licença venceu em ' + new Date(p.exp).toLocaleDateString('pt-BR') + '. Peça a renovação.', p };
    const b = this.bloqueio;
    if (b && Array.isArray(b.bloqueadas) && b.bloqueadas.includes(p.id)) return { ok: false, motivo: 'bloqueada', msg: 'Esta licença foi suspensa pelo administrador.', p };
    if (b && agora - Date.parse(b.checadoEm) > TOLERANCIA_DIAS * DIA) return { ok: false, motivo: 'internet', msg: 'Conecte o computador à internet para confirmar a licença.', p };
    if (!b && agora - Date.parse(p.emitida) > TOLERANCIA_DIAS * DIA) return { ok: false, motivo: 'internet', msg: 'Conecte o computador à internet para confirmar a licença.', p };
    return { ok: true, p };
  }

  status(agora = Date.now()) {
    const base = { exigida: this.exigida(), maquina: this.maquina, admin: this.ehAdmin() };
    if (!this.exigida()) return { ...base, ok: true, livre: true };
    if (base.admin) return { ...base, ok: true };
    const s = this.lerSalvo();
    if (!s || !s.token) return { ...base, ok: false, motivo: 'sem_licenca', msg: 'Digite o e-mail e a chave que o administrador enviou.' };
    const v = this.validar(s.token, null, agora);
    const out = { ...base, ok: v.ok, motivo: v.motivo, msg: v.msg };
    if (v.p) { out.email = v.p.email; out.vence = v.p.exp; out.diasRestantes = Math.max(0, Math.ceil((Date.parse(v.p.exp) - agora) / DIA)); out.licencaId = v.p.id; }
    return out;
  }

  ativar(email, chave) {
    if (!this.exigida()) throw new Error('Este programa não exige licença.');
    const v = this.validar(chave, email);
    if (!v.ok && v.motivo !== 'internet') throw new Error(v.msg);
    this.salvarToken(chave);
    return this.status();
  }

  async atualizarBloqueio() {
    if (!this.exigida()) return null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
      const res = await this.fetch(this.url + '?t=' + Date.now(), { signal: ctl.signal }); clearTimeout(t);
      if (!res.ok) throw new Error('http ' + res.status);
      const j = await res.json();
      if (!j || !Array.isArray(j.bloqueadas)) throw new Error('formato');
      this.bloqueio = { bloqueadas: j.bloqueadas.map(String), checadoEm: new Date().toISOString() };
      fs.writeFileSync(this.arqCache, JSON.stringify(this.bloqueio));
    } catch (e) { /* sem internet: segue com o cache e a tolerância */ }
    return this.bloqueio;
  }

  // Publica a lista de bloqueados no GitHub (precisa de token do administrador com permissão de escrever no repositório).
  async publicarBloqueio(ids, token) {
    const api = `https://api.github.com/repos/${REPO.dono}/${REPO.nome}/contents/${REPO.arquivo}`;
    const h = { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'user-agent': 'brito-imoveis', 'content-type': 'application/json' };
    const cur = await this.fetch(api, { headers: h });
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const body = { message: 'Atualiza licenças bloqueadas', content: Buffer.from(JSON.stringify({ bloqueadas: ids }, null, 1) + '\n').toString('base64'), ...(sha ? { sha } : {}) };
    const res = await this.fetch(api, { method: 'PUT', headers: h, body: JSON.stringify(body) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error('GitHub: ' + (j.message || res.status)); }
    return true;
  }
}

module.exports = { Licenca, codigoMaquina, gerarChaves, publicaDe, assinar, lerToken, CHAVE_PUBLICA };
