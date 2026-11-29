#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";

// STDOUT é exclusivo para mensagens JSON-RPC do protocolo MCP.
try {
    await serveStdio(() => createServer());
} catch (error) {
    console.error("Falha ao iniciar o servidor MCP:", error?.message ?? String(error));
    process.exitCode = 1;
}
