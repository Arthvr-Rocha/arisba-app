# ARISBA Campo Limpo

Logística reversa de embalagens vazias de defensivos agrícolas no Sul da Bahia: liga o produtor rural à ARISBA para devolver embalagens no prazo legal e guardar a prova da devolução.

## Organizações

**ARISBA**:
Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia; opera o recebimento de embalagens na região.

**Revenda**:
Loja associada à ARISBA que vende o defensivo e emite a NF-e ao produtor. Não usa o app; é canal de divulgação.
_Avoid_: Loja, revendedor (como usuário)

**ADAB**:
Agência de Defesa Agropecuária da Bahia; fiscaliza se o produtor devolveu as embalagens.
_Avoid_: Fiscalização (como nome do órgão). Na interface do app, não citar a ADAB: usar "órgãos de fiscalização" (pedido da ARISBA).

**inpEV**:
Instituto que gere o Sistema Campo Limpo e dá a destinação final às embalagens recebidas.

## Pessoas

**Produtor**:
Pessoa que comprou defensivo e precisa devolver as embalagens vazias.
_Avoid_: Agricultor, cliente, usuário

**Operador ARISBA**:
Pessoa da ARISBA que recebe embalagens: vê todos os Agendamentos (Unidade Fixa e RIs) e faz e desfaz Check-in. Hoje são dois: a gerente e o encarregado da unidade.
_Avoid_: Admin (fora do código), funcionário, recebedor

**Gestor ARISBA**:
Operador ARISBA que também cria e edita RIs, cancela Agendamentos e exporta a planilha de Agendamentos. Hoje é a gerente.
_Avoid_: Admin (fora do código), gerente (como nome do papel)

**Portador**:
Pessoa que entrega as embalagens em nome do Produtor (ex.: funcionário da fazenda); no Talão, "Devolvido por".
_Avoid_: Entregador, motorista

## Devolução

**Prazo de Devolução**:
Data-limite para devolver as embalagens: 365 dias após a emissão da NF-e de compra.
_Avoid_: Vencimento da nota

**Unidade Fixa**:
Posto permanente de recebimento da ARISBA, em Ilhéus.
_Avoid_: Central, sede

**RI (Recebimento Itinerante)**:
Ação de recebimento com data, horário e local definidos num município, mais perto do produtor.
_Avoid_: Evento, mutirão, coleta

**Agendamento**:
Aviso do Produtor de que levará embalagens a um RI ou à Unidade Fixa numa data, com a previsão por Categoria de Embalagem.
_Avoid_: Reserva, inscrição

**Categoria de Embalagem**:
Uma das 3 categorias simples da previsão do Agendamento: laváveis, não laváveis, tampas e secundárias. Só previsão, em unidades; não se compara categoria a categoria com o Check-in.

**Grupo de Recebimento**:
Um dos 3 grupos do Talão em que o Check-in registra o que chegou: laváveis não contaminadas (PEAD, COEX, metal, tampas, em unidades por volume ou em kg), laváveis contaminadas (PEAD, COEX, metal, em unidades ou em kg) e não laváveis contaminadas (plástico flexível, papelão, tratamento de sementes, em kg).
_Avoid_: Categoria (para o que foi recebido)

**Check-in**:
Registro, pelo Operador ARISBA, de que o Produtor entregou as embalagens, com os volumes reais por Grupo de Recebimento; emite o Comprovante de Devolução. Desfazer o Check-in cancela o Comprovante, sem apagá-lo.
_Avoid_: Baixa, recebimento (como ação)

**Tríplice Lavagem**:
Lavagem obrigatória das embalagens rígidas laváveis (ou lavagem sob pressão), seguida da perfuração do fundo.

**Comprovante de Devolução**:
Documento emitido pela ARISBA no Check-in que prova a entrega (data, local, volumes por Grupo de Recebimento); versão digital do Talão, com duas vias: a do Produtor, na Carteira, e a da ARISBA, o próprio registro no /admin. Deve ficar acessível por no mínimo 1 ano para os órgãos de fiscalização.
_Avoid_: Recibo, ticket

**Comprovante Anexado**:
Foto ou PDF de uma prova de entrega feita fora do app (outra unidade, RI da ADAB, papel antigo), enviado pelo próprio Produtor.
_Avoid_: Comprovante (sem qualificador), upload

**Código de Verificação**:
Código único e difícil de adivinhar de um Comprovante de Devolução, no QR, que permite aos órgãos de fiscalização conferir sua autenticidade.
_Avoid_: Protocolo

**Número do Comprovante**:
Número sequencial legível de um Comprovante de Devolução (ex.: ARISBA-2026-000123), para citar em conversa. Não serve para verificar.
_Avoid_: Protocolo, Código de Verificação

**Talão**:
Bloco de papel em duas vias (Produtor e ARISBA) usado hoje no recebimento; modelo do Comprovante de Devolução. No Piloto continua para quem não tem o app.
_Avoid_: Recibo, nota de devolução

**Carteira de Comprovantes**:
Lugar do app onde o Produtor guarda seus Comprovantes de Devolução e Comprovantes Anexados, disponível sem internet.
_Avoid_: Pasta, arquivo

**Entrega Avulsa**:
Entrega num RI ou na Unidade Fixa sem Agendamento prévio.
_Avoid_: Entrega sem cadastro, walk-in

**Piloto**:
Primeiro uso real do app num RI com poucos Produtores convidados, para validar o ciclo completo antes da expansão.

## Nota fiscal

**chNFe**:
Chave de acesso de 44 dígitos da NF-e, lida da DANFE.
_Avoid_: Código da nota, número da nota
