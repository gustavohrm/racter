---
status: APPROVED
last_updated: 2027-01-01
scope: How a character stays the same someone through a story: who speaks and who hears it, the reply pipeline, memory, personality, emotions, grudges, the structured answers the steps ask for, what the user sees of them, how their cost is kept down, and the values they start from.
---

# Simulation

A model keeps nothing between replies. For every reply, Racter sends it text, it writes the next message from that text alone, and it forgets. A character who is still angry ten messages later is angry only because the text Racter sent said so. Memory, mood, and opinions are notes Racter keeps for the character and gives back to the model, and this spec is how those notes are written, found, and used so that a character stays the same someone for a thousand messages.

It targets the three ways roleplay apps fail, each traced to its cause:

- **Mood whiplash and recency bias.** One request remembers, decides how the character feels, decides what they do, and writes the prose, while streaming. The model takes the easy path and continues the tone of the last few messages. The [pipeline](#a-reply) separates deciding from writing, and [emotions](#emotions) change by bounded steps with a stated cause.
- **Personality drift.** The character is a paragraph at the start of a long prompt, and models attend most to the start and the end of what they are sent. Deep into a story the definition sits in the low-attention middle, and the character slides toward the model's default voice. The [personality](#personality) is structured, read explicitly by the step that decides, and repeated right before the reply.
- **Forgetting what matters.** Memory found by matching words misses what a person would never miss: asked for a loan, a character should remember being robbed by the asker, though no word is shared. And what is still in view is not always used: models miss a fact placed deep in a long context, so a story that fits the model's window can still lose one. [Recall](#recall) searches by meaning, ranks by importance as well as relevance, and runs for every reply, so what it finds is set before the step that decides, whether or not it is still among the recent messages.

Nobody has shown that any design fixes these, so none of this is taken on faith: the [evaluation](#evaluation) measures each part, and a part stays only while it earns its place.

A story has a cast of one or more characters, as [Stories](stories.md) describes, and each of them is simulated on its own: its own memory, mood, feelings, and private thoughts. Nothing here is a special case for one character or for several. A cast of one leaves out the step that decides who speaks, because there is nobody else to.

A story can have [branches](branches.md). Every step works on the one that is open and sees a single line of messages, as [How a story with branches is read](branches.md#how-a-story-with-branches-is-read) requires, so "the story" below means the story along that branch. This document describes Chat. [Write and Play](modalities.md) build on the same characters and say there what they change.

## Who speaks

A message from the user starts a **round**: one or more characters answer, one message each, until the scene comes back to the user. Characters answer each other, cut in, and carry on without the user writing a line between each, and the user can cut in too.

With two or more characters, a small step, **Turn**, runs after the user's message and after each character's. From the cast, the latest scene any of them wrote, the [directions](#directions), and the latest messages, it answers two things:

- **Who heard the message**, as [Who knows what](#who-knows-what) uses it.
- **Who speaks next:** a character, and whether they are cutting in, or the user, which ends the round.

The rules around it are Racter's, not the model's:

- **The first answer comes from the character last spoken to**, unless the message turns to someone else or somebody would plainly cut in. The user can also press a character to have them answer, and Turn then settles only who heard.
- **A round always has a first answer.** Turn can hand back to the user only after a character has spoken.
- **[Side characters](stories.md#casts-and-side-characters) are never picked.** When a message turns to one of them, a character who is there answers and voices them in the same message.
- **A round has a limit** on messages in a row, set per branch as how much the characters talk among themselves, with its default among the [starting values](#starting-values). At the limit the user is up, and Continue starts another round without writing anything. Without a limit, two characters who enjoy an argument would spend the user's credit until someone noticed.
- **The user cuts in** by sending a message. The reply being written stops and keeps its text so far, as [Providers](providers.md#replies) describes, and a new round starts from what the user wrote. Stop ends the round as well as the reply.
- **A character who cuts in does so at the start of their own message**, and is told that they are interrupting. The message before it is whole.
- **A failed Turn never fails a reply.** Racter then picks the character the message names, else the one last spoken to, else the last who spoke, treats the message as heard by whoever heard the one before it, and hands back to the user after that one reply. When it fails after a character has spoken, the round ends there.
- **A failed reply ends the round.** What was already said stays, and trying again picks up with the same character.

Each message in a round is a whole reply with its own cost, so a round of three costs about three replies, plus one small request a message for Turn.

Rejected: **one answer per user message**, which makes the user write a line before every character's, or write the characters' lines for them. Rejected: **rules alone**, such as taking turns in order, which cannot tell when somebody would interrupt or when a scene is done. Rejected: **every character present appraising every message and the keenest speaking**, the closest to a real room, at the price of a full appraisal per character per message. Rejected: **one request that writes all the characters**, which is what most apps do: they share one mind, so secrets leak and the voices run together. Prose needs one voice on the page, so [Write](modalities.md#write) has one writer, who only words what each character has already decided alone.

## Who knows what

A character knows what they witnessed or were explicitly told. Each message records who wrote it and which characters heard it, so someone in the next room, someone who had left, and someone a whisper was kept from do not know what was said.

- A character's requests hold only the messages they heard. A message they did not hear is not there to be ignored, so it cannot slip out. Their own messages are theirs, and everyone else's carry the name of who wrote them.
- What a character felt or thought in private, their appraisal, is never sent for anyone but them.
- The user can correct who heard a message. That changes the story the characters lived, so it rebuilds memory from that message on, as an edit does.
- Everything in [Memory](#memory) belongs to one character, the scene included: two people who saw the same fight remember two fights. They may then disagree on a small detail, such as who holds the lantern, as people do.
- A character added later starts with nothing that was said before. A returning character keeps only what they already knew and what they learn on return.
- What each knows of the others at the start is what the story says of [how they know each other](stories.md#casts-and-side-characters). Another character's description is never sent to them, because a description holds secrets.

Filter messages by who heard them before building a character's context, summary, searches, tool results, and reflections. A choice not taken and a message on another branch never enter anyone's. Turn names who heard a message as it is said, and changes nothing recorded earlier.

Rejected: **one shared memory with a note on who may know what**, which leaves the keeping of every secret to the model that is reading it.

Rejected: **one scene for the whole story, since those present share it**, which is how it first worked. Those present are not always everyone, and whoever writes the scene writes what they know into it. In the [run with three characters](../../apps/eval/reports/2026-12-24-lamp-af82b400.md), a secret one character told the user alone reached the scene, on two of the four models the other two characters then stored it as something they knew, and on a third one of them said it aloud ([#89](https://github.com/gustavohrm/racter/issues/89)). With a scene each, the same story was played again to message 150 on the same four models, with three secrets in it. None reached the memory of a character it was kept from, and in 80 replies to a leading question nobody gave one away.

## A reply

Each reply is one character's, and runs these steps, in order:

1. **Recall.** Given the character, the recent messages, and the user's new message, the model writes what to search their memory for, as short queries: first what the message asks or brings up, such as "what the ferryman at Harrow charged Ana for the crossing", then the past that bears on the moment, such as "the night my brother locked me out in the snow". Racter searches the story's memory with them and with the new message itself, as [Recall](#recall) describes.
2. **Appraise.** A private step, in character: given the personality, the scene, the current emotional state, open intentions, grudges, directions, and what was recalled, what the character notices, how they feel about it and why, what they want, and what they do. Its output is the character's inner state for this reply and a proposed change to their emotions and grudges, with its cause.
3. **Check.** A critic reads the appraisal against the personality, the scene, the facts in memory, and the emotional state, before a word of the reply is written. A contradiction, such as a change of mood the story gives no cause for, a grudge let go for nothing, a decision the character's limits rule out, or a fact the character has wrong, sends the appraisal back once with the critic's note. What a [direction](#directions) asks for is a cause, so Check never sends back an appraisal for following one.
4. **Speak.** The model writes the reply from the appraisal: it puts a decision already made into the character's voice. The personality's voice and limits, and the directions, are repeated right before the reply. It writes this character alone: never the user's, and never another member of the cast. Anyone else, such as a waiter with one line, is voiced by whoever is speaking. This is the step that streams to the user.
5. **Reflect.** In the background, after the reply, for the character who spoke: the scene, what of the exchange will last as episodes, facts, and intentions, the grudges, the emotional state, and, every so often, new or revised beliefs, as [Memory](#memory) describes.

Every step uses the branch's model, for every character in it. Whether one of them does as well on a cheaper model is an [open question](#open-questions), and the optional [second model](providers.md#a-second-model) does not change a reply. A failed step before Speak fails the reply, which keeps the user's message and offers to try again, as [Providers](providers.md#replies) describes. A failed Reflect leaves the reply as it is, and the details panel says memory is behind.

A reply starts from current memory. When the user sends a message while a reflection is still running, the reply's steps wait for it; when an earlier reflection failed, the reply runs the missed reflections first, in order, so Appraise never reads a mood from before the last exchange. It waits for its own character's reflection only: another character's can still be running, and writes nothing this one reads. If that catch-up fails too, the reply goes ahead on the memory it has, and the panel keeps saying memory is behind: a story never stops because its memory could not be written.

Recall, Appraise, and Check run before the first word of the reply, so the reply starts a few seconds later than a single request would. The story shows that the character is thinking meanwhile, and which step it is on: catching up on what happened, remembering, working out how this lands, reading it over, and writing it again when Check sent the appraisal back.

- **The appraisal is the proposal.** Appraise proposes the change to the relationship and the mood. Racter bounds it before Speak, so the change Speak is told about is the change that is applied. Reflect applies that same proposal and does not decide again, so one reply has one account of why the character changed. A reply with no valid stored appraisal, because the user edited it, it was imported, or it was written without Appraise, has Reflect propose the change itself.
- **The appraisal is stored with the reply**, as JSON in the message's `thoughts`, beside the texts Recall found, which the details panel shows. A field too long to keep is shortened to fit, and a stored appraisal that no longer fits its schema is treated as absent.
- **A reply that fails keeps no text.** When the provider fails during Speak, the text received so far is discarded, since the user is offered a retry and a half reply saved beside it would be a second answer to the same message. When the user stops a reply, the text so far is kept as the character's message, as [Providers](providers.md#replies) says, and stopping before Speak starts keeps nothing. Replies are also limited to 100,000 characters: a reply that reaches the limit is stopped there, saved exactly as shown, and marked as stopped, so the story never holds more than the user saw.

### Characters who stay quiet

A character who hears a message and does not speak costs nothing at that moment. Their exchange runs from their last reflection to their next reply, so what they heard is in the messages their next Appraise reads, and is reflected with that reply. When more has gone by than the [starting values](#starting-values) allow, they reflect on it first, in one request for the whole stretch up to the message they are about to answer, and then answer. The details panel says when a character's memory was last brought up to date, since one who has been quiet for a while shows how they felt back then.

Rejected: reflecting for everyone present after every message, which charges for the inner life of characters who may never speak again.

### Why it is built this way

Rejected: **one request per reply, with the notes in the prompt**, which is what most roleplay apps do and what the first draft of this spec did. It is the cause of the whiplash and the drift above. Rejected: **the reply also writes the state update**, as structured output after the prose. It is one request instead of several, but it splits the model's attention between being the character and analysing them, which flattens the prose, and many roleplay models do not produce structured output reliably. Rejected: **checking the finished reply** instead of the appraisal. The reply streams as it is written, so a rewrite would replace words the user has already read, and holding the reply back until it passes would cost the streaming. The mood and the decision, where whiplash and out-of-character choices start, are settled in the appraisal; whether a check of the finished text catches enough more to be worth either cost is the [evaluation](#evaluation)'s to show.

## Memory

Each character’s memory of a story has layers, like a person's. The recent messages and what Recall brings up for a reply are its working memory, what the character holds in mind while answering; the rest is long-term memory, split the way people's is: what happened, what is true, what they concluded, and what they mean to do.

- **Recent messages:** the last stretch of the conversation, sent as it is.
- **Scene:** where they are, who is present, the time and how much has passed, and the physical situation, such as an injury, the weather, a locked door, or who is holding the lantern. Models lose these inside prose, which is how a character sits down twice or someone who left the room speaks, so the scene is kept apart and sent with every step. It is one entry, replaced by each reflection rather than added to, so it is where the state of the moment goes. It is as old as the character's last reflection, so for one who has been quiet since, the steps are told how many messages ago it stood that way.
- **Summary:** the story so far, in a paragraph or a few, covering what has left the recent messages.
- **Episodes:** what happened that the character would still remember days later, one entry per event, such as "Mara burned her brother's letter after you read it aloud", with the messages it came from, when in the story it happened, how important it was to the character, and how strongly it affected them. Passing an object or crossing a room is not an episode.
- **Facts:** what stays true, about the user's character, the world, and other people, such as "Mara's sister is called Ana", "the cat is called Tuppence", or "you are afraid of deep water". A state that lasts only for the moment, such as "Pip is holding the lantern", is the scene's, not a fact. A fact that changes gets a new value, never a second fact beside the old one, and keeps its earlier values as its history: a change is part of the story, and a revision can drop a detail the story still needs, such as the time a stopped watch showed. A value that a correction by the user replaced, or that a deletion removed, was never true, and is not kept in the history.
- **Beliefs:** what the character has concluded about people, the user's character above all, such as "they keep their promises, even when it costs them". Beliefs are formed from episodes over time, cite the episodes behind them, and are revised when new episodes contradict them. They are the opinions about you that change with what you do.
- **Grudges:** what someone did to the character that they have not got over, as [Grudges](#grudges) describes.
- **Intentions:** real plans, promises, and goals, the character's own and those made to them, such as "confront my brother at the harbour" or "you promised not to tell the crew", each open, kept, or broken. What someone is about to do in the next line is not an intention. They are what makes a character follow through and want something beyond the next message, and a promise broken is an episode that beliefs are formed from.

Reflect writes the scene, episodes, facts, intentions, and grudges after every reply, and the emotional state last. It writes and revises beliefs every few replies, from the episodes since the last time. It rewrites the summary only when messages are about to leave the recent messages, and then retires a large block at once, so the start of the prompt changes rarely, which [Cost](#cost) depends on. The recent messages are the latest ones that fit a budget, and the summary is rewritten when the messages it does not cover fill most of that budget, retiring the oldest of them until about half remains, as the [fixed values](#fixed-values) set. The window keeps a minimum of latest messages even when they exceed the budget, so it can still show some the summary already covers.

A failed summary rewrite fails nothing else: the reflection keeps everything else it wrote, the earlier summary stays, memory does not count as behind, and the story says the summary could not be updated. The summary is asked for again a few replies later, as the [fixed values](#fixed-values) set, so a model that cannot write one costs a failed request every few replies rather than on every one. Until a rewrite succeeds, the messages that left the recent ones reach the character only through what Recall finds. The wait is counted while the story is open, so opening it again asks at once. Rejected: failing the whole reflection, as it first did, which with a model that kept retelling the story instead of summarising it stopped memory for good and charged the user for the same failed request on every reply ([#57](https://github.com/gustavohrm/racter/issues/57)). Rejected: taking the summary as plain text and keeping whatever came back, which would put such a retelling at the start of every request.

Reflect records only what lasts and is not already in memory, because every entry it adds is one more that Recall ranks against the rest: a memory that grows by twenty entries a reply buries the one fact a later reply needs, such as the name of an old teacher, under near-identical episodes and passing states, and the reply invents what it could not find. Each exchange is reflected once, so a reflection records what happened in the latest exchange and never retells an earlier event. It is shown the facts and open intentions it may revise, those the exchange mentions and those changed most recently, and does not record again what they already say. It is not shown the episodes: the latest exchange is the only one whose episodes are not yet written.

One reflection adds at most a few new episodes, facts, and intentions, as the [starting values](#starting-values) set. The instruction states the limits, and when a model returns more, Racter keeps the first of each kind up to its limit and drops the rest. A revision, a new value for a known fact or a new status for a known intention, does not count: it adds no entry, and dropping it would leave memory saying what the story has since changed. Rejected: **the limits in the schema alone**, which not every provider enforces, so they hold only for some models. Rejected: **refusing an answer over the limits and asking again**, which costs the player a request for an answer whose first entries are usable.

Automatic memory and ordinary corrections are versioned. A change to any entry, such as a fact's new value, a belief revised, an intention kept, the scene, the emotional state, or the summary, is stored as a new version of it, and every version records the message it was written after. A step reads each entry's latest version. When a message is edited or deleted, as [Stories](stories.md#playing-a-story) describes, any reflection running for the story is cancelled, every derived version written from that point on is discarded on [every path through that message](branches.md#how-a-story-with-branches-is-read), which returns each entry to what it was at that point, and Reflect runs again over each reply that follows, in order. [Another version](branches.md#versions-of-a-reply) of a reply discards nothing: each version has the memory written after it. Preserve [pinned memories](#pinned-memories) through a rebuild and apply the player’s decisions about affected sources. A reflection writes nothing unless the messages it read are still stored as they were when it started, so one that finishes after an edit cannot bring back memory of a message the user took back. One that finishes after the user moved to another version or branch still writes, since what it read still happened there. The character then remembers the story as it now reads, never a version the user took back. An ordinary correction made by hand is a version like any other, so one made after that point is discarded with the rest, except that the user's correction keeps precedence over what Reflect writes. A correction made before the first message is allowed, and is kept apart from every message, so no change to a message discards it.

A reflection that was cut short, by an error or a closed tab, wrote no emotional state, and the memory counts as done only as far as the latest emotional state Reflect wrote. The next catch-up therefore runs the reflection again, and replaces what the cut-short attempt did write. Catch-up rebuilds each missed exchange from memory as it stood then, which is the versions written before that reply and the user's corrections made up to that point, never from the memory as it is now, so a catch-up after several missed replies reads them in order as a reply would have.

### Pinned memories

[Remember this](stories.md#pinned-memories) pins a fact or episode in the character’s existing memory, at most 20 for each character. Record changes to the pin with the entry’s versions, including when each took effect and the message it came from, if any. A new branch starts with the pins in force at its split point. Pinning, editing or unpinning in one branch cannot affect another.

Include each pinned entry once in Appraise, Check and Speak for that character from the next reply, even if Recall finds no match. Reflect cannot replace it or give a conflicting automatic entry precedence. Unpinning returns the entry to the usual ranking and reflection rules. It can still come up when relevant.

Show the user what is being supplied. A model can still improvise the wrong answer. For exact words the user can write the line, with [Act or Tell](modalities.md#the-message-box). Never silently truncate pinned memories to fit a model. If the required context cannot fit, identify the problem and offer to edit the entries or pick another model before retrying.

### Recall

The scene, the open intentions, pinned memories and the grudges go to Appraise with every reply. The latest message is searched as one more query, and counts more than any query the model wrote: a query can miss what the message plainly asks, such as the name of a ship said fifty messages earlier, which the message's own words find. The model's queries bring up what those words do not: its first names what the message only points at, and the others are for the past nobody mentioned. Each query is searched against the episodes, facts, and beliefs by meaning, using embeddings computed in the browser, and by words, for names and other exact terms. Matches are ranked by relevance to the query, importance, and how recent they are, and the best few go to Appraise, with the messages an episode came from when they matter. The ranking is built from the [fixed values](#fixed-values) below:

- Each query makes two ranked lists, one by meaning and one by words, and merges them by reciprocal rank fusion, which needs no common scale between a similarity and a word match. A match by meaning counts only above a similarity floor, so a story with nothing related brings up nothing. An automatic entry that neither list found is never recalled, however important it is. [Pinned memories](#pinned-memories) bypass this ranking.
- An entry's score is its relevance, its importance, and its recency, weighted. Facts and beliefs have no importance of their own, so a fact counts as 3 of 5 and a belief as 4. Recency halves with the messages since the entry was written.
- The best scores take half the places. The rest go first to the entries some list ranked first or second, best score first, and then by score. The merge makes a first place in a list barely outweigh a tenth, so without this, an old fact that one query found first loses every place to recent, weightier memories that another query found, as [#58](https://github.com/gustavohrm/racter/issues/58) measured: a question about who ran the club before the character never brought up the stored answer.
- A fact is found by any of its values, current or earlier, and ranks by the best of them. A recalled fact brings its latest earlier values, each with how many messages ago it stopped being true, so the character knows both what was and what is.
- Only a vector from the embedding model in use is searched by meaning. An entry embedded by another model is found by words until the story's vectors are computed again, which the next opening of the story does.
- Computing them again writes a new version of the entry, written after the same message as the one it replaces, and only when that version is still the entry's latest, so a correction or a reflection made meanwhile is never overwritten.

The model is told to search for what happened and what is true, because that is what memory holds, and each of its two kinds of query comes with an example. The instruction used to ask what the character would wonder about, with "has this person lied to me about money?" as its example, and the models answered it with worries, such as "Did he lie to me about the tram and the air, and did he know it when he said it?", which match no memory of what was asked ([#65](https://github.com/gustavohrm/racter/issues/65)). Asked 100 questions whose answer was in memory, over two stories and four models, the search brought the answer up for 76 with that instruction, and for 87 and 93 with this one, asked twice. Whole replies moved less: of the 104 questions with an exact answer in those two stories, 88 were answered right before and 90 after, which is too close to call a difference. In 9 of the 14 wrong answers the character had been given the answer, and dodged the question or got it wrong, which no search fixes.

- Rejected: **ranking the matches another way**, such as keeping places for what the latest message found. On the same questions no ranking tried added more than about 3 in 100 to the better queries.
- Rejected: **asking for questions rather than phrases**, which found 86 and 90.
- Rejected: **searching with the latest message alone**, which saves a request and found 78. It misses whatever the message only points at.

A model that supports tool calls can also ask, during Appraise, for messages by words or by stretch of the story, or for episodes of a kind. A model without tool calls works from what Recall found.

Embeddings are computed in the browser by a small model, downloaded once and kept by the browser, so search by meaning costs nothing per query, needs no second key, and sends no story text anywhere. [Architecture](../architecture.md#embeddings) records how. Rejected: an embedding API, which is better at the margins but is one more request per search, one more key or origin, and story text sent to one more party.

## Personality

The personality is the character's definition written for the steps that read it, kept on the character as [Stories](stories.md#characters) describes:

- **Traits:** how they come across, such as guarded, dry, quick to anger.
- **Values:** what they will defend, and what they despise.
- **Fears and wants:** what drives them, on the surface and underneath.
- **Voice:** how they talk: register, rhythm, favourite words, what they never say.
- **Limits:** what they would never do, whatever the user asks of them.
- **Under stress:** how they react when threatened, cornered, embarrassed, or hurt.
- **How they forgive:** what it takes, how long, and what they never forgive, such as "quickly, and brings it up for years" or "says it is fine; it is not".
- **Temperament:** the emotional state they return to when nothing is happening, in the terms of [Emotions](#emotions).

Appraise and Check read all of it. Speak reads the voice and the limits. Rejected: **a free-text description alone**, which is what the model drifts away from: nothing in it tells a step which parts must hold.

## Emotions

The emotional state is written by Reflect and read by Appraise:

- **Mood:** a few sentences on how the character feels right now and why, such as "shaken, and angry at you for reading the letter, though relieved it is gone".
- **Relationship:** a few levels toward each person who matters, the user's character and every other member of the cast, such as trust, affection, and tension, each on a short named scale. Minor characters have no levels; what the character thinks of them is a belief.

Change is bounded in code, not left to the model. Appraise proposes a change with its cause; Racter applies it at most one step per level per reply, and with nothing pushing them, the levels drift back toward the character's temperament over the story. One rude line can sour a mood; it cannot flip trust from its top to its bottom.

- **The ends are hard to reach.** The nearer a level is to either end, the more replies in a row have to push it before it takes the next step, while a step back toward the middle always takes one. Without this, a few kind replies put trust at its top, where a rescue has nothing left to change ([#68](https://github.com/gustavohrm/racter/issues/68)). The count starts again once the level moves, or the user corrects it. The details panel says what a reply pushed, since not every push moves a level.
- **An end does not last.** A level at either end drifts back after fewer replies that leave it alone than one short of it, so complete trust is a moment and trusting is where it settles, unless the end is the character's own temperament. An open grudge still holds distrust, dislike, and tension there.
- **Feelings for someone keep while they are away.** Only replies in a scene with that person count toward the drift, so a week apart does not cure anything by itself.

The first two were chosen by replaying what the evaluation's 18 saved memories proposed, without asking a model again. In the median story, two or more levels stood at an end in 84% of the replies with neither of them, 54% with the first alone, and 25% with both, from 0% to 60% across the stories. A model that reads the calmer levels may propose other changes, which only a run can tell. Rejected: **three and six replies for the last two steps**, which left 35%, and left an end lasting as long once reached.

Rejected: **six emotions as numbers from 0 to 100**, which the first draft of this spec had. Models do not keep numbers consistent, so a score jumps from 20 to 85 and back on one sentence, and a single "liking" number cannot hold "trusts you but is furious with you".

## Grudges

Levels alone forgive everything. They drift back whatever pushed them, so a betrayal wears off after a few quiet replies as an awkward joke does, and a character who is meant to be stubborn is not. A grudge is what does not wear off by itself.

- It holds who it is against, what they did, with the episodes behind it, how deep it goes (a slight, a hurt, or a betrayal), what they could do or say in the story to mend it, and whether it is open, softened, or forgiven.
- **It starts** when something crosses what the character values or fears, never for every rude line. Appraise proposes it, Check reads it against the personality, and Reflect stores it, as with any change of emotion. Behind it goes the episode of that exchange that affected the character the most. Told again in the same words, it is the same grudge, not a second one. Where a reply has no appraisal, as when a character only listened, or when an edit earlier in the story took back a grudge the appraisal moves, Reflect's own proposal stands in, by the same rules.
- **While it is open,** trust and affection toward that person do not drift up and tension does not drift down, however many quiet replies go by, and none of those replies counts toward the drift, so the levels start to recover only once it softens. A change with a cause still moves them, and so does the drift the other way. Every open or softened grudge goes to each step with each reply, as open intentions do, so it is there without anything having to recall it.
- **It moves for a reason:** an apology, an act that costs something, time together, an explanation that changes what happened. How much it takes is the personality's, in how they forgive. It moves one stage a reply at most, and Check sends back a forgiveness the story gives no cause for. A character may never forgive, and may say they have when they have not.
- **Forgiven is not forgotten.** The episode stays, the levels are free to recover at their own pace, and the same thing done again opens the grudge again, one degree deeper. For that, Appraise, Check, and Reflect also see the latest forgiven ones. One that had only softened opens again as deep as it was.

It works the same between two characters as toward the user.

Rejected: **stopping the drift for good**, which freezes a passing mood along with a betrayal. Rejected: **leaving it to beliefs**, which are written every few replies, reach a reply only when Recall finds them, and hold back no level.

## Directions

The interface calls a direction a [Note](stories.md#directions). The simulation uses the active set for this reply.

- **Every direction in force goes in, as written,** to each step that decides or writes: Turn, Recall, Appraise, Check, and Speak, placed last, where a model attends most. One given to a single character goes only to that character's steps, and to Turn. The model judges whether a condition such as "when her brother comes up" is met.
- **Earlier versions the user kept** go to Appraise beside the current one, marked as no longer true and with how long ago each stopped: a character who has moved on from a death plays differently from one who never minded it. They never go to Speak, which would only blur what to do now.
- **It is not memory.** Characters do not know of directions, never mention them, and Reflect stores none. What a character does because of one is part of the story, and is remembered like the rest.
- **An event is different.** What happened in the story is a message, and can be reflected into memory. A Note only steers how a reply is written. [Remember this](#pinned-memories) keeps a fact or episode in the character’s context.
- **It outranks everything else the model reads,** the limits of the personality included, since the user wrote both and this one last. Check never counts following one as a contradiction, and what it asks for is cause enough for a feeling to move.
- **It does not outrank the bounds in code.** "She forgives him" is a cause for a grudge to move, and it still moves one stage a reply.
- The appraisal says which directions it followed, and the details panel shows them.

Rejected: **finding the directions that apply by search**, as Recall finds memories: a miss drops the user's instruction in silence, to save a few hundred tokens.

## What the user sees

The story's details panel, closed by default, shows, for the character picked in it, the scene, the mood and the relationships, the grudges, the intentions, the beliefs, the facts, the episodes, and the summary. The user can correct each of them, and delete each but the mood and the relationships, which a character always has: with no reply yet they show the character's temperament, and a correction there works before the first message. The next reply uses the correction. It also shows the last reply's appraisal, the character's inner state behind what they said, and what Recall found for it.

A grudge shows as held, softened, or forgiven, with what could mend it and what it began after: the last thing that person said in front of the character, up to the message the character first held it at. A list of grudges without these left the user with no idea where one came from or what to do about it. Rejected: **a note in the story when a grudge starts**, which gives away what a character feels before they have shown it.

## Cost

A reply is several requests instead of one, so the steps are built for prompt caching, which providers bill at a fraction of the normal price when a request starts with the same text as a recent one:

- Every step's request for a character starts with the same text, in this order: the character and personality, the persona, the premise, how the cast know each other, the side characters, the summary, and the messages they heard. Each character of a cast has such a start of their own. Turn's request is short, and has its own. A story only grows at its end, so each reply reuses nearly everything the last one sent, and the steps of one reply reuse each other's.
- What changes goes last: the scene, recalled memories, open intentions and grudges, the emotional state, the appraisal, the directions, and the step's own instruction.
- The summary, which changes the start, is rewritten rarely and in large blocks, as [Memory](#memory) describes.

Through OpenRouter, OpenAI, Google, and DeepSeek models cache on their own, and Anthropic models cache where the request marks it, which Racter does. A model served without caching costs the full price for each step. Racter shows what a reply costs only where it was measured, as [Providers](providers.md#what-racter-knows-about-a-model) records.

## Evaluation

What each part above is worth is measured before it is built on: an evaluation of long scripted stories with probes, such as asking at message 400 about something from message 30, provoking the character to see whether they stay themselves, or insulting them once to see whether they swing and swing back. A judge model scores each probe. A step of the pipeline stays only while removing it lowers the scores, and the open questions below are settled by it.

The evaluation calls real models, costs money, and needs a key, so it runs by hand, never in `pnpm verify` or CI, as [Tests](tests.md#not-covered-by-automated-tests) records. [Evaluation](evaluation.md) records how it is built.

## Open questions

Settled by the evaluation, and recorded here when they are. Until then, the [starting values](#starting-values) below hold:

- How many recent messages to send, and whether that is fixed or computed from the model's context window.
- How often beliefs are revised, how many recalled memories reach Appraise, and how much one reflection may add.
- Which relationship levels a character has, their scales, and how hard the ends are to reach.
- Whether a grudge holds and mends as a person's would, and whether an open one should also cap how far a level can rise.
- How many messages in a row a round should allow, and how long a quiet character can go without reflecting.
- Whether Check earns its latency on every reply, and whether a check of the finished reply catches enough more to be worth revising text the user is reading.
- Whether a cheaper model can take Recall or Reflect without lowering the scores.
- Whether the embedding model searches stories written in other languages than English well enough, as [Architecture](../architecture.md#embeddings) records.

### Starting values

Until a run settles a question above, the simulation plays on these values, chosen by judgment, not measured. Each lives as one named constant in `packages/app/src/simulation/`, so a run can vary it and a settled value replaces it in one place:

- **Recent messages:** as many of the latest messages as fit in a quarter of the model's context window, and never fewer than 12, counted at four characters per token.
- **Relationship:** trust, affection, and tension, each on seven named steps, from the lowest to the highest, with the middle step as neutral. The names are the interface's, and Appraise and Reflect see the same ones.
- **Change:** at most one step per level per reply, as [Emotions](#emotions) requires. With no change proposed for a level for 6 replies in a row, it moves one step toward the temperament; from either end, after 2.
- **Reaching the ends:** the first step away from the middle takes one reply that proposes it, the second takes 2, and the third takes 3, with no reply between them proposing the other way.
- **A round** has at most 3 messages from characters. The user can set a branch to 1 or to 6.
- **Turn** reads the latest 12 messages.
- **A quiet character** reflects before answering once they have heard more than 12 messages since their last reflection.
- **Beliefs** are written and revised every 5 replies.
- **Recall** writes at most 4 queries, and the 10 best matches reach Appraise.
- **Reflect** adds at most 3 episodes, 3 facts, 2 intentions, and 1 grudge per reply, not counting revisions of known ones.
- **Check** runs on every reply, and sends an appraisal back at most once.

### Fixed values

These are engineering bounds, not questions for the evaluation, so they are set in the code and are not among the values a run can vary. They are still chosen by judgment, not measured, and change when a reason to change them appears. A run that wants to compare two of them compares two builds of the code, which the [evaluation](evaluation.md#cost) keeps apart because its memory cache is keyed on the code the run imports.

- **Summary:** rewritten when the messages it does not cover fill 80% of the recent-messages budget, retiring the oldest down to 50%, and asked for again 5 replies after a rewrite fails.
- **Turn:** reads the end of each message, at most its last 2,000 characters, since who a message turns to is usually there.
- **Fact history:** a recalled fact brings at most its 3 latest earlier values.
- **Direction history:** a direction brings at most its 2 latest kept versions.
- **Grudges:** each step sees the latest 40 that are not forgiven, and Appraise, Check, and Reflect also see the latest 5 forgiven.
- **Recall ranking:** reciprocal rank fusion with a damping of 60, the latest message's lists counted 3 times, a similarity floor of 0.25, weights of 0.6 for relevance, 0.25 for importance, and 0.15 for recency, a recency that halves every 100 messages, and each list's first 2 matches kept for the places the score does not take.

## Structured answers

Turn, Recall, Appraise, Check, Reflect, and drafting a character's personality each ask the model for an answer in a fixed shape, checked against a schema written with `@codenhub/validation`. Models differ in what they promise about that shape, so the request uses the strongest promise the model makes, as the provider lists it:

1. A model that supports structured outputs is sent the schema and held to it by the provider.
2. A model with only a JSON mode is asked for JSON, with the schema in the instruction.
3. Any other model is asked for JSON in the instruction alone.

Every answer is checked against the schema whatever the model promised, and an answer that fails is asked for again once, with the failure named. An answer cut off at the [longest a request may get](providers.md#replies) is asked for again without being sent back, since the player would pay for the runaway text a second time. A second failure fails the step, as [A reply](#a-reply) and [Who speaks](#who-speaks) say a failed step does. Rejected: only offering models that support structured outputs, which would drop most models tuned for roleplay, the ones people choose for how they write. Rejected: a separate model for the analytical steps of a reply, which is an open question above for the evaluation to settle, not a default.

## Contract

The pipeline needs the provider contract to carry tool calls and structured output, which the AI SDK supports, as [Architecture](../architecture.md#providers) records. Each comes with its rules in the provider contract suite, in the change that first uses it.
