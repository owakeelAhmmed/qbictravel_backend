/**
 * Server-side allowlist HTML sanitizer & normalizer matching the frontend
 * `src/lib/rich-text-sanitizer.ts` policy. Applied strictly at persistence
 * boundaries for `Service.description`, `Service.metadata.itineraryContent`,
 * and `ServiceDraftRevision.draftData` rich-text fields without mutating
 * unrelated metadata fields or legacy plain-text descriptions.
 */

const DROP_WITH_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "textarea",
  "select",
  "button",
  "noscript",
  "svg",
  "math",
  "meta",
  "link",
  "head",
  "title",
  "xml",
  "o:p",
]);

const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link", "col", "area", "base", "wbr"]);
const BLOCK_TO_P_TAGS = new Set(["div", "section", "article", "blockquote", "tr", "address", "pre"]);
const ALLOWED_TAGS = new Set(["p", "br", "h2", "h3", "strong", "em", "u", "ul", "ol", "li", "a"]);

interface TextNode {
  kind: "text";
  text: string;
}

interface ElementNode {
  kind: "element";
  tag: string;
  attrs: Record<string, string>;
  children: AstNode[];
}

type AstNode = TextNode | ElementNode;

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&quot;/gi, '"')
    .replace(/&#34;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = rawAttrs.length;
  while (i < len) {
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    if (i >= len || rawAttrs[i] === "/") break;
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(rawAttrs[i])) i++;
    const name = rawAttrs.slice(nameStart, i).toLowerCase();
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    let value = "";
    if (i < len && rawAttrs[i] === "=") {
      i++;
      while (i < len && /\s/.test(rawAttrs[i])) i++;
      if (i < len && (rawAttrs[i] === '"' || rawAttrs[i] === "'")) {
        const quote = rawAttrs[i++];
        const valStart = i;
        while (i < len && rawAttrs[i] !== quote) i++;
        value = decodeBasicEntities(rawAttrs.slice(valStart, i));
        if (i < len && rawAttrs[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(rawAttrs[i])) i++;
        value = decodeBasicEntities(rawAttrs.slice(valStart, i));
      }
    }
    if (name) attrs[name] = value;
  }
  return attrs;
}

function tokenizeAndParse(html: string): ElementNode {
  const root: ElementNode = { kind: "element", tag: "root", attrs: {}, children: [] };
  const stack: ElementNode[] = [root];
  let i = 0;
  const len = html.length;
  let dropDepth = 0;
  let dropTagName = "";

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      if (dropDepth === 0) {
        const text = html.slice(i);
        if (text) stack[stack.length - 1].children.push({ kind: "text", text });
      }
      break;
    }
    if (lt > i && dropDepth === 0) {
      const text = html.slice(i, lt);
      if (text) stack[stack.length - 1].children.push({ kind: "text", text });
    }
    if (html.startsWith("<!--", lt)) {
      const endComment = html.indexOf("-->", lt + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const gt = html.indexOf(">", lt + 2);
      i = gt === -1 ? len : gt + 1;
      continue;
    }
    const gt = html.indexOf(">", lt + 1);
    if (gt === -1) {
      if (dropDepth === 0) {
        stack[stack.length - 1].children.push({ kind: "text", text: html.slice(lt) });
      }
      break;
    }
    const rawTag = html.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!rawTag) continue;

    const isClosing = rawTag.startsWith("/");
    const tagContent = isClosing ? rawTag.slice(1).trim() : rawTag;
    const isSelfClosing = !isClosing && rawTag.endsWith("/");
    const spaceIdx = tagContent.search(/[\s/]/);
    const tagName = (spaceIdx === -1 ? tagContent : tagContent.slice(0, spaceIdx)).toLowerCase();
    if (!tagName) continue;

    if (dropDepth > 0) {
      if (isClosing && tagName === dropTagName) {
        dropDepth--;
        if (dropDepth === 0) dropTagName = "";
      } else if (!isClosing && !isSelfClosing && tagName === dropTagName) {
        dropDepth++;
      }
      continue;
    }
    if (!isClosing && DROP_WITH_CONTENT_TAGS.has(tagName)) {
      if (!isSelfClosing && !VOID_TAGS.has(tagName)) {
        dropDepth = 1;
        dropTagName = tagName;
      }
      continue;
    }
    if (isClosing) {
      for (let s = stack.length - 1; s >= 1; s--) {
        if (stack[s].tag === tagName) {
          stack.length = s;
          break;
        }
      }
      continue;
    }
    const rawAttrs = spaceIdx === -1 ? "" : tagContent.slice(spaceIdx);
    const attrs = parseAttributes(rawAttrs);
    const node: ElementNode = { kind: "element", tag: tagName, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!isSelfClosing && !VOID_TAGS.has(tagName)) {
      stack.push(node);
    }
  }
  return root;
}

function sanitizeHref(rawHref?: string): { href: string; isExternal: boolean } | null {
  if (!rawHref) return null;
  const cleaned = rawHref.replace(/[\u0000-\u001F\u007F\s]+/g, "").trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://")) return { href: cleaned, isExternal: true };
  if (lower.startsWith("mailto:") || lower.startsWith("tel:")) return { href: cleaned, isExternal: false };
  if ((cleaned.startsWith("/") && !cleaned.startsWith("//")) || cleaned.startsWith("#")) {
    return { href: cleaned, isExternal: false };
  }
  return null;
}

function extractInlineSemantics(style?: string): { bold: boolean; italic: boolean; underline: boolean } {
  if (!style) return { bold: false, italic: false, underline: false };
  const lower = style.toLowerCase();
  const weightMatch = lower.match(/font-weight\s*:\s*([^;]+)/);
  let bold = false;
  if (weightMatch) {
    const w = weightMatch[1].trim();
    if (w === "bold" || w === "bolder" || (Number(w) >= 600 && Number.isFinite(Number(w)))) {
      bold = true;
    }
  }
  return {
    bold,
    italic: /font-style\s*:\s*italic/.test(lower),
    underline: /text-decoration(?:-line)?\s*:[^;]*underline/.test(lower),
  };
}

function normalizeTag(tag: string): string | null {
  if (tag === "h1" || tag === "h2") return "h2";
  if (tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") return "h3";
  if (tag === "b" || tag === "strong") return "strong";
  if (tag === "i" || tag === "em") return "em";
  if (tag === "u") return "u";
  if (ALLOWED_TAGS.has(tag)) return tag;
  if (BLOCK_TO_P_TAGS.has(tag)) return "p";
  return null;
}

function hasBlockChild(nodes: AstNode[]): boolean {
  for (const n of nodes) {
    if (n.kind === "element") {
      const mapped = normalizeTag(n.tag);
      if (mapped && ["p", "h2", "h3", "ul", "ol", "li"].includes(mapped)) return true;
      if (hasBlockChild(n.children)) return true;
    }
  }
  return false;
}

function isVisiblyEmpty(nodes: AstNode[]): boolean {
  for (const n of nodes) {
    if (n.kind === "text") {
      if (n.text.replace(/&nbsp;/gi, " ").replace(/\u00A0/g, " ").trim().length > 0) return false;
    } else if (n.kind === "element" && n.tag !== "br" && !isVisiblyEmpty(n.children)) {
      return false;
    }
  }
  return true;
}

function transformNodes(nodes: AstNode[]): AstNode[] {
  const out: AstNode[] = [];
  for (const node of nodes) {
    if (node.kind === "text") {
      out.push(node);
      continue;
    }
    const mappedTag = normalizeTag(node.tag);
    const semantics = extractInlineSemantics(node.attrs.style);
    const normalizedChildren = transformNodes(node.children);

    if (!mappedTag) {
      let wrapped = normalizedChildren;
      if (semantics.underline && !isVisiblyEmpty(wrapped)) wrapped = [{ kind: "element", tag: "u", attrs: {}, children: wrapped }];
      if (semantics.italic && !isVisiblyEmpty(wrapped)) wrapped = [{ kind: "element", tag: "em", attrs: {}, children: wrapped }];
      if (semantics.bold && !isVisiblyEmpty(wrapped)) wrapped = [{ kind: "element", tag: "strong", attrs: {}, children: wrapped }];
      out.push(...wrapped);
      continue;
    }
    if (mappedTag === "br") {
      out.push({ kind: "element", tag: "br", attrs: {}, children: [] });
      continue;
    }
    if (mappedTag === "p" && hasBlockChild(normalizedChildren)) {
      out.push(...normalizedChildren);
      continue;
    }
    if (isVisiblyEmpty(normalizedChildren)) continue;

    if (mappedTag === "a") {
      const safe = sanitizeHref(node.attrs.href);
      if (!safe) {
        out.push(...normalizedChildren);
        continue;
      }
      const linkAttrs: Record<string, string> = { href: safe.href };
      if (safe.isExternal) {
        linkAttrs.target = "_blank";
        linkAttrs.rel = "noopener noreferrer";
      }
      out.push({ kind: "element", tag: "a", attrs: linkAttrs, children: normalizedChildren });
      continue;
    }

    let finalChildren = normalizedChildren;
    if (mappedTag !== "strong" && mappedTag !== "h2" && mappedTag !== "h3" && semantics.bold) {
      finalChildren = [{ kind: "element", tag: "strong", attrs: {}, children: finalChildren }];
    }
    if (mappedTag !== "em" && semantics.italic) {
      finalChildren = [{ kind: "element", tag: "em", attrs: {}, children: finalChildren }];
    }
    if (mappedTag !== "u" && semantics.underline) {
      finalChildren = [{ kind: "element", tag: "u", attrs: {}, children: finalChildren }];
    }
    out.push({ kind: "element", tag: mappedTag, attrs: {}, children: finalChildren });
  }

  const collapsed: AstNode[] = [];
  let brRun = 0;
  for (const item of out) {
    if (item.kind === "element" && item.tag === "br") {
      brRun++;
      if (brRun <= 2) collapsed.push(item);
    } else {
      brRun = 0;
      collapsed.push(item);
    }
  }
  return collapsed;
}

function serializeNodes(nodes: AstNode[]): string {
  let html = "";
  for (const node of nodes) {
    if (node.kind === "text") {
      html += node.text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      continue;
    }
    if (node.tag === "br") {
      html += "<br>";
      continue;
    }
    const attrStr = Object.entries(node.attrs)
      .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
      .join("");
    html += `<${node.tag}${attrStr}>${serializeNodes(node.children)}</${node.tag}>`;
  }
  return html;
}

export function sanitizeRichTextHtml(value: string): string {
  if (!value) return "";
  // Preserve legacy plain-text descriptions as-is
  if (!/<[a-z][\s\S]*>/i.test(value)) {
    return value;
  }
  const ast = tokenizeAndParse(value.trim());
  const normalized = transformNodes(ast.children);
  return serializeNodes(normalized).trim();
}

/**
 * Sanitizes ONLY `description` and `metadata.itineraryContent` on a service or
 * draft-revision payload, leaving all other fields and metadata untouched.
 */
export function sanitizeServiceRichTextPayload<T extends Record<string, any>>(
  payload: T
): T {
  const next: Record<string, any> = { ...payload };
  if (typeof next.description === "string") {
    next.description = sanitizeRichTextHtml(next.description);
  }
  if (next.metadata && typeof next.metadata === "object" && !Array.isArray(next.metadata)) {
    const meta = { ...next.metadata };
    if (typeof meta.itineraryContent === "string") {
      meta.itineraryContent = sanitizeRichTextHtml(meta.itineraryContent);
    }
    next.metadata = meta;
  }
  return next as T;
}
