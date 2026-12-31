import type { SceneSession, SceneState } from "../core/scene-session";

/**
 * Builds the Plugin menu from scratch for the current scene.
 *
 * Items are never changed after creation: IINA keeps an unowned reference from each item to its
 * native menu entry, and assigning `selected` once that entry has been released aborts the app.
 */
export function renderStashMenu(
  menu: IINA.API.Menu,
  session: SceneSession,
  scene: SceneState | null,
): void {
  const stash = menu.item("Stash");
  const rating = menu.item("Rating");
  for (const stars of [1, 2, 3, 4, 5]) {
    rating.addSubMenuItem(
      menu.item("★".repeat(stars), () => void session.setRating(stars), {
        selected: scene?.rating100 === stars * 20,
      }),
    );
  }
  rating.addSubMenuItem(menu.item("Clear", () => void session.setRating(0)));
  stash.addSubMenuItem(rating);
  stash.addSubMenuItem(menu.item("Add to O-counter", () => void session.changeOCounter(1)));
  stash.addSubMenuItem(menu.item("Remove from O-counter", () => void session.changeOCounter(-1)));
  stash.addSubMenuItem(
    menu.item("Organized", () => void session.toggleOrganized(), {
      selected: scene?.organized ?? false,
    }),
  );
  menu.removeAllItems();
  menu.addItem(stash);
  menu.forceUpdate();
}
