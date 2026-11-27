# 02: CPF/CNPJ no primeiro Agendamento

**What to build:** ao agendar pela primeira vez, o Produtor sem CPF/CNPJ no perfil é pedido a informá-lo no próprio formulário. O app confere os dígitos sem internet, aceita com ou sem máscara, salva no perfil e agenda. Nos próximos Agendamentos não pede de novo. O Produtor pode corrigir no perfil. Criar conta continua só com nome e município. Spec: `../spec.md` (CPF/CNPJ); D-14.

**Blocked by:** None (can start immediately)

**Status:** done (ACCEPT em 27/11/2026)

- [x] Validador puro de CPF e CNPJ no domínio (dígitos verificadores, rejeita sequências repetidas, aceita máscara, devolve só dígitos).
- [x] Coluna opcional no perfil (11 ou 14 dígitos) com checagem de formato no banco.
- [x] Banco recusa Agendamento novo de Produtor sem CPF/CNPJ; Agendamentos antigos continuam válidos.
- [x] Formulário de Agendamento pede o campo só quando falta; mensagem clara para dígito errado.
- [x] Campo editável no perfil.
- [x] Testes: validador, serviço da agenda (pede, salva, não pede de novo), leitura estática da migration.
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — ACCEPT.**
- Domínio: `src/domain/cpf-cnpj.ts` (`parseCpfCnpj`, `formatCpfCnpj`; módulo 11 da Receita, rejeita repetidos, aceita máscara, devolve só dígitos).
- Banco: `202611270003_profile_cpf_cnpj.sql` — `profiles.cpf_cnpj` (só dígitos, 11 ou 14, check `profiles_cpf_cnpj_format`), `GRANT update (cpf_cnpj)` e `appointments_insert_own` passa a exigir CPF/CNPJ no perfil (só INSERT: Agendamentos antigos continuam válidos).
- Agenda: o formulário pede o campo quando o perfil não tem CPF/CNPJ (o aparelho guarda só "tem/não tem", nunca o número); confere offline, salva no perfil e só então agenda. Se o banco recusar por falta de CPF/CNPJ, volta a pedir.
- Perfil: página nova **Meus dados** (`/perfil`, link no Início), mesmo formulário do onboarding com o campo CPF/CNPJ (vazio apaga). O onboarding continua só com nome e município.
- Verificado num Postgres 17 local (PGlite): sem CPF/CNPJ não agenda; antigos continuam; formato inválido/máscara recusados no banco; não grava no perfil de outro; não troca papel junto.
- `202611270003` aplicada no Supabase real em 27/11/2026 e conferida no banco.

**27/11/2026 — Ajustes do teste do usuário (aceitos):** máscara enquanto digita e escolha explícita **CPF (pessoa física) / CNPJ (empresa)**, cada uma com máscara, tamanho e validação próprios (`parseCpfCnpj(valor, tipo)`, `maskCpfCnpjInput(valor, tipo)`, `src/components/cpf-cnpj-field.tsx`, usado na Agenda e em Meus dados). Erro do campo aparece uma vez só.
