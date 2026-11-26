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
Pessoa da ARISBA que gerencia RIs e faz o Check-in; hoje é uma só, a gerente da unidade.
_Avoid_: Admin (fora do código), funcionário, gerente (como nome do papel)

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
Aviso do Produtor de que levará embalagens a um RI ou à Unidade Fixa numa data, com a previsão por categoria.
_Avoid_: Reserva, inscrição

**Check-in**:
Registro, pelo Operador ARISBA, de que o Produtor entregou as embalagens, com os volumes reais por categoria.
_Avoid_: Baixa, recebimento (como ação)

**Tríplice Lavagem**:
Lavagem obrigatória das embalagens rígidas laváveis (ou lavagem sob pressão), seguida da perfuração do fundo.

**Comprovante de Devolução**:
Documento emitido pela ARISBA no Check-in que prova a entrega (data, local, volumes por categoria); deve ficar acessível por no mínimo 1 ano para a ADAB.
_Avoid_: Recibo, ticket

**Comprovante Anexado**:
Foto ou PDF de uma prova de entrega feita fora do app (outra unidade, RI da ADAB, papel antigo), enviado pelo próprio Produtor.
_Avoid_: Comprovante (sem qualificador), upload

**Código de Verificação**:
Código único de um Comprovante de Devolução que permite à ADAB conferir sua autenticidade.
_Avoid_: Protocolo, número do comprovante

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
