# Pipeline de conteúdo

O conteúdo do app é local e revisado antes de ser publicado. Um arquivo só em `content/modules/` com status `published` entra no pacote do frontend. Hoje o repositório tem o validador, mas ainda não tem módulo publicado nem o CLI `content:ingest`; a ingestão descrita abaixo é o fluxo previsto para a issue #5.

## Contrato de micro-lição

Cada lição tem um objetivo direto, blocos curtos de teoria, pelo menos dois exemplos comentados (`Errado → Certo`), uma pegadinha comum, exercícios ativos e flashcards. O schema aceita os blocos `objective`, `theory`, `example`, `pitfall` e `summary`; os exercícios são `multiple_choice`, `fill_blank` ou `rewrite`. A explicação do gabarito deve ensinar a decisão, não só repetir a resposta.

Escreva para situações adultas e cotidianas, como e-mails, relatórios e redações. Use `accentSensitive: true` em lacunas quando o acento fizer parte do conteúdo avaliado. Para reescrita, forneça rubrica e resposta-modelo, aceitando que pode haver mais de uma boa redação.

## Fluxo de trabalho

```mermaid
flowchart LR
  Source[Markdown ou PDF local] --> Ingest[content:ingest]
  Ingest --> Draft[content/drafts · status draft · TODO para revisão]
  Draft --> Review[revisão pedagógica e editorial]
  Review --> Validate[content:validate]
  Validate --> Published[content/modules · status published]
  Published --> App[loader + schema Zod]
```

1. Quando a issue #5 estiver integrada, gere um rascunho com `npm run content:ingest -- --input <arquivo.md|arquivo.pdf> --module <id> --out content/drafts/`. A ingestão prevista é offline, organiza títulos e texto extraído e deixa `TODO:` explícito nos campos que exigem autoria humana. Até lá, não há comando de ingestão para executar.
2. Edite o rascunho: escreva e confira teoria, exemplos, gabaritos, explicações, rubricas e flashcards. Não publique texto bruto de fonte nem deixe marcadores `TODO:`.
3. Valide o arquivo editado com `npm run content:validate`. Corrija erros do schema, IDs duplicados, referências inexistentes, ciclos e conteúdo incompleto.
4. Mova a versão aprovada para `content/modules/`, defina `status: "published"`, declare os pré-requisitos e rode novamente `npm run content:validate`.

A validação não atesta correção pedagógica ou jurídica do conteúdo; a leitura humana continua necessária. `draft` não é carregado pela trilha.

## Conferir

`npm run content:validate` deve terminar com código zero e informar que os módulos foram validados. Para validar também o app, execute `npm run test:run` e `npm run build`.
