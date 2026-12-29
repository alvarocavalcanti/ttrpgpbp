---
title: GM Tools
screenshot: /help-images/gm-settings.png
---

Everything the **GM** can do to run and manage a channel.

## Channel settings

Open **Settings** from the channel sidebar. The settings are grouped into tabs, with **Save Changes** always at the bottom of the window:

- **General** — channel name (up to 80 characters), game system, password, avatar, the invite link, and **Advanced Actions** (export the chat, archive the channel)
- **Resources** — Map, Resources, and GM resources URLs (up to 500 characters); the Map and Resources fields also offer **Upload image** buttons that store the image instead of pasting an external link
- **Safety** — Safety Tools Doc URL (up to 500 characters) and Lines & Veils (up to 2,000 characters each)
- **Listing** — the **List this game publicly** switch and the listing copy (see below)
- **Applications** — everyone waiting on a decision, with a count on the tab; it only appears while the channel is listed (see below)

A dot next to a tab name marks settings on that tab you haven't saved yet. Closing the window with unsaved changes — with Escape, the × button, tapping outside, or **Cancel** — asks before discarding them, so an accidental close never loses an edit. Saving leaves the window open on the same tab with your values in place.

## Managing members

- **Kick** a user — removes them from the channel
- **Block** a user — prevents them from returning or interacting
- **Remove Portrait** — clears a player's character portrait; they keep their account picture

Each of these asks before it takes effect.

## Managing NPCs

The **NPCs** sidebar item opens the NPC roster for the channel. From there the GM can:

- **Rename** an NPC — past messages keep their original name snapshot
- **Re-picture** an NPC — pick a game-icons.net portrait, re-randomize, or upload an image
- **Delete** an NPC — removes it from the roster; past messages keep their portrait snapshot
- **Add** a new NPC directly, with a chosen or random portrait

## Rooms

The **Rooms** sidebar item opens the room manager. Every room shows a summary line — its name, audience and the features turned on — and expands in place, one at a time, to reveal **Open**, **Rename**, **Archive**, **Delete**, the audience choice (**Everyone**, **Only the GM**, or **Invited players**) and the per-room dice, Scenes, NPC posts, and whispers toggles. Archived rooms sit in their own section at the bottom, where they can be restored. The manager does not create rooms — the plain-plus **Add room** button in the room bar does, in one dialog where the name, features and audience (and the players, for an invited-players room) are all chosen at once. A channel holds up to 10 active rooms. See [Rooms](/help/rooms) for the full guide.

## Campaign notes

The **GM Notes** item in the Notes section of the sidebar opens the GM-only notebook. Players never see the tab or its contents. Character Notes show you every player's character notebook; you can read them but only each author can edit their own. Party Notes are shared with the whole campaign. See [Campaign Notes](/help/notes).

## Setting active players

The **Active Player** sidebar item opens a list of the channel's players. Check one or more to name who is up next, then **Save** — the change applies immediately (no message needed) and sends the active player(s) an "It's your turn" notification. Leaving all boxes unchecked clears the active player.

Shortcut: open a player's **⋯** menu in the member list and choose **Set as Active Player** to make that player the active one right away (this replaces whoever is active now; use the modal to set several at once).

## Archiving

The GM can **archive** a channel, removing it from the main lobby. Archived channels are still viewable and restorable from the **Archived Channels** item in the app menu.

## Listing your game for new players

The **Listing** tab of Channel **Settings** has one switch, **List this game publicly**:

- **Off** — private, joined with an invite link only (the default).
- **On** — the game appears in the lobby's **Discover** tab and on the public [/directory](/directory) page, where anyone can read its description.

While the switch is off, the listing fields stay on screen but greyed out, with a line explaining why: whatever you wrote is kept, so you can switch the game back to public later without retyping it.

To list a game you must write a **Description** (what the game is about) and **What you expect** (posting pace, tone, safety expectations) — both up to 600 characters — and you can add an optional **application prompt** (up to 300 characters), the question applicants answer. If you write a prompt, applicants must answer it (up to 1000 characters) before they can apply. Turning the switch on with either field empty shows what's missing and won't save until both are filled in.

Listing a channel is public: the description and what you expect are shown to anyone, and search engines can index them. Messages and player details never are. Once a channel is listed, players apply and you decide.

### Sharing your game

A listed channel has a **public game link** you can post anywhere — Reddit, a forum, Discord. Copy it from the **Public game link** field in **Channel Settings → Listing**, or with **Copy public link** on the listing itself. Anyone who opens it, signed in or not, reads the game's name, system, description, what you expect, and your application question, plus who runs it; a signed-out visitor is invited to sign in and apply, and a signed-in player gets the usual **Apply to join** form. Messages and player details never appear on it, and the page is not search-engine indexed — the [/directory](/directory) page is the public, searchable list. If you switch back to **Private** or a server admin takes the listing down, the link stops working and shows a plain "this game isn't listed" page.

Web links you paste into the description or what you expect become tappable wherever the listing appears — players can open them in a new tab. Use full addresses (`https://example.com` or `www.example.com`); plain words are left alone.

## Applications

The **Applications** tab lists everyone waiting on you — their character name, their answer, and when they applied. It only appears while the game is listed, and a count on the tab tells you how many are waiting. On a phone each application stacks the player's name, their answer and when they applied above full-width **Approve** and **Reject** buttons.

**Approve** adds them as a member straight away (the name they gave becomes their character name) and **Reject** closes the application; either way they're notified. Decisions land in the tab itself, so approving or rejecting updates the count and the list without closing the window. There's also a count badge on the channel's **Settings** button and on the channel's row in the lobby, so a new application is visible without opening the channel.

Applications are one at a time: a player can't apply twice while a decision is pending, and the same applicant can't be approved twice.

## Removing a listing

Switch the **List this game publicly** switch back off to remove a listing; it asks first, and — when the applications list has loaded — says how many open applications the removal will close. The game disappears from Discover and [/directory](/directory), and existing members keep playing normally. A server admin can also remove a listing; while it's removed the switch is greyed out and says the listing can't be relisted and who to contact, and you can't re-list until they restore it.

## Invites & privacy

A **private** channel is joined via **invite link**, with an optional **password**. A **listed** channel is joined by GM approval instead — no invite or password needed, and every application is vetted by you. Either way, messages and player details stay inside the channel.

Uploaded images (message images, channel avatars, NPC portraits, and map/resource uploads) are also private: in Main they are visible to everyone in the channel, and a picture shared in a room is visible only to that room's audience. A player who is kicked or blocked loses access. The server admin's image-upload setting and size limit apply to every upload.

## Messages

- GMs can post **Scene** and **NPC** messages
- **Upload images** — with image uploads enabled, the GM composer has an **Upload** button (in the "+" options) in Main and in any room; it uploads an image and inserts it into the message at the cursor. On a desktop you can also drag one or more image files straight onto the message box
- **Channel Media** — the sidebar's **Channel Media** item (available to everyone) lists images shared in Main, in rooms everyone can see, and in the room you are in. Anyone can open one fullscreen; the GM can pick several and insert them into a message at the cursor
- **Tap an image to zoom** — any image in a message opens fullscreen: pinch or use the +/− buttons to zoom, scroll or trackpad-pan while zoomed (on desktop you can also click and drag the picture), and double-tap (or double-click) to fit it back on screen. Close with ✕ or Escape. If an image can't be loaded you'll see a short message and a **Retry** button instead
- **Images hold their place** — a shared image reserves its spot in the conversation before it appears, so the chat doesn't jump around as pictures load in
- Send **whispers** to a single player, visible only to them
- Scene messages can be edited or deleted at any time by the GM
