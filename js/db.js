/*
 * "Banco de dados" do sistema — versão FIREBASE.
 * Login: Firebase Authentication (e-mail e senha).
 * Dados: Cloud Firestore (coleções: documentos, ruas, atividades, sistema/meta).
 * O app.js continua chamando LocalAPI.request, igual antes: só o armazenamento mudou.
 */
(function () {
  'use strict';

  const TZ = 'America/Fortaleza';

  const CONFIG_PADRAO = {
    assinante_nome: 'JOÃO DE DEUS R. DE OLIVEIRA FILHO',
    assinante_portaria: 'Nº 021/2025',
    assinante_cargo: 'DIRETOR DE TRIBUTAÇÃO E ARRECADAÇÃO',
    certidao_validade_dias: '90',
  };

  /* ------------------------------------------------------------ Firebase */
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyC3OLVT8qSTD2kBnN5ha3lyH17rhQ_XUyA',
    authDomain: 'lucastrb-ed4d1.firebaseapp.com',
    projectId: 'lucastrb-ed4d1',
    storageBucket: 'lucastrb-ed4d1.firebasestorage.app',
    messagingSenderId: '669206266138',
    appId: '1:669206266138:web:8900a3e0f5618048992ca3',
  };
  const FB_VERSAO = '10.12.2';

  // Os dois acessos do sistema. O nome aparece na tela de login; o e-mail é o do Firebase Authentication.
  const USUARIOS = [
    { id: 1, usuario: 'Lucas Emanuel', nome: 'Lucas Emanuel', perfil: 'admin', email: 'luccas.emnuel05@gmail.com', ativo: 1, trocar_senha: 0 },
    { id: 2, usuario: 'João Filho', nome: 'João Filho', perfil: 'operador', email: 'pmasetordetributos@gmail.com', ativo: 1, trocar_senha: 0 },
  ];

  let fb = null;
  const fbPronto = (async () => {
    const base = `https://www.gstatic.com/firebasejs/${FB_VERSAO}/`;
    const [appM, authM, fsM] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-firestore.js'),
    ]);
    const app = appM.initializeApp(FIREBASE_CONFIG);
    const auth = authM.getAuth(app);
    await authM.setPersistence(auth, authM.browserSessionPersistence); // sai ao fechar a aba, como antes
    fb = { auth, store: fsM.getFirestore(app), A: authM, F: fsM };
    return fb;
  })();
  fbPronto.catch(() => { /* o erro é tratado quando alguém usa o sistema */ });

  let usuarioAtual = null;
  const authPronta = fbPronto.then((f) => new Promise((resolve) => {
    let primeira = true;
    f.A.onAuthStateChanged(f.auth, (user) => {
      definirUsuario(user);
      if (primeira) { primeira = false; resolve(); }
    });
  }));

  function definirUsuario(user) {
    const email = user ? String(user.email || '').toLowerCase() : '';
    const u = email ? USUARIOS.find((x) => x.email.toLowerCase() === email) : null;
    if (user && !u) { fb.A.signOut(fb.auth); return; } // conta que não é de um dos dois acessos
    if (!u && usuarioAtual) pararDados();
    usuarioAtual = u || null;
  }

  function erroAuth(e) {
    const c = (e && e.code) || '';
    if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email', 'auth/missing-password'].includes(c)) return 'Usuário ou senha incorretos.';
    if (c === 'auth/too-many-requests') return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
    if (c === 'auth/network-request-failed') return 'Sem conexão com a internet. Tente novamente.';
    if (c === 'auth/operation-not-allowed') return 'O login por e-mail e senha não está ativado no Firebase (Authentication → Sign-in method).';
    if (c === 'auth/weak-password') return 'A nova senha é muito fraca. Use pelo menos 6 caracteres.';
    if (c === 'auth/requires-recent-login') return 'Por segurança, saia e entre de novo antes de trocar a senha.';
    return 'Não foi possível concluir (' + (c || (e && e.message) || 'erro') + ').';
  }

  /* ------------------------------------------------------------ dados (Firestore) */
  // O sistema trabalha sobre uma cópia em memória (cache) que o Firestore mantém atualizada em tempo real.
  // Toda alteração é gravada no Firestore por salva(), que só envia o que mudou.
  let cache = null;
  let dadosPromise = null;
  let unsubs = [];
  let fila = [];
  const ultimo = new Map(); // "colecao/id" -> JSON como está no servidor

  // "série" de numeração: o alvará de festa tem sequência própria (começa em 1000); os demais usam o próprio tipo
  const serieDe = (tipo, variante) => (tipo === 'alvara' && (variante === 'festa' || variante === 'festa2') ? 'festa' : tipo);
  const INICIO_SERIE = { festa: 1000 };
  const chaveDoc = (d) => `${serieDe(d.tipo, d.variante)}-${d.ano}-${d.numero_seq}`;
  const metaJson = () => JSON.stringify({ config: cache.config, proximos: cache.proximos || {}, proxCad: cache.proxCad });

  function ouve(ref, aoReceber) {
    return new Promise((resolve, reject) => {
      let primeiro = true;
      const un = fb.F.onSnapshot(ref, (snap) => {
        aoReceber(snap);
        if (primeiro) { primeiro = false; resolve(); }
      }, (err) => {
        if (primeiro) { primeiro = false; reject(err); } else console.error('Firestore:', err);
      });
      unsubs.push(un);
    });
  }

  function iniciarDados() {
    if (dadosPromise) return dadosPromise;
    cache = { usuarios: USUARIOS.map((u) => ({ ...u })), documentos: [], ruas: [], atividades: [], contribuintes: [], config: { ...CONFIG_PADRAO }, proximos: {}, proxCad: 1 };
    const { store, F } = fb;
    const colecao = (nome) => ouve(F.collection(store, nome), (snap) => {
      if (!cache) return;
      const itens = snap.docs.map((d) => d.data());
      if (nome === 'documentos') itens.sort((a, b) => a.id - b.id);
      cache[nome] = itens;
      for (const k of Array.from(ultimo.keys())) if (k.startsWith(nome + '/')) ultimo.delete(k);
      snap.docs.forEach((d) => ultimo.set(`${nome}/${d.id}`, JSON.stringify(d.data())));
    });
    const meta = ouve(F.doc(store, 'sistema', 'meta'), (snap) => {
      if (!cache) return;
      const d = snap.exists() ? snap.data() : {};
      cache.config = { ...CONFIG_PADRAO, ...(d.config || {}) };
      cache.proximos = d.proximos || {};
      cache.proxCad = d.proxCad || 1;
      if (snap.exists()) ultimo.set('sistema/meta', metaJson()); else ultimo.delete('sistema/meta');
    });
    dadosPromise = Promise.all([colecao('documentos'), colecao('ruas'), colecao('atividades'), colecao('contribuintes'), meta]).catch((e) => {
      pararDados();
      if (e && e.code === 'permission-denied') throw erro(403, 'Sem permissão no banco de dados. Confira as regras do Firestore.');
      throw erro(503, 'Não foi possível carregar os dados do servidor. Verifique a internet e tente de novo.');
    });
    return dadosPromise;
  }

  function pararDados() {
    unsubs.forEach((u) => { try { u(); } catch { /* ok */ } });
    unsubs = []; fila = []; ultimo.clear(); cache = null; dadosPromise = null;
  }

  function carrega() {
    if (!cache) throw erro(401, 'Sessão expirada. Entre novamente.');
    return cache;
  }

  function salva() {
    const db = carrega();
    const atual = new Map();
    for (const d of db.documentos) atual.set('documentos/' + chaveDoc(d), { json: JSON.stringify(d), obj: d });
    for (const r of db.ruas) atual.set('ruas/' + r.id, { json: JSON.stringify(r) });
    for (const a of db.atividades) atual.set('atividades/' + a.id, { json: JSON.stringify(a) });
    for (const c of db.contribuintes) atual.set('contribuintes/' + c.doc, { json: JSON.stringify(c) });
    atual.set('sistema/meta', { json: metaJson() });
    const ops = [];
    for (const [k, v] of atual) if (ultimo.get(k) !== v.json) ops.push({ k, json: v.json, obj: v.obj, novo: !ultimo.has(k) });
    for (const k of Array.from(ultimo.keys())) if (!atual.has(k)) ops.push({ k, apagar: true });
    if (!ops.length) return;
    for (const op of ops) { if (op.apagar) ultimo.delete(op.k); else ultimo.set(op.k, op.json); }
    fila.push(gravar(ops));
  }

  async function gravar(ops) {
    const { store, F } = fb;
    const ref = (k) => { const [c, ...r] = k.split('/'); return F.doc(store, c, r.join('/')); };
    const ehDoc = (o) => o.k.startsWith('documentos/');
    // documento novo (poucos de uma vez): só grava se o número ainda não existir (evita número repetido entre 2 usuários)
    const criar = ops.length <= 20 ? ops.filter((o) => o.novo && ehDoc(o)) : [];
    const resto = ops.filter((o) => !criar.includes(o));
    try {
      for (const op of criar) {
        try {
          await F.runTransaction(store, async (tx) => {
            const r = ref(op.k);
            if ((await tx.get(r)).exists()) throw erro(409, 'conflito');
            tx.set(r, JSON.parse(op.json));
          });
        } catch (e) {
          if (e && e.status === 409) {
            if (cache) cache.documentos = cache.documentos.filter((x) => x !== op.obj);
            const num = op.obj ? op.obj.numero : '';
            throw erro(400, `O nº ${num} acabou de ser emitido por outro usuário. Tente novamente para pegar o próximo número.`);
          }
          throw e;
        }
      }
      for (let i = 0; i < resto.length; i += 400) {
        const lote = F.writeBatch(store);
        for (const op of resto.slice(i, i + 400)) { if (op.apagar) lote.delete(ref(op.k)); else lote.set(ref(op.k), JSON.parse(op.json)); }
        await lote.commit();
      }
    } catch (e) {
      ops.forEach((o) => ultimo.delete(o.k)); // força reenvio na próxima gravação
      if (e && e.status) throw e;
      if (e && e.code === 'permission-denied') throw erro(403, 'Sem permissão para gravar. Confira as regras do Firestore.');
      throw erro(500, 'Não foi possível salvar no servidor (' + ((e && e.code) || (e && e.message) || 'erro') + ').');
    }
  }

  async function descarrega() {
    const pend = fila; fila = [];
    await Promise.all(pend);
  }

  function erro(status, msg) { const e = new Error(msg); e.status = status; return e; }

  function novoId() {
    const db = carrega();
    let id = Date.now();
    while (db.documentos.some((d) => d.id === id)) id++;
    return id;
  }
  function novoIdCad() {
    const db = carrega();
    const max = Math.max(0, ...db.ruas.map((x) => x.id), ...db.atividades.map((x) => x.id));
    db.proxCad = Math.max(db.proxCad || 1, max + 1);
    return db.proxCad++;
  }

  /* ------------------------------------------------------------ autenticação */
  async function autenticar(metodo, p, b) {
    await authPronta;
    if (metodo === 'POST' && p === '/api/login') {
      const ident = String(b.usuario || '').trim().toLowerCase();
      const u = USUARIOS.find((x) => x.usuario.toLowerCase() === ident || x.email.toLowerCase() === ident);
      if (!u) throw erro(401, 'Usuário ou senha incorretos.');
      try { await fb.A.signInWithEmailAndPassword(fb.auth, u.email, String(b.senha || '')); }
      catch (e) { throw erro(401, erroAuth(e)); }
      usuarioAtual = u;
      await iniciarDados();
      return perfilPublico(u);
    }
    if (metodo === 'POST' && p === '/api/logout') {
      try { await fb.A.signOut(fb.auth); } catch { /* ok */ }
      pararDados(); usuarioAtual = null;
      return { ok: true };
    }
    if (metodo === 'GET' && p === '/api/me') {
      if (!usuarioAtual) return { logado: false };
      await iniciarDados();
      return { logado: true, ...perfilPublico(usuarioAtual) };
    }
    if (metodo === 'POST' && p === '/api/senha') {
      if (!usuarioAtual || !fb.auth.currentUser) throw erro(401, 'Sessão expirada. Entre novamente.');
      if (String(b.nova || '').length < 6) throw erro(400, 'A nova senha precisa ter pelo menos 6 caracteres.');
      try {
        const cred = fb.A.EmailAuthProvider.credential(usuarioAtual.email, String(b.atual || ''));
        await fb.A.reauthenticateWithCredential(fb.auth.currentUser, cred);
      } catch { throw erro(400, 'A senha atual está incorreta.'); }
      try { await fb.A.updatePassword(fb.auth.currentUser, String(b.nova)); }
      catch (e) { throw erro(400, erroAuth(e)); }
      return { ok: true };
    }
    return undefined;
  }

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
  function usuarioLogado() { return usuarioAtual && cache ? usuarioAtual : null; }
  const perfilPublico = (u) => ({ usuario: u.usuario, nome: u.nome, perfil: u.perfil, trocar_senha: false });

  /* ------------------------------------------------------------ documentos */
  function maxSeq(tipo, ano) {
    const l = carrega().documentos.filter((d) => serieDe(d.tipo, d.variante) === tipo && d.ano === ano);
    return l.length ? Math.max(...l.map((d) => d.numero_seq)) : null;
  }
  function proximoSeq(tipo, ano) {
    const db = carrega();
    db.proximos = db.proximos || {};
    const base = db.proximos[`${tipo}-${ano}`];
    const m = maxSeq(tipo, ano);
    return Math.max(base === undefined ? (INICIO_SERIE[tipo] || 1) : base, m === null ? 0 : m + 1);
  }
  const ANO_MODELO_2 = 2027; // a partir deste ano de numeração vale o modelo PROTOTIPO_002
  function validaAlvara(b, ano) {
    // O modelo vem da variante escolhida na tela (não depende do ano). Sem variante válida, usa o ano como antes.
    const ehNovo = b.variante === 'funcionamento' || b.variante === 'veiculo' || b.variante === 'festa2';
    const ehAntigo = b.variante === 'fantasia' || b.variante === 'praca' || b.variante === 'festa';
    const novo = ehNovo ? true : ehAntigo ? false : ano >= ANO_MODELO_2;
    const variante = novo ? (b.variante === 'veiculo' ? 'veiculo' : b.variante === 'festa2' ? 'festa2' : 'funcionamento') : (b.variante === 'praca' ? 'praca' : b.variante === 'festa' ? 'festa' : 'fantasia');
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
    if (variante === 'festa' || variante === 'festa2') d.barraca_numero = texto(b.barraca_numero, 'Barraca Nº', { max: 40, obrigatorio: true }).toUpperCase();
    else if (novo && variante === 'veiculo') d.praca_numero = texto(b.praca_numero, 'Praça Nº', { max: 40 }).toUpperCase();
    else if (novo) d.nome_fantasia = texto(b.nome_fantasia, 'Nome fantasia', { max: 120 }).toUpperCase();
    else if (variante === 'praca') d.praca_numero = texto(b.praca_numero, 'Praça – Nº', { max: 40, obrigatorio: true }).toUpperCase();
    else d.nome_fantasia = texto(b.nome_fantasia, 'Nome fantasia', { max: 120 }).toUpperCase();
    return { variante, doc, d, nome: d.razao_social, extra: d.nome_fantasia || (d.barraca_numero ? 'BARRACA ' + d.barraca_numero : '') };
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
    if (!Number.isInteger(a) || a < 1950 || a > 2100) throw erro(400, 'Ano da numeração inválido (use entre 1950 e 2100).');
    return a;
  }
  function emite(tipo, body, user) {
    const db = carrega();
    const hoje = hojeISO();
    const ano = tipo === 'alvara' ? anoNumeracao(body.ano_numeracao) : Number(hoje.slice(0, 4));
    const v = tipo === 'alvara' ? validaAlvara(body, ano) : tipo === 'guia' ? validaGuia(body) : validaCertidao(body, db.config);
    const serie = serieDe(tipo, v.variante);
    let seq = proximoSeq(serie, ano);
    if (body.numero_seq !== undefined && body.numero_seq !== '' && body.numero_seq !== null) {
      seq = parseInt(body.numero_seq, 10);
      if (!Number.isInteger(seq) || seq < 0 || seq > 999999) throw erro(400, 'Número do documento inválido.');
      if (db.documentos.some((d) => serieDe(d.tipo, d.variante) === serie && d.ano === ano && d.numero_seq === seq)) throw erro(400, `O nº ${numeroFmt(seq, ano)} já foi usado. Use o próximo número sugerido.`);
    }
    db.proximos = db.proximos || {};
    db.proximos[`${serie}-${ano}`] = Math.max(seq + 1, db.proximos[`${serie}-${ano}`] || 0);
    const doc = {
      id: novoId(), tipo, variante: v.variante, ano, numero_seq: seq, numero: numeroFmt(seq, ano),
      nome: v.nome, nome_busca: normaliza(`${v.nome} ${v.extra}`), doc_num: v.doc, dados: v.d,
      data_emissao: hoje, data_validade: serie === 'festa' ? maisDias(hoje, 7) : tipo === 'alvara' ? maisUmAno(hoje) : tipo === 'guia' ? (v.d.vencimento || hoje) : maisDias(hoje, v.d.validade_dias),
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

  function validaPessoa(b, digFixo) {
    const doc = digFixo || soDigitos(b.cnpj_cpf);
    if (doc.length !== 11 && doc.length !== 14) throw erro(400, 'CNPJ/CPF inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).');
    const up = (v, nome, max) => texto(v, nome, { max }).toUpperCase();
    return {
      doc, cnpj_cpf: formataDoc(doc),
      nome: texto(b.nome, 'Nome / Razão social', { max: 120, obrigatorio: true }).toUpperCase(),
      nome_fantasia: up(b.nome_fantasia, 'Nome fantasia', 120),
      endereco: up(b.endereco, 'Endereço', 140),
      cep_bairro: up(b.cep_bairro, 'CEP / bairro', 80),
      insc_estadual: texto(b.insc_estadual, 'Inscrição estadual', { max: 30 }),
      insc_municipal: texto(b.insc_municipal, 'Inscrição municipal', { max: 30 }),
      atividade_principal: up(b.atividade_principal, 'Atividade principal', 160),
      atividade_secundaria: up(b.atividade_secundaria, 'Atividade secundária', 160),
      telefone: texto(b.telefone, 'Telefone', { max: 30 }),
    };
  }

  // categorias do quadro da tela inicial (documento cancelado só conta em "cancelados")
  function filtroCategoria(cat, hoje) {
    const ativo = (d) => d.status !== 'cancelado';
    return {
      alvaras: (d) => d.tipo === 'alvara' && ativo(d),
      vigentes: (d) => d.tipo === 'alvara' && ativo(d) && d.data_validade >= hoje,
      vencidos: (d) => d.tipo === 'alvara' && ativo(d) && d.data_validade < hoje,
      certidoes: (d) => d.tipo === 'certidao' && ativo(d),
      guias: (d) => d.tipo === 'guia' && ativo(d),
      hoje: (d) => ativo(d) && d.data_emissao === hoje,
      cancelados: (d) => !ativo(d),
    }[cat];
  }

  function tratar(metodo, url, b) {
    const u = new URL(url, 'http://local');
    const p = u.pathname;
    const q = Object.fromEntries(u.searchParams);
    const db = carrega();
    let m;

    if (metodo === 'GET' && p === '/api/proximo-numero') {
      exigeLogin();
      const tipo = ['certidao', 'guia'].includes(q.tipo) ? q.tipo : 'alvara';
      const ano = tipo === 'alvara' ? anoNumeracao(q.ano) : Number(hojeISO().slice(0, 4));
      const serie = tipo === 'alvara' && q.variante === 'festa' ? 'festa' : tipo;
      return { numero: numeroFmt(proximoSeq(serie, ano), ano), hoje: hojeISO(), config: { ...db.config } };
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
      const n = (cat) => db.documentos.filter(filtroCategoria(cat, hoje)).length;
      return {
        alvaras: n('alvaras'), certidoes: n('certidoes'), guias: n('guias'),
        alvaras_vigentes: n('vigentes'), alvaras_vencidos: n('vencidos'), emitidos_hoje: n('hoje'), cancelados: n('cancelados'),
      };
    }
    if (metodo === 'GET' && p === '/api/lista') {
      exigeLogin();
      const f = filtroCategoria(q.categoria, hojeISO());
      if (!f) throw erro(400, 'Categoria inválida.');
      const lista = db.documentos.filter(f).sort((x, y) => y.id - x.id);
      return {
        total: lista.length,
        itens: lista.slice(0, 500).map((d) => ({ ...docJson(d, false), cancelado_em: d.cancelado_em, cancelado_motivo: d.cancelado_motivo })),
      };
    }

    // Ficha do contribuinte: dados do cadastro de pessoas + último(s) documento(s) de qualquer tipo para o CPF/CNPJ
    if (metodo === 'GET' && p === '/api/contribuinte') {
      exigeLogin();
      const dig = soDigitos(q.doc);
      if (dig.length !== 11 && dig.length !== 14) return { encontrado: false };
      const cad = db.contribuintes.find((c) => c.doc === dig);
      const todos = db.documentos.filter((d) => d.doc_num === dig).sort((x, y) => y.id - x.id);
      if (!cad && !todos.length) return { encontrado: false };
      const ativos = todos.filter((d) => d.status !== 'cancelado');
      const lista = ativos.length ? ativos : todos;
      const primeiro = (campos, filtro) => {
        for (const d of lista) {
          if (filtro && !filtro(d)) continue;
          for (const c of campos) { const v = d.dados && d.dados[c]; if (v) return String(v); }
        }
        return '';
      };
      const alvaraComum = (d) => d.tipo === 'alvara' && d.variante !== 'festa' && d.variante !== 'festa2';
      const u = lista[0];
      const dado = (campo, docs) => (cad && cad[campo]) || docs;
      return {
        encontrado: true,
        no_cadastro: !!cad,
        ultimo: u ? { numero: u.numero, tipo: u.tipo, nome: u.nome, data_emissao: u.data_emissao } : null,
        nome: dado('nome', primeiro(['razao_social', 'nome'])),
        endereco: dado('endereco', primeiro(['endereco'])),
        cep_bairro: dado('cep_bairro', primeiro(['cep_bairro'])),
        insc_estadual: dado('insc_estadual', primeiro(['insc_estadual'])),
        insc_municipal: dado('insc_municipal', primeiro(['insc_municipal'])),
        nome_fantasia: dado('nome_fantasia', primeiro(['nome_fantasia'], alvaraComum)),
        atividade_principal: dado('atividade_principal', primeiro(['atividade_principal'], alvaraComum)),
        atividade_secundaria: dado('atividade_secundaria', primeiro(['atividade_secundaria'], alvaraComum)),
        data_licenciamento: primeiro(['data_licenciamento'], alvaraComum),
      };
    }

    // Cadastro de pessoas e empresas (administrador e operador)
    if (p === '/api/cadastro' && metodo === 'GET') {
      exigeLogin();
      return db.contribuintes.slice().sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
    }
    if (p === '/api/cadastro' && metodo === 'POST') {
      exigeLogin();
      const c = validaPessoa(b);
      if (db.contribuintes.some((x) => x.doc === c.doc)) throw erro(400, 'Já existe um cadastro com este CPF/CNPJ.');
      db.contribuintes.push(c); salva();
      return { ok: true };
    }
    if ((m = p.match(/^\/api\/cadastro\/(\d{11}|\d{14})$/))) {
      exigeLogin();
      const i = db.contribuintes.findIndex((x) => x.doc === m[1]);
      if (i < 0) throw erro(404, 'Cadastro não encontrado.');
      if (metodo === 'DELETE') { db.contribuintes.splice(i, 1); salva(); return { ok: true }; }
      if (metodo === 'PUT') { db.contribuintes[i] = validaPessoa(b, m[1]); salva(); return { ok: true }; }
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
      return { ano, anos: [atual - 1, atual, atual + 1], alvara: proximoSeq('alvara', ano), festa: proximoSeq('festa', ano), certidao: proximoSeq('certidao', ano), guia: proximoSeq('guia', ano) };
    }
    if (metodo === 'PUT' && p === '/api/contadores') {
      exigeLogin(true);
      const tipo = ['certidao', 'guia', 'festa'].includes(b.tipo) ? b.tipo : 'alvara';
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
    if (p === '/api/usuarios' && metodo === 'POST' || /^\/api\/usuarios\/\d+$/.test(p) && metodo === 'PUT') {
      exigeLogin(true);
      throw erro(400, 'Usuários e senhas agora são gerenciados no Firebase (Console → Authentication). Para alterar a sua própria senha, use o botão "Alterar senha".');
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
          vistos.add(k); lista.push({ id: novoIdCad(), nome: l.toUpperCase() }); novos++;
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
    const db = carrega();
    return JSON.stringify({
      sistema: 'areial-alvara', versao: 2, exportado_em: new Date().toISOString(),
      dados: {
        usuarios: db.usuarios.map(({ id, usuario, nome, perfil, ativo }) => ({ id, usuario, nome, perfil, ativo })),
        documentos: db.documentos, ruas: db.ruas, atividades: db.atividades, contribuintes: db.contribuintes,
        config: db.config, proximos: db.proximos || {}, proxCad: db.proxCad,
      },
    });
  }
  async function importar(texto) {
    exigeLogin(true);
    let o;
    try { o = JSON.parse(texto); } catch { throw erro(400, 'Arquivo inválido (não é um JSON).'); }
    const d = o && o.sistema === 'areial-alvara' ? o.dados : null;
    if (!d || !Array.isArray(d.documentos) || !Array.isArray(d.usuarios) || !d.usuarios.some((x) => x.perfil === 'admin' && x.ativo)) {
      throw erro(400, 'Este arquivo não é uma cópia de segurança válida deste sistema.');
    }
    const vistos = new Set();
    for (const x of d.documentos) {
      if (!x || !x.tipo || !Number.isInteger(x.ano) || !Number.isInteger(x.numero_seq)) throw erro(400, 'A cópia tem um documento com dados incompletos.');
      const k = chaveDoc(x);
      if (vistos.has(k)) throw erro(400, 'A cópia tem documentos com número repetido (' + x.numero + ').');
      vistos.add(k);
    }
    const cad = (l) => (Array.isArray(l) ? l : []).map((r) => ({ id: Number(r.id), nome: String(r.nome || '') })).filter((r) => Number.isFinite(r.id) && r.nome);
    const db = carrega();
    db.documentos = d.documentos.slice().sort((a, b) => a.id - b.id);
    db.ruas = cad(d.ruas);
    db.atividades = cad(d.atividades);
    if (Array.isArray(d.contribuintes)) {
      const mapa = new Map();
      for (const c of d.contribuintes) {
        const doc = soDigitos(c && (c.doc || c.cnpj_cpf));
        if ((doc.length === 11 || doc.length === 14) && c.nome) mapa.set(doc, { ...c, doc, cnpj_cpf: formataDoc(doc) });
      }
      db.contribuintes = Array.from(mapa.values());
    }
    db.config = { ...CONFIG_PADRAO, ...(d.config || {}) };
    db.proximos = d.proximos || {};
    db.proxCad = Math.max(Number(d.proxCad) || 1, ...db.ruas.map((r) => r.id + 1), ...db.atividades.map((a) => a.id + 1));
    salva();
    await descarrega();
  }

  window.LocalAPI = {
    async request(metodo, url, corpo) {
      const p = new URL(url, 'http://local').pathname;
      try { await fbPronto; } catch { throw erro(503, 'Não foi possível carregar o Firebase. Verifique a internet e tente de novo.'); }
      const auth = ['/api/login', '/api/logout', '/api/me', '/api/senha'].includes(p);
      let r;
      if (auth) r = await autenticar(metodo, p, corpo || {});
      else {
        await authPronta;
        if (usuarioAtual) await iniciarDados();
        r = tratar(metodo, url, corpo || {});
        await descarrega();
      }
      return r === undefined ? undefined : JSON.parse(JSON.stringify(r));
    },
    exportar,
    importar,
  };
})();
