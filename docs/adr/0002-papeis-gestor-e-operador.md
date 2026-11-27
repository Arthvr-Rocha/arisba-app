# 0002 — Dois papéis na ARISBA: Gestor e Operador

Data: 27/11/2026 · Status: aceita

## Contexto

O app tinha um só papel da ARISBA (`arisba_admin`), pensado para uma pessoa. Na prática recebem embalagens a gerente (notebook e celular) e o encarregado da unidade (tablet), com permissões diferentes.

## Decisão

- **Gestor ARISBA** = `arisba_admin` (hoje a gerente): tudo do Operador, mais criar/editar/desativar RIs, cancelar Agendamentos e exportar a planilha de Agendamentos (traz telefone e CPF/CNPJ dos Produtores).
- **Operador ARISBA** = papel novo `arisba_operator` (hoje o encarregado): vê todos os Agendamentos (Unidade Fixa e RIs), faz e desfaz Check-in.
- Permissões aplicadas no banco (RLS e RPCs), não só na interface.
- Contas criadas por cadastro normal + SQL que troca o papel; sem tela de equipe no Piloto.

## Consequências

- Muda o CLAUDE.md §4 (perfis) e as políticas RLS que hoje testam `arisba_admin`.
- O `/admin` esconde do Operador as ações do Gestor.
- Adendo (27/11/2026, decisão da ARISBA): só a gerente cancela Agendamento; o banco barra o Operador no trigger de atualização de Agendamentos. A exportação (planilha .xlsx desde 27/11/2026; antes CSV) fica travada só na interface: é montada no navegador com dados que o Operador já lê para o Check-in, e esconder o botão basta.
- O "Recebido por" do Comprovante sai da conta logada, então cada pessoa precisa da própria conta.
