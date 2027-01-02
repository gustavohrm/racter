---
status: APPROVED
last_updated: 2027-01-01
scope: Taking a story out of Racter as something else: a manuscript, a Ren'Py script, and adaptations such as a screenplay.
---

# Taking a story elsewhere

A story can leave Racter as the start of something else. An **export** writes out what is there, unchanged, in the browser and without a request. An **adaptation** is a rewrite, made by the model. Neither can be read back: that is what [a backup](backups.md#export-and-import) is for.

Both are in the story's menu, and both take the open branch unless they say otherwise. The dialog says that the file holds what the story holds, and nobody's private thoughts unless the player includes them. The API key is never in it.

## A manuscript

Any story can be downloaded as a manuscript: a title, chapters where there are any, and the text. A book reads as prose. A chat or a play reads as lines with the speaker's name, and narration between them.

- **Markdown,** for an editor or another tool.
- **A web page,** one HTML file with its styles in it, which a browser prints to PDF and word processors open. It loads nothing and runs nothing, and everything in it is escaped as [on the story's page](stories.md#playing-a-story).

Rejected: **Word and EPUB files**, for the library each would add to every copy of the app, when programs that open either also open a web page.

## A Ren'Py script

A story in Play, or in Chat, can be downloaded as one `script.rpy` for [Ren'Py](https://www.renpy.org), the usual engine for visual novels. The player picks which branches go in.

- Each character is a `Character` with their name and color. Lines, narration, and the persona's messages become dialogue, a paragraph to a line.
- Where the chosen branches split, a [menu](https://www.renpy.org/doc/html/menus.html) offers each way: the choice the player made there, or the branch's name where the split was no choice. Each branch is a label of its own and runs to its end, since branches never meet again.
- Names of labels and characters in the script are made by Racter, never taken from the story. In text, backslashes, quotes, `[`, `{`, `【`, and `%` are escaped. Ren'Py runs what stands between square brackets, so a line a model wrote must never reach it as code.
- There are no pictures in it. Private thoughts are left out unless the player includes them, and then come before the line as the character thinking.

A book is not offered as a script, because its prose is not lines. It can be [adapted](#adaptations) first.

## Adaptations

The [co-writer](co-writer.md) rewrites a story, or a part of it, as a screenplay, a manga script with pages and panels, an episode of a show, prose, or whatever the player describes in their own words.

- It goes piece by piece, by chapter or by stretches of messages, with a short account of what came before, so its length has no limit. How many requests it takes is said before it starts, and it can be stopped and resumed.
- It is written from what the page shows. What characters hide goes in only if the player includes it.
- The result is a text of its own, kept with the story and listed beside the manuscript. The story does not change. Each piece can be edited, or written again, and the whole downloads as Markdown or as a web page.
- It runs on the [second model](co-writer.md#a-second-model) where there is one, and its cost counts in the story's.
