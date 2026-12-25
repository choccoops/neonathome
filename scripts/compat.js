/**
 * Foundry paths, in one place. Foundry v13 only: every class is read from its `foundry.*` home, so
 * nothing else in the module touches a global that is on its way out.
 */
export const Compat = {
  get DialogV2() {
    return foundry.applications.api.DialogV2;
  },

  /** `.implementation`: the class in use, which hosts like The Forge swap for their own. */
  get FilePicker() {
    return foundry.applications.apps.FilePicker.implementation;
  },

  get TextEditor() {
    return foundry.applications.ux.TextEditor.implementation;
  },

  get ImagePopout() {
    return foundry.applications.apps.ImagePopout;
  },

  get FormDataExtended() {
    return foundry.applications.ux.FormDataExtended;
  },

  renderTemplate(path, data) {
    return foundry.applications.handlebars.renderTemplate(path, data);
  },

  loadTemplates(paths) {
    return foundry.applications.handlebars.loadTemplates(paths);
  },

  getDragEventData(event) {
    return this.TextEditor.getDragEventData(event);
  },

  /** First active GM, the one who runs requests. */
  get activeGM() {
    return game.users.activeGM ?? game.users.find((u) => u.isGM && u.active) ?? null;
  }
};
