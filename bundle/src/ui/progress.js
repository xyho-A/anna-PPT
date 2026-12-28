export function progress({phase,steps,done,batch}) {
  return ({
    planning:'正在规划…', review:'请确认规划 · '+steps.length+' 步', approved:'规划已就绪',
    writing:'正在制作 · 已保存 '+done+' / '+steps.length,
    complete:(batch ? '✓ 已批量完成 ' : '✓ 已完成 ')+done+' 项修改', interrupted:'任务中断 · 已保存 '+done+' 项操作',
    unsaved:'等待保存',failed:'任务未完成 · 剩余 '+(steps.length-done)+' 步'
  })[phase] || '';
}
