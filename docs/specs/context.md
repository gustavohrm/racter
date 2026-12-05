---
status: DRAFT
last_updated: 2026-12-03
scope: How Racter keeps a long story coherent beyond the model's context window, and how a character's emotional state is tracked. Planned for after the MVP.
---

# Context

Models forget. Past the context window, the oldest messages fall out of the prompt, as [Chats](chats.md#what-the-model-sees) describes, and the character forgets their own sister's name. This spec is the first sketch of remembering on the model's behalf, and of the first two modules of the person simulation the [roadmap](../roadmap.md#where-this-is-going) describes: memory and emotions. Personality, humour, and the rest come later and get their own specs. It is a draft: the roadmap puts it after the MVP and before the first stable release, and the open questions below are settled when it is built.

## Goals

- A chat of any length stays coherent: names, facts, and events from early on remain reachable.
- The prompt stays bounded, so a long chat costs about as much per reply as a medium one.
- The user sees what the model remembers and can correct it.

## Parts

### Story summary

A running summary of the story so far, kept per chat and sent with every reply after the system message. It is updated as the story moves, from the messages that are about to leave the prompt.

### Events

Short records of what happened, such as "Mara burned the letter" or "the bridge collapsed", each tied to the messages it came from. They are generated as the story goes, stored with the chat, and listed for the user to edit or delete.

### Memory retrieval

The model can ask for what it no longer sees, through tool calls:

- Messages that mention given words.
- Messages from a stretch of the story.
- Events of a given kind.

What a call returns goes into the prompt for that reply only. The user can see that a retrieval happened and what it returned.

### Emotions

The character's emotional state, as numbers from 0 to 100: sadness, happiness, anger, fear, love, and liking toward the user's character. With each reply, the model may update any of them through structured output; leaving one out leaves it unchanged. The current state is sent with each reply and shown on the character's profile.

The prompt then looks like: system message, story summary, emotional state, recent messages, retrieved memories, the user's latest message.

## Open questions

- Whether the summary and events are written by the chat's own model, adding cost to every reply, or by a cheaper model the user picks.
- Whether emotions are toward the user's character, a general mood, or both.
- How many recent messages to keep, and whether that is a setting or computed from the context window.
- Whether retrieval is keyword search only or also semantic search, which needs an embedding model and so another key.
- What a provider without tool calls or structured output does: falls back to the summary alone, or is not offered for these features.

## Contract

This needs the `TextProvider` contract to grow tool calls and structured output, which the AI SDK already supports, as [Architecture](../architecture.md#providers) records. Each addition comes with its rules in the provider contract suite, in the change that first uses it.
