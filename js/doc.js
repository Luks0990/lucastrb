/* Geração do HTML dos documentos (alvará e certidão). Compartilhado entre o formulário (pré-visualização) e a tela de impressão. */
(function () {
  'use strict';

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

  function dataBR(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '00/00/0000';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  function dataExtenso(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '00 de MÊS de 0000';
    const [y, m, d] = iso.split('-').map(Number);
    return `${String(d).padStart(2, '0')} de ${MESES[m - 1]} de ${y}`;
  }

  /** doc: { numero, variante, dados, data_emissao, data_validade, status } */
  function alvaraHTML(doc) {
    const d = doc.dados || {};
    const praca = doc.variante === 'praca';
    const festa = doc.variante === 'festa';
    const linha2 = praca
      ? `<b>PRAÇA – Nº:</b> ${esc(d.praca_numero)}`
      : festa ? `<b>BARRACA – Nº:</b> ${esc(d.barraca_numero)}` : `<b>NOME FANTASIA:</b> ${esc(d.nome_fantasia)}`;
    const im = 'Nº ' + esc(doc.numero || '0000/0000');
    const ie = d.insc_estadual ? esc(d.insc_estadual) : '—';
    const sec = d.atividade_secundaria ? esc(d.atividade_secundaria) : '';
    return `
<div class="doc-page alvara">
  <div class="pg-border"></div>
  <img class="marca" src="img/marca-dagua.png" alt="">
  <img class="al-brasao" src="img/brasao-alvara.png" alt="Brasão de Areial">
  <div class="al-header">Estado da Paraíba<br>Prefeitura Municipal de Areial<br>Secretaria Municipal de Finanças</div>
  <h1 class="al-titulo">ALVARÁ DE LICENÇA DE LOCALIZAÇÃO<br>E FUNCIONAMENTO</h1>
  <div class="al-numero">Nº ${esc(doc.numero || '0000/0000')}</div>
  ${praca ? `<div class="al-praca"><span>PRAÇA - Nº ${esc(d.praca_numero || '0')}</span></div>` : festa ? `<div class="al-praca"><span>BARRACA - Nº ${esc(d.barraca_numero || '0')}</span></div>` : ''}

  <div class="al-corpo">
    <div class="box b-razao"><b>RAZÃO SOCIAL:</b> ${esc(d.razao_social)}<br>${linha2}</div>
    <div class="box b-end"><b>ENDEREÇO:</b> ${esc(d.endereco)}<br><b>CEP:</b> ${esc(d.cep_bairro || '58.140-000 CENTRO AREIAL – PB')}</div>
    <div class="grp g1">
      <div class="box cnpj"><b>CNPJ/CPF<br>${esc(d.cnpj_cpf || '000.000.000-00')}</b></div>
      <div class="box im"><b>INSCRIÇÃO MUNICIPAL<br>${im}</b></div>
      <div class="box ie"><b>INSCRIÇÃO ESTADUAL<br>${ie}</b></div>
    </div>
    <div class="box b-ativ"><b>ATIVIDADE PRINCIPAL:</b> ${esc(d.atividade_principal)}<br><b>ATIVIDADE SECUNDÁRIA:</b> ${sec}</div>
    <div class="grp g2">
      <div class="box lic"><b>DATA DO LICENCIAMENTO<br><span class="v-lic">${dataBR(d.data_licenciamento)}</span></b></div>
      <div class="box ren"><b>DATA DA RENOVAÇÃO<br><span class="v-ren">${dataBR(doc.data_emissao)}</span></b></div>
      <div class="box val"><b>DATA DE VALIDADE<br><span class="v-val">${dataBR(doc.data_validade)}</span></b></div>
    </div>
    <div class="box b-obs">${esc(d.observacoes)}</div>
    <div class="box notice n1">Este alvará deve ser colocado em local visível, podendo ser cassado quando ocorrer infração da legislação Municipal, apurada pela fiscalização do município, e não dispensada o cumprimento do disposto, nas demais legislações em vigor, referente ao licenciamento.</div>
    <div class="box notice n2"><span class="ind"></span>É obrigatório informar a Prefeitura Municipal toda e qualquer alteração contratual, inclusive encerramento de atividades ou mudança para outro município, objetivando baixa da inscrição no cadastro do município, sob pena das sanções previstas na legislação tributária.</div>
  </div>

  <div class="al-assin">
    <div><div class="linha"></div>SECRETÁRIO (A): MUNICIPAL DE FINANÇAS</div>
    <div><div class="linha"></div>FUNCIONÁRIO (A): EMITENTE</div>
  </div>
  ${doc.status === 'cancelado' ? '<div class="doc-cancelado">CANCELADO</div>' : ''}
</div>`;
  }


  /** Modelo 2027+ (PROTOTIPO_002): variante 'funcionamento' | 'veiculo' */
  const CARRO = '<svg class="v2-car" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="62" r="8" fill="#FFFFFF"/><circle cx="72" cy="62" r="8" fill="#FFFFFF"/><path d="M39 42 39 30 52.7 30C53.8 30 54.8 30.4 55.5 31.2L66.3 42 39 42ZM35 42 9.7 42 20.5 31.2C21.3 30.4 22.3 30 23.3 30L35 30 35 42ZM82 42 73.7 42C72.6 42 71.6 41.6 70.9 40.8L58.3 28.3C56.8 26.8 54.8 26 52.6 26L23.3 26C21.2 26 19.1 26.8 17.6 28.3L5.2 40.8C4.4 41.6 4 42.6 4 43.7L4 54C4 58.4 7.6 62 12 62L13 62C13 55.9 17.9 51 24 51 30.1 51 35 55.9 35 62L61 62C61 55.9 65.9 51 72 51 78.1 51 83 55.9 83 62L88 62C90.2 62 92 60.2 92 58L92 52C92 46.5 87.5 42 82 42Z" fill="#FFFFFF"/></svg>';
  function alvaraV2HTML(doc) {
    const d = doc.dados || {};
    const veic = doc.variante === 'veiculo';
    const festa = doc.variante === 'festa2';
    const num = esc(doc.numero || '0000/0000');
    const ie = d.insc_estadual ? esc(d.insc_estadual) : '—';
    return `
<div class="doc-page alvara2 ${veic ? 'veic' : 'func'}">
  <div class="a2-borda"></div>
  <img class="a2-brasao" src="img/brasao-v2.png" alt="Brasão de Areial">
  <div class="a2-pref">PREFEITURA MUNICIPAL DE AREIAL - PB</div>
  <div class="a2-sec">SECRETARIA MUNICIPAL DE FINANÇAS</div>
  <div class="a2-tit">ALVARÁ DE LICENÇA DE LOCALIZAÇÃO<br>E FUNCIONAMENTO</div>
  <div class="a2-barra"></div><div class="a2-barra2"></div>
  <div class="a2-badge">${veic ? CARRO : ''}Nº ${num}</div>
  <div class="a2-id"><b>RAZÃO SOCIAL:</b> ${esc(d.razao_social)}<br>${veic ? `<b>PRAÇA Nº:</b> ${esc(d.praca_numero)}` : festa ? `<b>BARRACA Nº:</b> ${esc(d.barraca_numero)}` : `<b>NOME FANTASIA:</b> ${esc(d.nome_fantasia)}`}</div>
  <div class="a2-end"><b>ENDEREÇO:</b> ${esc(d.endereco)}<br><b>CEP:</b> ${esc(d.cep_bairro || '58.140-000; BAIRRO – CENTRO; AREIAL - PB')}</div>
  <div class="a2-tab t1">
    <div><b>CPF - CNPJ<br>${esc(d.cnpj_cpf || '000.000.000-00')}</b></div>
    <div><b>INSCRIÇÃO MUNICIPAL<br>Nº ${num}</b></div>
    <div><b>INSCRIÇÃO ESTADUAL<br>${ie}</b></div>
  </div>
  <div class="a2-ativ p"><b>ATIVIDADE PRINCIPAL:</b> ${esc(d.atividade_principal)}</div>
  <div class="a2-ativ s"><b>ATIVIDADE SECUNDARIA:</b> ${esc(d.atividade_secundaria)}</div>
  <div class="a2-tab t2">
    <div><b>DATA DO LICENCIAMENTO<br><span class="v-lic">${dataBR(d.data_licenciamento)}</span></b></div>
    <div><b>DATA DE RENOVAÇÃO<br><span class="v-ren">${dataBR(doc.data_emissao)}</span></b></div>
    <div><b>DATA DE VALIDADE<br><span class="v-val">${dataBR(doc.data_validade)}</span></b></div>
  </div>
  <div class="a2-box a2-obs">${esc(d.observacoes)}</div>
  <div class="a2-box a2-n1">Este alvará deve ser colocado em local visível, podendo ser cassado quando ocorrer infração da legislação Municipal, apurada pela fiscalização do município, e não dispensada o cumprimento do disposto, nas demais legislações em vigor, referente ao licenciamento.</div>
  <div class="a2-box a2-n2">É obrigatório informar a Prefeitura Municipal toda e qualquer alteração contratual, inclusive encerramento de atividades ou mudança para outro município, objetivando baixa da inscrição no cadastro do município, sob pena das sanções previstas na legislação tributária.</div>
  <div class="a2-ass l"><i></i>SECRETARIO (A): MUNCICIPAL DE FINANÇAS</div>
  <div class="a2-ass r"><i></i>FUNCIONARIO (A): EMITENTE</div>
  ${doc.status === 'cancelado' ? '<div class="doc-cancelado">CANCELADO</div>' : ''}
</div>`;
  }


  /* ---------- Guia de sepultamento (D.A.M.) ---------- */
  function parseMoney(v) {
    let s = String(v ?? '').trim().replace(/[^\d.,]/g, '');
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    const n = Math.round(parseFloat(s) * 100);
    return Number.isFinite(n) ? n : 0;
  }
  const money = (c) => (Number(c || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const moneyOpt = (c) => (c ? money(c) : '');

  /** dados: nome, cnpj_cpf, insc_municipal, endereco, periodo, parcela, vencimento, codigo_receita, valor, multa, juros, correcao (centavos),
   *  falecido_nome, falecido_cpf, data_sepultamento */
  function guiaHTML(doc) {
    const d = doc.dados || {};
    const total = (d.valor || 0) + (d.multa || 0) + (d.juros || 0) + (d.correcao || 0);
    const venc = d.vencimento ? dataBR(d.vencimento) : '';
    const sep = d.data_sepultamento ? dataBR(d.data_sepultamento) : '';
    const rs = (c) => 'R$ ' + money(c);
    const opc = (c) => (c ? rs(c) : '----');
    return `
<div class="doc-page guia">
  <div class="g-tab">
    <div class="g c-logo"><img src="img/logo-guia.png" alt="Prefeitura de Areial"></div>
    <div class="g c-cab"><span>ESTADO DA PARAÍBA</span><b>PREFEITURA MUNICIPAL DE AREIAL</b><span>Rua São José, nº 472 – Centro – Areial/PB<br>Fone: (083) 368.1020</span><b class="dam">D.A.M. – Documento de<br>Arrecadação Municipal</b></div>
    <div class="g c-carimbo"><small>01 – Carimbo Padronizado</small></div>
    <div class="g c-res"><small>02 – Reservado</small></div>
    <div class="g c-doc"><small>03 – Número do CNPJ ou CPF</small><p>${esc(d.cnpj_cpf)}</p></div>
    <div class="g c-im"><small>04 – Inscrição Municipal nº</small><p>${esc(d.insc_municipal)}</p></div>
    <div class="g c-nome"><small>05 – Nome / Razão Social do Contribuinte</small><p>${esc(d.nome)}</p></div>
    <div class="g c-ender"><small>07 – Endereço Completo</small><p>${esc(d.endereco)}</p></div>
    <div class="g c-serv"><small>06 – Valor dos Serviços</small><p>${rs(d.valor)}</p></div>
    <div class="g c-ndoc"><small>08 – Nº do Documento</small><p>${esc(doc.numero || '')}</p></div>
    <div class="g c-per"><small>09 – Período de Referência</small><p>${esc(d.periodo)}</p></div>
    <div class="g c-parc"><small>10 – Parcela</small><p>${esc(d.parcela)}</p></div>
    <div class="g c-venc"><small>11 – Data de Vencimento</small><p>${venc}</p></div>
    <div class="g c-espec"><small>12 – Especificação da Receita</small><p>TAXA DE SEPULTAMENTO</p></div>
    <div class="g c-cod"><small>13 – Código da Receita</small><p>${esc(d.codigo_receita)}</p></div>
    <div class="g c-info"><small>19 – Informações Complementares</small>
      <p>SEPULTAMENTO REALIZADO NO DIA ${sep}</p>
      <p>Falecido(a): ${esc(d.falecido_nome)}${d.falecido_cpf ? ` – CPF ${esc(d.falecido_cpf)}` : ''}</p></div>
    <div class="g r r1"><small>14 – Valor Principal</small><p>${rs(d.valor)}</p></div>
    <div class="g r r2"><small>15 – Multa</small><p>${opc(d.multa)}</p></div>
    <div class="g r r3"><small>16 – Juros</small><p>${opc(d.juros)}</p></div>
    <div class="g r r4"><small>17 – Correção Monetária</small><p>${opc(d.correcao)}</p></div>
    <div class="g r r5"><small>18 – Total a Pagar</small><p>${rs(total)}</p></div>
    <div class="g c-aut"><span>Autenticação</span></div>
    <div class="g c-aten"><b>ATENÇÃO</b><span>O formulário somente será aceito se preenchido à máquina ou em letra de forma.</span><b>DESTINO DAS VIAS:</b><span>1ª Via – Processamento &nbsp;|&nbsp; 2ª Via – Controle &nbsp;|&nbsp; 3ª Via – Contribuinte</span></div>
  </div>
  ${doc.status === 'cancelado' ? '<div class="doc-cancelado">CANCELADO</div>' : ''}
</div>`;
  }

  function certidaoHTML(doc) {
    const d = doc.dados || {};
    const quem = d.tratamento === 'pessoa' ? 'o(a) contribuinte' : 'a empresa';
    const dias = d.validade_dias || 90;
    return `
<div class="doc-page certidao">
  <img class="c-brasao" src="img/brasao-certidao.png" alt="Brasão de Areial">
  <div class="c-prefeitura">Prefeitura Municipal de Areial</div>
  <div class="c-setor">SECRETARIA DE FINANÇAS<br><b>SETOR DE TRIBUTAÇÃO E ARRECADAÇÃO</b><br>Rua São José, 472 – Centro – Fone: (083) 3368-1020<br>CEP: 58.140-000 – Areial-PB.</div>
  <h1 class="c-titulo">CERTIDÃO NEGATIVA DE DÉBITOS</h1>
  <div class="c-corpo"><p class="ind">Certifico para os devidos fins de fazer prova junto a quem possa interessar que revendo os arquivos desta entidade, que ${quem} <b>${esc(d.nome)}, CPF/CNPJ: ${esc(d.cnpj_cpf)}</b> se encontra quites com os cofres do erário público deste município<b>.</b></p></div>
  <div class="c-fe">Para qual dou a presente certidão que é verdade e dou fé.</div>
  <div class="c-data">Areial – PB, ${dataExtenso(doc.data_emissao)}.</div>
  <div class="c-assin"><div class="linha"></div>${esc(d.assinante_nome)}<br>PORTÁRIA: ${esc(d.assinante_portaria)}<br>${esc(d.assinante_cargo)}</div>
  <div class="c-valido">VALIDO POR ${esc(dias)} DIAS</div>
  ${doc.status === 'cancelado' ? '<div class="doc-cancelado">CANCELADO</div>' : ''}
</div>`;
  }

  window.Doc = {
    esc, dataBR, dataExtenso, parseMoney, money,
    html: (doc) => (doc.tipo === 'certidao' ? certidaoHTML(doc) : doc.tipo === 'guia' ? guiaHTML(doc) : (doc.variante === 'funcionamento' || doc.variante === 'veiculo' || doc.variante === 'festa2') ? alvaraV2HTML(doc) : alvaraHTML(doc)),
  };
})();
