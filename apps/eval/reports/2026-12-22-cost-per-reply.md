# What a reply costs

What one reply costs on each tested model, with the memory it leaves behind. Racter shows the last column as "replies for $1", as [Providers](../../../docs/specs/providers.md#what-racter-knows-about-a-model) describes. No request was made for this: it adds up what OpenRouter reported for runs already made.

- **Reply** is the mean over the 40 probes of the full pipeline: recall, appraise, check, and speak, with every retry and tool round. The totals are in the reports of each run.
- **Memory** is what building the story's memory cost, over the replies it was built from: 199 in `harbour` and 200 in `heron`. That is one reflection for each reply, with the belief revisions and the summaries. The build ran before each run and is not in its report, so its total is given here.
- **Replies for $1** is one dollar over the mean of the two stories, rounded down to a ten.

| Model                    | Story   | Reply, USD | Memory build, USD | Memory a reply, USD | Replies for $1 |
| ------------------------ | ------- | ---------: | ----------------: | ------------------: | -------------: |
| DeepSeek V4.1 Flash 1214 | harbour |    0.00125 |            0.1034 |             0.00052 |            564 |
|                          | heron   |    0.00214 |            0.1371 |             0.00069 |            354 |
|                          | both    |            |                   |                     |        **430** |
| Muse Ember 1.1           | harbour |    0.00125 |            0.1270 |             0.00064 |            528 |
|                          | heron   |    0.00166 |            0.1483 |             0.00074 |            416 |
|                          | both    |            |                   |                     |        **460** |
| Mistral 5 Flash          | harbour |    0.00266 |            0.2738 |             0.00138 |            248 |
|                          | heron   |    0.00593 |            0.3608 |             0.00180 |            129 |
|                          | both    |            |                   |                     |        **170** |
| GLM 5.3 Flash            | harbour |    0.00266 |            0.1870 |             0.00094 |            278 |
|                          | heron   |    0.00244 |            0.2135 |             0.00107 |            285 |
|                          | both    |            |                   |                     |        **280** |
| Cydonia 24B V4.1         | harbour |    0.00514 |            0.3634 |             0.00183 |            143 |
|                          | heron   |    0.00536 |            0.4238 |             0.00212 |            134 |
|                          | both    |            |                   |                     |        **130** |

The first four come from the runs of 2026-12-22 (`harbour-61352ea8`, `heron-1fb78b66`). Cydonia comes from those of 2026-12-21 (`harbour-ffb4147d`, `heron-c75cdfd3`), before two fixes to recall and the summary, and was not run again.

What the numbers do not say:

- The probes sit between message 116 and the end of a 400-message story, most of them past message 250. A reply early in a story reads less and costs less.
- Two of Mistral's answers in `heron`, both in Appraise, ran on to 131,072 tokens and cost $0.04 each, where a usual one costs $0.001. They are kept, because a player would pay for them too. Without them Mistral would write about 200 replies for $1.
- Four of Cydonia's 348 requests came back without a cost, so its replies cost slightly more than this says.
- The requests were made one after another. A player who waits longer between messages gets less from the provider's cache and pays more.
- Prices are those of the day of the run.
