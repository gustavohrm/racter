// The embedding worker, which createWorkerEmbedder starts, so computing vectors never holds up the page.
import { createTransformersEmbedder } from "./transformers";
import { serveEmbedder, type EmbedderPort } from "./worker-protocol";

// The DOM's types describe a window; a dedicated worker's scope has the same two methods with this shape.
serveEmbedder(self as unknown as EmbedderPort, createTransformersEmbedder);
