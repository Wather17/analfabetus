# Pipeline de conteúdo

O conteúdo do app é local e revisado antes de ser publicado. Um arquivo só em `content/modules/` com status `published` entra no pacote do frontend. A ingestão cria rascunhos em `content/drafts/`; ela não publica nem grava nessa pasta de módulos.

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

1. Gere um rascunho com `npm run content:ingest -- --input <arquivo.md|arquivo.markdown|arquivo.pdf> --module <id> --out content/drafts/`. A ingestão é offline, organiza títulos e texto extraído e deixa `TODO:` explícito nos campos que exigem autoria humana. Use `--title "Título do módulo"` para definir o título, `--format json` para JSON em vez do YAML padrão e `--force` para substituir o arquivo de saída.
2. Edite o rascunho: escreva e confira teoria, exemplos, gabaritos, explicações, rubricas e flashcards. Não publique texto bruto de fonte nem deixe marcadores `TODO:`.
3. Valide o rascunho com `npm run content:validate -- --dir content/drafts/`. Corrija erros do schema, IDs duplicados, referências inexistentes e ciclos. O validador aceita `TODO:` em módulos `draft`.
4. Mova a versão aprovada para `content/modules/`, defina `status: "published"`, declare os pré-requisitos e rode novamente `npm run content:validate`.

A validação não atesta correção pedagógica ou jurídica do conteúdo; a leitura humana continua necessária. `draft` não é carregado pela trilha.

## Conferir

`npm run content:validate` deve terminar com código zero e informar que os módulos foram validados. Para validar também o app, execute `npm run test:run` e `npm run build`.
