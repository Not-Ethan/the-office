// Extract Claude's most recent assistant text turn from a session transcript JSONL.
// Format (verified against a real transcript): one JSON object per line; an assistant
// entry is { type: "assistant", isSidechain?, message: { role: "assistant",
// content: [ {type:"text",text}, {type:"thinking",...}, {type:"tool_use",...} ] } }.

import { readFileSync } from 'node:fs';

export function latestAssistantText(transcriptPath) {
  let raw;
  try {
    raw = readFileSync(transcriptPath, 'utf8');
  } catch {
    return null;
  }
  const lines = raw.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type !== 'assistant' || e.isSidechain === true) continue;
    const content = e.message && Array.isArray(e.message.content) ? e.message.content : [];
    const text = content.filter((b) => b && b.type === 'text').map((b) => b.text).join('').trim();
    if (text) return text;
  }
  return null;
}
