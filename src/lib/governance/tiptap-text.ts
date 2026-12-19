type TiptapNode = {
  type?: string;
  text?: string;
  content?: TiptapNode[];
};

const BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "listItem",
  "blockquote",
  "codeBlock",
]);

/** Plain text of a Tiptap JSON document, blocks separated by blank lines. */
export function tiptapPlainText(doc: unknown): string {
  const blocks: string[] = [];

  const inline = (node: TiptapNode): string => {
    if (node.type === "text") return node.text ?? "";
    if (node.type === "hardBreak") return "\n";
    return (node.content ?? []).map(inline).join("");
  };

  const walk = (node: TiptapNode) => {
    if (node.type && BLOCK_TYPES.has(node.type)) {
      const hasNestedBlocks = (node.content ?? []).some(
        (child) => child.type && BLOCK_TYPES.has(child.type),
      );
      if (!hasNestedBlocks) {
        const text = inline(node).trim();
        if (text) blocks.push(text);
        return;
      }
    }
    for (const child of node.content ?? []) walk(child);
  };

  if (doc && typeof doc === "object") walk(doc as TiptapNode);
  return blocks.join("\n\n");
}

export function hasTiptapContent(doc: unknown): boolean {
  return tiptapPlainText(doc).length > 0;
}
