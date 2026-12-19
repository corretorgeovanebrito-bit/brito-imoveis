'use strict';
// Registro de fontes de pesquisa (conectores). Cada fonte informa o que REALMENTE foi consultado; nada é marcado como pesquisado sem consulta.
const CAT = {
  busca: 'Buscadores', marketplace: 'Marketplaces e classificados', portal: 'Portais imobiliários', leilao: 'Leilões', banco: 'Bancos e instituições',
  social: 'Redes sociais', video: 'Vídeo', outras: 'Outras fontes', manual: 'Conteúdo compartilhado',
};
// dominios: usados para reconhecer de qual fonte veio cada resultado da busca pública.
const CATALOGO = [
  { id: 'web', nome: 'Google / mecanismos de busca (navegador do programa)', cat: 'busca', integ: 'Busca pública', perm: 'Nenhuma', aut: false, obs: 'Resultados de pesquisa e trechos públicos.', dom: [] },
  { id: 'mercadolivre', nome: 'Mercado Livre', cat: 'marketplace', integ: 'Páginas públicas (sem API de busca de imóveis)', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Só o que o buscador indexa; a API oficial exige app aprovado.', dom: ['mercadolivre.com', 'imoveis.mercadolivre'] },
  { id: 'olx', nome: 'OLX', cat: 'marketplace', integ: 'Páginas públicas (sem API pública)', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Só anúncios públicos indexados.', dom: ['olx.com.br'] },
  { id: 'classificados', nome: 'Classificados regionais e anúncios de particulares', cat: 'marketplace', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, obs: 'Anúncios e páginas públicas.', dom: ['mfrural', 'agrolink', 'tudoagro', 'classificados'] },
  { id: 'zap', nome: 'ZAP Imóveis', cat: 'portal', integ: 'Páginas públicas (API só para anunciantes)', perm: 'Contrato comercial para feed', aut: true, status: 'limitado', obs: 'Feeds oficiais exigem contrato; hoje só páginas públicas.', dom: ['zapimoveis.com'] },
  { id: 'vivareal', nome: 'Viva Real', cat: 'portal', integ: 'Páginas públicas (API só para anunciantes)', perm: 'Contrato comercial para feed', aut: true, status: 'limitado', obs: 'Idem ZAP.', dom: ['vivareal.com'] },
  { id: 'chavesnamao', nome: 'Chaves na Mão', cat: 'portal', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Só páginas públicas.', dom: ['chavesnamao.com'] },
  { id: 'imobiliarias', nome: 'Sites de imobiliárias, corretores e fazendas', cat: 'portal', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, obs: 'Sites públicos encontrados pelo buscador.', dom: ['imoveis', 'imobiliaria', 'corretor', 'fazendas', 'rural'] },
  { id: 'zuk', nome: 'Zuk Leilões', cat: 'leilao', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Sem API pública: trechos e páginas de lotes.', dom: ['zukleiloes', 'zuk.com'] },
  { id: 'megaleiloes', nome: 'Mega Leilões', cat: 'leilao', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Idem.', dom: ['megaleiloes'] },
  { id: 'sodre', nome: 'Sodré Santoro', cat: 'leilao', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Idem.', dom: ['sodresantoro'] },
  { id: 'leiloeiros', nome: 'Outros leiloeiros e portais de leilão judicial/extrajudicial', cat: 'leilao', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Qualquer leiloeiro que o buscador encontre.', dom: ['leilao', 'leiloes', 'leiloeiro', 'lance'] },
  { id: 'caixa', nome: 'Caixa Econômica Federal (venda de imóveis)', cat: 'banco', integ: 'Página pública / lista oficial', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Lista pública; não há API aberta.', dom: ['caixa.gov.br'] },
  { id: 'bancos', nome: 'Outros bancos, cooperativas e empresas de ativos retomados', cat: 'banco', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, status: 'limitado', obs: 'Quando têm página pública de venda.', dom: ['bradesco', 'santander', 'itau', 'bancodobrasil', 'sicoob', 'sicredi'] },
  { id: 'youtube', nome: 'YouTube (API oficial)', cat: 'video', integ: 'API oficial (chave gratuita)', perm: 'Chave de API', aut: true, obs: 'Lê comentários reais com data e link.', dom: ['youtube.com', 'youtu.be'] },
  { id: 'facebook', nome: 'Facebook (publicações públicas)', cat: 'social', integ: 'Trechos públicos do buscador', perm: 'API da Meta exige app aprovado', aut: true, status: 'limitado', obs: 'Sem API aprovada não lê comentários; grupos não são lidos (Groups API foi removida). Use "Analisar conteúdo compartilhado".', dom: ['facebook.com', 'fb.com'] },
  { id: 'instagram', nome: 'Instagram', cat: 'social', integ: 'Trechos públicos do buscador', perm: 'API da Meta exige app aprovado', aut: true, status: 'limitado', obs: 'Idem Facebook.', dom: ['instagram.com'] },
  { id: 'meta_api', nome: 'Meta — API oficial (Páginas)', cat: 'social', integ: 'API oficial da Meta', perm: 'App Meta + login do administrador da Página; Page Public Content Access para páginas de terceiros', aut: true, status: 'não conectado', obs: 'Ainda não integrada: precisa de aplicativo aprovado pela Meta. Não é simulada.', dom: [], naoIntegrado: true },
  { id: 'tiktok', nome: 'TikTok / Kwai', cat: 'social', integ: 'Trechos públicos do buscador', perm: 'Sem API aprovada', aut: true, status: 'limitado', obs: 'Só trechos públicos.', dom: ['tiktok.com', 'kwai'] },
  { id: 'foruns', nome: 'Fóruns, sindicatos e associações rurais', cat: 'outras', integ: 'Páginas públicas', perm: 'Nenhuma', aut: false, obs: 'Quando indexados pelo buscador.', dom: ['forum', 'sindicato', 'associacao'] },
  { id: 'colar', nome: 'Analisar conteúdo compartilhado (você cola o texto)', cat: 'manual', integ: 'Material fornecido por você', perm: 'Nenhuma', aut: false, obs: 'Funciona para qualquer rede e grupo.', dom: [] },
];
class Fontes {
  constructor(act) { this.act = act; }
  get store() { return this.act.store; }
  get d() { return (this.store.data.fontes = this.store.data.fontes || {}); }
  _s(id) { return (this.d[id] = this.d[id] || { ativo: true, ok: 0, falhas: 0, encontrados: 0, aproveitados: 0, ultima: '', erro: '', config: {} }); }
  ativa(id) { return (this.d[id] || {}).ativo !== false && !(CATALOGO.find((c) => c.id === id) || {}).naoIntegrado; }
  ativar(id, ativo) { if (!CATALOGO.find((c) => c.id === id)) return null; this._s(id).ativo = !!ativo; this._save(); return this.item(id); }
  config(id, cfg) { if (!CATALOGO.find((c) => c.id === id)) return null; const s = this._s(id); s.config = { ...s.config, ...(cfg || {}) }; this._save(); return this.item(id); }
  // chamado SÓ quando a fonte foi de fato consultada
  registrar(id, { ok = true, encontrados = 0, aproveitados = 0, erro = '' } = {}) { if (!CATALOGO.find((c) => c.id === id)) return; const s = this._s(id); if (ok) s.ok++; else s.falhas++; s.encontrados += encontrados; s.aproveitados += aproveitados; s.ultima = new Date().toISOString(); s.erro = ok ? s.erro : String(erro).slice(0, 160); this._save(); }
  idPorUrl(url) { const u = String(url || '').toLowerCase(); let host = ''; try { host = new URL(u).hostname; } catch (e) { host = u; } for (const c of CATALOGO) if (c.dom.some((d) => host.includes(d) || (d.length > 6 && u.includes(d)))) return c.id; return null; }
  _save() { try { this.store.save && this.store.save(); } catch (e) { /* ok */ } }
  item(id) {
    const c = CATALOGO.find((x) => x.id === id); if (!c) return null; const s = this._s(id); const y = id === 'youtube' ? (this.store.config.youtube || {}).apiKey : null;
    let status = c.status || 'disponível'; if (id === 'youtube') status = y ? 'disponível' : 'precisa de chave'; if (s.ativo === false) status = 'desativada';
    return { id, nome: c.nome, categoria: CAT[c.cat], cat: c.cat, integracao: c.integ, permissoes: c.perm, precisaAutenticacao: c.aut, status, obs: c.obs, ativo: s.ativo !== false, ultimaConsulta: s.ultima, encontrados: s.encontrados, aproveitados: s.aproveitados, ok: s.ok, falhas: s.falhas, erro: s.erro, config: s.config, consultada: s.ok + s.falhas > 0, situacao: c.naoIntegrado ? 'não integrada' : s.ok + s.falhas === 0 ? 'ainda não consultada' : s.falhas && !s.ok ? 'com falhas' : 'consultada' };
  }
  lista() { return CATALOGO.map((c) => this.item(c.id)); }
}
module.exports = { Fontes, CATALOGO, CAT };
