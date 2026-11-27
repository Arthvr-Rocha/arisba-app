# 07: Planilha e busca do Gestor

**What to build:** o Gestor ARISBA exporta a planilha (.xlsx) com previsão (Categorias de Embalagem) e recebido (Grupos de Recebimento) lado a lado, Número do Comprovante, situação, quem recebeu e Portador, e encontra um Agendamento pelo Número do Comprovante. O Operador não exporta. Spec: `../spec.md` (`/admin`); D-9, D-13.

**Blocked by:** 01 (Papel Operador ARISBA), 04 (Desfazer Check-in cancela o Comprovante)

**Status:** done (27/11/2026)

- [x] Colunas novas na planilha (`src/lib/admin/appointments-export.ts`), mantendo a ordem das colunas atuais; números como número e datas como data.
- [x] Exportação só para o Gestor (trava de interface — decisão da ARISBA de 27/11/2026: a planilha é montada no navegador com dados que o Operador também lê para o Check-in).
- [x] Busca por Número do Comprovante na lista de Agendamentos.
- [x] Testes: planilha (colunas, cancelado), serviço do admin (busca, Operador sem exportar).
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — Implementado.**
- Planilha: as 15 colunas antigas na mesma ordem (as 4 da previsão agora dizem "Previsto: …") + CPF/CNPJ, Nº do Comprovante, Situação (Válido/Cancelado), recebido por grupo em unidades e kg, Recebido por, Devolvido por (Portador), Documento do Portador e Observações do Check-in. Cancelado não soma o recebido.
- Busca "Nº do Comprovante" nos filtros do `/admin`: aceita o número inteiro ("ARISBA-2026-001542") ou só o final ("1542"), inclusive Comprovante cancelado.
- Exportação continua só para o Gestor (trava de interface, decisão de 27/11/2026). Sem migration.
