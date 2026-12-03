/*
 * "Banco de dados" do sistema: guarda tudo no localStorage do navegador.
 * Imita a API do servidor, então o app.js funciona igual (ele chama LocalAPI.request).
 * ATENÇÃO: os dados ficam NESTE navegador. Faça cópias de segurança (aba Administração).
 */
(function () {
  'use strict';

  const CHAVE = 'areial_banco_v1';
  const CHAVE_SESSAO = 'areial_sessao_v1';
  const TZ = 'America/Fortaleza';
  const SESSAO_MS = 10 * 3600 * 1000;

  const CONFIG_PADRAO = {
    assinante_nome: 'JOÃO DE DEUS R. DE OLIVEIRA FILHO',
    assinante_portaria: 'Nº 021/2025',
    assinante_cargo: 'DIRETOR DE TRIBUTAÇÃO E ARRECADAÇÃO',
    certidao_validade_dias: '90',
  };

  /* ------------------------------------------------------------ SHA-256 */
  function sha256(str) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const bytes = new TextEncoder().encode(str);
    const l = bytes.length;
    const total = (((l + 9 + 63) >> 6) << 6);
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[l] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 4, (l * 8) >>> 0); dv.setUint32(total - 8, Math.floor((l * 8) / 4294967296));
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    const rr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
  }
  function hashSenha(senha, sal) {
    sal = sal || Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
    let h = sal + senha;
    for (let i = 0; i < 2000; i++) h = sha256(h + sal);
    return `${sal}$${h}`;
  }
  const confereSenha = (senha, guardado) => hashSenha(senha, String(guardado).split('$')[0]) === guardado;

  /* ------------------------------------------------------------ armazenamento */
  const LOGIN_PADRAO = 'lucas emanuel';
  const SENHA_PADRAO = '0000';
  let cache = null;
  function carrega() {
    if (cache) return cache;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* vazio */ }
    if (!d || !Array.isArray(d.documentos)) {
      d = { usuarios: [], documentos: [], contadores: {}, config: { ...CONFIG_PADRAO }, proxId: 1, proxUser: 1 };
    }
    let mudou = false;
    // Configuração inicial dos dois acessos solicitados. Executa uma única vez
    // para preservar futuras alterações de senha feitas dentro do sistema.
    if (!d.usuarios_tributos_v2) {
      const acessos = [
        { usuario: 'Lucas Emanuel', nome: 'Lucas Emanuel', perfil: 'admin' },
        { usuario: 'João Filho', nome: 'João Filho', perfil: 'operador' },
      ];
      for (const acesso of acessos) {
        let existente = d.usuarios.find((u) => normaliza(u.usuario) === normaliza(acesso.usuario));
        if (!existente) {
          existente = { id: d.proxUser++, usuario: acesso.usuario };
          d.usuarios.push(existente);
        }
        existente.usuario = acesso.usuario;
        existente.nome = acesso.nome;
        existente.senha_hash = hashSenha('tributos10');
        existente.perfil = acesso.perfil;
        existente.ativo = 1;
        existente.trocar_senha = 0;
      }
      d.usuarios_tributos_v2 = true;
      mudou = true;
    }
    // remove a conta provisória antiga (admin/admin123) se nunca foi usada
    const antigo = d.usuarios.findIndex((u) => u.usuario === 'admin' && u.trocar_senha === 1);
    if (antigo >= 0 && d.usuarios.length > 1) { d.usuarios.splice(antigo, 1); mudou = true; }
    d.ruas = d.ruas || []; d.atividades = d.atividades || []; d.proxCad = d.proxCad || 1;
    cache = d;
    if (mudou) salva();
    return d;
  }
  function salva() {
    try { localStorage.setItem(CHAVE, JSON.stringify(cache)); }
    catch { throw erro(500, 'Não foi possível salvar: o armazenamento do navegador está cheio ou bloqueado.'); }
  }
  // se outra aba alterar os dados, recarrega
  window.addEventListener('storage', (e) => { if (e.key === CHAVE) cache = null; });

  function erro(status, msg) { const e = new Error(msg); e.status = status; return e; }

  /* ------------------------------------------------------------ helpers */
  const pad = (n, t = 2) => String(n).padStart(t, '0');
  function hojeISO() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  function dataValida(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1900 && y <= 2200;
  }
  function maisUmAno(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    let dd = d;
    if (m === 2 && d === 29) { const ny = y + 1; if (!((ny % 4 === 0 && ny % 100 !== 0) || ny % 400 === 0)) dd = 28; }
    return `${y + 1}-${pad(m)}-${pad(dd)}`;
  }
  function maisDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  const normaliza = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const soDigitos = (s) => String(s || '').replace(/\D/g, '');
  const numeroFmt = (seq, ano) => `${pad(seq, 4)}/${ano}`;
  function formataDoc(d) {
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    return d;
  }
  function texto(valor, nome, { max = 200, obrigatorio = false } = {}) {
    const v = String(valor ?? '').replace(/\s+/g, ' ').trim();
    if (obrigatorio && !v) throw erro(400, `Preencha o campo: ${nome}.`);
    if (v.length > max) throw erro(400, `O campo "${nome}" aceita no máximo ${max} caracteres.`);
    return v;
  }
  const agoraSQL = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

  /* ------------------------------------------------------------ sessão */
  function usuarioLogado() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(CHAVE_SESSAO)); } catch { /* sem sessão */ }
    if (!s || s.expira < Date.now()) return null;
    const u = carrega().usuarios.find((x) => x.id === s.id);
    return u && u.ativo ? u : null;
  }
  const perfilPublico = (u) => ({ usuario: u.usuario, nome: u.nome, perfil: u.perfil, trocar_senha: !!u.trocar_senha });

  /* ------------------------------------------------------------ documentos */
  function maxSeq(tipo, ano) {
    const l = carrega().documentos.filter((d) => d.tipo === tipo && d.ano === ano);
    return l.length ? Math.max(...l.map((d) => d.numero_seq)) : null;
  }
  function proximoSeq(tipo, ano) {
    const db = carrega();
    db.proximos = db.proximos || {};
    const base = db.proximos[`${tipo}-${ano}`];
    const m = maxSeq(tipo, ano);
    return Math.max(base === undefined ? 1 : base, m === null ? 0 : m + 1);
  }
  const ANO_MODELO_2 = 2027; // a partir deste ano de numeração vale o modelo PROTOTIPO_002
  function validaAlvara(b, ano) {
    const novo = ano >= ANO_MODELO_2;
    const variante = novo ? (b.variante === 'veiculo' ? 'veiculo' : 'funcionamento') : (b.variante === 'praca' ? 'praca' : 'fantasia');
    const doc = soDigitos(b.cnpj_cpf);
    if (doc.length !== 11 && doc.length !== 14) throw erro(400, 'CNPJ/CPF inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).');
    const lic = String(b.data_licenciamento || '');
    if (!dataValida(lic)) throw erro(400, 'Informe uma data de licenciamento válida.');
    if (lic > hojeISO()) throw erro(400, 'A data de licenciamento não pode ser futura.');
    const d = {
      razao_social: texto(b.razao_social, 'Razão social', { max: 120, obrigatorio: true }).toUpperCase(),
      endereco: texto(b.endereco, 'Endereço', { max: 140, obrigatorio: true }).toUpperCase(),
      cep_bairro: texto(b.cep_bairro || '58.140-000 CENTRO AREIAL – PB', 'CEP/Bairro', { max: 80 }).toUpperCase(),
      cnpj_cpf: formataDoc(doc),
      insc_estadual: texto(b.insc_estadual, 'Inscrição estadual', { max: 30 }),
      atividade_principal: texto(b.atividade_principal, 'Atividade principal', { max: 160, obrigatorio: true }).toUpperCase(),
      atividade_secundaria: texto(b.atividade_secundaria, 'Atividade secundária', { max: 160 }).toUpperCase(),
      data_licenciamento: lic,
      observacoes: texto(b.observacoes, 'Observações', { max: 260 }),
    };
    if (novo && variante === 'veiculo') d.praca_numero = texto(b.praca_numero, 'Praça Nº', { max: 40 }).toUpperCase();
    else if (novo) d.nome_fantasia = texto(b.nome_fantasia, 'Nome fantasia', { max: 120 }).toUpperCase();
    else if (variante === 'praca') d.praca_numero = texto(b.praca_numero, 'Praça – Nº', { max: 40, obrigatorio: true }).toUpperCase();
    else d.nome_fantasia = texto(b.nome_fantasia, 'Nome fantasia', { max: 120 }).toUpperCase();
    return { variante, doc, d, nome: d.razao_social, extra: d.nome_fantasia || '' };
  }
  function validaGuia(b) {
    const doc = soDigitos(b.cnpj_cpf);
    if (doc.length !== 11 && doc.length !== 14) throw erro(400, 'CNPJ/CPF do contribuinte inválido: informe 11 ou 14 dígitos.');
    const sep = String(b.data_sepultamento || '');
    if (!dataValida(sep)) throw erro(400, 'Informe a data do sepultamento.');
    let venc = String(b.vencimento || '');
    if (venc && !dataValida(venc)) throw erro(400, 'Data de vencimento inválida.');
    const dinheiro = (v, nome, obrig) => {
      const c = window.Doc.parseMoney(v);
      if (c < 0 || c > 99999999999) throw erro(400, `${nome} inválido.`);
      if (obrig && c <= 0) throw erro(400, `${nome}: informe um valor maior que zero.`);
      return c;
    };
    const fdoc = soDigitos(b.falecido_cpf);
    if (fdoc && fdoc.length !== 11) throw erro(400, 'O CPF do falecido deve ter 11 dígitos.');
    const d = {
      nome: texto(b.nome, 'Nome / Razão social', { max: 120, obrigatorio: true }).toUpperCase(),
      cnpj_cpf: formataDoc(doc),
      insc_municipal: texto(b.insc_municipal, 'Inscrição municipal', { max: 30 }),
      endereco: texto(b.endereco, 'Endereço', { max: 140, obrigatorio: true }).toUpperCase(),
      periodo: texto(b.periodo, 'Período de referência', { max: 30, obrigatorio: true }),
      parcela: texto(b.parcela, 'Parcela', { max: 20 }),
      codigo_receita: texto(b.codigo_receita, 'Código da receita', { max: 30 }),
      vencimento: venc,
      valor: dinheiro(b.valor, 'Valor dos serviços', true),
      multa: dinheiro(b.multa, 'Multa'), juros: dinheiro(b.juros, 'Juros'), correcao: dinheiro(b.correcao, 'Correção monetária'),
      falecido_nome: texto(b.falecido_nome, 'Nome do falecido', { max: 120, obrigatorio: true }).toUpperCase(),
      falecido_cpf: fdoc ? formataDoc(fdoc) : '',
      data_sepultamento: sep,
    };
    return { variante: null, doc, d, nome: d.nome, extra: d.falecido_nome };
  }
  function validaCertidao(b, cfg) {
    const doc = soDigitos(b.cnpj_cpf);
    if (doc.length !== 11 && doc.length !== 14) throw erro(400, 'CNPJ/CPF inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).');
    const nome = texto(b.nome, 'Nome / Razão social', { max: 120, obrigatorio: true }).toUpperCase();
    return {
      variante: null, doc, nome, extra: '',
      d: {
        nome, cnpj_cpf: formataDoc(doc), tratamento: b.tratamento === 'pessoa' ? 'pessoa' : 'empresa',
        assinante_nome: cfg.assinante_nome, assinante_portaria: cfg.assinante_portaria, assinante_cargo: cfg.assinante_cargo,
        validade_dias: Math.max(1, parseInt(cfg.certidao_validade_dias, 10) || 90),
      },
    };
  }
  function anoNumeracao(valor) {
    const atual = Number(hojeISO().slice(0, 4));
    const a = parseInt(valor, 10) || atual;
    if (a < atual - 1 || a > atual + 1) throw erro(400, 'Ano da numeração inválido.');
    return a;
  }
  function emite(tipo, body, user) {
    const db = carrega();
    const hoje = hojeISO();
    const ano = tipo === 'alvara' ? anoNumeracao(body.ano_numeracao) : Number(hoje.slice(0, 4));
    const v = tipo === 'alvara' ? validaAlvara(body, ano) : tipo === 'guia' ? validaGuia(body) : validaCertidao(body, db.config);
    let seq = proximoSeq(tipo, ano);
    if (body.numero_seq !== undefined && body.numero_seq !== '' && body.numero_seq !== null) {
      seq = parseInt(body.numero_seq, 10);
      if (!Number.isInteger(seq) || seq < 0 || seq > 999999) throw erro(400, 'Número do documento inválido.');
      if (db.documentos.some((d) => d.tipo === tipo && d.ano === ano && d.numero_seq === seq)) throw erro(400, `O nº ${numeroFmt(seq, ano)} já foi usado. Use o próximo número sugerido.`);
    }
    db.proximos = db.proximos || {};
    db.proximos[`${tipo}-${ano}`] = Math.max(seq + 1, db.proximos[`${tipo}-${ano}`] || 0);
    const doc = {
      id: db.proxId++, tipo, variante: v.variante, ano, numero_seq: seq, numero: numeroFmt(seq, ano),
      nome: v.nome, nome_busca: normaliza(`${v.nome} ${v.extra}`), doc_num: v.doc, dados: v.d,
      data_emissao: hoje, data_validade: tipo === 'alvara' ? maisUmAno(hoje) : tipo === 'guia' ? (v.d.vencimento || hoje) : maisDias(hoje, v.d.validade_dias),
      status: 'ativo', cancelado_motivo: null, cancelado_em: null, emitido_por_nome: user.nome, criado_em: agoraSQL(),
    };
    db.documentos.push(doc);
    salva();
    return doc;
  }
  const situacao = (r) => (r.status === 'cancelado' ? 'cancelado' : r.tipo === 'guia' ? 'vigente' : r.data_validade < hojeISO() ? 'vencido' : 'vigente');
  function docJson(r, completo) {
    const o = {
      id: r.id, tipo: r.tipo, variante: r.variante, numero: r.numero, nome: r.nome, cnpj_cpf: formataDoc(r.doc_num),
      data_emissao: r.data_emissao, data_validade: r.data_validade, status: r.status, situacao: situacao(r),
      emitido_por_nome: r.emitido_por_nome, criado_em: r.criado_em,
    };
    if (completo) { o.dados = r.dados; o.cancelado_motivo = r.cancelado_motivo; o.cancelado_em = r.cancelado_em; }
    return o;
  }
  function busca(q) {
    let lista = carrega().documentos.slice().reverse();
    const termo = String(q.q || '').trim();
    if (termo) {
      const nome = normaliza(termo), dig = soDigitos(termo), t = termo.toLowerCase();
      lista = lista.filter((d) => d.nome_busca.includes(nome) || (dig.length >= 3 && d.doc_num.includes(dig)) || d.numero.toLowerCase().includes(t));
    }
    if (q.tipo === 'alvara' || q.tipo === 'certidao' || q.tipo === 'guia') lista = lista.filter((d) => d.tipo === q.tipo);
    if (q.situacao) lista = lista.filter((d) => situacao(d) === q.situacao);
    const limite = Math.min(200, Math.max(1, parseInt(q.limite, 10) || 50));
    const offset = Math.max(0, parseInt(q.offset, 10) || 0);
    return { total: lista.length, itens: lista.slice(offset, offset + limite).map((d) => docJson(d, false)) };
  }

  /* ------------------------------------------------------------ rotas */
  const exigeLogin = (admin) => {
    const u = usuarioLogado();
    if (!u) throw erro(401, 'Sessão expirada. Entre novamente.');
    if (u.trocar_senha) throw erro(403, 'Troque sua senha para continuar.');
    if (admin && u.perfil !== 'admin') throw erro(403, 'Apenas administradores podem fazer isso.');
    return u;
  };
  const perfilOk = (p) => (p === 'admin' ? 'admin' : 'operador');
  const tentativas = { n: 0, ate: 0 };

  function tratar(metodo, url, b) {
    const u = new URL(url, 'http://local');
    const p = u.pathname;
    const q = Object.fromEntries(u.searchParams);
    const db = carrega();
    let m;

    if (metodo === 'POST' && p === '/api/login') {
      if (tentativas.ate > Date.now()) throw erro(429, 'Muitas tentativas. Aguarde um minuto e tente de novo.');
      const us = db.usuarios.find((x) => x.usuario.toLowerCase() === String(b.usuario || '').trim().toLowerCase());
      if (!us || !us.ativo || !confereSenha(String(b.senha || ''), us.senha_hash)) {
        if (++tentativas.n >= 8) { tentativas.n = 0; tentativas.ate = Date.now() + 60000; }
        throw erro(401, 'Usuário ou senha incorretos.');
      }
      tentativas.n = 0;
      sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({ id: us.id, expira: Date.now() + SESSAO_MS }));
      return perfilPublico(us);
    }
    if (metodo === 'POST' && p === '/api/logout') { sessionStorage.removeItem(CHAVE_SESSAO); return { ok: true }; }
    if (metodo === 'GET' && p === '/api/me') {
      const us = usuarioLogado();
      return us ? { logado: true, ...perfilPublico(us) } : { logado: false };
    }
    if (metodo === 'POST' && p === '/api/senha') {
      const us = usuarioLogado();
      if (!us) throw erro(401, 'Sessão expirada. Entre novamente.');
      if (!confereSenha(String(b.atual || ''), us.senha_hash)) throw erro(400, 'A senha atual está incorreta.');
      if (String(b.nova || '').length < 6) throw erro(400, 'A nova senha precisa ter pelo menos 6 caracteres.');
      us.senha_hash = hashSenha(String(b.nova)); us.trocar_senha = 0; salva();
      return { ok: true };
    }

    if (metodo === 'GET' && p === '/api/proximo-numero') {
      exigeLogin();
      const tipo = ['certidao', 'guia'].includes(q.tipo) ? q.tipo : 'alvara';
      const ano = tipo === 'alvara' ? anoNumeracao(q.ano) : Number(hojeISO().slice(0, 4));
      return { numero: numeroFmt(proximoSeq(tipo, ano), ano), hoje: hojeISO(), config: { ...db.config } };
    }
    if (metodo === 'POST' && p === '/api/documentos') {
      const us = exigeLogin();
      const tipo = ['certidao', 'alvara', 'guia'].includes(b.tipo) ? b.tipo : null;
      if (!tipo) throw erro(400, 'Tipo de documento inválido.');
      return docJson(emite(tipo, b, us), true);
    }
    if (metodo === 'GET' && p === '/api/documentos') { exigeLogin(); return busca(q); }
    if ((m = p.match(/^\/api\/documentos\/(\d+)$/)) && metodo === 'GET') {
      exigeLogin();
      const r = db.documentos.find((d) => d.id === Number(m[1]));
      if (!r) throw erro(404, 'Documento não encontrado.');
      return docJson(r, true);
    }
    if ((m = p.match(/^\/api\/documentos\/(\d+)\/cancelar$/)) && metodo === 'POST') {
      exigeLogin(true);
      const motivo = texto(b.motivo, 'Motivo', { max: 200, obrigatorio: true });
      const r = db.documentos.find((d) => d.id === Number(m[1]));
      if (!r) throw erro(404, 'Documento não encontrado.');
      if (r.status === 'cancelado') throw erro(400, 'Este documento já está cancelado.');
      r.status = 'cancelado'; r.cancelado_motivo = motivo; r.cancelado_em = agoraSQL(); salva();
      return docJson(r, true);
    }
    if (metodo === 'GET' && p === '/api/resumo') {
      exigeLogin();
      const hoje = hojeISO();
      const dd = db.documentos;
      return {
        alvaras: dd.filter((d) => d.tipo === 'alvara').length,
        certidoes: dd.filter((d) => d.tipo === 'certidao').length,
        guias: dd.filter((d) => d.tipo === 'guia').length,
        alvaras_vigentes: dd.filter((d) => d.tipo === 'alvara' && d.status === 'ativo' && d.data_validade >= hoje).length,
        emitidos_hoje: dd.filter((d) => d.data_emissao === hoje).length,
      };
    }

    /* administração */
    if (metodo === 'GET' && p === '/api/config') { exigeLogin(true); return { ...db.config }; }
    if (metodo === 'PUT' && p === '/api/config') {
      exigeLogin(true);
      db.config = {
        assinante_nome: texto(b.assinante_nome, 'Nome do assinante', { max: 80, obrigatorio: true }).toUpperCase(),
        assinante_portaria: texto(b.assinante_portaria, 'Portaria', { max: 40, obrigatorio: true }),
        assinante_cargo: texto(b.assinante_cargo, 'Cargo', { max: 80, obrigatorio: true }).toUpperCase(),
        certidao_validade_dias: String(Math.min(3650, Math.max(1, parseInt(b.certidao_validade_dias, 10) || 90))),
      };
      salva();
      return { ...db.config };
    }
    if (metodo === 'GET' && p === '/api/contadores') {
      exigeLogin(true);
      const atual = Number(hojeISO().slice(0, 4));
      const ano = anoNumeracao(q.ano);
      return { ano, anos: [atual - 1, atual, atual + 1], alvara: proximoSeq('alvara', ano), certidao: proximoSeq('certidao', ano), guia: proximoSeq('guia', ano) };
    }
    if (metodo === 'PUT' && p === '/api/contadores') {
      exigeLogin(true);
      const tipo = ['certidao', 'guia'].includes(b.tipo) ? b.tipo : 'alvara';
      const ano = anoNumeracao(b.ano);
      const prox = parseInt(b.proximo, 10);
      if (!Number.isInteger(prox) || prox < 0 || prox > 999999) throw erro(400, 'Informe um número válido.');
      const max = maxSeq(tipo, ano);
      if (max !== null && prox <= max) throw erro(400, `Já existem documentos até o nº ${numeroFmt(max, ano)}. Escolha um número maior que ${max}.`);
      db.proximos = db.proximos || {};
      db.proximos[`${tipo}-${ano}`] = prox; salva();
      return { tipo, ano, proximo: prox };
    }
    if (metodo === 'GET' && p === '/api/usuarios') {
      exigeLogin(true);
      return db.usuarios.map(({ id, usuario, nome, perfil, ativo }) => ({ id, usuario, nome, perfil, ativo, criado_em: '' })).sort((a, c) => a.nome.localeCompare(c.nome));
    }
    if (metodo === 'POST' && p === '/api/usuarios') {
      exigeLogin(true);
      const usuario = texto(b.usuario, 'Usuário', { max: 30, obrigatorio: true });
      if (!/^[A-Za-z0-9._-]{3,30}$/.test(usuario)) throw erro(400, 'O usuário deve ter 3 a 30 letras, números, ponto, hífen ou sublinhado (sem espaços).');
      const nome = texto(b.nome, 'Nome', { max: 80, obrigatorio: true });
      if (String(b.senha || '').length < 6) throw erro(400, 'A senha precisa ter pelo menos 6 caracteres.');
      if (db.usuarios.some((x) => x.usuario.toLowerCase() === usuario.toLowerCase())) throw erro(400, 'Já existe um usuário com esse login.');
      db.usuarios.push({ id: db.proxUser++, usuario, nome, senha_hash: hashSenha(String(b.senha)), perfil: perfilOk(b.perfil), ativo: 1, trocar_senha: 1 });
      salva();
      return { ok: true };
    }
    if ((m = p.match(/^\/api\/usuarios\/(\d+)$/)) && metodo === 'PUT') {
      const adm = exigeLogin(true);
      const us = db.usuarios.find((x) => x.id === Number(m[1]));
      if (!us) throw erro(404, 'Usuário não encontrado.');
      const perfil = b.perfil !== undefined ? perfilOk(b.perfil) : us.perfil;
      const ativo = b.ativo !== undefined ? (b.ativo ? 1 : 0) : us.ativo;
      const nome = b.nome !== undefined ? texto(b.nome, 'Nome', { max: 80, obrigatorio: true }) : us.nome;
      if (us.id === adm.id && (perfil !== 'admin' || !ativo)) throw erro(400, 'Você não pode remover seu próprio acesso de administrador.');
      if (b.senha && String(b.senha).length < 6) throw erro(400, 'A senha precisa ter pelo menos 6 caracteres.');
      Object.assign(us, { nome, perfil, ativo });
      if (b.senha) { us.senha_hash = hashSenha(String(b.senha)); us.trocar_senha = 1; }
      salva();
      return { ok: true };
    }

    /* cadastros de ruas e atividades (sugestões do formulário do alvará) */
    if ((m = p.match(/^\/api\/(ruas|atividades)$/))) {
      const lista = db[m[1]];
      if (metodo === 'GET') { exigeLogin(); return lista.slice().sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR')); }
      if (metodo === 'POST') {
        exigeLogin(true);
        const linhas = String(b.nomes ?? b.nome ?? '').split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (!linhas.length) throw erro(400, 'Digite pelo menos um nome.');
        const vistos = new Set(lista.map((x) => normaliza(x.nome)));
        let novos = 0, repetidos = 0;
        for (const l of linhas) {
          if (l.length > 120) throw erro(400, 'Cada nome aceita no máximo 120 caracteres.');
          const k = normaliza(l);
          if (vistos.has(k)) { repetidos++; continue; }
          vistos.add(k); lista.push({ id: db.proxCad++, nome: l.toUpperCase() }); novos++;
        }
        salva();
        return { novos, repetidos };
      }
    }
    if ((m = p.match(/^\/api\/(ruas|atividades)\/(\d+)$/))) {
      exigeLogin(true);
      const lista = db[m[1]];
      const i = lista.findIndex((x) => x.id === Number(m[2]));
      if (i < 0) throw erro(404, 'Registro não encontrado.');
      if (metodo === 'DELETE') { lista.splice(i, 1); salva(); return { ok: true }; }
      if (metodo === 'PUT') {
        const nome = texto(b.nome, 'Nome', { max: 120, obrigatorio: true }).toUpperCase();
        if (lista.some((x, j) => j !== i && normaliza(x.nome) === normaliza(nome))) throw erro(400, 'Já existe um cadastro com esse nome.');
        lista[i].nome = nome; salva();
        return { ok: true };
      }
    }
    throw erro(404, 'Rota não encontrada.');
  }

  /* ------------------------------------------------------------ backup */
  function exportar() {
    exigeLogin(true);
    return JSON.stringify({ sistema: 'areial-alvara', versao: 1, exportado_em: new Date().toISOString(), dados: carrega() });
  }
  function importar(texto) {
    exigeLogin(true);
    let o;
    try { o = JSON.parse(texto); } catch { throw erro(400, 'Arquivo inválido (não é um JSON).'); }
    const d = o && o.sistema === 'areial-alvara' ? o.dados : null;
    if (!d || !Array.isArray(d.documentos) || !Array.isArray(d.usuarios) || !d.usuarios.some((x) => x.perfil === 'admin' && x.ativo)) {
      throw erro(400, 'Este arquivo não é uma cópia de segurança válida deste sistema.');
    }
    cache = d; salva();
    sessionStorage.removeItem(CHAVE_SESSAO);
  }

  // Recuperação de acesso: volta o administrador para lucas emanuel / 0000 SEM apagar nenhum documento.
  window.redefinirSenhaAdmin = function () {
    const db = carrega();
    const u = db.usuarios.find((x) => x.usuario.toLowerCase() === LOGIN_PADRAO) || db.usuarios.find((x) => x.perfil === 'admin');
    if (!u) return 'Nenhum administrador encontrado.';
    u.senha_hash = hashSenha(SENHA_PADRAO); u.trocar_senha = 0; u.ativo = 1; u.perfil = 'admin';
    salva();
    return `Pronto! Usuário "${u.usuario}" com a senha 0000. Seus documentos foram mantidos. Recarregue a página.`;
  };

  window.LocalAPI = {
    request(metodo, url, corpo) {
      return new Promise((resolve, reject) => {
        try { resolve(JSON.parse(JSON.stringify(tratar(metodo, url, corpo || {})))); } catch (e) { reject(e); }
      });
    },
    exportar,
    importar,
  };
})();
