// The model controls geometry only. Text always comes from the editable slide.
const color = value => typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value);
function inside([x,y,w,h]) {
  return [x,y,w,h].every(Number.isInteger) && x>=0 && y>=0 && w>0 && h>0 && x+w<=960 && y+h<=540;
}
function overlaps([x,y,w,h],[a,b,c,d]) {
  return x<a+c && x+w>a && y<b+d && y+h>b;
}
function luminance(hex) {
  const [r,g,b] = hex.match(/../g).map(pair=>{
    const v = parseInt(pair,16)/255;
    return v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b;
}
export function readable(a,b) {
  const ratio = (luminance(a)+0.05)/(luminance(b)+0.05);
  return Math.max(ratio,1/ratio)>=3;
}

export function validDesign(design,count) {
  if (!design || !color(design.bg)) return false;
  const {boxes,art} = design;
  if (!Array.isArray(art) || art.length>16 || !Array.isArray(boxes) ||
      boxes.length!==count+1 || boxes.length>13) return false;
  for (const shape of art) {
    if (!Array.isArray(shape) || shape.length!==6 || !['rect','ellipse'].includes(shape[0]) ||
        !inside(shape.slice(1)) || !color(shape[5])) return false;
  }
  return boxes.every((box,i)=>{
    if (!Array.isArray(box) || box.length!==7 || !inside(box)) return false;
    const [x,y,w,h,size,ink,bold] = box;
    if (!Number.isInteger(size) || size<18 || size>112 || !color(ink) || ![0,1].includes(bold) ||
        w<40 || h<25 || boxes.slice(0,i).some(prev=>overlaps(box,prev))) return false;
    // Walk from front to back until a solid panel obscures all lower layers.
    for (let j=art.length-1;j>=0;j--) {
      const [kind,a,b,c,d,fill] = art[j];
      if (!overlaps(box,[a,b,c,d])) continue;
      if (!readable(ink,fill)) return false;
      if (kind==='rect' && x>=a && y>=b && x+w<=a+c && y+h<=b+d) return true;
    }
    return readable(ink,design.bg);
  });
}

export function compose(slide,fit) {
  const {design,title,blocks} = slide;
  if (!validDesign(design,blocks.length)) return null;
  const parts = [{x:0,y:0,w:960,h:540,color:design.bg}];
  for (const [kind,x,y,w,h,color] of design.art)
    parts.push({x,y,w,h,color,circle:kind==='ellipse'});
  const texts = [title,...blocks];
  for (const [i,[x,y,w,h,preferred,color,weight]] of design.boxes.entries()) {
    const bold = !!weight;
    const {lines:[lines],size,capacity} = fit([texts[i]],w,h,preferred,bold);
    if (lines.length>capacity) return null;
    parts.push({value:lines.join('\n'),x,y,w,h,size,color,bold});
  }
  return parts;
}
