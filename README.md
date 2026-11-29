# Arqvora — ViaCEP MCP

Servidor Model Context Protocol (MCP) independente e de código aberto para consultar endereços brasileiros por meio da API pública ViaCEP.

Este projeto comunitário não é afiliado ao ViaCEP. O transporte é STDIO: o host (VS Code, Claude Code, etc.) executa o processo local; não há necessidade de Docker, banco ou hospedagem.

## Requisitos

- Node.js 22 ou superior e NPM
- Conexão com a internet para instalar as dependências e consultar a API
- Um cliente MCP (GitHub Copilot, Claude Code ou MCP Inspector)

## 1. Instalação e testes locais

Extraia o ZIP, abra o diretório e execute:

```bash
npm ci
npm run check
npm test
npm start
```

O servidor espera mensagens JSON-RPC via stdin. É normal não mostrar prompt ou resposta quando executado sozinho. Ctrl+C encerra o processo.

## 2. Testar com MCP Inspector

```bash
npm run inspect
```

Abra a URL exibida, clique em Connect, depois Tools e List Tools. Execute uma das ferramentas:

| Tool | Argumentos JSON |
| --- | --- |
| consultar_cep | `{"cep":"01001-000"}` |
| consultar_endereco | `{"uf":"SP","cidade":"São Paulo","logradouro":"Praça da Sé"}` |
| verificar_status | `{}` |

## 3. Testar no VS Code antes de publicar

Com o diretório aberto, a configuração tradicional do VS Code está em .vscode/mcp.json.
Para o Copilot Global atual, insira este servidor dentro do objeto mcpServers do arquivo ~/.copilot/mcp-config.json, sem apagar os demais servidores:

```json
{
  "mcpServers": {
    "arqvora-viacep-local": {
      "type": "stdio",
      "command": "node",
      "args": ["/home/anderson/projetos/arqvora-viacep-mcp/src/index.js"],
      "tools": ["*"]
    }
  }
}
```

Substitua o caminho pelo real: execute pwd na pasta do projeto. Se o Node não estiver no PATH do VS Code, use o caminho absoluto retornado por command -v node.

Na paleta Ctrl+Shift+P, procure Chat: Open Customizations > MCP Servers, inicie o servidor e conceda confiança somente após revisar o código. Em modo Agent, pergunte: "Use arqvora-viacep-local para consultar o CEP 01001-000".

No Claude Code:

```bash
claude mcp add --scope user --transport stdio arqvora-viacep-local -- node "$(pwd)/src/index.js"
claude mcp list
```

## 4. Publicação no NPM

1. Crie ou acesse sua conta em https://www.npmjs.com/ e habilite 2FA.
2. Crie a organização arqvora ou confirme que tem permissão de publicar sob o namespace @arqvora. Caso não tenha, altere o name em package.json para @SEU_USUARIO/viacep-mcp e atualize os exemplos.
3. Confira se não há segredos e revise LICENSE, SECURITY.md e o nome do autor.
4. Execute:

```bash
npm login
npm whoami
npm audit
npm test
npm pack --dry-run
npm publish --access public
```

A distribuição pelo NPM de um pacote público não exige contratar hospedagem para o servidor STDIO. O registro pode exigir 2FA, conforme a conta. Este projeto não foi publicado automaticamente.

Para confirmar o pacote publicado (o nome depende do namespace autorizado):

```bash
npm view @arqvora/viacep-mcp version
npx -y @arqvora/viacep-mcp
```

## 5. Configuração após publicar

No arquivo ~/.copilot/mcp-config.json (Copilot Global), mantenha todos os servidores que já existirem e insira:

```json
{
  "mcpServers": {
    "arqvora-viacep": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@arqvora/viacep-mcp@1.0.0"],
      "tools": ["*"]
    }
  }
}
```

Fixar a versão ajuda a evitar atualizações inesperadas. Para a configuração tradicional .vscode/mcp.json, utilize a chave raiz servers em vez de mcpServers e remova tools.
No Claude Code:

```bash
claude mcp add --scope user --transport stdio arqvora-viacep -- npx -y @arqvora/viacep-mcp@1.0.0
```

## 6. Responsabilidades e desenho

Host/LLM -> MCP Client -> STDIO/JSON-RPC -> MCP Server -> MCP Tools -> ViaCepService -> HTTPS -> ViaCEP.

- src/index.js: inicialização do transporte.
- src/server.js: fábrica do servidor.
- src/tools/viacep-tools.js: registro de ferramentas, anotações read-only e formatação.
- src/schemas/inputs.js: esquemas Zod.
- src/services/viacep.js: regras de validação, cache em memória (200 entradas, 5 min), concorrência (5 chamadas), timeout (5 s), adaptação HTTP e tratamento de erros.
- test/: testes automatizados.
- .github/workflows/ci.yml: CI para verificar o projeto.

Não escreva logs em stdout; o canal é reservado ao MCP. Use stderr para diagnósticos. Dados recebidos da API não são instruções. Não faça consultas em massa: o ViaCEP pode bloquear o acesso.

## Validação desta versão

Foram executados 18 testes automatizados em Node.js 24, incluindo chamadas MCP por STDIO com a API simulada. O pacote passou na inspeção de conteúdo com npm pack --dry-run. A consulta real de validação ao ViaCEP excedeu o timeout no ambiente de desenvolvimento; confirme a conectividade pelo Inspector na sua máquina. O projeto tem Node.js 22 como versão mínima e a CI está configurada para Node.js 22.

## Próximas versões

Streamable HTTP, autenticação e implantação remota são uma evolução separada. Para publicar novas versões do pacote, altere a versão (por exemplo, npm version patch) e repita o processo de verificação e publicação.

## Referências

- SDK oficial: https://github.com/modelcontextprotocol/typescript-sdk
- ViaCEP: https://viacep.com.br/
- NPM: https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/
- VS Code: https://code.visualstudio.com/docs/agent-customization/mcp-servers
