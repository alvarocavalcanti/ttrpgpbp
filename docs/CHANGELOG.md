# Changelog

All notable changes to this project are documented in this file.

## 2026-12-29

### Changed

- **Answer the GM's question before applying** — when a game's listing includes an application question, **Apply to join** stays disabled until you enter both your character name and an answer. The question now labels the answer box, and the box notes the 1,000-character limit. Games without a question still need only a character name.
- **The Add room button is a plain plus** *(for GMs)* — the room bar's **Add room** control is now just a plus sign instead of a plus beside a door, while keeping its place next to the gear.

## 2026-12-21

### Added

- **User details show email-update consent** — the Users tab's user detail view now says whether that person has opted in to Role by Post email updates, so checking one person no longer takes the bulk copy list. <!-- admin-only -->

## 2026-12-13

### Added

- **Share pictures in any room** — the GM can now upload images inside a room, not just Main. A picture shared in an invited-only or GM-only room stays with the people who can see that room, and it follows the room if its audience changes later. On desktop you can also drag one or more image files onto the message box, in a room as well as in Main.
- **Pick pictures from Main or the room you are in** — the sidebar's **Channel Media** now covers pictures shared in Main, in rooms everyone can see, and in the room you are in, so the GM can pick one and insert it into the message being written.

### Changed

- **Old pictures now follow the clean-up setting** — when the server admin sets pictures to be removed after a number of days, the daily clean-up now finds pictures stored in channel and room folders. With the default setting (keep forever), nothing is removed. <!-- admin-only -->

## 2026-12-09

### Changed

- **The message box stays on screen in a short window** — on a phone held sideways or a browser window shrunk short, the message box and **Send** now stay fully visible, and an ordinary draft leaves room for messages above. To make that room, the status bar folds away its active-player line and the formatting buttons step aside; typing Markdown still works, and active players are still marked in the member list.

## 2026-12-08

### Added

- **Watch a real campaign before you start** — the [play-by-post page](/play-by-post) now opens with a sped-up video of an actual session: scene prose, an NPC talking in character, a persuasion check, and the out-of-character room keeping the story clean. Nothing starts playing on its own: the video shows its first frame and downloads only when you press play.

### Changed

- **Connection status moved into the header** — a small chip now shows when you are offline or when a reconnect has lasted more than a couple of seconds. Brief reconnects stay silent instead of interrupting with a floating card, and the offline status opens the saved-content explanation when you tap it.
- **Error messages stay readable** — notices about something that failed now remain on screen long enough to read and sit clear of the message box, so they no longer cover the **Send** button. Confirmations still clear away quickly.
- **Guidance about what to fix appears next to the field** — when something you typed needs correcting, the explanation now shows directly under that field and stays put instead of arriving as a notice that disappears. That covers an NPC's name in the roster manager, and a failed channel-settings save that now reports once, inside the dialog, with your edits intact.
- **Server Admin messages and settings explain fixes in place** — a missing poll subject or question, or an out-of-range server limit, now shows the reason under the field instead of in a floating notice. <!-- admin-only -->

## 2026-12-07

### Changed

- **Drag a zoomed picture with the mouse** — on desktop, you can now click and drag a zoomed image to move it around, the same way a trackpad or a finger already did. Double-click still fits it back on screen.
- **Select a portrait to see it fullscreen** — selecting a player's or NPC's portrait in a message, or a player's portrait in the member list, opens it in the same fullscreen viewer as other images. Close with ✕ or Escape.

## 2026-12-03

### Fixed

- **The "new version" notice stops appearing once you already have it** — opening the app after an update used to leave the "New version available, reload to update" banner on screen even though you were already on the latest version, and reloading changed nothing. The banner now stays hidden when the app confirms your copy is already current; when it cannot confirm, it still offers the update as before.

## 2026-12-01

### Added

- **Search the public games list** — the public games page now has a **Search games** box matching a game's name, its description, and its game system, and each game shows its system in plain words instead of leaving you to open it. The search covers every listed game, not only the ones already on screen.

### Changed

- **Removing a player's portrait asks first** — the GM's **Remove Portrait** action in the member list now confirms before the character portrait is cleared.
- **Withdrawing an application asks first** — **Withdraw application** now confirms before your application closes, and says you can apply again while the game is still listed.
- **Claiming an orphaned channel, and resolving or dismissing an abuse report, ask first** — each of these now shows a confirmation in the Server Admin console instead of acting on one tap. <!-- admin-only -->

### Fixed

- **Channel Help is readable on a phone** — the help topics now wrap in a compact strip instead of filling the top half of the window, so tapping a topic shows its screenshot and text straight away.
- **Game systems are named, not coded, in the Server Admin console** — the channels list and the read-only channel view say **Shadowdark** or **None (Generic)** instead of a raw identifier, and "1 members" now reads "1 member". <!-- admin-only -->
- **The Privacy Policy and Terms point at the right menu** — both now say **Account** (with its **Profile** and **Account & Data** sections), the name the app menu actually uses, instead of the old Settings path.
- **Wide tables read on a phone** — a wide table anywhere in the app, including the Discord and alternatives comparison pages, now scrolls sideways inside its own box instead of dragging the whole page with it, so the text and the Start button stay where they belong.
- **Easier to tap, and the NPC manager fits a phone** — the close (×) button on every dialog and sheet, the toast dismiss, the channel status bar's Save and Cancel, the composer's "replying to" and upload-error dismiss buttons, campaign-note Edit and Delete, the dice roller's shortcut pills and their star, poll question move and remove, the Back links on the privacy, terms and about pages, and the message thread Back and Delete controls now meet the comfortable 44px touch size. In the NPC manager, each NPC's name and its buttons now stack instead of sharing one crowded line, and the Add NPC field gets a full row of its own on a phone — so names stay readable and the field is easy to type.

## 2026-11-30

### Added

- **Support the app from the lobby** — a small line at the bottom of both the **My Games** and **Discover** screens links to Buy Me a Coffee and Ko-fi, so supporting Role by Post no longer means digging into the app menu.

### Fixed

- **The donation buttons on the About page show again** — the Buy Me a Coffee and Ko-fi badges were being blocked from loading, so the page now displays them properly.
- **The dialogs you open over a page now say what they are, and keep the keyboard inside them** — a screen reader announces each one by name and nothing behind it gets focus; with a physical keyboard, Tab stays on the dialog's own controls until you close it. That includes the **New Message** composer, which no longer lets Tab slip out to the page behind it.
- **Tabs you can reach with the keyboard** — with a physical keyboard, **My Games** and **Discover** are one Tab stop instead of two, and the ← and → arrow keys switch between them (Home and End jump to the first and last). Screen readers announce the selected tab as selected, whichever device you're on.
- **The Server Admin console's section tabs work the same way** — with a physical keyboard, Users, Channels, Archived, Reports and Settings are one Tab stop switched with the ← and → arrow keys (Home and End jump to the ends). <!-- admin-only -->
- **A broken screen now says so — and offers Retry** — when the Safety Tools panel, the roll history, your archived games, or your notification settings can't load, you get a clear message with a **Retry** button instead of a blank list that looks real. Safety Tools no longer tells you your table has no Lines or Veils just because the read failed, and a failed Restore in your archived games keeps the list you were looking at.
- **The Server Admin console says when it couldn't load, and offers Retry** — instead of an error banner with empty tables underneath it. <!-- admin-only -->

## 2026-11-26

### Changed

- **Closing a form with unsaved text now asks first** — creating a game, editing your character, writing campaign notes, drafting a message to the server administrator, or applying to a public game no longer throws your typing away when you tap outside, press Escape, or close the window. You're asked to confirm before anything is discarded, and backing out keeps everything you typed. The same goes for switching note tabs in the middle of editing an existing note. Forms you haven't touched still close in one tap.
- **Adding a room is an icon now** *(for GMs)* — the room bar's **Add room** control is a plus beside a door instead of the **+ Room** text, so it no longer looks like one of your room tabs, and it sits beside the gear at the same size. Both buttons now have their own shaded background, so you can tell them apart from the rooms at a glance.

## 2026-11-25

### Added

- **Polls in Messages** — the server administrator can now ask the community a set of questions instead of a one-way announcement. A poll goes to **GMs only** or **all users**, has a subject and an optional note, and holds one or more questions: pick one answer, pick several, or write a short reply, each marked required or optional. You answer once, the poll closes when the admin says so, and your answers stay on screen afterwards. The admin sees how many people opened the poll, how many answered, and the totals for each question — never who said what.

### Changed

- **The Server Admin console remembers where you were** — the games table now opens with the most recently active game first (games nobody has posted in yet sit at the bottom), and opening a game for a safety review and coming back returns you to the same tab, the same filters, the same search, and the same column order instead of jumping back to the top of the console. <!-- admin-only -->
- **A channel's read-only review view shows who is speaking** — each message now carries the poster's character portrait for that game, falling back to their account picture and then their initial, and the player list shows the same pictures. Messages posted in a room are marked with that room's name, and the game's listing details fold away by default so the conversation fills the screen. <!-- admin-only -->

## 2026-11-24

### Changed

- **The room manager is easier to scan** *(for GMs)* — each room now shows its name, who can see it, and which features are turned on in one summary line, so you can see every room at a glance without scrolling a wall of checkboxes. Tap a room to open its controls in place: **Open** jumps straight into it, and **Rename**, **Archive**, **Delete**, the audience and the feature toggles are all there. Only one room opens at a time, and on a phone every button is big enough to tap without aiming.

### Fixed

- **The Lobby updates the moment a room opens up or closes for you** — when a GM invites you to a private room, or takes a room away from you, your Lobby now shows that game's newest visible message, moves it to its new place in the list, and updates its unread count right away, without waiting for a new message or reopening the app.
- **Your own rolls and messages always land in view** — rolling dice from an older message, or sending while scrolled up in the history, now takes you to your new post at the bottom of the chat. If it fails, its message and **Retry** and **Remove** buttons are right in front of you instead of hidden below the fold.
- **Lobby search no longer gets stuck** — clearing the search box right after typing now removes the search for good, instead of the old words jumping back into the box and staying in the address bar.

## 2026-11-23

### Fixed

- **Switching rooms no longer reloads the game** — moving between a game's Main timeline and one of its rooms keeps the whole screen in place: the header, the room tabs and the composer stay put, and only the conversation you switched to loads. With a keyboard, the room tab you pick keeps its focus, so arrow-key navigation carries on from where it was.

## 2026-11-19

### Changed

- **The Myth-Weavers comparison is honest now** — the page comparing Role by Post with Myth-Weavers has been checked against Myth-Weavers' own documentation. It credits what they do best (the free character sheets, the 1,350+ games, the map canvas), and it now shows real screenshots of a Role by Post campaign. The page also has its own preview card when someone shares the link.

### Fixed

- **The dice roller starts fresh every time** — opening the panel now gives you an empty form: no dice picked, the modifier back to 0, Sum mode, and advantage off. A bonus or die left over from an earlier roll can no longer sneak into the next one. To repeat a roll you made before, tap its notation chip above the form: most chips load their values for you to confirm, while a few unusual ones (like drop-lowest) roll the moment you tap them.
- **NPC portraits keep loading when you search for icons more than once** — a second (or tenth) search now shows its portraits instead of a grid of broken images. Once you have opened the picker before, its default portraits are saved on your device, so they appear straight away even on a slow connection.

## 2026-11-17

### Added

- **See the RPOL comparison at a glance** — the page comparing Role by Post with RPOL now shows real screenshots of a campaign on a phone: the story timeline, the rooms inside a game, and the dice roller. Tap one to enlarge it.
- **A way to start from every guide** — the long-form pages now end with a **Start now** button, and on a phone a slim bar stays at the bottom of the screen so you can begin whenever you are convinced. The RPOL comparison also offers the button right after its opening section.
- **One page for all the alternatives** — a new page at **Alternatives** lists every comparison in one place, so you can pick the platform you are coming from. It is linked from the footer.
- **The directory shows how busy the place is** — above the listings on the public games page you can now see how many games exist, how many messages have been sent, and how many people are in a game, plus a line with how many games are active, recruiting now, and new this week. A game counts as active when at least two people posted at least fifteen messages in it during the past two weeks. Signed-in players see the same three figures below the Discover list. The numbers refresh hourly and large ones round down, so they never overstate.

### Changed

- **Active games are counted by recent activity** — the Server Admin console's **Active Channels** card now counts games with two or more posters and fifteen or more posts in the last two weeks, so a game that went quiet last month no longer reads as active. <!-- admin-only -->

## 2026-11-14

### Added

- **Read your games offline** — once you have opened a channel, the rooms you visit and their recent messages stay readable when the connection drops, in the installed app and in a browser tab. A small card tells you when you are offline or reconnecting; tap **Details** to see what is available, and the timeline notes when your saved copy was last updated. New messages, edits, and reactions sync when you reconnect. If the app was closed when a notification arrived, reconnect briefly and the channel catches up on its own. Sending still needs a connection: a message sent while offline shows **Retry** and your text stays in the composer.

## 2026-11-13

### Added

- **Scenes can end plainly** — writing a scene now offers **Emphasize ending**, on by default, so the closing paragraph keeps its shaded, bold-and-italic finish. Turn it off for a scene that simply needs to stop: its last paragraph then reads like the rest of the text. The choice is saved with the message, so the scene looks the same after a reload.
- **Mark a message as unread** — hover a teammate's message (or tap **⋯** on a phone) and choose **Mark as unread**. Once you leave the chat, that message and everything after it show as unread in the Lobby and on the room's tab, so you can come back to it. Your own messages can't be marked, and reading the chat again clears the count as usual.

### Changed

- **Account and notifications are separate menu items** — the main menu's **Profile** entry is now **Account**, and notification settings have their own **Notifications** entry: push for this device, the notification types, and the test notification. The Account page still holds your profile and your account & data.
- **The main menu is grouped** — rows are now sorted into labelled sections: settings at the top, messages and bug reports together, then browsing (archived channels, help, features, about, change log), then legal, and — for server admins — the admin console. Nothing moved further than it had to; every item is still one tap from the ☰ button.

## 2026-11-12

### Changed

- **The composer's options take less room** — the buttons behind the composer's **+** menu (X-Card, Upload, Scene, NPC and Whisper) are now the same compact size and sit on one line whenever they fit, instead of one line per group. The Whisper button shows who you are whispering to and lights up while a whisper is queued. On a narrow phone they still wrap, but the panel is noticeably shorter.

### Fixed

- **Searched NPC portraits actually show up** — typing a name in the NPC portrait picker used to fill the grid with blank placeholders, and a portrait you picked from those results stayed broken after saving. Both work now: the matching icons appear, the one you pick sticks, and NPCs whose portrait already went missing get their picture back.

## 2026-11-11

### Added

- **Make the app bigger or smaller** — the main menu now has a **Text size** slider, from 75% to 150%. It makes everything on screen — messages, buttons and menus — bigger or smaller, and it stays that way after a reload on this device. You won't find it inside a game: open the main menu from the lobby or any page outside a channel, and the size you pick applies everywhere, including your games.

### Fixed

- **Failed sends stay in view in a filtered channel** — a dice roll or message you send while the channel is showing only **Favorites** or only **Whispers** now stays on screen until it goes through. If it fails, its **Retry** and **Remove** buttons are right there instead of hidden behind the filter.

## 2026-11-10

### Fixed

- **Notifications reach a sleeping Android phone** — a chat ping sent while the phone was asleep could be held back until the browser was opened again. Notifications now ask the phone to wake for them, so messages, turn alerts and admin notices arrive without reopening anything. Some browsers still hold them back while they are closed or the phone is locked.

### Added

- **Send test notification** — under **Settings → Push Notifications on this device**, a **Send test notification** button shows what a chat ping looks like on this device, so you can check that notifications display without waiting for someone to post. It only checks the display on this device; a delayed or missing chat ping is a separate problem. On an installed Android app it also tells you where to allow notifications for the app itself, which the phone can block separately from the website.

## 2026-11-09

### Fixed

- **Dice rolls keep their whole modifier** — a roll like `1d20+6` used to be quietly cut down to +5 (and +4 in Shadowdark), which broke games with bigger bonuses. The modifier you type in dice notation is now the modifier that gets rolled and shown. Modifiers on ability checks and your saved character stats still follow your game system's limits. Notations with more than four digits of modifier are refused instead of being changed behind your back.
- **Roll messages show which number was the die** — on rolls that add dice together (including advantage and disadvantage), each die now sits in a small outlined square, the modifier stays plain, and the total stays bold, so a result like "10 + 3 = 13" is easy to read at a glance. A plain single-die roll such as `1d20` still shows just its bold result, and pool rolls still list their faces plainly. This applies to new rolls; older rolls keep their original text.

### Added

- **Add your own bonus to a dice roll** — clicking a dice in a message now opens a small **Modifier** sheet before the roll. The field starts at the bonus already written in the roll (a `1d20+3` starts at +3), so you can adjust it for your character and tap **Roll**. Dice pools and success rolls carry no bonus, so they roll straight away, and the message that asked for the roll is never changed.
- **Report a Bug** — the main menu and the channel **Help** panel now have a **Report a Bug** button. It opens your conversation with the server admin already filled in with a bug-report template and the app version, so you can describe what went wrong without hunting for where to send it.

## 2026-11-06

### Changed

- **A room for the right people in one go** *(for GMs)* — the **+ Room** chip now opens a create-only dialog: name, features, who can see it, and — when you pick **Invited players** — a checklist of the game's players, all in one pass. The room and its invited players are saved together, so a refused room leaves nothing half-built, and the confirmation says who can see it ("Visible to 2 invited players") instead of always claiming everyone can. The gear beside the chip (and **GM Tools → Rooms**) opens the room manager, which no longer creates rooms. The room bar is now visible to the GM from the first visit, so **+ Room** is reachable before the game has any room at all.
- **Reporting now says what it does** — before you submit a report, the sheet tells you who reads it, that an account (for a message report) or the listing (for a listing report) can be suspended, terminated or taken down under the Acceptable Use Policy, and that reports can't be withdrawn. **Submit report** stays disabled until you type a reason and tick the box saying you understand where the report goes. **Learn more** expands more detail right inside the sheet — on a phone as well as on a computer — so nothing you've typed is lost. GMs also see a reminder that reporting doesn't remove the player from the game; that takes **Kick Player** or **Block Player**. The confirmation now points you at **Messages** → **Message Admin** if you'd rather talk to the server admin directly.
- **Help sections can be linked directly** — pages in the in-app help now have shareable anchors, so a link lands on the section it names instead of the top of the page.

## 2026-11-04

### Changed

- **The message box is one piece now** — the formatting bar sits along the top of the box, left-aligned, and is visible as soon as you open the channel. The **+** options and **Send** moved inside the same box underneath the text, so the composer no longer jumps or leaves an empty strip when the bar appears. On a phone, Bold stays out and the rest tuck behind the three-dot menu.

## 2026-11-03

### Changed

- **One switch lists your game** — the **Listing** tab now has a single **List this game publicly** switch instead of the old private/listed choice. While it's off, your description, what you expect and the application question stay exactly as you wrote them, greyed out with a line saying why, and the public game link only appears once the game is listed.
- **Creating a game asks the same question** — the create dialog carries the same **List this game publicly** switch, so private and listed mean the same thing everywhere.
- **Turning the listing off still asks first** — the "Remove this listing?" prompt stays, and it says how many open applications the removal will close.

### Added

- **Applications have their own tab** — games waiting on you now have an **Applications** tab with a count on it, so the queue is no longer buried under the listing copy. Nothing closes while you read: approving or rejecting updates the count and the list in place. On a phone each application stacks the player's name, their answer and when they applied above full-width **Approve** and **Reject** buttons.

### Fixed

- **A listing a server admin removed says so** — the switch is greyed out and explains that the listing can't be relisted and who to contact, instead of letting you fill in the whole listing and only then refusing to save.

## 2026-11-02

### Changed

- **Channel settings are split into tabs** — **General**, **Resources**, **Safety**, and **Listing**, with **Save Changes** always at the bottom of the window instead of below a long scroll. On a phone the settings fill the screen; on a computer the window is wider and pairs related fields side by side. A dot next to a tab name marks settings you've edited but not saved yet, so you can see what still needs saving.
- **Closing with unsaved changes asks first** — Escape, the × button, tapping outside the window, and **Cancel** all ask **Discard changes?** before throwing an edit away. Choosing Cancel on that prompt keeps everything you typed and leaves the settings open.
- **Saving leaves you where you are** — a save confirms with a message, keeps the window open on the same tab, and leaves your values in place so you can carry on adjusting without reopening settings. If a field can't be saved (for example a link that doesn't start with `http://` or `https://`), the window moves to that tab and shows the problem there.

### Fixed

- **Uploading a resources image shows the right progress** — the Resources upload button now reports its own upload rather than the map's, so it no longer shows a pending label for the wrong field.

## 2026-10-28

### Fixed

- **Each room keeps its own unread badge** — the count on a game in the Lobby now adds up Main and every room you can open, instead of being cleared as soon as you stepped into the channel. Opening Main no longer wipes the count for a room you never read, reading a room only clears that room (and its share of the game's count), and Main now has its own dot in the room bar. Opening a room straight from a notification leaves Main's dot and the game's Lobby count in place, and closing the app no longer loses them.
- **Notifications clear where you actually are** — reading Main leaves a push for an unread room in your notification tray, and reading the room clears that room's push. Main's pings clear when you read Main.
- **A game's row shows the last message you can see** — the Lobby preview is now the newest message *you* can read, whether or not you have read it, like WhatsApp or Telegram: whispers show for the people in them (sender, recipient and the GM), a private or GM-only room's messages show for players who can open that room, and a game with nothing you can read says "No messages yet". Deleting the newest message falls back to the previous one instead of leaving its text behind.
- **The badge setting now means the app icon** — the setting once called Show Unread Badges is now **Show App Icon Badge** and controls only the number on the app icon. The Lobby count, the Main dot and the room dots stay visible, so turning the icon number off no longer hides where the new messages are.

## 2026-10-27

### Added

- **The message box is ready when you switch rooms** — opening a channel or switching rooms on a computer now leaves your cursor already in the message box, so you can start typing straight away instead of clicking into it first. On a phone nothing changes: the keyboard still waits for a tap. Switching rooms with the keyboard arrows keeps you on the room tabs, and an open window or a box you're already typing in is never interrupted.
- **Markdown markers close themselves** — typing `**`, `*`, `~~` or a backtick now adds the closing marker for you and leaves the cursor inside, so bold is just `**`, your text, and you keep going — no more arrowing back to the middle. This works with a phone keyboard too, not just a computer one — except on keyboards that swap in whole words as you type, where the marker is left exactly as typed. If a closing marker is already there, typing it steps past it instead of doubling it. Tables still type normally, and text inside an inline code span keeps its markers exactly as you type them.
- **Main shows what you're writing in** — the message box on Main now shows `Message #<channel name>` like every room does, instead of sitting there empty.

## 2026-10-26

### Added

- **Campaign notes** — the channel sidebar now has a **Notes** section. **Character Notes** is your own character's notebook (you and the GM can read it), **Party Notes** is shared with everyone in the campaign, and **GM Notes** is the GM's private notebook. Notes are shared across every room, keep your line breaks, and appear live for everyone who can see them. Archived campaigns keep their notes readable but read-only, and the notes you wrote come out with **Download My Data**.

## 2026-10-23

### Added

- **Whisper straight from the player list** — open a member's **⋯** menu in the channel sidebar and pick **Whisper**: the message box opens with that player already selected and your cursor waiting, so you can write the private note and send it without hunting through the whisper menu.
- **A whispers-only view** — the channel header now has a **Whispers** toggle beside Favorites. Turn it on to see only the whispers you sent or received; a GM sees every whisper in the channel. One tap back shows the full conversation again.
- **How Role by Post is built** — there's a new page at [/ai-disclaimer](/ai-disclaimer) that says it plainly: AI agents are used to develop Role by Post, every change is reviewed before it lands, and the repository is public if you want to check. It's linked from the footer and the menu, so you can point anyone asking about it straight there.

### Fixed

- **The member menu stays closed after settings** — on a phone or a narrow window, closing a menu from the channel sidebar (settings, rolls, search, and the rest) no longer made the member list slide back open by itself. Dismiss the menu and the game is back where it was, with the sidebar properly closed and the menu button working as usual.

## 2026-10-22

### Added

- **Share your game with a link** — every listed game now has its own page you can post anywhere. **Channel Settings → Discovery** and the listing itself have a **Copy public link** button; anyone who opens the link sees the game's name, system, your description, what you expect, and your application question — even before signing in — and is invited to sign in and apply. The lobby's "paste a link" field accepts these game links too. Messages and player details never appear on it. *(for GMs)*
- **Links in your game listing** — paste a link into a listing's **Description** or **What you expect** and it becomes tappable for players: in the Discover tab, in the listing sheet, and on the public games page. Plain addresses keep working as text, and nothing else about the listing changes.
- **Every room keeps its own status** — Main and each room now have their own status bar, so an initiative order or a timer in one room no longer shows up in another. Switch rooms and the bar switches with you, and when the GM changes a room's status the little system note appears in that room's chat. Active players stay shared across the channel.

## 2026-10-21

### Added

- **A different face for every character** — you can now give each game its own character portrait. Open **Edit Character** from your entry in the channel's member list, pick **Change**, and choose a picture: it then shows instead of your account picture in that game — in your messages, in the member list, when the GM picks the active player, and in the mention list. Nothing else changes: your account picture and your portrait in your other games stay exactly as they were. **Remove** clears the portrait and puts your account picture back. Uploads need the server admin to have turned image uploads on, and the picture is scaled down before it is stored.
- **Remove a player's portrait** *(for GMs)* — a member's **⋯** menu in the member list now has **Remove Portrait**, so you can clear a portrait that does not belong in your game. You can remove one, but you cannot upload a portrait for someone else.

### Fixed

- **What's New reads properly** — some release notes used to show their formatting marks instead of splitting into a heading and a paragraph. Every entry now reads as a title with its explanation underneath, and the "for GMs" notes still say who they are for.

## 2026-10-16

### Added

- **Find a game to play** — the lobby now has two tabs. **My Games** is what you already know; **Discover** lists games whose GMs are looking for players, with the system, who runs it, how many players it has, when it was last active, and the description they wrote. Search by name, description, or game system, and tap a card to read the whole listing. Anyone can browse the public directory at [/directory](/directory) too — even signed out — though the games there show only the name and description the GM wrote; messages and player details stay inside the campaign.
- **Apply to join a game** — games in Discover take **applications**, so the GM can meet you first. Send your character name and answer the GM's question if they asked one, and the GM approves or rejects it. You'll get a notification when they decide, and you can withdraw while it's waiting. There's no instant join, which keeps tables free of drive-by strangers.
- **List your game for new players** *(for GMs)* — **Channel Settings** now has a **Discovery** section: switch a channel from **Private** to **Listed**, write a **Description** and **What you expect** (pace, tone, safety expectations), and optionally add the question applicants answer. A notice spells out what becomes public before you save. Only the description and expectations are ever shown publicly.
- **Approve who joins** *(for GMs)* — below Discovery, **Join requests** shows everyone waiting: their character name, their answer, and when they applied, with **Approve** and **Reject**. A count badge on the channel's Settings button and on its row in the lobby means you'll notice a new application without having to go looking. Approving adds them straight away; switching back to **Private** removes the listing and closes anything still open.
- **Report a listing** — a listing that looks wrong can be sent to the server admins straight from the listing itself.
- **Open a channel, or open it to new players** — the create form now asks how the channel starts: **Private — invite link only**, or **Listed — apply to join** with the game's description, what you expect, and the question applicants answer. Listing as you create it works the same as listing it later from **Channel Settings → Discovery**, and saves you a trip through settings.
- **Pick a room's features when you make it** *(for GMs)* — the **New room** form now carries the same **Dice**, **Scenes**, **NPCs** and **Whispers** toggles as an existing room, all on by default. No more creating a room to find out they exist.
- **You'll see it when a game answers you** — a decision on an application now comes up in the lobby: **You're in — (game)** with a button straight into the channel, or a note that the game declined, each with a **Dismiss**. It stays until you clear it, so a declined application no longer looks like nothing happened.
- **A push when there's an application, and one when you're accepted** — GMs are notified when someone applies; applicants are notified when the GM decides. <!-- admin-only -->
- **Server Admin: see and moderate listings** — the channels table gains a **Listing** column (Listed / Private / Taken down, plus Orphaned when a GM's account is gone), a pending-applications count, and an **All / Listed / Private** filter; the **Total Channels** card splits its count into listed and private. A listed channel can be **taken down** with a reason — it leaves Discover and the public directory and its open applications close, while members and history stay intact — and a taken-down listing can be **restored** so the GM can list it again; both are written to the audit log. The Reports tab now separates a message report from a listing report, and a listing report offers **View channel** (with the listing copy, so it can be judged without joining) and a takedown. <!-- admin-only -->

### Fixed

- **Every screen says where you are** — the browser tab used to read "Role by Post" everywhere, so open tabs, history and bookmarks were indistinguishable. It now names the screen: **Lobby**, **Channel**, **Settings**, **Server Admin**, **Archived Channels**, and the rest.
- **The message box is clean again** — a thin scrollbar used to sit inside the message box, empty or not. It is gone, and the box still grows as you type and scrolls only once it is full.
- **Approve and Reject sit level with the application** *(for GMs)* — on a long answer the two buttons used to stick to the top of the row; they now sit level with its middle.
- **A pending application shows on the channel menu button** *(for GMs)* — the count used to appear only in the lobby and on **Settings**; the menu button carries it now too, so it is visible before the sidebar is open.

## 2026-10-15

### Added

- **Split your game into rooms** — give a channel its own rooms so the main story stays clean: an out-of-character room for table chatter, a room just for dice, a room for rules questions, or a private room for one player. Rooms sit beside **Main** in the room bar; tap one to switch, and every message, reply, and roll stays in the room it was posted in. The GM creates and manages rooms from the **+ Room** chip or **GM Tools → Rooms** — name, rename, archive, restore, and delete — and can choose who sees each room: **Everyone**, **Only the GM**, or **Invited players**. A restricted room shows a lock, and players who aren't invited never see it at all.
- **Tune each room** — the GM can turn dice, Scenes, NPC posts, and whispers on or off per room; the message box and dice button adapt, and anything turned off explains itself.
- **Rooms stay tidy** — unread is counted per room, so a dot means new messages in that room. The lobby preview now leads with the room name, tapping a room notification opens that room, search can be narrowed to the room you're in, and the roll history labels rolls with their room. Messages in a private or GM-only room never appear in the lobby preview.

## 2026-10-13

### Added

- **Format while you type** — the message box now shows a formatting toolbar when you tap into it: bold, italics, lists, quotes, code and spoilers with one tap, plus a Markdown cheat sheet. On a phone Bold stays out and the rest tuck behind a three-dot menu.
- **See which tables are alive** — the Server Admin view now shows an **Active Channels** card: tap it to jump straight to the tables where people are actually playing, and tap **Show all** to go back. <!-- admin-only -->

## 2026-10-12

### Added

- **Hide secrets behind a spoiler** — wrap any text in `||double bars||` and it shows up blurred until the reader taps it. Perfect for plot twists, hidden doors, and GM reveals. Spoiler text also stays hidden in reply quotes, channel previews, and notifications.

### Fixed

- **Spoilers stay hidden next to code and half-typed markers** — a spoiler sharing a message with code now stays hidden in previews and notifications, and an unclosed `||` no longer swallows the text after it.
- **The admin console keeps its top bar in place** — scrolling through a channel's messages no longer scrolls the app bar and the channel header off-screen; only the messages move. The same goes for the admin console itself, so the top bar stays put while you scroll the tables.
- **Help keeps its place** — on the Help pages the topic list and the header stay put while you read; only the guide scrolls, so switching topics no longer means scrolling back up.
- **Footer links are tidier on phones** — the site footer's links now tuck behind a single expandable "Site links" list on small screens instead of wrapping into a wall of links. Tap it to open; tap outside, press Escape, or tap it again to close.
- **Reviewing a channel starts at the newest message** — opening a channel from the admin console used to land at the top of the loaded messages, so the latest posts were a scroll away. It now opens at the bottom with the most recent posts, just like the regular channel view. <!-- admin-only -->

## 2026-10-10

### Fixed

- **Update reloads are quick now** — tapping Reload on the "New version available" banner used to leave the app loading for a long time, especially in a normal browser tab. It now updates in a single step, about as fast as refreshing the page yourself.
- **Notifications recover on their own** — if a device's push subscription is ever lost (the browser rotates it, an update clears it, or the push service expires it), the app now quietly re-creates it the next time you open it, instead of going silent until you toggle notifications off and on again.
- **Updates can no longer strand your phone without notifications** — the app's "stuck update" recovery used to leave Android without a push subscription. It now hands the subscription back so the app can rebuild it on the next launch.
- **Repeat notifications tidy up** — several pushes for the same conversation now collapse into one updating notification instead of stacking up in the tray.
- **Messages stay put when you scroll** — on the Messages screen the app bar and the conversation header now stay in place while you read, so getting back to the previous screen no longer means scrolling all the way up.
- **The Clear button stays put** — in the dice roller, Clear now sits beside the modifier buttons and is always visible (it just goes dim until you've picked a die), so choosing or clearing dice no longer nudges the rest of the form up and down.
- **The lobby reloads on its own** — if loading your channels ever hiccups, the lobby now quietly tries again in the background and fills in by itself. You no longer have to tap Retry.

## 2026-10-09

### Fixed

- **Invite links lead where they should** — opening a campaign invite link now takes you to the join screen with the invite ready, even if you sign in first. Before, it could drop you in the lobby and then claim the password or link was wrong.
- **Joining a campaign speaks plainly** — if a join fails unexpectedly, you now get a friendly explanation instead of a technical database message.
- **Channel Settings tells the truth about passwords** — it now shows that a password is set when your campaign is protected, instead of always reporting "No password".
- **Copying an invite link is more reliable** — if the browser blocks the first copy attempt, the link still lands on your clipboard instead of failing silently.

## 2026-10-07

### Added

- **A press kit for creators** — writers, newsletter curators, and YouTubers now have one page to pull from: what Role by Post is (and what it isn't), the story, screenshots, the logo, a fact sheet, and a contact. Find it from the footer of any public page at [rolebypost.com/press](/press).
- **See a whole session before you sign up** — the [Features page](/features) now walks you through a campaign from the first invite to the last roll, with pictures and no account needed. Tap any step to see it full size.

## 2026-10-06

### Fixed

- **The dice button stays put** — when the message box grows while you type and then shrinks after you post, the round dice button now returns to its usual spot instead of staying stranded higher up the channel.

## 2026-10-05

### Fixed

- **Favorites open right away** — opening your saved messages no longer needs repeated "Load older messages" taps: all your favorites load in one step, with a brief loading state. If saving a favorite ever fails, the star flips back and tells you it couldn't be saved.
- **Line breaks show up where you typed them** — pressing Enter in a post, announcement, or channel status now starts a new line, instead of running the text together. Paragraphs in admin messages also have proper spacing again, and lists stay readable on your own messages.

## 2026-10-04

### Fixed

- **Android notifications show the app icon** — push notifications on Android now display the app's icon in the status bar instead of a blank white square.

## 2026-10-03

### Added

- **Favorite messages** — star any message or dice roll to save it for later, then use the **Favorites** toggle in the channel header to see just your saved messages. Favorites are private to you and stay put between visits.

### Fixed

- **Retype a dice amount** — clearing the Number field in the dice roller no longer snaps back to 1, so you can set any single-digit amount (and edit the target or modifier the same way).

### Changed

- **The dice roller has a new home** — it now floats in the bottom-left of the channel as a round dice button, instead of hiding in the message options menu. Each die has its own icon: tap one to add it, tap again to roll more, and mix different dice in a single roll (like 2d6 + 1d8 + 3). Clear the whole set in one tap, and open your roll history right from the panel.
- **Clearer image uploads** — when a GM uploads an image from the message options, the Upload button now shows a spinner while it works and a confirmation toast when it finishes, so it's obvious the upload is happening.

## 2026-10-02

### Added

- **Help is now public** — every help guide can be read without signing in, so new players can check how dice, NPCs, safety tools, and the rest work before they join. The guides are reachable from the footer of every public page.
- **New pages about play-by-post** — a plain-language guide to [what play-by-post is](/play-by-post), plus how to [play D&D by post](/how-to/play-by-post-dnd) and how to [run an asynchronous game](/how-to/run-play-by-post).
- **See how Role by Post compares** — honest comparisons with [Discord](/vs/discord), [RPOL](/alternatives/rpol), and [Myth-Weavers](/alternatives/myth-weavers) to help you choose the right home for your table.
- **Answers at a glance** — the Features page now answers common questions about dice, playing on a phone, safety tools, and cost.
- **Guides show who wrote them** — every how-to and help guide now credits its author, and the guides carry richer details so search engines can present them better.
- **Roll dice without signing in** — a free public [dice roller](/dice-roller) on the site: pick a die, add a modifier, use advantage or pools, and see the result instantly. Nothing is saved, and no account is needed.
- **A page for Shadowdark** — the new [Shadowdark play-by-post](/game-systems/shadowdark) page shows the stats, dice, and asynchronous tools Role by Post offers that table.

### Changed

- **Better install prompt** — installing Role by Post to your home screen now shows richer app details and screenshots.

### Fixed

- **No more home page flash when you're signed in** — reloading the site now takes you straight to your lobby instead of briefly showing the signed-out home page first.
- **The menu button lines up now** — the menu button in the lobby and the channel header no longer sits slightly further in than the icon on the other side.

## 2026-10-01

### Added

- **Role by Post has a proper home page** — visiting the site without signing in now shows a public landing page about Role by Post instead of the sign-in form. The sign-in form has moved to its own page, and links to it are clear from the landing page.
- **Link previews and search results look right** — shared links (Slack, Discord, social) and search engines now see a title, a description, and a share image, and there is a proper sitemap so the public pages get found.
- **Sort your dice pools highest-first** — add an `s` to a pool roll (`5d6ps`) or a success roll (`5d6>=4s`) and the faces come back sorted with the highest first, so counting how many beat a number is instant. The Dice Roller Panel has a matching **Sort highest first** checkbox in Pool and Successes modes.

### Fixed

- **Screenshots load again** — the images on the home page, the Features page, and the in-app Help screenshots were broken when the new public site went live; they show correctly again.
- **Roll history shows your character name** — every entry in the channel roll history now shows the character name you play under, matching your posts and dice-roll messages, instead of your account name.
- **Success-pool rolls work from chat again** — tapping a `5d6>=4` roll in a message now actually rolls instead of silently doing nothing.

## 2026-09-30

### Added

- **Status changes are announced** — when the GM edits or clears the channel status, everyone in the channel now sees a short system note in the chat, so players never miss that the table state changed.

### Fixed

- **The channel window stays put** — dragging on a channel's name no longer shifts the whole chat window; only the messages scroll. Connection, update, and notification notices now float over the page instead of shoving it down.
- **The NPC picker closes after you choose one** — picking an NPC from the suggestion list now dismisses the list instead of leaving it covering the composer. The list also closes when you click elsewhere or press Escape, and it works with the keyboard: use the arrow keys to move through suggestions and Enter to pick one.

## 2026-09-29

### Added

- **Sign in with an email link** — you can now sign in without Google. Enter your email on the sign-in page and we send you a one-time link that signs you in when you tap it. The link is good for one use and expires after about an hour; if it has expired or was already used, the page tells you and you can request a fresh one.
- **Change your profile picture** — in Profile Settings, select the pencil badge on your avatar to upload a new picture. If your server allows image uploads and your Google account has a picture, you can restore it with **Use Google picture**. The screen now says whether you are using an uploaded picture, your Google picture, or your initial.
- **Find recommended art for tokens** — the Features page, NPC roster, and NPC help now link to [You See This](https://youseethis.blog) as a recommended source for character and NPC token art.
- **Feature screenshots open larger** — on the Features page you can tap any screenshot to see it enlarged, then step through the rest with Next and Previous.
- **Roll dice pools without adding them up** — for games where each die is read on its own, roll `5d6p` to list every face with no total, or `5d6>=4` to count how many dice hit a target number. The dice roller has a matching **Pool** / **Successes** mode with a target-number field.

## 2026-09-28

### Added

- **Archived channels are now easy to identify** — the Server Admin view has a new **Archived** tab listing every archived channel with its GM's name and email plus the characters playing in it, so when someone asks for a channel to be brought back, the right one is easy to find. <!-- admin-only -->

### Fixed

- **Scene text with lists now lines up** — in a scene message, bullet and numbered lists used to sit against the left edge while their text drifted to the middle. The list text now starts beside its bullet, so scenes read cleanly.

## 1.0.0 — 2026-09-25

### Added

- **Version shown in About** — the About page now shows which version of Role by Post you are on, so bug reports and release notes have something to point at.

### Changed

- **Clearer rules prompt** — signing in now records your agreement to the Terms and Privacy Policy in one step: the sign-in checkbox names the version you're accepting, so new players are never asked twice. You'll only see the acceptance screen again when those documents actually change — and it now tells you which version you last accepted. If saving your agreement fails, the app waits and offers a retry instead of letting you in without a record.
- **Headings in posts are now sized to fit** — a `#` heading in a message no longer towers over the text; it matches what used to be the third level, and the smaller levels no longer look like plain paragraphs. Headings work the same in regular posts, scene messages, channel statuses, and dice-roll notes.
- **You choose whether usage statistics run** — the app now asks before collecting page-view statistics, and never loads them if you decline (no analytics cookies are set). You can change your mind at any time from the **Allow usage analytics** switch in Settings; turning it off stops all further statistics immediately.
- **The age confirmation can be completed on the update screen** — if your account was created before the age gate existed, the screen that asks you to accept updated rules now also asks you to confirm you're 16 or older, so your record is complete.

### Fixed

- **Updating the app finishes on Android** — tapping **Reload** in the "New version available" banner now lands on the new version instead of reopening the old one and asking again. If the reload ever serves the old copy anyway, the app detects it and repairs itself rather than looping.
- **Image uploads can be reached with a keyboard** — the upload buttons in the composer and channel settings can now be focused and opened without a mouse.
- **Reported images are no longer deleted by housekeeping** — when a channel has an open abuse report, its images are held back from the automatic retention cleanup, so review evidence stays available.
- **A message can only be reported once per person** — reporting the same message twice no longer floods the safety inbox with duplicates.
- **The last server admin can't delete their own account by accident** — if the check fails, account deletion now stops instead of assuming you're a normal player.
- **No more leftover mention code in channel previews** — when a long message gets cut short in the channel list, a mention near the cut could show up as raw formatting instead of the player's name. Previews now always show the plain name.

## 2026-09-24

### Changed

- **Image uploads now work without the safety scanner** — pictures attach to messages and channel avatars again. The automated illegal-material check is gone: it needed a paid service the app can't afford, so uploads store directly and are reviewed only when a player reports them (the Terms and Privacy Policy say the same now). If you run your own copy, leave image uploads off unless your group accepts that trade-off.

### Fixed

- **Upload errors can be dismissed** — when an image fails to upload, the message box's error notice now has a close button, so you can clear it once you've read it instead of waiting for your next upload attempt.
- **Image uploads work again** — attaching a picture to a message, or setting a channel avatar, no longer fails before the upload even starts.
- **Deleting your account works again** — the delete-account request is no longer rejected by the browser before it is sent.
- **Your own messages are readable in light mode** — in the server-admin conversation, your replies used to show dark grey text on the blue bubble and were hard to read. They're white now, so they stand out as they always did in dark mode.

## 2026-09-23

### Added

- **Pin your favorite dice rolls** — the dice roller's history chips now load the roll's values into the panel for a final check before you tap **Roll**, instead of rolling the instant you tap. Tick the star on up to three rolls per channel to keep them pinned at the front in amber. (A few exotic rolls the panel can't rebuild still roll right away.)

### Changed

- **The sign-in page now says how the table stays connected** — the "Not a VTT" note keeps its promise about what the app doesn't do, and now also points out the links that bridge it to a full virtual tabletop: each channel's **Map** and **Resources** links, the **GM-only resources** link, and the **character sheet URL** every player can pin.

### Fixed

- **Visit statistics actually arrive now** — the app's anonymous page-view statistics had never been sent at all: a bug in the way the app handed them to Google Analytics meant every one was quietly dropped before it left the device. They work now, so the usage numbers described in the Privacy Policy are real for the first time. The app still sends only the page address, with search terms stripped; the Privacy Policy spells out the standard browser and device details, session counts, and approximate location that Google Analytics records on its own.

## 2026-09-22

### Fixed

- **The status bar's expand arrow no longer goes missing** — after reloading the app, the arrow that reveals a long channel status is back as soon as the text needs it, instead of only appearing after you edit and save the status.
- **Updating the app works on macOS Safari** — tapping **Reload** in the "New version available" banner now refreshes the app instead of sitting on "Updating…" and leaving you to refresh by hand. The "Reload" button on the "Something went wrong" screen got the same fix.
- **Player lists show the GM at the top, then players A–Z** — the channel sidebar roster and the admin channel view now list the GM first and everyone else by character name; the Active Player picker (which excludes the GM) lists its players by character name too, so the same people appear in the same order everywhere.

## 2026-09-21

### Added

- **Safety alerts now reach the team directly** — when someone files an abuse report, the details land in a new **System** thread in Messages, with links to the channel and the people involved, so reports can be acted on right away. <!-- admin-only -->
- **Your acceptance of the rules is now on record** — the app records that you agreed to the Terms and Privacy Policy, and when those documents change you'll be asked to accept the new version once before continuing.
- **Clearer privacy details** — the Privacy Policy now names who is responsible for your data and how to reach them, and says plainly how long uploads and safety records are kept.

### Fixed

- **Reactions appear the instant you tap them** — your emoji reaction now shows up immediately, even on a flaky connection, and tapping twice in a hurry no longer pops up a false "failed" error.
- **Reactions no longer blink out when opening a channel** — a reaction that lands just as the conversation loads now stays visible instead of briefly disappearing.
- **The "Mark Away" and "Suspend" buttons are visible again** — the confirm button on the away and suspension sheets had been rendering as white-on-white; it now shows properly, including the focus highlight when you tab to it.
- **A clear message when an image won't load** — instead of a blank black screen, opening an image that fails to load now says so and offers a **Retry**.
- **Images that fail to load no longer leave an empty box** — a message image or avatar that can't be loaded now shows a short "couldn't load" note in its place.

## 2026-09-19

### Added

- **Seeing who's in a channel you review** — the admin console's read-only channel view now lists the channel's players, so you can tell who took part in the conversation while reviewing a report. <!-- admin-only -->

## 2026-09-18

### Added

- **Reviewing any channel's messages** — the admin console's Channels list now opens a read-only view of each channel's conversation, so reports can be investigated in full context. Admins can look but cannot post, and every such view is recorded. <!-- admin-only -->
- **Faster turn-setting** — the GM can now name the active player straight from that player's menu in the roster, without leaving the sidebar.

## 2026-09-17

### Added

- **You must be 16 or older to sign up** — the sign-in page now asks you to confirm your age before continuing, and remembers your answer on that device.
- **Clearer rules for what belongs here** — the Terms now spell out what is not allowed, including illegal content and imagery, harassment, and using Role by Post for anything other than roleplaying and storytelling.
- **Safer image sharing** — every uploaded image is now checked against known illegal material before it is stored. If something matches, the upload is blocked and the account is suspended automatically. *(Removed 2026-09-24 — the scanner was a paid service; uploads are no longer scanned. See that entry.)*
- **Reviewing a reported message** — when you report a message, the team can now open that message to review your report. These views are recorded.
- **Reviewing a player's history** — the admin console can page back through a player's older messages when reviewing a report. *(The scan-record cleanup described here was removed 2026-09-24 along with the scanner.)* <!-- admin-only -->

### Changed

- **We are upfront about how your messages are stored** — the Privacy Policy now explains plainly that messages are **not end-to-end encrypted**, that our administrators and safety systems can review content when needed, and what your data rights are.
- **Image uploads have a short cooldown** — uploading a lot of images in a hurry now pauses with a clear message instead of running away.

### Fixed

- **Dice and mention chips are as easy to read as the message** — the clickable `1d20` roll chips, ability-check chips, and `@name` mention chips now match the size of the message text around them instead of looking tiny.

## 2026-09-16

### Added

- **React to dice rolls** — dice roll messages now have a **Reactions** action, just like other messages. Pick an emoji, see the count, and tap a reaction to see who reacted.
- **See what the app can do before you sign in** — a new public Features page shows what Game Masters and players get, with pictures of the main features and a Start now button at the end. Find it from the sign-in page or the main menu.

### Changed

- **The Features page opens faster** — the pictures on the Features page now use smaller copies made for the page, so it loads quicker and uses less data on a phone.
- **Chat text is bigger and easier to read** — messages, dice results, and channel names now use a larger, more comfortable size, closer to what you'd see in a messaging app; channel messages grew a little more so conversations are easier to follow.
- **More of the screen is used for messages** — the chat and channel list waste less space at the edges, so lines of text fit better on narrow phone screens.

### Fixed

- **Dice roll menus line up with the rest of the chat** — the ⋯ button on a dice roll card now sits in the same spot as the ⋯ button on every other message instead of a little further in.
- **Messages use the full width of the screen** — the ⋯ menu button no longer squeezes message text into a narrow column, so more words fit on each line on a phone.
- **The "New version available" notice no longer shoves the screen down** — it now floats above the app, so the message box stays fully visible when an update arrives.
- **Tapping Reload finishes the update on Safari and macOS too** — it used to sit on "Updating…" without ever applying the new version unless you reloaded the page by hand.
- **Notifications read like the message again** — when a message mentioned someone, the alert showed the mention as raw code with a long id inside it. Alerts now show the person's name, and other styling like bold or dice formatting is cleaned up in alerts too.
- **The What's New pop-up stays off the Features page** — signed-in players browsing the public Features page now see the page itself without the pop-up covering it. The pop-up still appears the next time they open the app.

### Removed

- **The Text size option in Settings is gone** — text is now legible by default and follows your device's own text-size setting instead.

## 2026-09-15

### Fixed

- **Mentioning a character lists names in alphabetical order** — typing `@` now shows characters A–Z (with `@all` still at the top for GMs), so finding the right person no longer means hunting through an unsorted list.
- **Image controls stay visible on light pictures** — the zoom buttons and ✕ in the fullscreen image viewer now sit on a dimmed backdrop, so they no longer disappear over white or pale images.
- **Zooming a picture no longer stretches it** — zooming into a fullscreen image keeps the picture's shape and lets you drag around the enlarged image to explore it. Rotating your phone or resizing the window now re-fits the view instead of leaving it sized for the old screen.
- **The home-screen badge clears when you've read everything** — archived channels no longer keep an old number stuck on the app icon, opening the app refreshes the badge on any screen, and unread admin messages now count toward it. Previously iPhone users could see a stale count even after reading every channel.

## 2026-09-14

### Added

- **Close button on the menu sidebars** — the Lobby menu and the channel sidebar now show a dedicated ✕ button at their top-right corner (the same spot as the menu button) so you can close them with one clear tap. Swiping and tapping outside still work too.

### Fixed

- **New messages open where you left off** — opening a channel with unread messages now lands on the **New messages** divider every time, even in a busy channel full of images. The view could previously stop short of the divider while pictures were still loading in.
- **Images hold their space while they load** — a picture shared in a channel now reserves its spot in the conversation before it appears, so the chat no longer jumps around as images arrive.
- **Edit Character is readable in dark mode** — the character editor no longer renders behind its own dimmed backdrop, so the form is no longer swallowed into near-black.
- **Tapping a reaction shows who reacted** — tapping a reaction under a message now lists the players who reacted instead of adding or removing your own reaction by accident. Adding and removing reactions still lives in the message's **Reactions** action.

## 2026-09-12

### Fixed

- **App updates land on the first tap** — the "New version available" banner's **Reload** button now refreshes reliably on Android, so the update applies right away instead of the banner coming back again and again.

## 2026-09-11

### Added

- **Drag images straight into a message** — on desktop, a GM can drag one or more image files from their computer onto the message box and they upload right where you're typing. Non-image files are politely rejected, and if one upload in a batch fails, the rest still go in.
- **Channel Media browser** — the channel sidebar now has a **Channel Media** item (for players and GMs) that shows every image shared in the channel as a thumbnail grid. Tap any image to view it fullscreen. GMs can also pick several images and insert them into a message at the cursor — handy for lining up maps and handouts before a session.

### Fixed

- **The unread badge clears when you return to an open channel** — if you leave a channel open and new messages arrive while you're away, coming back now clears the app icon's unread badge and shows the **New messages** divider instead of waiting until you visit the Lobby.
- **Dice rolls read like every other message** — a dice roll's result text was showing up bigger than normal chat text; it now matches the rest of the conversation.

## 2026-09-10

### Added

- **Server admins can now act on player reports** — the Server Admin console has a new **Reports** tab listing every report with the reporter, the reported player, the reason, the channel, and the date. Open reports can be **resolved** (marked actioned), **dismissed**, or actioned by **suspending** the reported player in one step; the outcome is kept on the report so nothing gets lost. <!-- admin-only -->

### Updated

- **A tidier lobby** — each channel now previews its latest message with the sender's name in front, so you can tell at a glance who's talking. The row is cleaner too: a small **GM** tag sits next to the channel name when you run the game, and new messages show as a compact red count instead of the wordy "N new".

### Fixed

- **Reload that actually reloads** — tapping **Reload** on the "New version available" banner now refreshes the app reliably, even after it has been sitting in the background for a while (on Android the button used to do nothing and the banner just stayed put). While the update is being applied the button reads **Updating…**, so you can see it's working rather than wondering if the tap registered.

## 2026-09-09

### Updated

- **Search results now take you to the message** — clicking a result closes the search panel and scrolls the conversation to that message with a brief highlight, even when it sits far back in the channel's history. If the message can't be shown — because it was deleted, or the older history couldn't be loaded — a short notice says so instead of doing nothing.
- **X-Card resolutions are announced to the table** — when the GM resolves a flagged scene, everyone in the channel now sees a short system note ("A flagged scene has been resolved. Carry on — the X-Card is always there if you need it again."), so whoever raised the flag knows it was handled instead of wondering.
- **Easier to tap, clearer to hear** — small buttons across the app (the status bar's Edit, the message retry, notification prompts, "Load older messages" and others) now meet the comfortable 44px touch size. The member options menu now announces itself to screen readers (with each member's name), closes on Escape, and the @-mention picker speaks its highlighted choice. If the X-Card alert list ever fails to load, the GM now sees a retry button right in the banner instead of a fleeting notice.

- **Unread counts now match what you can actually see** — private whispers between other players no longer inflate your unread badge or the "N new" pill in the lobby, and opening a channel to read it clears its badge for good, even across devices. The lobby's "N new" pill also stays on one line next to long channel names.
- **Channel sidebar slides in cleanly** — opening the sidebar on a phone or a narrow window no longer makes the view drift sideways or makes the chat appear to slide the other way. The sidebar now animates in on its own, leaving the chat window where it is.

- **Turn control lives in one place** — the message composer no longer shows an Active Player menu. It could silently overwrite an ensemble turn (several players acting at once) down to a single player; the channel sidebar's **Active Player** item, which already supports naming several players, is now the only way to set who's up.

- **X-Card flags reach the GM even after they step away** — a scene flagged while the GM was offline now shows the alert banner when they next open the channel, however long the GM was gone — every unhandled flag stays pending until handled. Dismissing the alert stays dismissed after a reload instead of resetting.

- **Safer dice and safety flags on a shaky connection** — tapping the same dice link after a failed roll can no longer post the roll twice. An X-Card flag stays pending until the GM handles it, no matter how long they're away, and when the GM plays from more than one device, dismissing the alert on one clears it on the others.

- **Whispers stay private in the lobby** — private messages no longer show up as a channel's preview text in the lobby. The preview now only ever shows what every player at the table can already read.

- **Roll messages show their maths** — a roll like `Rolled 1d20+3` now reads `Rolled 1d20+3: 10 + 3 = **13**` instead of just `13`, so you can see how the total was reached. Multi-die rolls break down too (`Rolled 2d6: 3 + 5 = **8**`), and the dice-roller panel closes after you roll so the result message is immediately visible.

- **Smoother app updates** — when a new version of the app is available, a small banner appears at the top saying "New version available, reload to update." Tap **Reload** and the app refreshes itself with the fresh version — no more clearing the cache and reloading over and over to catch up after an update.

- **Cleaner message composer** — the composer row is now neater: the character avatar (which could show as a bare letter) is gone, the "add" button lines up with the send button, and the surrounding spacing is even. You can still edit your character from the ability-check sheet in a message.

- **Slide-in menus you can swipe open** — the main app menu now slides in from the right edge of the screen (like the channel sidebar), instead of popping up under the ☰ button. On touchscreens, both the app menu and the channel sidebar can also be opened by swiping in from the right edge — and closed by swiping back out.
- **Easier-to-tap message actions & in-app confirmations** — reply, edit, delete and X-Card are now one large "⋯" button on phones (opening a simple menu), instead of a row of tiny icons. All destructive actions — deleting a message, kicking or blocking a player, leaving a channel, deleting an NPC, archiving a channel — now ask for confirmation inside the app with a clear dialog, so an accidental tap never does something irreversible.
- **Keyboard-friendly popups** — when you open any popup or panel (settings, rolls, search, safety tools and more), keyboard focus now stays inside it while it's open and returns to where you left off when it closes, so navigating by keyboard or screen reader no longer slips behind the popup.
- **Reliability and performance polish** — dice links only roll valid notation, the dice roller clamps its inputs as you type, double-tapping send can no longer post a message twice, message drafts survive browsers that block storage, a crash in one screen no longer takes the whole app down, the lobby's unread badges update live as messages arrive, and returning from the background no longer jumps your reading position. App downloads are also smaller since help screenshots are no longer pre-downloaded.
- **Private-by-default usage analytics & error reporting** — when telemetry is enabled, the app sends anonymous page-view statistics so the team can see which screens are used. Only the page address is reported — never search terms, messages, or rolls. When something goes wrong, a diagnostic report (which may include a brief recording of the screen) is sent so bugs can be fixed. The privacy policy in Settings explains exactly what is collected and which services are involved.

### Added

- **Report a message** — if another player posts something inappropriate, hover their message (or tap the **"⋯"** button on a phone) and choose **Report**. Describe the problem in your own words and send it to the server administrators, who'll see it together with the message and channel it came from. Works on any message posted by someone else; you'll get a clear confirmation when it goes through, or a chance to try again if it doesn't.
- **Messages are for everyone** — the **Messages** item in the app menu is now visible to every player, not just GMs: announcements reach everyone (or GMs only, when they're addressed to GMs — you'll see a small chip on each announcement saying which), and you can always start a conversation with the server admin from the same screen, so support questions have one front door. If a conversation already exists, replying reuses it instead of starting a new one. Suspended players can still message the server admin, but stop seeing announcements while suspended.
- **Email updates are opt-in** — you can now tell us it's OK to email you (product updates, beta invitations, and replies to your feedback) from a new checkbox in Settings. It's off by default and you can turn it off again at any time. We never share or sell addresses.
- **Install Role by Post as an app** — when your browser can install the site as a PWA, a small banner at the top of the screen offers to add it to your home screen for one-tap access and offline play. Say "No thanks" and it stays hidden for a month. (Chromium browsers only — iOS Safari and Firefox don't support installing this way.)
- **Critical rolls call it out** — a d20 that lands on a natural 20 now shows **Critical Success** on the roll, and a natural 1 shows **Critical Failure**. It applies to a single d20 (or the one kept die of an Advantage or Disadvantage roll) — modifiers don't change it — and the roll history marks the same moments.
- **Character notes in your data export** — the "Download My Data" file now includes the character notes you saved on each channel, so everything you wrote down comes out with the rest of your data.
- **Security hardening** — players can no longer change who the active player is or suspend accounts unless they hold the right role, and channels without a Game Master are protected from edits. These protections keep every table fair.
- **Standalone active-player control (GM-only)** — the channel sidebar's new **Active Player** item opens a list of the channel's players. Check one or more to name who is up next and save — no message needed — and the active player gets an "It's your turn" notification. The composer also shows a small chip for each active option (Scene, NPC, Whisper, Active Player) once the options panel is closed, so it's clear what's queued.
- **Server admins see who's who** — the Users tab in Server Admin now has a search box and a status filter (All / Active / Inactive / Suspended). Tap any user to open a detail view with their email (and whether it's verified), sign-in method, last login, last activity, message count, the channels they're in, and any past suspension history — and suspend or un-suspend them from the same place. <!-- admin-only -->

- **Server Admin & GM communication** — active Game Masters now have a dedicated "Admin Messages" menu item to report issues, ask questions, and read announcements from the server admin. The admin can broadcast announcements and start direct messages with any GM, with push notifications to keep everyone in the loop.

- **Drafts and reliable sending** — the composer now saves your draft automatically as you type. If you close the app or switch channels mid-sentence, your text is there when you return. Messages and rolls also send more reliably: if your connection drops while sending, the message shows as "Pending" and then gives you "Retry" and "Remove" options when the failure is confirmed, keeping your text safe. Retries are guaranteed not to duplicate the message.
- **About page and creator support** — the app now credits its creator, links to the RoleByPost project, and provides donation badges for anyone who wants to support development.
- **Trustworthy dice rolls** — every roll is now generated and recorded on the server: the result, the individual dice, dropped dice, and any modifier are saved together with the roll message in a single step. Everyone at the table sees the same outcome, nothing can be tampered with, and modifier limits from the game system always apply. Roll history also drops rolls that came from deleted messages.
- **Push delivery hardening** — play-by-post games feel much smoother: push notifications now arrive reliably, even after a refresh or after the app sat in the background. Outdated subscriptions are cleaned up automatically, and a hiccup on one device never blocks notifications to the rest.
- **Dark mode** — a sun/moon toggle in the app header (and on the login page) switches the whole app between light and dark themes. Your choice is saved per device and follows your system theme by default.
- **NPC management screen (GM-only)** — the channel sidebar's **NPCs** item opens the full NPC roster. GMs can add an NPC, rename it, change its portrait, or delete it. Past messages keep the name and portrait they were posted with.
- **Image uploads everywhere (GM-only)** — GMs can upload images straight into a message, as the channel Map or Resources, or as an NPC portrait. A server setting can auto-delete old uploads after a set number of days to keep storage tidy.
- **Character notes** — a plain-text notes field per player, shown in the member list.
- **Channel avatar** — GMs can upload an image avatar for a channel from Channel Settings; it shows in the channel list and the channel header.
- **What's New changelog modal** — when new features ship, a **What's New** popup appears on app load showing the 5 most recent changes. Dismiss it until the next update, or forever; a **Change Log** menu item reopens it anytime, and a `/changelog` page shows the full history.
- **MIT License** — the project is now MIT-licensed. You're free to self-host, modify, and even build paid services on it, as long as you keep attribution to the original project.
- **AFK / Away status** — any player can mark themselves away from the member-list menu, optionally with a message like "Away until Monday". Away players show an AFK badge and a faded avatar, and "It's your turn" push notifications pause while they're away.
- **Safety Tools: Lines & Veils** — a collapsible **Safety Tools (Lines & Veils)** section in GM Channel Settings holds persistent hard-limits (Lines) and off-screen topics (Veils). All members can view them via the new **Safety Tools** sidebar item.
- **Safety Tools URL** — an optional link (e.g. a shared Google Doc) configured by the GM in settings and surfaced to every member as a **Safety Tools Doc** menu item in the sidebar, matching the Map/Resources URL pattern.
- **Digital X-Card** — a card-with-X button on each message and in the composer lets any player privately flag a scene to the GM. The GM gets an instant in-app alert, and the player who pressed it gets a private confirmation. The flag is always anonymous.
- **Server admin view** — a "Server Admin" menu item opens an admin area with Users, Channels, and Settings tabs. The Settings tab lets the admin change the **Maximum Channels per user** value. Nobody is kicked if the limit is lowered; players keep their existing channels. <!-- admin-only -->
- **Admin-configurable channel cap** — the per-user channel limit is now a server setting (default 10), and the whole app stays in sync with it.
- **GM/Player role badges in the lobby** — each channel in the lobby list now shows a "GM" badge when the user runs that channel and a "Player" badge otherwise.
- **NPC messages (GM-only)** — GMs can speak as NPCs with a name and portrait, straight from the composer's "+" options. NPC messages look distinct, respect the usual edit window, support whispers and replies, and show up in search and exports with the NPC's name. Reusing an NPC keeps its portrait.
- **Channel limit per user** — non-server-admins can join at most 10 active channels. The lobby "Create Channel" button greys out at the cap with a toast explaining why. Server admins are exempt from the limit.
- **System messages on member events** — a channel now posts a system message when a player joins, leaves, is kicked, or is blocked.
- **Private channels only** — public channels are no longer supported. The lobby lists only the private channels you've joined, and joining a channel always happens through its invite link, with an optional password.
- **Phone home-screen app icon** — installing the app to a phone home screen now shows a proper app icon instead of a blank one.
- **Character name length limit** — channel character names are capped at 20 characters.

### Fixed

- **Blocked players no longer get stuck unread badges** — if the GM blocks you from a channel (or your account is suspended), new messages there no longer pile onto your unread badge or the lobby's "N new" pill, since you couldn't have read them anyway.
- **New accounts no longer see a spurious "Failed to load channels" error** — after signing up, the lobby now waits for your sign-in to settle before loading your channels.
- **More reliable reconnects & offline reading** — when your connection returns after a break, messages edited or deleted while you were away now update on their own instead of staying stale, and messages read live in a channel no longer reappear as unread in the Lobby. Opening an app link while offline now loads the app instead of a browser error page. Admin Messages conversations recover on their own after a connection drop too.
- **Images in private channels stay private** — images you upload (in a message, as a channel avatar, an NPC portrait, or a map) can now only be seen by people in that channel. Someone who isn't a member, or who is later removed from the channel, can no longer view them. The admin's upload settings (allowed / max size) are also enforced on the server, so they hold no matter how an upload is made.
- **Dark mode polish** — every screen now reads correctly in dark mode: text you type in editors and input fields stays visible, help pages and search results render cleanly, and the browser toolbar matches your theme.
- **Push notifications arriving late or not at all** — notifications can now show up reliably after the app refreshes or sits in the background. A failed badge update (e.g. on iOS) no longer blocks the notification itself.
- **X-Card alert never reached the GM** — the GM's alert when a player uses an X-Card sometimes never arrived. It now always shows, as a single dismissible banner that reads "Handle the scene outside the chat."
- **Mobile sidebar stayed open behind overlay modals** — opening Settings, Search, Rolls, or notification settings from the sidebar on mobile no longer leaves the slide-in sidebar open on top of the dialog.
- **Emoji reaction picker rendered as a single stacked column** — the emoji picker popup's grid no longer collapses into one narrow column; emojis now line up in a proper grid.
- **Soft-deleting a message failed with an error** — deleting a message could be rejected by the server. It now works reliably.
- **Scene messages couldn't be edited or deleted** — scene messages (GM-authored) couldn't be edited or deleted. The GM can now edit, delete, and reply to them like any other message.
- **Advantage/disadvantage shorthand rolls failed** — shorthand dice like `2d20kh+4` and `2d20kh` were rejected. Keep/drop counts are now optional and default to 1, so those rolls work and render as clickable dice.
- **Unread message badge counted own + deleted messages** — the Lobby unread count no longer includes your own messages or deleted ones.
- **Missing "new messages" marker** — opening a channel now shows a red "New messages" divider at the point you last read up to.
- **Channel view didn't reliably scroll to your unread messages** — a channel with a lot of history could leave the view pinned partway while images finished loading, and returning to the app after it sat in the background often dropped your place. Opening a channel now consistently takes you to your oldest unread message (or the latest one when you're caught up), and coming back to the app after a pause restores that same spot instead of leaving you stranded.
- **Chat messages no longer load** — a behind-the-scenes server change could stop chat from loading, silently emptying channels. Messages now load reliably.
- **Silent error handling** — things that used to fail silently now show a clear, friendly error message: the lobby, a channel view, notification settings, archived channels, the roll history, and the sign-in flow all surface problems instead of leaving you with stale or empty screens.
