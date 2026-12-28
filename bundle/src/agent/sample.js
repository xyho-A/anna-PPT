import {paginate} from '../deck/layout.js';

// Deliberately deterministic. This file never imports the Anna runtime.
const sample = [
  ['cover','城市骑行计划','面向团队说明这次活动的主题，营造轻松、适合新手参与的氛围。',['从周末体验到日常通勤，让自行车成为短途出行的第一选择']],
  ['points','骑行者最关心的三件事','从骑行者的角度说明路线安全、停车和换乘体验，帮大家提前做好准备。',['路线安全：优先选择有独立车道的路段','停车便利：把停放点布置在地铁口和办公区附近','体验连贯：用清晰的路标连接骑行与公共交通']],
  ['compare','两种路线，各有侧重','对比两种路线适合的场景，说明如何根据时间与沿途环境做选择。',['通勤线｜串联住宅、地铁和办公区，减少绕行与等待。','休闲线｜沿河岸连接公园与街区，增加补给和休息点。']],
  ['points','从一条示范路线开始','给出路线试骑的行动顺序，说明如何根据沿途反馈调整安排。',['踏勘路线，标记易发生冲突的路口','邀请沿线居民参加试骑，收集体验反馈','根据反馈优化标识与停车点，再扩大试点']],
  ['closing','下一站，一起出发','用一个明确的下一步行动收尾，邀请团队成员参加试骑。',['本周确定试点路线，招募首批体验骑手。']]
];

export function samplePlan(input, deck) {
  if (!deck.slides.length) {
    const count = Math.max(1, Math.min(20, Number(input.match(/(\d+)\s*页/)?.[1] || 5)));
    return Array.from({length:count}, (_, i) => {
      const [,title,goal] = sample[i === 0 ? 0 : i === count-1 ? 4 : 1+(i-1)%3];
      return {action:'add',page:0,layout:'auto',title,goal};
    });
  }
  const action = /删除|删掉/.test(input) ? 'delete' : /添加|增加|新增|追加/.test(input) ? 'add' : 'update';
  const requested = Number(input.match(/第\s*(\d+)\s*页/)?.[1]);
  const page = requested ? (paginate(deck).slides[requested-1]?.source ?? requested-1)+1 : deck.slides.length;
  const [layout,title,goal] = sample[/对比/.test(input) ? 2 : /结论/.test(input) ? 4 : 1];
  return [{action,page,layout:/对比|结论/.test(input) ? layout : 'auto',title,goal:action === 'delete' ? '移除此页' : goal}];
}

// Hand-authored composition exercises the same interpreter as streamed designs.
const rideCover = {
  bg:'162F41',
  art:[
    ['rect',60,80,90,8,'FFB652'],
    ['ellipse',598,72,278,278,'FFB652'],
    ['ellipse',638,112,198,198,'162F41'],
    ['ellipse',506,226,232,232,'70DEBC'],
    ['ellipse',537,257,170,170,'162F41'],
    ['rect',60,458,816,2,'70DEBC']
  ],
  boxes:[[60,115,436,140,66,'FFFFFF',1],[60,272,405,135,25,'ADECD9',0]]
};

export async function* sampleStream(steps) {
  for (const [i, step] of steps.entries()) {
    await new Promise(resolve => setTimeout(resolve, 370));
    const match = sample.find(([,title,goal]) => goal === step.goal || title+'\n'+goal === step.goal);
    const routes = /三种|三条|难度/.test(step.goal);
    const layout = step.layout === 'auto' ? match?.[0] || (routes || /对比/.test(step.goal) ? 'compare' : 'points') : step.layout;
    // Only authored examples are available offline. Never paste a brief into the body.
    const example = match ?? sample.find(s=>s[0] === layout);
    const blocks = routes ? [
      '新手 · 滨河慢行线，路面平缓，在公园入口集合补水。',
      '进阶 · 城区环线，沿途经过街区和绿道，可在广场休整。',
      '挑战 · 山地爬坡线，适合有经验的骑手，出发前确认补给点。'
    ] : example[3];
    const title = routes ? '三条路线，按经验选择' : step.title;
    const design = layout==='cover' && !routes ? rideCover : undefined;
    yield JSON.stringify({step:i+1,title,layout,blocks,design}) + '\n';
  }
}
