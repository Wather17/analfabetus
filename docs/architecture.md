# Arquitetura

O Analfabetus é um aplicativo desktop Tauri v2 com interface React. O frontend pode também rodar no navegador para desenvolvimento, sem persistência durável. O projeto requer Node.js `>= 24`; o desktop precisa ainda de Rust stable e das dependências nativas de Tauri.

## Stack

- Tauri v2 e Rust para o shell e comandos nativos.
- React 19, TypeScript strict, Vite e Tailwind CSS 4 para a interface.
- Zod 4 para validar módulos e exercícios na fronteira do conteúdo.
- `tauri-plugin-sql` com SQLite no desktop; adaptador em memória para navegador e testes.
- `ts-fsrs` 6 com FSRS-7 e retenção desejada padrão de `0.95`.
- Keyring do sistema para a chave de LLM no desktop. No navegador, o adaptador guarda a chave somente em memória durante a sessão. O código atual não lê uma variável de ambiente como fallback; não configure uma variável esperando que o app a consuma.

## Fluxo de dados

```mermaid
flowchart LR
  JSON[content/modules/*.json] --> Loader[loader + Zod]
  Loader --> Track[estado da trilha]
  UI[React UI] --> Repo[LearningRepository]
  Repo -->|Tauri| SQL[tauri-plugin-sql]
  SQL --> DB[(SQLite local)]
  Repo -->|web e testes| Memory[adaptador em memória]
  UI --> SRS[ts-fsrs / FSRS-7]
  SRS --> Repo
  UI --> Secret[adaptador de segredo LLM]
  Secret -->|Tauri| Keyring[keyring do sistema]
```

`LearningRepository` isola a interface dos adaptadores. O SQLite abre `sqlite:analfabetus.db`; as migrações versionadas ficam em `src-tauri/migrations/` e são registradas no inicializador Rust. A chave LLM não pertence às tabelas SQLite nem às configurações comuns.

Conteúdo publicado é incluído pelo Vite a partir de `content/modules/*.json`, validado com `ModuleSchema` e ordenado pelos pré-requisitos. Tentativas e erros alimentam o estado da trilha; os cartões seguem o agendador FSRS.

## Pastas principais

| Caminho                                         | Responsabilidade                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| `src/components/`, `src/pages/`, `src/context/` | Interface, páginas e estado compartilhado                                |
| `src/content/`                                  | Schema, carregamento e validação de módulos                              |
| `src/data/`                                     | Contrato do repositório, adaptadores e segredos                          |
| `src/learning/`                                 | Trilha, avaliação, erros e FSRS                                          |
| `content/modules/`                              | JSON pedagógico publicado                                                |
| `content/drafts/`                               | Destino planejado dos rascunhos de ingestão (issue #5; ainda não existe) |
| `scripts/content/`                              | Ferramentas de validação e ingestão                                      |
| `src-tauri/`                                    | Configuração desktop, Rust, capacidades e migrações SQLite               |
| `docs/`                                         | Guias de arquitetura, currículo, conteúdo e setup                        |

## Conferir

Na raiz do repositório, execute `npm ci`, depois `npm run typecheck`, `npm run test:run` e `npm run build`. Para incluir os gates de estilo e conteúdo, use também `npm run lint`, `npm run format:check` e `npm run content:validate`.
