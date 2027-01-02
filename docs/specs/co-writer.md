---
status: APPROVED
last_updated: 2027-01-01
scope: Talking with the AI about a story: what the co-writer reads, what it can propose, how it keeps secrets, what it costs, where the conversation is kept, and the second model it can run on.
---

# The co-writer

The co-writer is somebody to talk to about the story, beside it rather than in it. It answers questions: why Mara said that, what has been left open, what could happen next, whether anything contradicts itself. It works the same in Chat, Write, and Play.

It opens in the [panel beside the story](stories.md#the-panel-beside-the-story). No character knows of the conversation, and nothing said in it enters anyone's memory.

## What it reads

A long story does not fit in one request, so the co-writer starts from an outline and looks up the rest:

- **Sent every time:** the premise, the Notes, the cast with their descriptions and how they know each other, the story so far in a summary, the latest messages of the open branch, as many as [a reply](simulation.md#starting-values) gets, and the last 20 messages of the conversation itself. In a book, the chapter summaries take the summary's place, and [the plan](write.md#the-plan) and the open threads come with them.
- **The summary** is the co-writer's own, written from the messages once they no longer fit, and extended as the story grows, a large block at a time. A character's summary would not do: it holds what that character keeps to themselves.
- **Looked up:** messages by words or by meaning, a stretch of the story, what one character heard, and, where it is allowed, what they remember, feel, and thought. It looks in the open branch, and in another one when the question is about that one.

An answer takes at most 8 lookups, and each returns at most 4,000 characters, so that one question cannot spend without end. It says so when it stopped there. A model without tool calls writes its searches in a first request and answers in a second, as [Recall](simulation.md#recall) works.

It links the messages it relies on. A link it makes up, to a message that is not there, is removed.

## Secrets

In Chat and Play, the co-writer **is not sent** what characters think, feel, and remember, so it cannot let it slip. It is told that it was left out. When a question needs it, such as whether Mara is lying, it answers from what the player has seen and offers **Show me**, with what that would reveal and about whom. Only then is the question asked again with that character's memory and thoughts.

**Don't ask again in this story** is beside it, for a player who does not mind. In Write it never asks, because the author is not the one being kept in the dark.

Rejected: **sending everything and telling it to be discreet**, which leaves the keeping of every secret to the model that is reading it. A hint is enough to spoil a betrayal.

## Proposals

It can propose a change instead of only describing one:

- a different text for a message, or a new line for the message box,
- a memory corrected or pinned, where it was allowed to see it,
- a Note, new or changed,
- in a book, a change to the plan.

**Nothing changes until the player accepts it**, one proposal at a time, shown as what is there and what would replace it. An accepted one is an ordinary edit, with everything [editing](branches.md#changing-a-shared-past) means, Try it as a new branch included. A new line goes into the box, for the player to send. A proposal whose target has changed since says so and cannot be accepted. It never proposes to delete anything.

What it says about the story is a model's reading, and can be wrong. The interface does not present it as a check that found everything.

## A second model

A branch can name a second model, for the co-writer and for [planning, reading, and checking scenes](write.md#writing-a-scene). It is optional, and the story's own model does everything unless the player picks one. The Story tab and the co-writer both show which is in use.

A strong model for thinking about a story can cost many times what a good one for writing it does, and one setting for both would make the player pay that price for every line. The steps of a [reply](simulation.md#a-reply) keep to the story's own model, in every way to tell a story.

Rejected: **a model for each step**, a page of choices nobody can judge. Rejected: **offering the second model for replies too**, where it would have to be explained and would double the settings of somebody who only chats.

## What it costs

Each answer is one request, or a few when it looks things up, billed by the provider like a reply. The panel says so before the first one. What it costs counts in [what the story has cost](stories.md#what-a-story-has-cost), on a line of its own.

## What is stored

There is one conversation per story, across its branches. Each question records the branch and the message it was asked at, since "why did she do that?" means something else fifty messages later, and the panel shows a line where that changes. Proposals are kept with what became of them. The summary names the message it reaches, so it holds for every branch that shares it.

It is stored with the story, goes with it in [a backup](backups.md#export-and-import), and goes when the story does. **Start over** clears it after one confirmation. Older messages stay readable and are no longer sent, past the last 20.

Rejected: **a conversation per branch**, which would lose the thread of what was being discussed on the way from one branch to another, often the very thing being discussed.
