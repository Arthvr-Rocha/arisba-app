# 03: Check-in por Grupos de Recebimento emite o Comprovante

**What to build:** no `/admin`, o Operador ARISBA abre o Check-in de um Agendamento, vê a previsão do Produtor, adiciona só as linhas que chegaram (Grupo de Recebimento, material, volume, quantidade ou kg), informa o Portador quando não é o Produtor e escreve Observações. Ao confirmar, o servidor emite o Comprovante de Devolução com Número do Comprovante e Código de Verificação, e o Operador vê o número na hora. Se outro aparelho já fez o Check-in, aparece "já teve Check-in por <nome> às <hora>" e nada é gravado. A previsão do Agendamento não é mais sobrescrita. A lista de Agendamentos mostra o Número. Spec: `../spec.md` (Grupos de Recebimento, Emissão); ADR 0001; D-12, D-15.

**Blocked by:** 01 (Papel Operador ARISBA)

**Status:** ready-for-agent

- [ ] Módulo de domínio dos Grupos de Recebimento (materiais, volumes 0,3–50 L, unidades inteiras, kg com até 2 casas e vírgula, sem combinação duplicada, ao menos uma linha) + totais por grupo.
- [ ] Laváveis contaminadas sem volume até a gerente confirmar (ponto em aberto da spec).
- [ ] Tabela de Comprovantes de Devolução com RLS: Produtor lê os próprios, staff lê todos, ninguém insere/altera direto.
- [ ] RPC de Check-in (só staff, atômica): confere Agendamento agendado, grava Comprovante (local copiado, linhas, Portador, Observações, quem recebeu), marca o Agendamento; conflito devolve quem e quando.
- [ ] Número `ARISBA-AAAA-NNNNNN` por sequência anual sem repetição; Código de Verificação aleatório (≥128 bits), sem relação com o número.
- [ ] Diálogo de Check-in rápido no tablet, celular e notebook (alvos ≥ 48px); Portador recolhido por padrão; mensagem clara sem internet.
- [ ] Testes: domínio, serviço do admin (emite, conflito, sem internet, não sobrescreve previsão), leitura estática da migration.
- [ ] Passo manual no handoff: dois Check-ins simultâneos geram um só Comprovante.
- [ ] typecheck, lint e test passando.
