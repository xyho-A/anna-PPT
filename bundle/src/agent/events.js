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

export function parse(text) {
  try {
    return JSON.parse(text.trim().replace(/^\x60{3}(?:jsonl?|ndjson)?\s*/i,'').replace(/\x60{3}$/,''));
  } catch {
    throw Error('生成内容格式不完整，请缩短要求后重新提交');
  }
}

export async function* lines(stream) {
  let rest = '';
  for await (const chunk of stream) {
    const rows = (rest + chunk).split('\n');
    rest = rows.pop();
    for (const row of rows) {
      if (row.trim() && !row.trim().startsWith('\x60\x60\x60')) yield parse(row);
    }
  }
  if (rest.trim() && rest.trim() !== '\x60\x60\x60') yield parse(rest);
}
