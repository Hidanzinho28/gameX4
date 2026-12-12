# GameX com Torviko

Na Vercel, cadastre TORVIKO_API_KEY com a chave de produção tvk_live_.
A chave precisa das permissões payments:write e payments:read.
Salve a variável e faça um novo deploy. Nenhuma chave deve entrar no GitHub.

Use o mesmo projeto Vercel, com output public e build npm run build.
A chave tvk_test_ é para testes e o checkout identifica esse ambiente.

A integração cria Pix em POST /payments e consulta GET /payments/{id}.
O checkout pede telefone com DDD, e-mail e usuário Roblox. O usuário Roblox preenche customer.name na Torviko. O telefone fica nos metadados do pedido. Os valores vêm de lib/catalog.cjs.
O total permitido pela Torviko é de R$ 1 a R$ 500 por cobrança.
QR Code e Copia e Cola usam o código devolvido pela API.
A confirmação exige consulta autenticada e valida ID, valor, ambiente e metadata.
Novas tentativas sem QR salvo podem gerar outra cobrança, conforme solicitado.
Cada criação envia Idempotency-Key. Cliques durante a requisição ficam bloqueados.

Pedidos anteriores à migração devem ser conferidos no painel PurinCash.
Os recibos e o armazenamento do checkout Torviko são separados dos antigos.
A entrega dos produtos continua a cargo da equipe GameX.
Não há envio automático de Robux ou e-mail. A confirmação na tela depende de o checkout estar aberto.
Não é necessário configurar webhook para esse acompanhamento por consulta.

Diagnóstico em /api/health informa se a chave está cadastrada, sem testar sua validade.
Documentação https://docs.torviko.com.br/
Painel https://app.torviko.com.br/dashboard
