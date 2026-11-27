# 08: Assinaturas com o dedo no Check-in

**What to build:** no Check-in do `/admin`, como no Talão, quem entregou (Produtor ou Portador) assina **"Devolvido por"** e o funcionário da ARISBA que recebeu assina **"Recebido por"**, com o dedo na tela (tablet, celular) ou com o mouse. As duas assinaturas ficam gravadas no Comprovante de Devolução e aparecem no `/admin`, na Carteira do Produtor (sem internet) e no PDF. Spec: `../spec.md` (Assinaturas e SIP).

**Blocked by:** 05 (Comprovante de Devolução na Carteira)

**Status:** done (27/11/2026)

- [x] Quadro de assinatura sem biblioteca nova (canvas + Pointer Events), com "Limpar"; alvos de toque ≥ 48px; funciona no tablet, celular e notebook.
- [x] As duas assinaturas são obrigatórias para confirmar o Check-in; o nome de "Devolvido por" é o do Portador quando informado, senão o do Produtor.
- [x] Gravação compacta e validada no servidor (ex.: traço em SVG com tamanho máximo), feita pela RPC de Check-in na mesma transação do Comprovante; ninguém altera depois.
- [x] Assinaturas exibidas no `/admin` (via da ARISBA), na Carteira e no PDF; abrem sem internet na Carteira (vêm junto da linha no IndexedDB).
- [x] Migration nova (colunas + nova versão da RPC); travas estáticas no teste de schema; verificação em Postgres local.
- [x] Testes: domínio do traço (validação/tamanho), serviço do admin (exige as duas, envia à RPC), renderização no Comprovante e no PDF.
- [x] typecheck, lint e test passando.

**Fora deste ticket:** integração com o SIP do Sistema Campo Limpo (inpEV).

## Comments

**27/11/2026 — Implementado.**
- Domínio `src/domain/signature.ts`: traço SVG compacto num quadro fixo 600×200 (só `M`/`L` com inteiros), até 20.000 caracteres; recusa vazio, toque acidental (extensão < 20) e formato estranho.
- `src/components/signature.tsx`: `SignaturePad` (canvas + Pointer Events, `touch-none`, "Limpar", nítido em telas de alta densidade) e `SignatureImage` (SVG).
- Check-in: "Devolvido por — <Portador ou Produtor>" e "Recebido por — <quem está logado>"; as duas obrigatórias.
- `202611270006_receipt_signatures.sql`: colunas `received_signature`/`delivered_signature` (formato + tamanho; antigos ficam null), `is_valid_signature` interna, RPC `check_in_appointment` com 7 parâmetros (a de 5 sai). PGlite 121/121.
- Assinaturas no `/admin` (via da ARISBA) e na folha do Comprovante/PDF (Carteira, offline).
- Após a revisão de código: o banco passou a conferir as mesmas regras do app (pontos dentro do quadro 600×200 e extensão mínima), não só o formato. PGlite 136/136.
