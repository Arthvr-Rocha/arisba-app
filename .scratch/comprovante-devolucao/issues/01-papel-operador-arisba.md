# 01: Papel Operador ARISBA

**What to build:** o encarregado entra no `/admin` com a própria conta de Operador ARISBA, vê todos os Agendamentos (Unidade Fixa e RIs) e faz/desfaz Check-in como hoje. Não vê nem consegue (nem pelo banco) criar, editar, desativar ou reativar RIs, nem exportar o CSV. A gerente (Gestor ARISBA, `arisba_admin`) continua com tudo. Spec: `../spec.md` (Papéis); ADR 0002.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Valor `arisba_operator` no enum de papéis; funções de banco "é staff" (Gestor ou Operador) e "é Gestor", security definer com `search_path` fixo.
- [ ] Políticas: Agendamentos (leitura/Check-in) e leitura dos dados do Produtor usam "é staff"; escrita de RIs usa "é Gestor".
- [ ] A guarda que impede o Produtor de trocar o próprio papel cobre o valor novo.
- [ ] Roteamento de `/admin` aceita os dois papéis; Produtor continua barrado.
- [ ] Interface esconde do Operador criar/editar/desativar RI e exportar CSV.
- [ ] Testes: serviço do admin (Operador sem ações do Gestor), roteamento por papel, leitura estática da migration.
- [ ] Passo manual registrado no handoff: SQL que troca o papel do encarregado; conferir no Supabase que o Operador não escreve em RIs.
- [ ] typecheck, lint e test passando.
