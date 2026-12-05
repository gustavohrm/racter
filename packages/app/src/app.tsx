import { Mark } from "./brand/mark";

export function App() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-md flex-col items-start gap-6">
        <Mark className="size-10" />
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Racter is not open yet.</h1>
          <p className="text-text-secondary">
            Roleplay with language models, in your browser, on your own API keys. Somebody who remembers you, laughs at
            your jokes, and never leaves you on read, because it cannot.
          </p>
          <p className="text-text-secondary">
            The characters are still being written. Go outside in the meantime. Talk to a real person. It is the last
            time anyone here will suggest it.
          </p>
        </div>
      </div>
    </main>
  );
}
