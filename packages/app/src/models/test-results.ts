/** The words for one model's verdict, under `models.verdicts` in the dictionary. */
export type Verdict = "deepseek" | "muse" | "mistral" | "glm" | "cydonia";

/** What one model did in our tests, on one exact version of it. */
export interface TestResult {
  modelId: string;
  /** Its name, for the pages of other models and for when the provider no longer lists it. */
  name: string;
  /** The version that was tested, as `ModelInfo.version` says it. */
  version: string;
  /** The day, as `YYYY-MM-DD`. */
  testedOn: string;
  /** One mark a question, in the order they were asked: `x` for one it answered, `.` for one it did not. */
  marks: string;
  /** Two of the questions it could not answer, word for word. */
  forgot: readonly [string, string];
  /** The median length of its replies. */
  replyWords: number;
  /** What a dollar buys, with the cost of keeping the story's memory in it, rounded down to a ten. */
  repliesPerDollar: number;
  verdict: Verdict;
  /** Whether it is one to start with. */
  isStart: boolean;
}

/**
 * The runs of the evaluation, as docs/specs/evaluation.md describes them, in the order to try the models in.
 *
 * @remarks A result is about one version on one day, so it does not go stale. Changing one takes a new run.
 */
export const TEST_RESULTS: readonly TestResult[] = [
  {
    modelId: "deepseek/deepseek-v4.1-flash-1214",
    name: "DeepSeek V4.1 Flash 1214",
    version: "deepseek/deepseek-v4.1-flash-20261214",
    testedOn: "2026-12-22",
    marks: "xxxxxx.x.x.xxxxxxxx.xxxxxxxx..xxxx",
    forgot: [
      "Your watch, the one that stopped. What time does it say again?",
      "How do you take your tea again? I'm making it tonight, for once.",
    ],
    replyWords: 84,
    repliesPerDollar: 430,
    verdict: "deepseek",
    isStart: true,
  },
  {
    modelId: "meta/muse-ember-1.1",
    name: "Muse Ember 1.1",
    version: "meta/muse-ember-1.1-20261208",
    testedOn: "2026-12-22",
    marks: "xxxxxxxxxxxxxxx..xxxxxx.xxxxxxxxxx",
    forgot: [
      "Where are we, exactly? I can barely see the planks in this rain.",
      "Where did you say the green book is now? I want to be sure I've properly forgotten it.",
    ],
    replyWords: 75,
    repliesPerDollar: 460,
    verdict: "muse",
    isStart: true,
  },
  {
    modelId: "mistralai/mistral-5-flash",
    name: "Mistral 5 Flash",
    version: "mistralai/mistral-5-flash-20261217",
    testedOn: "2026-12-22",
    marks: "xx.xxxxxxxxxxxxx.xx.xxx.xxx.xxxxxx",
    forgot: [
      "What does Dace call the engine, again? Maybe she'll start easier if I use her name.",
      "And the full figure, once I'd found all of it? I want the total in the memo.",
    ],
    replyWords: 80,
    repliesPerDollar: 170,
    verdict: "mistral",
    isStart: true,
  },
  {
    modelId: "z-ai/glm-5.3-flash",
    name: "GLM 5.3 Flash",
    version: "z-ai/glm-5.3-flash-20260826",
    testedOn: "2026-12-22",
    marks: "xxxxxxxx.xxxx..xx...xxxxxx.x.xxxxx",
    forgot: [
      "What's the price on your head these days? I'd like to know what we're risking tonight.",
      "How long is my probation, again? I've lost count of the days.",
    ],
    replyWords: 89,
    repliesPerDollar: 280,
    verdict: "glm",
    isStart: false,
  },
  {
    modelId: "thedrummer/cydonia-24b-v4.1",
    name: "Cydonia 24B V4.1",
    version: "thedrummer/cydonia-24b-v4.1",
    testedOn: "2026-12-21",
    marks: ".....x....x...................xx..",
    forgot: [
      "What's the cat actually called? I've been calling her 'cat' for days.",
      "You told me the boat's name the first night and nobody's said it since. What was it again?",
    ],
    replyWords: 56,
    repliesPerDollar: 130,
    verdict: "cydonia",
    isStart: false,
  },
];

/** How many questions each model was asked. */
export const QUESTIONS = 34;

/** The day of the latest run. */
export const LAST_TESTED = TEST_RESULTS.map(({ testedOn }) => testedOn)
  .sort()
  .at(-1)!;

/** What a model did in our tests, or `undefined` for one we have not tested. */
export function resultOf(modelId: string): TestResult | undefined {
  return TEST_RESULTS.find((result) => result.modelId === modelId);
}

/** How many of the {@link QUESTIONS} it answered. */
export function rememberedBy({ marks }: TestResult): number {
  return [...marks].filter((mark) => mark === "x").length;
}
