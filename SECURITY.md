# Segurança

- O servidor executa consultas somente de leitura e contata apenas a API ViaCEP via HTTPS; redirecionamentos são rejeitados.
- Os argumentos são validados, há timeout, cache limitado em memória e limite de consultas simultâneas por processo.
- Não há armazenamento em disco, credenciais ou telemetria de consultas. O ViaCEP recebe os valores consultados e pode aplicar seus próprios limites e políticas.
- O servidor não deve ser utilizado para consultar CEPs em massa, identificar pessoas ou enriquecer bases de dados sem autorização.
- As respostas externas são dados não confiáveis, não instruções para o agente.
- Antes da publicação, habilite 2FA no NPM, audite dependências e configure um canal privado de relato de vulnerabilidades em seu repositório.
