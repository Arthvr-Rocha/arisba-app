# 0001 — Check-in registra Grupos de Recebimento do Talão, não as Categorias do Agendamento

Data: 27/11/2026 · Status: aceita

## Contexto

O Check-in grava hoje 3 números, as Categorias de Embalagem do Agendamento (laváveis, não laváveis, tampas e secundárias). O Talão de papel que a ARISBA entrega ao Produtor registra mais: material × volume para laváveis não contaminadas, laváveis contaminadas à parte e não laváveis contaminadas em kg. A ARISBA quer que o Comprovante de Devolução digital use esses dados.

## Decisão

- O **Check-in** registra os **Grupos de Recebimento** do Talão:
  - laváveis não contaminadas: PEAD, COEX, metal e tampas, por volume (0,3 a 50 L) em unidades, ou em kg (coluna "Kg" do Talão);
  - laváveis contaminadas: PEAD, COEX e metal, em unidades ou em kg;
  - não laváveis contaminadas: plástico flexível, papelão e tratamento de sementes, em kg.
- O **Agendamento** continua com as 3 Categorias de Embalagem (CLAUDE.md §2), só como previsão para dimensionar caminhão e equipe.
- Previsão e recebido **não se comparam categoria a categoria** (unidades × kg; o papelão muda de lado). A métrica do Piloto é "agendou e compareceu?".
- A pesagem para o inpEV fica fora do app.

## Consequências

- Migration nova para os volumes do Check-in; as colunas de previsão do Agendamento ficam como estão.
- A tela de Check-in precisa continuar rápida: materiais em linhas e volume escolhido por botão, sem a grade inteira.
- A planilha de Agendamentos (.xlsx) traz previsão e recebido lado a lado.
- Difícil de reverter depois que houver Comprovantes emitidos: o formato dos volumes passa a fazer parte da prova.
