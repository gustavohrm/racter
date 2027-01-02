---
status: APPROVED
last_updated: 2027-01-02
scope: Keeping stories from being lost: the backup reminder, installing, the notice in Safari, exporting to a file, and importing one.
---

# Backups

A story exists in one browser and nowhere else. This document owns what lowers the risk of losing it, and the file that is the only copy Racter can read back.

## Keeping stories safe

A story is lost for good when the browser drops it, and nothing warns of that beforehand. Three things lower the risk:

- **A backup reminder:** one line on Home when something was played since the last backup and that was over a week ago, or over a week since the first story when there was none. It offers **Download backup**, which saves [everything](#export-and-import) after saying what the file holds, and **Later**, which waits another week. Settings can make it monthly or turn it off. Exporting everything from Settings counts as a backup, and exporting one story does not. The time noted is from before the file was made, so what is played meanwhile counts as played since. Racter cannot see whether the browser kept the file. Rejected: a reminder on a fixed day whether or not anything was played, which teaches people to dismiss it.
- **Installing:** Racter can be added to a phone's home screen or a computer's apps, as [Architecture](../architecture.md#installing) describes.
- **A notice in Safari:** Safari [deletes a site's data](https://webkit.org/tracking-prevention/) after seven days of use without a tap, click, or key press on that site. Apps on the Home Screen are exempt, and keep their data apart from Safari's. So in any browser on an iPhone or iPad, Home says this above the first steps, while there is nothing to move. For somebody who already has a story or a character, it is a folded row that opens to the way there: export everything, add Racter to the Home Screen, and import the file in the app, where the key is connected again. Racter opened from the Home Screen shows neither. The notice cannot be dismissed, since the risk lasts as long as the stories are kept there. Android and computers show neither. Among them only Safari on a Mac deletes the same way, and there the backup reminder is the guard.

## Export and import

A story exists in one browser, and the browser may drop it. A file is the copy that does not depend on either.

- **One story,** from its menu: the story with all its branches, messages, and memory, and the cast and persona it uses.
- **Everything,** from Settings: every story, character, persona, and Scenario, the preferred and favorite models, and the record of what each model did. How often to be reminded of a backup, and when the last one was made, stay with the browser they are about.
- **Never the key.** A file is made to be moved and shared, and a key in it would be spent by whoever finds it. All exports say that the key is left out, and that the file is not encrypted: anyone who has it can read the histories in it.
- **A record that cannot be read is left out,** and the export says how many were, so that one damaged message never stands between a player and a copy of the rest. Rejected: refusing to export until everything can be read, since the player can do nothing about it, and a damaged browser is when a copy is needed most.
- **The file is plain JSON,** with the records as they are stored. Rejected: compressing it, which would save a few megabytes on a file nobody sends often, and could no longer be opened and read without Racter.
- The vectors that search by meaning uses are left out, and computed again when the story opens, as [Simulation](simulation.md#recall) describes.
- **Importing** accepts these files, in Settings. The whole file is checked before anything is written, against a size limit and the same schemas as what is stored, and a file that fails says so and changes nothing. A picture must be held in the file itself: one at a web address would tell whoever owns the address when the file is opened. Within the file, ids must be unique, every branch, message, and memory must belong to the story it is listed under, and no message or branch may come before the message it follows. Nothing in a file can attach to a story already here. What a record refers to may be missing, since an export leaves out what it cannot read, and the story then reads as it does in the browser it came from. Rejected: refusing such a file, which turns down Racter's own backup of a damaged story. A file from before branches is read [as those stories are](branches.md#stories-from-before-branches).
- **The size limit is 100 MB,** about 150 stories of 300 messages each, and an export that would pass it makes no file: it says so, and to export the stories one at a time. Rejected: writing it anyway, which leaves the player with a backup that Racter refuses on the day it is needed.
- **An import never changes or deletes what is already there.** A record identical to one already stored is skipped, so importing the same file twice adds nothing. One that differs, such as an older copy of a story played further since, comes in beside it as a copy, and the player deletes the one they do not want. An imported story keeps the cast and persona it came with. Changing a character alone does not turn a story imported before into another one. A copy gets an id of its own, and what is in it keeps its ids, which name something only within their story. Rejected: new ids throughout, which changes nothing for the player, and makes it harder to tell that the same file was imported before.
- **What a model did is never copied.** It happened once, so an import adds only what is not there, by its id. A copy would count the same spending twice.
- **The preferences and the default persona only fill in what is not chosen yet.** Rejected: taking them from the file, since the choice made in this browser is the later one.
- If the browser runs out of room, completed imports stay. A partial story is never shown. Importing the file again brings in the rest.
- The notice about where everything is stored offers the export right there.

Rejected: an import that replaces what it finds, which turns restoring an old backup into losing the month since. Rejected: a file encrypted with a password, since a forgotten password loses the backup at the moment it is needed.
