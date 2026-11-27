# 06: Verificação pública e QR

**What to build:** o Comprovante de Devolução na Carteira mostra um QR (gerado no aparelho, sem internet) que abre `/verificar/<código>`. A página abre sem login e mostra só: situação (válido/cancelado), data, local, volumes por Grupo de Recebimento, iniciais e município do Produtor e Número do Comprovante. Código inexistente mostra "comprovante não encontrado". Spec: `../spec.md` (Verificação pública, Carteira — QR); D-5.

**Blocked by:** 05 (Comprovante de Devolução na Carteira)

**Status:** ready-for-agent

- [ ] RPC pública (anon) por Código de Verificação, retorno sem CPF/CNPJ, telefone, nome completo nem Portador; mesmo formato para não encontrado.
- [ ] Página `/verificar/<código>` fora do matcher de auth; Service Worker não guarda dados dessa página.
- [ ] Gerador de QR offline: decidir código próprio pequeno vs. dependência, com justificativa registrada (CLAUDE.md §6.4).
- [ ] Testes: renderização válido/cancelado/não encontrado sem dados proibidos no HTML; leitura estática da migration (grant ao anon, colunas do retorno).
- [ ] Passo manual no handoff: com a chave anon, a verificação não vaza dados.
- [ ] typecheck, lint e test passando.

## Comments

**27/11/2026 — Mantido (decisão da gerente).** A fiscalização aceita a nota de devolução do SIP (inpEV) **ou** o Comprovante da ARISBA; o QR e a página `/verificar` continuam provando o Comprovante do app. Sem integração com o SIP.
