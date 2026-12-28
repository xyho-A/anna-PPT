import {paginate} from './layout.js';

const palettes = {
  classic:   ['FFFFFF','18234A','515F80','405AED','EFF3FF','DFE5F2','1C2857','BDCBFF'],
  forest:    ['F5F6E9','113D32','456355','17654C','DFEAD7','BFD1B7','103D32','D5ED96'],
  signal:    ['10182B','EDF7FF','B4C5DE','5DE3DF','1A2943','31415E','10182B','5DE3DF'],
  editorial: ['FFF6E8','372922','745447','AC351C','F6DECA','DDC4AF','652818','FFD4A3']
};
export function shapes(slide,index,total) {
  const page = slide.items || slide.composition ? slide : paginate({slides:[slide]}).slides[0];
  if (page.composition) return page.composition;
  const {layout,heading,titleSize,items,size,part,parts} = page;
  const {style} = page;
  const [paper,ink,muted,accent,tint,line,end,light] = palettes[style] ?? palettes.classic;
  const white = 'FFFFFF', forest = style === 'forest', signal = style === 'signal', editorial = style === 'editorial';
  const out = [];
  const circle = (x,y,d,color) => out.push({x,y,w:d,h:d,color,circle:true});
  const rect = (x,y,w,h,color) => out.push({x,y,w,h,color});
  const text = (value,x,y,w,h,size,color=ink,bold=false) =>
    out.push({value,x,y,w,h,size,color,bold});
  const dark = layout === 'closing', cover = layout === 'cover';
  rect(0,0,960,540,dark ? end : paper);
  const edge = dark ? light : accent;
  const left = editorial && (cover || dark) ? 300 : 54;
  if (forest) circle(55,39,18,edge);
  else if (editorial) rect(left,38,24,18,edge);
  else rect(54,45,26,6,edge);
  const label = cover ? 'PRESENTATION' : dark ? 'NEXT STEPS' : layout === 'compare' ? 'COMPARISON' : 'KEY POINTS';
  text(label+(parts>1 ? '   ·   '+part+' / '+parts : ''),left+39,34,500,28,14,edge,true);
  if (cover || dark) {
    if (forest) {
      rect(684,0,276,540,dark ? '1F5846' : tint);
      circle(724,70,194,'EDB65E');
      for (let i=0;i<3;i++) {
        circle(694+i*35,204+i*64,172,['91AD67','497D51','174535'][i]);
        rect(694+i*35,290+i*64,172,250-i*64,['91AD67','497D51','174535'][i]);
      }
    } else if (signal) {
      for (let i=0;i<7;i++) for (let j=0;j<11;j++) {
        const d = 6+4*((i+j)%6);
        circle(688+i*36-d/2,85+j*37-d/2,d,i+j<9 ? '5564C1' : accent);
      }
    } else if (editorial) {
      rect(0,0,247,540,'CA4928');
      rect(32,45,182,2,paper);
      circle(32,94,182,'FFBF83');
      rect(32,276,91,215,'53251B');
      rect(123,276,91,215,'FBE6CB');
    } else for (let i=0; i<5; i++) {
      rect(685+i*45,310-i*50,37,230+i*50,['D4E1FF','99B6FF','6B8DFF','4966F3','3046CB'][i]);
    }
    text(heading,left,99,607,181,titleSize,dark ? white : ink,true);
    if (items.length) text(items[0].value,left+2,297,581,155,size,dark ? light : muted);
  } else {
    text(heading,52,72,862,98,titleSize,ink,true);
    const extra = 300-items.reduce((sum,b)=>sum+(b.rows || 0)*size*1.35,0);
    let y = 172;
    items.forEach(({value,number,rows},i)=>{
      const marker = String(number).padStart(2,'0');
      if (layout === 'compare') {
        const width = (852-20*(items.length-1))/items.length;
        const x = 54+i*(width+20);
        const filled = !editorial && number%2 === 0;
        const onAccent = signal ? paper : white;
        rect(x,188,width,266,filled ? accent : tint);
        if (editorial) rect(x,188,width,5,accent);
        text(marker,x+24,209,120,36,21,filled ? onAccent : accent,true);
        text(value,x+24,249,width-48,186,size,filled ? onAccent : ink,true);
      } else {
        const h = rows*size*1.35+extra/items.length;
        if (forest) circle(93,y+h/2-5,10,accent);
        else if (signal) {
          rect(54,y+2,852,h-4,tint);
          rect(54,y+2,3,h-4,accent);
        } else rect(54,y,852,editorial ? 2 : 1,editorial ? ink : line);
        text(marker,signal ? 69 : 56,y,52,h,20,accent,true);
        text(value,122,y,775,h,size);
        y += h;
      }
    });
  }
  text(String(index+1).padStart(2,'0') + '   /   ' + String(total).padStart(2,'0'),left,482,230,30,14,dark ? light : muted);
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
    if (s.circle) part.style.borderRadius = '50%';
    el.append(part);
  }
}
