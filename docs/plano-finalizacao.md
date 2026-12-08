# Plano de finalização — ARISBA Campo Limpo

Documento para os agentes que orquestram e executam (Gemini como orquestrador; Claude como executor). Decisões tomadas em sessão de *grilling* com o usuário em 26/11/2026. Vocabulário: `GLOSSARY.md`. Estado técnico: `ORCHESTRATOR_HANDOFF.md`.

## Por que este app importa

- A ARISBA **não tem canal digital** com o Produtor: sem site, redes sociais ou calendário público encontrados na internet (pesquisa de 26/11/2026). RIs historicamente divulgados por prefeituras, ADAB e matérias de imprensa.
- O Produtor arrisca multa da ADAB por perder o Prazo de Devolução (365 dias da NF-e) ou por não ter o Comprovante de Devolução por 1 ano.
- A ARISBA não sabe quanto volume chegará em cada RI (caminhão e equipe dimensionados no escuro).
- O app resolve as três pontas: lembra o prazo, organiza a entrega por Agendamento e guarda a prova offline.

## Decisões (não re-litigar sem o usuário)

| # | Decisão |
|---|---|
| D-1 | "Finalizar" = **Piloto real** antes de funções novas. |
| D-2 | Piloto em **um RI real** num município próximo, 10–30 Produtores convidados, Check-in no `/admin` pelos Operadores ARISBA (gerente no notebook/celular, encarregado no tablet) — por isso o Check-in precisa ser rápido em qualquer um desses aparelhos. Data: o próximo RI que a ARISBA marcar (ainda desconhecida). |
| D-3 | A ARISBA passa a **emitir o Comprovante de Devolução no Check-in**, que aparece sozinho na Carteira do Produtor (offline). |
| D-4 | O Comprovante Anexado (upload do Produtor) **continua**, para entregas fora do app; os dois tipos na mesma Carteira, com selo distinto. |
| D-5 | Cada Comprovante de Devolução tem **Código de Verificação** + QR que abre página pública `/verificar/<código>`: data, local, volumes por categoria, **iniciais e município** do Produtor. Sem telefone, sem nome completo, sem login. |
| D-6 | Revendas são **só canal de divulgação** (cartaz com QR no balcão). Sem perfil de Revenda no app. |
| D-7 | Página pública institucional **não** entra no app: será um **site separado** (ver `docs/site-arisba-brief.md`), que linka para o app. |
| D-8 | Entrega Avulsa no Piloto recebe **comprovante de papel**, como hoje. Check-in de Entrega Avulsa no app fica para depois do Piloto. |
| D-9 | Métricas do Piloto: Produtores cadastrados, NF-e cadastradas, Agendamentos × comparecimentos, tempo de Check-in por Produtor, satisfação (pergunta do operador). Maioria sai da planilha de Agendamentos do `/admin`. |
| D-10 | Design: adotar padrões do **Material Design 3 só como tokens** no Tailwind (sem biblioteca de componentes MD3, sem fonte web), com **`motion`** (`motion@14.14.0`) aprovado para animações de entrada, barra inferior e contadores, respeitando `prefers-reduced-motion`. Em duas etapas: pequena agora (Fase 1.5), resto depois do Piloto com base no uso real. Ressalvas em `docs/design-md3.md`. |
| D-11 | Textos da interface (pedido da ARISBA, 26/11/2026): **não citar a ADAB** — usar "órgãos de fiscalização"; citar a lei por extenso ("Lei Federal nº 14.785, de 27 de dezembro de 2023"); em Meus Comprovantes: "guardar para apresentar, quando necessário, aos órgãos de fiscalização"; orientar "até devolver, armazenar em local coberto e ventilado". Código e docs internos podem seguir usando "ADAB". |
| D-12 | O Check-in e o Comprovante de Devolução **espelham o Talão** (Grupos de Recebimento); o Agendamento segue com as 3 Categorias só como previsão. ADR `docs/adr/0001-checkin-por-grupos-do-talao.md`. |
| D-13 | Dois papéis: **Gestor ARISBA** (`arisba_admin`, cria RIs, cancela Agendamentos e exporta a planilha) e **Operador ARISBA** (`arisba_operator`, Agendamentos e Check-in). ADR `docs/adr/0002-papeis-gestor-e-operador.md`. |
| D-14 | **CPF/CNPJ obrigatório para agendar** (não para criar conta), pedido no primeiro Agendamento e validado offline. Nunca aparece em `/verificar`. |
| D-15 | Comprovante tem **Número do Comprovante** sequencial (ex.: ARISBA-2026-000123) + Código de Verificação; Observações; Portador ("Devolvido por") quando não é o Produtor; aviso dos órgãos fiscalizadores quando houver laváveis contaminadas. Primeiro Check-in vale (dois aparelhos); desfazer cancela, registra quem. Check-in exige internet no Piloto. |

## Fases

Cada item vira um diff aprovado pelo orquestrador. Itens de código seguem o fluxo das skills do Matt: `/to-spec` → `/to-tickets` (em `.scratch/<feature>/`) → `/implement` por ticket (TDD + `/code-review`). CI (`.github/workflows/ci.yml`) precisa passar em todo push.

### Fase 0 — Dados reais da ARISBA (humano, bloqueia Fases 1 e 3)
Perguntas que faltam (anexo A); os dados da Unidade Fixa já estão em `src/lib/agenda/fixed-unit.ts`. Sem a data de um RI real não há Piloto.
- Saída: cadastrar o RI do Piloto no `/admin` e registrar o modelo do comprovante atual para a Fase 2.

### Fase 1 — Pré-produção (checklist do handoff §5)
1. Deploy (ex.: Vercel) com domínio definitivo; variáveis do `.env.example` no provedor.
2. Supabase Auth: **Site URL** e **Redirect URLs** do domínio.
3. **SMTP próprio** no Supabase (confirmação e Magic Link).
4. Push no **iPhone** instalado pela Tela de Início (HTTPS do deploy).
5. Fluxo do `/admin` com escrita: criar RI → agendar como Produtor → Check-in com ajuste, desfazer, cancelar, desativar/reativar, Esc na confirmação de data, **planilha (.xlsx) aberta no Excel**.
6. Validações pendentes do D06 (`/prazos`) e D07 (`/agenda`), incluindo offline.
- Passos só-humanos (painéis Supabase/Vercel/DNS): candidato a `/wizard`.

### Fase 1.5 — Design MD3, etapa pequena (código; não atrasa o Piloto)
Escopo para um diff (detalhes e ressalvas em `docs/design-md3.md`):
- Tokens no Tailwind (cor, tipografia, raio, elevação) com primária verde **acessível** (contraste ≥ 4,5:1 com texto branco).
- Semáforo mantém verde/amarelo/vermelho/vencido, sempre com texto "X dias".
- Badge na aba Agenda quando houver Agendamento próximo.
- Abas por etapa no Guia (`/guia`), mantendo-o estático e offline.
- Esqueletos de carregamento enquanto o IndexedDB carrega.

### Fase 1.6 — Textos da ARISBA (código; um diff pequeno, antes do Piloto)
Aplicar D-11. Pontos que hoje citam a ADAB na interface: `inicio/page.tsx` (card Comprovantes), `comprovantes/page.tsx` (sobretítulo), `comprovantes/receipt-card.tsx` ("Guardar até … — fiscalização ADAB"), `comprovantes/comprovantes-view.tsx` (confirmação de apagar), `guia/guide-content.tsx` (aplica-se a; guardar comprovante). Lei por extenso: sobretítulo de `prazos/page.tsx` e o Guia. "Local coberto e ventilado" já está no Guia. Testes que conferem esses textos acompanham.

### Fase 2 — Comprovante de Devolução (código; antes do Piloto)
Decisões D-12 a D-15 (sessão de grilling de 27/11/2026, a partir do Talão). Spec: `.scratch/comprovante-devolucao/spec.md`. Escopo:
- Papel `arisba_operator` e permissões por papel (D-13).
- CPF/CNPJ do Produtor no primeiro Agendamento (D-14).
- Check-in por Grupos de Recebimento, com Portador e Observações (D-12, D-15).
- Migration: Comprovante de Devolução ligado ao Agendamento com Check-in (data, local, volumes por categoria, Código de Verificação único, não adivinhável). Emitido **pelo Check-in** (trigger ou RPC), nunca pelo Produtor. RLS: Produtor lê os próprios; leitura pública só via RPC de verificação que devolve os campos de D-5.
- Desfazer Check-in **invalida** o Comprovante (verificação mostra "cancelado"), não apaga.
- Carteira: os dois tipos com selo; Comprovante de Devolução com QR do Código de Verificação; cache offline como os Comprovantes Anexados atuais (IndexedDB, limpo no logout).
- Página `/verificar/<código>` pública (fora do matcher de auth), sem PII além de D-5.
- Testes: emissão no Check-in, invalidação, RLS, verificação sem PII, Carteira offline.

### Fase 3 — Piloto
1. Cadastrar o RI real no `/admin`; cartaz com QR para as Revendas do município.
2. Convidar 10–30 Produtores (onboarding assistido se preciso).
3. No dia: Check-in pelo `/admin`; Entregas Avulsas em papel.
4. Depois: exportar a planilha e medir D-9; `/retro` da sessão; decidir a Fase 4.

### Fase 4 — Pós-Piloto (backlog, não aprovado)
- Design MD3, etapa 2: itens adiados de `docs/design-md3.md`, só os que o Piloto mostrar necessários.
- Check-in de Entrega Avulsa no app (busca de Produtor exige revisar RLS/PII).
- Mover `scheduled_date` dos Agendamentos ao mudar a data do RI.
- ~~Normalizar sufixo "-BA" também na agenda do Produtor.~~ — resolvido em `src/lib/agenda/agenda-view.ts` (`F1.5-A`).
- Gravar CEP do RI (migration).

## Anexo A — O que ainda falta saber da ARISBA

Já está no código (não perguntar de novo):
- Unidade Fixa — endereço, horário, dias, telefone e e-mail: `src/lib/agenda/fixed-unit.ts` (informado pela ARISBA, nov/2026).
- Preparo das embalagens (Tríplice Lavagem, perfuração, categorias): Guia `/guia`.
- Logo: `public/brand/arisba-logo.png`.

Retorno da gerente (26/11/2026, bilhete à mão): pedidos de texto viraram D-11. Não respondeu às perguntas abaixo. ("1 ano pós consumo" no bilhete = os 365 dias da NF-e; sem mudança.)

Ainda falta:
1. Próximos RIs previstos: município, local, data e horário (define a data do Piloto).
2. ~~Aparelho e internet no Check-in~~ — respondido: gerente no notebook/celular, encarregado no tablet; internet por Wi-Fi ou chip 4G.
3. ~~Modelo do comprovante em papel~~ — respondido: o Talão (ver GLOSSARY.md e ADR 0001).
4. O que o Produtor precisa levar além das embalagens (NF-e? documento?).
5. Volume típico por RI, quantos Produtores aparecem e quantos chegam sem Agendamento.
6. Revendas associadas dispostas a expor o cartaz com QR.
