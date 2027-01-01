---
status: APPROVED
last_updated: 2027-01-01
scope: The three ways to tell a story (Chat, Write, and Play), the message box, who writes what, choices, the co-writer, finding the past, flashbacks, and turning a story into something else.
---

# Ways to tell a story

Racter has one kind of story. Somebody can talk with Mara for a year, write a book about her, or play through a night in which she hands them a letter and waits to see what they do. All three are the same story underneath, so a chat can become a book without starting again.

This document owns what each way of telling is like. [Stories](stories.md) owns the people, the setup, and the screens. [Branches](branches.md) owns trying something another way. [Simulation](simulation.md) owns how a character thinks, remembers, and answers. Chat is the only way that exists today. The [roadmap](../roadmap.md) says in which order the rest is built, and [What is not designed yet](#what-is-not-designed-yet) lists what each part still has to settle first.

## Three starts

| Start     | What it is for                                                           | What the page reads like                                                                      | Who writes                                                                                                      |
| --------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Chat**  | Talking with one character or several, for as long as it stays fun.      | One message per character, and the player's own.                                              | Each character writes their own message. The player is their persona.                                           |
| **Write** | A book: a beginning, chapters, and an end, or a serial that never stops. | Prose in chapters.                                                                            | One writer turns what the characters decide into prose, under the author's direction.                           |
| **Play**  | A visual novel with the player in it.                                    | Lines by character, with narration between them and choices at the moments that call for one. | Each character decides for themselves. The player picks a choice or answers in their own words, as one of them. |

- All three share their characters, memory, branches, [Notes](stories.md#directions), and [pinned memories](stories.md#pinned-memories).
- The way is picked when a story starts and changed in the story's settings. Changing it changes how the next scene is written and shown, and rewrites nothing. Rejected: **a switch that is always on screen**, which takes room in every story for something changed once, if ever.
- No way limits how long a story gets, and none needs an ending.

Rejected: **an outline written by hand, with linked scenes, as what a Story is.** It served an author who plans every route, and left out the author who wants to write a book with the AI: the model spoke only inside open conversations, so nothing in it could write a chapter. It also made a plan and its playthrough two kinds of record, which a chat could not grow into. Rejected: **a separate kind of story for each way**, which makes turning a chat into a book a conversion, with memories to carry across.

## The message box

The box under the story does one of three things. All three stay visible, and it remembers the one used last, since few people would find two of them behind a menu.

- **Act** speaks as a character. In Chat and Play that is the player's persona unless they choose someone else. What they write is that character's line, exactly.
- **Tell** writes narration, which goes into the story word for word.
- **Direct** says what should happen, such as "the lamp goes out and the letter changes hands", and the AI writes it. What the author typed is kept with what it produced, never shown as part of the story, and no character remembers having been told.

Direct asks for one thing now. A [Note](stories.md#directions) steers every reply until it is removed.

Act as the persona is all a chat needs: the characters answer and then [go on among themselves](simulation.md#who-speaks), and the player never has to steer someone into speaking to them. The AI never writes the persona's words, actions, or thoughts in Chat or Play. In Write the author may hand their own character to the writer like any other, and says so when they do.

## Write

A book goes wrong with length: the plot forgets what it set up, and people know things they were never told. The design holds two rules against that.

- **Every scene is the same size of job.** The writer never works from the whole book. Each scene gets its plan, the facts that matter to it, the threads still open, who knows what, and the exact passages it refers to, looked up from earlier chapters. Chapter forty is written from as much as chapter two.
- **The characters decide, and one writer writes.** Each character who matters in the scene privately works out what they feel, what they want, and what they do, from their own memory alone, as in [a reply](simulation.md#a-reply). One writer then turns those decisions into prose, because a page of fiction needs one voice and a chapter cannot be a row of separate messages. The writer is given what each character shows, and what one hides only as far as the prose must hint at it. That lowers the risk of a secret leaking and does not remove it, which is why Chat keeps one message per character, each written from that character's mind alone.

After a scene is written it is checked against the story, and a contradiction is marked where it stands, with the passage it contradicts and a suggested fix: Mara holds the letter in the hand that chapter 2 says no longer closes. The author applies the fix or keeps the line as meant. The check never rewrites by itself, and never claims to have found everything.

Changing an earlier chapter lists the later passages that may no longer fit, with links. None is rewritten until the author asks.

No design makes a long book free of contradictions, and Racter does not promise one. A [comparable system](https://arxiv.org/html/2609.35759v1) held its rate level up to 100,000 words and still made about seven consistency errors per 10,000 words, and an [automatic checker](https://arxiv.org/html/2603.05890v1) found 55% of the errors in its test. What is promised is that a long book reads no worse than a short one. Writing is not called ready until Racter's own [evaluation](evaluation.md) has measured that.

## Play

At a moment that calls for a decision, the AI offers a few things the player could do, such as burning the letter or delivering it, and always room for their own answer. Picking one plays it as the player's move. Nothing is offered when nothing is at stake, and the player can write instead of picking at any time.

Going back to a choice and taking another starts a [branch](branches.md#branches), so what happened the first time is still there. That is how small decisions come to matter: each branch has its own memories and feelings from there on.

What characters hide stays hidden. Their thoughts are off until the player turns them on, and a reply [does not say what it changed](branches.md#versions-of-a-reply).

**A large cast.** A story can have dozens of characters, and not all of them can have a full mind in every scene, since cost and waiting grow with each one. The few who matter in a scene get one, and the rest are played from a short description, as [side characters](stories.md#casts-and-side-characters) are today. A minor character who starts to matter is promoted, and arrives remembering what they were there to witness.

Rejected: **choices mapped out in advance**, which can guarantee where a choice leads and let two routes meet again, but asks the author to write every route before anyone can play one. Routes that rejoin may come later, on top of branches. Two branches cannot meet again yet.

## The co-writer

The co-writer is somebody to talk to about the story, beside it rather than in it. It reads the whole story: every chapter and branch, the plan, and each character's memory and thoughts.

- It answers questions: why Mara said that, what has been left open, what could happen next, whether anything contradicts itself. It points to the passages it relies on.
- It proposes changes: a new line, a fix, a memory corrected, a turn for the plan. **Nothing changes until the author accepts it**, one proposal at a time. An accepted change is an ordinary edit, with everything [editing](branches.md#changing-a-shared-past) means.
- **Secrets.** In Play it asks before telling the player something a character is hiding from them. In Write it is open, because the author is not the one being kept in the dark. In Chat it asks, as in Play.
- No character knows of the conversation, and nothing said in it enters their memory.

It can run on a [second model](providers.md#a-second-model), because a strong model for thinking about a story and a cheap one for writing it are often two different models.

## Finding the past

One panel beside the story holds the co-writer, the characters, the past, and the branches. On a phone it fills the screen. Only one shows at a time, which is the cost of leaving the story readable next to it.

**Past** answers where something happened and who knows about it:

- **Search** and **As seen by**, as [Stories](stories.md#finding-something-in-a-story) describes, work in every story.
- **Chapters** and **open threads**, such as a letter nobody has asked about since chapter 1, come with Write, which is what produces them.

Wherever Racter says something about the story, it links to the message it comes from: a memory, a grudge, a contradiction, an answer from the co-writer.

## Flashbacks

A scene says when it happens. Without that, a character in a scene from ten years ago knows everything that came since, and the story's present jumps back with them. With it, a flashback gives each character only what they knew by then, and the next scene returns to where the story was. What happens in a flashback is remembered at its own time, not as news.

## Taking a story elsewhere

A story can leave Racter as the start of something else, in two different ways:

- **Export** writes out what is there, unchanged: a manuscript from Write, and a [Ren'Py](https://www.renpy.org/doc/html/menus.html) script from Play, with its lines, its narration, and the branches tried as choices. It is done in the browser and sends no request.
- **Adaptation** is a rewrite, and the co-writer does it: a screenplay, a manga script, an episode. It produces a new text and leaves the story as it was.

Either is separate from [a backup](stories.md#export-and-import), which is the only file Racter can read back.

## What is not designed yet

Each of these is designed, and approved here, before it is built.

- **With the co-writer and the message box:** how much of a long story the co-writer reads for one answer, what that costs, and where its conversation is kept.
- **With Write:** how a plan is made and changed, what ends a scene and a chapter, how many characters decide in one scene, how a secret is hinted at without being told, and what the evaluation must show before books are called ready.
- **With Play:** how the AI judges that a moment calls for a choice, who writes the narration between lines, how a large cast is stored and who counts as mattering, and how a Ren'Py script handles branches that never meet again.

Pictures of scenes and characters, voices, and video stay out until all three ways work in text, as the [roadmap](../roadmap.md) records. Conditions, inventories, hidden variables, and a graph editor are out for the same reason a hand-written outline is.
