# 07: CSV e busca do Gestor

**What to build:** o Gestor ARISBA exporta o CSV com previsão (Categorias de Embalagem) e recebido (Grupos de Recebimento) lado a lado, Número do Comprovante, situação, quem recebeu e Portador, e encontra um Agendamento pelo Número do Comprovante. O Operador não exporta. Spec: `../spec.md` (`/admin`); D-9, D-13.

**Blocked by:** 01 (Papel Operador ARISBA), 04 (Desfazer Check-in cancela o Comprovante)

**Status:** ready-for-agent

- [ ] Colunas novas no CSV, mantendo UTF-8 com BOM e a ordem das colunas atuais.
- [ ] Exportação só para o Gestor (interface e dados).
- [ ] Busca por Número do Comprovante na lista de Agendamentos.
- [ ] Testes: CSV (colunas, BOM, cancelado), serviço do admin (busca, Operador sem exportar).
- [ ] typecheck, lint e test passando.
