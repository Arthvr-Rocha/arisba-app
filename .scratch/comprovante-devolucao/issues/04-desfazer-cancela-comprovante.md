# 04: Desfazer Check-in cancela o Comprovante

**What to build:** o Operador ARISBA desfaz um Check-in feito por engano: o Comprovante de Devolução passa a "cancelado" (com quem e quando), não é apagado, e o Agendamento volta a agendado. Um novo Check-in emite outro Comprovante, com número novo. O `/admin` mostra a situação. Spec: `../spec.md` (Emissão — Desfazer); D-15.

**Blocked by:** 03 (Check-in por Grupos de Recebimento emite o Comprovante)

**Status:** done (ACCEPT em 27/11/2026)

- [x] RPC de desfazer (só staff): marca cancelado com quem/quando e volta o Agendamento; recusa se já cancelado ou se não houve Check-in.
- [x] Um Agendamento tem no máximo um Comprovante válido; cancelados ficam no histórico.
- [x] `/admin` mostra válido/cancelado e o número do Comprovante atual.
- [x] Testes: serviço do admin (desfaz, refaz com número novo, recusas), leitura estática da migration.
- [x] typecheck, lint e test passando.

## Comments

**27/11/2026 — Implementado junto com o ticket 03, aguardando ACCEPT/REJECT.**
- RPC `undo_check_in` (só staff): cancela o Comprovante válido com quem/quando (não apaga) e volta o Agendamento; recusa se não está com Check-in. Check-in antigo, de antes do Comprovante, só volta o Agendamento.
- Índice único parcial: no máximo 1 Comprovante válido por Agendamento; cancelados ficam no histórico. Novo Check-in emite número novo.
- `/admin`: confirmação avisa o número que será cancelado; lista mostra o válido atual ou o último cancelado (por quem e quando).
- `202611270004` aplicada no Supabase real em 27/11/2026 e conferida no banco.
