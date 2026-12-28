// Deliberately deterministic. This file never imports the Anna runtime.
const sample = [
  ['cover','城市骑行计划','明确项目目标与范围',['从周末体验到日常通勤，让自行车成为短途出行的第一选择']],
  ['points','骑行者最关心的三件事','梳理出行痛点',['路线安全：优先选择有独立车道的路段','停车便利：把停放点布置在地铁口和办公区附近','体验连贯：用清晰的路标连接骑行与公共交通']],
  ['compare','两种路线，各有侧重','对比通勤与休闲场景',['通勤线｜串联住宅、地铁和办公区，减少绕行与等待。','休闲线｜沿河岸连接公园与街区，增加补给和休息点。']],
  ['points','从一条示范路线开始','拆解试点节奏',['踏勘路线，标记易发生冲突的路口','邀请沿线居民参加试骑，收集体验反馈','根据反馈优化标识与停车点，再扩大试点']],
  ['closing','下一站，一起出发','明确下一步行动',['本周确定试点路线，招募首批体验骑手。']]
];

export function samplePlan(input, deck) {
  if (!deck.slides.length) {
    const count = Math.max(1, Math.min(20, Number(input.match(/(\d+)\s*页/)?.[1] || 5)));
    return Array.from({length:count}, (_, i) => {
      const [layout,title,goal] = sample[i === 0 ? 0 : i === count-1 ? 4 : 1+(i-1)%3];
      return {action:'add',page:0,layout,title,goal};
    });
  }
  const action = /删除|删掉/.test(input) ? 'delete' : /添加|增加|新增|追加/.test(input) ? 'add' : 'update';
  const page = Number(input.match(/第\s*(\d+)\s*页/)?.[1] || deck.slides.length);
  const [layout,title,goal] = sample[/对比/.test(input) ? 2 : /结论/.test(input) ? 4 : 1];
  return [{action,page,layout,title,goal:action === 'delete' ? '移除此页' : goal}];
}

export async function* sampleStream(steps) {
  for (const [i, step] of steps.entries()) {
    await new Promise(resolve => setTimeout(resolve, 370));
    const match = sample.find(([layout,,goal]) => layout === step.layout && goal === step.goal);
    const parts = step.goal.split(/[；;\n]+/).map(s => s.trim()).filter(Boolean);
    const limit = step.layout === 'compare' ? 56 : step.layout === 'cover' ? 52 : 46;
    const count = step.layout === 'points' ? 4 : step.layout === 'cover' ? 1 : 2;
    const blocks = match ? [...match[3]] : parts.slice(0,count).map(p => p.slice(0,limit));
    if (['points','compare'].includes(step.layout) && blocks.length < 2) blocks.push(step.title);
    yield JSON.stringify({step:i+1, blocks}) + '\n';
  }
}
