# 02: CPF/CNPJ no primeiro Agendamento

**What to build:** ao agendar pela primeira vez, o Produtor sem CPF/CNPJ no perfil é pedido a informá-lo no próprio formulário. O app confere os dígitos sem internet, aceita com ou sem máscara, salva no perfil e agenda. Nos próximos Agendamentos não pede de novo. O Produtor pode corrigir no perfil. Criar conta continua só com nome e município. Spec: `../spec.md` (CPF/CNPJ); D-14.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Validador puro de CPF e CNPJ no domínio (dígitos verificadores, rejeita sequências repetidas, aceita máscara, devolve só dígitos).
- [ ] Coluna opcional no perfil (11 ou 14 dígitos) com checagem de formato no banco.
- [ ] Banco recusa Agendamento novo de Produtor sem CPF/CNPJ; Agendamentos antigos continuam válidos.
- [ ] Formulário de Agendamento pede o campo só quando falta; mensagem clara para dígito errado.
- [ ] Campo editável no perfil.
- [ ] Testes: validador, serviço da agenda (pede, salva, não pede de novo), leitura estática da migration.
- [ ] typecheck, lint e test passando.
