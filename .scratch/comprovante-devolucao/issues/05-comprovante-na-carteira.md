# 05: Comprovante de Devolução na Carteira (via do Produtor)

**What to build:** depois do Check-in, o Comprovante de Devolução aparece sozinho na Carteira de Comprovantes do Produtor, com selo distinto do Comprovante Anexado. Mostra data, local, Número do Comprovante, volumes por Grupo de Recebimento, quem recebeu, Portador, Observações, tempo de guarda (1 ano) e, se houver laváveis contaminadas, o aviso "As embalagens laváveis que estiverem contaminadas ficarão à disposição dos órgãos fiscalizadores". Abre sem internet; cancelado aparece como cancelado; some do aparelho ao sair da conta. Spec: `../spec.md` (Carteira); D-3, D-4.

**Blocked by:** 03 (Check-in por Grupos de Recebimento emite o Comprovante)

**Status:** done (27/11/2026)

- [x] Sincroniza os Comprovantes de Devolução do Produtor para o IndexedDB, como os Anexados.
- [x] Carteira lista os dois tipos com selo; leitura offline não quebra com `navigator.onLine === false`.
- [x] Situação cancelado visível; aviso dos órgãos fiscalizadores só com laváveis contaminadas; sem citar a ADAB (D-11).
- [x] Limpeza no logout.
- [x] Botão **"Salvar em PDF / Imprimir"** no Comprovante de Devolução: página de impressão no formato do Talão (`@media print`, `window.print()`), sem biblioteca nova; funciona sem internet com os dados já no aparelho. Decisão do usuário em 27/11/2026.
- [x] Testes: serviço da Carteira com repositório falso (lista, offline, cancelado, logout).
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — Implementado; o usuário mandou seguir para os próximos tickets.**
- IndexedDB `v5`: store `return_receipts` (entra em `OFFLINE_STORES`, limpa no logout). O serviço da Carteira sincroniza Anexados e Comprovantes de Devolução; cada lista só é trocada se a leitura deu certo (sem rede, mantém o aparelho).
- Carteira: lista única por data, com selo **"Emitido pela ARISBA"** (válido/CANCELADO) ou **"Anexado por você"**; o emitido mostra número, data/hora, local, linhas por grupo com totais (un + kg), quem recebeu, Portador, Observações, aviso das contaminadas (texto do Talão, sem ADAB) e guarda de 1 ano.
- **"Abrir comprovante / Salvar em PDF"**: documento em tela cheia no formato do Talão; "Salvar em PDF / Imprimir" usa a impressão do navegador (`@media print` em A4, título da janela vira o nome do PDF), sem biblioteca e sem internet. Cancelado imprime com CANCELADO em destaque.
- Sem migration nova (a tabela e o RLS de leitura do Produtor vieram no ticket 03).
