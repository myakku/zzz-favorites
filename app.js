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
    form:'Форма', outfit:'Сплэш-арт', original:'Оригинал', customArt:'Загруженное изображение', showNames:'Показывать имена персонажей',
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
    form:'Form', outfit:'Splash art', original:'Original', customArt:'Uploaded image', showNames:'Show character names',
    preview:'Collage preview', blank:'EMPTY'
  }
};
const $ = id => document.getElementById(id);
const cardFont = '"Exo 2", system-ui, sans-serif';
const cardFontText = [
  ...catalog.flatMap(character=>[character.ru,character.en]),
  ...Object.values(modes).flatMap(({panels})=>panels.flatMap(panel=>panel.slice(1,3))),
  ...Object.values(copy).flatMap(labels=>[labels.blank,labels.failed])
].join(' ');
const cardFontsReady = Promise.all([
  document.fonts.load('600 18px "Exo 2"',cardFontText),
  document.fonts.load('700 24px "Exo 2"',cardFontText)
]).catch(()=>null);
const canvas = $('poster');
const ctx = canvas.getContext('2d');
const artCanvas = document.createElement('canvas');
const artContext = artCanvas.getContext('2d',{willReadFrequently:true});
let artLuminance = new Float32Array(0);
const layout = {margin:21,gap:12,top:21,footer:49,radius:31};
const key = 'zzz-favorites-v1';
let saved;
try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
const preferredLanguage = navigator.language?.split('-')[0].toLowerCase();
let lang = saved?.lang === 'ru' || saved?.lang === 'en'
  ? saved.lang
  : preferredLanguage === 'ru' ? 'ru' : 'en';
let showNames = saved?.showNames === true;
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
const outfitSelections = saved?.outfitSelections && typeof saved.outfitSelections === 'object' && !Array.isArray(saved.outfitSelections)
  ? saved.outfitSelections : {};
const formSelections = saved?.formSelections && typeof saved.formSelections === 'object' && !Array.isArray(saved.formSelections)
  ? saved.formSelections : {};
const cropInputs = ['crop-x','crop-y','crop-zoom'].map($);
const autoFrame = [0,0,100];
const custom = new Map();
const cropCache = new WeakMap();
// Face or head center and width, as fractions of each original splash image.
const splashFaces = {
  1011:[.68,.12,.11], 1021:[.61,.23,.12], 1031:[.77,.15,.13], 1041:[.53,.18,.13],
  1051:[.41,.14,.13], 1061:[.61,.15,.10], 1071:[.58,.16,.12], 1081:[.51,.16,.11],
  1091:[.50,.20,.10], 1101:[.52,.21,.11], 1111:[.51,.18,.11], 1121:[.37,.23,.14],
  1131:[.58,.19,.12], 1141:[.52,.16,.10], 1151:[.59,.19,.11], 1161:[.52,.12,.11],
  1171:[.58,.17,.12], 1181:[.54,.12,.13], 1191:[.61,.14,.10], 1201:[.52,.18,.11],
  1211:[.41,.17,.11], 1221:[.34,.13,.11], 1241:[.53,.14,.12], 1251:[.51,.18,.13],
  1261:[.49,.11,.11], 1271:[.54,.12,.10], 1281:[.37,.21,.13], 1291:[.64,.12,.10],
  1301:[.26,.22,.12], 1311:[.44,.14,.10], 1321:[.589,.11,.10], 1331:[.66,.28,.12],
  1341:[.362,.30,.13], 1351:[.54,.21,.13], 1361:[.45,.14,.12], 1371:[.57,.12,.10],
  1381:[.51,.13,.11], 1391:[.33,.25,.13], 1401:[.46,.13,.12], 1411:[.55,.28,.10],
  1421:[.43,.11,.15], 1431:[.52,.17,.10], 1441:[.46,.12,.11], 1451:[.36,.20,.13],
  1461:[.54,.14,.12], 1471:[.47,.17,.13], 1481:[.50,.16,.11], 1491:[.54,.16,.14],
  1501:[.53,.13,.14], 1511:[.69,.22,.11], 1521:[.64,.17,.12], 1531:[.49,.21,.12],
  1541:[.48,.14,.11], 1551:[.55,.16,.07], 1561:[.54,.18,.11], 1571:[.37,.26,.12],
  1581:[.51,.12,.05], 1591:[.33,.21,.10], 1601:[.59,.22,.11], 1611:[.66,.25,.12],
  1621:[.47,.16,.13], 1631:[.56,.14,.09], 1641:[.35,.16,.10], 1661:[.57,.18,.12]
};
const imageCache = new Map();
let paintVersion = 0;
let ready = false;
let exporting = false;
let actionMessage = '';
let missing = [];

const t = () => copy[lang];
const panels = () => modes[mode].panels;
const panelName = id => panels().find(panel=>panel[0]===id)[lang==='ru'?1:2];
const panelAttribute = id => mode === 'elements' ? byId.get(selection[id])?.specialAttribute : undefined;
const posterPanelName = id => panelAttribute(id)?.[lang] ?? panelName(id);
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
  try { localStorage.setItem(key,JSON.stringify({lang,showNames,mode,active,activeByMode,selection,adjustments,outfitSelections,formSelections})); } catch {}
}
function characterKey(element) {
  return element + ':' + selection[element];
}
function selectedOutfit(element) {
  const character = byId.get(selection[element]);
  return character?.outfits?.find(outfit=>outfit.id===outfitSelections[characterKey(element)]);
}
function selectedForm(element) {
  const forms = byId.get(selection[element])?.forms;
  return forms?.find(form=>form.id===formSelections[characterKey(element)]) ?? forms?.[0];
}
function cropKey(element) {
  const key = characterKey(element);
  if (custom.has(element)) return key + ':custom';
  const form = selectedForm(element);
  const variant = selectedOutfit(element)?.id;
  const defaultForm = byId.get(selection[element])?.forms?.[0];
  const formSuffix = form && form!==defaultForm ? ':form-' + form.id : '';
  return key + formSuffix + (variant ? ':' + variant : '');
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
  const outfits = character?.outfits ?? [];
  const forms = character?.forms ?? [];
  const uploaded = custom.has(active);
  $('outfit-control').hidden = !outfits.length && !uploaded;
  $('form-control').hidden = forms.length < 2;
  $('art-controls').hidden = $('outfit-control').hidden && $('form-control').hidden;
  $('form').replaceChildren(...forms.map(form=>new Option(form[lang],form.id)));
  $('form').value = selectedForm(active)?.id ?? '';
  $('outfit').replaceChildren(
    new Option(t().original,''),
    ...outfits.map(outfit=>new Option(outfit[lang],outfit.id)),
    ...(uploaded ? [new Option(t().customArt,'custom')] : [])
  );
  $('outfit').value = uploaded ? 'custom' : selectedOutfit(active)?.id ?? '';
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
async function resolveArt(character,outfit,form) {
  const variant = outfit ? form?.outfits?.[outfit.id] ?? outfit : form?.original;
  if (variant) {
    try {
      const image = await imageFrom(variant.art);
      return {image,face:variant.face ?? inferCrop(image)};
    } catch { return null; }
  }
  for (const src of character.art) {
    try {
      const image = await imageFrom(src);
      const portrait = character.icons.includes(src);
      return {image, face:portrait ? [.5,.42,.49] : splashFaces[character.id] ?? inferCrop(image)};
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
  const crop = face
    ? [face[0],face[1],face[2]/w]
    : [bodyX/w,(focusY+.5)/h,(bottom-top)*.12/w];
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

function drawSplash(image, left, top, scale, panel) {
  const {x,y,width,height} = panel;
  const pixelHeight = Math.ceil(height);
  if (artCanvas.width !== width || artCanvas.height !== pixelHeight) {
    artCanvas.width = width;
    artCanvas.height = pixelHeight;
  }
  const size = width*pixelHeight;
  if (artLuminance.length < size) artLuminance = new Float32Array(size);
  artContext.clearRect(0,0,width,pixelHeight);
  artContext.imageSmoothingQuality = 'high';
  artContext.drawImage(image,left-x,top-y,image.naturalWidth*scale,image.naturalHeight*scale);

  const frame = artContext.getImageData(0,0,width,pixelHeight);
  const pixels = frame.data;
  for (let i=0,p=0;i<size;i++,p+=4) {
    artLuminance[i] = .2126*pixels[p]+.7152*pixels[p+1]+.0722*pixels[p+2];
  }
  for (let i=0,p=0;i<size;i++,p+=4) {
    if (!pixels[p+3]) continue;
    const light = artLuminance[i];
    let detail = 0;
    if (i>=width && i<size-width && i%width!==0 && i%width!==width-1) {
      // Weight by neighboring opacity to avoid sharpening the transparent silhouette.
      detail = ((light-artLuminance[i-1])*pixels[p-1]+(light-artLuminance[i+1])*pixels[p+7]+
        (light-artLuminance[i-width])*pixels[p-width*4+3]+(light-artLuminance[i+width])*pixels[p+width*4+3])/1020;
      detail = Math.max(-7,Math.min(7,detail*.2));
    }
    for (let channel=0;channel<3;channel++) {
      pixels[p+channel] = light+(pixels[p+channel]-light)*1.08+detail;
    }
  }
  artContext.putImageData(frame,0,0);
  ctx.drawImage(artCanvas,x,y);
}

function drawPanel(index, art, icon) {
  const [id,,,color] = panels()[index];
  const panel = panelBounds(index);
  const {x,y,width,height} = panel;
  const compact = modes[mode].rows.length > 1;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x,y,width,height,compact ? 20 : layout.radius);
  ctx.clip();
  ctx.fillStyle = '#191922';
  ctx.fillRect(x,y,width,height);
  const gradient = ctx.createLinearGradient(0,y,0,y+height);
  gradient.addColorStop(0,'#222230');
  gradient.addColorStop(.22,color+'b5');
  gradient.addColorStop(.46,color+'ef');
  gradient.addColorStop(.73,color+'8f');
  gradient.addColorStop(1,'#181821');
  ctx.fillStyle = gradient;
  ctx.fillRect(x,y,width,height);

  const stripeDepth = height*.47;
  const stripeSlant = stripeDepth*.72;
  const stripeTint = ctx.createLinearGradient(0,y,0,y+stripeDepth);
  stripeTint.addColorStop(0,'#ffffff0d');
  stripeTint.addColorStop(.33,'#ffffff29');
  stripeTint.addColorStop(1,'#ffffff00');
  ctx.beginPath();
  for (let offset=-stripeSlant;offset<width;offset+=19) {
    ctx.moveTo(x+offset,y);
    ctx.lineTo(x+offset+stripeSlant,y+stripeDepth);
  }
  ctx.strokeStyle = stripeTint;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const character = byId.get(selection[id]);
  if (art) {
    const {image,face} = art;
    const [panX,panY,zoomPercent] = adjustment(id);
    const [anchorX,anchorY,faceWidth] = face ?? inferCrop(image);
    const faceScale = width*.49/(image.naturalWidth*faceWidth);
    const scale = Math.min(height*3.5/image.naturalHeight,faceScale)*zoomPercent/100;
    const panScale = compact ? .65 : 1;
    ctx.imageSmoothingQuality='high';
    ctx.shadowColor='#08080966';
    ctx.shadowBlur=18;
    drawSplash(image,x+width*.5+panX*panScale-image.naturalWidth*scale*anchorX,
      y+height*(compact ? .50 : .46)+panY*panScale-image.naturalHeight*scale*anchorY,
      scale,panel);
    ctx.shadowBlur=0;
    const headerFade = ctx.createLinearGradient(0,y,0,y+height*.36);
    headerFade.addColorStop(0,'#1c1c26d9');
    headerFade.addColorStop(.48,'#1c1c2670');
    headerFade.addColorStop(1,'#1c1c2600');
    ctx.fillStyle = headerFade;
    ctx.fillRect(x,y,width,height*.36);
  }
  if (showNames || !art) {
    const fadeStart = y+height*.58;
    const shade = ctx.createLinearGradient(0,fadeStart,0,y+height);
    shade.addColorStop(0,'#17172000');
    shade.addColorStop(.62,'#17172061');
    shade.addColorStop(1,'#171720f5');
    ctx.fillStyle=shade;
    ctx.fillRect(x,fadeStart,width,y+height-fadeStart);
  }

  const centerX = x+width/2;
  const radius = compact ? 43 : 59;
  const badgeCenter = y+height*(compact ? .135 : .143);
  const factionBadge = mode === 'factions';
  if (icon) {
    const glow = ctx.createRadialGradient(centerX,badgeCenter,0,centerX,badgeCenter,width*.61);
    glow.addColorStop(0,color+'df');
    glow.addColorStop(.45,color+'81');
    glow.addColorStop(1,color+'00');
    ctx.fillStyle = glow;
    ctx.fillRect(x,y,width,badgeCenter-y+width*.61);
    ctx.save();
    if (factionBadge) {
      ctx.shadowColor = '#080711e0';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
    } else {
      ctx.beginPath();
      ctx.arc(centerX,badgeCenter,radius,0,Math.PI*2);
      ctx.fillStyle = '#181821';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const scale = radius*(factionBadge ? 1.65 : 1.44)/Math.max(icon.naturalWidth,icon.naturalHeight);
    const w=icon.naturalWidth*scale, h=icon.naturalHeight*scale;
    ctx.drawImage(icon,centerX-w/2,badgeCenter-h/2,w,h);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (mode !== 'elements') {
    const maxLabel = width-34;
    ctx.font = '600 '+(compact ? 18 : 23)+'px '+cardFont;
    const lines = [''];
    for (const word of posterPanelName(id).split(' ')) {
      const last = lines.length-1;
      const joined = lines[last] ? lines[last]+' '+word : word;
      if (lines[last] && ctx.measureText(joined).width > maxLabel) lines.push(word);
      else lines[last] = joined;
    }
    const lineHeight = compact ? 20 : 25;
    const labelTop = badgeCenter + (icon ? radius+(factionBadge ? 4 : 9) : 0);
    const labelHeight = lines.length*lineHeight+8;
    const labelWidth = Math.min(maxLabel,Math.max(...lines.map(line=>ctx.measureText(line).width)));
    ctx.beginPath();
    ctx.roundRect(centerX-labelWidth/2-8,labelTop,labelWidth+16,labelHeight,8);
    ctx.fillStyle = '#1919228c';
    ctx.fill();
    ctx.save();
    ctx.shadowColor = '#101015d9';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = '#f1eff2';
    lines.forEach((line,i)=>ctx.fillText(line,centerX,labelTop+4+(i+.5)*lineHeight,maxLabel));
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.font = '700 '+(compact ? 24 : 30)+'px '+cardFont;
  ctx.fillStyle = '#fcfaf0';
  const name = characterName(character);
  if (showNames || !art) {
    ctx.fillText(art ? name : character ? name+' · '+t().failed : t().blank,
      x+width/2,y+height-(compact ? 24 : 36),width-24);
  }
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
  await cardFontsReady;
  if (epoch !== paintVersion) return;
  await Promise.all(panels().map(async panel => {
    const [id] = panel;
    const character = byId.get(selection[id]);
    const [art,icon] = await Promise.all([
      custom.get(id) ?? (character ? resolveArt(character,selectedOutfit(id),selectedForm(id)) : null), loadBadge(panel)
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
    button.setAttribute('aria-label',posterPanelName(id));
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
  $('show-names-label').textContent = t().showNames;
  $('show-names').checked = showNames;
  $('form-label').textContent = t().form;
  $('outfit-label').textContent = t().outfit;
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

function loadBadge([id,,,,,src]) {
  const icon = panelAttribute(id)?.icon ?? src;
  return icon ? imageFrom(icon).catch(()=>null) : null;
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
$('outfit').onchange=()=>{
  const value = $('outfit').value;
  if (value === 'custom') return;
  custom.delete(active);
  if (value) outfitSelections[characterKey(active)] = value;
  else delete outfitSelections[characterKey(active)];
  actionMessage='';
  persist();
  renderCropControls();
  paint();
};
$('form').onchange=()=>{
  const value = $('form').value;
  if (!value) return;
  custom.delete(active);
  formSelections[characterKey(active)] = value;
  actionMessage='';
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
  const outfit = selectedOutfit(id);
  const form = selectedForm(id);
  const uploadMode = mode;
  const url = URL.createObjectURL(file);
  try {
    if (!['image/png','image/webp'].includes(file.type)) throw new Error('Unsupported art');
    const image = await imageFrom(url);
    if (selection[id]!==selected || selectedOutfit(id)!==outfit || selectedForm(id)!==form) return;
    custom.set(id,{image});
    if (uploadMode===mode) {
      if (id===active) renderCropControls();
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
$('show-names').onchange=()=>{
  showNames=$('show-names').checked;
  persist();
  paint();
};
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
