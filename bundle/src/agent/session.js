import {request} from './prompts.js';
import {tokens, lines, parse} from './events.js';
import {samplePlan, sampleStream} from './sample.js';

export function session(host) {
  return {
    async plan(input, deck, signal) {
      if (host.offline) return samplePlan(input, deck);
      let text = '';
      for await (const part of tokens(host.stream(request('plan', input, deck)), null, signal)) text += part;
      const plan = parse(text);
      if (!deck.slides.length && Array.isArray(plan)) return plan;
      return plan?.steps ?? (!deck.slides.length ? plan?.slides : undefined);
    },
    execute(input, deck, steps, onBatch, signal, offset=0) {
      if (steps.every(s => s.method === 'delete_slide')) {
        return steps.map((_, i) => ({step:i+1,blocks:[]}));
      }
      const plan = steps.map(({method,page,title,goal},i)=>({
        step:i+1,method,page,brief:goal.startsWith(title) ? goal : title+'\n'+goal
      }));
      return lines(host.offline ? sampleStream(steps) : tokens(host.stream(request('execute', input, deck, plan, offset)), onBatch, signal),offset);
    }
  };
}
