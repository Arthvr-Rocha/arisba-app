# Spec — Comprovante de Devolução digital (Fase 2)

Status: ready-for-agent

Fontes: `docs/plano-finalizacao.md` (D-3, D-5, D-8, D-12 a D-15), `docs/adr/0001-checkin-por-grupos-do-talao.md`, `docs/adr/0002-papeis-gestor-e-operador.md`, `GLOSSARY.md`. Decisões tomadas em grilling com o usuário em 27/11/2026, a partir do Talão de papel da ARISBA e de pedido da gerente.

## Problem Statement

Hoje o Produtor que devolve embalagens recebe o Talão de papel. Ele perde o papel, molha, não acha na hora da fiscalização, e precisa guardá-lo por no mínimo 1 ano. A ARISBA fica com a via de carbono, sem busca nem relatório.

No app, o Check-in só registra 3 números (as Categorias de Embalagem do Agendamento) e **grava por cima da previsão** do Produtor, então a ARISBA perde a comparação previsto × recebido. O app não emite comprovante nenhum: a Carteira só tem os Comprovantes Anexados que o próprio Produtor fotografa.

A ARISBA tem duas pessoas recebendo embalagens (a gerente no notebook/celular e o encarregado no tablet), mas o app só conhece um papel da ARISBA, com acesso total.

## Solution

O Check-in no `/admin` passa a registrar o que o Talão registra (Grupos de Recebimento, Portador, Observações) e **emite o Comprovante de Devolução** na hora:

- **Via do Produtor:** aparece sozinha na Carteira de Comprovantes, abre sem internet e traz o Número do Comprovante e um QR com o Código de Verificação.
- **Via da ARISBA:** o próprio registro, visível no `/admin` e na planilha de Agendamentos.
- **Página pública `/verificar/<código>`:** qualquer órgão de fiscalização lê o QR e confere se o comprovante é válido ou cancelado, vendo só iniciais e município do Produtor, data, local e volumes.

A ARISBA ganha dois papéis: **Gestor ARISBA** (cria RIs, cancela Agendamentos, exporta a planilha) e **Operador ARISBA** (Agendamentos e Check-in). O Produtor informa o **CPF/CNPJ** uma vez, no primeiro Agendamento.

Quem chega sem o app continua recebendo o Talão de papel no Piloto (D-8).

## User Stories

### Produtor

1. Como Produtor, quero informar meu CPF ou CNPJ no meu primeiro Agendamento, para que meu Comprovante de Devolução tenha o mesmo documento da NF-e.
2. Como Produtor, quero que o app recuse um CPF/CNPJ com dígito errado sem precisar de internet, para não descobrir o erro só no dia da entrega.
3. Como Produtor, quero digitar o CPF/CNPJ com ou sem pontos e traços, para não perder tempo com formato.
4. Como Produtor, quero que o CPF/CNPJ fique salvo depois do primeiro Agendamento, para não digitar de novo.
5. Como Produtor, quero corrigir meu CPF/CNPJ no perfil, para consertar um erro de digitação.
6. Como Produtor, quero continuar criando a conta só com nome e município, para começar a usar o app rápido.
7. Como Produtor, quero que o Comprovante de Devolução apareça sozinho na Carteira depois do Check-in, para não precisar fotografar nada.
8. Como Produtor, quero abrir o Comprovante de Devolução sem internet, para mostrar ao fiscal na roça.
9. Como Produtor, quero ver no Comprovante a data, o local, o Número do Comprovante e os volumes por Grupo de Recebimento, para saber exatamente o que foi entregue.
10. Como Produtor, quero ver no Comprovante quem recebeu e, se foi outra pessoa que levou as embalagens, o nome do Portador, igual ao Talão.
11. Como Produtor, quero ver o QR do Código de Verificação no Comprovante, para o fiscal conferir no celular dele.
12. Como Produtor, quero distinguir na Carteira o Comprovante de Devolução (emitido pela ARISBA) do Comprovante Anexado (que eu enviei), por um selo diferente.
13. Como Produtor, quero ver quanto tempo ainda preciso guardar cada Comprovante de Devolução (1 ano após a entrega), como já vejo nos Anexados.
14. Como Produtor, quero que um Comprovante cancelado pela ARISBA apareça como "cancelado" na Carteira, e não suma sem explicação.
15. Como Produtor, quero que o aviso dos órgãos fiscalizadores apareça no Comprovante quando eu entregar laváveis contaminadas, para saber que elas ficam retidas.
16. Como Produtor, quero que meus Comprovantes de Devolução sumam do aparelho quando eu sair da conta, para ninguém ver meus dados num celular emprestado.
17. Como Produtor, quero que o Agendamento continue pedindo só as 3 Categorias de Embalagem, para a previsão continuar simples.
18. Como Produtor, quero que minha previsão continue visível no Agendamento depois do Check-in, separada do que foi recebido.

### Operador ARISBA (gerente e encarregado)

19. Como Operador ARISBA, quero entrar no `/admin` com a minha própria conta, para que o "Recebido por" saia com o meu nome.
20. Como Operador ARISBA, quero ver todos os Agendamentos, da Unidade Fixa e dos RIs, para atender quem chegar.
21. Como Operador ARISBA, quero ver o nome, o município e o CPF/CNPJ do Produtor no Check-in, para conferir que é a pessoa certa.
22. Como Operador ARISBA, quero registrar laváveis não contaminadas por material (PEAD, COEX, metal, tampas) e volume (0,3 a 50 L) em unidades, como no Talão.
23. Como Operador ARISBA, quero registrar laváveis contaminadas por material (PEAD, COEX, metal) em unidades.
24. Como Operador ARISBA, quero registrar não laváveis contaminadas (plástico flexível, papelão, tratamento de sementes) em kg, aceitando decimal com vírgula.
25. Como Operador ARISBA, quero adicionar só as linhas que existem na entrega (material + volume + quantidade), sem preencher uma grade inteira, para o Check-in ser rápido.
26. Como Operador ARISBA, quero ver a previsão do Produtor ao lado enquanto registro o recebido, para ter uma referência.
27. Como Operador ARISBA, quero informar nome e CPF/RG do Portador só quando quem entrega não é o Produtor.
28. Como Operador ARISBA, quero escrever Observações no Check-in.
29. Como Operador ARISBA, quero que o Check-in recuse uma entrega sem nenhum item, para não emitir comprovante vazio.
30. Como Operador ARISBA, quero ver o Número do Comprovante emitido logo após o Check-in, para dizer ao Produtor.
31. Como Operador ARISBA, quero que, se outro aparelho já fez o Check-in desse Agendamento, eu veja "já teve Check-in por <nome> às <hora>" e nada seja gravado por cima.
32. Como Operador ARISBA, quero desfazer um Check-in feito por engano, cancelando o Comprovante, para corrigir e fazer de novo.
33. Como Operador ARISBA, quero que desfazer registre quem desfez e quando, para ficar rastreável.
34. Como Operador ARISBA, quero que o Check-in funcione no tablet, no celular e no notebook, com alvos de toque ≥ 48px.
35. Como Operador ARISBA, quero uma mensagem clara quando estiver sem internet, dizendo que o Check-in precisa de conexão.
36. Como Operador ARISBA, não quero ver os botões de criar/editar RI nem de exportar a planilha, porque não são do meu papel.

### Gestor ARISBA (gerente)

37. Como Gestor ARISBA, quero tudo o que o Operador faz, mais criar, editar, desativar e reativar RIs e cancelar Agendamentos.
38. Como Gestor ARISBA, quero exportar a planilha (.xlsx) com previsão e recebido lado a lado, Número do Comprovante, situação (válido/cancelado), quem recebeu e Portador.
39. Como Gestor ARISBA, quero que só eu exporte a planilha, porque ela traz telefone e CPF/CNPJ de todos os Produtores.
40. Como Gestor ARISBA, quero encontrar um Agendamento pelo Número do Comprovante, para responder quem ligar perguntando.

### Órgão de fiscalização

41. Como fiscal, quero ler o QR do Comprovante e abrir uma página sem login, para conferir na hora.
42. Como fiscal, quero ver se o Comprovante é válido ou cancelado, com data, local, volumes por Grupo de Recebimento, iniciais e município do Produtor.
43. Como fiscal, quero que um código inexistente diga claramente "comprovante não encontrado", sem dar pistas de códigos válidos.

### Privacidade e segurança

44. Como Produtor, quero que a página de verificação nunca mostre meu CPF/CNPJ, telefone, nome completo nem o Portador.
45. Como ARISBA, quero que o Comprovante só seja emitido pelo Check-in no servidor, nunca pelo Produtor nem por um cliente adulterado.
46. Como ARISBA, quero que o Código de Verificação seja impossível de adivinhar, para ninguém listar comprovantes alheios.
47. Como ARISBA, quero que o Número do Comprovante nunca se repita, mesmo com dois aparelhos fazendo Check-in ao mesmo tempo.
48. Como ARISBA, quero que o Produtor não consiga mudar o próprio papel para Operador ou Gestor.

## Implementation Decisions

### Papéis (D-13, ADR 0002)
- Novo valor `arisba_operator` no enum de papéis; `arisba_admin` passa a significar Gestor ARISBA.
- Duas funções de checagem no banco: "é staff" (Gestor ou Operador) e "é Gestor". Políticas de Agendamentos, Check-in e leitura de dados do Produtor usam "é staff"; RIs (escrita) e cancelamento de Agendamento usam "é Gestor" (o cancelamento, no trigger de atualização). A exportação do CSV é travada só na interface (decisão de 27/11/2026). A guarda que impede o Produtor de trocar o papel continua valendo para o valor novo.
- O roteamento de `/admin` aceita os dois papéis; a interface esconde do Operador as ações do Gestor (a regra de verdade está no banco).
- Contas: cadastro normal + SQL manual que troca o papel. Sem tela de equipe.

### CPF/CNPJ do Produtor (D-14)
- Coluna opcional no perfil (só dígitos, 11 ou 14), com checagem de formato no banco.
- Validador puro no domínio: dígitos verificadores de CPF e CNPJ, aceita máscara na entrada, devolve só dígitos. Mesmo estilo do validador de chNFe.
- Criar Agendamento sem CPF/CNPJ no perfil: o formulário pede o campo, salva no perfil e então agenda. O banco recusa Agendamento novo de Produtor sem CPF/CNPJ (a regra não depende só do cliente).
- Agendamentos já existentes sem CPF/CNPJ continuam válidos.

### Grupos de Recebimento (D-12, ADR 0001)
- Módulo de domínio puro com os itens do Talão:
  - laváveis não contaminadas: material ∈ {PEAD, COEX, metal, tampas} × volume ∈ {0,3; 0,5; 1; 5; 6; 10; 20; 30; 50 L}, quantidade inteira > 0; ou material em kg (coluna "Kg" do Talão; decisão de 27/11/2026: kg em todos os grupos);
  - laváveis contaminadas: material ∈ {PEAD, COEX, metal}, quantidade inteira > 0 ou peso em kg. **Em aberto:** no Talão esse quadro tem colunas sem título; confirmar com a gerente se elas são volume. Até lá, sem volume;
  - não laváveis contaminadas: material ∈ {plástico flexível, papelão, tratamento de sementes}, peso em kg > 0 com até 2 casas.
- Entrada do Check-in = lista de linhas (grupo, material, volume ou peso), sem duplicar a mesma combinação; ao menos uma linha. Schema Zod + totais por grupo.
- O Check-in **não altera** mais as colunas de previsão do Agendamento.

### Emissão do Comprovante (D-3, D-15)
- Tabela nova de Comprovantes de Devolução, 1 válido por Agendamento, com: Agendamento, Produtor, data/hora, local (RI ou Unidade Fixa, copiado no momento da emissão), linhas recebidas, Portador (nome + documento, opcional), Observações, quem recebeu, Número do Comprovante, Código de Verificação, situação (válido/cancelado), quem cancelou e quando.
- Emissão por uma **RPC de Check-in** (security definer, só staff), atômica: confere que o Agendamento está agendado, grava o Comprovante e marca o Agendamento como com Check-in. Se outro aparelho já fez o Check-in, devolve erro com nome de quem fez e horário, sem gravar.
- Número do Comprovante: sequência do banco por ano, formatado `ARISBA-AAAA-NNNNNN`. Código de Verificação: aleatório, gerado no banco, sem relação com o número (ex.: 128 bits em base32, agrupado para leitura).
- Desfazer: RPC só staff que marca o Comprovante como cancelado (quem e quando) e volta o Agendamento para agendado. Um novo Check-in emite um Comprovante novo, com número novo.
- Produtor lê só os próprios Comprovantes (RLS); staff lê todos; ninguém insere ou altera direto na tabela.

### Verificação pública (D-5)
- RPC pública (anon) que recebe o Código de Verificação e devolve só: situação, data, local, volumes por Grupo de Recebimento, iniciais e município do Produtor, Número do Comprovante. Código inexistente → "não encontrado", mesmo formato de resposta.
- Página `/verificar/<código>` fora do matcher de autenticação, sem cache de dados pessoais no Service Worker.

### Carteira (D-4)
- A Carteira lista os dois tipos com selo distinto. Comprovantes de Devolução vão para o IndexedDB como os Anexados e são limpos no logout.
- O QR é gerado no aparelho a partir do Código de Verificação, sem internet. Gerar QR exige um gerador; avaliar código próprio pequeno vs. dependência (CLAUDE.md §6.4 pede justificativa explícita).

### `/admin`
- Check-in em diálogo: previsão do Produtor visível; botões por grupo para adicionar linha (material, volume, quantidade/peso); Portador recolhido por padrão; Observações.
- Lista de Agendamentos mostra o Número do Comprovante e permite buscar por ele.
- Planilha .xlsx (só Gestor): colunas de previsão e de recebido por Grupo de Recebimento, Número do Comprovante, situação, quem recebeu, Portador. Gerada por `src/lib/admin/xlsx.ts` (sem dependências; troca do CSV em 27/11/2026).

### Assinaturas e SIP (decisões da gerente, 27/11/2026)
- **Assinatura com o dedo no Check-in**, como no Talão: **"Recebido por"** assinado pelo funcionário da ARISBA que recebeu (cada um com a própria conta) e **"Devolvido por"** assinado por quem entregou (o Produtor ou o Portador). As duas saem no Comprovante, na Carteira e no PDF. Ticket 08.
- **SIP do Sistema Campo Limpo (inpEV):** a gerente lança cada Talão/Comprovante no SIP, que gera a nota de devolução oficial com QR próprio. O app **não se integra** ao SIP (fora de escopo). A nota do SIP vai para o Produtor quando ele pede a versão eletrônica; ele pode guardá-la na Carteira como Comprovante Anexado.
- **Fiscalização aceita um ou outro:** a nota de devolução do SIP **ou** o Comprovante da ARISBA. Por isso a verificação pública e o QR da ARISBA (ticket 06) **continuam**: provam o Comprovante do app enquanto a nota do SIP não existe ou quando o Produtor não a pediu.
- O lançamento no SIP pode acontecer até 1 ano depois da entrega; até lá, o Comprovante do app é a prova do Produtor.

## Testing Decisions

Bons testes checam comportamento visível pelas interfaces dos módulos, não detalhes internos. Seams confirmados com o usuário:

- **Domínio puro:** validador de CPF/CNPJ (válidos, dígito errado, repetidos tipo 111…, máscara), schema dos Grupos de Recebimento (unidade × kg, combinações duplicadas, lista vazia, decimal com vírgula), formato do Número do Comprovante. Prior art: testes do validador de chNFe e dos schemas.
- **Serviço do `/admin`** com repositório falso: Check-in emite e devolve o número; conflito "já teve Check-in por… às…"; desfazer cancela; Operador não tem as ações do Gestor; sem internet dá a mensagem certa. Prior art: testes do serviço do admin com fixtures.
- **Serviço da Carteira** com repositório falso: dois tipos listados, cache offline, cancelado exibido, limpeza no logout. Prior art: testes do serviço de comprovantes.
- **Serviço da Agenda:** Agendamento sem CPF/CNPJ pede o campo, salva e agenda; com CPF/CNPJ salvo não pede de novo. Prior art: testes do serviço da agenda.
- **Migration (leitura estática do SQL):** RLS habilitado na tabela nova; sem insert/update direto para `authenticated`; RPCs com `security definer` e `search_path` fixo; RPC de verificação acessível ao `anon` e sem colunas de CPF/CNPJ, telefone, nome ou Portador no retorno; papel novo no enum. Prior art: teste de schema do banco.
- **Página `/verificar`:** renderização de válido, cancelado e não encontrado; nenhum dado proibido no HTML. Prior art: testes de renderização dos painéis do admin.
- **Manual, no Supabase, após a migration:** Operador não cria RI nem exporta; Produtor não lê comprovante alheio nem chama a RPC de Check-in; dois Check-ins simultâneos geram um só Comprovante; verificação com a chave anon não vaza dados. Registrar no handoff.

## Out of Scope

- Check-in offline com fila (depois do Piloto).
- Cadastro de Produtor pelo Operador e Check-in de Entrega Avulsa (D-8: papel no Piloto).
- Pesagem para o inpEV e integração com o inpEV.
- Tela de gestão de equipe/contas no `/admin`.
- PDF gerado no servidor ou biblioteca de PDF. (Decisão de 27/11/2026: o Comprovante **tem** alternativa em PDF, pela impressão do próprio navegador — ver ticket 05.)
- Mudar as Categorias de Embalagem do Agendamento.
- Design MD3 etapa 2.

## Further Notes

- Difícil de reverter depois do primeiro Comprovante emitido: o formato dos volumes vira parte da prova (ADR 0001). Revisar o schema dos Grupos de Recebimento com a gerente antes de aplicar a migration no Supabase de produção.
- O texto do aviso vem do Talão: "As embalagens laváveis que estiverem contaminadas ficarão à disposição dos órgãos fiscalizadores." Na interface, não citar a ADAB (D-11).
- Dados reais da foto do Talão (nomes, CPF, CNPJ, telefone) não entram no repositório nem em fixtures.
- Próximo passo: `/to-tickets` nesta pasta.
