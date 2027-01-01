// Hooks that stop when a listener returns false: Foundry (and Cyberpunk RED, and the modules this one works with)
// call these with Hooks.call, so an arrow that returns an expression can cancel something by accident
// (`(doc) => doc.isOwner && f(doc)` cancels it for everyone who isn't the owner).
const STOPPABLE = [
  /^pre(Create|Update|Delete)[A-Z]/, /^preImportAdventure$/, /^preMoveToken$/, /^paste[A-Z]/, /^hotReload$/, /^hotbarDrop$/,
  /^drop(ActorSheet|RollTableSheet|Canvas)Data$/, /^chat(Input|Message|Bubble|BubbleHTML)$/, /^applyActiveEffect$/, /^modifyTokenAttribute$/,
  /^(deal|pass|return)Cards$/, /^canvasReady$/, /^configureCanvasEnvironment$/, /^activateNote$/,
  /^item-piles-pre/, /\.(ConflictDetected|OverrideLost)$/
];
const isStoppable = (name) => STOPPABLE.some((re) => re.test(name));

/**
 * Listeners on those hooks written as an arrow with no body of its own: [{ line, hook }]. An async one is safe (it
 * returns a promise), and so is one that returns nothing (`void f()`). One that means to cancel says so with
 * `stoppable-ok` in a comment on its line or the line above. A hook whose name is only known when it runs is
 * skipped, unless the name's fixed part says enough (`preUpdate${type}`).
 */
export function looseListeners(src) {
  const out = [];
  const lines = src.split("\n");
  for (const m of src.matchAll(/Hooks\.(?:on|once)\(\s*(["'`])((?:(?!\1).)+)\1\s*,\s*(async\s+)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[\w$]+)\s*=>\s*(\{|void\b)?/g)) {
    const [whole, , name, isAsync, safe] = m;
    if (isAsync || safe || !isStoppable(name.replace(/\$\{[^}]*\}/g, "X"))) continue;
    const line = src.slice(0, m.index + whole.length).split("\n").length;
    const first = src.slice(0, m.index).split("\n").length;
    if (lines.slice(Math.max(0, first - 2), line).some((l) => l.includes("stoppable-ok"))) continue;
    out.push({ line: first, hook: name });
  }
  return out;
}
