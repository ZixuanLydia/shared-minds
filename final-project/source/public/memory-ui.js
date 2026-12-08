import { FORMS, COLORS, originalMemorySources, memoryHistory } from './memory-data.js?v=bcbd878f2df5';
import { LEAN_LIMIT, normalizeLean } from './flower-lean.js?v=bcbd878f2df5';
const $ = id => document.getElementById(id);
export const PLANT_DRAFT_KEY = 'memory-garden:plant-draft:v1';
const DEFAULT_PLANT_PARAMETERS = Object.freeze({openness:.55,scale:1,height:1.7,tilt:0,tiltAzimuth:0,yaw:0,transparency:.96});
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const direction = value => ((value + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const localDraftStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
function normalizePlantDraft(values) {
  if(!values || typeof values !== 'object' || typeof values.draftId !== 'string' || !values.draftId.trim())return null;
  const input=values.parameters??{}, parameters={...DEFAULT_PLANT_PARAMETERS};
  for(const [key,min,max] of [['openness',0,1],['scale',.55,1.4],['height',.9,2.4],['transparency',.45,1]]){
    if(Number.isFinite(input[key]))parameters[key]=clamp(input[key],min,max);
  }
  Object.assign(parameters,normalizeLean(input.tilt,input.tiltAzimuth));
  if(Number.isFinite(input.yaw))parameters.yaw=direction(input.yaw);
  if(Number.isFinite(input.seed))parameters.seed=Math.trunc(input.seed);
  return {draftId:values.draftId.trim().slice(0,128),
    thought:typeof values.thought==='string'?values.thought.slice(0,800):'',
    nickname:typeof values.nickname==='string'?values.nickname.slice(0,80):'',
    form:FORMS.some(item=>item.id===values.form)?values.form:'waterlily',
    color:COLORS.some(item=>item.id===values.color)?values.color:'lilac',parameters};
}
// Drafts use their own key. They never create a memory or modify a saved flower.
// Keep an in-session copy when browser storage is unavailable.
export function createPlantDraftCache(storage=localDraftStorage()) {
  let current=null, dirty=false, persisted=Boolean(storage);
  return {
    read(){
      if(dirty)return clone(current);
      try {
        const raw=storage?.getItem(PLANT_DRAFT_KEY);
        if(raw){const payload=JSON.parse(raw);if(payload?.version===1)current=normalizePlantDraft(payload.values);}
      } catch { persisted=false; }
      return clone(current);
    },
    save(values){
      const normalized=normalizePlantDraft(values);if(!normalized)return false;
      current=normalized;dirty=true;
      try {
        if(!storage)throw new Error('Storage unavailable');
        storage.setItem(PLANT_DRAFT_KEY,JSON.stringify({version:1,values:normalized}));
        dirty=false;persisted=true;
      } catch { persisted=false; }
      return persisted;
    },
    clear(){
      current=null;dirty=true;
      try {
        if(!storage)throw new Error('Storage unavailable');
        storage.removeItem(PLANT_DRAFT_KEY);dirty=false;persisted=true;
      } catch { persisted=false; }
      return persisted;
    },
    get status(){return {persisted};}
  };
}
const svg = contents => '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">' + contents + '</svg>';
export function flowerIcon(form) {
  if (form === 'sunflower') return svg(Array.from({length:12},(_,i)=>'<ellipse cx="24" cy="11" rx="3" ry="8" transform="rotate('+(i*30)+' 24 24)"/>').join('')+'<circle cx="24" cy="24" r="8" fill="currentColor" fill-opacity=".18"/><circle cx="24" cy="24" r="5"/>');
  if (form === 'tulip' || form === 'tall') return svg('<path d="M13 14C12 37 35 37 35 14L28 20L24 10L20 20Z"/><path d="M24 29V45M24 39C13 37 15 31 15 31C22 31 24 36 24 39Z"/>');
  if (form === 'hydrangea') return svg([[16,13],[29,12],[10,25],[23,24],[35,23],[18,35],[31,34]].map(([x,y])=>'<path d="M'+x+' '+y+'c-8-9-12 6-3 6c-7 8 7 12 6 3c9 6 11-8 3-7c5-9-10-9-6-2Z"/>').join(''));
  if (form === 'cherry') return svg([0,72,144,216,288].map(a=>'<path d="M24 25C9 19 9 5 19 5L24 9L29 5C39 5 38 19 24 25Z" transform="rotate('+a+' 24 24)"/>').join('')+'<circle cx="24" cy="24" r="3"/>');
  return svg('<path d="M24 35C12 28 7 18 8 15C17 16 23 22 24 35ZM24 35C36 28 41 18 40 15C31 16 25 22 24 35ZM24 35C16 21 17 10 24 4C31 10 32 21 24 35ZM24 35C9 35 3 26 4 22C15 21 20 28 24 35ZM24 35C39 35 45 26 44 22C33 21 28 28 24 35Z"/><path d="M24 35V45"/>');
}
// One optically balanced set is shared by flower choices, history and connections.
const CHOICE_ICON_BOUNDS = {
  sunflower: [3, 3, 42, 42],
  waterlily: [3.893575668334961, 4, 40.21284484863281, 41],
  tulip: [12.968311309814453, 10, 22.031688690185547, 35],
  cherry: [2.231182813644409, 5, 43.43619918823242, 41.4067497253418],
  hydrangea: [1.8638725280761719, 6.976500988006592, 44.147823333740234, 42.15962600708008],
};
export function flowerChoiceIcon(form) {
  const isTulip=form==='tulip'||form==='tall';
  // The selector's stem meets the underside of the cup rather than showing
  // through it. Keep the existing brand/history drawing unchanged.
  const source=isTulip?flowerIcon(form).replace('M24 29V45','M24 31.25V45'):flowerIcon(form);
  const [x,y,width,height]=CHOICE_ICON_BOUNDS[form==='tall'?'tulip':form]??CHOICE_ICON_BOUNDS.waterlily;
  const scale=(isTulip?42:40)/Math.max(width,height);
  const sx=scale*(isTulip?1.16:1),sy=scale;
  const drawing=source.replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'')
    .replace(' fill="currentColor" fill-opacity=".18"','')
    .replace(/<(path|ellipse|circle)(?=[\s>])/g,'<$1 vector-effect="non-scaling-stroke" stroke-width="1.25"');
  return svg('<g transform="translate(24 24) scale('+sx+' '+sy+') translate('+(-x-width/2)+' '+(-y-height/2)+')">'+drawing+'</g>')
    .replace('stroke-width="1.2"','stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"');
}

function text(tag, content, className) {
  const node=document.createElement(tag);node.textContent=content;if(className)node.className=className;return node;
}
function readingTitle(record) {
  const title=typeof record.title==='string'?record.title.trim():'';
  const thought=typeof record.thought==='string'?record.thought:'';
  if(!title)return 'Your memory';
  if(record.titleSource==='openai')return title;
  const comparable=value=>value.replace(/\s+/gu,' ').trim().toLocaleLowerCase();
  const fullDuplicate=comparable(title)===comparable(thought);
  if(record.sourceIds?.length&&!fullDuplicate)return title;
  const first=thought.split(/[\n。！？.!?]/u)[0].trim()||thought.trim();
  const automatic=first.length>52?first.slice(0,49).trimEnd()+'…':first;
  const prefix=title.match(/^(.*?)(?:…|\.{3})$/u)?.[1].trim();
  const duplicate=fullDuplicate||comparable(title)===comparable(automatic);
  return duplicate||(prefix&&comparable(thought).startsWith(comparable(prefix)))?'Your memory':title;
}
export function createMemoryUI({store,onFocus,onPlant,onPreview,onCancelPlant,onPlantSubmit,onPlantWithoutAI,onConnections,onCombine,onFusionSave,onFusionRetry,onFusionEdit,onSeparate,onImport,draftStorage}) {
  let timeline=false, form='waterlily', color='lilac';
  let connectionItems=[],selectedConnection=null,connectionSelect=null,bodyHint=false;
  const connectionButtons=new Map();
  let activeDraftId=null, draftSeed, draftAzimuth=0, draftNickname='', draftCleared=false;
  const draftCache=createPlantDraftCache(draftStorage===undefined?localDraftStorage():draftStorage);
  const date = value => new Date(value).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  const fullDate = value => new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
  function toggleMemories(open) {
    if(open&&!$('plant-panel').hidden)onCancelPlant();
    $('memories-panel').hidden=!open;$('memories-toggle').setAttribute('aria-expanded',String(open));
    if(open){renderMemories();$('memory-search').focus({preventScroll:true});}
  }
  function renderMemories() {
    const records=store.list(), query=$('memory-search').value.trim().toLocaleLowerCase();
    const filtered=records.filter(r=>(r.title+' '+r.thought+' '+r.author.name+' '+r.associations.join(' ')).toLocaleLowerCase().includes(query))
      .sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
    const list=$('memory-list');list.replaceChildren();let previous='';
    for(const record of filtered) {
      const day=date(record.createdAt);
      if(timeline&&day!==previous){list.append(text('p',day,'timeline-date'));previous=day;}
      const button=document.createElement('button');button.type='button';button.className='memory-button';button.dataset.flowerId=record.id;
      button.dataset.worldX=record.position[0].toFixed(4);button.dataset.worldZ=record.position[2].toFixed(4);
      button.style.setProperty('--flower-color',record.tint);button.setAttribute('aria-label','Revisit '+record.title);
      button.innerHTML=flowerChoiceIcon(record.form);
      const copy=text('span','','memory-copy');copy.append(text('strong',record.title),text('small',day));
      button.append(copy);
      if(record.sourceIds.length)button.append(text('span','Connected','memory-tag'));
      else if(record.isDemo)button.append(text('span','Sample','memory-tag'));
      button.addEventListener('click',()=>{toggleMemories(false);onFocus(record.id);});list.append(button);
    }
    list.hidden=!filtered.length;
    $('memory-empty').hidden=filtered.length>0;
    $('memory-empty').textContent=query?'No memories match your search.':'No memories yet.';
    $('memory-count').textContent=query?filtered.length+' of '+records.length:String(records.length);
    const countLabel=$('memory-count-label');
    if(countLabel)countLabel.textContent=records.length===1?'memory':'memories';
    $('view-all').setAttribute('aria-pressed',String(!timeline));$('view-timeline').setAttribute('aria-pressed',String(timeline));
  }
  function memoryLookup() {
    const records=new Map(store.list().map(record=>[record.id,record]));
    return id=>records.get(id);
  }
  function uniqueSources(records) {
    const seen=new Set();
    return records.filter(record=>{
      if(!record||typeof record.thought!=='string')return false;
      const key=record.id??[record.title,record.thought,record.createdAt].join('\u0000');
      if(seen.has(key))return false;seen.add(key);return true;
    });
  }
  function sourceArticles(target,records) {
    for(const record of uniqueSources(records)) {
      const article=text('article','','source-moment');
      article.dataset.sourceId=record.id??'';
      article.dataset.sourceKind=record.sourceIds?.length?'connection':'original';
      if(record.title)article.append(text('strong',record.title,'source-title'));
      article.append(text('p',record.thought),text('small',date(record.createdAt)));
      target.append(article);
    }
  }
  function sources(target,records,history=[]) {
    target.replaceChildren();sourceArticles(target,records);
    const earlier=uniqueSources(history).filter(record=>record.sourceIds?.length);
    if(earlier.length){
      const details=document.createElement('details');details.className='source-history';
      const list=text('div','','source-history-list');sourceArticles(list,earlier);
      details.append(text('summary','Earlier connections'),list);target.append(details);
    }
  }
  function sourceView(record,lookup=memoryLookup()) {
    const originals=uniqueSources(originalMemorySources(record,lookup));
    const leafIds=new Set(originals.map(source=>source.id));
    const history=uniqueSources(memoryHistory(record,lookup)).filter(source=>
      source.id!==record.id&&!leafIds.has(source.id)&&source.sourceIds?.length);
    return {originals,history};
  }
  function showMemory(record) {
    $('focus-reading').scrollTop=0;
    $('memory-reading-scroll').scrollTop=0;
    $('memory-title').textContent=readingTitle(record);$('memory-thought').textContent=record.thought;
    $('memory-meta').textContent=fullDate(record.createdAt)+(record.isDemo?' · Sample memory':'');
    const species=FORMS.find(f=>f.id===record.form);
    const palette=COLORS.find(c=>c.id===record.color);
    if(record.fusion||record.sourceIds?.length||record.secondForm){
      const baseForms=record.fusion?.baseForms??[record.form,record.secondForm];
      const labels=[...new Set(baseForms.filter(Boolean).map(form=>FORMS.find(item=>item.id===form)?.label||({tall:'Tulip',flared:'Water lily',cup:'Water lily'}[form]??form)))];
      $('memory-properties').textContent=labels.join(' × ')+' · Blended glass';
    }else $('memory-properties').textContent=(species?.label||record.form)+' · '+(palette?.label||record.color)+(record.secondaryColor?' + '+(COLORS.find(c=>c.id===record.secondaryColor||c.tint===record.secondaryColor)?.label||record.secondaryColor):'');
    const connected=Boolean(record.sourceIds?.length||record.sources?.length||record.fusion);
    const provenance=connected?sourceView(record):{originals:[],history:[]};
    $('memory-sources').hidden=!provenance.originals.length&&!provenance.history.length;
    sources($('memory-source-list'),provenance.originals,provenance.history);
    $('focus-memory').hidden=false;$('fusion-editor').hidden=true;clearConnections();
  }
  function clearConnections(){
    connectionItems=[];selectedConnection=null;connectionSelect=null;connectionButtons.clear();
    delete $('focus-reading').dataset.connectionMode;
    $('related-section').hidden=true;$('related-access').replaceChildren();
    $('connection-description').textContent='';$('connection-description').hidden=true;$('connection-hint').hidden=true;
    const feedback=$('connection-feedback');if(feedback)feedback.textContent='';
    delete $('connection-hint').dataset.quiet;
    $('find-connections').disabled=false;$('find-connections').textContent='Find Connections';
    $('find-connections').setAttribute('aria-describedby','connection-feedback');
  }
  function renderConnections(){
    const list=$('related-access');list.replaceChildren();connectionButtons.clear();
    for(const item of connectionItems){
      const record=item.record,selected=record.id===selectedConnection;
      const button=text('button','','related-memory');button.type='button';button.dataset.relatedId=record.id;
      button.style.setProperty('--flower-color',record.tint);
      button.setAttribute('aria-pressed',String(selected));button.setAttribute('aria-expanded',String(selected));
      button.setAttribute('aria-label','Select '+record.title+' to combine');
      const icon=text('span','','related-memory-icon');icon.innerHTML=flowerChoiceIcon(record.form);
      const copy=text('span','','related-memory-copy');copy.append(text('strong',record.title),text('span',record.thought,'related-memory-excerpt'));
      button.append(icon,copy);button.addEventListener('click',()=>selectConnection(record.id,{notify:true}));list.append(button);connectionButtons.set(record.id,button);
    }
  }
  function selectConnection(id,{notify=false}={}){
    if(!connectionItems.some(item=>item.record.id===id))return false;
    if(selectedConnection!==id){selectedConnection=id;renderConnections();}
    $('find-connections').disabled=false;
    const feedback=$('connection-feedback');if(feedback)feedback.textContent='';
    if(notify){connectionButtons.get(id)?.focus({preventScroll:true});connectionSelect?.(id);}
    return true;
  }
  function setBodyHint(active){bodyHint=Boolean(active);$('connection-hint-copy').textContent=bodyHint?'Pinch to combine':'Drag to combine';}
  function markConnectionInteraction(){$('connection-hint').dataset.quiet='true';}
  function setConnections(items,onSelect){
    connectionItems=items;connectionSelect=onSelect;
    selectedConnection=items.some(item=>item.record.id===selectedConnection)?selectedConnection:items[0]?.record.id??null;
    $('focus-reading').dataset.connectionMode='true';$('related-section').hidden=false;
    $('find-connections').textContent='Combine Memories';$('find-connections').disabled=!selectedConnection;
    $('connection-description').textContent=items.length?'':'No new related memories yet.';
    $('connection-description').hidden=Boolean(items.length);
    const feedback=$('connection-feedback');if(feedback)feedback.textContent='';
    $('find-connections').setAttribute('aria-describedby',items.length?'connection-feedback':'connection-description connection-feedback');
    $('connection-hint').hidden=!items.length;delete $('connection-hint').dataset.quiet;setBodyHint(bodyHint);
    renderConnections();
    if(selectedConnection)connectionSelect?.(selectedConnection);
  }
  function plantValues() {
    return {draftId:activeDraftId,form,color,thought:$('plant-thought').value.trim(),nickname:store.getNickname()||'',
      parameters:{openness:Number($('plant-openness').value)/100,scale:Number($('plant-size').value)/100,height:Number($('plant-height').value)/100,
        tilt:clamp(Number($('plant-tilt').value)*Math.PI/180,0,LEAN_LIMIT),tiltAzimuth:draftAzimuth,yaw:Number($('plant-yaw').value)*Math.PI/180,
        transparency:Number($('plant-transparency').value)/100,...(Number.isFinite(draftSeed)?{seed:draftSeed}:{})}};
  }
  function savePlantDraft() {
    if(!activeDraftId||draftCleared)return;
    // Preserve draft text and older nickname metadata without changing garden identity.
    draftCache.save({...plantValues(),thought:$('plant-thought').value,nickname:draftNickname});
    updateFreshControl();
  }
  function updateFreshControl() {
    const values=plantValues();
    const changed=Boolean(values.thought || values.form!=='waterlily' || values.color!=='lilac'
      || Number.isFinite(values.parameters.seed) || Object.entries(DEFAULT_PLANT_PARAMETERS).some(([key,value])=>!(key==='tiltAzimuth'&&values.parameters.tilt<1e-8)&&Math.abs(values.parameters[key]-value)>1e-8));
    $('plant-start-fresh').hidden=!activeDraftId||draftCleared||!changed;
  }
  function drawControls() {
    document.querySelectorAll('[data-form]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.form===form)));
    document.querySelectorAll('[data-color]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.color===color)));
    const values=plantValues().parameters;
    $('plant-openness-value').textContent=Math.round(values.openness*100)+'%';$('plant-size-value').textContent=values.scale.toFixed(2);
    $('plant-height-value').textContent=values.height.toFixed(2);$('plant-tilt-value').textContent=Math.round(values.tilt*180/Math.PI)+'°';$('plant-transparency-value').textContent=Math.round(values.transparency*100)+'%';
    $('plant-yaw-value').textContent=Math.round(values.yaw*180/Math.PI)+'°';
    updateFreshControl();
  }
  function freshDraft() {
    return {draftId:globalThis.crypto?.randomUUID?.()??'draft-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
      thought:'',nickname:store.getNickname(),form:'waterlily',color:'lilac',parameters:{...DEFAULT_PLANT_PARAMETERS}};
  }
  function showPlantDraft(draft) {
    activeDraftId=draft.draftId;draftSeed=draft.parameters.seed;draftNickname=draft.nickname;draftCleared=false;
    toggleMemories(false);$('memory-search').value='';$('plant-panel').hidden=false;
    $('plant-thought').value=draft.thought;
    setPlantAIState({});form=draft.form;color=draft.color;
    const p={...draft.parameters,...normalizeLean(draft.parameters.tilt,draft.parameters.tiltAzimuth)};
    draftAzimuth=p.tiltAzimuth;
    for(const [id,value] of [['plant-openness',p.openness*100],['plant-size',p.scale*100],['plant-height',p.height*100],
      ['plant-tilt',p.tilt*180/Math.PI],['plant-yaw',p.yaw*180/Math.PI],['plant-transparency',p.transparency*100]])$(id).value=Math.round(value);
    const fields=document.querySelector('.plant-fields');if(fields)fields.scrollTop=0;
    drawControls();
  }
  function startPlant() {
    showPlantDraft(draftCache.read()??freshDraft());
    onPlant(plantValues());$('plant-thought').focus({preventScroll:true});
  }
  function startFresh() {
    draftCache.clear();
    showPlantDraft(freshDraft());
    // Persist the empty replacement immediately, so a refresh cannot recover
    // the discarded thought or shape. This only touches the draft key.
    savePlantDraft();
    onPlant(plantValues());$('plant-thought').focus({preventScroll:true});
  }
  function closePlant(){ savePlantDraft();$('plant-panel').hidden=true; }
  function clearPlantDraft(){draftCleared=true;activeDraftId=null;draftSeed=undefined;draftAzimuth=0;draftNickname='';draftCache.clear();updateFreshControl();}
  function setPlantShape(values) {
    const p=values.parameters??values;
    if(FORMS.some(item=>item.id===values.form))form=values.form;
    if(COLORS.some(item=>item.id===values.color))color=values.color;
    if(Number.isFinite(p.openness))$('plant-openness').value=Math.round(p.openness*100);
    if(Number.isFinite(p.scale))$('plant-size').value=Math.round(p.scale*100);
    if(Number.isFinite(p.height))$('plant-height').value=Math.round(p.height*100);
    if(Number.isFinite(p.tilt)||Number.isFinite(p.tiltAzimuth)){
      const angle=Number.isFinite(p.tilt)?p.tilt:Number($('plant-tilt').value)*Math.PI/180;
      const bearing=Number.isFinite(p.tiltAzimuth)?p.tiltAzimuth:angle<0?0:draftAzimuth;
      const lean=normalizeLean(angle,bearing);draftAzimuth=lean.tiltAzimuth;
      $('plant-tilt').value=Math.round(lean.tilt*180/Math.PI);
    }
    if(Number.isFinite(p.yaw))$('plant-yaw').value=Math.round(direction(p.yaw)*180/Math.PI);
    if(Number.isFinite(p.transparency))$('plant-transparency').value=Math.round(p.transparency*100);
    if(Number.isFinite(p.seed))draftSeed=Math.trunc(p.seed);
    drawControls();
    if(!$('plant-panel').hidden)savePlantDraft();
  }
  function setPlantAIState({pending=false,error='',allowWithoutAI=false}={}) {
    $('plant-form').setAttribute('aria-busy',String(pending));
    $('plant-submit').disabled=pending;$('plant-submit').textContent=pending?'Finding a theme…':'Plant in Garden';
    $('plant-feedback').textContent=error;
    const fallback=$('plant-without-ai');if(fallback){fallback.hidden=!allowWithoutAI;fallback.disabled=pending;}
    for(const id of ['plant-thought','plant-openness','plant-size','plant-height','plant-tilt','plant-yaw','plant-transparency','plant-start-fresh'])$(id).disabled=pending;
    document.querySelectorAll('[data-form], [data-color]').forEach(button=>{button.disabled=pending;});
  }
  function setFusionAIState({pending=false,error='',retry=false}={}) {
    $('fusion-editor').setAttribute('aria-busy',String(pending));
    $('fusion-feedback').textContent=pending?'Finding what these moments share…':error;
    $('fusion-save').disabled=pending||!$('fusion-thought').value.trim();
    const button=$('fusion-retry');if(button){button.hidden=!retry;button.disabled=pending;}
  }
  function fusionValues(){return {thought:$('fusion-thought').value,title:$('fusion-title').value};}
  function applyFusionDraft(draft,expected) {
    // Even programmatic edits without an input event invalidate the snapshot.
    const current=fusionValues();
    if($('fusion-editor').hidden||current.thought!==expected.thought||current.title!==expected.title)return false;
    $('fusion-thought').value=draft.thought;$('fusion-title').value=draft.title;return true;
  }
  for(const species of FORMS) {
    const b=document.createElement('button');b.type='button';b.className='species-option';b.dataset.form=species.id;b.setAttribute('aria-label',species.label);
    const frame=text('span','','species-icon-frame');frame.innerHTML=flowerChoiceIcon(species.id);b.append(frame,text('span',species.label,'species-name'));b.addEventListener('click',()=>{form=species.id;drawControls();savePlantDraft();onPreview(plantValues());});$('species-options').append(b);
  }
  for(const palette of COLORS) {
    const b=document.createElement('button');b.type='button';b.className='color-option';b.dataset.color=palette.id;b.style.setProperty('--swatch',palette.tint);b.textContent=palette.label;
    b.addEventListener('click',()=>{color=palette.id;drawControls();savePlantDraft();onPreview(plantValues());});$('color-options').append(b);
  }
  $('memories-toggle').addEventListener('click',()=>toggleMemories($('memories-panel').hidden));
  $('memories-close').addEventListener('click',()=>toggleMemories(false));
  $('memory-search').addEventListener('input',renderMemories);
  $('view-all').addEventListener('click',()=>{timeline=false;renderMemories();});
  $('view-timeline').addEventListener('click',()=>{timeline=true;renderMemories();});
  $('plant-toggle').addEventListener('click',startPlant);
  $('plant-close').addEventListener('click',onCancelPlant);
  $('plant-start-fresh').addEventListener('click',startFresh);
  $('plant-without-ai')?.addEventListener('click',()=>{if($('plant-form').reportValidity())onPlantWithoutAI?.(plantValues());});
  for(const id of ['plant-openness','plant-size','plant-height','plant-tilt','plant-yaw','plant-transparency'])$(id).addEventListener('input',()=>{drawControls();savePlantDraft();onPreview(plantValues());});
  $('plant-thought').addEventListener('input',savePlantDraft);
  globalThis.addEventListener?.('pagehide',savePlantDraft);
  $('plant-form').addEventListener('submit',event=>{event.preventDefault();if($('plant-form').reportValidity())onPlantSubmit(plantValues());});
  $('find-connections').addEventListener('click',()=>{
    if($('focus-reading').dataset.connectionMode==='true'){
      if(selectedConnection){markConnectionInteraction();onCombine?.(selectedConnection);}
    }else onConnections();
  });
  $('fusion-editor').addEventListener('submit',event=>{event.preventDefault();if($('fusion-editor').reportValidity())onFusionSave({thought:$('fusion-thought').value.trim(),title:$('fusion-title').value.trim()});});
  $('fusion-retry')?.addEventListener('click',()=>onFusionRetry?.());
  for(const id of ['fusion-thought','fusion-title'])$(id)?.addEventListener('input',()=>{onFusionEdit?.();setFusionAIState({});});
  $('fusion-separate').addEventListener('click',onSeparate);
  renderMemories();drawControls();
  return {renderMemories,toggleMemories,showMemory,startPlant,closePlant,clearPlantDraft,setPlantShape,plantValues,setPlantAIState,setFusionAIState,fusionValues,applyFusionDraft,
    clearConnections,setConnections,selectConnection,selectedConnectionId:()=>selectedConnection,setBodyHint,markConnectionInteraction,
    readPlantDraft:()=>draftCache.read(),
    showFusion(first,second,draft,plan){
      $('focus-reading').scrollTop=0;$('fusion-fields').scrollTop=0;
      $('connection-hint').hidden=true;
      const feedback=$('connection-feedback');if(feedback)feedback.textContent='';
      $('focus-memory').hidden=true;$('fusion-editor').hidden=false;$('fusion-thought').value=draft.text;
      $('fusion-title').value=draft.title??'A new memory';$('fusion-feedback').textContent='';
      $('fusion-retry')?.setAttribute('hidden','');if($('fusion-retry'))$('fusion-retry').hidden=true;
      const lookup=memoryLookup();
      const provenance=plan?sourceView(plan,lookup):{
        originals:uniqueSources([first,second].flatMap(record=>originalMemorySources(record,lookup))),
        history:uniqueSources([first,second].flatMap(record=>[...memoryHistory(record,lookup),record])).filter(record=>record.sourceIds?.length)
      };
      $('fusion-save').disabled=false;sources($('fusion-sources'),provenance.originals,provenance.history);
    },hideFusion(record){showMemory(record);}
  };
}
