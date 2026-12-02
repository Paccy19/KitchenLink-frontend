/**
 * Shows the page in Kinyarwanda without changing any component: every piece
 * of English text on screen (and placeholders, tooltips, screen-reader labels)
 * that is in the dictionary is swapped for its Kinyarwanda, and swapped back
 * when the person switches to English. Text the dictionary doesn't know (a
 * dish name, a kitchen's own words) stays as it is.
 *
 * React keeps working normally: when it changes a text, the new text is
 * translated again. Mark anything that must never be translated (a code, a
 * name typed by someone) with `data-no-translate`.
 */
const ATTRIBUTES = ['placeholder', 'aria-label', 'title'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'svg', 'SVG']);

export function createTranslator({ phrases, patterns = [], onMissing = null }) {
  const lookup = new Map(Object.entries(phrases).map(([en, rw]) => [en.trim().replace(/\s+/g, ' '), rw]));
  const originals = new WeakMap(); // text node -> its English
  const attrOriginals = new WeakMap(); // element -> { attr: English }
  let observer = null;
  let busy = false;

  const translate = (english) => {
    const key = english.trim().replace(/\s+/g, ' ');
    if (!key || !/[A-Za-z]/.test(key)) return null;
    const exact = lookup.get(key);
    if (exact !== undefined) return exact;
    for (const [re, to] of patterns) {
      const m = key.match(re);
      if (m) return typeof to === 'function' ? to(m, translate) : key.replace(re, to);
    }
    if (onMissing) onMissing(key);
    return null;
  };

  const skipped = (node) => {
    for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
      if (SKIP_TAGS.has(el.tagName) || el.hasAttribute?.('data-no-translate') || el.isContentEditable) return true;
    }
    return false;
  };

  const doText = (node) => {
    const current = node.nodeValue;
    if (!current || !current.trim()) return;
    const known = originals.get(node);
    // React changed the text since we translated it: start again from its new English.
    const english = known && (current === known.rw ? known.en : current);
    const source = english || current;
    const rw = translate(source);
    if (rw === null) {
      if (known && current === known.rw) node.nodeValue = known.en;
      originals.delete(node);
      return;
    }
    const lead = source.match(/^\s*/)[0];
    const tail = source.match(/\s*$/)[0];
    const next = `${lead}${rw}${tail}`;
    originals.set(node, { en: source, rw: next });
    if (current !== next) node.nodeValue = next;
  };

  const doAttrs = (el) => {
    for (const attr of ATTRIBUTES) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      const saved = attrOriginals.get(el) || {};
      const english = saved[attr] && value === saved[attr].rw ? saved[attr].en : value;
      const rw = translate(english);
      if (rw === null) continue;
      saved[attr] = { en: english, rw };
      attrOriginals.set(el, saved);
      if (value !== rw) el.setAttribute(attr, rw);
    }
  };

  const walk = (root) => {
    if (!root || skipped(root)) return;
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1) return;
    doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && (SKIP_TAGS.has(n.tagName) || n.hasAttribute('data-no-translate')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.nodeType === 3) doText(n);
      else doAttrs(n);
    }
  };

  const restore = (root) => {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = tw.currentNode; n; n = tw.nextNode()) {
      if (n.nodeType === 3) {
        const known = originals.get(n);
        if (known && n.nodeValue === known.rw) n.nodeValue = known.en;
        originals.delete(n);
      } else if (n.nodeType === 1) {
        const saved = attrOriginals.get(n);
        if (saved) for (const [attr, { en, rw }] of Object.entries(saved)) if (n.getAttribute(attr) === rw) n.setAttribute(attr, en);
        attrOriginals.delete(n);
      }
    }
  };

  return {
    translate,
    start(root = document.body) {
      walk(root);
      observer = new MutationObserver((mutations) => {
        if (busy) return;
        busy = true;
        try {
          for (const m of mutations) {
            if (m.type === 'characterData') doText(m.target);
            else if (m.type === 'attributes') doAttrs(m.target);
            else m.addedNodes.forEach((n) => walk(n));
          }
        } finally {
          busy = false;
        }
      });
      observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
    },
    stop(root = document.body) {
      observer?.disconnect();
      observer = null;
      restore(root);
    },
  };
}
