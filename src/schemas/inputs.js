import * as z from "zod/v4";

export const cepInput = z.object({
    cep: z.string().trim().regex(/^\d{5}-?\d{3}$/)
        .describe("CEP brasileiro com 8 dígitos, com ou sem hífen; ex.: 01001-000")
});

export const addressInput = z.object({
    uf: z.string().trim().regex(/^[A-Za-z]{2}$/)
        .describe("Sigla de um estado brasileiro, ex.: SP"),
    cidade: z.string().trim().min(3).max(150).describe("Nome da cidade, ex.: São Paulo"),
    logradouro: z.string().trim().min(3).max(150).describe("Nome da rua, avenida ou praça")
});

export const emptyInput = z.object({});
