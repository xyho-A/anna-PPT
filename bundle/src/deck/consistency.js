// Preserve numbers, punctuation and symbols that can change a claim (e.g. -5%).
const normalize = text=>text.normalize('NFKC').replace(/\s+/gu,'').replace(/[。；，,;.!！]+$/u,'');
const content = slide=>slide.blocks.map(normalize).filter(Boolean).sort();

export function samePage(a,b) {
  const left = content(a), right = content(b);
  if (!left.length || left.length!==right.length || left.some((s,i)=>s!==right[i])) return false;
  return normalize(a.title)===normalize(b.title) || left.length>=4 || (left.length>=2 && left.join('').length>=30);
}

export function duplicatePairs(deck) {
  const pairs = [];
  deck.slides.forEach((slide,i)=>{
    const earlier = deck.slides.findIndex((other,j)=>j<i && samePage(slide,other));
    if (earlier>=0) pairs.push([earlier+1,i+1]);
  });
  return pairs;
}

export function checkGeneratedPage(deck,slide,remaining,instruction) {
  if (!slide || /(?:刻意重复|保留重复|复制一页|复制第\s*\d+\s*页|duplicate slide)/i.test(instruction)) return;
  // A merge or a swap may temporarily coexist with a page due to change.
  const pending = new Set(remaining.filter(s=>s.method!=='add_slide').map(s=>s.slideId));
  const duplicate = deck.slides.find(other=>other.slideId!==slide.slideId &&
    !pending.has(other.slideId) && samePage(slide,other));
  if (duplicate) throw Error('本步内容与「'+duplicate.title.slice(0,45)+'」重复，已暂停写入。请指定要修改的原页或补充差异。');
}
