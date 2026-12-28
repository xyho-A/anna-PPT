import {untilStopped} from './queue.js';

async function* withDeadline(stream,signal) {
  if (signal) stream = untilStopped(stream,signal);
  const iterator = stream[Symbol.asyncIterator]?.() ?? stream[Symbol.iterator]();
  try {
    while (true) {
      let timer;
      let result;
      try {
        result = await Promise.race([iterator.next(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('等待 Anna 响应超时，未自动重试')), 90000);
        })]);
      } finally { clearTimeout(timer); }
      if (result.done) return;
      yield result.value;
    }
  } finally { iterator.return?.(); }
}

// The SDK reassembles rpc.stream by sequence. Never append the terminal copy twice.
export async function* tokens(stream, onBatch, signal) {
  let seen = '';
  for await (const frame of withDeadline(stream,signal)) {
    if (frame.event === 'error') throw Error(frame.message || 'Anna 生成失败');
    if (frame.event === 'model_token' && frame.text) {
      seen += frame.text;
      yield frame.text;
    }
    if (frame.event === 'complete') {
      if (!seen) onBatch?.();
      const final = frame.content?.text || seen;
      if (!final.startsWith(seen)) throw Error('流与最终内容不一致');
      if (final.length > seen.length) yield final.slice(seen.length);
      if (!final.trim()) throw Error('模型未返回内容');
      return;
    }
  }
  throw Error('生成流中断，已保存的页面可继续使用');
}

export function parse(text, label='大纲') {
  const json = text.trim().replace(/^\x60{3}(?:jsonl?|ndjson)?\s*/i,'').replace(/\x60{3}$/,'');
  try {
    return JSON.parse(json);
  } catch {
    // Repair trailing commas only outside quoted text.
    const clean = json.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g,m=>m===',' ? '' : m);
    try { return JSON.parse(clean); }
    catch { throw Error(label+'的 JSON 格式有误，未写入该项。'); }
  }
}

export class IncompletePage extends Error {}

// A token or newline need not end a page. Frame complete records before
// decoding them, including records in streamed arrays and common envelopes.
export async function* lines(stream,offset=0) {
  let record = '', quoted = false, escaped = false, count = 0;
  const stack = [];
  const label = ()=>'第 '+(offset+count+1)+' 步';
  let array = false, envelope = false;
  for await (const chunk of stream) {
    for (const ch of chunk) {
      if (!stack.length) {
        if (ch==='[' && !array) { array = true; continue; }
        if (ch===']' && array) { array = false; continue; }
        if (ch==='}' && envelope && !array) { envelope = false; continue; }
        if (ch!=='{') {
          if (array && !/[\s,]/.test(ch)) throw Error(label()+'需要完整的页面对象。');
          continue;
        }
      }
      record += ch;
      if (quoted) {
        if (escaped) escaped = false;
        else if (ch==='\\') escaped = true;
        else if (ch==='"') quoted = false;
        continue;
      }
      if (ch==='"') quoted = true;
      else if (ch==='{') stack.push('}');
      else if (ch==='[') {
        if (!array && stack.length===1 && /^\{\s*"(?:slides|steps|pages)"\s*:\s*\[$/.test(record)) {
          array = envelope = true;
          stack.pop();
          record = '';
        } else stack.push(']');
      } else if (ch==='}' || ch===']') {
        if (stack.pop()!==ch) throw Error(label()+'的括号不匹配，未写入该项。');
        if (!stack.length) {
          const row = parse(record,label());
          record = '';
          if (typeof row.step==='string' && /^\d+$/.test(row.step)) row.step = Number(row.step);
          count++;
          yield row;
        }
      }
    }
  }
  if (stack.length) throw new IncompletePage(label()+'的内容未接收完整，已保留之前保存的页面。');
  if (!count) throw Error('未收到可解析的页面内容，文稿未修改。');
}
