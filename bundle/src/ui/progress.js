export function progress({phase,steps,done,batch,failedAt,plan}) {
  if (phase === 'failed') {
    if (failedAt === 'planning') return '规划失败 · 文稿未修改';
    if (failedAt === 'loading') return '文稿加载失败';
    return done < steps.length ? '任务未完成 · 剩余 '+(steps.length-done)+' 步' : '任务异常 · 已保存 '+done+' 项修改';
  }
  return ({
    planning:'正在规划…', review:(plan?.planRevision ? '已编辑' : '可直接编辑')+' · '+(plan?.draft.length ?? steps.length)+' 步', approved:'规划已就绪',
    writing:'正在制作 · 已保存 '+done+' / '+steps.length,
    complete:(batch ? '✓ 已批量完成 ' : '✓ 已完成 ')+done+' 项修改', interrupted:'任务中断 · 已保存 '+done+' 项操作',
    stopping:'正在停止…', stopped:'已停止 · 保留 '+done+' 项操作', saving:'正在保存页面…',
    unsaved:'等待保存'
  })[phase] || '';
}
