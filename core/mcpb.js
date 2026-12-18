'use strict';
// Gera a extensão (.mcpb) do Claude Desktop: um arquivo que a pessoa abre com duplo clique e o Claude instala sozinho.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TAB = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zip(arquivos) { // arquivos: [{nome, dados:Buffer}]
  const partes = [], central = []; let off = 0;
  for (const { nome, dados } of arquivos) {
    const n = Buffer.from(nome), comp = zlib.deflateRawSync(dados), crc = crc32(dados);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(dados.length, 22); lh.writeUInt16LE(n.length, 26);
    partes.push(lh, n, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(dados.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, n);
    off += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10); fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cd, fim]);
}

function gerar(versao) {
  const servidor = fs.readFileSync(path.join(__dirname, '..', 'mcp', 'brito-mcp.js'));
  const manifest = {
    manifest_version: '0.2', name: 'gbi-imob', display_name: 'GBI IMOB', version: versao,
    description: 'Comande o GBI IMOB pelo Claude: clientes, carteira, busca de imóveis, cruzamentos, agenda, contratos e divulgação.',
    author: { name: 'GBI Solutions' },
    server: { type: 'node', entry_point: 'server/index.js', mcp_config: { command: 'node', args: ['${__dirname}/server/index.js'] } },
    compatibility: { platforms: ['win32', 'darwin'] },
  };
  return zip([{ nome: 'manifest.json', dados: Buffer.from(JSON.stringify(manifest, null, 2)) }, { nome: 'server/index.js', dados: servidor }]);
}
module.exports = { gerar, zip, crc32 };
