# 08: Assinaturas com o dedo no Check-in

**What to build:** no Check-in do `/admin`, como no Talão, quem entregou (Produtor ou Portador) assina **"Devolvido por"** e o funcionário da ARISBA que recebeu assina **"Recebido por"**, com o dedo na tela (tablet, celular) ou com o mouse. As duas assinaturas ficam gravadas no Comprovante de Devolução e aparecem no `/admin`, na Carteira do Produtor (sem internet) e no PDF. Spec: `../spec.md` (Assinaturas e SIP).

**Blocked by:** 05 (Comprovante de Devolução na Carteira)

**Status:** ready-for-agent

- [ ] Quadro de assinatura sem biblioteca nova (canvas + Pointer Events), com "Limpar"; alvos de toque ≥ 48px; funciona no tablet, celular e notebook.
- [ ] As duas assinaturas são obrigatórias para confirmar o Check-in; o nome de "Devolvido por" é o do Portador quando informado, senão o do Produtor.
- [ ] Gravação compacta e validada no servidor (ex.: traço em SVG com tamanho máximo), feita pela RPC de Check-in na mesma transação do Comprovante; ninguém altera depois.
- [ ] Assinaturas exibidas no `/admin` (via da ARISBA), na Carteira e no PDF; abrem sem internet na Carteira (vêm junto da linha no IndexedDB).
- [ ] Migration nova (colunas + nova versão da RPC); travas estáticas no teste de schema; verificação em Postgres local.
- [ ] Testes: domínio do traço (validação/tamanho), serviço do admin (exige as duas, envia à RPC), renderização no Comprovante e no PDF.
- [ ] typecheck, lint e test passando.

**Fora deste ticket:** integração com o SIP do Sistema Campo Limpo (inpEV).
