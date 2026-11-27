# 03: Check-in por Grupos de Recebimento emite o Comprovante

**What to build:** no `/admin`, o Operador ARISBA abre o Check-in de um Agendamento, vê a previsão do Produtor, adiciona só as linhas que chegaram (Grupo de Recebimento, material, volume, quantidade ou kg), informa o Portador quando não é o Produtor e escreve Observações. Ao confirmar, o servidor emite o Comprovante de Devolução com Número do Comprovante e Código de Verificação, e o Operador vê o número na hora. Se outro aparelho já fez o Check-in, aparece "já teve Check-in por <nome> às <hora>" e nada é gravado. A previsão do Agendamento não é mais sobrescrita. A lista de Agendamentos mostra o Número. Spec: `../spec.md` (Grupos de Recebimento, Emissão); ADR 0001; D-12, D-15.

**Blocked by:** 01 (Papel Operador ARISBA)

**Status:** done (ACCEPT em 27/11/2026)

- [x] Módulo de domínio dos Grupos de Recebimento (materiais, volumes 0,3–50 L, unidades inteiras, kg com até 2 casas e vírgula, sem combinação duplicada, ao menos uma linha) + totais por grupo.
- [x] Laváveis contaminadas sem volume até a gerente confirmar (ponto em aberto da spec).
- [x] Tabela de Comprovantes de Devolução com RLS: Produtor lê os próprios, staff lê todos, ninguém insere/altera direto.
- [x] RPC de Check-in (só staff, atômica): confere Agendamento agendado, grava Comprovante (local copiado, linhas, Portador, Observações, quem recebeu), marca o Agendamento; conflito devolve quem e quando.
- [x] Número `ARISBA-AAAA-NNNNNN` por sequência anual sem repetição; Código de Verificação aleatório (≥128 bits), sem relação com o número.
- [x] Diálogo de Check-in rápido no tablet, celular e notebook (alvos ≥ 48px); Portador recolhido por padrão; mensagem clara sem internet.
- [x] Testes: domínio, serviço do admin (emite, conflito, sem internet, não sobrescreve previsão), leitura estática da migration.
- [x] Passo manual no handoff: dois Check-ins simultâneos geram um só Comprovante.
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — Implementado junto com o ticket 04 (decisão do usuário), aguardando ACCEPT/REJECT.**
- Domínio: `src/domain/receiving-groups.ts` (grupos, materiais, volumes 0,3–50 L, unidades, kg com vírgula e 2 casas, sem duplicadas, totais, número `ARISBA-AAAA-NNNNNN`). Laváveis contaminadas sem volume (gerente ainda não confirmou).
- Banco: `202611270004_return_receipts.sql` — tabela `return_receipts` (dados copiados na emissão, 1 válido por Agendamento, nunca apagada), RPC `check_in_appointment` (só staff, `FOR UPDATE`, conflito devolve quem/quando, validação das linhas no servidor, número por ano sob `pg_advisory_xact_lock`, código 130 bits base32) e trigger que recusa Check-in/desfazer por UPDATE direto. A previsão (`vol_*`) não é mais sobrescrita.
- `/admin`: diálogo no formato do Talão (material e volume por botão, quantidade/kg digitados, mesma combinação soma, Portador recolhido, Observações, aviso das contaminadas, CPF/CNPJ e previsão do Produtor para conferir); lista mostra o Comprovante (número, quem recebeu, linhas, Portador).
- Verificado em Postgres 17 local (PGlite): 97/97 cenários. Concorrência real (dois aparelhos ao mesmo tempo) fica como passo manual no Supabase.
- `202611270004` aplicada no Supabase real em 27/11/2026 e conferida no banco.

**27/11/2026 — Ajustes do teste do usuário (aguardando ACCEPT):**
- Linhas aparecem logo abaixo do próprio grupo, com Remover; no fim, só o Resumo do recebido.
- Botões de volume só com o número, sob "Volume (litros)".
- **Kg em todos os grupos** (coluna "Kg" do Talão): nas laváveis, cada material pode ir em unidades ou em kg (botão "Kg" junto dos volumes; "Unidades/Kg" nas contaminadas). Migration nova `202611270005_receipt_items_kg.sql` (só troca `validate_receipt_items`); unidades e kg nunca na mesma linha. PGlite 107/107.
- `202611270005` aplicada no Supabase real em 27/11/2026 e conferida.
