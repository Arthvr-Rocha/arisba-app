# 04: Desfazer Check-in cancela o Comprovante

**What to build:** o Operador ARISBA desfaz um Check-in feito por engano: o Comprovante de Devolução passa a "cancelado" (com quem e quando), não é apagado, e o Agendamento volta a agendado. Um novo Check-in emite outro Comprovante, com número novo. O `/admin` mostra a situação. Spec: `../spec.md` (Emissão — Desfazer); D-15.

**Blocked by:** 03 (Check-in por Grupos de Recebimento emite o Comprovante)

**Status:** ready-for-agent

- [ ] RPC de desfazer (só staff): marca cancelado com quem/quando e volta o Agendamento; recusa se já cancelado ou se não houve Check-in.
- [ ] Um Agendamento tem no máximo um Comprovante válido; cancelados ficam no histórico.
- [ ] `/admin` mostra válido/cancelado e o número do Comprovante atual.
- [ ] Testes: serviço do admin (desfaz, refaz com número novo, recusas), leitura estática da migration.
- [ ] typecheck, lint e test passando.
