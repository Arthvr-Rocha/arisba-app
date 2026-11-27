# 05: Comprovante de Devolução na Carteira (via do Produtor)

**What to build:** depois do Check-in, o Comprovante de Devolução aparece sozinho na Carteira de Comprovantes do Produtor, com selo distinto do Comprovante Anexado. Mostra data, local, Número do Comprovante, volumes por Grupo de Recebimento, quem recebeu, Portador, Observações, tempo de guarda (1 ano) e, se houver laváveis contaminadas, o aviso "As embalagens laváveis que estiverem contaminadas ficarão à disposição dos órgãos fiscalizadores". Abre sem internet; cancelado aparece como cancelado; some do aparelho ao sair da conta. Spec: `../spec.md` (Carteira); D-3, D-4.

**Blocked by:** 03 (Check-in por Grupos de Recebimento emite o Comprovante)

**Status:** ready-for-agent

- [ ] Sincroniza os Comprovantes de Devolução do Produtor para o IndexedDB, como os Anexados.
- [ ] Carteira lista os dois tipos com selo; leitura offline não quebra com `navigator.onLine === false`.
- [ ] Situação cancelado visível; aviso dos órgãos fiscalizadores só com laváveis contaminadas; sem citar a ADAB (D-11).
- [ ] Limpeza no logout.
- [ ] Botão **"Salvar em PDF / Imprimir"** no Comprovante de Devolução: página de impressão no formato do Talão (`@media print`, `window.print()`), sem biblioteca nova; funciona sem internet com os dados já no aparelho. Decisão do usuário em 27/11/2026.
- [ ] Testes: serviço da Carteira com repositório falso (lista, offline, cancelado, logout).
- [ ] typecheck, lint e test passando.
