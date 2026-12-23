// Lets a path in an uncoloured code block wrap after a slash on a phone, as the design has it. A <wbr>
// is no text, so what the copy button copies is unchanged.
export interface Node {
  type: string;
  value?: string;
  tagName?: string;
  properties?: object;
  children?: Node[];
}

// Inside a word only: a command such as /phaseproof:build, or the two slashes of an address, stay whole.
const AFTER_SLASH = /(?<=[^\s/]\/)(?=[^\s/\d])/;

export function breakAfterSlashes(node: Node): void {
  node.children = (node.children ?? []).flatMap((child) => {
    if (child.type !== 'text') {
      breakAfterSlashes(child);
      return [child];
    }
    return child.value!.split(AFTER_SLASH).flatMap((value, index) => {
      const text: Node = { type: 'text', value };
      return index === 0 ? [text] : [{ type: 'element', tagName: 'wbr', properties: {}, children: [] }, text];
    });
  });
}
