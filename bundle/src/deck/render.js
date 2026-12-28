const blue = '405AED', ink = '18234A', muted = '515F80', white = 'FFFFFF';
export function shapes(slide, index, total) {
  const {layout, title, blocks} = slide;
  const out = [];
  const rect = (x,y,w,h,color) => out.push({x,y,w,h,color});
  const text = (value,x,y,w,h,size,color=ink,bold=false) =>
    out.push({value,x,y,w,h,size,color,bold});
  const dark = layout === 'closing', cover = layout === 'cover';
  rect(0,0,960,540,dark ? '1C2857' : white);
  rect(54,45,26,6,dark ? '90BEFF' : blue);
  text(cover ? 'PRESENTATION' : dark ? 'NEXT STEPS' : layout === 'compare' ? 'COMPARISON' : 'KEY POINTS',
    93,34,300,28,14,dark ? 'BDCBFF' : blue,true);
  if (cover || dark) {
    for (let i=0; i<5; i++) {
      rect(685+i*45,310-i*50,37,230+i*50,['D4E1FF','99B6FF','6B8DFF','4966F3','3046CB'][i]);
    }
    text(title,54,99,607,181,title.length > 20 ? 39 : 51,dark ? white : ink,true);
    text(blocks.join('\n'),56,297,581,155,blocks.length > 1 ? 20 : 23,dark ? 'DCE4FF' : muted);
  } else {
    text(title,52,72,862,98,title.length > 21 ? 32 : 37,ink,true);
    blocks.forEach((block,i) => {
      if (layout === 'compare') {
        const x = 54 + i*436;
        rect(x,188,416,266,i ? blue : 'EFF3FF');
        text('0'+(i+1),x+24,209,120,36,21,i ? white : blue,true);
        text(block,x+24,249,368,186,22,i ? white : ink,true);
      } else {
        const h = 300 / blocks.length, y = 172 + h*i;
        rect(54,y,852,1,'DFE5F2');
        text('0'+(i+1),56,y,68,h,20,blue,true);
        text(block,122,y,775,h,23);
      }
    });
  }
  text(String(index+1).padStart(2,'0') + '   /   ' + String(total).padStart(2,'0'),55,482,230,30,14,dark ? 'DCE4FF' : muted);
  return out;
}

export function renderSlide(el, deck, i) {
  el.replaceChildren();
  for (const s of shapes(deck.slides[i], i, deck.slides.length)) {
    const part = document.createElement('span');
    Object.assign(part.style, {left:s.x/9.6+'%',top:s.y/5.4+'%',width:s.w/9.6+'%',height:s.h/5.4+'%'});
    if (s.value !== undefined) {
      part.textContent = s.value;
      Object.assign(part.style,{fontSize:s.size/9.6+'cqw',color:'#'+s.color,fontWeight:s.bold?'700':'400'});
    } else part.style.background = '#'+s.color;
    el.append(part);
  }
}
