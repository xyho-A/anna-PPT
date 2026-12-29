import {request} from './prompts.js';
import {tokens, lines, parse} from './events.js';
import {samplePlan, sampleStream} from './sample.js';

export function session(host) {
  return {
    async plan(input, deck, signal, revision) {
      if (host.offline) {
        if (revision && (deck.slides.length || !/\d+\s*页/.test(revision.direction)))
          throw Error('本地样本仅支持调整新稿页数，例如“改为 3 页”。');
        return samplePlan(revision?.direction ?? input, deck);
      }
      let text = '';
      for await (const part of tokens(host.stream(request('plan', input, deck,undefined,0,revision)), null, signal)) text += part;
      const plan = parse(text);
      if (!deck.slides.length && Array.isArray(plan)) return plan;
      return {steps:plan?.steps ?? (!deck.slides.length ? plan?.slides : undefined),question:plan?.question};
    },
    execute(input, deck, steps, onBatch, signal, offset=0, direction='') {
      if (steps.every(s => s.method === 'delete_slide')) {
        return steps.map((_, i) => ({step:i+1,blocks:[]}));
      }
      const plan = steps.map(({method,page,title,goal},i)=>({
        step:i+1,method,page,brief:goal.startsWith(title) ? goal : title+'\n'+goal
      }));
      return lines(host.offline ? sampleStream(steps) : tokens(host.stream(request('execute', input, deck, plan, offset,{direction})), onBatch, signal),offset);
    }
  };
}
