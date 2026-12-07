'use strict';

const modes = globalThis.ZZZ_MODES;
const catalog = globalThis.ZZZ_CATALOG.characters;
const byId = new Map(catalog.map(character => [character.id, character]));
const copy = {
  ru:{
    subtitle:'Собери подборку любимых персонажей.', modeLabel:'Раздел коллажа', categoryLabel:'Категории',
    download:'Скачать PNG', picker:'Выбери персонажа', search:'Поиск по имени',
    empty:'Никого не найдено.', upload:'Загрузить свой арт', clear:'Очистить панель',
    legal:'Неофициальный фан-проект. Персонажи и арты © HoYoverse.',
    loading:'Загружаем арты…', failed:'Не загрузился арт', error:'Ошибка создания PNG.',
    readError:'Не удалось открыть изображение. Выбери PNG или WebP.', uploaded:'Свой арт действует до перезагрузки.',
    selected:(n,total)=>'Выбрано ' + n + ' из ' + total, detail:(name,n)=>name + ' · ' + n + ' в каталоге',
    crop:'Настроить кадр', cropX:'Влево / вправо', cropY:'Вверх / вниз', cropZoom:'Масштаб', cropReset:'Вернуть автокадр',
    preview:'Предпросмотр коллажа', blank:'СВОБОДНО'
  },
  en:{
    subtitle:'Build a collage of your favorite characters.', modeLabel:'Collage mode', categoryLabel:'Categories',
    download:'Download PNG', picker:'Choose a character', search:'Search by name',
    empty:'No characters found.', upload:'Upload your own art', clear:'Clear panel',
    legal:'Unofficial fan project. Characters and artwork © HoYoverse.',
    loading:'Loading artwork…', failed:'Artwork unavailable', error:'Could not create the PNG.',
    readError:'Could not open the image. Choose a PNG or WebP.', uploaded:'Custom art lasts until you reload.',
    selected:(n,total)=>n + ' of ' + total + ' selected', detail:(name,n)=>name + ' · ' + n + ' in the catalog',
    crop:'Adjust framing', cropX:'Left / right', cropY:'Up / down', cropZoom:'Zoom', cropReset:'Reset to auto',
    preview:'Collage preview', blank:'EMPTY'
  }
};
const $ = id => document.getElementById(id);
const canvas = $('poster');
const ctx = canvas.getContext('2d');
const layout = {margin:21,gap:12,top:21,footer:49,radius:31};
const key = 'zzz-favorites-v1';
let saved;
try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
let lang = saved?.lang === 'en' ? 'en' : 'ru';
const savedMode = saved?.mode === 'seasons' ? 'factions' : saved?.mode;
let mode = Object.hasOwn(modes,savedMode) ? savedMode : 'elements';
const savedActive = saved?.activeByMode ?? {elements:saved?.active};
const activeByMode = Object.fromEntries(Object.entries(modes).map(([id,{panels}])=>[
  id, panels.some(([panel])=>panel===savedActive[id]) ? savedActive[id] : panels[0][0]
]));
let active = activeByMode[mode];
const selection = Object.fromEntries(Object.entries(modes).flatMap(([type,{panels}])=>panels.map(([id,,,,starter])=>{
  const selected = Object.hasOwn(saved?.selection ?? {},id) ? saved.selection[id] : starter;
  return [id,belongs(byId.get(selected),type,id) ? selected : null];
}))); 
const adjustments = saved?.adjustments && typeof saved.adjustments === 'object' && !Array.isArray(saved.adjustments)
  ? saved.adjustments : {};
const cropInputs = ['crop-x','crop-y','crop-zoom'].map($);
const autoFrame = [0,0,100];
const custom = new Map();
const cropCache = new WeakMap();
const imageCache = new Map();
let paintVersion = 0;
let ready = false;
let exporting = false;
let actionMessage = '';
let missing = [];

const t = () => copy[lang];
const panels = () => modes[mode].panels;
const panelName = id => panels().find(panel=>panel[0]===id)[lang==='ru'?1:2];
function belongs(character,type,id) {
  if (type === 'elements') return character?.element === id;
  if (type === 'factions') return character?.faction === id;
  return character?.specialty === id;
}
function characterName(character,language = lang) {
  return character?.[language] ?? '';
}
const matchName = value => value.toLocaleLowerCase().normalize('NFKC').replaceAll('ё','е');

function persist() {
  try { localStorage.setItem(key,JSON.stringify({lang,mode,active,activeByMode,selection,adjustments})); } catch {}
}
function cropKey(element) {
  return element + ':' + selection[element];
}
function adjustment(element) {
  const values = adjustments[cropKey(element)];
  if (!Array.isArray(values) || values.length !== cropInputs.length) return autoFrame;
  return values.map((value,index) => {
    const {min,max} = cropInputs[index];
    return Number.isFinite(value) ? Math.min(Number(max),Math.max(Number(min),value)) : autoFrame[index];
  });
}
function renderCropControls() {
  const character = byId.get(selection[active]);
  $('crop-title').textContent = t().crop + ' · ' + (character ? characterName(character) : panelName(active));
  $('crop-fields').disabled = !character;
  const values = adjustment(active);
  cropInputs.forEach((input,index)=>{input.value=values[index]});
  $('crop-reset').disabled = values.every((value,index)=>value===autoFrame[index]);
}
function imageFrom(src) {
  if (!imageCache.has(src)) {
    const promise = new Promise((resolve,reject) => {
      const img = new Image();
      const timer = setTimeout(()=>finish(new Error('Timeout')),8000);
      function finish(error) {
        clearTimeout(timer);
        img.onload = img.onerror = null;
        if (error) reject(error); else resolve(img);
      }
      img.onload = ()=>finish();
      img.onerror = ()=>finish(new Error('Image unavailable'));
      if (src.startsWith('https:')) img.crossOrigin = 'anonymous';
      img.src = src;
    });
    imageCache.set(src,promise);
    promise.catch(()=>imageCache.delete(src));
  }
  return imageCache.get(src);
}
async function resolveArt(character) {
  for (const src of character.art) {
    try {
      const image = await imageFrom(src);
      return {image, portrait:character.icons.includes(src)};
    } catch {}
  }
  return null;
}
// Locate compact, warm-colored regions within the opaque part of the artwork.
function faceCandidate(data,w,h,top,bottom,bodyX) {
  const size = bottom-top;
  const first = Math.max(0,Math.floor(top-size*.08));
  const last = Math.min(h-1,Math.ceil(top+size*.66));
  const mask = new Uint8Array(w*h);
  const stack = [];
  for (let y=first;y<=last;y++) for (let x=1;x<w-1;x++) {
    const i = y*w+x;
    const [r,g,b,a] = data.subarray(i*4,i*4+4);
    if (a>220 && r>132 && g>80 && r-g>=9 && r-g<95 && g-b>=2 && g-b<80 &&
        r-b>21 && r-b<125 && g/r>.61) mask[i]=1;
  }
  let best, score=0, runnerUp=0;
  for (let y=first;y<=last;y++) for (let x=1;x<w-1;x++) {
    const start = y*w+x;
    if (!mask[start]) continue;
    mask[start]=0;
    stack.push(start);
    let count=0,minX=x,maxX=x,minY=y,maxY=y;
    while (stack.length) {
      const current = stack.pop();
      const px = current%w, py = Math.floor(current/w);
      count++;
      minX=Math.min(minX,px); maxX=Math.max(maxX,px);
      minY=Math.min(minY,py); maxY=Math.max(maxY,py);
      for (const neighbor of [current-1,current+1,current-w,current+w]) {
        if (!mask[neighbor]) continue;
        mask[neighbor]=0;
        stack.push(neighbor);
      }
    }
    const width=maxX-minX+1, height=maxY-minY+1;
    const centerX=(minX+maxX+1)/2, centerY=(minY+maxY+1)/2;
    const coverage=count/(width*height);
    if (width<size*.042 || width>size*.35 || height<size*.045 || height>size*.30 ||
        width/height<.57 || width/height>2.05 || coverage<.32 || centerY>top+size*.59) continue;
    const rank = Math.exp(-(((centerY-top-size*.26)/(size*.27))**2)) *
      Math.exp(-(((centerX-bodyX)/(size*.43))**2)) *
      Math.exp(-(Math.log(height/(size*.12))**2)) * coverage;
    if (rank>score) {
      runnerUp=score;
      score=rank;
      best=[centerX/w, (centerY-height*.16)/h, width];
    } else runnerUp=Math.max(runnerUp,rank);
  }
  return score>.22 && score>runnerUp*1.12 ? best : null;
}
function inferCrop(img) {
  if (cropCache.has(img)) return cropCache.get(img);
  const input = document.createElement('canvas');
  const scale = 256 / Math.max(img.naturalWidth,img.naturalHeight);
  input.width = Math.max(1,Math.round(img.naturalWidth * scale));
  input.height = Math.max(1,Math.round(img.naturalHeight * scale));
  const mask = input.getContext('2d',{willReadFrequently:true});
  mask.drawImage(img,0,0,input.width,input.height);
  const {width:w,height:h} = input;
  const {data} = mask.getImageData(0,0,w,h);
  const rows = new Array(h).fill(0);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    if (data[(y*w+x)*4+3]>185) rows[y]++;
  }
  const peak = Math.max(1,...rows);
  const top = Math.max(0,rows.findIndex(count=>count>peak*.21));
  const bottom = Math.max(top+1,rows.findLastIndex(count=>count>peak*.12));
  const band = Math.max(3,Math.floor((bottom-top)*.09));
  const focusY = Math.min(h-1,Math.round(top+(bottom-top)*.27));
  let total=0, weighted=0;
  for (let y=Math.max(top,focusY-band);y<=Math.min(h-1,focusY+band);y++) {
    for (let x=0;x<w;x++) {
      const alpha = data[(y*w+x)*4+3]/255;
      const weight = alpha**2 * Math.exp(-((x/w-.5)**2)/.045);
      total += weight;
      weighted += (x+.5) * weight;
    }
  }
  const bodyX = total ? weighted/total : w*.5;
  const face = faceCandidate(data,w,h,top,bottom,bodyX);
  const baseZoom = .72*h/(bottom-top);
  const crop = face
    ? [face[0],face[1],Math.min(1.05,baseZoom,130*h/(1080*1.07*face[2]))]
    : [bodyX/w,(focusY+.5)/h,Math.min(.9,baseZoom)];
  cropCache.set(img,crop);
  return crop;
}
function panelBounds(index) {
  const rows = modes[mode].rows;
  const row = rows.findIndex((count,i)=>index < rows.slice(0,i+1).reduce((a,b)=>a+b,0));
  const column = index - rows.slice(0,row).reduce((a,b)=>a+b,0);
  const step = (canvas.width - 2*layout.margin + layout.gap)/rows[row];
  const height = (canvas.height - layout.top - layout.footer - layout.gap*(rows.length-1))/rows.length;
  const x = Math.round(layout.margin + column*step);
  return {
    x, y:layout.top + row*(height + layout.gap),
    width:Math.round(layout.margin + (column+1)*step)-layout.gap-x, height
  };
}

function drawPanel(index, art, icon) {
  const [id,,,color] = panels()[index];
  const {x,y,width,height} = panelBounds(index);
  const compact = modes[mode].rows.length > 1;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x,y,width,height,compact ? 20 : layout.radius);
  ctx.clip();
  ctx.fillStyle = '#242325';
  ctx.fillRect(x,y,width,height);
  const gradient = ctx.createLinearGradient(x,y,x+width,y+height);
  gradient.addColorStop(0,color+'c4');
  gradient.addColorStop(.52,color+'77');
  gradient.addColorStop(1,'#151517d9');
  ctx.fillStyle = gradient;
  ctx.fillRect(x,y,width,height);

  const character = byId.get(selection[id]);
  if (art) {
    const {image,portrait} = art;
    const [panX,panY,zoomPercent] = adjustment(id);
    const [anchorX,anchorY,zoom] = portrait ? [.5,.36,.91] : inferCrop(image);
    const scale = height*zoom*zoomPercent/100/image.naturalHeight;
    const panScale = compact ? .65 : 1;
    ctx.imageSmoothingQuality='high';
    ctx.shadowColor='#08080966';
    ctx.shadowBlur=18;
    ctx.drawImage(image,x+width*.5+panX*panScale-image.naturalWidth*scale*anchorX,
      y+height*.48+panY*panScale-image.naturalHeight*scale*anchorY,
      image.naturalWidth*scale,image.naturalHeight*scale);
    ctx.shadowBlur=0;
  }
  const shade = ctx.createLinearGradient(0,y+height*.67,0,y+height);
  shade.addColorStop(0,'#10101300');
  shade.addColorStop(1,'#101013f5');
  ctx.fillStyle=shade;
  ctx.fillRect(x,y+height*.67,width,height*.33);

  const inset = compact ? 12 : 16;
  const badgeSize = compact ? 34 : 43;
  const labelX = x+inset+(icon ? badgeSize+8 : 0);
  const maxLabel = x+width-inset-labelX-6;
  ctx.font = '700 '+(compact ? 21 : 24)+'px system-ui';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const lines = [''];
  for (const word of panelName(id).split(' ')) {
    const last = lines.length-1;
    const joined = lines[last] ? lines[last]+' '+word : word;
    if (lines[last] && ctx.measureText(joined).width > maxLabel) lines.push(word);
    else lines[last] = joined;
  }
  const lineHeight = compact ? 22 : 26;
  const badgeHeight = Math.max(badgeSize+8,lines.length*lineHeight+10);
  const labelWidth = Math.min(maxLabel,Math.max(...lines.map(line=>ctx.measureText(line).width)));
  ctx.beginPath();
  ctx.roundRect(x+inset-4,y+inset-4,labelX-x-inset+labelWidth+16,badgeHeight,11);
  ctx.fillStyle = '#19191aee';
  ctx.fill();
  const badgeCenter = y+inset-4+badgeHeight/2;
  if (icon) {
    const scale = (badgeSize-2)/Math.max(icon.naturalWidth,icon.naturalHeight);
    const w=icon.naturalWidth*scale, h=icon.naturalHeight*scale;
    ctx.drawImage(icon,x+inset+(badgeSize-w)/2,badgeCenter-h/2,w,h);
  }
  ctx.fillStyle = '#fcfaf0';
  lines.forEach((line,i)=>ctx.fillText(line,labelX,badgeCenter+(i-(lines.length-1)/2)*lineHeight,maxLabel));

  ctx.textAlign = 'center';
  ctx.font = '750 '+(compact ? 24 : 30)+'px system-ui';
  const name = characterName(character);
  ctx.fillText(art ? name : character ? name+' · '+t().failed : t().blank,
    x+width/2,y+height-(compact ? 24 : 36),width-24);
  ctx.restore();
}
function updateStatus() {
  $('download').disabled = !ready || exporting;
  $('status').textContent = actionMessage ? t()[actionMessage] : !ready ? t().loading :
    missing.length ? t().failed + ' · ' + missing.map(character=>characterName(character)).join(', ') : '';
  $('progress').textContent = t().selected(panels().filter(([id])=>selection[id]).length,panels().length);
}
async function paint() {
  const epoch = ++paintVersion;
  ready = false;
  updateStatus();
  await Promise.all(panels().map(async panel => {
    const [id] = panel;
    const character = byId.get(selection[id]);
    const [art,icon] = await Promise.all([
      custom.get(id) ?? (character ? resolveArt(character) : null), loadBadge(panel)
    ]);
    return {art,icon,character};
  })).then(results => {
    if (epoch !== paintVersion) return;
    ctx.fillStyle = '#141415';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    results.forEach(({art,icon},index)=>drawPanel(index,art,icon));
    ctx.save();
    const site = 'https://myakku.github.io/zzz-favorites/';
    ctx.font = '600 23px system-ui';
    ctx.fillStyle = '#f0f3db';
    ctx.textAlign = 'right';
    ctx.fillText(site,canvas.width-layout.margin,canvas.height-16);
    ctx.restore();
    missing = results.flatMap(({character,art})=>character && !art ? [character] : []);
    ready = true;
    updateStatus();
  });
}

function setActive(id, focus) {
  active = id;
  activeByMode[mode] = id;
  $('search').value = '';
  persist();
  renderPicker();
  if (focus) $('elements').querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
function panelButton([id,,,color],preview) {
  const button = document.createElement('button');
  button.type = 'button';
  button.style.setProperty('--accent',color);
  button.setAttribute('aria-pressed',String(id===active));
  if (preview) {
    button.setAttribute('aria-label',panelName(id));
    button.onclick = ()=>{
      setActive(id,true);
      $('picker').scrollIntoView({block:'nearest'});
    };
  } else {
    const dot = document.createElement('span');
    dot.className = 'dot';
    button.append(dot,panelName(id));
    button.onclick = ()=>setActive(id,true);
  }
  return button;
}
function renderPicker() {
  renderCropControls();
  $('elements').replaceChildren(...panels().map(panel=>panelButton(panel,false)));
  $('preview-controls').replaceChildren(...panels().map((panel,index)=>{
    const button=panelButton(panel,true);
    const {x,y,width,height}=panelBounds(index);
    button.style.left=100*x/canvas.width+'%';
    button.style.width=100*width/canvas.width+'%';
    button.style.top=100*y/canvas.height+'%';
    button.style.height=100*height/canvas.height+'%';
    return button;
  }));
  const available = catalog.filter(character=>belongs(character,mode,active));
  $('picker-detail').textContent = t().detail(panelName(active),available.length);
  $('clear').disabled = !selection[active];
  $('upload').disabled = !selection[active];
  const query = matchName($('search').value.trim());
  const filtered = available.filter(character=>[characterName(character,'ru'),characterName(character,'en'),...character.aliases].some(name=>matchName(name).includes(query)));
  filtered.sort((a,b)=>characterName(a).localeCompare(characterName(b),lang));
  const color = panels().find(([id])=>id===active)[3];
  $('choices').replaceChildren(...filtered.map(character=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.dataset.id = character.id;
    button.setAttribute('aria-pressed',String(selection[active]===character.id));
    const portrait = document.createElement('span');
    portrait.className = 'portrait';
    portrait.style.setProperty('--accent',color+'55');
    portrait.setAttribute('aria-hidden','true');
    const initial = document.createElement('span');
    initial.textContent = characterName(character).charAt(0);
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    let index = 0;
    img.onload = ()=>{initial.hidden=true;img.hidden=false};
    img.onerror = ()=>{if (index<character.icons.length) img.src=character.icons[index++];else img.hidden=true};
    portrait.append(initial,img);
    img.hidden = false;
    if (character.icons.length) img.src=character.icons[index++];
    else img.hidden=true;
    button.append(portrait,characterName(character));
    button.onclick = ()=>{
      if (selection[active] !== character.id) custom.delete(active);
      selection[active]=character.id;
      actionMessage='';
      persist();
      renderPicker();
      $('choices').querySelector('[data-id="'+character.id+'"]')?.focus({preventScroll:true});
      paint();
    };
    return button;
  }));
  if (!filtered.length) $('choices').textContent = t().empty;
}
function localize() {
  document.documentElement.lang = lang;
  const height = modes[mode].height ?? 1080;
  if (canvas.height !== height) canvas.height = height;
  canvas.parentElement.style.aspectRatio = canvas.width + ' / ' + canvas.height;
  $('poster-size').textContent = 'PNG / ' + canvas.width + ' × ' + canvas.height;
  for (const [id,label] of Object.entries({
    subtitle:'subtitle','download-label':'download','picker-title':'picker','search-label':'search',
    upload:'upload',clear:'clear',legal:'legal',
    'crop-x-label':'cropX','crop-y-label':'cropY','crop-zoom-label':'cropZoom','crop-reset':'cropReset'
  })) $(id).textContent=t()[label];
  $('search').placeholder=t().search;
  $('elements').setAttribute('aria-label',t().categoryLabel);
  renderModes();
  canvas.setAttribute('aria-label',t().preview);
  document.querySelectorAll('[data-lang]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.lang===lang)));
  renderPicker();
  paint();
}

function renderModes() {
  $('modes').setAttribute('aria-label',t().modeLabel);
  $('modes').replaceChildren(...Object.entries(modes).map(([id,{labels}])=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.mode=id;
    button.textContent=labels[lang==='ru'?0:1];
    button.setAttribute('aria-pressed',String(id===mode));
    button.onclick=()=>{
      if (mode===id) return;
      mode=id;
      active=activeByMode[mode];
      $('search').value='';
      actionMessage='';
      persist();
      localize();
      $('modes').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    return button;
  }));
}

function loadBadge([,,,,,src]) {
  return src ? imageFrom(src).catch(()=>null) : null;
}
$('search').addEventListener('input',renderPicker);
for (const input of cropInputs) {
  input.addEventListener('input',()=>{
    if (!selection[active]) return;
    adjustments[cropKey(active)] = cropInputs.map(control=>control.valueAsNumber);
    $('crop-reset').disabled = false;
    persist();
    paint();
  });
}
$('crop-reset').onclick=()=>{
  delete adjustments[cropKey(active)];
  persist();
  renderCropControls();
  paint();
};
$('clear').onclick=()=>{
  selection[active]=null;
  custom.delete(active);
  actionMessage='';
  persist();
  renderPicker();
  paint();
};
$('upload').onclick=()=>$('file').click();
$('file').accept = 'image/png,image/webp';
$('file').onchange=async ()=>{
  const [file] = $('file').files;
  $('file').value='';
  if (!file) return;
  const id = active;
  const selected = selection[id];
  const uploadMode = mode;
  const url = URL.createObjectURL(file);
  try {
    if (!['image/png','image/webp'].includes(file.type)) throw new Error('Unsupported art');
    const image = await imageFrom(url);
    if (selection[id]!==selected) return;
    custom.set(id,{image});
    if (uploadMode===mode) {
      actionMessage='uploaded';
      paint();
    }
  } catch {
    actionMessage='readError';
    updateStatus();
  } finally { URL.revokeObjectURL(url);imageCache.delete(url); }
};
document.querySelectorAll('[data-lang]').forEach(button=>{
  button.onclick=()=>{
    lang=button.dataset.lang;
    persist();
    localize();
  };
});
$('download').onclick=()=>{
  if (!ready || exporting) return;
  exporting=true;
  const fileMode=mode;
  const fileSize=canvas.width+'x'+canvas.height;
  updateStatus();
  try {
    canvas.toBlob(blob=>{
      if (blob) {
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;
        link.download='zzz-favorites-'+fileMode+'-'+fileSize+'.png';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      } else actionMessage='error';
      exporting=false;
      updateStatus();
    },'image/png');
  } catch {
    actionMessage='error';
    exporting=false;
    updateStatus();
  }
};
localize();
