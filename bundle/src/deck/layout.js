import {compose} from './design.js';

// Logical slides stay editable as a whole. Both preview and PPTX consume these
// physical pages, so a line break or continuation never changes an operation ID.
const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
const graphemes = new Intl.Segmenter(undefined,{granularity:'grapheme'});
const minSize = 18;
const lineHeight = 1.35;

function measure(text,bold) {
  if (context) context.font = (bold ? 'bold ' : '')+'100px "Microsoft YaHei",sans-serif';
  const widths = new Map();
  return Array.from(graphemes.segment(text),({segment})=>{
    if (!widths.has(segment)) {
      const width = context ? context.measureText(segment).width/100
        : /^[a-z0-9 ]$/i.test(segment) ? 0.62 : 1;
      widths.set(segment,width);
    }
    return {segment,width:widths.get(segment)};
  });
}

function wrap(chars,width,size) {
  const lines = [];
  const capacity = width*0.95/size;
  let start = 0;
  while (start < chars.length) {
    let end = start, lastBreak = start, used = 0;
    while (end < chars.length && used + chars[end].width <= capacity) {
      const ch = chars[end++];
      used += ch.width;
      if (!/[A-Za-z0-9]/.test(ch.segment) && !/^[，。！？、；：,.!?）)]$/.test(chars[end]?.segment)) lastBreak=end;
    }
    if (end < chars.length && lastBreak > start && end-lastBreak < 12) end = lastBreak;
    end = Math.max(start+1,end);
    lines.push(chars.slice(start,end).map(c=>c.segment).join(''));
    start = end;
  }
  return lines;
}

function fit(texts,width,height,preferred,bold,columns=false) {
  const measured = texts.map(s=>measure(s,bold));
  for (let size = preferred; size >= minSize; size--) {
    const lines = measured.map(chars=>wrap(chars,width,size));
    const capacity = Math.floor(height/(size*lineHeight));
    const needed = columns ? Math.max(...lines.map(l=>l.length)) : lines.reduce((sum,l)=>sum+l.length,0);
    if (needed <= capacity || size === minSize) return {lines,size,capacity};
  }
}

function groups(slide) {
  const {blocks,layout} = slide;
  const pages = [];
  if (layout === 'compare') {
    for (let i=0;i<blocks.length;) {
      const columns = blocks.length-i === 3 ? 3 : Math.min(2,blocks.length-i);
      const width = (852-20*(columns-1))/columns-48;
      const {lines,size,capacity} = fit(blocks.slice(i,i+columns),width,184,22,true,true);
      const height = Math.max(...lines.map(l=>l.length));
      for (let j=0;j<height;j+=capacity) {
        const items = lines.map((col,k)=>({value:col.slice(j,j+capacity).join('\n'),number:i+k+1})).filter(b=>b.value);
        pages.push({items,size});
      }
      i+=columns;
    }
  } else if (layout === 'points') {
    // Fit the entire topic before deciding whether it needs continuation pages.
    // Keep each point intact whenever it can fit on a fresh page.
    const {lines,size,capacity} = fit(blocks,775,268,23,false);
    {
      let items = [], free = capacity;
      for (const [k,paragraph] of lines.entries()) {
        const remaining = lines.length-k;
        // Balance the last two pages instead of leaving a single short point.
        if (items.length && remaining<=capacity && free<remaining &&
            remaining===Math.ceil((items.length+remaining)/2) &&
            lines.slice(k).reduce((n,p)=>n+p.length,0)<=capacity) {
          pages.push({items,size});
          items = [];
          free = capacity;
        }
        let offset = 0;
        while (offset < paragraph.length) {
          if (!free || (paragraph.length <= capacity && paragraph.length > free)) {
            pages.push({items,size});
            items = [];
            free = capacity;
          }
          const part = paragraph.slice(offset,offset+free);
          items.push({number:k+1,value:part.join('\n'),rows:part.length});
          offset += part.length;
          free -= part.length;
        }
      }
      if (items.length) pages.push({items,size});
    }
  } else {
    const {lines,size,capacity} = fit(blocks,581,155,23,false);
    const all = lines.flat();
    for (let i=0;i<all.length;i+=capacity) {
      pages.push({items:[{value:all.slice(i,i+capacity).join('\n')}],size});
    }
  }
  return pages;
}

function paginateSlide(slide,source) {
  const composition = slide.design && compose(slide,fit);
  if (composition) return [{source,slideId:slide.slideId,part:1,parts:1,composition}];
  const hero = ['cover','closing'].includes(slide.layout);
  const heading = fit([slide.title],hero ? 607 : 862,hero ? 181 : 98,hero ? 51 : 37,true);
  const titleLines = heading.lines[0];
  const parts = [];
  // A very long manually entered heading can itself require a continuation.
  while (titleLines.length > heading.capacity) {
    parts.push({heading:titleLines.splice(0,heading.capacity).join('\n'),items:[],size:minSize});
  }
  for (const group of groups(slide)) parts.push({...group,heading:titleLines.join('\n')});
  return parts.map((part,i)=>({...part,source,part:i+1,parts:parts.length,slideId:slide.slideId,
    style:slide.style,layout:slide.layout,titleSize:heading.size}));
}

const cache = new WeakMap();
export function paginate(deck) {
  if (!cache.has(deck)) cache.set(deck,{slides:deck.slides.flatMap(paginateSlide)});
  return cache.get(deck);
}
