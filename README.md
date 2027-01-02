# Neon At Home: Loadout, Cyberdeck, Deep Dive, Vehicle Bay, Weaponbench, Maintenance, Downtime, Biomonitor, Perk Tree, Spend IP & Patchwork for Cyberpunk RED

A home suite for each character in **Cyberpunk RED - CORE** on Foundry VTT: one window, opened
from the character sheet, with a tab for each part of their home, and the **Biomonitor** in a
window of its own. Players reach their home whenever they like; what's done at home (the stash,
the workbench, the garage, maintenance) can wait for **downtime**.

- **Loadout.** What the character wears and carries, against the carry slots their armor gives
  them (the *Armor & Carrying 2.0* homebrew), plus a weight limit. Equip, carry or store things,
  move them to and from a **home stash**, and fit **armor enhancements**.
- **Cyberdeck.** The netrunner's quickhack suite (*Cyberpunk: The Unification Era*, Chapter 10):
  the deck they run and how it connects, its Program-only, Hardware-only and either slots, and
  swapping quickhacks, Programs and Hardware in and out, with a **Netrunning Gear (2070)**
  compendium of the book's quickhacks, hardware, decks and Cybersuites.
- **Deep Dive** (its own window). A netrunner under in a NET Architecture (Chapter 10, Part 2):
  the map lighting up floor by floor, NET Actions, the deck's Programs, Black ICE and Demons,
  stealth and Burnout; and for the GM, an Architect that rolls architectures by the book.
- **Vehicle Bay.** Their vehicles parked in the home's bays: HP, SP, speed, crew seats, mounted
  weapons, upgrades and cargo. Bays come from the home's parking in Neon Hub.
- **Biomonitor** (its own window). HP and wounds, armor, critical injuries, the cyberware
  monitor, Humanity and Empathy, and the *Syndromes & Inspiration* homebrew: Empathy tiers,
  Syndromes and their Stressors, Catharsis, Antipathy, In The System and Inspiration.
- **Weaponbench.** A weapon's attachment slots, what each attachment does to it, and attaching
  and detaching them, including custom attachments.
- **Maintenance.** R. Talsorian's *Breaking Your Stuff* DLC: what the character's Lifestyle
  maintains, monthly maintenance Checks for the rest, Damaged, Destroyed and Destroyed Beyond
  Repair gear, inspections, repairs, jury rigs, and malfunctions from the DLC's tables (on a GM's
  call or a natural 1 with poorly maintained gear).
- **Downtime.** Spend downtime (Neon Hub's downtime credits) on the core rulebook's downtime
  actions: the Hustle, rest, treating injuries, maintenance and repairs, and each Role's work
  (fabricating, upgrading and inventing, pharmaceuticals and therapy, rumors and stories, Night
  Markets). Salvaging from R. Talsorian's *Salvaging Night City* DLC, in 2045 or a 2070 version.
  Maker work is paid for in **Tech Materials** items, salvaged, stripped from gear, or sourced.
  **Cooking Your Own**, **the Medtech as Maker** and the **Netrunner's building** from
  *Cyberpunk: The Unification Era*.
- **Perk Tree** (its own window). The Perk System of *Cyberpunk: The Unification Era* (Chapter 17):
  every perk in a skill tree, Perk Points, and each perk the character has as an effect on their
  sheet that switches on and off.
- **Patchwork** (its own window, apart from the home suite). The city's social feed: characters
  make accounts and post Patches with pictures, push one for traction, subscribe to the GM's
  Screamsheet feeds, read the city's news and add friends.

| Requirement | Version |
| --- | --- |
| Foundry VTT | v13 (1.32.0 is the last release for v12) |
| Cyberpunk RED - CORE | 0.93 (checked against 0.93.3) |
| [Neon Hub](https://github.com/choccoops/neonredlanding) | optional: vehicle bays from the character's home or household |
| Neon Vehicles | optional: crew seats, mounted weapons and upgrades on vehicle actors. Its sheet shows a vehicle's cargo weight by Neon At Home's rules. Vehicles made with the older [MMuton's CPR Vehicle Actor Sheet](https://github.com/MMuton/MMutons-Cyberpunk-Vehicle-Actor-Sheet) show in the Vehicle Bay too, with either module on or off |
| [MMuton's CPR Weight System](https://github.com/MMuton/MMutons-Cyberpunk-Red-Weight-System) | optional: item weights set there are used here |
| [Item Piles](https://foundryvtt.com/packages/item-piles) | optional (3.2.33+): what a lost hand (or a malfunction) drops lands in a pile beside the token, and trades and gifts follow Cyberpunk RED ([more](#item-piles-and-trading)) |
| [Night City Messenger](https://github.com/christinophrappuccino/night-city-messenger) | optional (2.6.0+): Patchwork's stories arrive in a character's Agent, and friends swap contact cards |

![The Loadout tab](docs/loadout.jpg)

It shares Neon Hub's look: black chrome, notched corners, `//` labels and the Tektur typeface.

## Install

In Foundry's **Install Module** window, paste this manifest URL:

```
https://github.com/choccoops/neonathome/releases/latest/download/module.json
```

Enable **Neon At Home** in your world. Updates come through Foundry's module updater.

## Opening it

- **Macros**: the **Neon At Home: Macros** compendium has one for each window: Home, Loadout,
  Cyberdeck, Vehicle Bay, Weaponbench, Maintenance, Downtime, Biomonitor, Perk Tree, Spend IP,
  Deep Dive and Patchwork. Each opens for the selected token's character (or your own). Put them on the
  hotbar, drop them on **Neon Combat Manager's Action HUD** (1.15+, its Macros group), or run
  them from a Neon Hub page button or an active tile. Players run the copies they drag to their
  own hotbar; for copies the GM imports, give players Limited ownership. One more is the GM's:
  **Give Inspiration** gives 1 Inspiration to each selected token's character and says so in chat.
- The **Home**, **Biomonitor**, **Perks**, **Spend IP** and **Patchwork** buttons at the top of the
  Actors sidebar (Spend IP opens on the selected token's character, if it's yours).
- The house button in the Token Controls toolbar, and the seedling beside it for Patchwork.
- **Go home** on the chat card players get when downtime starts.
- In the menu at the top of a character sheet (the three dots), if the GM turns them on
  (**Character sheet buttons**: Home only, or all four). They're off by default.
- From a script: `game.modules.get("cpr-neon-at-home").api.open()` (or `.biomonitor()`,
  `.perkTree()`, `.spendIp()`).

Players see their own characters; the GM can pick anyone from the list in the header.

## Loadout

The middle column is everything on the character: the **carry slots** they're using, shown as a
bar with a tick per slot, filled by kind with a key of what uses them and what's free, any bonus slots (holster, ammo bag), the **weight** bar, and each item with
its slot cost, weight and an owned / carried / equipped switch. Items the sheet marks *owned* are
not on the character (that's what *owned* means in Cyberpunk RED) and sit on their own shelf,
uncounted, until they're carried or stored.

On the right is **home storage**: the character's stash, or a vehicle's cargo. **Set up a home
stash** makes a Cyberpunk RED container actor (in a *Home Stashes* folder, owned by the
character's players). Drag items between columns, or use the buttons: store, take, take and
equip. Stacks ask how many. Weapons go with their attachments and loaded ammo the way Cyberpunk
RED moves items between sheets. When a player doesn't own the stash or a vehicle, the GM's client
does the move for them (a GM has to be online). The GM can drop any container actor on the
storage column to use it as that character's stash.

On the left, the character's **armor, shield, weapons in hand and worn gear**. Click a piece of
armor to see its **upgrade slots** and fit upgrades from the character or the stash.

### Carry slots (Armor & Carrying 2.0)

The armor worn on the body sets the carry slots:

| Armor | Carry slots | Upgrade slots |
| --- | --- | --- |
| Unarmored | 10 | — |
| Light Armorjack (and a Mimic Clothing Kit, which becomes it) | 15 | 4 |
| Medium Armorjack | 21 | 5 |
| Heavy Armorjack | 25 | 6 |
| Flak | 30 | 8 |
| Metal Gear | 42 | 10 |
| Shield | — | 4 |

What things cost:

| Kind | Slots |
| --- | --- |
| Heavy weapons, machine guns (Heavy Weapons skill, grenade and rocket launchers) | 4 |
| Two-handed weapons | 3 |
| One-handed weapons | 2 |
| Ammo, utility gear | 1 |
| Spare armor carried, not worn | 3 |

Worn armor and clothing, installed cyberware, attachments and Neon Hub lifestyle items (rent,
packages, memberships) cost nothing; lifestyle items are left out of the Loadout altogether. Armor is classed by
name (*Light Armorjack*, *Flak*, *Metalgear*...), else by its SP; the GM can set the class, the
slot kind or the slot cost on any item (see *Item settings* below).

The **Neon At Home: Carry Gear** compendium has the External Gear sheet's items: the
**Shoulder Holster** (4 slots for pistols and 2 for pistol ammo, no armor), **Carryall Bag** (+10 slots),
and the **Trench Coat** and **Armored Trench Coat**. Only one holster counts at a time. Neon Hub's
**Magnetic Back Holster** took the Weapon Sling's place: worn, it carries one two-handed weapon for nothing.
A worn coat hides one weapon that isn't concealable for no slots. The **Armored Trench Coat** is
body armor (SP11, no penalty, 500eb); with an **Armored Trench Coat Upgrade** on the character it
hides two. Neon Hub's coats of those names count the same.

Each **Subdermal Pocket** installed as cyberware adds 2 bonus slots for gear or a one-handed
weapon, shown like a Gear bag; two pockets give two. No other cyberware gives slots. The GM can
change a pocket's slots in its item settings.

**Carry slots are a hard limit.** Carrying or equipping something that would go past them, in the
Loadout or with the character sheet's equip toggle, is stopped with a pop-up saying what doesn't
fit; the GM's pop-up has *Carry it anyway*. Things arriving on the character (bought, looted,
dropped on the sheet) are never refused, so nothing paid for is lost: the pop-up just says they're
over. Storing things or marking them owned is always allowed. The GM can relax the limit to a
warning, or switch it off, in the module settings.

### Armor enhancements

The **Neon At Home: Armor Enhancements** compendium has every upgrade from the spreadsheet, each
limited to the armor classes that list it and to the body, head or shield. In 2070 (*Cyberpunk:
The Unification Era*, Chapter 12) an armor upgrade takes its own number of upgrade slots: most **1**, the big ones **2** or **3**,
War Paint and a Frame Mount none (Corgo's enhancements and kits take 1 each). A shield has 4 slots,
and the AI Armor Interface is gone with the AIs. The
ACPA versions take a Cyberware option slot instead. Fitting one sets the armor's upgrade slots from
its class, then installs it through Cyberpunk RED.

While the armor is worn, Neon At Home keeps an effect on the character, *Neon At Home: armor
fit*, for what the upgrades do: Plate Padding gives +2 Stealth, and War Paint on both head and body +2
Wardrobe & Style (an Improved Flexibility or Reflexes still in a world keeps cancelling its armor
penalty; Corgo's Combat Weave and Ultralight Rebuild replaced them in the compendium). The rest (Enviro-Shielding,
Fireproof Padding, the Neuro-port, Rocket Boosters...) are listed on the Loadout for the table.
The GM can turn the effect off.

### Weight

Modelled on MMuton's Weight System: a limit of **BODY × 3** (or a fixed number), equipped weapons
and armor weigh a third, worn clothes and installed cyberware nothing, attachments add to the
weapon they're on, and cyberware (or worn gear) set to *add to weight limit* raises it. Each item
can have its own weight; otherwise Neon At Home uses MMuton's weight if that module set one, then
a default for the item's type. All of it is in **Carry & Weight Rules** in the module settings.

**Encumbrance.** Over the weight limit, MOVE is **halved** (rounded down, at least 1); over double
the limit, MOVE is **1** and the GM may call for checks depending on the situation. It's a status
effect, **Encumbered** or **Overloaded**, shown on the token, that comes and goes with the load and
is applied after other effects such as cyberlegs, so walking and running speed follow it. The
player and the GM are told in chat when it starts, worsens or ends. The GM can turn it off in the
Weight rules, and choose whether going over weight is only shown, warned about, or blocked for
players.

Both statuses are also in the token HUD, so the GM can place one by hand (it carries the MOVE
penalty too); a status placed by hand is left alone by the automatic check.

**Neon Conditions.** With Neon Combat Manager running, Encumbered and Overloaded are Neon
Conditions too (the same statuses, in its Condition Lab and token HUD), and Neon At Home applies
and removes them through it. The GM can change them in its Condition Lab: the MOVE penalty is
added to whatever the condition does. Neon Conditions comes before Condition Lab & Triggler.

**Condition Lab & Triggler.** In Condition Lab, add conditions named **Encumbered** and
**Overloaded** (the names are module settings; the icons are `modules/cpr-neon-at-home/assets/
encumbered.svg` and `overloaded.svg`). Neon At Home then applies and removes those conditions
through CLT instead of its own statuses, so their macros, chat output and Triggler triggers run,
and it adds the MOVE penalty to whatever the condition already does. Without CLT, or without
those conditions, it uses its own statuses. If CLT is set to remove Foundry's default status
effects, the two statuses won't be in the token HUD, but they still show on the token.

## Cyberdeck

The netrunner's quickhack suite, from *Cyberpunk: The Unification Era* (Core Rules, Chapter 10;
Item Compendium, Netrunning Gear), laid out like the Loadout: the deck on the left, what can go in
it on the right.

- **The strip.** The deck the character runs (Cyberpunk RED's equipped cyberdeck: pick another to
  switch, a Meat Action), how it's connected, the quickhack range that gives, their Interface and
  NET Actions a Turn (2 / 3 / 4 / 5; +1 with a Raven Microcyb Hummingbird), and the slots used.
- **Connected by.** A **Cybersuite** in the Neuroport (20m to architectures, 50m to Neuroports and
  vehicles; its built-in quickhacks take no slots and can't be removed; Ex-Disks add Hardware-only
  slots), **hand-held** on the Personal Link (6m, 8m with a Range Upgrade), or a **cyberarm** deck
  (+1 slot, more with Integrated Cyberdeck Upgrades and Bodyweight Coatings). A worn Bodyweight
  Suit adds a Hardware-only slot to any of them; each Orbital Air Sigbooster adds 10m.
- **The slots.** The 2070 decks split their slots: Program-only, Hardware-only, or either (the
  generic Poor / Standard / Excellent decks: 5 / 7 / 9 either). Quickhacks and Programs fill
  Program-only slots first, Hardware fills Hardware-only slots first, both spill into the either
  slots; an Ultimate takes two. A deck without the split counts all its slots as either.
- **Swapping.** Slot something in from the library (or drag it onto the deck), take it out, or take
  it out to the home stash; stash gear shows in the library when the stash is reachable. Programs
  and Hardware swap out of combat (a minute each). Putting a deck in or out of a Cybersuite is a
  Clinic job: an hour of the player's downtime, or the GM.
- **Cybersuites** have their own library tab: every one the character owns, which is installed,
  its built-in quickhacks and perk. They're neuralware (Hospital, HL 7), installed or swapped from
  the character sheet like any cyberware.
- **Quickhacks** show their DV, Cooldown, Quiet (◆) and what they need. In the compendium they're
  Cyberpunk RED programs (attackers with ATK 0), so the sheet's own program roll is Interface +
  1d10 against their DV, with damage for the ones that deal it.

## Vehicle Bay

![The Vehicle Bay tab](docs/vehicle-bay.jpg)

The garage shows one bay per parking space at the character's home: the parking of their active
Neon Hub housing item, or of the Neon Hub household they live in. The GM can set the number on
the character (the field at the top right), and set a default for characters without a home.

Add vehicles by dropping vehicle actors from the sidebar onto a bay or the street, or with the
**Add vehicle** list. Cyberpunk RED vehicle items on the character show up by themselves. Drag
vehicles between bays (swapping), out to the street, or back. **Ride** marks the one the
character is using.

A vehicle actor made with **Neon Vehicles** (or the older vehicle sheet module) shows its HP, SP, MOVE, its
seats with who's in them and what weapons they control, bulletproof glass, mounted upgrades and critical
injuries; **Open** opens its sheet. A vehicle a player has only while they drive it isn't theirs to add. Vehicle
actors also appear as storage in the Loadout (one the player doesn't own: only when the GM put it in the garage), with a cargo weight limit (a vehicle's own
`flags.cpr-neon-at-home.cargo`, else MMuton's per-vehicle capacity, else the rules' default). From a script,
`game.modules.get("cpr-neon-at-home").api.weight(actor)` gives `{ current, max, status }` for a vehicle's cargo or
what a character carries, or null with the weight rules off; Neon Vehicles' sheet uses it.

## Biomonitor

The Biomonitor has a window of its own (it isn't part of the home, and downtime doesn't hold it
back): the **Biomonitor** button on the character sheet or in the Actors sidebar.

The left side is the body: a heartbeat that speeds up as wounds get worse, the HP bar with the
Seriously Wounded mark, armor SP, and a **trauma map**. Each critical injury is marked where it
is on the figure (eyes, ears, jaw, throat, skull, lungs, ribs, spine, arms, hands, legs); markers
grow and redden as injuries stack at one spot, lost limbs are blacked out, and lost eyes and ears
are crossed out. Paired parts take a side, which the injury list can flip. The trauma level
(Stable, Injured, Critical, Failing) comes from how many injuries there are and how many raise
the Death Save, and the scan reddens and flickers as it climbs. Each injury lists its quick fix
and treatment.

The right side is the mind: Humanity against its maximum (with 30, 20 and 10 marked), EMP, and
the **Syndromes & Inspiration** homebrew (the GM can turn it off):

| Tier | Humanity | Picks | Stays at 30+ | Antipathy | Catharsis |
| --- | --- | --- | --- | --- | --- |
| Functional | 30+ | — | — | — | — |
| Borderline dissociative (EMP 2) | 20–29 | 1 Mild | — | — | +8 |
| Borderline cyberpsychosis (EMP 1) | 10–19 | Upgrade the Mild or add a Mild, and add a Severe | 1 Mild | yes | +10 |
| Cyberpsychosis (EMP 0) | 1–9 | Upgrade or add a Severe, and add an Extreme | 1 Severe | yes | +12 |
| Extreme | 0 or less | Every Syndrome at its worst | 1 Extreme | yes | — |

- **Syndromes** are picked from the homebrew's thirteen (with their variants, like Paralogic
  Confabulation's NET Warrior or The Knight), from the GM's own list, or written up as custom.
  Each shows its Stressors. A Syndrome belongs to the tier it was picked at: it goes **dormant**
  when the character climbs above it and comes back if they fall again. The Biomonitor says when
  the current tier still needs picks, and once the character is functional again, which one stays
  as a **scar**.
- **Catharsis** is gained each time Humanity falls into a deeper tier, and (if the GM keeps that
  setting on) takes Humanity Loss before true Humanity does, with a note in the Humanity ledger.
  The GM is told in chat.
- **Antipathy**, **In The System** and a **complete break** are shown as badges.
- **Inspiration** is awarded by the GM and spent by the player on a reroll, a loot box roll or
  2 LUCK back (announced in chat).
- GM tools: In The System, a complete break regardless of Humanity, and **Intensive Therapy**
  (removes the lingering Syndromes and resets the scars).

### Cyberware monitor

The **Cyberware** switch at the top of the Biomonitor shows what's installed in the body, by type
and in the character sheet's order: each foundational piece (Neural Link, Cybereye, Cyberarm,
Cyberleg, Cyberaudio Suite, borgware mounts) and built-in container (Internal, External,
Fashionware) with its option slots as sockets (used and total, counting slot upgrades), and the
cyberware installed in it, nested. The scan marks each piece on the body and draws cyberlimbs in
chrome.

The GM sets each piece's condition from *Breaking Your Stuff*: **working**, **Damaged**,
**Destroyed** or **Destroyed Beyond Repair**, and can knock it out with **EMP** (players see it but
can't change it; Damaged can be kept from them). Damaged cyberware still works but can malfunction.
Destroyed or EMP'd cyberware is non-functional, and takes everything installed in it offline too:

- it shows orange (Damaged), flickers yellow (EMP), red (Destroyed) or dead grey (Beyond Repair)
  on the scan and in the list; EMP wears off after a minute of game time (Cyberpunk RED p.345), or
  when the GM brings it back;
- its bonuses (Active Effects) switch off until it works again;
- its weapons can't be rolled from the character sheet (a warning says why);
- an offline **cyberarm or cyberleg** counts as a lost limb: the character gets Cyberpunk RED's
  **Dismembered Arm** or **Dismembered Leg** critical injury (from the core compendium, with its
  effects, e.g. -6 MOVE for a leg), named for the cause, e.g. "Dismembered Arm (Destroyed
  Cyberarm)", and on the right side of the trauma map. It goes away by itself when the limb works
  again or is uninstalled. It doesn't raise the Death Save penalty, since nothing was actually cut
  off. Meat limbs aren't affected. A lost arm also drops what its hand was holding (see
  [Maintenance](#maintenance)).

The player and GM are told in chat. Maintaining, inspecting and repairing it is done from the
Maintenance tab.

## Weaponbench

Pick a weapon from the rack. The bench shows its attachment slots as sockets, its numbers before
and after attachments (attack, damage, ROF, magazine, slots, worked out as Cyberpunk RED does),
and what each attachment does: its modifiers, an underbarrel weapon, its Active Effects and any
custom lines. The drawer lists the attachments that fit, from the character and their stash
(those are brought over when attached). Drag them onto the bench, or drag one off. Attachments
marked **fixed** stay on.

**Rebuilds in a fight.** A Rebuild that does something on every attack shows it under the
attachment: Mono-edge Blading and the Monoblade Rebuild (armor below SP7, 11 or 13 is ignored),
Propulsion Impact (the target is pushed 2 or 4 m/yds) and the Ricochet Compensator (+1 to
ricochets). When one item covers every tier, pick its tier there. Neon Combat Manager (1.17+)
applies them: this module hands it the list in its `registerRebuilds` hook.

**Range Table Modifications.** Neon Hub's barrels, chokes, limbs and tubes (Neon Hub 1.23+) move
the weapon to another range table when they go in, and back when they come out. The bench asks
Neon Hub first, so one that doesn't fit the weapon, or a second one, is refused with the reason
before anything is brought over from the stash.

**Custom attachment** makes a new attachment item: name, slots, modifiers (added or set), and
free-text benefits. Players can make their own if the GM allows it.

## Maintenance

Rules from R. Talsorian's free **Breaking Your Stuff** DLC (v1.1), which you'll want to read. The
tab lists everything the character owns that needs looking after, grouped by kind, with each
weapon's attachments, each armor's upgrades and each cyberlimb's options as their own entries
(they're maintained separately).

**Each item on its own.** What a character's gear is worth in total doesn't matter: each item is
checked against its own price, so a pile of cheap gear never needs a better Lifestyle. **The home
stash** counts too ("anything you own"): its gear is listed under *In the home stash*, covered by
the character's Lifestyle and Role and due on their Rent Day, and worked on at home (the GM's
downtime settings for the stash and for maintenance both apply).

**Lifestyle.** Gear is maintained as part of your Lifestyle when the Lifestyle is good enough for
its value: Kibble covers gear under 500eb, Generic Prepak under 1,000eb, Good Prepak under
5,000eb, Fresh Food everything (drones and vehicles: 20,000 / 50,000 / 100,000eb). The Lifestyle is
read from the character's active **Neon Hub** lifestyle package, in either era (the 2045 packages,
their "+" versions, and the 2070 PrePaks), otherwise from the character sheet's Lifestyle; the GM
can set it by hand.

**Roles.** Techs count their Lifestyle a level higher for any gear, Solos and Lawmen for weapons and
armor, Netrunners for cyberdecks, bodyweight suits and VR goggles, Medias for cameras and
microphones, Rockers for instruments, microphones and amps. Gear an Exec's employer, a Medtech's
Role Ability or a Nomad's family looks after can be marked so in its item settings.

**Maintenance Checks.** Anything pricier than the Lifestyle covers needs a Check each month: the
skill for its kind (Basic Tech, Cybertech, Electronics/Security Tech, Weaponstech, or the vehicle
Tech skills) against DV13, 15, 17 or 21 by value. It's rolled with Cyberpunk RED's own skill roll
(dialog, LUCK, modifiers, criticals) and anyone can do the work: pick who in **Who works on it**. A
success maintains it for the month, removes the Damaged condition and ends any malfunction; a
failure means starting over. Wear pips show months without maintenance.

**Months and Rent Day.** With **Neon Hub**, maintenance months follow its calendar: each
character's month is their calendar's rent month, starting on its **Rent Day** just as their
Lifestyle bill does (characters on different calendars keep their own months). When a calendar
passes Rent Day, gear beyond the Lifestyle falls due again, and the players on that calendar and the
GM get one card listing which player characters have what to maintain (the GM's NPCs aren't
listed, and a calendar with no player characters posts nothing). The tab shows the rent month and the days to the next
Rent Day, and the GM can jump the calendar there (**To Rent Day**; Neon Hub then runs its own Rent
Day too: bills, Headquarters). Without calendars, Neon Hub's month counter keeps the months. Without
Neon Hub, or if the GM prefers, the GM starts each month (or each week) from the tab with **New
month**. Switching between them doesn't confuse old records: gear maintained under one way of
counting is simply due under the other.

**Conditions.** Damaged gear works but can malfunction; Destroyed gear doesn't work until it's
repaired (its effects switch off, its rolls are stopped, and Destroyed armor comes off and can't be
worn); Destroyed Beyond Repair never works again. The GM sets them on the workbench or with
**Break gear**, which picks the gear a cause usually affects (lack of maintenance, a Critical
Injury, electrocution, the environment, 20+ damage, fire or radiation, drugs). Damaged gear isn't
always obvious: the GM can keep it quiet, and a DV13 **Inspect** finds it. **Repair** fixes Destroyed
gear against a DV the GM confirms. The bench also shows what it sells for in its condition.

**Malfunctions.** Each kind of gear has its 1d6 table: armor, cyberdecks, cyberlimbs, cyberaudio and
optics, internal/external/fashionware, neuralware, drones, general gear and electronics, linear
frames and cyberchairs, vehicles, weapons. The GM rolls one from the bench (or picks the table), and
by default one is rolled automatically when an attack or other roll with a **Damaged** item comes up
a natural 1. The malfunction stays on the item for as long as it lasts (by world time), and a Tech
with Field Expertise can **jury-rig** it for 10 minutes per point. The card's button does what Neon
At Home can: drop the weapon, empty the magazine, mark the item Destroyed...

The malfunction text is a short summary written for this module, with the DLC's page; the DLC has
the full wording. The **Malfunction Tables** compendium has all eleven tables: import one into your
world and edit it (for instance with the DLC's own text) and Neon At Home rolls from your copy.

**Dropping things.** A **Dismembered Arm** or **Hand**, from Cyberpunk RED's critical injuries or
an offline cyberarm, drops what that hand held: two-handed weapons always (one arm can't hold
them), everything if both arms are gone, and the GM is asked about one-handed items (and which arm,
if that isn't known). With **Item Piles** on, dropped items land in a pile beside the token, with
their attachments, which go back on when someone picks the item up, and the pile goes once it's
empty; without it, they're simply no longer carried. Item Piles has
no settings of its own for Cyberpunk RED on Foundry v13, so Neon At Home registers the system with it.
A world that already has them keeps them, as does one the GM set up by hand (System Specific: an actor
class type, and `system.amount` as the item quantity attribute); Neon At Home says so if they're missing.

**Lost limbs and their cyberware.** A Dismembered Arm, Hand or Leg asks the GM which side was
lost, and what comes off with it drops too (in the same pile): a cyberarm with every option in it,
or a hand's cyberhand, cyberfingers and other hand options, or a cyberleg with its feet; the options
in a meat limb, and a glove on a lost hand, go as well. The GM can untick anything. Torn off, the cyberware is Destroyed until it's repaired with
Cybertech (Cyberpunk RED p.226); a cyberarm picked up again comes with its options installed. On a
cyberlimb, the injury notes that Cybertech can Quick Fix or Treat it (p.223).

**Holding things with a lost hand.** With an arm or hand gone, a character has one hand left:
equipping a two-handed weapon, or another weapon or shield when that hand is full, is stopped with
a pop-up (the GM can equip it anyway). With both gone, nothing can be held.

### Item Piles and trading

With **Item Piles** on, Neon At Home fits it to Cyberpunk RED through its settings and hooks. (Nothing here applies with
another module that registers the system, except the ledger, giving and trades.)

**What works**

- **Eurobucks:** every trade, transfer, merchant sale or split adds a line to both characters' ledgers, naming the other side.
  Whole eurobucks only.
- **Giving an item** (drop it on another character's token): weapons, armor, cyberdecks, loose cyberware and upgraded clothing
  or gear arrive whole, with upgrades installed, rounds in the magazine and Programs in the deck. The spare rounds stay with the
  giver. It takes a GM online, and the other character's player (or the GM) is asked first. A plain stack goes through Item
  Piles' own window.
- **Item Piles' trade window:** eurobucks, ammo, drugs, clothing and gear. What's installed in a traded item stays with the
  giver. Trading a whole stack of ammo that's loaded unloads the gun, and the magazine's rounds stay.
- **Stacks** merge only when name, type, condition and Neon data match. A piece with Night City Style data never merges.
- **Carry slots:** a stack that grows past them raises the same pop-up as a new item. More of what already has a slot takes none.

**What's refused** when given: anything installed (take it out first), core cyberware, roles, skills, critical injuries, housing,
loans, memberships and other arrangements, perks, Full Borg bodies and their parts, and what's built into cyberware. Item Piles'
trade window has no way to refuse an item, so housing and perks can still be offered there.

**What's left to Neon Market's character trade** (`/trade`): weapons, armor, cyberware, cyberdecks, Programs and upgrades. They have no
amount in Cyberpunk RED, and Item Piles' trade window ignores them for players; a notification says so.

**Item Piles' settings.** Neon At Home writes *currency decimal digits* (1), *item similarities* and *unstackable item types*. A
world set up by an older version is updated once, three seconds after the GM loads it, and only where the value is still the old one or
empty. An edited setting stays, and the browser console names it.

## Downtime

**Downtime** is when the crew can go home: Neon Hub's downtime (the GM calls it, with time for
each character taking part to spend), or, without Neon Hub, the GM's **Start downtime** switch on
the Downtime tab (untimed). The home's header shows whether a character is in downtime and how
much time they have left.

**What waits for downtime.** Players can open their home any time and look at everything; the GM
decides, in the module settings, what's only done in downtime (all of these by default, and never
for the GM):

- the **home stash** (taking things out, putting things in, upgrades from it);
- the **Weaponbench and armor enhancements** (attaching, detaching, custom attachments, fitting armor
  upgrades);
- the **Vehicle Bay** (parking, swapping, adding and removing vehicles);
- **maintenance and repairs**, which also spend the time they take (from the worker, whoever
  clicks: the GM too).

When downtime starts, the players taking part get a card with a **Go home** button.

**The Downtime tab.** Each action shows what it takes (time, DV, materials, the roll) and spends
the character's downtime: with Neon Hub, into its downtime log (the tab shows this downtime's log,
and the time is given back if a roll is cancelled). The time is the character's, so an action only
happens when they're in the downtime with that much left, whoever clicks it (the GM too): nothing
is free. Without Neon Hub, downtime is untimed, but the GM's switch still has to be on. Therapy
takes the patient's week as well. Treating, dosing, bodysculpting or repairing for a character the
player doesn't own asks that character's player first, or the GM when they aren't on, before anything
is spent; no answer in 90 seconds is a no. It needs a GM online. Rolls are Cyberpunk RED's own skill rolls, with
its dialog, LUCK and modifiers. A Medtech's materials come out of the character's eurobucks, in the
wealth ledger; a Tech's are **Tech Materials** items (below). Role actions appear only for the character's Roles (from the role items on their sheet).

| Who | Action | What it takes (Cyberpunk RED core rulebook) |
| --- | --- | --- |
| Anyone | **The Hustle** | A week; 1d6 on the Role's 2070 row (Gangers too, no Lawmen), its letter paid by Role Rank; a d100 for an **Interesting Hustle** (a contact, an opportunity, inside info, strings attached; 01 a Jackpot) |
| Anyone | **Rest and recover** | Days of rest, BODY HP a day (p.222); at home, a hospital bed, or a cryotank (2 × BODY a day, as with Enhanced Antibodies), priced by the day and covered by the right health plan |
| Anyone | **Train a Skill** | A week with a teacher (self-study and Training BDs on the side or dedicated, Street, Professional, NCU, a Master, a crewmate): Training Progress toward the next level, Skill Chips, Elementary's focus, Push Training, topping off with IP (Chapter 16) |
| Anyone | **Make art** | The quality's materials and time, then the roll: an Artwork item that adds Humanity every month on display (Chapter 13) |
| Anyone | **Find a Night Market** | A day: Streetwise DV13 or Trading DV15; found, two categories on sale and what's on the shelves (Chapter 18) |
| Fixer, Media, Rocker, Netrunner, Nomad | **Source an item** | A week per item within the Role's reach; Media and Rockers roll the Sourcing DV and pay double; a Netrunner sources Expensive decks, deck Hardware and Programs from Interface 3, at double with no Check; a Nomad, vehicles and vehicle upgrades at market (Chapters 04 and 12) |
| Anyone | **Treat a critical injury** | Four hours; the injury's skill and DV (Cybertech on a cyberlimb); not on yourself, except the injuries a Quick Fix cures (a minute) (pp.222-223) |
| Anyone | **Salvage** | A week; Basic Tech sets the worth found; picked out as Destroyed items or Tech Materials (*Salvaging Night City*) |
| Anyone | **Maintenance and repairs** | What's due, and repair projects for what's Destroyed (p.140) |
| Anyone | **Projects** | Maker work and repairs under way, with their meters |
| Tech | **Fabricate** (a project) | Drop an item in: its DV and time by price, materials a category lower, + Fabrication Expertise (p.148) |
| Tech | **Upgrade** (a project) | One per item; slots, concealable, Excellent Quality and +1 SP are applied, the rest noted (p.148) |
| Tech | **Invent** (a project) | Described for the GM, who gives its planned value (or just its price category), which sets the DV and time: Super Luxury, a month per 10,000eb (pp.148-149); makes a **blueprint** item, sellable and transferable |
| Tech | **Fabricate from a blueprint** | Drop the blueprint into Fabricate: it makes the item the GM linked to it (the blueprint's **Home** settings → *Blueprint* → *Fabrication makes*), at the invention's value |
| Tech | **Strip for parts** | Gear broken down into Tech Materials, several items' worth toward one tier |
| Medtech (a point in Pharmaceuticals) | **Synthesize pharmaceuticals** | The quick synthesis: an hour, DV13 Medical Tech, 200eb: doses equal to the skill. Each point in Pharmaceuticals unlocks one; Cryosystem points unlock none. The Immunosuppressant (Medicine 6+): DV15, 500eb, one dose (Chapter 04) |
| Medtech | **Give an Immunosuppressant** | A dose they carry, to a patient: 1d6 Humanity for two weeks; +2 to Therapy on them until a Check fails (2070, Chapter 04) |
| Medtech | **Therapy** | A week for both; Addiction (DV15, 500eb), Standard (DV17, 1,000eb, 2d6 Humanity) or Extreme (DV20, 2,500eb, 4d6) (2070, Chapter 08) |
| Medtech | **Bodysculpting** | Four hours, Surgery DV15 (Standard, 100eb) or DV17 (Exotic, 500eb, 4d6 HL to the patient); not on yourself (Chapter 08) |
| Medtech (4+ in a Specialty) | **Fabricate / Upgrade / Invent** | The Medtech as Maker: Ripperdoc cyberware (all three), Cryosystem gear (Fabricate and Invent only) |
| Medtech (4 points in Pharmaceuticals, or any in an upgraded Medbay) | **Fabricate / Upgrade / Invent** | Mixing Drugs and Poisoning Minds: street drugs, poisons and pharmaceuticals, INT + Science (Chemistry) (Chapter 04) |
| Netrunner (Interface 5+, or any in an upgraded Server Room) | **Fabricate / Upgrade / Invent** | Building: cyberdecks, deck Hardware and Programs, TECH + Electronics/Security Tech (Chapter 04) |
| Media | **Chase a rumor** | An information skill against the Active DV (p.151) |
| Media | **Publish a story** | 1d10 against Believability, by Credibility and evidence (pp.151-153) |
| Fixer | **Set up a Night Market** | Operator Rank 5, once a month (p.160) |

**Projects.** Maker work and repairs can take a week, two, a month or more, so they're projects,
kept on the character and carried over from one downtime to the next. The corebook gives them all
the same failure: halfway through, the Tech realizes they have to start over (pp.140, 148-149). So:

- Starting one uses its Tech Materials (Maker work). Each project has a meter with the halfway mark.
- Downtime is put into the meter in any amount: all it needs, up to the check, an hour, a day, a
  week, or exactly as much as the player picks on the project's slider or types in days, hours and
  minutes, up to the downtime they have left (more can't be confirmed). Starting a project can put
  in any amount too, or nothing yet. Time goes in up to the halfway mark first.
- At the halfway mark, the check comes up: Cyberpunk RED's roll for the project's skill, with the
  Expertise rank (Field Expertise for a Tech's repair).
  - **Failed**: the meter empties and it starts over. The materials are fine (not used again).
  - **Passed**: the rest of the time can go in.
- A full meter finishes it: the item is made, the upgrade applied, the invention written up, or the
  repaired item works again.
- A cancelled roll leaves the check due (**Roll the check** on the project). Projects can be
  abandoned; what's been spent stays spent.

Repairs are started from the Maintenance tab's **Repair** or the Downtime tab's workshop, by
whoever does the work (anyone with the skill).

**Tech Materials.** Maker work isn't paid for in eurobucks but in items: **Cheap** through **Super
Luxury Tech Materials**, one item per price category, in the *Neon At Home: Tech Materials*
compendium. Fabrication takes materials a category below the item (a Super Luxury item, half its
price in Super Luxury units), an Upgrade the item's own category (a vehicle's, Very Expensive)
(p.148). They're used when the project starts, oldest first, and the start card lists where they
came from. Each materials item's description says where it came from (*Salvaged from: ...*), so the
GM can keep the books: hand them out or sell them from the compendium and fill that line in, or
let the character get them by:

- **Salvaging**: a haul's worth can be picked out as materials of any category it covers.
- **Stripping for parts** (Techs): tick items whose worth adds up to the materials wanted, of any
  mix of prices (a Heavy Pistol, a Radio Scanner and two Flashlights toward a Premium unit). Damaged
  gear is worth a category less, Destroyed two, Destroyed Beyond Repair nothing (*Breaking Your
  Stuff*). Stacks of materials break down or combine the same way (an Expensive unit into five
  Premium). What's past the materials' worth is lost. Gear that's equipped, installed, or holding
  installed items can't be stripped. A few items take no time; a big batch does (Neon At Home's
  ruling, as neither book times it): past the first 5 items (a stack's units count one by one,
  materials don't count), each takes 30 minutes of downtime.

**Salvaging** (R. Talsorian's *Salvaging Night City* DLC). A week picking through the ruins,
and no other downtime that week. Take whatever turns up (1d6 on the place's category table) or hunt
one category at a harder DV. A Basic Tech Check sets the worth found (DV9 for 10eb up to DV29 for
1,000eb; hunting a category, DV13 up to DV29 for 500eb). The haul waits on the character in the
Salvage panel, to be picked out up to its worth: **Destroyed** items of its category, dropped in
from the sidebar or a compendium (to be repaired, p.140), or Tech Materials. Leaving the rest loses
it. A Critical Failure finds nothing and rolls the place's **Perils of Salvaging**: the card rolls
the damage (6d6 armor soaks, radiation by the round, toxic gas to resist), names gear that keeps it
off (a Radiation Suit, an Anti-Smog Breathing Mask, a Grapple Gun or Hand), and a collapse draws a
Critical Injury to the Body from Cyberpunk RED's own tables.

- **2045**: the DLC's places (the Hot Zone, a Combat Zone, the Scrapyards, the Perimeter), all
  rolling the DLC's tables.
- **2070**'s yards pay far better (*Cyberpunk: The Unification Era*, Chapter 12): Everyday at DV9
  up to a Luxury find at DV24 (hunting a category, DV13 up to DV29). The GM's **Who turns up?**
  button rolls the site's d6 of locals (1-3 trouble that can be talked down, 4-6 a chance). A
  **crew** salvages together: pick who's with you, each rolls their own week, and they share one
  Perils roll and one Who Turns Up.
- **2070** (the Night City of the *Edgerunner's Handbook*): one Combat Zone, in Pacifica, and no
  Hot Zone. **The Combat Zone** (Pacifica's dead resorts, the Voodoo Boys, BARGHEST's Dogtown, scavs)
  turns up more weapons and chrome; **the Scrapyards** (Coronado Dam's dump in Santo Domingo,
  Northside's gutted factories) mostly general gear and old decks; **the Perimeter** and **the
  Badlands** weapons and armor, with raiders, Nomads, old war leftovers and the desert for perils.

The era follows Neon Hub's lifestyle era, or the **Salvage tables** setting. The tables are
summaries in Neon At Home's own words (the 2070 ones are Neon At Home's own); the *Neon At Home:
Salvage Tables* compendium has them all as roll tables: import one and edit it, and Neon At Home
uses your wording (a category table's results can be renamed to other categories).

**Cooking Your Own** (*Cyberpunk: The Unification Era*, Chapters 04 and 08): street drugs, poisons
and pharmaceuticals are Maker work, with no recipe and no kit. A Medtech with **4 points in Pharmaceuticals**
drops the dose into *Fabricate*: **INT + Science (Chemistry) + 1d10** against the Maker DV for the
dose's Price Category, in that category's time, with Tech Materials one category lower; one job
makes one dose, and a failure is caught halfway with the materials unharmed. They have no Expertise
to add. A **Tech** fabricates a dose with the same roll plus Fabrication Expertise. Inventing a new
drug makes a blueprint (the GM writes it up); upgrading a dose is noted for the GM. The five book
pharmaceuticals keep their quick synthesis, and the **Immunosuppressant** has its own (above). The
*Neon At Home: Mixed Drugs (2070)* compendium has the Mixed Drugs at their ready-made prices.

**The Netrunner's building** (Chapter 04): from **Interface 5**, a Netrunner gets the Maker panels
for cyberdecks, deck Hardware and Programs (quickhacks too): **TECH + Electronics/Security Tech +
1d10**, no Expertise.

**A crew Headquarters** (Neon Hub): an upgraded **Medbay** adds a Medtech's Medical Tech Skill to
their drugs, poisons and pharmaceuticals and lets a Medtech with fewer than 4 points in
Pharmaceuticals do that work there; it also adds a Ripperdoc's Surgery Skill to cyberware and the
Medical Tech Skill to cryo gear (those two still need their 4 points). An upgraded **Server Room**
adds a Netrunner's Interface Rank to their building and lets a Netrunner below Interface 5 build
there. Without Neon Hub there's no Headquarters, and none of this applies.

**The Medtech as Maker** (Chapter 04): with 4 points in a Specialty, a Medtech gets the Maker
panels for that Specialty's work, with the same DVs and times. **Ripperdoc**: implantable
cyberware, TECH + Cybertech + 1d10 and nothing else (the Specialty's points open the work; they
aren't added to the roll). Only in a Headquarters with an upgraded Medbay is their **Surgery Skill**
added (4 points: +8). To fabricate a piece they first blueprint a real one (drop it in Fabricate:
*Blueprint this piece*). **Cryosystem**: invents and fabricates Cryotank and Cryopump mods
and upgrades (no Upgrade panel), TECH + Medical Tech. A character who's a Tech too picks which they're working as.

*Worlds from before these rules:* recipe items, chemistry kits and the other Drug Lab tools are
plain gear now. A recipe dropped into *Fabricate* stands for the drug it made. A drug invention
already under way finishes as a blueprint.

Other Roles' abilities aren't downtime work; they Hustle. A Tech also adds Field Expertise to
maintenance, inspection and repair checks (p.147). The corebook doesn't say how long chasing a
rumor or writing a story takes; the player sets it (a day by default).

## Deep Dive

A netrunner under in a NET Architecture, from *Cyberpunk: The Unification Era* (Core Rules,
Chapter 10, Part 2), in a window of its own: the **Deep Dive** button in the Cyberdeck tab, or the
GM's in the Actors sidebar.

- **Jacking in.** Pick the architecture, the **rig** and the **way in**. No rig, no dive: the rigs
  on offer are the ones the character owns (Neon Hub's Dive Rig items, or any item named as one in
  the catalogue; an old "Netrunning Chair" dives as a Chrome Surfer One Seater), their crew
  Headquarters' Deep Dive Suite, and a tub of ice (50eb a dive). The GM can sit them in any rig.
  Jacking in is a NET Action; **quietly** is one more, with one Cloak roll against every Watcher
  there (the Demon, the architecture's Watchers on duty, a fortress's overseer) to stay unseen. The character needs a deck equipped (the GM can send anyone in).
- **Dive Time.** One Round of a dive is **ten minutes** outside. The rig's safe time is counted in
  Rounds (six an hour), and each Round spends ten minutes of the runner's **downtime** (Neon Hub's),
  plus the rig's setup when they jack in. With none left to pay for the next Round they're pulled
  out where they stand: an unsafe Jack Out. The window shows the Rounds of safe time and of
  downtime left, and warns at the last of each. **Run live** (a tick when jacking in; the GM's
  toggle after) for a dive alongside a fight: Rounds cost no downtime, only the rig's safe time.
  Without Neon Hub's timed downtime only the rig's safe time counts. **Coming up for air:** after a
  dive a chair cycles for as long as it was under (an hour at most, world time) before its safe
  time starts again; jack back in sooner and the Rounds already spent still count. An Ice Bath is
  refilled each dive. With no rig at all (the GM's say-so), Burnout starts with the first Turn.
- **The Wider NET.** On site (any Interface), or **remote** to a range band 0–5 (Interface 3+):
  each band past the rig's Range is −1 Interface (fewer NET Actions, a smaller number on every
  Check), and every hit to HP is +1 a band. A Long Distance Link in the deck adds 1 Range; the
  Professional grade forgives one more band. Interface 0 or less that way, or a remote dive below
  Interface 3: 3d6 brain damage, and no dive. An Ice Bath only dives on site or within its Range.
- **Rigs.** Each chair's Range, safe time and special. Done by the dive: Soul Eater Seat (+1 NET
  Action for the first Black ICE Derezzed a Round), Musashi Ronin (first Sword or Banhammer a Round
  rolled twice, +1d6), Paladin (Armor Rezzed free at the door, and it can't be Derezzed or
  destroyed), Digital Ghost (a free Jack Out once a Watcher finds them; −2 to Track them), Bounty
  Hunter Lounger (+1 Track, kept), Safety Seat RED (Speedheal at half HP, with a Biomonitor and a
  dose carried), System Admin's Secret (a second Black ICE on the first activation a Round),
  Wayfinder Familiar (portals known at the door, passkeys read), Messiah Black (switch decks for a
  NET Action), Immersion Cradle (no Burnout, +1 Interface Checks). The rest is shown as text; a
  **Turbo Magnum Mobility Chair** is also a Mercurius Cyberchair, so its rig line says the dive
  needn't be stationary (nothing else of that is automated).
- **Decks, by name.** Kirama Training Deck (on site only, within 2m of the access point; brain
  damage doubled), Zetatech MicroMate (brain damage doubled), Kirama Entry and Advanced (an unsafe
  Jack Out counts as safe), Microtech Scout (a free Pathfinder in the first Turn), Microtech Warrior
  (an Armor Rezzed free at the door), Raven Microcyb Kestrel 2 (two Speedy Gonzalvez Rezzed free at
  the door), Raven Microcyb Phoenix (a safe Jack Out restores the Programs the run destroyed),
  Raven Microcyb Hummingbird (+1 NET Action).
- **The Headquarters' chair bays.** A tier 2 Deep Dive Suite has bays for two chairs: only that
  many of the runner's chairs are offered there, fewer while crewmates dive from the bays.
- **Gear, by item name.** Microtech Hydra (a natural 1 on a dive doesn't implode), Hyperfocus
  (Rezzed: +2 Inscribe), Biomon Support (a card when it fires at Seriously and Mortally Wounded),
  Biolock (shown), Satellite Uplink (a Professional Link built in; −3 to hits at band 5).
- **Track and Inscribe.** **Track** another runner who's online (in the same architecture, or
  anywhere from a chair): Pathfinder against their Cloak; a win holds their deck for a week, a miss
  locks that runner out for 24 hours. **Inscribe** on the bottom floor (or one the GM marked as an
  access point) cuts a portal with a passkey, against the GM's DV; a failure locks Inscribing there
  for 24 hours. Type a passkey when jacking in to step straight onto its floor. Both cards go to
  the runner and the GM only. A passkey the GM sells on a Bulletin Board opens a portal too, onto
  the floor its offer names (the bottom floor if none).
- **Data Fortresses.** In the Architect, chain architectures under one's bottom floor (two to six,
  60 floors top to bottom). A runner on the bottom floor goes **down into** the next: free, but
  seen unless they make a new Quiet Jack In there. Gone back up, an architecture already run this
  dive is found as it was left when they come down again. A Virus on the deepest floor reaches every
  architecture in the fortress, every branch, however the runner got there (portals included). The
  limits are checked from the top of every fortress an edited architecture is part of. An unsafe
  Jack Out runs through the ICE left up in the architectures above, as the GM has them now.
- **Watchers, sysadmins and the overseer.** In the Architect, **Watchers and sysadmin** gives an
  architecture NPC Netrunners besides its Demon: a name, Interface, what their programs add to
  Cloak and Pathfinder, the floor they sit on (the bottom floor if none), on duty or not, and one
  marked the **sysadmin**. On a fortress's top the GM sets its **overseer** (no floor: a Watcher in
  every architecture of it); the members below and the fortress view show it. A Quiet Jack In (at
  the door, through a portal, and at every architecture gone down into) is one roll of the
  runner's against each Watcher on duty there, a line each on the card; losing to any one is
  enough. A hidden runner who comes onto a Watcher's floor (the Demon's too) rolls **Passing a
  Watcher**: Interface + Cloak + 1d10 against its Interface + Pathfinder + 1d10, no NET Action;
  each is met once a Quiet Jack In. Seen by the Demon or one of the architecture's own: known in
  that architecture only. Seen by the overseer: known in the **whole fortress** for the rest of the
  dive, so every other architecture of it is entered seen and no Quiet Jack In is offered there.
  The runner's screen names who has seen them and how far that reaches ("Known in this
  architecture" / "Known in the whole fortress"), and nothing of Watchers they haven't met. On the
  GM's side of the runner's screen, each Watcher there (the overseer included) can **Search** once
  a Turn or **Zap**, as the Demon does. Every runner's run is their own.
- **Fighting Watchers.** Each Watcher and the overseer has HP (20, the overseer 30, unless the GM
  sets it) and the Programs it runs, picked in the Architect from the Item Compendium's list:
  boosters (Eraser, See Ya: on top of its Cloak and Pathfinder), defenders (Armor, Flak, Shield) and
  Attackers. Or it's **played from an actor** (a mook, or a player's Netrunner): its Interface, HP
  and Programs are the actor's, and damage goes to the actor; the GM still drives it. The runner's
  screen lists **Watchers you know of** (met on their floor, seen by them, or face to face: in loud
  on their floor, or in a fight), where each sits and whether it's out. On its floor (the overseer:
  anywhere in its fortress) the runner can **Zap** it or run a Rezzed **Anti-Personnel** Attacker
  at it: a NET Action, their roll as Cyberpunk RED's card against its Interface + 1d10 (its Flak
  makes the Program's ATK 0). Going for one, hit or miss, gives a hidden runner away (here; for the
  overseer, in the whole fortress). A hit puts the damage up for the runner to roll and the GM to
  apply (its Shield stops the first, its Armor takes 4 off); DeckKRASH throws it out, Poison
  Flatline Destroys one of its Programs, a Vrizzbolt costs it a NET Action next Turn. At 0 HP a
  Watcher is **out of the NET**: no contest, Search, Zap or taking nodes back, for any runner, until
  the GM's **Bring back** (in the Architect, or on the runner's screen). A downed overseer makes the
  fortress know no one new; whoever it saw stays known. Watchers fight back: each has **NET
  Actions** every runner's Turn by the runners' table (no immersion bonus), shown to the GM: Search
  and Zap one each, an Attacker two (Rez and run), each Attacker once a Round, its hit applied from
  the card's button (the runner's Flak and Shield count).
- **Control Nodes kept after Jack Out.** An architecture's root node is its bottom-most Control Node
  (the deepest Control Node floor). A runner who holds it can plant a Virus there; when it lands,
  the Control Nodes they hold in that architecture stay theirs after they Jack Out (in a fortress's
  root architecture: the ones they hold anywhere in the fortress). The Virus's total is the DV to
  beat to take one back, a tie isn't enough. Another runner's Control has to beat it (or the node's
  DV, if higher). In the Architect, **Control Nodes kept after Jack Out** lists them; the GM has the
  sysadmin (or another Watcher on duty, or in the fortress view the overseer) roll Interface + 1d10
  against it, or takes them back **without a roll**. Before jacking in, the runner's screen lists
  what they still hold, with the security on each (Neon Combat Manager); diving back in, those
  floors start taken.
- **Getting into a fortress.** Its front door is the top architecture. A player can't jack in
  straight to one under it, on site or from afar, address or private flag or not: they come down
  from above, or in through a portal with its passkey (the refusal names the top). The GM can
  still send a runner anywhere. The HUD says where a runner is: "Architecture 3 of 5 · floor 24 of
  51", counted down the way they came (in by portal: after the longest way down to it).
- **Portals (GM).** Under the map in the Architect, **Portals** lists every portal open into the
  architecture (the GM's own, the runners' Inscribed ones, keys sold on a board) with its passkey,
  and closes any of them. **Cut a portal** on any floor: a passkey (blank: a fresh one), a label,
  and whether a runner who comes in through it may close it behind them. A GM's portal works as an
  Inscribed one: the passkey at Jack In lands on its floor, a Wayfinder knows it, Read the portal
  finds it, and a passkey offer on a Bulletin Board can sell it (**Your portal** in the offer).
  **Only a portal reaches it** makes an architecture (a Data Cache adrift, say) one with no way in
  but a passkey. A closed portal's passkey opens nothing, and whoever tries it is told so.
- **The relay.** After an Inscribe, **Give the passkey to…** hands it to a crewmate: whispered to
  their players and the GM, and kept with the architecture's address so their Jack In uses it with
  nothing typed. A runner who came in through a portal can **Close it behind you**: an Inscribed
  one, whoever cut it; a GM's portal only where the GM allowed it. Every runner still has their own
  run: a portal lands you on its floor, and what's on that floor is there for you to deal with.
- **The fortress view (GM).** **Data Fortress** above the map in the Architect draws the whole
  fortress the architecture is part of as a tree: each architecture with its name, floors,
  difficulty, Demon and the floors of the fortress it spans, joined by its links, branches side by
  side and a branch that joins again drawn under both. Above it, the totals against the limits
  (architectures of 6; floors deep of 60, the longest way from the top's first floor to the
  deepest bottom floor), the **root** (the bottom floor of the deepest architecture, marked with a
  virus; both, when two are as deep), and the cost. Click a name to open its floors. Under each
  architecture, attach another one under its bottom floor, or unlink it from the one above; a link
  that would break a fortress (itself, a Bulletin Board, a loop, a seventh architecture, past 60
  floors) is refused with the reason, the same checks a save makes. **Take the fortress apart**
  unlinks every architecture in it, after asking; it deletes nothing. An architecture in no
  fortress is shown alone, to start one from.
- **What it costs (GM).** Each architecture's cost from its parts at the Item Compendium's prices
  (Building an Architecture: its size by floors deep, 1,000 / 5,000 / 10,000eb for 3–6 / 7–12 /
  13–18; Passwords, Files and Control Nodes at DV6 / 8 / 10 / 12, 500 / 1,000 / 5,000 / 10,000eb;
  Demons 1,000 / 5,000 / 10,000eb; each Black ICE at its own price), in the Architect's HUD and
  line by line under the map (**What it costs**). In a Data Fortress every architecture costs ten
  times that, the whole price; the fortress view shows each and the total. What the tables
  don't list is priced the way they price the rest: a Data Cache as a File of its DV, a DV between
  two rows as the row above it, fewer than 3 floors as the smallest size, more than 18 as sizes
  stacked (18 floors, then the size of what's left). The root of a fortress is its deepest bottom
  floor; a shallower dead end is not one.
- **Build a fortress (GM).** In the Architect's left panel: a name, how many architectures (2 to
  6), a shape (a chain, one under another, or a branch of two that joins again, which needs four),
  a difficulty and a Demon. Each architecture is rolled with the architecture generator, named for
  the fortress and its layer (*Arasaka Vault: Layer 2A*), saved and linked; the ones under the top
  are private (no address of their own). When the deepest way down would pass 60 floors, the
  tallest architectures are cut down to one height, as tall as fits (3 floors at least, branches
  kept shorter than the trunk). It opens in the fortress view.
- **Data Caches.** A floor kind of its own, beside Password, File and Control Node (a dashed
  orange tile). **Eye-Dee** cracks it against its DV: the architecture's difficulty (Basic 6,
  Standard 8, Uncommon 10, Advanced 12) unless the GM types one on its row. A failure leaves it
  sealed, to try again with another NET Action; neither breaks stealth. Cracked, it gives up the
  datashard the GM picked or dropped on its row in the Architect; with none, **1d6 on the Paydata
  table** is rolled in chat and a datashard is made of the result in the runner's gear: what it
  is, roughly what it's worth (also the item's price), the architecture and floor it came from,
  and the date. With **Night City Messenger** running, that item is one of its data shards, the
  text its entry; without it, a gear item named *Datashard: …* with the same text. The table is
  the RollTable in the **Neon At Home: Deep Dive Tables** compendium; a copy imported into the
  world and edited is rolled instead, and the *Paydata table* setting can name any RollTable (a
  result's bold text, or first sentence, is the paydata's name; a figure in eb its worth). A
  cache stays empty for every runner once taken (the tile shows it open) until the GM fills the
  architecture's caches again. The shard is made on the GM's client, so a GM has to be online. A
  cache adrift on the open NET is an architecture of one floor: **New Data Cache** in the Architect.
- **Bulletin Boards.** **New Bulletin Board** in the Architect makes an architecture with no
  floors: a name and theme, how well known it is (the Pathfinder DV to find it from the open NET:
  public 3, well known 6, obscure 9, hidden 12), its range band, and a passkey for the door if you
  want one. A runner jacked into one is on a dive like any other (rig, safe time, downtime Rounds,
  the range band, Jack Out), but sees the board's own screen: the **message board** (anyone on the
  board posts, signed with their handle, Cyberpunk RED's alias; the GM posts as the Sysop or under
  any name from the Architect, and pins, hides or deletes posts), **who's here** (the runners
  jacked in now, and the regulars the GM wrote), and **what's on offer**: an address, a passkey, a
  rumor, or a file, each free or priced in eb. Taking one pays for it and gives what it holds (the
  address added to the runner's known addresses; the passkey kept with it; the rumor's words; the
  file's datashard), whispered to the runner; who took what is kept on the offer. **Nothing stops
  a fight:** Zap, or a Rezzed Attacker, at another runner or a regular is a NET Action: the
  attacker's roll against the other's Interface + 1d10, both shown; a hit's card has a button for
  its damage, and the damage card one for the GM to apply (straight to HP, a Rezzed Armor taking 4
  off). No more of a fight than that is run.
- **Addresses.** A character keeps the addresses they know. An architecture the GM ticks as having
  a **private address**, or a board that isn't public, can only be dived **from afar** by a runner
  who has its address (or a portal's passkey); on site needs none. The GM gives and takes
  addresses in the Architect; boards hand them out; and a runner can **look for** a board on the
  open NET (Pathfinder against how well known it is). The jack-in card lists the ones known.
- **The map.** Floors by depth, branches side by side, linked by lines that light up as the runner
  breaks through. The runner sees where they've been, the doors right below them, and what
  Pathfinder has mapped (not the DVs); the rest is unknown. Their HUD: the architecture, NET
  Actions left this Turn (by Interface, +1 for immersion), seen or unseen, the rig's safe time and
  their HP.
- **Moving.** Down a floor (or back up) is free, but a Password or Black ICE still up bars the way
  down. Opening Black ICE's door is a Speed Check against its SPD (Cloak against its PER, unseen);
  if it wins, its Effect lands at once and it attacks every Turn until Derezzed or slid past.
- **NET Actions.** Backdoor (Passwords), Eye-Dee (Files and Data Caches), Control (Nodes, which breaks stealth) and
  Operate, Pathfinder, Slide (once a Turn; Skunks make it harder), Cloak, Zap (ICE or the Demon),
  and Virus at the bottom. Each rolls Cyberpunk RED's own Interface roll with the deck's bonuses.
- **Programs.** The deck's Programs Rez and Derez (once a Round each) and attack (Interface + ATK
  against the target's DEF); Attackers switch themselves off after use.
- **Black ICE and Demons.** Effects as the book has them: brain damage (straight to HP, Armor takes
  4 off), Program damage or destruction, Defenders Derezzed, STAT penalties for an hour (an effect
  on the sheet that comes off by itself), a Kraken's hold, a Wisp's slow, a Hellhound's fire, a
  Giant's ejection. The GM has ICE attack and the Demon Zap or Search from the runner's view.
- **Turns.** **New Turn** gives the NET Actions back (in combat it happens on the runner's turn).
  Past the rig's safe time, Burnout: 1d6 brain damage at the start of each Turn. **Jack Out**
  safely (a NET Action), or (the GM) **eject** them: every Rezzed Black ICE they've met hits on the way out.
- **The Architect (GM).** Roll an architecture by the book's steps: 3d6 floors, a branch for each
  d10 of 7+ (from floor 3 down, shorter than the trunk), the Lobby on 1d6 and the difficulty's
  Body table on 3d6 (no doubled ICE or Passwords), and a Demon if you want one. It's saved as a
  Cyberpunk RED NET Architecture item, its floors filled in for the system's sheet and scene
  tiles. The Architect shows every floor, who's diving it and where; edit floors (what's there,
  DV, Black ICE, labels, notes for the GM), reroll it, or jack a character in. An architecture made
  on Cyberpunk RED's own sheet works too.

## Perk Tree

The Perk System from *Cyberpunk: The Unification Era* (Chapter 17; the house rule *Cyber-Perk &
Cyber-Perk+* by \_NullGM, adapted for 2070), in a window of its own laid out like Neon Hub's
Headquarters: a strip with the character's **Perk Points** (available out of everything earned),
the **perks active** on their sheet, their Cyber and Weapon **specialties** and their **kill
count**; the perks they have as chips; and a tab for each branch: General, the eight STATs, Role,
Specialty and Free City.

- **The tree.** Perks that build on each other sit in rows, linked; the line lights up once the
  first is owned. Cards show the cost (1-3 diamonds) and where the perk stands: active, switched
  off, dormant, ready to unlock, locked, or gone. A perk built on one in another branch says which.
  In the Role branch, the character's own Roles come first.
- **The perk.** Its text, every requirement checked against the character (STATs, Skills, Role
  ranks, Lifestyle, weapons and cyberware owned, other perks), what it puts on the sheet, and
  **Unlock**. Unlocking plays the perk coming online: the card flashes, a ring and sparks burst
  out, its links to what it opens surge, and the points count down.
- **Points.** 3 at creation; 1 for each Role rank raised past the starting rank (not Ganger or
  Exec, whose ranks come and go with Standing); and what the GM awards (big Lifepath moments,
  training). **Perk training** is a Downtime action: a week and 2,500eb (2d6) or 5,000eb (3d6),
  each 6 a Perk Point, once a month.
- **Rules.** Perks are bought outside combat. Requirements done in play (kills, searches, wins, a
  Lifepath entry) wait for the GM to confirm them. Creation-only perks can be bought while the GM
  keeps creation open. One Cyber and one Weapon specialty at a time; drop one for 1 Perk Point.
  **Perk Fiend** flips its coin by itself.
- **Dark Urge** asks what for when it's bought: a street drug, or a habit and the drug it feels like.
  Each week (seven days on the character's Neon Hub calendar, or the world clock) its player and the
  GM get a card: roll the itch against the drug's Secondary DV, or give in. The same buttons are on
  the perk, where the GM can also start a week by hand. If last week's urge was on and unfed, its
  Humanity Loss is rolled and taken then: 1d6, or 2d6 for each unfed week in a row after the first.
  **Took a dose** or **Fed the habit** marks it fed and says what it does; **A chance** rolls a
  habit's 1d10 over EMP. Doses, Primary Effects and first-dose bonuses are text for the table to
  apply, and using up the dose is done on the sheet.
- **School of One** asks which of its two. *Found a Form* puts a new Martial Arts Skill (×2) on the
  sheet at Level 1, and its founder can self-study it (to 4, as with any Self-study). *Add a Move*
  writes a third Special Move for a Form at 4+. The moves are on the perk and in the Skill's
  description, and can be written later. It can be bought again, and refunded one at a time; a
  founded Form stays on the sheet if its perk goes.
- **On the sheet.** Each perk the character has is an Active Effect named *Perk: (name)*, switched
  on and off with Cyberpunk RED's own toggle in the sheet's Effects (or from the tree). Its
  description is the perk's text, then what it puts on the sheet, then a note that the rest is
  played at the table. Where a perk is a number, the effect carries it:
  - STAT boosts within their caps (+1 to a STAT the player picks for Savior, Main-Character and God
    Complex; Obsessively Healthy's only at full HP);
  - Skill, Role Ability, attack and All Actions bonuses, the situational ones offered in the roll
    dialog;
  - bonuses to every Skill of a kind the character has, kept up as their Skills change: Family Man
    (+1 to COOL, EMP and WILL Skills), Rimbo, Who Loves Ya (Social Skills), Elementary and Watsonian
    (Education Skills, for the focus), Hidden Dragon (Brawling and every Martial Art), Lead Foot
    (Drive and Pilot), Night Citizen (every Local Expert), Well Travelled (the Moto rank to
    Education and Local Expert), Chrome Dome (+2 Fabrication and Upgrade Expertise).

  A perk whose STAT, Skill or Lifestyle requirement stops being met switches off until it's met
  again.
- **The GM** can award or take back points, confirm what's been done in play, open or close
  creation, recount Role ranks from now, grant a perk (with or without its points), and refund a
  perk, refund it for good, or take it away with its points.

## Spend IP

Improvement Points into Skills, Role Abilities and new Roles, in a window of its own, working as
the *Spend IP* macro (Character Level Up 2.4.2) does:

- **The dossier.** The IP to spend; a **character level** for every 1720 IP spent (worked out from
  what's been bought) with its progress bar and **rank insignia**, Gonk to Afterlife Legend; total
  IP spent, levels bought, highest skill, expert skills (6+), **specialization** (the category
  with the most levels) and **Threat Level** (combat skills and Role Ranks, Solo heaviest); and
  each category's levels (hover for their averages).
- **Buying.** Every Skill and Role Ability is a card: its level as pips, what the next costs (20 IP
  × the level, 40 for a Difficult Skill, 60 a Role Ability Rank), and a line on what it's for.
  Pick as many as you like (the footer adds them up, red when it's more than there is), then
  **Confirm level up**: one level each, the IP out through Cyberpunk RED's ledger, a chat card
  for each. **Refund IP** takes one level back off each pick and returns its IP (the GM can keep
  refunds to themselves).
- **Roles.** A new Role at Rank 1 for 60 IP, from Cyberpunk RED's Roles compendium, once every
  Role the character has is at Rank 4 (or as their first). After a Solo's, Medtech's or Tech's
  Rank changes, the player shares the points out among its abilities again (every point placed);
  a Fixer's Haggle follows Operator.
- **New skills.** Add a **Language**, **Science**, **Local Expert**, **Martial Art** or
  **Instrument** (pick from the list or type your own), or any skill of your own (its name,
  category, STAT and whether it's Difficult), at Level 0 to spend on. Ones Cyberpunk RED's
  compendiums have come from there; Martial Arts are always Difficult. A skill added here can be
  taken off again while it has no levels.
- **Finding things.** Jump to a category, fold categories away, search (Enter goes to the
  matches and lights them up).
- **Compare Skills.** Size up every player's character (or everyone in the scene), as far as
  Perception + INT reads them: 6 for their threat, 10 for levels and character level (ranked by
  threat), 15 for their best skill (ranked by levels bought), 18 for their specialization.

## Patchwork

The city's social feed, in a window of its own: it isn't a tab of the home suite, and it isn't
tied to anyone's home. Open it with the **Patchwork** button in the Actors sidebar, the seedling
in the Token Controls toolbar, the **Neon At Home: Patchwork** macro, or
`game.modules.get("cpr-neon-at-home").api.patchwork()`. In the Night City 2070 book this is what
the Garden became when Ziggurat folded; a post is still a Patch.

Everything players do goes through the GM's client, which checks whose character and whose
account it is, so **Patchwork needs a GM online**. Untested at a live table.

**Accounts.** A character can have up to three. The first carries their name; the others are
**alts**, which other players see only as a handle (the GM always sees who is behind one). The GM
makes **NPC accounts** with any follower count. A handle is unique. An alt's owner and a
subscribers-only story are hidden in the window, not kept secret: Patchwork is one world setting
every client holds, so someone reading the world's data in the console can find both. An alt's
traction card is signed with the handle, and its roll card goes only to its owner and the GM.

**Patches.** Up to 500 characters and an optional picture, with replies and likes. A Patch can
ride a **trending topic** the GM has set and tag one of Neon Hub's factions. The GM can pin, hide
or delete any Patch and post as any NPC.

**Pictures.** The picture button opens Foundry's own file picker for anyone allowed to browse
files; whether they can upload there is Foundry's permission (on The Forge, Trusted Players can),
and the module never goes around it. Anyone else can paste a picture's address, unless the GM
turns that off, or post without one. Only image files are accepted (png, jpg, webp, gif, avif,
bmp, svg), from the world's storage or an http(s) address.

**Pushing a Patch** is the poster's roll for traction, once per Patch and once per account per
in-game week (Monday to Sunday), on the system's roll card. It is a **straight roll: 1d10 plus the bonuses below**,
with no STAT and no Skill level in it. A player sees **Push it** on their own character's Patch.
The GM sees it on every Patch: on a character's it is that character's roll, and on an NPC account
with no character behind it the GM names the NPC's own bonus and it is 1d10 + that + the Patch's
bonuses (an NPC's pushes aren't counted by the week, and it earns followers but no tips or
Reputation). The GM also has **Set traction** on every Patch, to rule how far it goes with no roll
at all.

- A **Rocker** adds their Charismatic Impact Rank, a **Media** their Credibility Rank (with both,
  the higher).
- **Skills add nothing by themselves.** One relevant, sensible Skill (Composition for the writing,
  Photography/Film for the shot, Wardrobe & Style for the look, Persuasion for the pitch, or
  whatever fits the Patch) can be rolled first as a **Complementary Check** (Core Rules, Chapter
  02): pushing asks, the Skill is rolled as the system rolls it, and at DV15 it gives +1. A
  Complementary Check a crewmate already made can be ticked instead. It doesn't stack, and a
  failed one only costs the bonus.

| Bonus | |
| --- | --- |
| Charismatic Impact or Credibility | + the Rank |
| A Complementary Check with a relevant Skill (DV15) | +1 |
| A Media's evidence in the Patch | +1 for one verifiable piece, +3 for more than four |
| Reputation | +1 per 3 points, up to +3 |
| Followers | +1 at 1,000, +2 at 10,000, +3 at 100,000 |
| Rides a trending topic | +2 |
| Has a picture | +1 |
| A Rocker's fans share it | +1 per fan group the account has made, up to +3 |
| Tags a faction the poster has Standing +4 or better, or −4 or worse, with | +1 (a hostile one sees it: the GM is told) |

| Total | | Worth |
| --- | --- | --- |
| under 17 | Sinks | nothing; a critical failure is ratioed and loses 1d10 × 50 followers, as many as a Noticed Patch gains |
| 17 (Professional) | Noticed | +1d10 × 50 followers |
| 21 (Heroic) | Trending | +1d10 × 500 followers |
| 24 (Incredible) | Viral | +1d10 × 5,000 followers, 1d6 × 50eb in tips, and a **+1 Reputation** button on the card for the GM; a Media's also runs on the City Wire |
| 29 (Legendary) | Breaks the Data Pool | +1d10 × 10,000 followers, the rest as Viral, and it becomes a story on the City Wire |

**A Rocker on Patchwork.** Charismatic Impact adds its Rank to the roll, and does three more things:

- **more pushes:** the account gets one more push a week for every 5 Ranks (two a week at Rank 5,
  three at Rank 10);
- **traction makes fans:** a Trending Patch wins a small group of fans and a Viral one or better
  a crowd, counted on the account as fan groups (the chip beside its followers);
- **fans share it:** each fan group adds +1 to the account's later pushes, up to +3.

**A Media on Patchwork.** Credibility adds its Rank to the roll: that bonus stands for the
Media's Audience, the readers the Rank already reaches (it is not a floor on the result). It does
three more things:

- **evidence:** pushing asks a Media what proof the Patch carries, counted as Publishing counts
  it: +1 for one verifiable piece, +3 for more than four;
- **the City Wire at Viral:** a Media's Patch becomes a story on the City Wire as soon as it goes
  viral, where anyone else's has to break the Data Pool;
- **Publish:** a Media has a **Publish** button on their own Patches (the GM on any Media's). It
  is the rulebook's Publishing roll: the GM's client rolls 1d10, with no LUCK, and the story is
  believed when the die doesn't beat the Media's Believability (2 in 10 at Rank 1-2, 3 at 3-4, 4
  at 5-6, 5 at 7-8, 6 at 9, 7 at 10), plus the evidence (+1 or +3), plus the Patch's traction (+1
  if it Trended, +2 if it went Viral or better), so push first. Once per Patch. The card names the
  audience the Rank reaches, and a whisper gives the GM the sum and, for a believed story, what the book
  says it can change. The Patch then wears a **Believed** or **Not believed** badge.

The dice for followers and tips are rolled in the chat card, where the poster's player also sees
Patchwork's notice to them ("Your Patch is trending"). The roll against the next DV and the
Reputation button are whispered to the GM in a message of their own. Reputation is never given
automatically. The rules are in the Core Rules (Chapter 14, *Patchwork: Pushing a Patch*), and
every number can be changed in the **Rules** view.

**Screamsheet feeds.** The GM makes feeds (a name, a blurb, a masthead picture, a price). The
**City Wire** is free and everyone reads it. Any other feed shows its headlines to everyone and
its stories to subscribers (a free feed with no DV is read by everyone, and subscribing only has
it mailed). A subscription is **50eb a month** by default (0 makes a feed free),
paid on subscribing and again when the month turns (Neon Hub's calendar, or 30 days of world time
without it); a character who can't pay loses it and is told. The rulebook's monthly Library Search
for each issue is skipped, as with FeedJack; a feed can instead have a **Library Search DV** to
find it once, when subscribing.

**City news.** Stories come from three places:

- **The GM writes one** on the News Desk (headline, story, byline, picture, which feed), or picks
  a **Quick story** (riot, raid, blackout, gang war, crash, killing, corporate move, weather) and
  fills in where and who. **Breaking** adds a chat card and mails every character.
- **The module writes one** when something happens, each kind with its own switch: a character's
  Faction Standing reaching Trusted or better, or Marked or worse; NCPD Heat reaching Wanted or
  worse; Reputation going up; a gig completed or failed; a headquarters lost or destroyed (all
  from Neon Hub); a security response arriving after an Alert, a chase ending, and Extreme
  Cyberpsychosis (from Neon Combat Manager); and a Patch that broke the Data Pool. Neon Hub 1.40.0
  and Neon Combat Manager 1.83.0 report these through hooks; with earlier versions Patchwork reads
  what they store instead. These wait on
  the **News Desk** for the GM to publish, edit or drop, unless the Rules say to publish straight
  away. A character is named only at Reputation 5 or more.
- **Neon Hub's screamsheets**: an issue published from its Journal is carried on a free feed named
  after its masthead.

**Friends and Night City Messenger.** Add another account as a friend; when they accept, the two
are friends. With Night City Messenger running (through its public API only):

- **friends swap numbers**: each gets the other's contact card in their Messenger contacts, their
  number shows on the profile, and a button opens a message to them. An alt never swaps, since the
  card would say who it is. An NPC account can carry a directory contact's id to hand out;
- a story on a feed is **mailed to its subscribers' Agents** (a breaking one to every character)
  from the feed's own directory contact, with an **Open in Patchwork** button under it;
- the first reply to your Patch, and a friend request, arrive as mail from Patchwork;
- Patchwork won't post from a **dead zone**.

Each of these has a switch in the Rules, and none of it happens without the Messenger.

## Trace & Heat, and quick netrunning

Quick netrunning on terminals and shards (Core Rules, Chapter 10, Part 3), worked with Night City
Messenger when it runs and on its own when it doesn't. Untested at a live table.

**Writing a program.** A Netrunner who builds (Interface 5, or below it in an upgraded Server
Room) has **Write a program** in the Downtime tab's Netrunner group. It is a Maker project like
Fabricate, with the same roll (TECH + Electronics/Security Tech + 1d10, plus the Server Room's
Interface), DV, time and Tech Materials by price. A failure halfway starts it over.

| Kind | Programs | Price |
| --- | --- | --- |
| Payload | Icebreaker, Skeleton Key, Scanner, Jammer, Wipe, Corrupt, Backdoor | 100eb (Premium) |
| Malware | Plant, Keylogger, Backdoor, ICE Trap, Logic Bomb | 500eb (Expensive) |
| Network | Worm, Tap, Blackout Bomb, Sniffer, Patch, Custom | 1,000eb (Very Expensive); Custom at the Price Category the GM gives it |

Malware other than a Plant takes one of the four triggers: a login, a date, someone doing a
named thing, or the user running hot. A Logic Bomb picks what it holds and a Worm what it carries.
A Backdoor can be built with admin rights and to last. Anything but a network program can be
disguised as a harmless file. The finished program is a shard in the maker's gear, and **the roll
that finished it is the DV to spot it** (pushing it is rolled against the target machine's DV: Messenger's own 9 unless the GM sets the shard's higher). With Messenger running, the GM's client
makes the shard a Messenger data shard with the program on it, as Messenger's own Workshop would
write it. Without Messenger it stays a gear item with the program written in its description.
Wipe and Corrupt are left for the GM to rule on, since the files they hit can't be picked at the
bench.

**The tracker (GM).** The **Heat** button in the Actors sidebar (or `api.heat.open()`) opens
**Trace & Heat**. Each character has Heat with each **owner** whose systems they've crossed:

- a Trace adds **+10** (minor), **+20** (major) or **+35** (hostile);
- Heat fades **10 a day** (Neon Hub's calendar, or real days without it);
- at **50** the owner is running hot on them, at **100** they know who the character is (that
  stays until the GM clears it). Each crossing is shown in the tracker and whispered to the GM once.

Per character, each owner gets a heat bar, a band and the jobs behind it. The GM can:

- add Heat with a note;
- **wipe your line** (take one job's Heat back off);
- set or clear the Heat;
- start a countdown for that character's player, on Messenger's HUD with the time shown or
  hidden, or as a whispered line without it, and clear it.

The **Owners** view renames owners and merges two names that turn out to be the same people (their
Heat adds up). The record is one world setting that only a GM's client writes.

**From Messenger.** With Messenger running, every trace it records as a failure adds Heat by itself,
on the active GM's client, each trace once, unless its Trace Consequences are off. The owner is the
terminal's organization (or its owner), else the network's name, else the shard's creator, else
**Unknown owner** for the GM to rename or merge. This listens to an internal Messenger event that
isn't part of its versioned API. If it isn't there or has changed, there is one console warning
and the tracker runs on the GM's buttons. The header says which.

**Terminals (GM).** The **Terminals** view makes a Messenger terminal with a name, an organization
and one account behind a lock grade:

| Grade | Interface DV | Electronics/Security Tech DV |
| --- | --- | --- |
| Street | 7 | 13 |
| Standard | 9 | 15 |
| Corporate | 12 | 17 |
| Black | 15 | 21 |

It has three tries and an hour's lockout. Files, mail and networks are added in Messenger.

**Players** see a band (Cold, Warm, Hot, Known) for each owner on the Cyberdeck tab, never the
number. Typing `heat` at a Messenger terminal's prompt shows their band with that machine's owner.
A setting hides both.

## Item settings (GM)

Every item sheet has a **Home** button for the GM, with Neon At Home's settings for that item:

- slot kind and cost, weight, and how much it adds to the weight limit;
- armor class (armor);
- bonus carry slots, *no armor* and *one per group* (carry gear like holsters and bags);
- where an armor upgrade fits, which classes, built-in effects, what it requires, bonus slots;
- benefit lines and *fixed* (weapon attachments);
- maintenance: what kind of gear it is, its malfunction table, and who looks after it;
- a blueprint's *Fabrication makes* item.

## Module settings

- **Character sheet buttons**: none (the default; use the macros), Home only, or Home,
  Biomonitor, Perks and Spend IP.
- **Carry & Weight Rules**: the carry slots per armor class, upgrade slots, slot costs, the weight
  limit and default weights, and your own Syndromes. Each table shows the spreadsheet's numbers
  and can be put back to them.
- **Carry slots**: a hard limit with a pop-up (the default; the GM can override), a warning, or off.
- **Weight limit**: show only, warn, or block players (encumbrance applies either way).
- **Apply armor upgrade bonuses**, **Vehicle bays without a home**, **Players can make custom
  attachments**, **Syndromes & Inspiration**, **Catharsis takes Humanity Loss first**.
- **Maintenance tab**, **Maintenance months** (Neon Hub's Rent Day, or monthly or weekly started by
  the GM), **Malfunction on a natural 1** (Damaged gear, also gear a month overdue, or never),
  **Lost hands drop what they hold**, **Lost limbs drop their cyberware**.
- **Salvage tables**: 2045 or 2070, or Neon Hub's lifestyle era (automatic).
- **Perk Tree**: the Perk System and its window, buttons and Downtime training.
- **Spend IP**, **Players can refund IP**, **Compare Skills** (every player's character, the
  scene, or off), and an **upgrade** and **refund sound**.
- **Cyberdeck tab**: the netrunner's quickhack suite, and the Deep Dive.
- **Paydata table**: the RollTable a cracked Data Cache rolls on (blank: the module's own).
- **Patchwork**: the social feed and its buttons. Its own numbers are in its **Rules** view.
- **Trace & Heat tracker**, **Heat from Messenger traces**, **Players see their Heat**, **Heat
  fade per day** (10), **Running hot at** (50) and **Known at** (100).
- **Downtime tab**, and what's only done in downtime: **Home stash**, **Weaponbench and armor
  upgrades**, **Vehicle Bay changes**, **Maintenance and repairs**.

## For macros and other modules

```js
const home = game.modules.get("cpr-neon-at-home").api;
home.open(actor, "bench");          // open a tab: loadout, bay, bench, maintenance, downtime
home.biomonitor(actor);             // open the Biomonitor window
home.downtime(actor);               // { active, source, label, total, spent, left } (minutes)
home.downtimeAction(actor, "rest", { days: 2 }); // do a downtime action (Maker work starts a project)
home.projects(actor);               // projects under way
home.workOnProject(actor, id, "all"); // put downtime in: "check", "all" or minutes
home.salvage(actor, { location: "badlands", category: "any" }); // a week of salvage
home.hauls(actor);                  // what salvage trips found, still to pick out
home.haulMaterials(actor, haulId, "premium"); // take Tech Materials out of a haul
home.stripForParts(actor, { [itemId]: 1 }, "premium", 1); // a Tech strips gear for materials
home.rig(actor);                    // the deck running, how it connects, its slots and what's slotted
home.slotIntoDeck(actor, itemId);   // slot a quickhack, Program or Hardware into it
home.deepDive(actor);               // open the Deep Dive window
home.dive(actor);                   // where they are in an architecture (null when not under)
home.generateArch({ difficulty: "uncommon", demon: "imp" }, { save: true }); // GM: roll one
home.addresses(actor);              // the addresses a character knows; addAddress / removeAddress(actor, archUuid)
home.createBoard("The Afterlife BBS"); // GM: a Bulletin Board; boardPost / boardTake / boardAttack / boardModerate
home.openCache(actor);              // what the cracked Data Cache they stand on holds; GM: resetCaches(item)
home.makeDatashard(actor, { name, what, worth, source }); // GM: a datashard (Night City Messenger's, when it's on)
home.diveRigs(actor);               // the rigs they can dive from (owned, the Headquarters' suite, a tub of ice)
home.jackIn(actor, archUuid, { rig: "chromeSurfer", band: 2, quiet: true }); // band: null on site, 0-5 remote; live: true alongside a fight
home.jackOut(actor, { unsafe: false });
home.diveLive(actor, true);         // GM: run the dive live (no downtime spent), or back on Dive Time
home.track(actor, targetActorId);   // Track another runner; home.inscribe(actor, { dv }) cuts a portal
home.cutPortal(archUuid, { floor: "a5", label: "Back door", close: true }); // GM: a portal of the GM's; gmPortals, closeGmPortal, gmPortalClosable
home.givePasskey(actor, passkey, crewmate); // the relay: an Inscribed passkey to a crewmate; home.closeBehind(actor) closes the portal they came in by
home.makerDomains(actor);           // tech, ripperdoc, cryo, chem (a Medtech's cooking), net (a Netrunner's building)
home.cookDrug(actor, drugItemUuid); // Fabricate a dose of a drug, poison or pharmaceutical
home.immunosuppress(medtech, patient); // give a dose of Immunosuppressant
home.blueprintCyberware(actor, itemId); // a Ripperdoc blueprints a real piece
home.downtimeAction(actor, "train", { skill: skillId, teacher: "professional" }); // also: source, art, market, bodysculpt
home.perkTree(actor);               // open the Perk Tree
home.perks(actor);                  // { owned, awards, points: { total, spent, available } }
home.buyPerk(actor, "decentShape"); // buy a perk (GM: { force, free })
home.buyPerk(actor, "darkUrge", { pick: { kind: "habit", habit: "gambling", drug: "Boost" } }); // or { kind: "drug", drug }
home.buyPerk(actor, "schoolOfOne", { pick: { kind: "form", form: "Gutter Waltz", moves: [{ name, text }] } }); // or { kind: "move", form, moves }
home.urge.state(actor);             // null without Dark Urge, else { on, fed, dosed, unfed, due, drug, dv, ... }
home.urge.week(actor, { giveIn });  // end the week and roll the itch (or give in); also feed(actor), impulse(actor), set(actor, pick)
home.awardPerkPoints(actor, 1, "Avenged the family"); // GM
home.spendIp(actor);                // open Spend IP
home.ipSummary(actor);              // { ip, spent, level, rank, bought, best, experts, special, threat, ... }
home.upgradeIp(actor, [skillId, roleId]); // one level each, no questions asked (refundIp too)
home.addRole(actor, "netrunner");   // a new Role at Rank 1 for 60 IP
home.addSkill(actor, { family: "martialArt", specialty: "Karate" }); // or { name, category, stat, difficulty }
home.show("loadout");               // GM: open it on every player's screen
home.measure(actor);                // { carry, weight }
home.bays(actor);                   // { slots, source, homeName }
home.psyche(actor);                 // tier, Syndromes, Catharsis...
home.awardInspiration(actor, 1);    // GM
home.giveInspiration();             // GM: 1 to each selected token's character, with a chat card
home.giveInspiration([actor], 2);   // GM: or to the Actors given; a negative number takes it back
home.maintenance(actor);            // gear, what it needs, where it stands
home.malfunction(actor, itemId);    // roll a malfunction (optionally: , "weapon")
home.setCondition(actor, itemId, "damaged"); // GM: "", "damaged", "destroyed", "dbr"
home.maintenanceCycle(actor);       // their month: { scheme, n, label, next, calendar }
home.newMaintenanceCycle();         // GM: next month (or week), when not following Rent Day
home.drop(actor, itemId);           // drop it where they stand
home.registerFeature({ id, icon, label, template, prepare, actions }); // add a tab
home.patchwork(actor);              // open Patchwork (posting as that character's account)
home.social.state();                // accounts, posts, feeds, subs, topics, friends, drafts
home.social.post(accountId, { text, image, topic, faction });
home.social.push(actor, postId, { complementary: "Composition" });  // the traction roll; a Skill to roll first (or true: already made)
home.social.publish(actor, postId, { evidence: 1 });  // a Media's Publishing roll (evidence 0, 1 or 2)
home.social.pushNpc(postId, base);  // GM: an NPC account with no character: 1d10 + base + the Patch's bonuses
home.social.setTraction(postId, "viral");  // GM: rule it, no roll ("" sinks it)
home.social.news({ feed, headline, text, image, breaking }); // GM: publish a story now
home.social.report("chase", { headline, text }); // GM: a story as the module writes them (held on the News Desk)
home.social.saveFeed({ name, blurb, price, dv }); // GM: a Screamsheet feed
home.social.show();                 // GM: open Patchwork on the players' screens
home.heat.open({ actor });          // GM: open Trace & Heat
home.heat.add(actor, { owner: "Arasaka", severity: "major", what, job }); // GM: or { amount }
home.heat.bands(actor);             // [{ owner, name, band, label }] (no numbers)
home.heat.set(actor, ownerId, 40);  // GM; also wipe(actor, ownerId, job), rename(ownerId, name), merge(fromId, intoId)
home.heat.countdown(actor, { title, minutes, hidden }); // GM; clearCountdown(actor)
home.heat.terminal({ name, org, grade: "corporate", username, password }); // GM: a Messenger terminal
```

New sub-features plug into the same window: see `scripts/apps/features.js`.

## Data

- Actor flags `cpr-neon-at-home.home` (stash, vehicles, bays) and `cpr-neon-at-home.psyche`
  (Syndromes, Catharsis, Inspiration).
- Item flag `cpr-neon-at-home.item` (the item settings above, plus condition, EMP, last
  maintained month and any malfunction). Actor flag `cpr-neon-at-home.maint` (the GM's Lifestyle
  for maintenance).
- Stashes are Cyberpunk RED container actors flagged `cpr-neon-at-home.stashOf`.
- Actor flag `cpr-neon-at-home.perks` (perks owned, awards, confirmations, starting Role ranks,
  kill count). Perk effects are Active Effects flagged `cpr-neon-at-home.perk`. Actor flag
  `cpr-neon-at-home.urge` is where a Dark Urge's week stands.
- World settings `cpr-neon-at-home.social` (all of Patchwork: accounts, posts, feeds, subscriptions,
  friends; written by the GM's client only) and `socialRules` (its numbers).
- Cyberpunk RED data it reads: equip state, armor locations, SP and penalty, installed items,
  upgrade modifiers, HP, wound state, Humanity, EMP, LUCK and critical injuries.

## Development

```bash
npm install
npm test             # rules, operations and template rendering against mock documents
npm run check        # syntax, JSON and localization keys
npm run preview      # render each tab to preview/ with a test character
npm run build:packs  # write the malfunction tables, then compile the compendiums from packs/_source
```

See [PUBLISHING.md](PUBLISHING.md) for releases.

## License

MIT. The Tektur font is under the SIL Open Font License (`fonts/Tektur-OFL.txt`).
Cyberpunk RED is a trademark of R. Talsorian Games; this is unofficial fan content.
