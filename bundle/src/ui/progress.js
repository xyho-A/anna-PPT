export function progress({phase,steps,done,batch,failedAt,plan,continuing}) {
  if (phase === 'failed') {
    if (failedAt === 'planning') return '规划失败 · 文稿未修改';
    if (failedAt === 'loading') return '文稿加载失败';
    return done < steps.length ? '任务未完成 · 剩余 '+(steps.length-done)+' 步' : '任务异常 · 已保存 '+done+' 项修改';
  }
  return ({
    planning:'正在规划…', replanning:'正在根据补充要求调整大纲…',
    review:'规划 · '+(plan?.draft.length ?? steps.length)+' 项', approved:'规划已就绪',
    writing:(continuing ? '正在自动续写' : '正在制作')+' · 已保存 '+done+' / '+steps.length,
    complete:(batch ? '✓ 已批量完成 ' : '✓ 已完成 ')+done+' 项修改', interrupted:'任务中断 · 已保存 '+done+' 项操作',
    stopping:'正在停止…', stopped:'已停止 · 保留 '+done+' 项操作', saving:'正在保存页面…',
    unsaved:'等待保存'
  })[phase] || '';
}
