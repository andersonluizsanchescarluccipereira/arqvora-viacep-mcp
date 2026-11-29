import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const mock = `
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer } from './src/server.js';
import { ViaCepService } from './src/services/viacep.js';
const addr = {cep:'01001-000',logradouro:'Praça da Sé',localidade:'São Paulo',uf:'SP'};
const service = new ViaCepService({
    fetchImpl: async url => Response.json(url.includes('99999999')
        ? {erro:true}
        : url.includes('/SP/') ? [addr] : addr)
});
await serveStdio(() => createServer({service}));
`;

test("handshake, descoberta e chamadas STDIO reais com HTTP simulado", { timeout: 10000 }, async t => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", mock], {
        cwd: new URL("../", import.meta.url), stdio: ["pipe", "pipe", "pipe"]
    });
    const pending = new Map();
    const lines = createInterface({input: child.stdout});
    let nextId = 1;
    let stderr = "";
    child.stderr.on("data", chunk => { stderr += chunk; });
    lines.on("line", line => {
        try {
            const msg = JSON.parse(line);
            const entry = pending.get(msg.id);
            if (entry) {
                pending.delete(msg.id);
                entry.resolve(msg);
            }
        } catch (error) {
            for (const entry of pending.values()) entry.reject(error);
            pending.clear();
        }
    });
    child.on("exit", code => {
        for (const entry of pending.values()) {
            entry.reject(new Error(`Servidor encerrou (${code}): ${stderr}`));
        }
        pending.clear();
    });
    child.on("error", err => {
        for (const entry of pending.values()) entry.reject(err);
        pending.clear();
    });
    t.after(() => {
        lines.close();
        child.stdin.end();
        child.kill();
    });
    function request(method, params = {}) {
        const id = nextId++;
        return new Promise((resolve, reject) => {
            pending.set(id, {resolve, reject});
            child.stdin.write(JSON.stringify({jsonrpc:"2.0", id, method, params}) + "\n");
        });
    }
    function notify(method) {
        child.stdin.write(JSON.stringify({jsonrpc:"2.0", method}) + "\n");
    }
    const hello = await request("initialize", {
        protocolVersion:"2025-11-25", capabilities:{},
        clientInfo:{name:"test-client",version:"1.0.0"}
    });
    assert.equal(hello.result.serverInfo.name, "arqvora-viacep-mcp");
    notify("notifications/initialized");
    const list = await request("tools/list");
    assert.deepEqual(list.result.tools.map(t => t.name).sort(),
        ["consultar_cep","consultar_endereco","verificar_status"]);
    const call = (name, args) => request("tools/call", {name, arguments:args});
    const body = res => JSON.parse(res.result.content[0].text);
    const cep = await call("consultar_cep", {cep:"01001-000"});
    assert.equal(body(cep).cep, "01001-000");
    const endereco = await call("consultar_endereco", {uf:"SP",cidade:"São Paulo",logradouro:"Praça da Sé"});
    assert.equal(body(endereco).quantidade, 1);
    const status = await call("verificar_status", {});
    assert.equal(body(status).status, "disponivel");
    const missing = await call("consultar_cep", {cep:"99999999"});
    assert.equal(missing.result.isError, true);
    assert.equal(body(missing).codigo, "CEP_NOT_FOUND");
    const invalid = await call("consultar_cep", {cep:"abc"});
    assert.ok(invalid.error || invalid.result?.isError);
});
