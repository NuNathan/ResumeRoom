import { afterEach, beforeEach } from "vitest";
import { BLOCKS } from "@/lib/pages";

/*
 * The test DOM has no layout, so a sheet's is faked: its content is `content` px tall, its
 * unbreakable pieces spread evenly down it. A US Letter page is 1,056px tall. Call at the top
 * of a test file (or describe block): it fakes before each test and puts things back after.
 */
export function fakeSheetLayout(content = 2000) {
  const restore: (() => void)[] = [];
  function fake<K extends keyof HTMLElement>(key: K, get: (el: HTMLElement) => unknown) {
    const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get() { return get(this); } });
    restore.push(() => (was ? Object.defineProperty(HTMLElement.prototype, key, was) : delete (HTMLElement.prototype as never)[key]));
  }
  /** The content box a sheet measures: the one right inside the article. */
  const isContent = (el: Element) => el.parentElement?.matches("article.sheet") ?? false;

  beforeEach(() => {
    fake("offsetHeight", (el) => (isContent(el) ? content : 0));
    fake("offsetParent", (el) => (isContent(el) ? document.body : null));
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (isContent(this)) return DOMRect.fromRect({ y: 0, width: 816, height: content });
      const sheet = this.closest("article.sheet");
      const blocks = sheet ? [...sheet.querySelectorAll(BLOCKS)] : [];
      const i = blocks.indexOf(this);
      if (i < 0) return DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
      const step = content / blocks.length;
      return DOMRect.fromRect({ y: i * step, width: 816, height: step - 4 });
    };
    restore.push(() => (Element.prototype.getBoundingClientRect = rect));
  });
  afterEach(() => {
    while (restore.length) restore.pop()!();
  });
}
