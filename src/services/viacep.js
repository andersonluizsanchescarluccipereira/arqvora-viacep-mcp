// A API pública é a única origem de dados permitida.
const BASE = "https://viacep.com.br/ws/";
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const FIELDS = [
    "cep", "logradouro", "complemento", "unidade", "bairro",
    "localidade", "uf", "estado", "regiao", "ibge", "gia", "ddd", "siafi"
];

export class ViaCepError extends Error {
    constructor(code, message) {
        super(message);
        this.name = "ViaCepError";
        this.code = code;
    }
}

export function normalizeCep(cep) {
    if (typeof cep !== "string" || !/^\d{5}-?\d{3}$/.test(cep.trim())) {
        throw new ViaCepError("INVALID_CEP", "Informe um CEP com oito dígitos, como 01001-000.");
    }
    return cep.trim().replace("-", "");
}

export function normalizeAddress(uf, cidade, logradouro) {
    const state = typeof uf === "string" ? uf.trim().toUpperCase() : "";
    if (!UFS.has(state)) {
        throw new ViaCepError("INVALID_UF", "Informe uma UF brasileira válida, como SP.");
    }
    const validate = (value, field) => {
        if (typeof value !== "string") {
            throw new ViaCepError("INVALID_ADDRESS", field + " deve ser um texto.");
        }
        const clean = value.trim().replace(/\s+/gu, " ");
        if (clean.length < 3 || clean.length > 150 || !/[\p{L}\p{N}]/u.test(clean) ||
                /[\p{Cc}\/\\?#]/u.test(clean)) {
            throw new ViaCepError("INVALID_ADDRESS", field + " deve ter entre 3 e 150 caracteres válidos.");
        }
        return clean;
    };
    return [state, validate(cidade, "Cidade"), validate(logradouro, "Logradouro")];
}

function cleanAddress(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        typeof data.cep !== "string" || !/^\d{5}-?\d{3}$/.test(data.cep) ||
        typeof data.uf !== "string" || !UFS.has(data.uf)) {
        throw new ViaCepError("INVALID_RESPONSE", "O ViaCEP retornou um endereço inesperado.");
    }
    return Object.fromEntries(FIELDS
        .filter(key => typeof data[key] === "string")
        .map(key => [key, data[key]]));
}

export class ViaCepService {
    #cache = new Map();
    #inflight = new Map();
    #fetch;
    #timeout;
    #ttl;
    #maxEntries;
    #maxConcurrent;
    #now;

    constructor({ fetchImpl = globalThis.fetch, timeoutMs = 5000, ttlMs = 300000,
        maxEntries = 200, maxConcurrent = 5, now = Date.now } = {}) {
        this.#fetch = fetchImpl;
        this.#timeout = timeoutMs;
        this.#ttl = ttlMs;
        this.#maxEntries = maxEntries;
        this.#maxConcurrent = maxConcurrent;
        this.#now = now;
    }

    async #request(path, transform, { bypassCache = false } = {}) {
        const cached = this.#cache.get(path);
        if (!bypassCache && cached && cached.expiresAt > this.#now()) {
            this.#cache.delete(path);
            this.#cache.set(path, cached);
            return structuredClone(cached.value);
        }
        if (cached && cached.expiresAt <= this.#now()) this.#cache.delete(path);
        const inflightKey = bypassCache ? "status:" + path : path;
        if (this.#inflight.has(inflightKey)) {
            return structuredClone(await this.#inflight.get(inflightKey));
        }
        if (this.#inflight.size >= this.#maxConcurrent) {
            throw new ViaCepError("BUSY", "Limite de consultas simultâneas atingido. Tente novamente mais tarde.");
        }

        const promise = this.#load(path, transform).then(value => {
            if (!bypassCache && this.#maxEntries > 0 && this.#ttl > 0) {
                this.#cache.delete(path);
                this.#cache.set(path, { value, expiresAt: this.#now() + this.#ttl });
                while (this.#cache.size > this.#maxEntries) {
                    this.#cache.delete(this.#cache.keys().next().value);
                }
            }
            return value;
        });
        this.#inflight.set(inflightKey, promise);
        try {
            return structuredClone(await promise);
        } finally {
            this.#inflight.delete(inflightKey);
        }
    }

    async #load(path, transform) {
        try {
            const response = await this.#fetch(BASE + path, {
                signal: AbortSignal.timeout(this.#timeout),
                redirect: "error",
                headers: { Accept: "application/json" }
            });
            if (!response.ok) {
                throw new ViaCepError("HTTP_ERROR", "ViaCEP respondeu com HTTP " + response.status + ".");
            }
            let body;
            try {
                body = await response.json();
            } catch (error) {
                if (error?.name === "AbortError" || error?.name === "TimeoutError") throw error;
                throw new ViaCepError("INVALID_RESPONSE", "O ViaCEP retornou JSON inválido.");
            }
            return transform(body);
        } catch (error) {
            if (error instanceof ViaCepError) throw error;
            if (error?.name === "AbortError" || error?.name === "TimeoutError") {
                throw new ViaCepError("TIMEOUT", "O tempo limite da consulta ao ViaCEP foi excedido.");
            }
            throw new ViaCepError("UNAVAILABLE", "Não foi possível conectar ao ViaCEP.");
        }
    }

    async lookupCep(cep) {
        const code = normalizeCep(cep);
        return this.#request(code + "/json/", data => {
            if (data?.erro === true || data?.erro === "true") {
                throw new ViaCepError("CEP_NOT_FOUND", "CEP não encontrado.");
            }
            return cleanAddress(data);
        });
    }

    async lookupAddress(uf, cidade, logradouro) {
        const segments = normalizeAddress(uf, cidade, logradouro).map(encodeURIComponent);
        return this.#request(segments.join("/") + "/json/", data => {
            if (!Array.isArray(data)) {
                throw new ViaCepError("INVALID_RESPONSE", "ViaCEP retornou uma lista inválida.");
            }
            return data.slice(0, 50).map(cleanAddress);
        });
    }

    async checkStatus() {
        // Consulta real a um CEP público conhecido, sem usar o cache.
        const start = this.#now();
        await this.#request("01001000/json/", cleanAddress, { bypassCache: true });
        return {
            servico: "ViaCEP",
            status: "disponivel",
            latenciaMs: Math.max(0, this.#now() - start),
            verificadoEm: new Date(this.#now()).toISOString()
        };
    }
}
