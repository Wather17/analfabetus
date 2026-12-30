# Currículo base

A trilha atende adultos que já leem e escrevem e querem ganhar clareza e segurança na norma-padrão. Ela não ensina vogais, sílabas ou decodificação infantil. Cada módulo é publicado como JSON em `content/modules/` e declara os módulos que precisam ser concluídos antes.

## Mapa e dependências

```mermaid
flowchart TD
  M1[M1 · Ortografia e acentuação]
  M2[M2 · Pontuação]
  M3[M3 · Classes de palavras e morfologia]
  M4[M4 · Sintaxe da oração e do período]
  M5[M5 · Concordância, regência, crase e colocação]
  M6[M6 · Interpretação, coesão e escrita prática]
  M1 --> M2
  M1 --> M3
  M2 --> M4
  M3 --> M4
  M4 --> M5
  M2 --> M6
  M5 --> M6
```

| Módulo                                                    | Conteúdo incluído                                                                                        | Pré-requisitos |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------- |
| M1 — Ortografia e acentuação                              | Regras gerais, hiatos, acento diferencial e ditongos, hífen, porquês e palavras que se confundem         | Nenhum         |
| M2 — Pontuação                                            | Vírgula e seus usos/proibições, ponto e vírgula, dois-pontos, travessão, parênteses, aspas e ambiguidade | M1             |
| M3 — Classes de palavras e morfologia funcional           | Substantivos e adjetivos, verbos, pronomes, conjunções, advérbios e preposições em contexto              | M1             |
| M4 — Sintaxe da oração e do período                       | Sujeito, transitividade e complementos, coordenação, subordinação e paralelismo                          | M2 e M3        |
| M5 — Concordância, regência, crase e colocação pronominal | Concordância verbal e nominal, regências frequentes, crase e colocação em uso atual                      | M4             |
| M6 — Interpretação, coesão e escrita prática              | Inferência, pressupostos, conectores, retomadas, vícios de linguagem, concisão e reescrita               | M2 e M5        |

Os IDs usados no JSON são `m01` a `m06`. O título completo de cada módulo e seus exemplos estão no respectivo arquivo de conteúdo; este mapa registra o escopo e o DAG, não substitui as lições.

## Regra de avanço

Por padrão, uma lição fica concluída quando todos os seus exercícios têm tentativa registrada, a última resposta de pelo menos 80% deles está correta e não há erro pendente daquela lição. Uma lição só fica disponível depois da conclusão de todos os seus pré-requisitos. O progresso do módulo deriva das lições; os cartões FSRS têm sua agenda própria e não alteram o limiar de domínio.

## Usar uma micro-lição

Na trilha, abra uma lição disponível. A aba **Estudar** apresenta objetivo, teoria, exemplos comentados, ponto de atenção e resumo; **Começar prática** abre os exercícios. A aba **Praticar** também pode ser acessada diretamente. As respostas são avaliadas assim que confirmadas e cada tentativa atualiza o progresso e o Caderno de Erros. Uma resposta incorreta pode ser refeita; acertar numa nova tentativa resolve o erro pendente daquele exercício.

Questões de completar respeitam a configuração de acentos do conteúdo e mostram a dica cadastrada. Reescritas que não correspondem exatamente a uma variante aceita exibem o modelo e a rubrica para autoavaliação offline. Ao responder cada exercício pela primeira vez, os flashcards da lição entram na fila FSRS com vencimento imediato. A conclusão ainda exige ao menos 80% de acerto nas respostas mais recentes e nenhum erro pendente.

## Revisar cartões e erros

Em **Revisão SRS**, use **Mostrar resposta** ou `Espaço`, depois avalie a lembrança em **Errei**, **Difícil**, **Bom** ou **Fácil** (teclas `1` a `4`). A previsão de intervalo aparece em cada opção; a avaliação salva o cartão e o histórico FSRS antes de avançar. Atalhos são ignorados enquanto o foco estiver num campo de entrada.

No **Caderno de Erros**, filtre por pendentes ou resolvidos e, se quiser, por módulo. Exercícios pendentes podem ser respondidos ali; uma resposta correta registra a tentativa, marca o erro como resolvido e atualiza o desbloqueio da trilha. As respostas e o caderno continuam locais neste dispositivo.

## Conferir

Execute `npm run content:validate` na raiz. O validador confere o schema, IDs e referências de pré-requisito; uma falha lista os caminhos e mensagens que precisam de revisão.
