# Changelog

## 1.36.0

Item Piles and Cyberpunk RED. Checked with unit tests and against Item Piles 3.4.0's source; untested at a live table.

- **Eurobucks moved by Item Piles are in the ledger.** Trades, transfers, merchants, split piles and single changes each
  add a line on both characters, naming the other side, in the same update as the money.
- **Giving an item whole.** Dropped on another character's token, a weapon, armor, cyberdeck or upgraded piece of
  clothing or gear arrives with everything in it: upgrades on, rounds loaded, Programs in place. The GM's client moves it
  once the other player agrees. Installed cyberware, housing, perks, Full Borg bodies, roles, skills and injuries are refused,
  with the reason.
- **Trades leave nothing broken.** What's installed in a traded item stays with the giver instead of leaving dead slots on
  the other side, and a whole stack of ammo traded away while loaded leaves the gun unloaded and its rounds with its owner.
  Item Piles ignored a weapon dropped in its trade window without a word: now there's a notification.
- **Item Piles' settings for Cyberpunk RED corrected:** whole eurobucks, and stacks that only merge when they're the same
  thing (not across different fashion, style, condition or datashards). Worlds that still have the old values are
  updated once; settings the GM edited stay.
- **Ammo landing on an empty stack counts for carry slots:** it raises the same pop-up as a new item.

## 1.35.6

Found live testing every module on a GM and a player client.

- **One "No room to carry it" pop-up, not a stack.** Going into a Full Body Conversion (Neon Hub: Full Borg) adds some 28 pieces of cyberware at once, and each one raised its own pop-up. Arrivals are now checked once they've settled: items that end up installed don't count, and several loose items arriving together share one pop-up.
- **GM-only refusals say "Only the GM can do that."** Awarding Perk Points or Inspiration as a player said "Only the GM can change whether gear works."

## 1.35.5

Found running the player checks live with two clients.

- **Spend IP cards show their second line** when another module has a Handlebars helper called `sub` (Night City Messenger does); it showed "NaN".

## 1.35.4

Checked from the players' side: what each part does when a player is the one clicking. Checked with unit tests; untested at
a live table.

- **A Medtech asks first.** Treating, giving therapy or an Immunosuppressant to, bodysculpting, or repairing something of a
  character the player doesn't own now asks that character's player, or the GM when they aren't on, before anything is
  spent. Closing the question, or 90 seconds without an answer, is a no. Your own characters need nobody's word.
- **Humanity given or taken by a Medtech is rolled on the GM's client**, from the therapy's own dice. A request can't name an
  amount any more.
- **Patchwork's GM half is a message of its own**, whispered to the GM: the roll against the next DV and the +1 Reputation
  button after a push, and the sum after a Media publishes.
- **Fixed: players could read the GM's line on a Media's Publish card.**
- **Fixed: a repair paid for, or finished, before the owner's side went through.** A shop repair is paid for once it's done. A
  finished repair that's refused stays in Projects with a **Hand it back** button.
- **Fixed: Jacking Out with no GM online silently lost the Control Nodes a Virus keeps.** The runner is asked first, and told
  if they weren't recorded.
- **Fixed: a request waited three minutes when the GM left.** It says so at once. Rules that stop a request show as warnings,
  not errors.
- **Fixed: a damage button on someone else's card** rolled its dice and then failed. It now says whose card it is first.
- **Fixed: Maintenance on gear that isn't yours** spent the time and rolled before failing.
- **Fixed: two players who own one character** could each write its Maximum Humanity.
- **Fixed: a character given to another player kept the old player's stash.** The new player now owns the stash too.
- **Fixed: tracking a runner told the whole table that someone rolled dice.**
- **Gear moves in and out of a vehicle the player doesn't own only when the GM put it in their garage.** Vehicles like that
  added before this version need the GM to take them out of the garage and add them again.
- **Patchwork refuses a total the character couldn't roll**, for a push or a Library Search.
- Only the GM can use the Relic's Dramatic Moment and sleep, or award Inspiration, from a script too. A crewmate who teaches
  is one of your own characters.

## 1.35.3

Checked against Foundry 13.351's and Cyberpunk RED 0.93.3's own code.

- **Fixed: gear put in a stash could lose what made it different.** Cyberpunk RED adds gear to a stack with the same name (in a stash always, on a character while their sheet is open), so a damaged piece, a blueprint, a datashard or a program shard could melt into a plain one. Those are kept apart now; plain gear still stacks.
- **Fixed: things that should have been forgotten came back.** The GM's Unconfirm on a perk, Recount ranks, Reset caches on a NET Architecture, and clearing a setting in an item's Neon At Home window now stick. A dive's record no longer keeps floors from the architecture before.
- **Fixed: the 24-hour lockouts** after a failed Inscribe or a lost Track now hold.
- **Fixed: a fortress overseer's NET Actions** are counted, so it runs out of them like any other Watcher.
- **Fixed: training a Skill with a dot in its name** (a school or a place, "St. Kitts") no longer loses each week's progress.
- **Fixed: linking a blueprint to another item** replaces the old one instead of mixing the two.
- **Players can only ask the GM's client for what's theirs.** Who sent a request is now read from Foundry's server, not from the request; gear can't be moved out of another player's character by listing it as a vehicle or stash; treating a patient only ever takes away Critical Injuries; only a GM can open Neon At Home windows on other screens.
- Perk effects aren't written again on every change because Foundry stores their text with other quotation marks.
- An empty line on some of Patchwork's cards is gone.
- `npm run check` now flags hook listeners that could cancel something by accident.

## 1.35.2

- **Dark Urge and the Lace drugs.** A drug that gives back its Humanity Loss when you resist (White Lace, Black Lace) gives
  nothing back to a character with Dark Urge, who never rolls. The first dose of the week still costs no Humanity Loss, but
  not when it is taken because the urge was on. The perk's text and its first-dose line say so; the loss itself is applied
  by hand, as before. Checked with unit tests; untested at a live table.

## 1.35.1

- **Dark Urge can't be for Brainfog or Dark Mirror**, as well as Immunoblockers: their Secondary Effects are lost memories
  and a second self, which the perk was never meant to wave away. A character who already picked one keeps the perk and
  picks again on it (no weekly roll until then). Checked with unit tests; untested at a live table.

## 1.35.0

The Perks chapter's new and changed perks (Chapter 17). Checked with unit tests; untested at a live table.

- **Dark Urge** (General, 2 points) takes Dark Appetite's place. Pick a street drug, or a habit and the drug it feels like.
  Each week you get a card: roll the itch, or give in. Mark the urge fed, or the week ends in Humanity Loss: 1d6, then 2d6
  for each unfed week in a row. The perk shows the week, your first-dose bonus and whether it's used, and rolls a habit's
  1d10 over EMP. What a dose does is written out for the table to apply.
- **If a character had Dark Appetite**, they now have Dark Urge as a habit. It costs them nothing more, nothing is refunded,
  and Rimbo still counts. Their players get a card: agree the habit and its drug with the GM and set it on the perk. No
  weekly roll until then.
- **Rimbo** needs Dark Urge with a habit, and has its new text.
- **School of One** (Dexterity, 2 points, can be bought again). Found your own Martial Arts Form at Level 1 with two Special
  Moves, or add a third to a Form you have at 4+. The moves go on the perk and in the Skill's description, and the window
  has the GM's guide to writing one. You can self-study a Form you founded; nobody else can, and nobody teaches it to you
  but a crewmate who learned it.
- **For the GM:** change what an urge is for, start its week by hand when you don't keep a calendar, and refund each School
  of One on its own. A founded Form stays on the sheet if its perk is taken away.
- **Fixed:** Karate, Judo, Aikido and Taekwondo from Cyberpunk RED's compendium now count as Martial Arts for perks that
  ask for one (Hidden Dragon, and now School of One).

## 1.34.1

Chapter numbers only; nothing plays differently.

- **Rulebook citations follow the rebuilt Core Rules.** *Style Over All* is now Chapter 15, so Getting Better is Chapter 16,
  Perks is Chapter 17 and Running the Dark Future is Chapter 18. The settings hints, the README and the code comments say so.
  Older entries below keep the chapter numbers of their day.

## 1.34.0

Works with **Neon Vehicles**, our vehicle sheet for Foundry v13. Checked with unit tests; untested at a live table.

- **The Vehicle Bay reads Neon Vehicles.** Seats, who's in them, their guns, bulletproof glass and fitted upgrades come from it.
  Vehicles made with the older vehicle sheet module still show as before, with that module on or off.
- **Cargo weight on the vehicle's own sheet.** `api.weight(actor)` is new: a vehicle's cargo or a character's load against its
  limit, by your weight rules. Neon Vehicles' sheet shows it. The Vehicle Bay, the Loadout and that sheet share one calculation.
- **A borrowed car isn't yours to keep.** A player who has full access to a vehicle only because they're driving it isn't
  offered it for their garage.
- The note about a missing vehicle sheet names Neon Vehicles, and shows only when neither module is on.

## 1.33.0

**Needs Foundry v13 and Cyberpunk RED - CORE 0.93.** 1.32.0 is the last release for Foundry v12.
Back up your world, update Foundry and Cyberpunk RED and let the system's migration finish, then
update Neon At Home. Homes, stashes, syndromes, perks, settings and gear flags carry over as they are.

- **Gear keeps what's installed in it.** Cyberpunk RED 0.93 moved where an item on the move carries
  its attachments: stowing, handing over and dropping gear follow it, down to the options in the
  popup gun in a cyberarm. Something dropped in a pile before the update is still put back together.
- **Dice are back on roll cards.** Cyberpunk RED's cards for Neon At Home's Checks show their dice
  again, and Dice So Nice rolls them, for whoever the roll mode allows (an alt account's Checks stay
  with its player and the GM).
- **Microtech Hydra.** Gives back the die a natural 1 took off, which the system now counts as a
  negative number.
- **Item Piles.** Its Foundry v13 releases have no settings for Cyberpunk RED, so Neon At Home
  registers the system with it. Settings a world already has are kept. Needs Item Piles 3.2.33.
- **Character sheet buttons** (Home, Biomonitor, Perks, Spend IP) and the item settings are in the
  menu at the top of the sheet, where Foundry v13 puts them.
- **Fabricated and salvaged items come empty.** The system would now add copies of the upgrades in
  the item they were modelled on. Items sourced, or found in a File or a Data Cache, bring theirs.
- **Vehicle Bay and Loadout** open with MMuton's Weight System off.
- **Compendiums** are in Cyberpunk RED 0.93's and Foundry v13's data format; ids are unchanged.
- MMuton's Vehicle Actor Sheet, which has no Foundry v13 release, is no longer recommended on
  install. Vehicles made with it still show their seats, mounts and upgrades.

## 1.32.0

Patchwork's push, rewritten to the Core Rules (Chapter 14, *Patchwork: Pushing a Patch*): the GM
can push, it is a straight roll once a week, and Rockers and Medias get their own part in it.

- **Push it, for the GM.** The button only showed to a player on their own character's Patch, so a
  GM never saw it and an NPC's Patch could never get traction. The GM now has it on every Patch:
  on a character's it is that character's own roll, and on an NPC account with no character the GM
  names the NPC's own bonus and it rolls 1d10 + that + the Patch's bonuses. An NPC's pushes aren't
  counted by the week; it earns followers (and the City Wire story at the top), but no tips or
  Reputation.
- **Set traction.** A new GM button on every Patch rules how far it goes with no roll: sunk,
  Noticed, Trending, Viral or Broke the Data Pool, with the same followers, tips, Reputation button
  and news story as a roll that high. It doesn't use up the account's push for the week.
- **A push is a straight roll.** It is now 1d10 plus bonuses, with no STAT and no Skill level in
  it. A Rocker still adds their Charismatic Impact Rank and a Media their Credibility Rank.
  Skills add nothing by themselves: pushing offers a **Complementary Check** (Core Rules, Chapter
  02) with one relevant Skill, rolled first as the system rolls it, for +1 at DV15, or a tick for
  one a crewmate already made. The DV is in the Rules view.
- **A Rocker's Charismatic Impact does more on Patchwork.** A Rocker's account gets one more
  push a week for every 5 Ranks (two at Rank 5, three at Rank 10). A Viral Patch or better now
  wins a crowd of fans (two fan groups) where a Trending one wins a small group. And the fan
  groups an account has made each add +1 to its later pushes, up to +3, shown in the roll dialog
  as "Fans sharing it". Both numbers are in the Rules view.
- **A Media's Credibility does more on Patchwork.** Pushing asks a Media what evidence the Patch
  carries, counted as Publishing counts it: +1 for one verifiable piece, +3 for more than four.
  And a Media's Patch becomes a City Wire story as soon as it goes viral; anyone else's still has
  to break the Data Pool.
- **Publish, a Media's Publishing roll.** A Media has a **Publish** button on their own Patches
  (the GM on any Media's): the GM's client rolls 1d10 with no LUCK, and the story is believed when
  the die doesn't beat the Media's Believability by Rank, plus its evidence (+1 or +3), plus its
  Patch's traction (+1 Trended, +2 Viral or better). Once per Patch. The card names the audience
  the Rank reaches and tells the GM what a believed story can change, and the Patch wears a
  Believed or Not believed badge.
- **One push a week, and it counts for more.** An account pushes once a week (Monday to Sunday)
  where it was once a day, and the followers are scaled to match: Noticed +1d10 × 50, Trending
  +1d10 × 500, Viral +1d10 × 5,000, Breaks the Data Pool +1d10 × 10,000 (they were × 10, × 100,
  × 1,000 and × 1,000). A world whose saved Rules still held the old numbers moves to the new ones.
- **Getting ratioed costs as much as getting Noticed wins.** A critical failure on a push loses
  1d10 × 50 followers; it was 1d6 × 10.
- **Traction DVs on the difficulty table.** Noticed 17 (Professional), Trending 21 (Heroic), Viral
  24 (Incredible), Breaks the Data Pool 29 (Legendary); they were 13, 17, 21 and 25. A world whose
  saved Rules still held the old four moves to the new ones; numbers you set yourself are kept.

## 1.31.0

The defender's side: Watchers and the overseer you can fight, and who fight back (Core Rules,
Chapter 10: NET Combat, the NET Actions' Zap, Stealth Netrunning; Item Compendium, Programs).

- **A Watcher's body.** Each Watcher and the overseer now has HP, its brain (20, the overseer 30,
  until the GM sets it), and the Programs it runs, picked in the Architect's **Watchers and
  sysadmin** from the Item Compendium's list: Eraser and See Ya (added to its Cloak and Pathfinder,
  on top of the columns, which are now anything else it has), Armor, Flak and Shield, and the
  Attackers (Hellbolt, Vrizzbolt, Nervescrub, DeckKRASH, Poison Flatline, Superglue, Sword,
  Banhammer). Speed, Backdoor and Inscribe boosters do nothing for a Watcher and aren't offered.
- **Played from an actor.** A Watcher (or the overseer) can be linked to an actor in the world, a
  mook or a player's Netrunner: its Interface is the actor's Netrunner Rank, its HP the actor's, its
  Programs those on the actor's deck that the list knows (each falling back to the Architect's when
  the actor has none), and damage is written to the actor. The GM still drives it. A row with only
  an actor picked takes the actor's name.
- **Going for a Watcher.** The runner's screen has **Watchers you know of**: met on their floor,
  seen by them, or face to face (a runner who's seen and comes onto a Watcher's floor now knows of
  it, with no contest; so does one a Watcher has gone for, or who has gone for it). Each with where
  it sits and whether it's out. On its floor (the overseer, with no floor of its own: anywhere in its
  fortress) the runner can **Zap** it or run a Rezzed **Anti-Personnel** Attacker at it. A NET
  Action, the runner's roll as Cyberpunk RED's card against the Watcher's Interface + 1d10; a
  Watcher's Flak makes the Program's ATK 0. An Anti-Program Attacker is refused: it only hits
  Programs. One they don't know of, or out of the NET, or with no NET Actions left: refused.
- **It gives you away.** Hit or miss, the Watcher has found them: a hidden runner is seen in that
  architecture, and going for the overseer makes them known in the whole fortress for the rest of
  the dive.
- **Damage from the card.** A hit puts a **Roll damage** button on the card for the runner (a Zap's
  1d6, a Program's as Cyberpunk RED's damage card), then an **Apply** button for the GM. An Effect
  with no damage (DeckKRASH, Poison Flatline, Nervescrub, Superglue) goes straight to the GM's
  **Apply**. Applied: its Shield stops the first brain damage and is spent; its Armor takes 4 off;
  DeckKRASH throws it out of the NET; Poison Flatline Destroys one of its Programs at random; a
  Vrizzbolt costs it a NET Action on the attacker's next Turn; Nervescrub and Superglue are the GM's
  to play. The card says what happened and the HP left.
- **Out of the NET.** At 0 HP (or crashed) a Watcher is out: it counts for no runner (no Quiet Jack
  In contest, no passing, no Search, no Zap, no taking held Control Nodes back) until the GM brings
  it back with **Bring back**, in the Architect or on the runner's screen: HP full (an actor-linked
  one's actor healed), its Shield and lost Programs back. An overseer that's out makes the fortress
  know no one new; whoever it has already seen stays known. A card says each.
- **Watchers fight back.** On the GM's side of the runner's screen each Watcher now shows its HP,
  Programs and **NET Actions** for this runner's Turn: the runners' table by Interface (2 / 3 / 4 /
  5), with no immersion bonus. Search (still once a Turn) and Zap cost one each, an Attacker two
  (Rez and run, as for a runner) and each Attacker runs once a Round. An Attacker is its Interface
  + ATK + 1d10 against the runner's Interface + 1d10 (their Cyberpunk RED card; their Flak makes
  the ATK 0), or for Sword and Banhammer a random Rezzed Program's DEF + 1d10. A hit puts **Apply**
  on the card for the GM: brain damage (the runner's Shield stops the first, and Derezzes; Armor as
  ever), a Program hit and Derezzed at REZ 0, one Destroyed, INT/REF/DEX down for an hour, stuck for
  1d6 Rounds, a NET Action less next Turn, On Fire, an unsafe Jack Out. A Watcher's Zap or Attacker
  also finds the runner, as going for one does. See Ya counts in its Search and in Passing a
  Watcher. The Demon keeps no count, as before.
- **API.** `attackWatcher(actor, key, { program })`; for the GM `watcherActs(actor, key, what,
  { program })`, `hurtWatcher(item, key, { n, effect })`, `reviveWatcher(item, key)`.
- **Existing worlds:** Watchers without the new fields get 20 HP (the overseer 30), no Programs, no
  actor, and otherwise roll as in 1.30.0, except that runners can now go for them and that their
  Search and Zap now spend their NET Actions (Interface 4 to 6: three a Turn), and a Watcher's Zap
  finds a hidden runner.

## 1.30.0

Control Nodes kept after Jacking Out (Core Rules, Chapter 10, Data Fortresses: Control Nodes; the
GM's ruling for this table: a Virus is what keeps them).

- **The root node.** An architecture's root node is its bottom-most Control Node: the Control Node
  floor deepest down, whether or not it's the bottom floor. An architecture with no Control Node
  has none, and nothing in it can be held past Jacking Out. The Architect's map marks it for the GM.
- **A Virus there keeps your nodes.** A runner who holds the root node can plant a Virus on it, as
  well as on the bottom floor as before (on the root node without holding it, they're told to take
  it first). It's the same Virus: one roll, the runner's own text. When it lands, the Control Nodes
  they hold in that architecture stay theirs after they Jack Out, safely or not. Left in the root
  node of a fortress's root architecture (its deepest), it keeps the ones they hold in every
  architecture of the fortress. Only nodes they hold are kept, and the card says so. The Virus card
  and the screen beside its button say what it keeps. A Virus on a bottom floor that isn't the root
  node works as before and keeps nothing. With no Virus, everything is let go at Jack Out, as before.
- **Its total is the DV.** Whatever the Virus rolled is what has to be beaten to take one of those
  nodes back (a tie isn't enough).
- **The record.** Kept on the architecture's item, written by the GM's client: who holds which
  node, since when, the Virus's total, and whether the Virus was in this architecture's root node
  or the fortress's (and which architecture). One holder a node.
- **Taking them back (GM).** Under the map in the Architect, **Control Nodes kept after Jack Out**
  lists who holds what, through which Virus, at what DV and for how long. **Take back** one node, or
  all of them here: a Watcher rolls Interface + 1d10 against each hold's Virus total, one roll an
  architecture, shown on a card with both numbers, whispered to the GM and the holders. The sysadmin
  rolls unless the GM picks another Watcher on duty. In the fortress view the overseer rolls for
  the whole fortress, once an architecture. **Without a roll** is the GM's override. With no Watcher
  (or no overseer) on duty only the override is offered, and the hint says to add one. When the
  sysadmins act is the GM's call: nothing is taken back on its own. A former holder's players and
  the GM get a whispered card, and a runner under in that architecture loses the node in their dive.
- **Another runner** taking a held node with Control has to beat the higher of the node's DV and
  the Virus's total. Win, and it's no longer the first runner's: it's theirs live, and they keep it
  past their own Jack Out only by a Virus of their own. The former holder and the GM are told.
- **From outside.** Before jacking in, the Deep Dive screen lists **Control Nodes you still hold**:
  the architecture, the floor, the Virus's DV, and what Neon Combat Manager has on each node (look,
  switch, reprogram). Diving back in, the floors they hold start taken.
- **API.** `nodeHolder(archUuid, floor)` reads, synchronously, who holds a floor now:
  `{ actorId, via: "dive" | "virus", dv }` or null. `heldNodes(actor?)` lists the record;
  `takeBackNodes(scope, { by, force })` for the GM. The hook `cpr-neon-at-home.heldChanged` fires on
  every client when an architecture's record changes. Neon Combat Manager 1.86 reads it.
- **Existing worlds:** nothing changes unless a runner lands a Virus in a root node they hold. A
  Virus on a bottom floor that is also a held root node now keeps those nodes.

## 1.29.0

Sysadmins, Watchers and the overseer (Core Rules, Chapter 10, Data Fortresses: Sysadmins, Each
architecture is its own system; Stealth Netrunning: Going Quiet in the NET).

- **Watchers on an architecture.** The Architect's new **Watchers and sysadmin** section, under
  the map, gives an architecture NPC Netrunners besides its Demon. Each has a name, an Interface
  Rank, what its programs add to Cloak and to Pathfinder, the floor it sits on (the bottom floor
  unless the GM picks another, since that's where Netrunners usually camp) and whether it's on
  duty. One can be marked the architecture's **sysadmin**. They're kept on the architecture, and
  they stay when it's regenerated: one whose floor is gone moves to the new bottom floor. The map
  tags a Watcher's floor for the GM.
- **The overseer.** On the top architecture of a Data Fortress the GM can set its overseer: the
  same numbers, no floor. The overseer is a Watcher in every architecture of the fortress. The
  fortress view shows it in its header, and each architecture's Watchers and sysadmin on its node.
  The members below say whose overseer watches them.
- **A Quiet Jack In against every Watcher.** At the door, through a portal, and at each
  architecture gone down into, the runner's one roll is set against the Demon, every Watcher on
  duty and the overseer, each with its Interface + 1d10. Losing to any one is enough to be seen.
  The card has a contest line for each, under the runner's own roll card. An off-duty Watcher
  doesn't roll. A new Quiet Jack In starts over: who had seen them there before is forgotten.
- **Passing a Watcher.** A hidden runner who comes onto a floor a Watcher sits on, the portal's
  floor included, rolls Interface + Cloak + 1d10 against its Interface + Pathfinder + 1d10, for no
  NET Action. Win and they stay hidden; lose and that Watcher has seen them. Each Watcher is met
  once a Quiet Jack In. A runner who's already seen doesn't roll.
- **Who knows.** Seen by the Demon or by one of an architecture's own Watchers: known in that
  architecture only, as before. Seen by the overseer: known in the whole fortress for the rest of
  this dive. Every other architecture of it is then entered seen, coming down or going back up,
  and no Quiet Jack In is offered there. The screen says why. Taking a Control Node still breaks
  stealth in its architecture. Every runner's run is their own: what the overseer knows of one
  runner says nothing of a crewmate.
- **The runner's screen.** Under Stealth: "Known in this architecture" or "Known in the whole
  fortress", with what that means on hover. In the side panel: who has seen them and who they
  slipped past. Nothing about Watchers they haven't met.
- **The GM's Watchers.** On the GM's side of the runner's screen, **Watchers here** lists every
  Watcher in the architecture the runner is in, the overseer included: where it sits, its
  numbers, and whether it's off duty, has seen them, was slipped past or has searched. Each on
  duty can **Search** (once a Turn: its Interface + Pathfinder + 1d10 against the runner's
  Interface + Cloak + 1d10) or **Zap** (as the Demon does: Interface + 1d10 against theirs, 1d6
  brain damage). Each posts its card with the runner's roll card above it. GM only.
- **This changes existing worlds:** a hidden runner who comes onto the Demon's floor now rolls to
  pass it, and loses their cover if the Demon wins. Nothing else changes where no Watchers or
  overseer are set. The Demon's own Search isn't limited to once a Turn, as before.

## 1.28.0

Getting into a Data Fortress, and the relay (Core Rules, Chapter 10, Data Fortresses: Getting in,
Every runner has their own run, Portals are how it's done, The relay).

- **The front door only.** An architecture under another in a fortress has no address of its own.
  A player can't jack in straight to it, on site or from afar, with an address or without. They
  come down from the bottom floor of the one above, as before, or in through a portal with its
  passkey. The refusal names the fortress's top. The GM's **Send** still puts a runner anywhere.
  The private flag the fortress generator sets on lower architectures no longer adds a refusal of
  its own there: the fortress rule covers it, and the Architect says so under the checkbox.
  **This changes existing worlds:** a direct dive into a lower architecture of a fortress now
  needs a passkey.
- **The GM's portals.** The Architect's new **Portals** section under the map lists every portal
  open into the architecture: the GM's own, the runners' Inscribed ones, and keys sold on a board.
  Each shows its passkey and can be closed. **Cut a portal** on any floor with a passkey (blank: a
  fresh one) and a label. The portal is kept on the architecture, not on a character. Its passkey
  lands a runner on its floor exactly as an Inscribed portal's does, and a Wayfinder and **Read the
  portal** find it too.
- **Sold on a board.** A passkey offer on a Bulletin Board can name one of the GM's portals
  (**Your portal**). The buyer gets that portal's key. Once the portal is closed, the offer leads
  nowhere and costs nothing.
- **Only a portal reaches it.** A new Architect switch for an architecture (a Data Cache adrift,
  say) with no dive in by address or on site, only with a passkey.
- **Give the passkey to…** After an Inscribe, the runner's portals list has a crewmate picker. The
  passkey is whispered to that character's players and the GM and kept with the architecture's
  address among the ones they know. Their Jack In then uses it with nothing typed. The player's
  client asks the GM's to write it.
- **Close it behind you.** A runner who came in through a portal can close it, through the GM's
  client. Any Inscribed portal can be closed this way, whoever cut it. One of the GM's can only be
  closed where the GM allowed it, a switch on each portal. A key sold on a board is the GM's to
  close.
- **A closed portal says so.** Its passkey is noted on the architecture. Typed at Jack In, it's
  refused as closed. Kept with an address, it's refused as closed where a portal is the only way
  in, and elsewhere the runner comes in at the door with a note that the portal is gone. Cutting
  the same key again opens it again. `closePortal(passkey, archUuid)` can now close a key into one
  architecture only.
- **Where you are.** Inside a fortress, the runner's HUD reads "Architecture 3 of 5 · floor 24 of
  51": the rows of the fortress and its deepest way down, counted the way the fortress view counts
  them. The architecture and floor follow the way the runner came. Coming in by portal, they count
  from the longest way down to that architecture.
- **Still each runner's own run.** A portal puts you on its floor past everything above it.
  Whatever is on that floor (a Password, Black ICE) is still standing for you.
- API: `gmPortals`, `cutPortal`, `closeGmPortal`, `gmPortalClosable`, `givePasskey`, `closeBehind`.

## 1.27.0

Quick netrunning on terminals and shards (Core Rules, Chapter 10, Part 3), with Night City Messenger
when it runs and on the module's own when it doesn't.

- **Write a program.** A Netrunner who builds has **Write a program** in the Downtime tab: the 18
  shard programs of Part 3 (7 payloads, 5 malware, 6 network programs), as a Maker project with
  Fabricate's roll, DV, time and Tech Materials. A payload is 100eb (Premium), malware 500eb
  (Expensive), a network program 1,000eb (Very Expensive), and a Custom one costs whatever Price
  Category the GM gives it. Malware other than a Plant takes one of the book's four triggers. A
  Logic Bomb picks what it holds, a Worm what it carries, and a Backdoor whether it's admin and
  whether it lasts. Anything but a network program can be disguised. The roll that finishes the
  program is the DV to spot it; pushing it is rolled against the target machine's DV, and a miss is a Trace.
- **The shard.** The program arrives as a shard in the maker's gear. With Messenger running, the
  GM's client makes it a Messenger data shard with the program on it, written as Messenger's
  Workshop writes one. Without Messenger it is a gear item with the program in its description.
  Wipe and Corrupt are left for the GM to rule on, since the files they hit can't be picked at the
  bench.
- **Trace & Heat.** The GM's tracker (the **Heat** button in the Actors sidebar):
  - a character's Heat with each owner whose systems they've crossed: +10, +20 or +35 a Trace,
    fading 10 a day (Neon Hub's calendar, or real days);
  - running hot at 50 and known at 100, each noted in the tracker and whispered to the GM once;
  - per owner a heat bar, a band, the jobs behind it and the recent Traces;
  - add Heat with a note, wipe your line (one job's Heat off), set or clear;
  - a countdown for the player on Messenger's HUD (the time shown or hidden), or a whisper without it;
  - owners renamed or merged.

  Every number is a setting.
- **From Messenger.** A trace Messenger records as a failure adds its Heat by itself, on the
  active GM's client and once per trace, unless Messenger's Trace Consequences are off. The owner
  is the terminal's organization, the network's name or the shard's creator, else **Unknown
  owner** for the GM to rename. This listens to one internal Messenger event. If it isn't there,
  there is one console warning and the tracker runs on the GM's buttons.
- **Terminals at a lock grade.** The tracker's **Terminals** view makes a Messenger terminal with a
  name, an organization and one account behind a Street, Standard, Corporate or Black lock
  (Interface DV 7, 9, 12 or 15; skill DV 13, 15, 17 or 21).
- **Players see their bands.** Cold, Warm, Hot or Known with each owner, never the number:
  - on the Cyberdeck tab;
  - by typing `heat` at a Messenger terminal's prompt.

  A setting hides them.

## 1.26.1

- **A Data Fortress's root is its deepest bottom floor.** A Virus reaches the whole fortress only from there (from
  each, where two are as deep). The bottom floor of a shallower dead end is no longer a root: a Virus there
  touches only its own architecture. The dive now agrees with the GM's fortress view.
- **Every part of an architecture has a price.** What the Item Compendium's tables don't list is priced the way they
  price the rest: a Data Cache as a File of its DV; a DV between two rows as the row above it (under DV6 as DV6,
  over DV12 as DV12); a floor with no DV at the architecture's own; fewer than 3 floors as the smallest size; more
  than 18 as sizes stacked (18 floors, then the size of what's left). Only Black ICE or a Demon that isn't in the
  book is left out of the total.

## 1.26.0

The GM's tools for building a Data Fortress (Core Rules, Chapter 10; Item Compendium, Chapter 06).

- **The fortress view.** A **Data Fortress** view in the Architect draws the whole fortress as a tree: each
  architecture with its floors, difficulty and Demon, joined by its links, branches side by side, and a branch that
  joins again drawn under both. It shows architectures used of 6, floors deep of 60 (the longest way from the top's
  first floor to the deepest bottom floor), and the root, the deepest architecture's bottom floor. A name opens that
  architecture's floors. Attach an architecture under another's bottom floor or unlink it from there; a link that
  would break the fortress (itself, a Bulletin Board, a loop, a seventh architecture, past 60 floors) is refused
  with the reason, by the same checks a save makes. Taking a fortress apart unlinks it and deletes nothing.
- **What an architecture costs.** Worked out from its parts at the Item Compendium's building prices (size by floors
  deep; Passwords, Files and Control Nodes by DV; Demons; Black ICE each) and shown in the Architect, line by line.
  In a fortress every architecture costs ten times that, the whole price, and the view shows the total. A part the
  book doesn't price (a Data Cache, a DV off the table, fewer than 3 floors deep or more than 18) is named and left out
  of the sum.
- **Build a fortress.** Two to six architectures of one difficulty, as a chain or a branch that joins again, each
  rolled with the architecture generator, named by layer, saved and linked, the lower ones private. The tallest are
  cut down to one height where the fortress would pass 60 floors. It opens in the fortress view.
- The Architect's HUD puts its buttons on a row of their own, under the architecture, its floors and its cost.

## 1.25.0

The Deep Dive held to what Chapter 10 and the Item Compendium's Chapter 06 already say.

- **Pathfinder sees past a bottom floor.** In a Data Fortress, whatever the roll has left after an architecture's depth
  maps the floors of the architecture below, kept for when the runner goes down (Core Rules, Chapter 10, Data
  Fortresses).
- **An Ice Bath reaches past its own district.** A rig's Range is how far it dives cleanly, not a limit: a tub of ice
  (Range 0) now dives any band at −1 Interface for each one out, and a Long Distance Link gives it Range 1 (Core
  Rules, Chapter 10, corrected against the Deep Diving supplement).
- **A Virus at the bottom of a fortress reaches all of it.** It reached only the architectures the runner had come
  down through, so a branch not taken was left out, and a runner who came in through a portal reached nothing past
  the one architecture. Now it's every architecture of every fortress the bottom one is part of.
- **A fortress's limits are checked whichever member is edited.** Two to six architectures and 60 floors were only
  counted from the edited architecture down, and not at all for one with nothing below it, so adding floors to the
  bottom architecture, or chaining something under a middle one, went past the limits unseen. Each save now counts
  from the top of every fortress the architecture is part of.
- **Going back down finds an architecture as it was left.** Up into the architecture above and down again rebuilt
  the lower one fresh: Passwords locked again, Black ICE and the Demon back at full REZ, Files unread. It's kept for
  the rest of the dive; only Jacking Out resets it.
- **The GM's edits reach the architectures above.** The copies a dive keeps of the architectures above it (for the
  unsafe Jack Out) didn't follow the GM's changes. They do now, and an unsafe Jack Out reads the architectures as
  they are; Black ICE the GM took off its floor doesn't hit on the way out.
- **Coming up for air.** After a dive a chair cycles for as long as the dive was under, an hour at most, before its
  safe time starts again (Dive Time). Jack back in sooner and the Rounds already spent still count, as the jack-in
  card says; with none left, Burnout from the first Turn. Measured in world time. An Ice Bath is refilled each dive
  instead.
- **Burnout with no rig starts with the first Turn.** A dive the GM sends in with no rig burned from the second Turn.
- **Decks.** A Kirama Training Deck can't dive from afar (it works within 2m of the access point), and it and the
  Zetatech MicroMate double the brain damage their runner takes. A Microtech Scout's first Pathfinder in the first
  Turn costs no NET Action; a Microtech Warrior Rezzes an Armor and a Raven Microcyb Kestrel 2 up to two Speedy
  Gonzalvez for nothing at the door; a Raven Microcyb Phoenix restores the Programs a run destroyed on a safe Jack
  Out (not an unsafe one).
- **A passkey the GM sells opens its portal.** A Bulletin Board's passkey offer into an architecture only counted
  as its address. It now opens a portal onto the floor the offer names (a new Floor column in the Architect; blank:
  the bottom floor), from afar too. Closing the passkey with `closePortal` shuts it.
- **Two chair bays.** A tier 2 Deep Dive Suite offered every chair the runner owned. It offers as many as it has bays
  (two), less the ones crewmates are diving from now.
- **The Armored Trench Coat** follows Neon Hub 1.41.6 (Item Compendium, Chapter 03): the compendium's is body armor,
  SP11 with no armor penalty, 500eb, no longer SP4 with −2 REF, DEX and MOVE. A worn coat hides one weapon that
  isn't concealable for no carry slots (it didn't before: the coat only said so), the Armored Trench Coat two with
  an Armored Trench Coat Upgrade on the character. Neon Hub's coats of those names count the same. The plain Trench
  Coat is as it was.
- A dive already under keeps working: what it didn't keep (architectures gone back up out of, Programs destroyed,
  the rig's bay and spent Rounds) starts empty.

## 1.24.7

The downtime actions held to the Core Rules' Role Tweaks and their follow-up rulings (Chapters 04, 08, 12 and 13).

- **Pharmaceuticals need a point in Pharmaceuticals.** Synthesize pharmaceuticals asked only for a Medical Tech
  Skill, so a Medtech whose points were all in Cryosystem Operation could make them. Each point in Medical Tech
  (Pharmaceuticals) unlocks one; with none, the action is refused before anything is rolled or paid. The doses
  still go by the whole Medical Tech Skill, and the Immunosuppressant still needs Medicine 6. The panel shows the
  points held; which pharmaceuticals they unlocked is the player's to keep with the GM.
- **Cryosystem invents and fabricates; it doesn't upgrade.** A Medtech's Cryosystem Maker work no longer offers
  the Upgrade panel, as the Medtech Maker table has it. A Ripperdoc still repairs, upgrades, invents and
  fabricates cyberware.
- **Netrunner sourcing is decks, Hardware and Programs only.** A Netrunner could source any item upgrade
  (a weapon's scope, say); now only deck Hardware, with cyberdecks and Programs, quickhacks included. A Nomad's
  upgrades are a vehicle's. The Source panel says a Netrunner's price is double with no Check (it said "on a passed
  Check"), and shows only the categories a Role ever reaches (a Netrunner's reach read "Very Expensive Infinity").
- **Wording.** The Fabricate panel said a Medtech at Medicine 5 cooks drugs: it's 4 points in Pharmaceuticals, or
  any Medtech in a crew's upgraded Medbay, and a Netrunner below Interface 5 in an upgraded Server Room. The Source
  panel said Netrunners pay market and source NET Architectures; they pay double for Expensive decks, Hardware and
  Programs. The pharmaceuticals panel says street drugs, poisons and new pharmaceuticals are Maker work. Spend IP's
  notes on the Pharmaceuticals and Cryosystem Specialties say what 4 points open. The README's downtime table and
  Headquarters notes follow.

## 1.24.6

- **Armor Upgrades are Armor Enhancements.** The compendium is now *Neon At Home: Armor Enhancements*, and the bench
  and settings say enhancements (Item Compendium, Chapter 03). Armor still has upgrade slots.
- **Helmet enhancements.** The bench reads which piece and which armor classes each of Neon Hub's enhancements is for
  (Neon Hub 1.41.5), so its eight new helmet pieces (Flash Visor, Sound Baffles, Filter Mask, Night Visor, Tac-Comm
  Suite, Helmet Lamp, Shock Liner, Combat Faceplate) only go in a helmet of the right class, and Mag Boots only in the
  body armor.

## 1.24.5

- **Corgo's gear replaces five Armor & Carrying pieces.** Out of the compendiums: the **Weapon Sling** (Neon Hub's
  Magnetic Back Holster carries a long gun for nothing), **Improved Flexibility, Mobility and Reflexes** (Combat Weave
  and Ultralight Rebuild cut armor penalties) and the **Lightweight Frame** (Freedom Style throws a shield). Copies
  already in a world keep working as they did (Item Compendium, Chapter 03; Core Rules, Chapter 12).
- **The Combat Weave line.** The bench fits Neon Hub's Improved Combat Weave only to a Medium or Heavy Armorjack or
  Flak, and its Servo Combat Weave only to Metalgear, at 3 and 4 upgrade slots (Neon Hub 1.41.4 says which classes).

## 1.24.4

- **Shield upgrades go on shields.** The armor bench refuses one of Neon Hub's Shield Attachments or Enhancements in
  worn armor, and a worn-armor upgrade on a shield (Item Compendium, Chapter 03). Needs Neon Hub 1.41.3 for its
  items to say which they are; older copies fit as before. A shield still has 4 upgrade slots.

## 1.24.3

- **A Magnetic Back Holster carries a long gun for nothing.** Worn, it holds one two-handed weapon (heavy weapons
  included) at no carry-slot cost on the Loadout; a second one is carried as usual (Item Compendium, Chapter 07).
  The holster is Neon Hub's item, recognised by name.

## 1.24.2

Rulings from the Item Compendium's full-entry pass. With Neon Hub 1.41.1 and Neon Combat Manager 1.84.1.

- **The Relic's chance.** A dormant Relic Biochip (2.0) no longer wakes for certain. The Biomonitor's button now
  rolls 1d100 in the open when its bearer, Mortally Wounded, fails a Death Save or is stabilized: 10 or less and the
  engram wakes; anything higher and nothing happens (Item Compendium, Chapter 11). `api.relic.chance(actor)` rolls
  it; `api.relic.wake` is still the GM's say-so.
- **Armor upgrades take their own slots again**, as Armor & Carrying 2.0 has them and as the bench did before 1.9:
  a Deployable Shield or Lightweight Frame 2; Improved Flexibility, Mobility and Reflexes, Deployable Armor and a
  Neuro-port 3; War Paint and a Frame Mount none; the rest 1 (Core Rules, Chapter 12). The bench no longer rewrites an
  upgrade's size to 1 when it's fitted. Upgrades already on a character keep the size they have: re-drag them from
  the compendium to pick up the new cost.
- **A Mimic Clothing Kit carries as Light Armorjack**, the armor it becomes: 15 carry slots and 4 upgrade slots on the
  Loadout and the bench, and Light Armorjack's weight (Item Compendium, Chapter 03). The carry settings' first row is
  now just "Unarmored".
- **Kirama Entry and Advanced Decks** make an unsafe Jack Out from a dive a safe one: no Black ICE hits on the way out.
  The chat card says so.
- **The Turbo Magnum Mobility Chair** stops by itself when its pilot Jacks In; the dive panel says so instead of
  "the dive needn't be stationary".
- Netrunning Gear wording: quickhacks count as Attackers on a Kirama Entry Deck (one) and an SGI Warlock's Book (none);
  a Kirama deck's safe Jack Out cancels the 60-minute lockout too; a Zetatech Byteforce's hack that fries its runner
  still takes effect; a Partition Wall covers every quickhack with a Needs entry. The Armored Trench Coat (Carry Gear)
  is SP4 body armor with its −2 penalty, not +4 SP: only the highest SP counts.

## 1.24.1

With Neon Hub 1.41.0, whose Item Compendium has the Corpochrome models.

- **An Arasaka Neural Bridge is an Ex-Disk.** Installed with a Cybersuite, it gives the deck the Ex-Disk's
  Hardware-only slot and counts as one Ex-Disk; its second Hardware-only slot is Neon Hub's, which the Cyberdeck tab
  already adds on top of the deck's own.
- **An FBC's free limbs include Corpochrome.** In the 2070 Maximum Humanity, a Cyberarm or Cyberaudio Suite model
  (an Arasaka Kohama MZ, an Arasaka Yonaguni XC) goes by its base piece, so it's as free in a Full Body Conversion
  as the plain one.
- A Corpochrome model's built-in option is not its Tech Upgrade: the Maker's one-upgrade mark is only ever set by an
  upgrade project or by hand, so it can still be given one.

## 1.24.0

Patchwork, the city's social feed. Untested at a live table; the traction numbers are the module's own.

- **Patchwork** is a window of its own, apart from the home suite: a button in the Actors sidebar, a seedling in the
  Token Controls toolbar, a macro, and `api.patchwork()`. It needs a GM online, who writes every change.
- **Accounts and Patches.** A character has up to three accounts (the first carries their name, the others are alts
  seen only as a handle); the GM makes NPC accounts. A Patch is text and an optional picture, with replies and likes.
  Pictures come from Foundry's own file picker and its upload permission, or a pasted address.
- **Traction.** The poster pushes a Patch once: a Rocker's Charismatic Impact, a Media's Credibility, or the best of
  Composition, Photography/Film, Wardrobe & Style and Persuasion, on the system's roll card. Reputation, followers, a
  trending topic, a picture and a tagged faction add to it. Noticed at 13, Trending at 17, Viral at 21, and at 25 it
  breaks the Data Pool: followers, tips, a Rocker's fans, and a +1 Reputation button for the GM. All of it is the
  GM's to change in the Rules view.
- **Screamsheet feeds.** The GM makes feeds; characters subscribe by the month (50eb by default) and read their
  stories in full. The City Wire is free. A feed can need a Library Search to find.
- **City news.** The GM writes stories or picks a quick one; the module drafts others from what Neon Hub and Neon
  Combat Manager record (Standing, Heat, Reputation, gigs, headquarters, a security response, chases, Extreme
  Cyberpsychosis), each with a switch, held on a News Desk until published. Neon Hub's published screamsheets are
  carried too. With Neon Hub 1.40.0 and Neon Combat Manager 1.83.0 these come from their hooks.
- **The traction card reads two ways.** The poster's player sees Patchwork's notice to them ("Your Patch is
  trending"); the GM sees the roll against the next DV and the Reputation button.
- **Night City Messenger.** Friends on Patchwork swap contact cards, so each has the other's number; stories arrive
  in subscribers' Agents with an Open in Patchwork button; no posting from a dead zone. Through its public API only.

## 1.23.0

- **Bulletin Boards.** A new kind of place the GM makes in the Architect. Jacking into one opens the board, not
  floors: a message board to read and post on, who's there, and what's on offer (an address, a passkey, a rumor, a
  file for sale). It is still a dive, so safe time and downtime run. Fights there are settled with cards.
- **Addresses.** Runners keep a list of the places they have the address of; a private architecture or a board that
  isn't public needs one for a remote dive. A board can be looked for with Pathfinder.
- **Data Caches.** A new floor in an architecture, cracked with Eye-Dee against the architecture's difficulty (or a
  DV the GM sets). Inside is the datashard the GM placed, or a roll on the Paydata table (a RollTable in the new Deep
  Dive Tables compendium; a setting points at your own). The shard goes to the runner, as a Night City Messenger
  data shard when that module is running. "New Data Cache" makes one adrift on the open NET.
- **A Ripperdoc's cyberware roll** is TECH + Cybertech + 1d10, with no Specialty points; an upgraded Medbay adds the
  Surgery Skill.
- A dive from a Turbo Magnum Mobility Chair is marked as mobile.

## 1.22.0

The Role and Deep Diving revisions to the rulebook. With Neon Hub 1.38.0. Untested at a live table.

- **Drugs are cooked with the Maker rules.** The "Cook street drugs" panel, recipes, tiers, ingredients and lab
  tools are gone. A Medtech with 4 points in Pharmaceuticals fabricates, upgrades or invents a dose (street drug, poison or
  pharmaceutical) as a Maker project with INT + Science (Chemistry); a Tech does the same with Fabrication
  Expertise. An upgraded Medbay adds Medical Tech and opens the work at any Rank; it also adds a Ripperdoc's Surgery Skill to cyberware work and Medical Tech to cryo work. Old recipe items become plain gear
  that still stands for its drug when dropped into Fabricate.
- **Immunosuppressant.** Synthesized at Medicine 6 (DV15, 500eb a dose). "Give an Immunosuppressant" restores 1d6
  Humanity for two weeks, one per person per two weeks, never with Immunoblockers; therapy on a dosed patient is +2.
- **Netrunners build.** From Interface 5, decks, Hardware and Programs are Maker projects with Electronics/Security
  Tech; an upgraded Server Room adds Interface.
- **Netrunner sourcing** is Expensive decks, Hardware and Programs from Interface 3, at double price.
- **A Deep Dive Round is 10 minutes.** Jacking in spends the rig's setup and 10 minutes of downtime, and each Turn 10
  more; out of downtime means an unsafe Jack Out. A safe Jack Out takes a NET Action. Safe time is counted in Rounds,
  6 an hour. **Live** mode, for a dive alongside a fight, spends no downtime but still burns safe time. The window
  shows the Rounds left of each and warns at the last.
- **Rigs.** The fifteen rigs with Range, safe time and their own tricks, taken from an owned item, the HQ's Deep Dive
  Suite, or a tub of ice. An old Netrunning Chair dives as a Chrome Surfer One Seater.
- **Remote dives** by range band: Interface 3 to try, 1 less Interface per band past the rig's Range, +1 damage per
  band. **Track** and **Inscribe** are NET Actions. Architectures chain into **Data Fortresses**.
- **Ganger and Exec come from Neon Hub's Street Cred.** Their Rank is read from there, an old Role item no longer
  counts, and they can't be bought with IP.
- **A granted Rank.** The GM can grant or take back a Rank in a Role as a reward or consequence, at no IP:
  `api.grantRoleRank(actor, "medtech", 1)` (−1 to take one back).
- **Rocker** in place of Rockerboy.

## 1.21.0

- **Relic Biochip (2.0).** A character with the chip installed has a Relic panel on the Biomonitor. Dormant, the GM
  has a button to wake the engram. Awake, it tracks Stability: the week's roll (and a restful week's smaller one) is
  rolled in chat and taken off, the Stability Chart rows reached are listed on a card, Maximum HP drops at STAB 5 and
  again at STAB 3, and Humanity no longer falls. Each week that passes on the calendar the GM is prompted for the
  roll. A world setting chooses how fast it runs: the dice straight off STAB as written, or off a track of 100.
  Characters without the chip are untouched. `api.relic` has `state`, `wake`, `week`, `moment` and `sleep`.
- **A day of Rest mends skin armor** when Neon Hub 1.37.0 is set to count only Rest as natural healing.

## 1.20.0

- **The Deck tab counts slots from chrome.** Neon Hub 1.36.0 gives the deck in a Cybersuite one more slot for each
  installed Memory Boost (for a Booster) and one for a Cogito Lattice (Hardware). The Deck tab now shows those slots,
  lets you fill them, and no longer sets the deck's slot count back without them.

## 1.19.1

- **Armor upgrades aren't counted twice with Neon Hub 1.35.0.** Neon Hub now takes the armor penalty off per STAT
  for Improved Flexibility, Mobility and Reflexes, and its Plate Padding carries its own Stealth +2. The Loadout's
  armor effect added the same again. With Neon Hub 1.35.0 or later running, the penalty relief is left to it, and an
  upgrade that carries an always-on effect of its own isn't added a second time.

## 1.19.0

- **Chrome Compressor.** It costs no Maximum Humanity itself, and every other piece costs 1 less (a Borgware 2 less).
- **Pieces that count as two Borgware** (the Mantis Blades) lower Maximum Humanity by 8.
- **Multi-Purpose Muzzle Device** gives its +1 to ricochets, like a Ricochet Compensator.

## 1.18.2

- **Deep Dive cards show every roll.** The other side's rolls (Black ICE, the Demon) were a bare total; each now
  shows its die and what was added ("11 (7 + 4)"). When Black ICE attacks or the Demon Zaps or searches, the runner's
  own defense roll is on the card as Cyberpunk RED's roll card, where it used to be thrown away.
- **A Program's damage is the runner's roll.** On a hit, the damage roll opens Cyberpunk RED's own damage prompt and
  its roll card is posted with the attack, dice and all (it was rolled silently and only the number shown).
  Ctrl-click the attack to skip both prompts. The damage still comes off the ICE's REZ by itself.

## 1.18.1

- **A Cybersuite no longer comes with a free deck by default.** By the book (Core Rules, Chapter 10)
  a Cybersuite holds a cyberdeck bought separately, so the setting **A Cybersuite comes with a
  deck** is now off unless you switch it on. A deck already handed out stays. A Cybersuite's
  built-in quickhacks still go into whatever deck it holds.

## 1.18.0

- **Deep Dive cards say what was rolled.** Every NET Action's card now leads with the roll itself:
  the ability or Program, the total, what it had to beat (the DV, or what the Black ICE or Demon
  rolled), and Success or Failure. Jacking in quietly and meeting Black ICE do the same.
- **A Cybersuite works as a deck.**
  - Its built-in quickhacks are now real Programs in the deck it holds: they take no slot, can't be
    taken out, and show on the sheet and on Neon Combat Manager's Action HUD. They go when the
    deck leaves the Cybersuite and come back when it returns.
  - A character who installs a Cybersuite and owns no cyberdeck gets a basic one (7 slots) inside
    it, running, so Programs can be slotted at once. The setting **A Cybersuite comes with a deck**
    turns that off.
  - `api.syncSuite(actor)` brings a character up to date on demand.
- **Work the security a Control Node runs from the Deep Dive.** With Neon Combat Manager 1.60.0,
  each device you hold has buttons to switch it on or off and (turrets, blades, traps) to reprogram it.

## 1.17.0

- **A Control Node shows the security it runs.** With Neon Combat Manager 1.59.0 or later, a Control Node floor that
  security devices answer to shows them on the Deep Dive's map and, when you stand on it, in a list: what each is,
  which scene it's on, and whether it's off. A runner who has only found the node sees that something is wired to
  it; taking it shows what, and each camera they hold gets a **Look through it** button. The GM's Architect always
  shows them.
- **Data shards on File floors.** In the Architect's floor table, a File floor can hold a data shard (one of Night
  City Messenger's, from the Items sidebar; **New data shard** makes one and opens it). Once a runner Eye-Dees the
  file, the floor shows the shard's name and a **Download** button puts a copy in their gear. It costs no NET
  Action and works once per dive.

## 1.16.0

- **Security feeds on the Deep Dive screen.** With Neon Combat Manager 1.58.0 or later, the cameras a netrunner holds
  (from a Control Node taken in the dive, or a pass they carry) are listed under **Security feeds**. A click looks
  through one: you are taken to the camera's scene, and leaving the feed brings you back.

## 1.15.1

- **Generating a NET Architecture failed** with "floors: index: may not be null". Cyberpunk RED's NET Architecture
  item needs every floor numbered, and the Deep Dive's generator didn't number them. It does now, so generating an
  architecture and saving a changed layout both work.

## 1.15.0

- **Give Inspiration macro.** The *Neon At Home: Macros* compendium has a GM macro, with its own
  icon, that gives 1 Inspiration to each selected token's character and posts one chat card with
  their new totals. Behind it is `home.giveInspiration(actors, n)`: with no Actors it takes the
  selected tokens' characters, and a negative number takes Inspiration back.

## 1.14.0

- **An Operating System can make its chrome Borgware.** The 2070 Maximum Humanity already took
  −4 for a piece that *counts as Borgware* (Core Rules Ch09), but only when the piece was flagged
  by hand. Now a piece counts when an Operating System or Enhancement installed in it says so
  (the Falcon OS in a Sandevistan, the Baldur OS in a Berserk, Endo-Lace Bracing, Firewall Port,
  Painducer), or when its own entry does (the Apogee): Neon Hub 1.25.0's `countsAsBorgware`
  flag, or the words *counts as Borgware* in an older copy's description, so chrome already on a
  sheet needs nothing done to it. The maximum follows as the upgrade goes in or comes out, through
  the same *Maximum Humanity (2070)* effect, and its line names the upgrade.

## 1.13.1

- **Range Table Modifications on the Weaponbench.** With Neon Hub 1.23.0, a barrel, choke, limbs
  or tube moves the weapon to its new range table when it goes in, and back when it comes out.
  The bench asks Neon Hub before attaching one, so a modification that doesn't fit the weapon,
  or a second one, is refused with the reason and nothing is brought over from the stash.

## 1.13.0

- **Weapon Rebuilds in a fight.** With Neon Combat Manager 1.17 (its Neon Arsenal), the Melee Rebuilds and the Ricochet Compensator work on every attack: **Mono-edge Blading** and the **Monoblade Rebuild** ignore armor below SP7, 11 or 13 by tier; **Propulsion Impact** pushes whoever it hits 2 m/yds (BODY under 13) or 4 m/yds, stopping at walls; the **Ricochet Compensator** makes a Power gun's ricochets −3 instead of −4. This module hands Neon Combat Manager the list (`cpr-neon-combat-manager.registerRebuilds`).
- **The Weaponbench says what a Rebuild does in a fight** under the attachment, and when one item covers every tier ("Monoblade Rebuild (Basic / Perfected / Tuned)") lets you pick the tier it is.

## 1.12.0

- **More perks work on the sheet.** Perks that add to a kind of Skill now put the bonus on each of the character's own Skills of that kind, in the roll dialog (situational, off until picked), and keep up as they learn new ones (their own Languages and Martial Arts too):
  - **Family Man**: +1 to Skills that run on COOL, EMP or WILL; **Rimbo**: COOL and EMP;
  - **Who Loves Ya, Baby**: Social Skills; **Elementary** and **Watsonian**: Education Skills (for the focus);
  - **Hidden Dragon**: Brawling and every Martial Art; **Lead Foot**: Drive Land Vehicle and Pilot Air/Sea Vehicle;
  - **Well Travelled**: the Nomad's Moto rank to Education and Local Expert; **Chrome Dome**: +2 Fabrication and Upgrade Expertise.
- **Fixed: Night Citizen's +2 Local Expert didn't reach the roll.** Cyberpunk RED keys a Local Expert's bonus by its full name ("Local Expert (Your Home)"); it now goes to every Local Expert the character has.
- **A perk's effect describes itself.** Its description on the sheet is the perk's text, then what it puts on the sheet (with which of it waits in the roll dialog), then that the rest is played at the table, and it keeps up when that changes.

## 1.11.1

- Docs: the window macros go in Neon Combat Manager's Action HUD from its **1.15.0** (it shipped
  there, not 1.13).

## 1.11.0

- **Macros compendium** (*Neon At Home: Macros*): one macro for each window (Home, Loadout,
  Cyberdeck, Vehicle Bay, Weaponbench, Maintenance, Downtime, Biomonitor, Perk Tree, Spend IP,
  Deep Dive), each opening for the selected token's character or your own, with its own neon icon.
  For the hotbar, Neon Combat Manager's Action HUD (1.15+), Neon Hub page buttons and active tiles.
- **The character sheet's header is left alone**: Neon At Home's buttons there are off by default,
  so the sheet's own (Close among them) have room. A setting brings back Home only, or all four.
- The **Spend IP** button read "That takes {need} IP…": its label and a warning had the same
  key. It says Spend IP again.

## 1.10.0

From a review of *Cyberpunk: The Unification Era*'s Core Rules against the rest of Neon At Home:

- **Salvage (2070)**: the 2070 Salvage Worth table (Everyday at DV9 up to a Luxury haul at DV24; a specific category DV13 to DV29). **Who Turns Up**: the GM rolls each site's d6 of locals from the Salvage panel (also in the Salvage Tables compendium, editable). A **crew** salvages together: each rolls their own week, and they share one Perils roll and one Who Turns Up.
- **The Hustle (2070)**: each Role's row and its pay by result (dry, low, good, great), **Gangers** hustle and Lawmen are gone. **Interesting Hustles**: a d100 alongside, and on a good enough roll a new contact, an opportunity, inside info or strings attached (two on a 01).
- **New Downtime actions**: **Train a Skill** (Chapter 15: every teacher from self-study to a Master or a crewmate, Training Progress banked toward the next level and the level when it's reached, Skills ×2, Skill Chips, Elementary's +2, NCU enrollment and terms, Push Training, topping off with IP); **Source an item** (Fixers, Medias, Rockerboys, Netrunners and Nomads, by Rank, a week each, Media and Rockerboys at double on a passed Sourcing DV); **Make art** (an Artwork item worth Humanity a month on display); **Find a Night Market** (Streetwise or Trading; what's on the shelves, rolled from the book's tables; the Fixer's Night Market rolls them too, with their pick of a category); **Bodysculpting** for Medtechs.
- **Healing (2070)**: rest at home, in a hospital bed or a cryotank (double healing, as with Enhanced Antibodies), paid by the day. **Health plans** on the Biomonitor (Cryobank to Trauma Team Executive), which cover tanks and beds, with a **Call them** button (and REO racing Trauma Team). **Therapy** at 2070's DVs and Biotechnica prices.
- **Maximum Humanity (2070)**: the free Neuroport and an FBC's free chrome don't lower it, Linear Frame Ω takes 8, and Fresh Food adds 10, as an effect Cyberpunk RED adds to its own count. The Biomonitor shows the breakdown on Humanity's maximum.
- **Repairs**: armor that's lost SP (or a shield its HP) waits for a repair back to full, at the Item Repair table with Basic Tech; vehicles get their SDP back by how bad it is (DV9 / 13 / 17); any of it, or a Destroyed item, can go to a **shop** for 2070's labor. Solos and **Gangers** count their lifestyle a tier higher for weapons and armor.
- **Iconics**: an item's Home settings can mark it Iconic. It can't be Destroyed unless its owner agrees (it's Damaged instead), and it's fabricated only from its Iconic Blueprint. They can also mark an item's one Tech Upgrade as used (a TUp on its card).
- **Maker**: an invented upgrade (a **TUp**) at its heat's DV, with its kit (Cost #2) bought or already in hand; **Hurry** (−4) or **Rush** (−8) a Maker job for a category's less time; a crewmate's **Complementary Check** gives +1 on the halfway roll.
- **Loadout**: every armor upgrade or enhancement takes one upgrade slot; the AI Armor Interface is out of the compendium.
- **Cyberdeck**: a **Narrative Quickhack** roll (Interface against the job's DV, with the area's Security or Utility Code and a watching Netrunner or Demon), and the **Vehicle ICE** in the Netrunning Gear compendium (Counterhack Protocol, as it's called now).
- **Perks**: Cartophilist is gone with Elflines Online; Elementary's focus trains +2 a week.

**Spend IP**, a window of its own (the *Spend IP* macro, Character Level Up 2.4.2, built in):

- Buy Skill levels, Role Ability Ranks and new Roles with Improvement Points, many at once, and
  refund them: the cost from the current level (20 IP × level, Difficult ×2, Role Abilities 60),
  the IP ledger, a chat card each. A new Role needs every Role at Rank 4; Combat Awareness,
  Medicine and Maker points are shared out again after a Rank changes, and Haggle follows Operator.
- A dossier: character level every 1720 IP spent with its rank insignia, IP spent, levels bought,
  highest skill, experts, specialization, Threat Level, levels by category.
- **New skills**: a Language, Science, Local Expert, Martial Art or Instrument (suggested, or your
  own), or any skill of your own, at Level 0 to spend on.
- Category jumps, folding, search; **Compare Skills** by Perception + INT.
- Settings: on or off, players' refunds, Compare Skills (players, scene, off), upgrade and refund
  sounds. Buttons in the sheet header and the Actors sidebar; `api.spendIp()` and friends.

## 1.9.0

- **Deep Dive** (*Cyberpunk: The Unification Era*, Chapter 10, Part 2), a window of its own opened from the Cyberdeck tab (and, for the GM, a **Deep Dive** button in the Actors sidebar). A netrunner jacks in to a NET Architecture with a cooling rig (an Ice Bath safe for an hour, a Netrunning Chair for 8, an Immersion Cradle indefinitely with +1 to Interface Checks), loudly or as a Ghost (one more NET Action, Cloak against the Demon watching). The architecture draws as a map that lights up as they go: the floors they've been on, the door below, and what Pathfinder has mapped, linked by glowing lines, the rest unknown. A HUD shows their NET Actions this Turn (+1 for immersion), stealth, the rig's safe time and their HP.
- **NET Actions** from the panel, each rolled through Cyberpunk RED's own deck roll: Backdoor a Password, Eye-Dee a File, take Control of a Node (it breaks stealth) and Operate it, Pathfinder, Slide away from Black ICE, Cloak, Zap, and a Virus on the bottom floor. The deck's **Programs** Rez and Derez (once a Round) and attack ICE or the Demon; Attackers switch off after use. Passwords and Black ICE bar the way down until broken, Derezzed or slid past.
- **Black ICE and Demons.** Opening Black ICE's door is a Speed Check (or Cloak against its PER when unseen); if it wins, its Effect lands at once: brain damage (Armor takes 4 off), Programs hit or Destroyed, Defenders Derezzed, STATs down for an hour, a Kraken's hold, a Wisp's slow, a Hellhound's fire, a Giant throwing them out. The GM has the ICE attack and the Demon Zap or Search from the runner's view. Burnout comes past the rig's safe time, at the start of each Turn (in combat, each of their turns starts a NET Turn). Jack Out safely, or get ejected through every Rezzed ICE they've met.
- **The Architect (GM).** Roll an architecture by the book's steps (3d6 floors, branches on a d10 of 7+, the Lobby on 1d6 and the difficulty's Body table on 3d6, a Demon if you like), saved as a Cyberpunk RED NET Architecture item (its floors filled in for the sheet and scene tiles). See every floor and who's diving it, edit floors (what's there, DV, Black ICE, labels and notes), reroll, and jack a character in. The runner carries the layout with them, so players don't need to see the item.
- **Street Drug Synthesis** (Chapter 08): *Cook street drugs* is a Downtime action for anyone with a recipe and the tools for its complexity (Metal Pot, High School or Standard Chemistry Kit, Biotechnica Mobile Lab Tower; +1 for each step down). Each dose is its own roll, INT + Science (Chemistry), with a Medtech's Medical Tech (a point of Pharmaceuticals) or a Tech's Fabrication Expertise; the time and ingredients go in a dose at a time, and a failure wastes them. A Fabrication Station halves a book drug. Doses stack onto the drug the character has.
- **The Medtech as Maker** (Chapter 04): at 4 points in a Specialty, a Medtech gets the Maker panels for its work. **Ripperdoc**: fabricate, upgrade and invent implantable cyberware with TECH + Cybertech + their points, fabricating from a blueprint of a real piece (a *Blueprint this piece* button). **Pharmaceuticals**: invent new street drugs and pharmaceuticals with TECH + Medical Tech, which makes a recipe (its complexity, ingredients a dose, Medtech-only or not). **Cryosystem**: Cryotank and Cryopump gear with TECH + Medical Tech.
- **Drug Lab (2070)** compendium: the synthesis tools and upgrades, the Mixed Drugs (Lite-Smash to Dark Mirror) as drug items, and a recipe for each mixed drug and each of the book's street drugs. A gear item's **Home** settings can make it a recipe and link the drug it makes.
- The Segotari Hexmage Cybersuite's perk reads as the book now has it.

## 1.8.0

- **Cyberdeck tab: the netrunner's quickhack suite** (*Cyberpunk: The Unification Era*, Chapter 10), laid out like the Loadout. The deck the character runs (pick another to switch), how it's connected (a Cybersuite in the Neuroport, hand-held on the Personal Link, or a cyberarm deck), the quickhack range, Interface and NET Actions, and the deck's slots as a board: Program-only, Hardware-only and either, with an Ultimate taking two. Slot quickhacks, Programs and Hardware in from the character's gear or the home stash (or drag them on), take them out, or out to the stash. A Cybersuite's built-in quickhacks show without taking slots; Ex-Disks, a worn Bodyweight Suit and cyberarm upgrades add the slots they give. Programs and Hardware swap out of combat; a Cybersuite's deck changes at a clinic (an hour of downtime, or the GM). A Cybersuites tab in the library shows every Cybersuite the character owns, which one is installed, its built-in quickhacks and perk (installing one stays a cyberware install from the sheet, Hospital, HL 7).
- **Netrunning Gear (2070)** compendium: the book's 30 Neuroport and 23 vehicle quickhacks (as Cyberpunk RED programs: Interface + 1d10 against their DV from the sheet), the quickhack and Black ICE hardware, the 2070 cyberdecks with their slot splits, the Cybersuites with their built-in quickhacks, and the Ex-Disk.

## 1.7.0

- **Perk Tree.** The Perk System of *Cyberpunk: The Unification Era* (Chapter 16) in a window of its own, laid out like Neon Hub's Headquarters, opened from a **Perks** button on the character sheet and in the Actors sidebar. Every perk (General, the eight STATs, Role, Specialty and Free City) is in a skill tree: perks that build on each other are linked rows, each card shows its cost and where it stands, and the perk's panel checks every requirement against the character and unlocks it. Unlocking plays the perk coming online (a pulse, a ring, sparks, its links surging, the points ticking down).
- **Perk Points**: 3 at creation, 1 per Role rank raised past the starting rank (not Ganger or Exec), and the GM's awards, shown as available out of everything earned, with the perks active and the specialty slots. **Perk training** is a new Downtime action (a week, 2,500eb or 5,000eb, each 6 a Perk Point, once a month).
- **Perks on the sheet.** Each perk is an Active Effect, *Perk: (name)*, switched on and off with the sheet's own toggle or from the tree. Perks that are numbers carry them: STAT boosts within their caps (a STAT the player picks for the Complex perks), Skill, attack and All Actions bonuses (situational ones in the roll dialog). A perk whose STAT, Skill or Lifestyle requirement stops being met switches off until it's met again.
- **The rules**: bought outside combat; requirements done in play wait for the GM's confirmation; creation-only perks while the GM keeps creation open; one Cyber and one Weapon specialty (drop one for a point); Perk Fiend's coin flip. The GM awards and takes back points, confirms, grants, refunds (or for good) and takes perks away.

## 1.6.6

- **Encumbrance works without Condition Lab & Triggler on Foundry v12.** Going from Encumbered to Overloaded, or back under the limit, threw an error in worlds without CLT running (Foundry v12 won't read the flags of a module that's off), so the old status stayed. Effects CLT left behind before it was switched off are fine too.
- **Neon Conditions.** With Neon Combat Manager running, Encumbered and Overloaded are Neon Conditions (the same statuses): in its Condition Lab and token HUD, and applied and removed through it. A version the GM edits in its Condition Lab keeps its own changes, with the MOVE penalty added. It comes before Condition Lab & Triggler; without either, Neon At Home's own statuses work as before.

## 1.6.5

- **Fabricate from a blueprint.** Drop a Blueprint into the Fabricate panel and it's a Fabrication project at the invention's value (its DV, time and materials; Super Luxury a month per 10,000eb), rolled with the skill it was invented with plus Fabrication Expertise. The Tech needs the blueprint on hand, and keeps it.
- **The GM links what a blueprint makes.** Write the invention up as a real item (a weapon, armor, cyberware, gear...) and drop it into the blueprint's **Home** settings, under *Blueprint* → *Fabrication makes*: fabricating from it then makes a copy of that item. The copy is kept on the blueprint, so it goes wherever the blueprint goes (sold, handed over). With nothing linked, Fabrication makes a plain gear item from the design.

## 1.6.4

- **Inventions make blueprints.** A finished Invention gives the inventor a *Blueprint: (name)* item holding the design as the player described it, its price category, and who invented it, priced at that category: it can be sold or handed over like any gear. The Invent panel has a name for the invention.
- **Maker panels keep to themselves.** Each panel's Start button only ever starts its own kind of project (a stale click carried over from another panel did nothing before it could start, say, an Invention typed in but not submitted). The Fabricate, Upgrade and Invent panels list the projects of their kind already under way with a button to carry on in Projects, and say that Start begins a new one.
- **An invention's planned value.** Invent has a *Planned value (eb)* field for the figure the GM gives when the player pitches the idea: it sets the price category, and a Super Luxury invention takes a month per 10,000eb of it (Cyberpunk RED p.149) instead of always one month. The blueprint is priced at it. Fabricating or upgrading a Super Luxury item already went by its price the same way.
- **Typed numbers read white** in the Downtime tab's fields (they were a dim grey).

## 1.6.3

- **No treating yourself.** *Treat a critical injury* offered the character themselves as the patient (first, and by default). Cyberpunk RED (p.222): nobody can do a Treatment on themselves, though anyone can Quick Fix themselves. Now the patient list starts with the other characters, and the character only appears as "yourself: Quick Fix only" when they have an injury a Quick Fix cures for good (Torn Muscle, Foreign Object, Concussion), with only those injuries to pick.

## 1.6.2

- **Downtime actions always cost the character's downtime.** The GM could take a downtime action (Rest, the Hustle, Treatment, ...) for a character who wasn't taking part in Neon Hub's downtime, and it happened for free: a day of Rest healed without a day spent. Now every action needs the character in the downtime with the time it takes left, whoever clicks it, and it's logged in Neon Hub's downtime log; the buttons are off until then. Without Neon Hub, the GM's downtime switch has to be on. Maintenance and repairs work the same way when the GM keeps them to downtime.
- **Therapy takes the patient's week too**: they need to be in the downtime with a week left, and it goes in their log (through the GM when the Medtech's player doesn't own them).
- **Type the downtime to put into a project**: days, hours and minutes next to the slider, up to the downtime left (or what the project still needs). More than that shows in red and can't be confirmed, when starting a project or putting time in.
- **Rest and the Night Market say "Spend the time"**: there's nothing to roll.
- **Stripping a big batch for parts takes downtime.** A few items are still free; past the first 5 (a stack's units count one by one, materials being split or combined don't), each item takes 30 minutes, shown in the panel before you confirm.

## 1.6.1

- **The home stash is maintained too.** *Breaking Your Stuff* has everything a character owns maintained, so the Maintenance tab now lists the home stash's gear under *In the home stash*: covered by the character's Lifestyle and Role, due on their Rent Day (and counted on the Rent Day card), and maintained, inspected, repaired or marked by the GM like the rest. Working on it is done at home: the GM's downtime settings for the stash and for maintenance both apply. The Downtime tab's workshop lists it as well. Each item is still judged on its own price, never the total.
- **Any amount of downtime into a project.** Each project under way has a slider (in half hours, or type the hours) to put in exactly as much as the player wants, alongside the quick buttons; starting a Fabrication, Upgrade or Invention can put in an amount of the player's choosing too.

## 1.6.0

- **Maker work and repairs are projects.** Fabrication, Upgrade, Invention and repairs can take weeks or a month, so they're kept on the character with a meter, and carried over between downtimes. Downtime credits go into the meter; at the halfway mark the check comes up (the corebook: on a failure, "halfway through" the Tech realizes they have to start over, pp.140, 148-149). A failure empties the meter, the materials unharmed; a pass lets the rest of the time in; a full meter makes the item, applies the upgrade, writes up the invention, or gets the repaired item working.
- **The Projects panel** in the Downtime tab shows each project's meter with its halfway mark, where it stands (building to the check, check due, passed), restarts, and buttons to put in time (to the check, all of it, an hour, a day, a week), roll a due check, or abandon it.
- **Tech Materials.** Maker work is paid for in items, not eurobucks: *Cheap* through *Super Luxury Tech Materials*, in a new compendium. Fabrication takes materials a price category below the item, an Upgrade the item's own (p.148); they're used when the project starts, and the start card says where they came from. Each materials item's description has a *Salvaged from* line for the GM's books.
- **Strip for parts** (Techs): break down several items of any worth into one tier of materials (Damaged gear worth a category less, Destroyed two, from *Breaking Your Stuff*); stacks of materials break down or combine the same way. What's past the materials' worth is lost.
- **Salvage**, from R. Talsorian's *Salvaging Night City*: a week, a Basic Tech Check against the DLC's worth DVs, the category rolled or hunted, and a haul to pick out as Destroyed items of that category or as Tech Materials. A Critical Failure rolls the Perils of Salvaging, with the damage rolled, protective gear named, and a collapse drawing a Critical Injury to the Body. **2045** uses the DLC's places and tables; **2070** has the Night City of the *Edgerunner's Handbook*: one Combat Zone (Pacifica), no Hot Zone, and the Combat Zone, the Scrapyards, the Perimeter and the Badlands each with their own categories and perils. The era follows Neon Hub's lifestyle era, or a setting. All the tables are in a new *Salvage Tables* compendium, in Neon At Home's own words; an imported, edited copy is used in their place.
- **Repairs** from the Maintenance tab and the Downtime workshop start or carry on a repair project for whoever does the work, at the corebook's DV and time (p.140); a Tech adds Field Expertise.

## 1.5.0

- **The Biomonitor has a window of its own**, with its own button on the character sheet (owners and the GM) and in the Actors sidebar, out of the home's tabs.
- **Downtime.** A character is in downtime when Neon Hub has a downtime with them taking part (or, without Neon Hub, when the GM switches it on). The home's header shows it and the time left. Players can open their home any time; the GM chooses what waits for downtime: the home stash, the Weaponbench and armor upgrades, Vehicle Bay changes, and maintenance and repairs (all by default; the GM is never held back). When downtime starts, the players taking part get a card with a **Go home** button.
- **The Downtime tab** spends Neon Hub's downtime credits on the core rulebook's downtime actions, with Cyberpunk RED's own rolls and the character's eurobucks for materials: the **Hustle** (a week, 1d6 on the Role's table, paid by Role Ability Rank), **rest**, **treating critical injuries** (the injury's skill and DV; Cybertech on cyberlimbs), **maintenance and repairs**; for Techs, **Fabricate** (drop an item in), **Upgrade** and **Invent** with the Maker table and their Expertise; for Medtechs, **pharmaceuticals** (doses straight into their gear) and **therapy** for another character (Humanity restored, or an addiction); for Medias, **rumors** and **stories**; for Fixers, a monthly **Night Market**. Role actions appear for the character's Roles.
- **Maintenance and repairs in downtime** spend the time they take: the maintenance tier's time, and for repairs the corebook's DV and time by price (p.140; a destroyed vehicle, DV17 and a week), which the Repair dialog now starts from. A Tech adds Field Expertise to maintenance, inspection and repair checks.

## 1.4.2

- **Piles clear themselves.** A pile Neon At Home drops an item into goes away once the item is picked up out of it (Item Piles' own "delete when empty" can't tell on character-type piles, which carry Cyberpunk RED's skills and built-in cyberware). The pile token shows the dropped item.
- **A lost arm or hand limits what can be held.** With a Dismembered Arm or Hand (Cyberpunk RED's, or an offline cyberarm's), equipping a two-handed weapon, or a second one-handed weapon or shield when the one hand left is full, is stopped with a pop-up, from the character sheet and the Loadout alike. With both gone, nothing can be held. The GM can equip it anyway.
- **A lost limb takes its cyberware along.** A Dismembered Arm, Hand or Leg asks the GM which side, then drops what comes off with it where the character stands, in the same pile as what the hand held: a lost arm takes its cyberarm with every option in it (or the options in a meat arm), a lost hand its cyberhand, cyberfingers and other hand options (Rippers, Scratchers, Wolvers, Big Knucks, Subdermal Grip...), a lost leg its cyberleg and feet. A glove on that hand goes too. Torn off, the cyberware arrives Destroyed and has to be repaired with Cybertech before it's any use (Cyberpunk RED p.226); picked up, a cyberarm comes back with its options installed. On a cyberlimb, the injury gets a note that Cybertech can Quick Fix or Treat it in place of First Aid, Paramedic or Surgery (p.223). Without Item Piles, the cyberware just comes out of the body or the limb. A setting turns it off.
- **EMP lasts a minute**, as Cyberpunk RED's EMP ammunition and Microwaver have it (p.345): EMP'd gear comes back online once a minute of world time has passed (the GM can still bring it back sooner).
- **Gloves aren't limbs.** Cyberpunk RED installs the Battleglove and the smart gloves as foundational cyberarms; the Biomonitor no longer draws them as chrome arms, and an EMP'd or Destroyed glove isn't a lost arm.
- **Fixed:** the 1.4.1 fix for Cyberpunk RED's `Actor.create` now only ever touches Cyberpunk RED's own Actor classes.
- **Dropping into Item Piles checks Item Piles' setup first.** Item Piles makes piles as actors of the type in its System Specific settings ("Actor class type"). When that's blank (it can be, in worlds where Item Piles' Cyberpunk RED defaults were never applied) or isn't a Cyberpunk RED actor type, Item Piles fails with "Unsupported Entity type for create()" and "pileActor is undefined". The same goes for a blank "Item quantity attribute": Item Piles then counts everything in a pile as 0, so a dropped item couldn't be picked up again. In either case Neon At Home doesn't hand the item to Item Piles: the GM is told which setting to fix (reset Item Piles' System Specific settings to Cyberpunk RED's defaults), and the item is simply no longer carried.

## 1.4.1

- **Fixed: dropping into an Item Piles pile failed** ("pileActor is undefined") the first time Item Piles had to make its Default Item Pile actor. Cyberpunk RED's `Actor.create` doesn't hand back the actor it made for container actors (which Item Piles uses for piles), nor for mooks, demons or Black ICE; Neon At Home now makes it return the new actor, which also helps other modules that create those actors. Each failed attempt left an unconfigured "Default Item Pile" container actor in the Actors list: those can be deleted.
- **Fixed: no maintenance card on Rent Day.** The card relied on the GM's first check after loading the world to note where the calendar stood, and only counted characters with a player owner, so it could miss a Rent Day. Now every client notes each Neon Hub calendar's rent month as the world loads, and when a calendar passes Rent Day the GM posts one card for that calendar to the same players Neon Hub's own Rent Day card goes to (that calendar's players, or everyone), listing which player characters have gear to maintain, or that nothing is due. The GM's NPCs are never listed, and a calendar with no player characters on it posts nothing, so Rent Day doesn't flood the GM's chat.

## 1.4.0

- **Maintenance tab (Breaking Your Stuff).** A new tab built on R. Talsorian's *Breaking Your Stuff* DLC:
  - **Lifestyle maintenance.** Gear the character's Lifestyle covers (by its value, with drones and vehicles on their own scale) is maintained automatically. The Lifestyle comes from their active Neon Hub lifestyle package, in either era (2045 packages and their "+" versions, 2070 PrePaks), else the character sheet; the GM can set it by hand. Techs, Solos, Lawmen, Netrunners, Medias and Rockerboys count it a level higher for their trade's gear.
  - **Maintenance Checks** for everything else, once a month: the right Tech skill against DV13 to DV21, rolled with Cyberpunk RED's own skill roll, by the owner or anyone they pick. Success maintains it, clears Damage and ends a malfunction. Wear pips show months without maintenance.
  - **Maintenance months follow Neon Hub's Rent Day.** Each character's month is their Neon Hub calendar's rent month, like their Lifestyle bill: when the calendar passes Rent Day, their gear falls due and a card tells the players and GM who has what to maintain. The tab shows the rent month and days to Rent Day, and the GM can jump the calendar to it. Without calendars it follows Neon Hub's month counter; without Neon Hub (or by choice) the GM starts each month, or week.
  - **Damaged, Destroyed and Destroyed Beyond Repair** gear. Damaged gear works but can malfunction, and the GM can keep it quiet until a DV13 inspection finds it. Destroyed gear doesn't work: its effects switch off, its rolls are stopped, and Destroyed armor comes off and can't be worn until it's repaired. **Break gear** damages several pieces at once for one of the DLC's causes, picking the gear that cause affects. The bench shows what gear sells for in its condition.
  - **Malfunctions** from the DLC's eleven 1d6 tables (summarized in Neon At Home's own words, with the DLC's page): rolled by the GM, or automatically on a natural 1 with a Damaged item (an attack, a cyberdeck action). They last their time by world time, a Tech's Field Expertise can jury-rig them, and the card's button can drop the weapon, empty the magazine, mark it Destroyed and so on. A **Malfunction Tables** compendium has them all: import a table and edit it, and your copy is rolled.
- **Lost hands drop what they hold.** A Dismembered Arm or Hand (Cyberpunk RED's, or an offline cyberarm's) drops what that hand held: two-handed weapons always, everything if both arms are gone, and the GM picks for one-handed ones. With **Item Piles**, it lands in a pile beside the token with its attachments, which go back on when it's picked up.
- **Cyberware monitor in the Biomonitor.** A Vitals / Cyberware switch at the top of the tab. The cyberware view shows every piece installed in the body by type, in the character sheet's order (neuralware, cybereyes, cyberaudio, cyberarms, cyberlegs, internal, external, fashionware, borgware): each foundational piece or built-in container with its option slots as sockets (used and total, with slot upgrades), and what's installed in it, nested. A scan marks each piece on the body and draws cyberlimbs in chrome on their side (meat limbs stay flesh).
- **Cyberware conditions, as in Breaking Your Stuff.** The GM can mark any piece working, Damaged, Destroyed or Destroyed Beyond Repair, and knock it out with EMP (players see it, but can't change it). The scan and list show each in its colour, and the player and GM are told in chat. The Cyberware switch shows how many pieces are offline.
- **Offline cyberware doesn't work.** EMP'd or Destroyed cyberware, and everything installed in it, has its bonuses switched off and its weapons can't be rolled from the character sheet.
- **An offline cyberarm or cyberleg is a lost limb.** The character gets Cyberpunk RED's Dismembered Arm or Dismembered Leg critical injury, with its effects (e.g. -6 MOVE), named for the cause ("Dismembered Leg (Destroyed Cyberleg)") and shown on that side of the trauma map. It's removed by itself when the limb works again or is uninstalled, and doesn't raise the Death Save penalty. Meat limbs aren't affected.
- **Fixed: saving an item's Neon At Home settings could clear settings the form doesn't show**, such as a vehicle's cargo capacity.

## 1.3.1

- **Fixed: the character sheet wouldn't open** ("can't access property \"changes\"") after Encumbered or Overloaded was applied through Condition Lab & Triggler, or placed from the token HUD. Cyberpunk RED's sheet needs its own bookkeeping on every effect change, and the MOVE penalty added to those effects didn't have it. Every effect carrying the penalty now does, however it's made, and effects already broken in your world are repaired when the GM loads it.

## 1.3.0

- **Subdermal Pockets give carry slots.** Each Subdermal Pocket installed as cyberware adds 2 bonus slots that take gear/utility or a one-handed weapon, shown in the Loadout like a Gear bag (two pockets: two bars, numbered). It's found by name, so the core item works as is; an uninstalled pocket gives nothing.
- Only the Subdermal Pocket does this; no other cyberware gives carry slots. The GM can change a pocket's slots in its item settings.
- **The "No room to carry it" pop-up explains bonus slots that didn't help.** When a bonus pool still has room but only takes other things (a Gear bag offered a pistol, a holster offered a rifle), the pop-up now says so, e.g. "Gear bag has 2 free, but only for Gear / utility."

## 1.2.2

- **Fixed: cyberware installed in the body took carry slots and weight.** Cyberpunk RED lists cyberware installed in the body on the character itself rather than inside another item, and the Loadout didn't look there, so each piece counted as a hidden 1-slot, 0.5-unit item. It also filled gear-only bonus slots like the Gear bag. Installed cyberware is now free, and any weight-limit bonus it gives applies.
- The carry summary names the bonus slots that only take certain things, e.g. "+2 Gear bag (Gear / utility only)".

## 1.2.1

- **Carry bar colours always show.** Used slots are filled in their kind's colour (set on the bar itself, so no other stylesheet can grey them out), brighter, against a darker empty track.
- **Encumbered and Overloaded icons are full size on tokens.** They're now 512×512 like Cyberpunk RED's own status icons, filling the frame; before, without a set size, they drew small. If you made Condition Lab conditions with these icons, they pick up the new ones automatically.

## 1.2.0

- **Carry slots are a hard limit.** Carrying or equipping something that would go past a character's carry slots is stopped with a pop-up saying what doesn't fit and why, in the Loadout and with the Cyberpunk RED sheet's equip toggle. The GM's pop-up can carry it anyway. Things arriving on a character (bought, looted, dropped on the sheet) aren't refused, so nothing paid for is lost; the pop-up says they're over. Fitting an upgrade or attachment from the stash isn't stopped by full slots, since it costs nothing once installed. The setting still offers warn or off.
- **Encumbrance.** Over the weight limit MOVE is halved (rounded down, at least 1); over double the limit MOVE is 1 and the GM may call for checks. It's applied after other effects, the player and GM are told in chat when it changes, the Loadout shows it under the weight bar, and the GM can turn it off in the Weight rules.
- **Encumbered and Overloaded status effects**, with their own icons, shown on the token and in the token HUD (placing one by hand applies the MOVE penalty too, and the automatic check leaves it alone).
- **Condition Lab & Triggler.** If Condition Lab has conditions named Encumbered and Overloaded (names set in the module settings), Neon At Home applies and removes them through CLT, so their macros, chat and Triggler triggers run, and adds the MOVE penalty to them.
- **Lifestyle items are left out of the Loadout.** Neon Hub's lifestyle items (Kibble, apartments, memberships, transit...) are monthly expenses, not things you carry: they no longer take carry slots, weigh nothing, and don't appear on you, on the shelf or in storage, even when equipped.
- **Clearer carry bar.** One bar with a tick per slot, filled in colour by kind (weapons, ammo, gear...), with a key of how many slots each kind uses, how many are free, and how many over (with a mark where the slots end). Bonus slots (holster, ammo bag) get the same smaller bar.

## 1.1.0

- **Trauma map on the Biomonitor.** Each critical injury is marked where it is on the body: eyes, ears, jaw, throat, skull and brain, lungs, ribs, spine, arms, hands and legs. Homebrew injuries with similar names land in the right place; anything else goes to the head or torso. Markers pulse, and grow and redden as injuries stack at one spot (with a ×2, ×3 count). Hover one for the injuries there and their quick fix; click it to open the injury.
- **Lost limbs show.** A dismembered arm, hand or leg is blacked out and cut on the figure; a lost eye or ear is marked with an ✕.
- **Left and right.** Injuries to paired parts spread across both sides; the arrows button in the injury list moves one to the other side.
- **Trauma level** (Stable, Injured, Critical, Failing) from how many injuries there are and how many raise the Death Save. Critical and Failing redden the scan and make the figure flicker. Head and body light up more strongly as their injuries stack.
- **Opening the window:** a second click while the window is still opening no longer starts it again, and if opening fails it says so (with the details in the console).

## 1.0.2

- **Fixed: Add Syndrome didn't open its window** on Foundry v12 (it read the dialog the v13 way).
- **The window can't get stuck "busy" any more.** After a change (like raising Catharsis) the window always comes back, it no longer redraws twice for one change, and a tab that fails says so instead of going blank (with the details in the console).
- **New body figure** for the Loadout and the Biomonitor: one clean outline with the neck joined to the shoulders, and no doubled upper body on the Biomonitor scan.
- **Loadout:** the figure has its own column, with the head, body, shield and hands slots stacked beside it on leader lines instead of covering it.

## 1.0.1

- **Fixed: the Home window didn't open** from the Token Controls button, the character sheet or the Actors sidebar. The window kept its tab state in a property Foundry's application class already reserves, which stopped it from being created.

## 1.0.0

First release: a home suite for each Cyberpunk RED character, opened from the character sheet.

- **Loadout.** Carry slots by worn armor class from the Armor & Carrying 2.0 homebrew (10 to 42), slot costs by kind (heavy weapons 4, two-handed 3, one-handed 2, ammo and gear 1), bonus slots from carry gear and armor upgrades, and a weight limit modelled on MMuton's Weight System. Equip, carry or store items; a home stash (a Cyberpunk RED container actor) and vehicle cargo as storage, with drag and drop. The GM chooses to show, warn or block going over.
- **Armor upgrades.** The spreadsheet's upgrades in a compendium, limited by armor class and location, installed into the upgrade slots each class gives. Worn upgrades keep an *armor fit* effect on the character (penalty relief, Plate Padding, War Paint, AI Armor Interface).
- **Carry gear.** Shoulder Holster, Weapon Sling, Carryall Bag, Trench Coat and Armored Trench Coat.
- **Vehicle Bay.** Bays from the parking of the character's Neon Hub home or household (or set by the GM); vehicle actors and vehicle items parked in them or on the street; the ride in use; HP, SP, speed, crew seats, mounted weapons, upgrades and cargo from MMuton's Vehicle Actor Sheet.
- **Biomonitor.** HP and wounds, armor, critical injuries, Humanity and EMP, and the Syndromes & Inspiration homebrew: Empathy tiers, the thirteen Syndromes and their Stressors (plus the GM's own and custom ones), dormant Syndromes and scars, Catharsis (gained on falling a tier, taking Humanity Loss first), Antipathy, In The System, a complete break, Inspiration and Intensive Therapy.
- **Weaponbench.** A weapon's attachment slots, its numbers with and without attachments, what each attachment does, attaching from the character or the stash, detaching (except fixed ones), and custom attachments.
- **Settings.** Carry & Weight Rules (every number from the spreadsheet, editable, with a reset), item settings for the GM on every item sheet, and an API for macros and new sub-features.
