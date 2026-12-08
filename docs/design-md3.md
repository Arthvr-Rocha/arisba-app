# Design — proposta Material Design 3 (MD3) e decisões

Registro da proposta de UI/UX em MD3 recebida em 26/11/2026 e do que foi decidido (D-10 em `docs/plano-finalizacao.md`). Vocabulário: `GLOSSARY.md`.

## Princípio

MD3 entra como **linguagem de design e tokens no Tailwind**, sem biblioteca de componentes MD3 (Material Web, MUI). Padrões MD3 (cartões, chips, diálogos, barra de navegação) são feitos com Tailwind + `<dialog>` nativo; para animações sutis (entrada de listas, pílula da barra inferior, saudação e contadores do painel) foi aprovada a biblioteca **`motion`** (`motion@14.14.0`), respeitando `prefers-reduced-motion` (`MotionConfig reducedMotion="user"`). Motivos para não usar biblioteca de componentes: CLAUDE.md §6.4 (sem dependências sem justificativa), peso no 3G do campo e funcionamento offline.

## Etapa 1 — agora (Fase 1.5, um diff)

| Item | Detalhe |
|---|---|
| Tokens | Cor, tipografia, raio e elevação centralizados no tema do Tailwind; componentes passam a usar os tokens. |
| Cor primária | Verde da ARISBA com contraste **≥ 4,5:1** para texto branco (o atual `green-800` passa; `#16a34a` não: ~3,3:1). |
| Semáforo | Mantém verde / amarelo / vermelho / vencido (CLAUDE.md §2), sempre com o texto "X dias" — nunca só cor. |
| Badge da Agenda | Indicador na aba Agenda da barra inferior quando houver Agendamento próximo. |
| Guia em abas | Uma aba por etapa (Tríplice Lavagem, perfuração, separação); `/guia` continua estático (`○`) e offline. |
| Esqueletos | Placeholders enquanto o IndexedDB carrega, em vez de tela vazia. |
| Animações | `motion@14.14.0` (`src/components/motion-ui.tsx`): entrada em sequência das listas, pílula da aba ativa na barra inferior, saudação de `/inicio` e contadores do `/admin`, respeitando `prefers-reduced-motion`. |

Já atendido hoje (manter): alvos de toque ≥ 48px, anel de foco visível, fonte que respeita o tamanho do sistema, `safe-area-inset`.

## Recusado (com motivo)

| Proposta | Por que não |
|---|---|
| Primária `#16a34a` | Contraste ~3,3:1 com texto branco, abaixo de WCAG AA. |
| Amarelo → `on-surface-variant` (cinza); vencido → `outline` | Apaga o sinal de urgência, que é a informação central do app. |
| `/prazos` com "CNPJ da Revenda" como título | Cadastro manual não tem CNPJ; 14 dígitos não dizem nada ao Produtor. Título segue sendo a identificação do lote. |
| Slider para volumes no Check-in | A gerente faz o Check-in sozinha e precisa de números exatos rápido; campo numérico é melhor. |
| Biblioteca de componentes MD3 (Material Web, MUI) | Dependência pesada, contra CLAUDE.md §6.4 e o 3G do campo. |
| Fonte Inter | Arquivo extra a baixar e cachear offline; a fonte do sistema basta. |

## Adiado para depois do Piloto (etapa 2)

Decidir só com o que o Piloto mostrar:
- Admin com gaveta lateral / Navigation Rail e página de Check-in separada com busca. Atenção: a gerente usa o painel **no celular, no RI** (confirmar no Anexo A do plano); layout em cartões funciona no celular.
- Tabelas densas (DataTable) e filtros em painel lateral no admin.
- Visualizador de comprovante com ação "Compartilhar"; miniaturas na Carteira.
- FAB em `/prazos` e `/comprovantes`; diálogos em tela cheia para scanner e Check-in.
- Paleta completa via Material Theme Builder.
