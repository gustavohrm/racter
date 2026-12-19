/*
 * The interface's English. docs/architecture.md#interface-languages requires every string a feature adds to
 * go through @codenhub/i18n, so that translating is filling in a dictionary. The voice follows
 * docs/guidelines/brand.md, except `consent` and `errors`, which are literal on purpose: the age gate and
 * the disclaimer are content (docs/specs/content.md), and a failure about keys or stored data gets facts only.
 */
export const en = {
  brand: {
    name: "Racter",
  },
  frame: {
    skipToContent: "Skip to content",
    navLabel: "Main",
    nav: {
      home: "Home",
      characters: "Characters",
      personas: "Personas",
      settings: "Settings",
    },
  },
  theme: {
    label: "Theme",
    system: "System",
    light: "Light",
    dark: "Dark",
  },
  pages: {
    placeholder: "This screen is still being written.",
    home: { title: "Stories" },
    story: { title: "Story" },
    characters: { title: "Characters" },
    newCharacter: { title: "New character" },
    character: { title: "Character" },
    personas: { title: "Personas" },
    settings: { title: "Settings" },
    connectOpenRouter: { title: "Connecting to OpenRouter" },
    notFound: {
      title: "Nothing lives at this address",
      body: "The page does not exist, or it moved. Check the address, or start again from home.",
      home: "Go home",
    },
  },
  common: {
    save: "Save",
    cancel: "Cancel",
    edit: "Edit",
    delete: "Delete",
    loading: "Loading",
    required: "Required",
    ok: "OK",
  },
  models: {
    legend: "Model",
    search: "Search models",
    searchHint: "Search by name or id. Every model your provider lists can play, so none is filtered out.",
    loading: "Loading the provider's models.",
    selected: "Chosen model",
    none: "No model chosen yet.",
    unlisted: "This model is not in the provider's list now.",
    count: "{count, plural, =0 {No model matches.} one {# model.} other {# models.}}",
    shown: "Showing {shown} of {total} models. Type to narrow the list.",
    price: "Input {input}, output {output}, per million tokens",
    priceFree: "free",
    priceUnknown: "unknown",
    context: "{size} tokens of context",
  },
  home: {
    new: "New story",
    list: "Your stories",
    empty:
      "No stories yet. Somewhere, a character is waiting for you with infinite patience and no opinion about your browser history. Make one first.",
    createCharacter: "Create a character",
    unknownCharacter: "A deleted character",
    played: "Played {when}",
    delete: {
      button: "Delete {name}",
      title: "Delete {name}?",
      body: "The story is deleted from this browser, with its messages and everything the character remembered. It cannot be undone.",
      confirm: "Delete story",
    },
  },
  newStory: {
    title: "New story",
    noCharacters: "A story needs a character, and there are none yet.",
    noPersonas: "A story needs a persona: who you play. Make one first.",
    createPersona: "Create a persona",
    character: "Character",
    chooseCharacter: "Choose a character",
    persona: "Persona",
    choosePersona: "Choose a persona",
    scenario: "Scenario",
    opening: "Opening message",
    openingHint: "What the character says first. Left empty, you speak first.",
    storyTitle: "Title",
    titleHint: "Optional. Left empty, the story is listed under the character's name.",
    start: "Start story",
    problem: {
      character: "Choose a character.",
      persona: "Choose a persona.",
      model: "Choose a model.",
    },
  },
  characters: {
    empty: "No characters yet. Make one: somebody with opinions, a past, and nothing better to do than talk to you.",
    list: "Your characters",
    new: "New character",
    edit: "Edit",
    nameLabel: "Name",
    descriptionLabel: "Description",
    descriptionHint: "Who they are, how they look, how they got here. The personality is drafted from this.",
    scenarioLabel: "Scenario",
    scenarioHint: "Optional. Where and when stories with this character start. Each story can change it.",
    openingLabel: "Opening message",
    openingHint: "Optional. What the character says first. Each story can change it.",
    exampleLabel: "Example dialogue",
    exampleHint: "Optional. A few lines of how they talk.",
    nameRequired: "Give the character a name.",
    descriptionRequired: "Write a description. The personality is drafted from it.",
    save: "Save character",
    saved: "Character saved.",
    notFound: "No character has this address.",
    notFoundTitle: "Character not found",
    backToList: "Back to characters",
    draft: {
      button: "Draft personality",
      working: "Drafting the personality from the description.",
      intro:
        "Racter asks the model for a personality from the name and description, and shows it to you here to correct before anything is saved.",
      noKey:
        "Drafting needs a provider key, and none is saved. Connect OpenRouter in Settings, then come back: what you typed stays on this page.",
      settings: "Open Settings in a new tab",
      chooseModel:
        "Choose the model that drafts the personality. It is also the model your next new story starts with.",
      modelGone: "The model you used before is not in the provider's list now. Choose another.",
      ready: "This is the draft. Correct anything, then save.",
      failed: "The draft failed, and nothing you typed was lost. {message}",
    },
    personality: {
      heading: "Personality",
      traits: "Traits",
      values: "Values",
      fears: "Fears",
      wants: "Wants",
      voice: "Voice",
      limits: "Limits",
      underStress: "Under stress",
      mood: "Mood when nothing is happening",
    },
    relationship: {
      heading: "Where they start with you",
      hint: "Each level rests at the step you pick when nothing pushes it. 0 is neutral.",
      trust: "Trust",
      affection: "Affection",
      tension: "Tension",
    },
    scale: {
      neutral: "0 (neutral)",
    },
    stories: {
      heading: "Stories",
      empty: "No stories with this character yet.",
      new: "New story",
      list: "Stories with this character",
    },
    delete: {
      button: "Delete character",
      title: "Delete {name}?",
      body: "{count, plural, =0 {No story uses this character.} one {This also deletes 1 story with this character, with its messages and memory.} other {This also deletes # stories with this character, with their messages and memory.}} It cannot be undone.",
      confirm: "Delete character",
    },
  },
  pictures: {
    label: "Picture",
    hint: "Optional. It is scaled down in this browser before it is saved, and it never leaves the browser.",
    remove: "Remove picture",
    working: "Scaling the picture.",
    problem: {
      notAnImage: "That file is not an image. Choose a picture file.",
      tooLarge: "That image is too large to use. Choose a smaller one.",
      unreadable: "The browser could not read that image. Choose another file.",
    },
  },
  personas: {
    empty: "No personas yet. Somebody has to be the other half of the conversation, and it is you.",
    list: "Your personas",
    new: "New persona",
    editTitle: "Edit {name}",
    newTitle: "New persona",
    nameLabel: "Name",
    descriptionLabel: "Description",
    descriptionHint: "Who you are in the story. Characters read this.",
    defaultLabel: "Use for new stories",
    defaultBadge: "Default",
    save: "Save persona",
    saved: "Persona saved.",
    deleteTitle: "Delete {name}?",
    deleteBody: "The persona is deleted from this browser. No story uses it.",
    deleteConfirm: "Delete persona",
    inUseTitle: "{name} is still in use",
    inUseBody: "Stories use this persona: {stories}. Delete those stories first, then delete the persona.",
    inUseMore: "and {count} more",
    nameRequired: "Give the persona a name.",
  },
  settings: {
    key: {
      heading: "Provider key",
      intro:
        "Racter talks to OpenRouter with your own key, and OpenRouter bills your account. Racter never sees the key: it goes from this browser straight to OpenRouter.",
      none: "No key is saved, so characters cannot reply yet.",
      saved: "Saved key: {masked}",
      savedHint:
        "Only the start and the last four characters are shown, and the full key is never shown again. It is kept unencrypted in this browser, and Remove deletes it.",
      connect: "Connect OpenRouter",
      connectHint: "You sign in on openrouter.ai and come back here. OpenRouter creates the key for Racter.",
      connecting: "Taking you to openrouter.ai.",
      connectFailed: "The sign-in could not start. Nothing was changed.",
      pasteLabel: "OpenRouter key",
      pasteHint: "Racter checks the key with OpenRouter before it saves it.",
      save: "Check and save",
      checking: "Checking the key with OpenRouter.",
      replace: "Replace key",
      keepCurrent: "Keep the current key",
      remove: "Remove key",
      removeTitle: "Remove the key?",
      removeBody:
        "The key is deleted from this browser. Stories stay, and characters cannot reply until you add a key again.",
      removeConfirm: "Remove key",
      or: "or paste a key yourself",
      done: {
        saved: "The key is saved in this browser.",
        noCredit:
          "The key is saved, but its account has no credit left, so replies will fail until you top it up with OpenRouter.",
        removed: "The key was removed from this browser.",
      },
      problem: {
        rejected: "OpenRouter refused this key. Nothing was saved. Check that you pasted all of it.",
        failed: "Nothing was saved. {message}",
        empty: "Paste a key first.",
      },
    },
    connectResult: {
      saved: "OpenRouter is connected, and the key is saved in this browser.",
      incomplete:
        "The sign-in did not finish: this page was opened without a sign-in in progress, or OpenRouter sent nothing back. Nothing was saved. Connect again.",
      failed: "The sign-in with OpenRouter failed, and nothing was saved. {message}",
    },
    personas: {
      heading: "Personas",
      body: "A persona is who you play. Create them, and pick a default for new stories, on their own page.",
      link: "Manage personas",
    },
    storage: {
      heading: "Where everything lives",
      body: "Your characters, stories, personas, and key are kept in this browser, and nowhere else. Racter has no server, so there is no copy to restore.",
      loss: "Clearing this site's data, or the browser's, deletes all of it for good. The browser may also clear it when space runs low, and Racter asks it not to, which is a request, not a promise.",
      joke: "Your stories have exactly one home. Treat it kindly.",
    },
  },
  connect: {
    working: "Finishing the sign-in with OpenRouter.",
  },
  failure: {
    title: "That did not work",
    retry: "Try again",
  },
  consent: {
    title: "Before you start",
    age: {
      heading: "Age",
      body: "Racter is for adults only: people who are 18 or older, or of legal age where they live if that is higher. This is a confirmation, not a verification. Racter collects no birth date, document, or identity.",
    },
    disclaimer: {
      heading: "What Racter is",
      replies:
        "Replies are generated by a language model from the provider you choose. They are fiction. They can be wrong, offensive, or disturbing, and they are not the views of Racter or its author.",
      noFilter:
        "Racter does not filter what you ask for or what the model replies. Whatever your provider allows is what you get.",
      responsibility:
        "You are responsible for what you generate, and for following your provider's terms and the law where you live.",
      privacy:
        "Requests go straight from your browser to your provider, with your key, and the provider bills you. Racter never sees your key, your story, or your bill.",
      simulation:
        "Characters are simulations. However convincing they are, nobody is on the other side: a model does not feel or care, whatever its character says.",
    },
    accept: "I am of legal age, and I accept",
    decline: "Decline",
    declined: {
      title: "Racter is closed to you for now",
      body: "Racter cannot be used until you confirm your age and accept what is above. Nothing was saved about your answer. Go back to read it again and confirm, or close this page.",
      back: "Go back",
    },
  },
  errors: {
    unknown: "Something went wrong, and Racter cannot say more. Reload the page, then try again.",
    provider: {
      auth: "The provider refused the key. Connect again, or paste another key, in Settings.",
      quota: "The account behind the key is out of credit or over its limit. Top it up with the provider.",
      rateLimit: "Too many requests. Try again in a moment, or after the wait the provider gave, when it gave one.",
      network: "The provider could not be reached. Check the connection and try again.",
      unavailable: "The provider or the model is down or overloaded. Try again later, or pick another model.",
      invalidRequest:
        "The provider refused the request, such as an unknown model or a story too long for the model. Pick another model.",
      invalidOutput: "The model's answer did not fit what Racter asked. Try again, or pick another model.",
      aborted: "You stopped it.",
      providerUnknown: "Something failed that Racter could not classify. Try again; the details are in the console.",
    },
    store: {
      readFailed:
        "Racter could not read what this browser has stored. Reload the page, and check that the browser allows this site to keep data.",
      writeFailed:
        "Racter could not save to this browser's storage. Check that the browser allows this site to keep data, then try again.",
      quotaExceeded:
        "This browser's storage is full. Delete stories you no longer need, or free space for this site, then try again.",
      invalidValue: "Something stored in this browser is damaged or out of date, and Racter could not read it.",
    },
    embedder: {
      failed: "The model that lets characters remember could not be loaded. Check the connection, then try again.",
    },
  },
} as const;
