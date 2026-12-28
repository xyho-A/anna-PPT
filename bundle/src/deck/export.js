import {paginate} from './layout.js';
import {shapes} from './render.js';

export function presentation(deck) {
  if (!deck.slides.length) throw Error('请先生成页面');
  const ppt = new globalThis.PptxGenJS();
  ppt.layout = 'LAYOUT_WIDE';
  ppt.author = 'AI Deck Studio';
  ppt.title = deck.slides[0].title;
  const pages = paginate(deck).slides;
  pages.forEach((slide, i) => {
    const page = ppt.addSlide();
    for (const item of shapes(slide, i, pages.length)) {
      const {x,y,w,h,color,value,size,bold} = item;
      const box = {x:x/72,y:y/72,w:w/72,h:h/72};
      if (value === undefined) {
        page.addShape(item.circle ? ppt.ShapeType.ellipse : ppt.ShapeType.rect, {...box,fill:{color},line:{transparency:100}});
      } else {
        page.addText(value, {...box,margin:0,fontFace:'Microsoft YaHei',fontSize:size,
          bold,color,lineSpacing:size*1.25,valign:'middle',align:'left',fit:'shrink',paraSpaceAfter:0,lang:'zh-CN'});
      }
    }
  });
  return ppt;
}

export function download(deck) {
  const name = deck.slides[0].title.replace(/[\\/:*?"<>|]/g, '_');
  return presentation(deck).writeFile({fileName:Array.from(name).slice(0,80).join('')+'.pptx',compression:true});
}
