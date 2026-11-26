# Briefing — Site institucional da ARISBA

Para o agente que for construir o site (projeto separado deste repositório). Decisão D-7 de `docs/plano-finalizacao.md`. Vocabulário: `GLOSSARY.md` deste repositório.

## Objetivo

Ser o **canal oficial público** da ARISBA, que hoje não tem site nem redes encontrados na internet, e levar o Produtor para o app (cadastro e Agendamento).

## Público

- **Produtor rural** do Sul da Bahia, muitas vezes no celular, com internet fraca no campo. Linguagem simples, letras grandes, alvos de toque ≥ 48px.
- **Revendas** associadas (imprimem o cartaz com QR).
- **ADAB, prefeituras e imprensa** (contato e calendário).

## Conteúdo (páginas)

1. **Início**: o que é a ARISBA e o Sistema Campo Limpo; por que devolver (lei, Prazo de Devolução de 365 dias, multa da ADAB); botão principal "Abrir o app".
2. **Onde e quando entregar**: Unidade Fixa (endereço, horário, mapa, contato) e próximos RIs (município, local, data, horário).
3. **Como preparar as embalagens**: Tríplice Lavagem, perfuração do fundo, separação nas 3 categorias (laváveis, não laváveis, tampas e secundárias). Pode linkar o Guia offline do app (`/guia`).
4. **Comprovante**: o que é o Comprovante de Devolução, guarda por 1 ano, como a ADAB confere (link para `/verificar` do app).
5. **Para Revendas**: baixar o cartaz com QR para o balcão.
6. **Contato**: telefone/WhatsApp, e-mail, endereço.

## Integração com o app

- O app é a fonte da verdade: cadastro, Agendamento, Carteira e Check-in ficam **só no app**. O site não tem login nem guarda dados de Produtor.
- Calendário de RIs: no início, editado à mão no site. Ler direto do app exigiria um endpoint público novo (decidir depois, não antecipar).
- Links: `https://<domínio-do-app>/` (entrar/criar conta), `/guia`, `/verificar/<código>`.

## Restrições

- Leve e rápido em 3G; sem dependências pesadas; funciona sem JavaScript para o conteúdo principal.
- Sem rastreadores de terceiros; sem coleta de dados pessoais.
- Dados reais: Unidade Fixa (endereço, horário, telefone, e-mail) em `src/lib/agenda/fixed-unit.ts` do app; logo em `public/brand/arisba-logo.png`; calendário de RIs vem da ARISBA (Anexo A do plano) — não inventar.
