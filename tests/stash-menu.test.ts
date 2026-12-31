import { describe, expect, it } from "vitest";
import { renderStashMenu } from "../src/adapters/stash-menu";
import type { SceneSession, SceneState } from "../src/core/scene-session";

interface Item {
  title: string;
  selected: boolean;
  items: Item[];
  addSubMenuItem(item: Item): Item;
}

/** Items are frozen, as writing to one after creation can abort IINA. */
function fakeMenu() {
  let added: Item[] = [];
  return {
    item(title: string, _action?: () => void, options?: { selected?: boolean }): Item {
      const items: Item[] = [];
      return Object.freeze({
        title,
        selected: options?.selected ?? false,
        items,
        addSubMenuItem(child: Item) {
          items.push(child);
          return this;
        },
      });
    },
    addItem: (item: Item) => added.push(item),
    removeAllItems: () => (added = []),
    forceUpdate: () => undefined,
    added: () => added,
  };
}

const selected = (items: Item[]): string[] =>
  items.flatMap((i) => [...(i.selected ? [i.title] : []), ...selected(i.items)]);

describe("renderStashMenu", () => {
  it("replaces the menu to show the current scene, without writing to old items", () => {
    const menu = fakeMenu();
    const render = (scene: SceneState | null) =>
      renderStashMenu(menu as unknown as IINA.API.Menu, {} as SceneSession, scene);
    render(null);
    expect(selected(menu.added())).toEqual([]);
    render({ id: "1", rating100: 80, oCounter: 0, organized: true });
    expect(menu.added()).toHaveLength(1);
    expect(selected(menu.added())).toEqual(["★★★★", "Organized"]);
  });
});
