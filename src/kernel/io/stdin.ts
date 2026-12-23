import type { Readable } from 'node:stream';

// Not `text()` from node:stream/consumers: it drops a byte order mark, which changes the verdict
// on such input.
export const readAll = async (stream: Readable): Promise<string> => {
  stream.setEncoding('utf8');
  const chunks: string[] = [];
  for await (const chunk of stream) chunks.push(String(chunk));
  return chunks.join('');
};
