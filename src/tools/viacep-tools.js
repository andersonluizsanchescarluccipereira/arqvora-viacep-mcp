import { cepInput, addressInput, emptyInput } from "../schemas/inputs.js";
import { ViaCepError } from "../services/viacep.js";

const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true
};

function result(data) {
    return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
    };
}

function failure(error) {
    const message = error instanceof ViaCepError
        ? { codigo: error.code, mensagem: error.message }
        : { codigo: "INTERNAL_ERROR", mensagem: "Falha interna na consulta." };
    return { ...result(message), isError: true };
}

const safe = (fn) => async (args) => {
    try {
        return result(await fn(args));
    } catch (error) {
        return failure(error);
    }
};

export function registerViaCepTools(server, service) {
    server.registerTool("consultar_cep", {
        description: "Consulta endereço brasileiro pelo CEP na API ViaCEP.",
        inputSchema: cepInput,
        annotations
    }, safe(({ cep }) => service.lookupCep(cep)));

    server.registerTool("consultar_endereco", {
        description: "Busca CEPs por UF, cidade e logradouro. Retorna até 50 endereços.",
        inputSchema: addressInput,
        annotations
    }, safe(async ({ uf, cidade, logradouro }) => {
        const enderecos = await service.lookupAddress(uf, cidade, logradouro);
        return { quantidade: enderecos.length, enderecos };
    }));

    server.registerTool("verificar_status", {
        description: "Testa em tempo real se o ViaCEP responde a uma consulta conhecida.",
        inputSchema: emptyInput,
        annotations
    }, safe(() => service.checkStatus()));
}
