import {paginate} from './layout.js';

const blue = '405AED', ink = '18234A', muted = '515F80', white = 'FFFFFF';
export function shapes(slide,index,total) {
  const page = slide.items ? slide : paginate({slides:[slide]}).slides[0];
  const {layout,heading,titleSize,items,size,part,parts} = page;
  const out = [];
  const rect = (x,y,w,h,color) => out.push({x,y,w,h,color});
  const text = (value,x,y,w,h,size,color=ink,bold=false) =>
    out.push({value,x,y,w,h,size,color,bold});
  const dark = layout === 'closing', cover = layout === 'cover';
  rect(0,0,960,540,dark ? '1C2857' : white);
  rect(54,45,26,6,dark ? '90BEFF' : blue);
  const label = cover ? 'PRESENTATION' : dark ? 'NEXT STEPS' : layout === 'compare' ? 'COMPARISON' : 'KEY POINTS';
  text(label+(parts>1 ? '   ·   '+part+' / '+parts : ''),93,34,500,28,14,dark ? 'BDCBFF' : blue,true);
  if (cover || dark) {
    for (let i=0; i<5; i++) {
      rect(685+i*45,310-i*50,37,230+i*50,['D4E1FF','99B6FF','6B8DFF','4966F3','3046CB'][i]);
    }
    text(heading,54,99,607,181,titleSize,dark ? white : ink,true);
    if (items.length) text(items[0].value,56,297,581,155,size,dark ? 'DCE4FF' : muted);
  } else {
    text(heading,52,72,862,98,titleSize,ink,true);
    const extra = 300-items.reduce((sum,b)=>sum+(b.rows || 0)*size*1.35,0);
    let y = 172;
    items.forEach(({value,number,rows},i)=>{
      const marker = String(number).padStart(2,'0');
      if (layout === 'compare') {
        const width = (852-20*(items.length-1))/items.length;
        const x = 54+i*(width+20);
        const accent = number%2 === 0;
        rect(x,188,width,266,accent ? blue : 'EFF3FF');
        text(marker,x+24,209,120,36,21,accent ? white : blue,true);
        text(value,x+24,249,width-48,186,size,accent ? white : ink,true);
      } else {
        const h = rows*size*1.35+extra/items.length;
        rect(54,y,852,1,'DFE5F2');
        text(marker,56,y,68,h,20,blue,true);
        text(value,122,y,775,h,size);
        y += h;
      }
    });
  }
  text(String(index+1).padStart(2,'0') + '   /   ' + String(total).padStart(2,'0'),55,482,230,30,14,dark ? 'DCE4FF' : muted);
  return out;
}

export function renderSlide(el,deck,i) {
  el.replaceChildren();
  for (const s of shapes(deck.slides[i],i,deck.slides.length)) {
    const part = document.createElement('span');
    Object.assign(part.style,{left:s.x/9.6+'%',top:s.y/5.4+'%',width:s.w/9.6+'%',height:s.h/5.4+'%'});
    if (s.value !== undefined) {
      part.textContent = s.value;
      Object.assign(part.style,{fontSize:s.size/9.6+'cqw',color:'#'+s.color,fontWeight:s.bold?'700':'400',whiteSpace:'pre'});
    } else part.style.background = '#'+s.color;
    el.append(part);
  }
}
