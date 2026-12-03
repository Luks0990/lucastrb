# Sistema de Alvará e Certidão — Prefeitura de Areial (HTML + CSS + JS)

Sem Node, sem instalar nada. É só abrir o `index.html`.

## Como usar
- **Direto:** dê dois cliques em `index.html` (abre no Chrome/Edge).
- **No VS Code:** Abrir Pasta → esta pasta → botão direito em `index.html` → *Open with Live Server* (extensão "Live Server").
- Acessos iniciais: `Lucas Emanuel` / `tributos10` (administrador) e `João Filho` / `tributos10` (operador). Selecione o usuário no painel de entrada e informe a senha.

## ATENÇÃO — onde ficam os dados
Os alvarás e certidões ficam salvos **no navegador deste computador** (localStorage). Isso significa:
- Se limpar os dados de navegação, ou trocar de navegador/computador, os dados não aparecem.
- Abrir pelo `index.html` direto e pelo Live Server contam como "lugares" diferentes: use sempre o mesmo.
- **Baixe uma cópia com frequência:** Administração → Cópia de segurança (arquivo .json). Para levar para outro computador, use "Restaurar".
- O login protege contra uso casual, mas como tudo roda no navegador, não é segurança de verdade. Para vários computadores usando os mesmos dados e login seguro, use a versão com servidor.

## Arquivos
```
index.html      página única
css/style.css   visual do sistema      css/doc.css  layout A4 do alvará e da certidão
js/doc.js       modelos dos documentos js/db.js     "banco de dados" (localStorage)
js/app.js       telas e lógica         img/         brasão e logos
```
Para ajustar o texto/layout dos documentos: `js/doc.js` (textos) e `css/doc.css` (posições em mm).

## Ruas e atividades
Em Administração → Ruas / Atividades, cadastre uma por linha (pode colar uma lista). No alvará, ao digitar o endereço ou a atividade, aparecem as que combinam.

## Guia de sepultamento (D.A.M.)
Menu **Nova guia**. Cabeçalho, logo, rótulos, "TAXA DE SEPULTAMENTO" e avisos são fixos; só se preenchem: contribuinte (CPF/CNPJ, nome, inscrição municipal, endereço),
falecido (nome, CPF, data do sepultamento), valores (serviços, multa, juros, correção; o total é somado sozinho), período, parcela e vencimento.
Numeração automática por ano (impressa no campo 08 – Nº do Documento, ex.: 0001/2026), salva no histórico e pesquisável como os demais documentos.
