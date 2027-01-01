---
status: APPROVED
last_updated: 2027-01-01
scope: Versions of a reply, branches of a story, comparing them, what each branch keeps for itself, changing a past that several branches share, and how a story with branches is read and remembered.
---

# Branches

Mara's answer was fine, and the player wonders what she would have said in a better mood. They burned the letter, and want to know what happens if they deliver it. Neither should cost them what they already have. So nothing that was written is thrown away to try something else: another take on a reply is a version beside it, and another course for the story is a branch.

A branch shares everything before the point where it split off. Rejected: **a full copy of the story for every branch.** It makes deleting simple, but each version of each reply would be a copy of the whole story, and two copies have no common past to compare them from. What sharing costs is care when the past changes, which [Changing a shared past](#changing-a-shared-past) settles.

## Versions of a reply

- **Another version** on a reply writes it again and keeps the old one, by the same character or by another. Arrows under it move between them: "2 of 3".
- It works on any character's reply since the player's last message, not only the latest. If others had answered that reply, their lines stay with the version they answered, and the round goes on from the new one, with no more talk than [the story allows](simulation.md#who-speaks). If nobody had, the new version ends there. Nothing is asked before writing one, since nothing is lost by it.
- Each version has its own memory. Going back to version 1 brings back what the character felt and remembered after version 1. Moving between versions sends no request, unless the memory of the one chosen was never written. Then the usual [catch-up](simulation.md#memory) runs. A reflection that finishes after the player moved to another version or branch still writes, since what it read still happened there.
- Beside the arrows, a line says what the version changed in how the speaker feels about the player, such as "Mara trusts you a little more". It compares the levels stored before and after, so it costs nothing. It shows in Chat and Write, and not in [Play](play.md#what-stays-hidden), where it would give away what she hides.
- **Once the player writes again, the arrows go.** A button among the message's actions then says "3 versions" and lists them in full, and each that is not in the story offers **Continue from this one**, which starts a branch. The count between the arrows opens the same list. Rejected: arrows on every reply for good, where a stray tap far back makes fifty later messages vanish from the page.
- Any version but the one on show can be deleted, along with what was answered to it, unless another branch shows it. Deleting the reply itself, from its actions, deletes every version of it, and says so first. Nothing limits how many are kept.

Rejected: **writing a reply again replaces it**, which lets a worse second take destroy a better first one.

## Branches

- **Branch from here** is on every message, the player's own included. The new branch opens at once, and the old one stays as it was. Making one sends no request.
- A branch's name is suggested from the first thing said in it and can be changed. The story's header names the branch once there is more than one.
- **Branches**, in the [panel beside the story](stories.md#the-panel-beside-the-story), lists them indented under where each split off, with when each was last played. From there one can be opened, renamed, compared, or deleted.
- **Compare** puts two side by side from where they split: the lines, each character's mood and levels, and the facts and episodes only one side has. It reads what is stored and sends no request.
- Deleting a branch removes only what no other branch uses, and says how many messages go. A branch uses every version of its replies, not only the ones on show. The last branch goes only with the story.
- Home and search show one story, not one entry per branch. Opening a story returns to the branch last open.

| Belongs to the whole story                       | Belongs to each branch                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| The title, the persona, and the starting premise | The cast, who is set aside, how they know each other, and the side characters                                                  |
| Messages and memory from before a split          | Everything said and remembered after it                                                                                        |
| What it has cost                                 | How it is told, Notes, pinned memories, the models, how much the characters talk among themselves, and a book's plan and style |

The persona is the story's, since who the player is runs through everything that happened. Playing as somebody else is a new story.

A new branch starts with its parent's current settings, with two exceptions. A character who joined after the split point is left out. A Note for one reply that was used up after it is available again. A story from before branches existed does not record when somebody joined, so there the branch asks who is present.

## Changing a shared past

One message can belong to several branches, so correcting it is not the same as trying something else.

- **Save** on an edited message corrects it wherever it appears. When that is more than one branch, it says so first, with how many replies must be remembered again in the open one. The others catch up when they are next opened, through the same notice that says [memory is behind](stories.md#playing-a-story).
- **Try it as a new branch**, beside Save, keeps the original and plays on from the changed text. Later messages do not come along, since they answered something else.
- **Deleting** a message removes it wherever it appears, with the same warning. The messages after it stay, and a branch that split off at it then splits off at the message before.
- Correcting who heard a message follows the same rules as editing it.
- [Pinned memories](pinned-memories.md) survive any of these. Before a message behind a pin is changed or deleted, the pin is shown, to keep, edit, or remove.

Rejected: **an edit that reaches only the open branch**, which would fix a misspelled name in one branch and leave it wrong in the rest, and would quietly copy the shared past to do it.

## How a story with branches is read

[Architecture](../architecture.md#storage) owns the records and the order they are written in. These rules decide what a character remembers, so they hold for every implementation.

- **Messages form a tree.** Each names the one before it, in `parentId`, and the first says it has none. A version also names the first version of the same reply, in `versionOf`, which is what the arrows group by.
- **Everything reads one path.** Given a branch, storage returns only the messages from its latest one back to the start, and only the memory written along them. An id is always made later than its parent's, so a path is one ordered list, which is what the [simulation](simulation.md) works on. Nothing outside storage has to know the tree exists, and nothing from another branch can reach a request, a search, or a summary.
- **A branch has a position of its own.** Two branches can share their latest message, so a correction recorded "after message 40" in one would show up in the other. A branch's id therefore counts as a position right after its split point, and corrections and pins made before its first new message are recorded there.
- **A later correction stays where it was made.** A branch ignores corrections and pins made to the shared part after it split off. One made from another branch at that branch's own split point keeps the corrections made there by then, since they are part of what the player is branching from. Memory that is written again because a shared message changed is not a correction, and reaches every branch.
- **Corrections and versions.** Correcting or pinning something known before a reply holds for every version of that reply, so it is recorded before the replies given since the player's last message. Correcting what one version added or changed belongs to that version, and so does correcting a speaker whose reply has not been reflected on yet, since what that reply changes is not known.
- **A change to a message discards** the memory written after it on every path through it, and no other. Discarding everything with a later id, as with a single line, would wipe branches that never held the message.

## Stories from before branches

Nothing is rewritten. A message without `parentId` follows the one before it on the story's first branch, and a story without branches has one, made of its current settings. Backup files from before branches are read by the same rule. What a story held, it still holds: every message, memory, and cost.

Rejected: **converting every story to new records**, in stages, with the old ones kept until the new are checked. It copies the one thing that cannot be replaced, and has to survive an old tab writing halfway through, to end up with what reading the old shape directly already gives.

## What must hold

[Tests](tests.md) says how coverage is organized. These are the cases that lose or leak a story when they fail:

1. A story with one branch never shows that branches exist, apart from the ways to make one.
2. The same message is sent on two branches. Neither character's request, search, summary, or pins holds a word from the other branch. This includes two branches that share their latest message.
3. Going from version 1 to 2 and back leaves memory equal to what it was, with no request sent.
4. Editing a message shared by three branches rebuilds only what comes after it on a path through it.
5. Every write is interrupted in turn, branching and deleting included. The story opens, and nothing that was said is lost.
6. Two tabs play two branches, and a tab of the old version is left open and finishes a write. No message is lost, and none lands in the wrong branch.
7. A library and a backup from before branches open with every message, memory, and cost the same.
