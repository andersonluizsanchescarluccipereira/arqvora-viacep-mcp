import { McpServer } from "@modelcontextprotocol/server";
import { ViaCepService } from "./services/viacep.js";
import { registerViaCepTools } from "./tools/viacep-tools.js";

export function createServer({ service = new ViaCepService() } = {}) {
    const server = new McpServer({
        name: "arqvora-viacep-mcp",
        version: "1.0.0"
    });
    registerViaCepTools(server, service);
    return server;
}
