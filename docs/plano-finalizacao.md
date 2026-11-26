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
| D-2 | Piloto em **um RI real** num município próximo, 10–30 Produtores convidados, check-in pela equipe no `/admin`. Data: o próximo RI que a ARISBA marcar (ainda desconhecida). |
| D-3 | A ARISBA passa a **emitir o Comprovante de Devolução no Check-in**, que aparece sozinho na Carteira do Produtor (offline). |
| D-4 | O Comprovante Anexado (upload do Produtor) **continua**, para entregas fora do app; os dois tipos na mesma Carteira, com selo distinto. |
| D-5 | Cada Comprovante de Devolução tem **Código de Verificação** + QR que abre página pública `/verificar/<código>`: data, local, volumes por categoria, **iniciais e município** do Produtor. Sem telefone, sem nome completo, sem login. |
| D-6 | Revendas são **só canal de divulgação** (cartaz com QR no balcão). Sem perfil de Revenda no app. |
| D-7 | Página pública institucional **não** entra no app: será um **site separado** (ver `docs/site-arisba-brief.md`), que linka para o app. |
| D-8 | Entrega Avulsa no Piloto recebe **comprovante de papel**, como hoje. Check-in de Entrega Avulsa no app fica para depois do Piloto. |
| D-9 | Métricas do Piloto: Produtores cadastrados, NF-e cadastradas, Agendamentos × comparecimentos, tempo de Check-in por Produtor, satisfação (pergunta do operador). Maioria sai do CSV do `/admin`. |

## Fases

Cada item vira um diff aprovado pelo orquestrador. Itens de código seguem o fluxo das skills do Matt: `/to-spec` → `/to-tickets` (em `.scratch/<feature>/`) → `/implement` por ticket (TDD + `/code-review`). CI (`.github/workflows/ci.yml`) precisa passar em todo push.

### Fase 0 — Dados reais da ARISBA (humano, bloqueia Fases 1 e 3)
Questionário para a ARISBA (anexo A). Sem isso não há Unidade Fixa correta no app nem data de Piloto.
- Saída: atualizar `src/lib/agenda/fixed-unit.ts` (endereço, horário, contato) e cadastrar o RI do Piloto no `/admin`.

### Fase 1 — Pré-produção (checklist do handoff §5)
1. Deploy (ex.: Vercel) com domínio definitivo; variáveis do `.env.example` no provedor.
2. Supabase Auth: **Site URL** e **Redirect URLs** do domínio.
3. **SMTP próprio** no Supabase (confirmação e Magic Link).
4. Push no **iPhone** instalado pela Tela de Início (HTTPS do deploy).
5. Fluxo do `/admin` com escrita: criar RI → agendar como Produtor → Check-in com ajuste, desfazer, cancelar, desativar/reativar, Esc na confirmação de data, **CSV aberto no Excel**.
6. Validações pendentes do D06 (`/prazos`) e D07 (`/agenda`), incluindo offline.
- Passos só-humanos (painéis Supabase/Vercel/DNS): candidato a `/wizard`.

### Fase 2 — Comprovante de Devolução (código; antes do Piloto se couber)
Escopo para `/to-spec`:
- Migration: Comprovante de Devolução ligado ao Agendamento com Check-in (data, local, volumes por categoria, Código de Verificação único, não adivinhável). Emitido **pelo Check-in** (trigger ou RPC), nunca pelo Produtor. RLS: Produtor lê os próprios; leitura pública só via RPC de verificação que devolve os campos de D-5.
- Desfazer Check-in **invalida** o Comprovante (verificação mostra "cancelado"), não apaga.
- Carteira: os dois tipos com selo; Comprovante de Devolução com QR do Código de Verificação; cache offline como os Comprovantes Anexados atuais (IndexedDB, limpo no logout).
- Página `/verificar/<código>` pública (fora do matcher de auth), sem PII além de D-5.
- Testes: emissão no Check-in, invalidação, RLS, verificação sem PII, Carteira offline.

### Fase 3 — Piloto
1. Cadastrar o RI real no `/admin`; cartaz com QR para as Revendas do município.
2. Convidar 10–30 Produtores (onboarding assistido se preciso).
3. No dia: Check-in pelo `/admin`; Entregas Avulsas em papel.
4. Depois: exportar CSV e medir D-9; `/retro` da sessão; decidir a Fase 4.

### Fase 4 — Pós-Piloto (backlog, não aprovado)
- Check-in de Entrega Avulsa no app (busca de Produtor exige revisar RLS/PII).
- Mover `scheduled_date` dos Agendamentos ao mudar a data do RI.
- Normalizar sufixo "-BA" também na agenda do Produtor.
- Gravar CEP do RI (migration).

## Anexo A — Questionário para a ARISBA

1. Endereço completo, horário de funcionamento e dias da Unidade Fixa de Ilhéus.
2. Telefone/WhatsApp e e-mail oficiais para o Produtor.
3. Próximos RIs já previstos: município, local, data e horário.
4. Quem da equipe fará o Check-in (quantas pessoas; usam celular ou computador; há internet no local do RI?).
5. Que comprovante entregam hoje (modelo em papel) e que dados ele traz.
6. O que o Produtor precisa levar (NF-e? documento?) e regras de recebimento.
7. Volume típico por RI e quantos Produtores costumam aparecer; quantos chegam sem aviso.
8. Revendas associadas dispostas a expor o cartaz com QR.
9. Logo e cores oficiais para o site e o cartaz.
