import test from "node:test";
import assert from "node:assert/strict";
import { ViaCepService, normalizeCep, normalizeAddress } from "../src/services/viacep.js";

const address = {
    cep: "01001-000",
    logradouro: "Praça da Sé",
    bairro: "Sé",
    localidade: "São Paulo",
    uf: "SP",
    unexpected: "do not expose"
};

function setup(handler = () => Response.json(address), options = {}) {
    const calls = [];
    const service = new ViaCepService({
        ...options,
        fetchImpl: async (url, init) => {
            calls.push({ url, init });
            return handler(url, init);
        }
    });
    return { service, calls };
}

test("aceita CEP com e sem hífen", () => {
    assert.equal(normalizeCep("01001-000"), "01001000");
    assert.equal(normalizeCep("01001000"), "01001000");
    assert.equal(normalizeCep(" 01001-000 "), "01001000");
});

test("rejeita CEP malformado antes de acessar a API", async () => {
    const { service, calls } = setup();
    for (const input of ["0100", "abcdef12", "01001/000", "010010000", 1001000]) {
        await assert.rejects(service.lookupCep(input), { code: "INVALID_CEP" });
    }
    assert.equal(calls.length, 0);
});

test("consulta CEP e filtra campos inesperados", async () => {
    const { service, calls } = setup();
    const result = await service.lookupCep("01001-000");
    assert.equal(result.cep, "01001-000");
    assert.equal(result.unexpected, undefined);
    assert.equal(calls[0].url, "https://viacep.com.br/ws/01001000/json/");
    assert.equal(calls[0].init.redirect, "error");
});

test("rejeita CEP inexistente com erro booleano ou texto", async () => {
    for (const erro of [true, "true"]) {
        const { service } = setup(() => Response.json({ erro }));
        await assert.rejects(service.lookupCep("99999999"), { code: "CEP_NOT_FOUND" });
    }
});

test("consulta endereço com segmentos codificados", async () => {
    const { service, calls } = setup(() => Response.json([address]));
    const result = await service.lookupAddress("sp", "São Paulo", "Praça da Sé");
    assert.equal(result.length, 1);
    assert.equal(calls[0].url,
        "https://viacep.com.br/ws/SP/S%C3%A3o%20Paulo/Pra%C3%A7a%20da%20S%C3%A9/json/");
});

test("rejeita UF inválida e segmentos maliciosos", () => {
    assert.throws(() => normalizeAddress("XX", "São Paulo", "Rua A"), { code: "INVALID_UF" });
    assert.throws(() => normalizeAddress("SP", "SP", "Rua A"), { code: "INVALID_ADDRESS" });
    assert.throws(() => normalizeAddress("SP", "São Paulo", "../admin"), { code: "INVALID_ADDRESS" });
});

test("endereço não encontrado retorna lista vazia", async () => {
    const { service } = setup(() => Response.json([]));
    assert.deepEqual(await service.lookupAddress("SP", "São Paulo", "Rua exemplo"), []);
});

test("limita resultados a 50 endereços", async () => {
    const { service } = setup(() => Response.json(Array(60).fill(address)));
    assert.equal((await service.lookupAddress("SP", "São Paulo", "Rua exemplo")).length, 50);
});

test("trata erro HTTP", async () => {
    const { service } = setup(() => new Response("", { status: 503 }));
    await assert.rejects(service.lookupCep("01001000"), { code: "HTTP_ERROR" });
});

test("trata JSON inválido e formato inesperado", async () => {
    const invalidJson = setup(() => new Response("not json"));
    await assert.rejects(invalidJson.service.lookupCep("01001000"), { code: "INVALID_RESPONSE" });
    const invalidShape = setup(() => Response.json({ uf: "SP" }));
    await assert.rejects(invalidShape.service.lookupCep("01001000"), { code: "INVALID_RESPONSE" });
});

test("trata falha de conexão e timeout", async () => {
    for (const [error, code] of [
        [new TypeError("failed"), "UNAVAILABLE"],
        [new DOMException("timeout", "TimeoutError"), "TIMEOUT"]
    ]) {
        const { service } = setup(() => { throw error; });
        await assert.rejects(service.lookupCep("01001000"), { code });
    }
});

test("cache reutiliza consulta e expira", async () => {
    let time = 0;
    const { service, calls } = setup(undefined, { now: () => time, ttlMs: 100 });
    const first = await service.lookupCep("01001000");
    first.cep = "changed";
    assert.equal((await service.lookupCep("01001-000")).cep, "01001-000");
    assert.equal(calls.length, 1);
    time = 101;
    await service.lookupCep("01001000");
    assert.equal(calls.length, 2);
});

test("cache tem tamanho limitado", async () => {
    const { service, calls } = setup(undefined, { maxEntries: 1 });
    await service.lookupCep("01001000");
    await service.lookupCep("01001001");
    await service.lookupCep("01001000");
    assert.equal(calls.length, 3);
});

test("agrupa chamadas idênticas em andamento", async () => {
    const { service, calls } = setup();
    await Promise.all([service.lookupCep("01001000"), service.lookupCep("01001-000")]);
    assert.equal(calls.length, 1);
});

test("limita concorrência de consultas distintas", async () => {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const { service } = setup(async () => { await pending; return Response.json(address); },
        { maxConcurrent: 1 });
    const first = service.lookupCep("01001000");
    await assert.rejects(service.lookupCep("01001001"), { code: "BUSY" });
    release();
    await first;
});

test("status ignora o cache e verifica a API", async () => {
    const { service, calls } = setup();
    await service.lookupCep("01001000");
    const status = await service.checkStatus();
    assert.equal(status.status, "disponivel");
    assert.equal(calls.length, 2);
});

test("status indisponível retorna erro", async () => {
    const { service } = setup(() => new Response("", { status: 503 }));
    await assert.rejects(service.checkStatus(), { code: "HTTP_ERROR" });
});
