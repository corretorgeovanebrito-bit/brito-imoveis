'use strict';
// Ditado pelo próprio Windows (reconhecimento de voz instalado no computador, sem internet, sem chave e sem pedir permissão no Windows).
// Usa o PowerShell com System.Speech. Só funciona no Windows; em outros sistemas informa que não está disponível.
const { spawn } = require('child_process');

const SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try { Add-Type -AssemblyName System.Speech } catch { [Console]::Out.WriteLine('ERR|O Windows deste computador não tem o reconhecimento de voz.'); exit }
$sel = $null
foreach ($r in [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()) { if ($r.Culture.Name -eq 'pt-BR') { $sel = $r } }
if (-not $sel) { foreach ($r in [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()) { if ($r.Culture.TwoLetterISOLanguageName -eq 'pt') { $sel = $r } } }
if (-not $sel) { [Console]::Out.WriteLine('ERR|SEMPT|O Windows não tem o reconhecimento de voz em português instalado.'); exit }
$e = New-Object System.Speech.Recognition.SpeechRecognitionEngine($sel)
$e.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
try { $e.SetInputToDefaultAudioDevice() } catch { [Console]::Out.WriteLine('ERR|SEMMIC|Não consegui usar o microfone. Veja se ele está ligado e se o Windows permite microfone para aplicativos de área de trabalho.'); exit }
Register-ObjectEvent -InputObject $e -EventName SpeechRecognized -Action { [Console]::Out.WriteLine('FINAL|' + $Event.SourceEventArgs.Result.Text) } | Out-Null
Register-ObjectEvent -InputObject $e -EventName SpeechHypothesized -Action { [Console]::Out.WriteLine('PARC|' + $Event.SourceEventArgs.Result.Text) } | Out-Null
$e.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
[Console]::Out.WriteLine('OK')
while ($true) { Start-Sleep -Milliseconds 150 }
`;

class Voz {
  constructor({ plataforma = process.platform, spawnImpl = spawn } = {}) { this.plat = plataforma; this.spawn = spawnImpl; this.proc = null; this.reset(); }
  reset() { this.finais = []; this.parcial = ''; this.erro = ''; this.pronto = false; }
  disponivel() { return this.plat === 'win32'; }
  iniciar() {
    if (!this.disponivel()) return { ok: false, erro: 'Ditado do Windows só funciona no Windows.' };
    this.parar(); this.reset();
    const enc = Buffer.from(SCRIPT, 'utf16le').toString('base64');
    let p; try { p = this.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true }); } catch (e) { return { ok: false, erro: 'Não consegui ligar o ditado: ' + e.message }; }
    this.proc = p; let buf = '';
    p.stdout.on('data', (d) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { this._linha(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); } });
    p.on('error', (e) => { this.erro = 'Não consegui ligar o ditado: ' + e.message; });
    p.on('exit', () => { if (this.proc === p) { this.proc = null; if (!this.pronto && !this.erro) this.erro = 'O ditado do Windows não iniciou.'; } });
    return { ok: true };
  }
  winH() { // abre a "Digitação por voz" do Windows (Win+H) no campo que está em foco
    if (!this.disponivel()) return { ok: false };
    const sc = "Add-Type -Namespace W -Name K -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern void keybd_event(byte b, byte s, int f, int e);'; Start-Sleep -Milliseconds 300; [W.K]::keybd_event(0x5B,0,0,0); [W.K]::keybd_event(0x48,0,0,0); [W.K]::keybd_event(0x48,0,2,0); [W.K]::keybd_event(0x5B,0,2,0)";
    try { this.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(sc, 'utf16le').toString('base64')], { windowsHide: true }); return { ok: true }; } catch (e) { return { ok: false }; }
  }
  _linha(l) {
    if (l === 'OK') { this.pronto = true; return; }
    if (l.startsWith('FINAL|')) { const t = l.slice(6).trim(); if (t) this.finais.push(t); this.parcial = ''; return; }
    if (l.startsWith('PARC|')) { this.parcial = l.slice(5).trim(); return; }
    if (l.startsWith('ERR|')) { this.erro = l.split('|').pop(); }
  }
  texto() { return (this.finais.join(' ') + ' ' + this.parcial).trim(); }
  estado() { return { ativo: !!this.proc, pronto: this.pronto, texto: this.texto(), erro: this.erro }; }
  parar() {
    const p = this.proc; this.proc = null;
    if (p) { try { if (this.plat === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); else p.kill(); } catch (e) {} }
    return this.finais.join(' ').trim() || this.parcial.trim();
  }
}
module.exports = { Voz, SCRIPT };
