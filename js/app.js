(function () {
  'use strict';

  const { esc, dataBR } = window.Doc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const app = $('#app');
  let ME = null;
  let abaAdmin = 'usuarios';

  /* ============================================================ utilidades */
  async function api(metodo, url, corpo) {
    try {
      return await window.LocalAPI.request(metodo, url, corpo);
    } catch (e) {
      if (e.status === 401 && ME && url !== '/api/login') { ME = null; toast('Sessão expirada. Entre novamente.', 'erro'); route(); }
      throw e;
    }
  }

  // Dados do último documento (de qualquer tipo) de um CPF/CNPJ, para preencher os formulários
  async function fichaDoc(dig) {
    try { const r = await api('GET', '/api/contribuinte?doc=' + dig); return r.encontrado ? r : null; } catch { return null; }
  }

  function toast(msg, tipo = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + tipo;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), tipo === 'erro' ? 6000 : 3500);
  }

  function modal(html) {
    const fundo = document.createElement('div');
    fundo.className = 'modal-fundo';
    fundo.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(fundo);
    const fechar = () => fundo.remove();
    fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); });
    const onKey = (e) => { if (e.key === 'Escape') { fechar(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
    const primeiro = $('input, select, textarea', fundo);
    if (primeiro) primeiro.focus();
    return { el: fundo, fechar };
  }

  function confirmar(titulo, texto, rotuloOk = 'Confirmar') {
    return new Promise((resolve) => {
      const m = modal(`<h2>${esc(titulo)}</h2><p>${texto}</p>
        <div class="acoes"><button class="btn cinza" data-n>Cancelar</button><button class="btn" data-s>${esc(rotuloOk)}</button></div>`);
      $('[data-n]', m.el).onclick = () => { m.fechar(); resolve(false); };
      $('[data-s]', m.el).onclick = () => { m.fechar(); resolve(true); };
      $('[data-s]', m.el).focus();
    });
  }

  const fmtDataHora = (s) => {
    if (!s) return '';
    const d = new Date(String(s).replace(' ', 'T') + 'Z');
    return d.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' });
  };

  function maisUmAno(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    let dd = d;
    if (m === 2 && d === 29) { const ny = y + 1; if (!((ny % 4 === 0 && ny % 100 !== 0) || ny % 400 === 0)) dd = 28; }
    return `${y + 1}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  function maisDias(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  function maskDoc(v) {
    const d = String(v).replace(/\D/g, '').slice(0, 14);
    const j = (partes, seps) => partes.reduce((acc, p, i) => (p ? acc + (i ? seps[i - 1] : '') + p : acc), '');
    if (d.length <= 11) return j([d.slice(0, 3), d.slice(3, 6), d.slice(6, 9), d.slice(9, 11)], ['.', '.', '-']);
    return j([d.slice(0, 2), d.slice(2, 5), d.slice(5, 8), d.slice(8, 12), d.slice(12, 14)], ['.', '.', '/', '-']);
  }
  function cpfOk(d) {
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    const calc = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return calc(9) === +d[9] && calc(10) === +d[10];
  }
  function cnpjOk(d) {
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const calc = (n) => { const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += +d[i] * pesos[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return calc(12) === +d[12] && calc(13) === +d[13];
  }
  const docAviso = (v) => {
    const d = v.replace(/\D/g, '');
    if (!d) return '';
    if (d.length < 11) return 'Continue digitando…';
    if (d.length === 11) return cpfOk(d) ? '' : 'Atenção: este CPF não passa na validação dos dígitos verificadores.';
    if (d.length < 14) return 'CNPJ incompleto.';
    return cnpjOk(d) ? '' : 'Atenção: este CNPJ não passa na validação dos dígitos verificadores.';
  };

  function ajustaZoom(wrap, pad = 0) {
    const z = $('.zoom', wrap);
    if (!z) return;
    const larg = wrap.clientWidth - pad * 2;
    z.style.zoom = String(Math.min(1, Math.max(0.3, larg / 793.7)));
  }
  function observaZoom(wrap, pad) {
    ajustaZoom(wrap, pad);
    const ro = new ResizeObserver(() => ajustaZoom(wrap, pad));
    ro.observe(wrap);
  }

  const SITUACAO = { vigente: 'Vigente', vencido: 'Vencido', cancelado: 'Cancelado' };
  const TIPO = { alvara: 'Alvará', certidao: 'Certidão', guia: 'Guia' };

  function tabelaDocs(itens, vazio = 'Nenhum documento encontrado.') {
    if (!itens.length) return `<div class="vazio">${esc(vazio)}</div>`;
    const linhas = itens.map((d) => {
      const acao = d.tipo === 'alvara'
        ? (d.situacao === 'cancelado' ? '' : `<a class="btn sec peq" href="#/alvara?from=${d.id}">Renovar</a>`)
        : d.tipo === 'guia' ? `<a class="btn sec peq" href="#/guia?nome=${encodeURIComponent(d.nome)}&doc=${encodeURIComponent(d.cnpj_cpf)}">Nova guia</a>`
        : `<a class="btn sec peq" href="#/certidao?nome=${encodeURIComponent(d.nome)}&doc=${encodeURIComponent(d.cnpj_cpf)}">Nova certidão</a>`;
      return `<tr>
        <td><span class="tag ${d.tipo}">${TIPO[d.tipo]}</span><div class="num">${esc(d.numero)}</div></td>
        <td class="nome">${esc(d.nome)}</td>
        <td class="num">${esc(d.cnpj_cpf)}</td>
        <td class="num">${dataBR(d.data_emissao)}</td>
        <td class="num">${dataBR(d.data_validade)}</td>
        <td><span class="tag ${d.situacao}">${SITUACAO[d.situacao]}</span></td>
        <td>${esc(d.emitido_por_nome)}</td>
        <td class="acoes"><a class="btn cinza peq" href="#/doc/${d.id}">Abrir</a> ${acao}</td>
      </tr>`;
    }).join('');
    return `<div class="tabela-wrap"><table class="lista">
      <thead><tr><th>Documento</th><th>Nome / Razão social</th><th>CPF / CNPJ</th><th>Emissão</th><th>Validade</th><th>Situação</th><th>Emitido por</th><th></th></tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  }

  function tabelaCancelados(itens) {
    if (!itens.length) return '<div class="vazio">Nenhum documento cancelado.</div>';
    const linhas = itens.map((d) => `<tr>
        <td><span class="tag ${d.tipo}">${TIPO[d.tipo]}</span><div class="num">${esc(d.numero)}</div></td>
        <td class="nome">${esc(d.nome)}</td>
        <td class="num">${esc(d.cnpj_cpf)}</td>
        <td class="num">${dataBR(d.data_emissao)}</td>
        <td class="num">${esc(fmtDataHora(d.cancelado_em))}</td>
        <td>${esc(d.cancelado_motivo || '')}</td>
        <td class="acoes"><a class="btn cinza peq" href="#/doc/${d.id}">Abrir</a></td>
      </tr>`).join('');
    return `<div class="tabela-wrap"><table class="lista">
      <thead><tr><th>Documento</th><th>Nome / Razão social</th><th>CPF / CNPJ</th><th>Emissão</th><th>Cancelado em</th><th>Motivo</th><th></th></tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  }

  // janela com a lista de cada quadro da tela inicial
  async function abreLista(cat, titulo) {
    let r;
    try { r = await api('GET', '/api/lista?categoria=' + encodeURIComponent(cat)); }
    catch (err) { toast(err.message, 'erro'); return; }
    const corpo = cat === 'cancelados' ? tabelaCancelados(r.itens) : tabelaDocs(r.itens, 'Nenhum documento nesta lista.');
    const aviso = r.total > r.itens.length ? `<p style="color:var(--texto-2);font-size:13px">Mostrando os ${r.itens.length} mais recentes de ${r.total}. Use a Pesquisa para ver os demais.</p>` : '';
    const m = modal(`<h2>${esc(titulo)} (${r.total})</h2>${aviso}${corpo}<div class="acoes"><button class="btn cinza" data-f>Fechar</button></div>`);
    $('.modal', m.el).style.maxWidth = '1100px';
    $('[data-f]', m.el).onclick = m.fechar;
    m.el.addEventListener('click', (e) => { if (e.target.closest('a')) m.fechar(); });
  }

  /* ================================================================ rotas */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [caminho, qs] = h.split('?');
    const partes = (caminho || '').split('/').filter(Boolean);
    return { nome: partes[0] || 'inicio', arg: partes[1], q: Object.fromEntries(new URLSearchParams(qs || '')) };
  }

  async function route() {
    if (!ME) {
      try { const r = await api('GET', '/api/me'); if (r.logado) ME = r; } catch { /* mostra login */ }
    }
    if (!ME) return telaLogin();
    if (ME.trocar_senha) return telaTrocaObrigatoria();
    const rt = parseHash();
    const views = { inicio: viewInicio, alvara: viewAlvara, certidao: viewCertidao, guia: viewGuia, buscar: viewBuscar, doc: viewDoc, cadastro: viewCadastro, admin: viewAdmin };
    const view = views[rt.nome] || viewInicio;
    const nav = rt.nome === 'doc' ? 'buscar' : (views[rt.nome] ? rt.nome : 'inicio');
    app.innerHTML = `
      <header class="topbar"><div class="topbar-in">
        <a href="#/inicio"><img src="img/logo-horizontal.jpg" alt="Prefeitura de Areial"></a>
        <nav class="nav">
          <a href="#/inicio" class="${nav === 'inicio' ? 'ativo' : ''}">Início</a>
          <a href="#/alvara" class="${nav === 'alvara' ? 'ativo' : ''}">Novo alvará</a>
          <a href="#/certidao" class="${nav === 'certidao' ? 'ativo' : ''}">Nova certidão</a>
          <a href="#/guia" class="${nav === 'guia' ? 'ativo' : ''}">Nova guia</a>
          <a href="#/buscar" class="${nav === 'buscar' ? 'ativo' : ''}">Pesquisar</a>
          <a href="#/cadastro" class="${nav === 'cadastro' ? 'ativo' : ''}">Cadastro</a>
          ${ME.perfil === 'admin' ? `<a href="#/admin" class="${nav === 'admin' ? 'ativo' : ''}">Administração</a>` : ''}
        </nav>
        <div class="usuario"><span>Olá, <b>${esc(ME.nome)}</b></span>
          <button class="btn cinza peq" id="b-senha">Alterar senha</button>
          <button class="btn cinza peq" id="b-sair">Sair</button></div>
      </div></header>
      <main class="principal" id="conteudo"><p class="contagem">Carregando…</p></main>`;
    $('#b-sair').onclick = async () => { try { await api('POST', '/api/logout', {}); } catch { /* ignora */ } ME = null; location.hash = '#/'; route(); };
    $('#b-senha').onclick = modalSenha;
    window.scrollTo(0, 0);
    try { await view($('#conteudo'), rt); }
    catch (e) { if (ME) $('#conteudo').innerHTML = `<div class="msg-erro">${esc(e.message)}</div>`; }
  }
  window.addEventListener('hashchange', route);

  /* ================================================================ login */
  function telaLogin() {
    app.innerHTML = `
      <div class="login-fundo"><form class="login-card login-card-nova" id="f-login" autocomplete="on">
        <div class="login-selo"><img src="img/brasao-alvara.png" alt="Brasão de Areial"></div>
        <div class="login-pref">PREFEITURA MUNICIPAL DE AREIAL</div>
        <h1>Sistema de Tributos</h1>
        <p class="sub">Secretaria Municipal de Finanças</p>
        <div class="login-separador"><span>SELECIONE SEU ACESSO</span></div>
        <div class="login-usuarios">
          <button class="login-usuario selecionado" type="button" data-user="Lucas Emanuel" aria-pressed="true">
            <span class="login-avatar">LE</span><span><b>Lucas Emanuel</b><small>Administrador</small></span><span class="login-check">✓</span>
          </button>
          <button class="login-usuario" type="button" data-user="João Filho" aria-pressed="false">
            <span class="login-avatar">JF</span><span><b>João Filho</b><small>Operador</small></span><span class="login-check">✓</span>
          </button>
        </div>
        <div id="erro-login"></div>
        <input id="l-usuario" name="username" type="hidden" value="Lucas Emanuel" autocomplete="username">
        <div class="campo"><label for="l-senha">Senha de acesso</label><input id="l-senha" name="password" type="password" autocomplete="current-password" placeholder="Digite sua senha" required autofocus></div>
        <button class="btn login-entrar" type="submit">Entrar no sistema <span>→</span></button>
        <div class="rodape-login">Acesso restrito a servidores autorizados.<br>Prefeitura Municipal de Areial — PB</div>
      </form></div>`;
    $$('.login-usuario').forEach((item) => {
      item.onclick = () => {
        $$('.login-usuario').forEach((b) => { b.classList.remove('selecionado'); b.setAttribute('aria-pressed', 'false'); });
        item.classList.add('selecionado');
        item.setAttribute('aria-pressed', 'true');
        $('#l-usuario').value = item.dataset.user;
        $('#l-senha').focus();
        $('#erro-login').innerHTML = '';
      };
    });
    $('#f-login').onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button[type="submit"]', e.target); btn.disabled = true;
      try {
        ME = await api('POST', '/api/login', { usuario: $('#l-usuario').value, senha: $('#l-senha').value });
        ME.logado = true;
        if (!location.hash || location.hash === '#/') location.hash = '#/inicio';
        route();
      } catch (err) {
        $('#erro-login').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`;
        btn.disabled = false; $('#l-senha').select();
      }
    };
  }

  function telaTrocaObrigatoria() {
    app.innerHTML = `
      <div class="login-fundo"><form class="login-card" id="f-troca">
        <img class="logo" src="img/logo-horizontal.jpg" alt="Prefeitura de Areial">
        <h1>Defina uma nova senha</h1>
        <p class="sub">Por segurança, troque a senha provisória antes de continuar.</p>
        <div id="erro-troca"></div>
        <div class="campo"><label for="t-atual">Senha atual (provisória)</label><input id="t-atual" type="password" autocomplete="current-password" required></div>
        <div class="campo"><label for="t-nova">Nova senha (mín. 6 caracteres)</label><input id="t-nova" type="password" autocomplete="new-password" minlength="6" required></div>
        <div class="campo"><label for="t-conf">Repita a nova senha</label><input id="t-conf" type="password" autocomplete="new-password" minlength="6" required></div>
        <button class="btn" type="submit">Salvar e entrar</button>
        <div class="rodape-login"><a href="#/" id="t-sair">Sair</a></div>
      </form></div>`;
    $('#t-sair').onclick = async (e) => { e.preventDefault(); try { await api('POST', '/api/logout', {}); } catch { /* ok */ } ME = null; route(); };
    $('#f-troca').onsubmit = async (e) => {
      e.preventDefault();
      if ($('#t-nova').value !== $('#t-conf').value) { $('#erro-troca').innerHTML = '<div class="msg-erro">As senhas não conferem.</div>'; return; }
      try {
        await api('POST', '/api/senha', { atual: $('#t-atual').value, nova: $('#t-nova').value });
        ME.trocar_senha = false; toast('Senha alterada com sucesso.', 'ok'); location.hash = '#/inicio'; route();
      } catch (err) { $('#erro-troca').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
    };
  }

  function modalSenha() {
    const m = modal(`<h2>Alterar minha senha</h2><form id="f-senha"><div id="erro-senha"></div>
      <div class="campo"><label for="s-atual">Senha atual</label><input id="s-atual" type="password" autocomplete="current-password" required></div>
      <div class="campo"><label for="s-nova">Nova senha (mín. 6 caracteres)</label><input id="s-nova" type="password" autocomplete="new-password" minlength="6" required></div>
      <div class="campo"><label for="s-conf">Repita a nova senha</label><input id="s-conf" type="password" autocomplete="new-password" minlength="6" required></div>
      <div class="acoes"><button type="button" class="btn cinza" data-n>Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>`);
    $('[data-n]', m.el).onclick = m.fechar;
    $('#f-senha', m.el).onsubmit = async (e) => {
      e.preventDefault();
      if ($('#s-nova').value !== $('#s-conf').value) { $('#erro-senha').innerHTML = '<div class="msg-erro">As senhas não conferem.</div>'; return; }
      try { await api('POST', '/api/senha', { atual: $('#s-atual').value, nova: $('#s-nova').value }); m.fechar(); toast('Senha alterada.', 'ok'); }
      catch (err) { $('#erro-senha').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
    };
  }

  /* ================================================================ início */
  async function viewInicio(el) {
    const [res, rec] = await Promise.all([api('GET', '/api/resumo'), api('GET', '/api/documentos?limite=8')]);
    el.innerHTML = `
      <div class="titulo-pg"><div><h1>Início</h1><p>Emita documentos e consulte o histórico de cada contribuinte.</p></div></div>
      <div class="atalhos">
        <a class="atalho" href="#/alvara"><h2>Novo alvará</h2><p>Alvará de licença de localização e funcionamento, com numeração automática.</p></a>
        <a class="atalho bege" href="#/certidao"><h2>Nova certidão negativa</h2><p>Certidão negativa de débitos com data e validade automáticas.</p></a>
        <a class="atalho" href="#/guia"><h2>Nova guia de sepultamento</h2><p>D.A.M. de sepultamento, com número automático.</p></a>
        <a class="atalho" href="#/buscar"><h2>Pesquisar</h2><p>Encontre tudo que já foi emitido por nome, CPF ou CNPJ.</p></a>
      </div>
      <style>.numero-box[data-cat]{cursor:pointer;transition:box-shadow .15s,transform .15s}.numero-box[data-cat]:hover,.numero-box[data-cat]:focus-visible{box-shadow:0 4px 14px rgba(0,0,0,.14);transform:translateY(-1px);outline:none}</style>
      <div class="numeros" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">
        <div class="numero-box" role="button" tabindex="0" data-cat="alvaras" data-titulo="Alvarás emitidos" title="Clique para ver a lista"><strong>${res.alvaras}</strong><span>alvarás emitidos</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="vigentes" data-titulo="Alvarás vigentes" title="Clique para ver a lista"><strong>${res.alvaras_vigentes}</strong><span>alvarás vigentes</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="vencidos" data-titulo="Alvarás vencidos" title="Clique para ver a lista"><strong style="color:#b54708">${res.alvaras_vencidos}</strong><span>alvarás vencidos</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="certidoes" data-titulo="Certidões emitidas" title="Clique para ver a lista"><strong>${res.certidoes}</strong><span>certidões emitidas</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="guias" data-titulo="Guias emitidas" title="Clique para ver a lista"><strong>${res.guias}</strong><span>guias emitidas</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="hoje" data-titulo="Emitidos hoje" title="Clique para ver a lista"><strong>${res.emitidos_hoje}</strong><span>emitidos hoje</span></div>
        <div class="numero-box" role="button" tabindex="0" data-cat="cancelados" data-titulo="Documentos cancelados" title="Clique para ver a lista"><strong style="color:#b42318">${res.cancelados}</strong><span>documentos cancelados</span></div>
      </div>
      <div class="cartao"><h2>Últimos documentos emitidos</h2>${tabelaDocs(rec.itens, 'Nenhum documento emitido ainda.')}</div>`;
    $$('.numero-box[data-cat]', el).forEach((box) => {
      const abre = () => abreLista(box.dataset.cat, box.dataset.titulo);
      box.onclick = abre;
      box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abre(); } };
    });
  }

  /* ---------- sugestões ao digitar (ruas / atividades) ---------- */
  function autocompletar(input, itens, modo) {
    const campo = input.closest('.campo');
    campo.style.position = 'relative';
    const box = document.createElement('div');
    box.className = 'ac-lista oculto';
    box.setAttribute('role', 'listbox');
    campo.appendChild(box);
    input.setAttribute('autocomplete', 'off');
    const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ');
    const base = itens.map((n) => ({ n, k: norm(n) }));
    let sel = -1; let atual = [];
    const fecha = () => { box.classList.add('oculto'); sel = -1; };
    const marca = () => $$('.ac-item', box).forEach((d, i) => d.classList.toggle('sel', i === sel));
    function abre() {
      const q = norm(modo === 'rua' ? input.value.split(',')[0] : input.value).trim();
      if (!q) return fecha();
      const termos = q.split(' ');
      atual = base.filter((x) => x.k !== q && termos.every((t) => x.k.includes(t)))
        .sort((a, c) => (c.k.startsWith(q) - a.k.startsWith(q)) || a.k.localeCompare(c.k)).slice(0, 8).map((x) => x.n);
      if (!atual.length) return fecha();
      box.innerHTML = atual.map((n, i) => `<div class="ac-item" role="option" data-i="${i}">${esc(n)}</div>`).join('');
      sel = -1; box.classList.remove('oculto');
    }
    function escolhe(n) {
      if (modo === 'rua') {
        const i = input.value.indexOf(',');
        input.value = n + (i >= 0 ? input.value.slice(i) : ', ');
      } else input.value = n;
      fecha();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    input.addEventListener('input', abre);
    input.addEventListener('focus', abre);
    input.addEventListener('blur', () => setTimeout(fecha, 150));
    input.addEventListener('keydown', (e) => {
      if (box.classList.contains('oculto')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % atual.length; marca(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + atual.length) % atual.length; marca(); }
      else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); escolhe(atual[sel]); }
      else if (e.key === 'Escape') { e.preventDefault(); fecha(); }
    });
    box.addEventListener('mousedown', (e) => {
      const d = e.target.closest('.ac-item');
      if (d) { e.preventDefault(); escolhe(atual[Number(d.dataset.i)]); }
    });
  }

  /* ============================================================== alvará */
  async function viewAlvara(el, rt) {
    const info0 = await api('GET', '/api/proximo-numero?tipo=alvara');
    const anoAtual = Number(info0.hoje.slice(0, 4));
    let anoSel = anoAtual;
    try { if (Number(localStorage.getItem('areial_ano_num')) === anoAtual + 1) anoSel = anoAtual + 1; } catch { /* ok */ }
    const info = anoSel === anoAtual ? info0 : await api('GET', `/api/proximo-numero?tipo=alvara&ano=${anoSel}`);
    const [ruas, atividades] = await Promise.all([api('GET', '/api/ruas'), api('GET', '/api/atividades')]);
    const nomesRuas = ruas.map((r) => r.nome);
    const nomesAtiv = atividades.map((r) => r.nome);
    const dicaCad = (lista, onde) => (lista.length || ME.perfil !== 'admin' ? '' : `<span class="ajuda">Dica: cadastre em Administração → ${onde} para aparecerem sugestões ao digitar.</span>`);
    let base = null;
    if (rt.q.from) base = await api('GET', '/api/documentos/' + encodeURIComponent(rt.q.from));
    if (base && base.tipo !== 'alvara') base = null;
    const b = base ? base.dados : {};
    const ANO2 = 2027;
    const novoModelo = () => $('input[name=modelo]:checked', $('#f-alv')).value === 'novo';
    const ehV2 = (v) => v === 'funcionamento' || v === 'veiculo' || v === 'festa2';
    const variante0 = base ? base.variante : 'fantasia';
    const sub0 = base && ehV2(base.variante) ? base.variante : 'funcionamento';
    const velha0 = base && !ehV2(base.variante) ? base.variante : 'fantasia';
    const validadeNormal = maisUmAno(info.hoje);
    const validadeFesta = maisDias(info.hoje, 7);
    const modelo0 = base ? (ehV2(base.variante) ? 'novo' : 'antigo') : (anoSel >= ANO2 ? 'novo' : 'antigo');

    el.innerHTML = `
      <div class="titulo-pg"><div><h1>${base ? 'Renovar alvará' : 'Novo alvará'}</h1>
        <p>${base ? `Dados copiados do alvará nº ${esc(base.numero)}. Confira e emita o novo alvará.` : 'Preencha os dados. O número, a data de renovação e a validade são automáticos.'}</p></div></div>
      <div class="duas-col">
        <form class="cartao" id="f-alv" novalidate>
          <div class="campo"><label>Modelo do alvará</label>
            <div class="segmentado" id="seg-modelo" role="radiogroup" aria-label="Modelo do alvará">
              <label><input type="radio" name="modelo" value="antigo" ${modelo0 === 'antigo' ? 'checked' : ''}><span>Modelo 2026 (antigo)</span></label>
              <label><input type="radio" name="modelo" value="novo" ${modelo0 === 'novo' ? 'checked' : ''}><span>Modelo 2027 (novo)</span></label>
            </div>
            <span class="ajuda">O modelo é escolhido aqui e não depende do ano do número. Pode emitir, por exemplo, um alvará de 2024 no modelo antigo.</span></div>
          <div class="segmentado" id="seg-velho" role="radiogroup" aria-label="Modelo do alvará">
            <label><input type="radio" name="variante" value="fantasia" ${velha0 === 'fantasia' ? 'checked' : ''}><span>Com nome fantasia</span></label>
            <label><input type="radio" name="variante" value="praca" ${velha0 === 'praca' ? 'checked' : ''}><span>Praça (Nº do ponto)</span></label>
            <label><input type="radio" name="variante" value="festa" ${velha0 === 'festa' ? 'checked' : ''}><span>Alvará de festa</span></label>
          </div>
          <div class="segmentado" id="seg-novo" role="radiogroup" aria-label="Tipo do alvará (modelo 2027)">
            <label><input type="radio" name="subtipo" value="funcionamento" ${sub0 === 'funcionamento' ? 'checked' : ''}><span>Funcionamento</span></label>
            <label><input type="radio" name="subtipo" value="veiculo" ${sub0 === 'veiculo' ? 'checked' : ''}><span>Veículo 🚗</span></label>
            <label><input type="radio" name="subtipo" value="festa2" ${sub0 === 'festa2' ? 'checked' : ''}><span>Festa 🎉</span></label>
          </div>
          <div class="campo"><label class="obrig" for="f-num">Nº do alvará</label>
            <div style="display:flex;align-items:center;gap:8px"><input id="f-num" type="number" min="0" max="999999" style="max-width:130px" value="${info.numero.split('/')[0] * 1}" required><b>/</b>
              <input id="f-ano" type="number" min="1950" max="2100" step="1" style="max-width:110px" value="${anoSel}" required></div>
            <span class="ajuda">Digite o ano que precisar; o número já vem como o próximo da sequência daquele ano (0001/${anoSel}, 0002/${anoSel}…). Só altere o número se precisar. Esse mesmo número é impresso na Inscrição Municipal.</span></div>
          <div class="auto-info" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div>Data da renovação<strong>${dataBR(info.hoje)}</strong></div>
            <div>Data de validade<strong id="v-validade">${dataBR(validadeNormal)}</strong></div>
          </div>
          <div id="aviso-existente"></div>
          <div class="campo"><label class="obrig" for="f-doc">CNPJ / CPF</label>
            <input id="f-doc" type="text" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" value="${esc(b.cnpj_cpf || '')}" required>
            <span class="aviso-campo" id="aviso-doc"></span></div>
          <div class="campo"><label class="obrig" for="f-razao">Razão social</label><input id="f-razao" type="text" maxlength="120" value="${esc(b.razao_social || '')}" required></div>
          <div class="campo" id="c-fantasia"><label for="f-fantasia">Nome fantasia</label><input id="f-fantasia" type="text" maxlength="120" value="${esc(b.nome_fantasia || '')}"></div>
          <div class="campo" id="c-praca"><label class="obrig" for="f-praca">Praça – Nº</label><input id="f-praca" type="text" maxlength="40" value="${esc(b.praca_numero || '')}"><span class="ajuda" id="aj-praca">Aparece abaixo do número do alvará e dentro do quadro da razão social.</span></div>
          <div class="campo oculto" id="c-barraca"><label class="obrig" for="f-barraca">Barraca – Nº</label><input id="f-barraca" type="text" maxlength="40" value="${esc(b.barraca_numero || '')}"><span class="ajuda">Número da barraca. Aparece no alvará no lugar do nome fantasia.</span></div>
          <div class="campo"><label class="obrig" for="f-end">Endereço</label><input id="f-end" type="text" maxlength="140" value="${esc(b.endereco || '')}" required>${dicaCad(nomesRuas, 'Ruas')}</div>
          <div class="campo"><label for="f-cep">CEP / bairro / cidade</label><input id="f-cep" type="text" maxlength="80" value="${esc(b.cep_bairro || '58.140-000 CENTRO AREIAL – PB')}"></div>
          <div class="campo"><label for="f-ie">Inscrição estadual</label><input id="f-ie" type="text" maxlength="30" value="${esc(b.insc_estadual || '')}"></div>
          <div class="campo"><label class="obrig" for="f-ativ1">Atividade principal</label><input id="f-ativ1" type="text" maxlength="160" value="${esc(b.atividade_principal || '')}" required>${dicaCad(nomesAtiv, 'Atividades')}</div>
          <div class="campo"><label for="f-ativ2">Atividade secundária</label><input id="f-ativ2" type="text" maxlength="160" value="${esc(b.atividade_secundaria || '')}"></div>
          <div class="campo"><label class="obrig" for="f-lic">Data do licenciamento</label>
            <input id="f-lic" type="date" max="${info.hoje}" value="${esc(b.data_licenciamento || info.hoje)}" required>
            <span class="ajuda">Editável — data em que o estabelecimento foi licenciado pela 1ª vez.</span></div>
          <div class="campo"><label for="f-obs">Observações (opcional)</label><textarea id="f-obs" maxlength="260" placeholder="Texto impresso no quadro em branco acima dos avisos.">${esc(b.observacoes || '')}</textarea></div>
          <div id="erro-form"></div>
          <div class="acoes-form"><button class="btn" type="submit" id="b-emitir">Emitir alvará</button><a class="btn cinza" href="#/inicio">Cancelar</a></div>
        </form>
        <aside class="previa"><h2>Pré-visualização (A4)</h2><div class="folha-wrap" id="previa"><div class="zoom"></div></div></aside>
      </div>`;

    const f = $('#f-alv');
    const val = (id) => $('#' + id).value;
    const variante = () => (novoModelo() ? $('input[name=subtipo]:checked', f).value : $('input[name=variante]:checked', f).value);
    const ehFesta = () => variante() === 'festa' || variante() === 'festa2';
    const validadeAtual = () => (ehFesta() ? validadeFesta : validadeNormal);
    let serieFesta = false;
    async function buscaNumero() {
      const a = Number(val('f-ano'));
      if (!Number.isInteger(a) || a < 1950 || a > 2100) return;
      try {
        const r = await api('GET', `/api/proximo-numero?tipo=alvara&ano=${a}${ehFesta() ? '&variante=festa' : ''}`);
        $('#f-num').value = Number(r.numero.split('/')[0]);
        atualizaPrevia();
      } catch (err) { toast(err.message, 'erro'); }
    }

    function coleta() {
      const v = variante();
      return {
        tipo: 'alvara', variante: v, razao_social: val('f-razao'), nome_fantasia: val('f-fantasia'), praca_numero: val('f-praca'), barraca_numero: val('f-barraca'),
        endereco: val('f-end'), cep_bairro: val('f-cep'), cnpj_cpf: val('f-doc'), numero_seq: val('f-num'), ano_numeracao: Number(val('f-ano')),
        insc_estadual: val('f-ie'), atividade_principal: val('f-ativ1'), atividade_secundaria: val('f-ativ2'),
        data_licenciamento: val('f-lic'), observacoes: val('f-obs'),
      };
    }
    const numeroDigitado = (c) => String(c.numero_seq === '' ? '0000' : c.numero_seq).padStart(4, '0') + '/' + val('f-ano');
    function atualizaPrevia() {
      const c = coleta();
      const up = (s) => String(s || '').trim().toUpperCase();
      const dados = {
        razao_social: up(c.razao_social), endereco: up(c.endereco), cep_bairro: up(c.cep_bairro), cnpj_cpf: c.cnpj_cpf,
        insc_estadual: c.insc_estadual.trim(),
        atividade_principal: up(c.atividade_principal), atividade_secundaria: up(c.atividade_secundaria),
        data_licenciamento: c.data_licenciamento, observacoes: c.observacoes.trim(),
        nome_fantasia: up(c.nome_fantasia), praca_numero: up(c.praca_numero), barraca_numero: up(c.barraca_numero),
      };
      $('.zoom', $('#previa')).innerHTML = window.Doc.html({
        tipo: 'alvara', variante: c.variante, numero: numeroDigitado(c), dados, data_emissao: info.hoje, data_validade: validadeAtual(),
      });
    }
    function alternaVariante() {
      const novo = novoModelo();
      const praca = variante() === 'praca';
      $('#seg-velho').classList.toggle('oculto', novo);
      $('#seg-novo').classList.toggle('oculto', !novo);
      const veic = variante() === 'veiculo';
      $('#c-fantasia').classList.toggle('oculto', (novo ? veic : praca) || ehFesta());
      $('#c-praca').classList.toggle('oculto', novo ? !veic : !praca);
      $('#f-praca').required = !novo && praca;
      $('label[for=f-praca]', f).classList.toggle('obrig', !novo);
      $('label[for=f-praca]', f).textContent = novo ? 'Praça Nº (opcional)' : 'Praça – Nº';
      const festa = ehFesta();
      $('#c-barraca').classList.toggle('oculto', !festa);
      $('#f-barraca').required = festa;
      $('#v-validade').textContent = dataBR(validadeAtual());
      if (festa !== serieFesta) { serieFesta = festa; buscaNumero(); }
      $('#aj-praca').textContent = novo ? 'Aparece abaixo da razão social. Se ficar em branco, o rótulo "PRAÇA Nº:" continua impresso.' : 'Aparece abaixo do número do alvará e dentro do quadro da razão social.';
    }

    f.addEventListener('input', (e) => {
      if (e.target.id === 'f-doc') { e.target.value = maskDoc(e.target.value); $('#aviso-doc').textContent = docAviso(e.target.value); buscaExistente(); }
      atualizaPrevia();
    });
    f.addEventListener('change', async (e) => {
      if (e.target.name === 'variante' || e.target.name === 'subtipo' || e.target.name === 'modelo') alternaVariante();
      if (e.target.id === 'f-ano') {
        const anoDigitado = Number(e.target.value);
        if (!Number.isInteger(anoDigitado) || anoDigitado < 1950 || anoDigitado > 2100) { toast('Digite um ano válido (entre 1950 e 2100).', 'erro'); return; }
        try { localStorage.setItem('areial_ano_num', e.target.value); } catch { /* ok */ }
        await buscaNumero();
      }
      atualizaPrevia();
    });

    let tBusca;
    function buscaExistente() {
      clearTimeout(tBusca);
      const dig = val('f-doc').replace(/\D/g, '');
      if (dig.length !== 11 && dig.length !== 14) { $('#aviso-existente').innerHTML = ''; return; }
      tBusca = setTimeout(async () => {
        try {
          // preenche sozinho os campos vazios com os dados do último documento deste CPF/CNPJ
          const fi = await fichaDoc(dig);
          if (fi) {
            let n = 0;
            const vazio = (id, v) => { if (v && !$('#' + id).value.trim()) { $('#' + id).value = v; n++; } };
            vazio('f-fantasia', fi.nome_fantasia);
            vazio('f-razao', fi.nome); vazio('f-end', fi.endereco); vazio('f-ie', fi.insc_estadual);
            vazio('f-ativ1', fi.atividade_principal); vazio('f-ativ2', fi.atividade_secundaria);
            if (fi.cep_bairro && val('f-cep').trim() === '58.140-000 CENTRO AREIAL – PB' && fi.cep_bairro !== val('f-cep')) { $('#f-cep').value = fi.cep_bairro; n++; }
            if (fi.data_licenciamento && val('f-lic') === info.hoje && fi.data_licenciamento <= info.hoje && !ehFesta()) { $('#f-lic').value = fi.data_licenciamento; n++; }
            if (n) { atualizaPrevia(); toast('Dados do último cadastro deste CPF/CNPJ foram preenchidos. Confira antes de emitir.', 'ok'); }
          }
          const r = await api('GET', `/api/documentos?tipo=alvara&q=${dig}&limite=10`);
          const lista = r.itens.filter((d) => d.situacao !== 'cancelado' && (d.variante === 'festa' || d.variante === 'festa2') === ehFesta());
          if (!lista.length) { $('#aviso-existente').innerHTML = ''; return; }
          const u = lista[0];
          const vig = lista.find((d) => d.situacao === 'vigente');
          $('#aviso-existente').innerHTML = `<div class="aviso-caixa ${vig ? 'amarelo' : 'verde'}">
            <b>${vig ? 'Atenção: já existe alvará vigente' : 'Este CNPJ/CPF já tem alvará'}</b> — ${esc(u.nome)}, nº ${esc(u.numero)}, validade ${dataBR(u.data_validade)} (${SITUACAO[u.situacao].toLowerCase()}).<br>
            <button type="button" class="btn sec peq" id="b-usar">Preencher com os dados do último alvará</button>
            <a class="btn cinza peq" href="#/buscar?q=${dig}">Ver histórico</a></div>`;
          $('#b-usar').onclick = async () => {
            const full = await api('GET', '/api/documentos/' + u.id);
            const d = full.dados;
            const rd = $('input[name=' + (ehV2(full.variante) ? 'subtipo' : 'variante') + '][value=' + full.variante + ']', f);
            if (rd) rd.checked = true;
            const set = (id, v) => { $('#' + id).value = v || ''; };
            set('f-razao', d.razao_social); set('f-fantasia', d.nome_fantasia); set('f-praca', d.praca_numero); set('f-barraca', d.barraca_numero); set('f-end', d.endereco);
            set('f-cep', d.cep_bairro); set('f-ie', d.insc_estadual); set('f-ativ1', d.atividade_principal);
            set('f-ativ2', d.atividade_secundaria); set('f-lic', d.data_licenciamento); set('f-obs', d.observacoes);
            alternaVariante(); atualizaPrevia(); toast('Dados preenchidos. Confira antes de emitir.', 'ok');
          };
        } catch { /* ignora */ }
      }, 300);
    }

    f.onsubmit = async (e) => {
      e.preventDefault();
      $('#erro-form').innerHTML = '';
      if (!f.reportValidity()) return;
      const c = coleta();
      const ok = await confirmar('Emitir alvará?', `Será emitido o alvará <b>nº ${esc(numeroDigitado(c))}</b> para <b>${esc(c.razao_social.toUpperCase())}</b>. O número será consumido e o documento ficará salvo no histórico.`, 'Emitir alvará');
      if (!ok) return;
      const btn = $('#b-emitir'); btn.disabled = true;
      try {
        const d = await api('POST', '/api/documentos', c);
        toast(`Alvará nº ${d.numero} emitido.`, 'ok');
        location.hash = '#/doc/' + d.id;
      } catch (err) { $('#erro-form').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; btn.disabled = false; }
    };

    autocompletar($('#f-end'), nomesRuas, 'rua');
    autocompletar($('#f-ativ1'), nomesAtiv, 'atividade');
    autocompletar($('#f-ativ2'), nomesAtiv, 'atividade');
    alternaVariante();
    atualizaPrevia();
    observaZoom($('#previa'), 12);
    if (b.cnpj_cpf) $('#aviso-doc').textContent = docAviso(b.cnpj_cpf);
  }

  /* ============================================================ certidão */
  async function viewCertidao(el, rt) {
    const info = await api('GET', '/api/proximo-numero?tipo=certidao');
    const dias = parseInt(info.config.certidao_validade_dias, 10) || 90;
    const validade = maisDias(info.hoje, dias);
    const nome0 = rt.q.nome || '';
    const doc0 = rt.q.doc ? maskDoc(rt.q.doc) : '';

    el.innerHTML = `
      <div class="titulo-pg"><div><h1>Nova certidão negativa de débitos</h1>
        <p>A data de emissão é a de hoje e a certidão vale por ${dias} dias.</p></div></div>
      <div class="duas-col">
        <form class="cartao" id="f-cert" novalidate>
          <div class="auto-info">
            <div>Nº de controle<strong>${esc(info.numero)}</strong></div>
            <div>Data de emissão<strong>${dataBR(info.hoje)}</strong></div>
            <div>Válida até<strong>${dataBR(validade)}</strong></div>
          </div>
          <div id="aviso-existente"></div>
          <div class="campo"><label class="obrig" for="c-doc">CPF / CNPJ</label>
            <input id="c-doc" type="text" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" value="${esc(doc0)}" required>
            <span class="aviso-campo" id="aviso-doc"></span></div>
          <div class="campo"><label class="obrig" for="c-nome">Nome / Razão social</label><input id="c-nome" type="text" maxlength="120" value="${esc(nome0)}" required></div>
          <div class="campo"><label for="c-trat">Tratamento no texto</label>
            <select id="c-trat"><option value="empresa">“...que a empresa NOME...”</option><option value="pessoa">“...que o(a) contribuinte NOME...”</option></select></div>
          <div id="erro-form"></div>
          <div class="acoes-form"><button class="btn" type="submit" id="b-emitir">Emitir certidão</button><a class="btn cinza" href="#/inicio">Cancelar</a></div>
        </form>
        <aside class="previa"><h2>Pré-visualização (A4)</h2><div class="folha-wrap" id="previa"><div class="zoom"></div></div></aside>
      </div>`;

    const f = $('#f-cert');
    const coleta = () => ({ tipo: 'certidao', nome: $('#c-nome').value, cnpj_cpf: $('#c-doc').value, tratamento: $('#c-trat').value });
    function atualizaPrevia() {
      const c = coleta();
      $('.zoom', $('#previa')).innerHTML = window.Doc.html({
        tipo: 'certidao', numero: info.numero, data_emissao: info.hoje, data_validade: validade,
        dados: {
          nome: c.nome.trim().toUpperCase(), cnpj_cpf: c.cnpj_cpf, tratamento: c.tratamento, validade_dias: dias,
          assinante_nome: info.config.assinante_nome, assinante_portaria: info.config.assinante_portaria, assinante_cargo: info.config.assinante_cargo,
        },
      });
    }
    let tBusca;
    function buscaExistente() {
      clearTimeout(tBusca);
      const dig = $('#c-doc').value.replace(/\D/g, '');
      if (dig.length !== 11 && dig.length !== 14) { $('#aviso-existente').innerHTML = ''; return; }
      tBusca = setTimeout(async () => {
        const fi = await fichaDoc(dig);
        if (fi && fi.nome && !$('#c-nome').value.trim()) { $('#c-nome').value = fi.nome; atualizaPrevia(); toast('Nome preenchido com o último cadastro deste CPF/CNPJ.', 'ok'); }
        try {
          const r = await api('GET', `/api/documentos?tipo=certidao&q=${dig}&limite=5`);
          const u = r.itens.find((d) => d.situacao !== 'cancelado');
          if (!u) { $('#aviso-existente').innerHTML = ''; return; }
          $('#aviso-existente').innerHTML = `<div class="aviso-caixa ${u.situacao === 'vigente' ? 'amarelo' : 'verde'}">
            Última certidão: <b>${esc(u.nome)}</b>, emitida em ${dataBR(u.data_emissao)} e válida até ${dataBR(u.data_validade)} (${SITUACAO[u.situacao].toLowerCase()}).
            <br><a class="btn cinza peq" href="#/doc/${u.id}">Abrir a certidão anterior</a></div>`;
          if (!$('#c-nome').value.trim()) { $('#c-nome').value = u.nome; atualizaPrevia(); }
        } catch { /* ignora */ }
      }, 300);
    }
    f.addEventListener('input', (e) => {
      if (e.target.id === 'c-doc') { e.target.value = maskDoc(e.target.value); $('#aviso-doc').textContent = docAviso(e.target.value); buscaExistente(); }
      atualizaPrevia();
    });
    f.addEventListener('change', atualizaPrevia);
    f.onsubmit = async (e) => {
      e.preventDefault();
      $('#erro-form').innerHTML = '';
      if (!f.reportValidity()) return;
      const c = coleta();
      const ok = await confirmar('Emitir certidão?', `Será emitida a certidão negativa para <b>${esc(c.nome.trim().toUpperCase())}</b>, CPF/CNPJ ${esc(c.cnpj_cpf)}.`, 'Emitir certidão');
      if (!ok) return;
      const btn = $('#b-emitir'); btn.disabled = true;
      try {
        const d = await api('POST', '/api/documentos', c);
        toast('Certidão emitida.', 'ok');
        location.hash = '#/doc/' + d.id;
      } catch (err) { $('#erro-form').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; btn.disabled = false; }
    };
    atualizaPrevia();
    observaZoom($('#previa'), 12);
    if (doc0) { $('#aviso-doc').textContent = docAviso(doc0); buscaExistente(); }
  }


  /* ============================================================== guia */
  async function viewGuia(el, rt) {
    const info = await api('GET', '/api/proximo-numero?tipo=guia');
    const ano = info.hoje.slice(0, 4);
    const ruas = await api('GET', '/api/ruas');
    const q = rt.q || {};
    el.innerHTML = `
      <div class="titulo-pg"><div><h1>Nova guia de sepultamento (D.A.M.)</h1>
        <p>Preencha só os dados abaixo. Cabeçalho, textos e avisos já estão fixos no documento.</p></div></div>
      <div class="duas-col">
        <form class="cartao" id="f-guia" novalidate>
          <div class="auto-info" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div>08 – Nº do documento<strong>${esc(info.numero)}</strong></div>
            <div>Data de emissão<strong>${dataBR(info.hoje)}</strong></div>
          </div>
          <h3 class="sub-form">Contribuinte (responsável pelo pagamento)</h3>
          <div class="campo"><label class="obrig" for="g-doc">03 – CPF / CNPJ</label>
            <input id="g-doc" type="text" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" value="${esc(q.doc ? maskDoc(q.doc) : '')}" required><span class="aviso-campo" id="aviso-doc"></span></div>
          <div class="campo"><label class="obrig" for="g-nome">05 – Nome / Razão social</label><input id="g-nome" type="text" maxlength="120" value="${esc(q.nome || '')}" required></div>
          <div class="campo"><label for="g-im">04 – Inscrição municipal (opcional)</label><input id="g-im" type="text" maxlength="30"></div>
          <div class="campo"><label class="obrig" for="g-end">07 – Endereço completo</label><input id="g-end" type="text" maxlength="140" required></div>
          <h3 class="sub-form">Sepultamento</h3>
          <div class="campo"><label class="obrig" for="g-fal">Nome do falecido</label><input id="g-fal" type="text" maxlength="120" required></div>
          <div class="campo"><label for="g-fcpf">CPF do falecido (opcional)</label><input id="g-fcpf" type="text" inputmode="numeric" placeholder="000.000.000-00"></div>
          <div class="campo"><label class="obrig" for="g-data">Data do sepultamento</label><input id="g-data" type="date" value="${esc(info.hoje)}" required></div>
          <h3 class="sub-form">Valores</h3>
          <div class="campo"><label class="obrig" for="g-valor">06 / 14 – Valor dos serviços (R$)</label><input id="g-valor" type="text" inputmode="decimal" value="5,00" required></div>
          <div class="linha-campos tres">
            <div class="campo"><label for="g-multa">15 – Multa</label><input id="g-multa" type="text" inputmode="decimal" placeholder="0,00"></div>
            <div class="campo"><label for="g-juros">16 – Juros</label><input id="g-juros" type="text" inputmode="decimal" placeholder="0,00"></div>
            <div class="campo"><label for="g-corr">17 – Correção</label><input id="g-corr" type="text" inputmode="decimal" placeholder="0,00"></div>
          </div>
          <span class="ajuda" style="display:block;margin:-6px 0 14px">O total (18) é somado automaticamente.</span>
          <div class="linha-campos tres">
            <div class="campo"><label class="obrig" for="g-per">09 – Período de referência</label><input id="g-per" type="text" maxlength="30" value="${esc(ano)}" required></div>
            <div class="campo"><label for="g-parc">10 – Parcela</label><input id="g-parc" type="text" maxlength="20" value="Única"></div>
            <div class="campo"><label for="g-venc">11 – Vencimento</label><input id="g-venc" type="date"></div>
          </div>
          <div class="campo"><label for="g-cod">13 – Código da receita (opcional)</label><input id="g-cod" type="text" maxlength="30"></div>
          <div id="erro-form"></div>
          <div class="acoes-form"><button class="btn" type="submit" id="b-emitir">Emitir guia</button><a class="btn cinza" href="#/inicio">Cancelar</a></div>
        </form>
        <aside class="previa"><h2>Pré-visualização (A4)</h2><div class="folha-wrap" id="previa"><div class="zoom"></div></div></aside>
      </div>`;
    const f = $('#f-guia');
    const v = (id) => $('#' + id).value;
    const coleta = () => ({
      tipo: 'guia', cnpj_cpf: v('g-doc'), nome: v('g-nome'), insc_municipal: v('g-im'), endereco: v('g-end'),
      falecido_nome: v('g-fal'), falecido_cpf: v('g-fcpf'), data_sepultamento: v('g-data'),
      valor: v('g-valor'), multa: v('g-multa'), juros: v('g-juros'), correcao: v('g-corr'),
      periodo: v('g-per'), parcela: v('g-parc'), vencimento: v('g-venc'), codigo_receita: v('g-cod'),
    });
    function atualizaPrevia() {
      const c = coleta(); const up = (s) => String(s || '').trim().toUpperCase(); const P = window.Doc.parseMoney;
      $('.zoom', $('#previa')).innerHTML = window.Doc.html({
        tipo: 'guia', numero: info.numero, data_emissao: info.hoje,
        dados: { nome: up(c.nome), cnpj_cpf: c.cnpj_cpf, insc_municipal: c.insc_municipal.trim(), endereco: up(c.endereco), periodo: c.periodo.trim(),
          parcela: c.parcela.trim(), vencimento: c.vencimento, codigo_receita: c.codigo_receita.trim(), valor: P(c.valor), multa: P(c.multa), juros: P(c.juros), correcao: P(c.correcao),
          falecido_nome: up(c.falecido_nome), falecido_cpf: c.falecido_cpf, data_sepultamento: c.data_sepultamento },
      });
    }
    autocompletar($('#g-end'), ruas.map((r) => r.nome), 'rua');
    let tGuia;
    function preencheGuia() {
      clearTimeout(tGuia);
      const dig = v('g-doc').replace(/\D/g, '');
      if (dig.length !== 11 && dig.length !== 14) return;
      tGuia = setTimeout(async () => {
        const fi = await fichaDoc(dig);
        if (!fi) return;
        let n = 0;
        const vazio = (id, x) => { if (x && !$('#' + id).value.trim()) { $('#' + id).value = x; n++; } };
        vazio('g-nome', fi.nome); vazio('g-im', fi.insc_municipal); vazio('g-end', fi.endereco);
        if (n) { atualizaPrevia(); toast('Dados do último cadastro deste CPF/CNPJ foram preenchidos. Confira antes de emitir.', 'ok'); }
      }, 300);
    }
    f.addEventListener('input', (e) => {
      if (e.target.id === 'g-doc') { e.target.value = maskDoc(e.target.value); $('#aviso-doc').textContent = docAviso(e.target.value); preencheGuia(); }
      if (e.target.id === 'g-fcpf') e.target.value = maskDoc(e.target.value);
      atualizaPrevia();
    });
    f.addEventListener('change', atualizaPrevia);
    f.onsubmit = async (e) => {
      e.preventDefault(); $('#erro-form').innerHTML = '';
      if (!f.reportValidity()) return;
      const c = coleta();
      const ok = await confirmar('Emitir guia?', `Será emitida a guia <b>nº ${esc(info.numero)}</b> para <b>${esc(c.nome.trim().toUpperCase())}</b> (sepultamento de ${esc(c.falecido_nome.trim().toUpperCase())}).`, 'Emitir guia');
      if (!ok) return;
      const btn = $('#b-emitir'); btn.disabled = true;
      try { const d = await api('POST', '/api/documentos', c); toast('Guia emitida.', 'ok'); location.hash = '#/doc/' + d.id; }
      catch (err) { $('#erro-form').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; btn.disabled = false; }
    };
    atualizaPrevia();
    observaZoom($('#previa'), 12);
    if (q.doc) preencheGuia();
  }

  /* ============================================================= pesquisa */
  async function viewBuscar(el, rt) {
    el.innerHTML = `
      <div class="titulo-pg"><div><h1>Pesquisar documentos</h1><p>Digite o nome, a razão social, o CPF/CNPJ ou o número do documento.</p></div></div>
      <div class="cartao">
        <div class="filtros">
          <input id="q" class="busca-input" type="text" placeholder="Ex.: Lucas Emanuel  ou  123.456.789-00" value="${esc(rt.q.q || '')}" autocomplete="off" autofocus>
          <select id="q-tipo" aria-label="Tipo"><option value="">Todos os documentos</option><option value="guia">Só guias</option><option value="alvara">Só alvarás</option><option value="certidao">Só certidões</option></select>
          <select id="q-sit" aria-label="Situação"><option value="">Qualquer situação</option><option value="vigente">Vigentes</option><option value="vencido">Vencidos</option><option value="cancelado">Cancelados</option></select>
        </div>
        <p class="contagem" id="contagem"></p>
        <div id="resultado"></div>
        <div style="text-align:center;margin-top:12px"><button class="btn cinza oculto" id="mais">Carregar mais</button></div>
      </div>`;
    let itens = [];
    let total = 0;
    let seq = 0;
    const LIM = 40;
    async function carrega(append) {
      const mySeq = ++seq;
      const p = new URLSearchParams({ q: $('#q').value.trim(), tipo: $('#q-tipo').value, situacao: $('#q-sit').value, limite: LIM, offset: append ? itens.length : 0 });
      try {
        const r = await api('GET', '/api/documentos?' + p);
        if (mySeq !== seq) return;
        itens = append ? itens.concat(r.itens) : r.itens;
        total = r.total;
        $('#resultado').innerHTML = tabelaDocs(itens, $('#q').value.trim() ? 'Nada encontrado para essa pesquisa.' : 'Nenhum documento emitido ainda.');
        $('#contagem').textContent = total ? `${total} documento(s) encontrado(s)` : '';
        $('#mais').classList.toggle('oculto', itens.length >= total);
      } catch (e) { if (mySeq === seq) $('#resultado').innerHTML = `<div class="msg-erro">${esc(e.message)}</div>`; }
    }
    let t;
    const agenda = () => { clearTimeout(t); t = setTimeout(() => carrega(false), 250); };
    $('#q').addEventListener('input', agenda);
    $('#q-tipo').addEventListener('change', () => carrega(false));
    $('#q-sit').addEventListener('change', () => carrega(false));
    $('#mais').onclick = () => carrega(true);
    $('#q').focus();
    await carrega(false);
  }

  /* ============================================================ documento */
  async function viewDoc(el, rt) {
    const d = await api('GET', '/api/documentos/' + encodeURIComponent(rt.arg));
    const ehAlvara = d.tipo === 'alvara';
    const acaoNova = ehAlvara
      ? (d.status === 'ativo' ? `<a class="btn sec" href="#/alvara?from=${d.id}">Renovar alvará</a>` : '')
      : d.tipo === 'guia' ? `<a class="btn sec" href="#/guia?nome=${encodeURIComponent(d.nome)}&doc=${encodeURIComponent(d.cnpj_cpf)}">Nova guia p/ este contribuinte</a>`
      : `<a class="btn sec" href="#/certidao?nome=${encodeURIComponent(d.nome)}&doc=${encodeURIComponent(d.cnpj_cpf)}">Nova certidão p/ este contribuinte</a>`;
    el.innerHTML = `
      <div class="barra-doc">
        <a class="btn cinza" href="#/buscar">← Pesquisar</a>
        <span class="espaco"></span>
        ${acaoNova}
        ${ME.perfil === 'admin' && d.status === 'ativo' ? '<button class="btn perigo" id="b-cancelar">Cancelar documento</button>' : ''}
        <button class="btn" id="b-imprimir">Imprimir / Salvar PDF</button>
      </div>
      <div class="meta-doc">
        <b>${TIPO[d.tipo]} nº ${esc(d.numero)}</b> · ${esc(d.nome)} · ${esc(d.cnpj_cpf)}<br>
        Emitido em ${dataBR(d.data_emissao)} por ${esc(d.emitido_por_nome)} ${d.tipo === 'guia' ? (d.dados.vencimento ? '· Vencimento: ' + dataBR(d.data_validade) : '') : '· Validade: ' + dataBR(d.data_validade)}
        · <span class="tag ${d.situacao}">${SITUACAO[d.situacao]}</span>
        ${d.status === 'cancelado' ? `<div class="cancel">Cancelado em ${fmtDataHora(d.cancelado_em)} — motivo: ${esc(d.cancelado_motivo)}</div>` : ''}
      </div>
      <div class="palco" id="palco"><div class="zoom">${window.Doc.html(d)}</div></div>`;
    observaZoom($('#palco'), 18);
    $('#b-imprimir').onclick = () => window.print();
    const bc = $('#b-cancelar');
    if (bc) bc.onclick = () => {
      const m = modal(`<h2>Cancelar documento</h2><p>O ${TIPO[d.tipo].toLowerCase()} nº <b>${esc(d.numero)}</b> continuará no histórico, marcado como <b>CANCELADO</b>. O número não será reaproveitado.</p>
        <form id="f-canc"><div id="erro-canc"></div><div class="campo"><label class="obrig" for="m-motivo">Motivo</label><input id="m-motivo" type="text" maxlength="200" required></div>
        <div class="acoes"><button type="button" class="btn cinza" data-n>Voltar</button><button class="btn perigo" type="submit">Cancelar documento</button></div></form>`);
      $('[data-n]', m.el).onclick = m.fechar;
      $('#f-canc', m.el).onsubmit = async (e) => {
        e.preventDefault();
        try { await api('POST', `/api/documentos/${d.id}/cancelar`, { motivo: $('#m-motivo').value }); m.fechar(); toast('Documento cancelado.', 'ok'); route(); }
        catch (err) { $('#erro-canc').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
      };
    };
  }

  /* ================================================================= admin */
  async function viewAdmin(el) {
    if (ME.perfil !== 'admin') { el.innerHTML = '<div class="msg-erro">Apenas administradores.</div>'; return; }
    el.innerHTML = `
      <div class="titulo-pg"><div><h1>Administração</h1><p>Usuários, numeração, ruas, atividades, assinante da certidão e cópia de segurança.</p></div></div>
      <div class="abas" role="tablist">
        <button data-aba="usuarios">Usuários</button><button data-aba="numeracao">Numeração</button>
        <button data-aba="ruas">Ruas</button><button data-aba="atividades">Atividades</button>
        <button data-aba="assinante">Assinante da certidão</button><button data-aba="backup">Cópia de segurança</button>
      </div><div id="aba"></div>`;
    const abas = { usuarios: abaUsuarios, numeracao: abaNumeracao, ruas: (e) => abaCadastro(e, 'ruas'), atividades: (e) => abaCadastro(e, 'atividades'), assinante: abaAssinante, backup: abaBackup };
    async function abre(nome) {
      abaAdmin = nome;
      $$('.abas button', el).forEach((b) => b.classList.toggle('ativo', b.dataset.aba === nome));
      try { await abas[nome]($('#aba')); } catch (e) { $('#aba').innerHTML = `<div class="msg-erro">${esc(e.message)}</div>`; }
    }
    $$('.abas button', el).forEach((b) => { b.onclick = () => abre(b.dataset.aba); });
    abre(abaAdmin);
  }

  async function abaUsuarios(el) {
    const us = await api('GET', '/api/usuarios');
    el.innerHTML = `<div class="cartao"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2 style="margin:0">Usuários do sistema</h2><button class="btn" id="b-novo">Novo usuário</button></div>
      <div class="tabela-wrap"><table class="lista"><thead><tr><th>Nome</th><th>Usuário (login)</th><th>Perfil</th><th>Situação</th><th></th></tr></thead><tbody>
      ${us.map((u) => `<tr><td class="nome">${esc(u.nome)}</td><td>${esc(u.usuario)}</td><td>${u.perfil === 'admin' ? 'Administrador' : 'Operador'}</td>
        <td><span class="tag ${u.ativo ? 'vigente' : 'cancelado'}">${u.ativo ? 'Ativo' : 'Inativo'}</span></td>
        <td class="acoes"><button class="btn cinza peq" data-ed="${u.id}">Editar</button></td></tr>`).join('')}
      </tbody></table></div>
      <p class="ajuda" style="color:var(--texto-2);font-size:13px;margin-bottom:0">Operadores emitem e pesquisam documentos. Administradores também gerenciam usuários, numeração e podem cancelar documentos.</p></div>`;
    $('#b-novo').onclick = () => {
      const m = modal(`<h2>Novo usuário</h2><form id="f-nu"><div id="erro-nu"></div>
        <div class="campo"><label class="obrig" for="n-nome">Nome completo</label><input id="n-nome" type="text" maxlength="80" required></div>
        <div class="campo"><label class="obrig" for="n-user">Usuário (login)</label><input id="n-user" type="text" maxlength="30" autocomplete="off" required><span class="ajuda">Sem espaços. Ex.: maria.silva</span></div>
        <div class="campo"><label class="obrig" for="n-senha">Senha provisória</label><input id="n-senha" type="text" minlength="6" autocomplete="off" required><span class="ajuda">A pessoa será obrigada a trocar no primeiro acesso.</span></div>
        <div class="campo"><label for="n-perfil">Perfil</label><select id="n-perfil"><option value="operador">Operador</option><option value="admin">Administrador</option></select></div>
        <div class="acoes"><button type="button" class="btn cinza" data-n>Cancelar</button><button class="btn" type="submit">Criar</button></div></form>`);
      $('[data-n]', m.el).onclick = m.fechar;
      $('#f-nu', m.el).onsubmit = async (e) => {
        e.preventDefault();
        try { await api('POST', '/api/usuarios', { nome: $('#n-nome').value, usuario: $('#n-user').value, senha: $('#n-senha').value, perfil: $('#n-perfil').value }); m.fechar(); toast('Usuário criado.', 'ok'); abaUsuarios(el); }
        catch (err) { $('#erro-nu').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
      };
    };
    $$('[data-ed]', el).forEach((b) => {
      b.onclick = () => {
        const u = us.find((x) => String(x.id) === b.dataset.ed);
        const m = modal(`<h2>Editar ${esc(u.usuario)}</h2><form id="f-eu"><div id="erro-eu"></div>
          <div class="campo"><label for="e-nome">Nome</label><input id="e-nome" type="text" maxlength="80" value="${esc(u.nome)}" required></div>
          <div class="campo"><label for="e-perfil">Perfil</label><select id="e-perfil"><option value="operador" ${u.perfil === 'operador' ? 'selected' : ''}>Operador</option><option value="admin" ${u.perfil === 'admin' ? 'selected' : ''}>Administrador</option></select></div>
          <div class="campo"><label for="e-ativo">Situação</label><select id="e-ativo"><option value="1" ${u.ativo ? 'selected' : ''}>Ativo</option><option value="0" ${u.ativo ? '' : 'selected'}>Inativo (não consegue entrar)</option></select></div>
          <div class="campo"><label for="e-senha">Redefinir senha (opcional)</label><input id="e-senha" type="text" minlength="6" autocomplete="off" placeholder="Deixe em branco para manter"><span class="ajuda">A pessoa precisará trocar a senha no próximo acesso.</span></div>
          <div class="acoes"><button type="button" class="btn cinza" data-n>Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>`);
        $('[data-n]', m.el).onclick = m.fechar;
        $('#f-eu', m.el).onsubmit = async (e) => {
          e.preventDefault();
          const corpo = { nome: $('#e-nome').value, perfil: $('#e-perfil').value, ativo: $('#e-ativo').value === '1' };
          if ($('#e-senha').value) corpo.senha = $('#e-senha').value;
          try { await api('PUT', '/api/usuarios/' + u.id, corpo); m.fechar(); toast('Usuário atualizado.', 'ok'); abaUsuarios(el); }
          catch (err) { $('#erro-eu').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
        };
      };
    });
  }

  let anoNum = null;
  /* ---------- cadastro de pessoas e empresas (menu "Cadastro", para os dois perfis) ---------- */
  async function viewCadastro(el) {
    el.innerHTML = `<div class="titulo-pg"><div><h1>Cadastro</h1><p>Pessoas e empresas cadastradas. Os dados são preenchidos sozinhos ao digitar o CPF/CNPJ nos documentos.</p></div></div><div id="aba-pessoas"></div>`;
    await abaPessoas($('#aba-pessoas'));
  }


  async function abaPessoas(el) {
    const lista = await api('GET', '/api/cadastro');
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    el.innerHTML = `<div class="cartao">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <h2 style="margin:0">Cadastro de pessoas e empresas (${lista.length})</h2><button class="btn" id="p-novo">Novo cadastro</button></div>
      <div class="campo"><input id="p-busca" type="search" placeholder="Buscar por nome, nome fantasia ou CPF/CNPJ" autocomplete="off"></div>
      <div id="p-lista"></div>
      <p class="ajuda" style="color:var(--texto-2);font-size:13px;margin-bottom:0">Ao digitar o CPF/CNPJ em um alvará, certidão ou guia, os dados cadastrados aqui são preenchidos automaticamente nos campos vazios.</p></div>`;

    function desenha() {
      const t = norm($('#p-busca').value.trim());
      const dig = t.replace(/\D/g, '');
      const itens = lista.filter((c) => !t || norm(c.nome).includes(t) || norm(c.nome_fantasia).includes(t) || (dig.length >= 3 && c.doc.includes(dig)));
      if (!itens.length) { $('#p-lista').innerHTML = `<div class="vazio">${lista.length ? 'Nenhum cadastro encontrado.' : 'Nenhum cadastro ainda. Clique em "Novo cadastro".'}</div>`; return; }
      $('#p-lista').innerHTML = `<div class="tabela-wrap"><table class="lista"><thead><tr><th>Nome / Razão social</th><th>CPF / CNPJ</th><th>Endereço</th><th>Telefone</th><th></th></tr></thead><tbody>
        ${itens.map((c) => `<tr><td class="nome">${esc(c.nome)}${c.nome_fantasia ? `<div class="num">${esc(c.nome_fantasia)}</div>` : ''}</td>
          <td class="num">${esc(c.cnpj_cpf)}</td><td>${esc(c.endereco)}</td><td>${esc(c.telefone)}</td>
          <td class="acoes"><button class="btn cinza peq" data-ed="${c.doc}">Editar</button> <button class="btn cinza peq" data-ex="${c.doc}">Excluir</button></td></tr>`).join('')}
        </tbody></table></div>`;
      $$('[data-ed]', el).forEach((b) => { b.onclick = () => formPessoa(lista.find((x) => x.doc === b.dataset.ed)); });
      $$('[data-ex]', el).forEach((b) => {
        b.onclick = async () => {
          const c = lista.find((x) => x.doc === b.dataset.ex);
          if (!await confirmar('Excluir cadastro?', `O cadastro de <b>${esc(c.nome)}</b> será removido. Os documentos já emitidos não são afetados.`, 'Excluir')) return;
          try { await api('DELETE', '/api/cadastro/' + c.doc); toast('Cadastro excluído.', 'ok'); abaPessoas(el); }
          catch (err) { toast(err.message, 'erro'); }
        };
      });
    }

    function formPessoa(c) {
      const novo = !c; c = c || {};
      const campo = (id, rotulo, valor, extra = '') => `<div class="campo"><label for="${id}"${extra.includes('required') ? ' class="obrig"' : ''}>${rotulo}</label><input id="${id}" type="text" maxlength="160" value="${esc(valor || '')}" ${extra}></div>`;
      const m = modal(`<h2>${novo ? 'Novo cadastro' : 'Editar cadastro'}</h2><form id="f-p"><div id="erro-p"></div>
        ${campo('p-doc', 'CPF / CNPJ', c.cnpj_cpf, `inputmode="numeric" autocomplete="off" required ${novo ? '' : 'disabled'}`)}
        ${campo('p-nome', 'Nome / Razão social', c.nome, 'required')}
        ${campo('p-fant', 'Nome fantasia', c.nome_fantasia)}
        ${campo('p-end', 'Endereço', c.endereco)}
        ${campo('p-cep', 'CEP / bairro / cidade', c.cep_bairro || (novo ? '58.140-000 CENTRO AREIAL – PB' : ''))}
        ${campo('p-ie', 'Inscrição estadual', c.insc_estadual)}
        ${campo('p-im', 'Inscrição municipal', c.insc_municipal)}
        ${campo('p-a1', 'Atividade principal', c.atividade_principal)}
        ${campo('p-a2', 'Atividade secundária', c.atividade_secundaria)}
        ${campo('p-tel', 'Telefone', c.telefone)}
        <div class="acoes"><button type="button" class="btn cinza" data-n>Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>`);
      $('.modal', m.el).style.maxWidth = '600px';
      $('[data-n]', m.el).onclick = m.fechar;
      $('#p-doc', m.el).addEventListener('input', (e) => { e.target.value = maskDoc(e.target.value); });
      $('#f-p', m.el).onsubmit = async (e) => {
        e.preventDefault();
        const g = (id) => $('#' + id, m.el).value;
        const corpo = { cnpj_cpf: g('p-doc'), nome: g('p-nome'), nome_fantasia: g('p-fant'), endereco: g('p-end'), cep_bairro: g('p-cep'),
          insc_estadual: g('p-ie'), insc_municipal: g('p-im'), atividade_principal: g('p-a1'), atividade_secundaria: g('p-a2'), telefone: g('p-tel') };
        try {
          if (novo) await api('POST', '/api/cadastro', corpo); else await api('PUT', '/api/cadastro/' + c.doc, corpo);
          m.fechar(); toast('Cadastro salvo.', 'ok'); abaPessoas(el);
        } catch (err) { $('#erro-p', m.el).innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
      };
    }

    $('#p-novo').onclick = () => formPessoa(null);
    $('#p-busca').addEventListener('input', desenha);
    desenha();
  }

  async function abaNumeracao(el) {
    const c = await api('GET', '/api/contadores' + (anoNum ? '?ano=' + anoNum : ''));
    anoNum = c.ano;
    const fmt = (n) => String(n).padStart(4, '0') + '/' + c.ano;
    el.innerHTML = `<div class="cartao" style="max-width:420px;margin-bottom:16px"><div class="campo" style="margin:0"><label for="n-ano">Ano da numeração</label>
      <input id="n-ano" type="number" min="1950" max="2100" step="1" value="${c.ano}" style="max-width:110px"></div></div>
      <div class="grade-adm">
      ${['alvara', 'festa', 'certidao', 'guia'].map((t) => `<form class="cartao" data-t="${t}">
        <h2>${{ alvara: 'Alvará', festa: 'Alvará de festa', certidao: 'Certidão', guia: 'Guia' }[t]} — próximo número</h2>
        <div class="auto-info" style="grid-template-columns:1fr"><div>Próximo número a ser emitido em ${c.ano}<strong>${fmt(c[t])}</strong></div></div>
        <div class="campo"><label for="n-${t}">Alterar o próximo número para</label><input id="n-${t}" type="number" min="0" max="999999" value="${c[t]}" required>
          <span class="ajuda">Para começar do zero, digite 0 (fica ${fmt(0)}). Se o último emitido fora do sistema foi o ${fmt(350)}, digite 351. Depois que há documentos no ano, só é possível aumentar.</span></div>
        <button class="btn" type="submit">Salvar</button></form>`).join('')}
      </div><p style="color:var(--texto-2);font-size:13.5px">Cada ano tem a sua sequência (formato NNNN/AAAA). Documentos cancelados mantêm o número.</p>`;
    $('#n-ano').onchange = (e) => {
      const a = Number(e.target.value);
      if (!Number.isInteger(a) || a < 1950 || a > 2100) { toast('Digite um ano válido (entre 1950 e 2100).', 'erro'); e.target.value = c.ano; return; }
      anoNum = a; abaNumeracao(el);
    };
    $$('form', el).forEach((f) => {
      f.onsubmit = async (e) => {
        e.preventDefault();
        const t = f.dataset.t;
        try { await api('PUT', '/api/contadores', { tipo: t, ano: c.ano, proximo: $('#n-' + t).value }); toast('Numeração atualizada.', 'ok'); abaNumeracao(el); }
        catch (err) { toast(err.message, 'erro'); }
      };
    });
  }

  async function abaAssinante(el) {
    const c = await api('GET', '/api/config');
    el.innerHTML = `<form class="cartao" id="f-cfg" style="max-width:640px"><h2>Assinante e validade da certidão negativa</h2>
      <div class="campo"><label for="a-nome">Nome</label><input id="a-nome" type="text" maxlength="80" value="${esc(c.assinante_nome)}" required></div>
      <div class="linha-campos"><div class="campo"><label for="a-port">Portaria</label><input id="a-port" type="text" maxlength="40" value="${esc(c.assinante_portaria)}" required><span class="ajuda">Impresso como “PORTÁRIA: …”</span></div>
      <div class="campo"><label for="a-dias">Validade (dias)</label><input id="a-dias" type="number" min="1" max="3650" value="${esc(c.certidao_validade_dias)}" required></div></div>
      <div class="campo"><label for="a-cargo">Cargo</label><input id="a-cargo" type="text" maxlength="80" value="${esc(c.assinante_cargo)}" required></div>
      <p class="ajuda" style="color:var(--texto-2);font-size:13px">A alteração vale para as próximas certidões. As já emitidas mantêm o assinante da época.</p>
      <button class="btn" type="submit">Salvar</button></form>`;
    $('#f-cfg').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('PUT', '/api/config', { assinante_nome: $('#a-nome').value, assinante_portaria: $('#a-port').value, assinante_cargo: $('#a-cargo').value, certidao_validade_dias: $('#a-dias').value }); toast('Configurações salvas.', 'ok'); }
      catch (err) { toast(err.message, 'erro'); }
    };
  }

  async function abaCadastro(el, tipo) {
    const R = tipo === 'ruas'
      ? { plural: 'ruas', titulo: 'Ruas', ph: 'RUA SÃO JOSÉ\nRUA DO COMÉRCIO\nAVENIDA PRINCIPAL', uso: 'Aparecem como sugestão no campo Endereço do alvará.' }
      : { plural: 'atividades', titulo: 'Atividades', ph: 'COMÉRCIO VAREJISTA DE LANCHES\nSERVIÇOS DE BARBEARIA\nFARMÁCIA', uso: 'Aparecem como sugestão nos campos Atividade principal e secundária do alvará.' };
    const lista = await api('GET', '/api/' + tipo);
    el.innerHTML = `<div class="grade-adm">
      <form class="cartao" id="f-cad"><h2>Cadastrar ${R.plural}</h2>
        <div class="campo"><label for="cad-nomes">Um por linha</label>
          <textarea id="cad-nomes" rows="8" placeholder="${esc(R.ph)}"></textarea>
          <span class="ajuda">${R.uso} Pode colar uma lista inteira. Repetidos são ignorados.</span></div>
        <div id="erro-cad"></div><button class="btn" type="submit">Adicionar</button></form>
      <div class="cartao"><h2>${lista.length} ${R.plural} cadastrada(s)</h2>
        <div class="campo"><input id="cad-filtro" type="text" placeholder="Filtrar a lista…" autocomplete="off"></div>
        <div id="cad-lista" style="max-height:60vh;overflow:auto"></div></div></div>`;
    const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    function desenha() {
      const f = norm($('#cad-filtro').value).trim();
      const itens = lista.filter((x) => !f || norm(x.nome).includes(f));
      $('#cad-lista').innerHTML = itens.length
        ? `<table class="lista"><tbody>${itens.slice(0, 300).map((x) => `<tr><td class="nome">${esc(x.nome)}</td>
            <td class="acoes"><button class="btn cinza peq" data-ed="${x.id}">Editar</button> <button class="btn perigo peq" data-ex="${x.id}">Excluir</button></td></tr>`).join('')}</tbody></table>${itens.length > 300 ? '<p class="contagem">Mostrando 300. Use o filtro para achar os demais.</p>' : ''}`
        : `<div class="vazio">${lista.length ? 'Nada encontrado.' : 'Nenhuma cadastrada ainda.'}</div>`;
    }
    desenha();
    $('#cad-filtro').addEventListener('input', desenha);
    $('#f-cad').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await api('POST', '/api/' + tipo, { nomes: $('#cad-nomes').value });
        toast(`${r.novos} adicionada(s)${r.repetidos ? `, ${r.repetidos} já existia(m)` : ''}.`, 'ok');
        abaCadastro(el, tipo);
      } catch (err) { $('#erro-cad').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
    };
    $('#cad-lista').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-ed]'); const ex = e.target.closest('[data-ex]');
      if (ed) {
        const x = lista.find((i) => String(i.id) === ed.dataset.ed);
        const m = modal(`<h2>Editar</h2><form id="f-ce"><div id="erro-ce"></div>
          <div class="campo"><input id="ce-nome" type="text" maxlength="120" value="${esc(x.nome)}" required></div>
          <div class="acoes"><button type="button" class="btn cinza" data-n>Cancelar</button><button class="btn" type="submit">Salvar</button></div></form>`);
        $('[data-n]', m.el).onclick = m.fechar;
        $('#f-ce', m.el).onsubmit = async (ev) => {
          ev.preventDefault();
          try { await api('PUT', `/api/${tipo}/${x.id}`, { nome: $('#ce-nome').value }); m.fechar(); toast('Salvo.', 'ok'); abaCadastro(el, tipo); }
          catch (err) { $('#erro-ce').innerHTML = `<div class="msg-erro">${esc(err.message)}</div>`; }
        };
      } else if (ex) {
        const x = lista.find((i) => String(i.id) === ex.dataset.ex);
        if (!(await confirmar('Excluir?', `Excluir <b>${esc(x.nome)}</b> da lista? Os alvarás já emitidos não mudam.`, 'Excluir'))) return;
        try { await api('DELETE', `/api/${tipo}/${x.id}`); toast('Excluído.', 'ok'); abaCadastro(el, tipo); } catch (err) { toast(err.message, 'erro'); }
      }
    });
  }

  async function abaBackup(el) {
    el.innerHTML = `<div class="cartao" style="max-width:680px"><h2>Cópia de segurança</h2>
      <div class="aviso-caixa amarelo"><b>Importante:</b> os dados ficam salvos no <b>Firebase (nuvem)</b> e podem ser acessados de qualquer computador. Mesmo assim, baixe uma cópia de vez em quando e guarde em local seguro.</div>
      <p><button class="btn" id="b-baixar">Baixar cópia de segurança (.json)</button></p>
      <hr style="border:none;border-top:1px solid var(--linha);margin:18px 0">
      <h2>Restaurar uma cópia</h2>
      <p style="color:var(--texto-2);font-size:14px">Substitui TODOS os dados atuais (na nuvem) pelos do arquivo escolhido. Use para importar uma cópia antiga, como a feita antes de migrar para o Firebase.</p>
      <input type="file" id="f-restaurar" accept=".json,application/json"></div>`;
    $('#b-baixar').onclick = () => {
      try {
        const blob = new Blob([window.LocalAPI.exportar()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `backup-areial-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (e) { toast(e.message, 'erro'); }
    };
    $('#f-restaurar').onchange = async (e) => {
      const arq = e.target.files[0];
      if (!arq) return;
      if (!(await confirmar('Restaurar cópia?', 'Todos os dados atuais serão <b>substituídos</b> pelos do arquivo. Você precisará entrar novamente.', 'Restaurar'))) { e.target.value = ''; return; }
      try { await window.LocalAPI.importar(await arq.text()); ME = null; toast('Cópia restaurada com sucesso.', 'ok'); location.hash = '#/'; route(); }
      catch (err) { toast(err.message, 'erro'); e.target.value = ''; }
    };
  }

  /* ============================================================== início */
  route();
})();
