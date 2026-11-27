# 06: Verificação pública e QR

**What to build:** o Comprovante de Devolução na Carteira mostra um QR (gerado no aparelho, sem internet) que abre `/verificar/<código>`. A página abre sem login e mostra só: situação (válido/cancelado), data, local, volumes por Grupo de Recebimento, iniciais e município do Produtor e Número do Comprovante. Código inexistente mostra "comprovante não encontrado". Spec: `../spec.md` (Verificação pública, Carteira — QR); D-5.

**Blocked by:** 05 (Comprovante de Devolução na Carteira)

**Status:** done (27/11/2026)

- [x] RPC pública (anon) por Código de Verificação, retorno sem CPF/CNPJ, telefone, nome completo nem Portador; mesmo formato para não encontrado.
- [x] Página `/verificar/<código>` fora do matcher de auth; Service Worker não guarda dados dessa página.
- [x] Gerador de QR offline: decidir código próprio pequeno vs. dependência, com justificativa registrada (CLAUDE.md §6.4).
- [x] Testes: renderização válido/cancelado/não encontrado sem dados proibidos no HTML; leitura estática da migration (grant ao anon, colunas do retorno).
- [x] Passo manual no handoff: com a chave anon, a verificação não vaza dados.
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — Mantido (decisão da gerente).** A fiscalização aceita a nota de devolução do SIP (inpEV) **ou** o Comprovante da ARISBA; o QR e a página `/verificar` continuam provando o Comprovante do app. Sem integração com o SIP.

**27/11/2026 — Implementado.**
- `202611270007_verify_return_receipt.sql`: RPC `verify_return_receipt` (SECURITY DEFINER, STABLE, única aberta a `anon`) devolve só situação, número, data, local, linhas, iniciais (`name_initials`, interna) e município; não encontrado = `{found: false}`. Aceita o código sem traços, em minúsculas e com O/I/L no lugar de 0/1.
- Página pública `/verificar/<código>` (fora do login no `routing.ts`, `noindex`, dinâmica; o Service Worker não guarda).
- QR gerado no aparelho com **`qrcode-generator@2.0.4`** (MIT, sem dependências, versão travada). Justificativa (CLAUDE.md §6.4): a correção de erro e as máscaras do QR são delicadas; um gerador próprio arriscaria QR ilegível. O teste decodifica o QR gerado com o ZXing que o projeto já usa no scanner de NF-e.
- QR e Código de Verificação no cartão da Carteira e na folha/PDF.
- PGlite 132/132.
- Após a revisão de código: o QR usa sempre o endereço de produção definido no build (`NEXT_PUBLIC_APP_ORIGIN`), nunca o de um preview ou localhost.
