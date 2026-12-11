# Inovatize Mautic MCP Remote

Servidor remoto [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) para integração de assistentes de inteligência artificial com o [Mautic](https://www.mautic.org/).

O projeto permite que clientes MCP, como ChatGPT e outros assistentes compatíveis, interajam com uma instalação do Mautic por meio de ferramentas que utilizam a API REST da plataforma.

Desenvolvido pela [Inovatize](https://inovatize.digital).

---

## Sobre o projeto

O Inovatize Mautic MCP Remote é baseado no projeto Mantic MCP, desenvolvido por Cbrown35, e adaptado para oferecer suporte a conexões remotas utilizando o transporte Streamable HTTP.

A aplicação funciona de maneira independente do Mautic. A comunicação com a plataforma é realizada por meio da API REST e autenticação OAuth2.

Isso permite utilizar o MCP sem instalar plugins adicionais diretamente na instalação do Mautic.

### Principais características

- Compatibilidade com Mautic 7.
- Integração com a API REST do Mautic.
- Autenticação OAuth2.
- Suporte aos endpoints API v1 e v2 do Mautic.
- Transporte MCP via STDIO.
- Transporte MCP remoto via Streamable HTTP.
- Autenticação Bearer Token para conexões HTTP.
- Controle de sessões MCP.
- Limitação de requisições (Rate Limiting).
- Controle de requisições simultâneas.
- Validação de Host e Origin.
- Encerramento gracioso (Graceful Shutdown).
- Execução em Docker.
- Implantação no EasyPanel.

### Ferramentas disponíveis

O servidor disponibiliza ferramentas MCP para interação com diferentes recursos do Mautic, incluindo:

- Contatos
- Empresas
- Campanhas (consulta, criação e atualização; sem exclusão)
- Segmentos (consulta, criação, edição e exclusão)
- E-mails
- Formulários (consulta, submissões, criação, edição e exclusão)
- Landing Pages (consulta, criação e atualização; sem exclusão)
- Ativos
- Categorias
- Tags
- Pontuação de contatos
- Estágios do ciclo de vida
- Campos personalizados
- Notas
- Atividades
- Webhooks
- Relatórios
- Projetos
- Verificação das versões do Mautic e do servidor MCP

A implementação disponibiliza 76 ferramentas MCP.

---

## Arquitetura

O servidor MCP funciona de forma independente da instalação do Mautic.

```text
Cliente MCP
    |
    | Streamable HTTP
    |
    v
Inovatize Mautic MCP Remote
    |
    | OAuth2 + REST API
    |
    v
Mautic 7
```

O cliente MCP realiza requisições HTTP autenticadas ao servidor remoto. O servidor processa as solicitações utilizando as ferramentas disponíveis e consulta ou executa operações na API do Mautic.

### Tecnologias utilizadas

- Node.js 24
- TypeScript
- Model Context Protocol SDK
- Axios
- Mautic REST API
- OAuth2
- Docker

---

## Requisitos

Para executar o projeto:

- Node.js 24 ou superior.
- npm.
- Uma instalação do Mautic com API REST habilitada.
- Credenciais OAuth2 de um aplicativo cadastrado no Mautic.

Para implantação em produção:

- Servidor compatível com Docker.
- Domínio configurado.
- HTTPS habilitado.
- Token de autenticação MCP exclusivo.

---

## Configuração

As configurações são realizadas por meio de variáveis de ambiente.

O arquivo `.env.example` contém um modelo de configuração.

Copie o arquivo:

```bash
cp .env.example .env
```

Configure as variáveis conforme sua instalação.

### 1. Configuração da API do Mautic

```env
MAUTIC_BASE_URL=https://your-mautic-instance.com/api/
MAUTIC_CLIENT_ID=your_client_id_here
MAUTIC_CLIENT_SECRET=your_client_secret_here
MAUTIC_TOKEN_ENDPOINT=https://your-mautic-instance.com/oauth/v2/token
```

**Descrição:**

| Variável | Descrição |
|---|---|
| `MAUTIC_BASE_URL` | Endereço base da API REST do Mautic |
| `MAUTIC_CLIENT_ID` | Client ID do aplicativo OAuth2 |
| `MAUTIC_CLIENT_SECRET` | Client Secret do aplicativo OAuth2 |
| `MAUTIC_TOKEN_ENDPOINT` | Endpoint OAuth2 para obtenção de tokens |

Os endpoints v1 utilizam diretamente a URL configurada em `MAUTIC_BASE_URL`. Os endpoints v2 são derivados automaticamente pela aplicação.

### Ferramenta `mautic_health`

A ferramenta `mautic_health` faz uma chamada autenticada `GET /api/contacts?limit=1` e lê a versão do Mautic no cabeçalho `Mautic-Version` da resposta. Também informa a versão deste servidor MCP. Não requer plugin adicional, mas a credencial OAuth2 precisa ter permissão de leitura de contatos. A API REST padrão não fornece a versão do PHP nem detalhes do banco de dados.

### 2. Configuração do servidor MCP

```env
MCP_TRANSPORT=http
MCP_AUTH_TOKEN=replace_with_a_strong_random_token

HOST=0.0.0.0
PORT=3000
```

| Variável | Padrão | Descrição |
|---|---|---|
| `MCP_TRANSPORT` | `stdio` | Transporte utilizado: `stdio` ou `http` |
| `MCP_AUTH_TOKEN` | - | Token de autenticação para conexões HTTP |
| `HOST` | `0.0.0.0` | Interface de rede utilizada pelo servidor |
| `PORT` | `3000` | Porta HTTP |

Para gerar um token seguro:

```bash
openssl rand -hex 32
```

O token deve ser mantido em segredo e nunca publicado no GitHub.

### 3. Gerenciamento de sessões

```env
MCP_MAX_SESSIONS=100
MCP_SESSION_IDLE_TIMEOUT_MS=1800000
```

| Variável | Padrão | Descrição |
|---|---|---|
| `MCP_MAX_SESSIONS` | `100` | Número máximo de sessões simultâneas |
| `MCP_SESSION_IDLE_TIMEOUT_MS` | `1800000` | Tempo de inatividade antes da expiração da sessão |

O tempo de inatividade é configurado em milissegundos.

O servidor realiza a limpeza periódica de sessões expiradas.

### 4. Controle de acesso

```env
MCP_ALLOWED_HOSTS=mcp.inovatize.digital
MCP_ALLOWED_ORIGINS=
```

| Variável | Descrição |
|---|---|
| `MCP_ALLOWED_HOSTS` | Lista de hosts HTTP autorizados |
| `MCP_ALLOWED_ORIGINS` | Lista de origens autorizadas |

Os valores devem ser separados por vírgula.

A validação de Origin permite requisições sem esse cabeçalho, característica importante para clientes MCP que não utilizam navegadores.

Quando o cabeçalho Origin estiver presente, seu valor deverá corresponder a uma origem autorizada.

### 5. Rate Limiting

```env
MCP_RATE_LIMIT_MAX=300
MCP_RATE_LIMIT_WINDOW_MS=60000
```

| Variável | Padrão | Descrição |
|---|---|---|
| `MCP_RATE_LIMIT_MAX` | `300` | Número máximo de requisições |
| `MCP_RATE_LIMIT_WINDOW_MS` | `60000` | Janela de tempo em milissegundos |

O controle utiliza uma janela deslizante para limitar o volume de requisições.

Quando o limite é atingido, o servidor retorna HTTP 429 (Too Many Requests), acompanhado do cabeçalho `Retry-After`.

### 6. Controle de concorrência

```env
MCP_MAX_CONCURRENT_REQUESTS=20
MCP_MAX_CONCURRENT_PER_SESSION=5
```

| Variável | Padrão | Descrição |
|---|---|---|
| `MCP_MAX_CONCURRENT_REQUESTS` | `20` | Limite global de requisições POST simultâneas |
| `MCP_MAX_CONCURRENT_PER_SESSION` | `5` | Limite de requisições POST simultâneas por sessão |

Esses limites ajudam a controlar a utilização dos recursos do servidor e evitar sobrecarga.

### 7. Timeouts HTTP

```env
HTTP_HEADERS_TIMEOUT_MS=15000
HTTP_REQUEST_TIMEOUT_MS=120000
HTTP_KEEP_ALIVE_TIMEOUT_MS=10000
```

| Variável | Padrão | Descrição |
|---|---|---|
| `HTTP_HEADERS_TIMEOUT_MS` | `15000` | Tempo máximo para recebimento dos cabeçalhos HTTP |
| `HTTP_REQUEST_TIMEOUT_MS` | `120000` | Tempo máximo para recebimento completo da requisição |
| `HTTP_KEEP_ALIVE_TIMEOUT_MS` | `10000` | Tempo de manutenção de conexões HTTP persistentes |

### 8. Encerramento gracioso

```env
SHUTDOWN_TIMEOUT_MS=30000
```

Define o tempo máximo permitido para o encerramento do servidor.

Durante o processo:

1. Novas requisições são rejeitadas.
2. O servidor deixa de aceitar novas conexões.
3. As sessões MCP são encerradas.
4. As conexões HTTP restantes são aguardadas.
5. Se o prazo máximo for atingido, as conexões HTTP restantes são forçadas a fechar.

### 9. Logging

```env
LOG_LEVEL=info
```

Define o nível de registro de logs da aplicação.

---

## Instalação e execução local

Clone o repositório:

```bash
git clone https://github.com/sandrovenezuela/inovatize-mautic-mcp.git

cd inovatize-mautic-mcp
```

Instale as dependências:

```bash
npm install
```

Compile o projeto:

```bash
npm run build
```

Configure o arquivo `.env` com as credenciais do Mautic.

### Executando via STDIO

```env
MCP_TRANSPORT=stdio
```

Execute:

```bash
node build/index.js
```

### Executando via Streamable HTTP

Configure:

```env
MCP_TRANSPORT=http
HOST=0.0.0.0
PORT=3000
MCP_AUTH_TOKEN=seu_token_seguro
```

Execute:

```bash
node --env-file=.env build/index.js
```

O servidor ficará disponível em:

```text
http://localhost:3000/mcp
```

Endpoint de saúde:

```text
http://localhost:3000/health
```

---

## Endpoints HTTP

### Health Check

```http
GET /health
```

Endpoint público utilizado para verificar se a aplicação está funcionando.

Resposta:

```json
{
  "status": "ok"
}
```

### MCP

```http
POST /mcp
```

Endpoint utilizado pelos clientes MCP para comunicação com o servidor.

A autenticação é realizada por meio do cabeçalho:

```http
Authorization: Bearer SEU_TOKEN
```

O servidor utiliza o transporte Streamable HTTP do Model Context Protocol.

As sessões são identificadas pelo cabeçalho `MCP-Session-Id`.

---

## Exemplos de utilização com cURL

Os exemplos abaixo demonstram como testar a comunicação com o servidor MCP.

Defina o endereço e o token:

```bash
MCP_URL="https://mcp.inovatize.digital/mcp"
MCP_TOKEN="seu_token"
```

### 1. Verificar o servidor

```bash
curl -i https://mcp.inovatize.digital/health
```

Resposta esperada:

```http
HTTP/1.1 200 OK
```

```json
{
  "status": "ok"
}
```

### 2. Testar autenticação

Sem token:

```bash
curl -i "$MCP_URL"
```

Resposta esperada:

```http
HTTP/1.1 401 Unauthorized
```

### 3. Inicializar uma sessão MCP

```bash
curl -i -X POST "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": {
        "name": "curl-test",
        "version": "1.0.0"
      }
    }
  }'
```

O servidor deverá retornar uma resposta de inicialização e o cabeçalho `MCP-Session-Id`.

Utilize o identificador retornado nas próximas requisições.

**Observação:** utilize a versão de protocolo negociada na resposta de inicialização nos cabeçalhos das requisições seguintes.

### 4. Listar ferramentas disponíveis

Defina o identificador da sessão:

```bash
SESSION_ID="seu_mcp_session_id"
```

Execute:

```bash
curl -i -X POST "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "MCP-Session-Id: $SESSION_ID" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/list",
    "params": {}
  }'
```

O resultado deverá apresentar a lista de ferramentas MCP disponíveis.

### 5. Encerrar uma sessão

```bash
curl -i -X DELETE "$MCP_URL" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H "MCP-Session-Id: $SESSION_ID"
```

---

## Implantação com Docker

O projeto possui um Dockerfile com estratégia Multi-Stage Build.

A primeira etapa instala as dependências de desenvolvimento e compila o código TypeScript.

A segunda etapa cria a imagem de produção com apenas as dependências necessárias e os arquivos compilados.

Para construir a imagem:

```bash
docker build -t inovatize-mautic-mcp:2.0.3 .
```

Para executar:

```bash
docker run -d \
  --name inovatize-mautic-mcp \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  inovatize-mautic-mcp:2.0.3
```

Verifique os logs:

```bash
docker logs -f inovatize-mautic-mcp
```

---

## Implantação no EasyPanel

O Inovatize Mautic MCP Remote pode ser implantado diretamente no EasyPanel utilizando o repositório GitHub.

### Configuração do serviço

| Parâmetro | Valor |
|---|---|
| Tipo de serviço | App |
| Repositório | `sandrovenezuela/inovatize-mautic-mcp` |
| Branch | `main` |
| Build method | Dockerfile |
| Dockerfile path | `Dockerfile` |
| Porta interna | `3000` |
| Host | `0.0.0.0` |

### Domínio

Configure o domínio:

```text
mcp.inovatize.digital
```

Habilite HTTPS e configure as variáveis de ambiente diretamente no EasyPanel.

Não armazene credenciais reais no repositório GitHub nem diretamente na imagem Docker.

---

## Segurança

O servidor implementa diferentes mecanismos de proteção:

- Autenticação Bearer Token.
- Comparação segura de tokens utilizando `timingSafeEqual`.
- Validação de cabeçalho Host.
- Validação de cabeçalho Origin.
- Limitação de requisições.
- Controle de concorrência global e por sessão.
- Limite de sessões simultâneas.
- Expiração de sessões inativas.
- Limite de tamanho do corpo das requisições.
- Timeouts HTTP.
- Encerramento gracioso.

### Recomendações para produção

1. Utilize HTTPS em todas as conexões externas.
2. Gere um token MCP forte e exclusivo.
3. Não compartilhe credenciais OAuth2.
4. Restrinja os hosts e as origens autorizadas.
5. Utilize os limites de requisições adequados à capacidade da VPS.
6. Mantenha Node.js e as dependências atualizados.
7. Não publique arquivos `.env` no GitHub.

### Gerenciamento de sessões

As sessões MCP são armazenadas em memória.

Isso significa que:

- Reiniciar o servidor encerra as sessões existentes.
- Os clientes precisam inicializar novas sessões após uma reinicialização.
- A implementação atual utiliza um único processo de aplicação.

Não utilize múltiplas réplicas independentes sem implementar previamente um mecanismo compartilhado de gerenciamento de sessões.

---

## Desenvolvimento

Para acompanhar alterações no código TypeScript:

```bash
npm run watch
```

Para compilar:

```bash
npm run build
```

Para executar o MCP Inspector:

```bash
npm run inspector
```

---

## Licença e créditos

Este projeto é baseado no Mantic MCP, desenvolvido por Cbrown35.

A implementação remota, as adaptações e os recursos adicionais são mantidos pela Inovatize.

Consulte o repositório original e sua licença para informações sobre os termos de distribuição e atribuição:

https://github.com/Cbrown35/mantic-mcp

---

## Inovatize

A Inovatize oferece soluções de hospedagem, implementação e consultoria especializada em Mautic.

Site: https://inovatize.digital

Blog: https://inovatize.digital/blog

**Inovatize — Automação de Marketing com Mautic.**
