// Memory Garden's local persistence boundary. Cloud synchronization is separate.
// Existing Secret Garden keys are read once for migration and never rewritten.
export const MEMORY_STORAGE_KEY = 'memory-garden:memories:v1';
export const POSITION_RADIUS = 5.4;
export const FORMS = Object.freeze([
  { id: 'sunflower', label: 'Sunflower', description: 'A bright centre and radiating petals' },
  { id: 'waterlily', label: 'Water lily', description: 'Pointed petals opening in soft layers' },
  { id: 'tulip', label: 'Tulip', description: 'A tall, gently opening glass cup' },
  { id: 'cherry', label: 'Cherry blossom', description: 'Five broad, lightly notched petals' },
  { id: 'hydrangea', label: 'Hydrangea', description: 'Small flowers growing together in a rounded cluster' },
].map(Object.freeze));
export const COLORS = Object.freeze([
  { id: 'peach', label: 'Peach', tint: '#ffd1ba' },
  { id: 'lilac', label: 'Lilac', tint: '#dec1f4' },
  { id: 'blue', label: 'Ice blue', tint: '#bde6f9' },
  { id: 'champagne', label: 'Champagne', tint: '#f2dfad' },
].map(Object.freeze));

const KNOWN_FORMS = new Set([...FORMS.map(form => form.id), 'flared', 'tall', 'cup']);
const LEGACY_KEYS = ['secret-garden:v1', 'secret-garden:shared:v1'];
const STUDY_KEY = 'secret-garden:spatial-study:v1';
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const hasHan = value => /\p{Script=Han}/u.test(value);
const text = (value, limit = 4000) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const number = (value, fallback, min, max) => Number.isFinite(value) ? clamp(value, min, max) : fallback;
const yawAngle = value => {
  if (!Number.isFinite(value)) return 0;
  if (value >= -Math.PI && value <= Math.PI) return value;
  const turn = Math.PI * 2;
  return ((value + Math.PI) % turn + turn) % turn - Math.PI;
};
const palette = id => COLORS.find(color => color.id === id) ?? COLORS[0];
const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function seedFromId(value) {
  let hash = 2166136261;
  for (const character of String(value)) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
  return hash >>> 0;
}

const THEMES = [
  { id: 'belonging', label: 'Belonging', zh: '归属', cue: /故乡|家乡|想家|回家|归属|家人|全家|奶奶|外婆|妈妈|爸爸|团圆|\b(?:home|hometown|homesick|belong|belonging|grandmother|grandma|mother|father|family|reunion)\b/i, ending: 'bring a familiar sense of belonging into the present', endingZh: '让熟悉的人与地方在此刻继续陪伴自己' },
  { id: 'memory', label: 'Memory', zh: '回忆', cue: /回忆|记忆|记得|想起|旧信|从前|小时候|童年|过去|\b(?:remember|remembering|memory|memories|old letter|childhood|used to|the past)\b/i, ending: 'keep a small part of the past present in everyday life', endingZh: '让过去的一小部分在现在的生活里继续发光' },
  { id: 'connection', label: 'Connection', zh: '联系', cue: /相遇|联系|连接|陌生人|朋友|友谊|一起|彼此|聊天|电话|通话|\b(?:meet|meeting|connection|connect|connected|stranger|friend|friends|friendship|together|conversation|call|called|phone|each other)\b/i, ending: 'make room for one experience to reach another', endingZh: '让各自的经历有了可以相遇的地方' },
  { id: 'care', label: 'Care', zh: '照顾', cue: /照顾|照料|陪伴|关心|温柔|拥抱|守护|照看|\b(?:care|caring|tender|tenderness|gentle|gently|hug|cared for|look after|company|companionship|warmth)\b/i, ending: 'show how small gestures can make care tangible', endingZh: '让关心从一种感受变成可以记住的小事' },
  { id: 'stillness', label: 'Stillness', zh: '安静', cue: /安静|静谧|寂静|平静|宁静|慢下来|停下来|休息|睡|独处|\b(?:quiet|stillness|silent|silence|calm|peace|peaceful|slow|rest|sleep|alone|pause|nowhere to rush)\b/i, ending: 'create a little space to slow down and notice the moment', endingZh: '在生活里留出一处可以慢下来、看见自己的空间' },
  { id: 'light', label: 'Light', zh: '光', cue: /光|灯|照亮|阳光|月亮|日落|黎明|\b(?:light|lights|glow|moon|moonlight|sun|sunlight|sunshine|lamp|candle|sunset|dawn|morning)\b/i, ending: 'let an ordinary detail become something worth holding onto', endingZh: '让平常的一点光成为值得留住的片刻' },
  { id: 'growth', label: 'Growth', zh: '成长', cue: /重新开始|新开始|新的开始|重来|改变|变化|成长|长大|出发|勇气|\b(?:new start|new beginning|begin again|start over|change|changing|grow|growth|growing|courage|beginning|learn|learning)\b/i, ending: 'leave an opening for the next small beginning', endingZh: '为下一次小小的开始留出空间' },
  { id: 'hope', label: 'Hope', zh: '期待', cue: /希望|盼望|期待|明天|未来|愿望|\b(?:hope|hopeful|hoping|tomorrow|future|looking forward|wish|wishes|dream of)\b/i, ending: 'hold open the possibility of what could come next', endingZh: '让尚未到来的可能有一个可以生长的位置' },
  { id: 'longing', label: 'Longing', zh: '思念', cue: /失去|离别|告别|遗憾|想念|思念|想家|\b(?:loss|lose|lost|goodbye|farewell|regret|miss|missing|long for|longing|homesick)\b/i, ending: 'give something absent a place in the present', endingZh: '给不在身边的人与事留下一点温度' },
  { id: 'nature', label: 'Nature', zh: '自然', cue: /树|森林|花园|大海|海边|河流|天空|风|树叶|雨|\b(?:tree|trees|forest|garden|sea|ocean|shore|river|sky|wind|leaf|leaves|nature|rain|walk)\b/i, ending: 'give an inner feeling a shape in the world outside', endingZh: '让心里的感受在外面的世界找到形状' },
  { id: 'joy', label: 'Joy', zh: '快乐', cue: /快乐|开心|喜悦|高兴|笑|庆祝|\b(?:happy|happiness|joy|joyful|delighted|smile|smiling|laughter|celebrate|celebration)\b/i, ending: 'make a small place for joy to be noticed and remembered', endingZh: '为值得被注意到的快乐留下一点位置' },
  { id: 'meals', label: 'Everyday', zh: '日常', cue: /晚饭|晚餐|早饭|早餐|吃饭|饭菜|厨房|餐桌|饭桌|\b(?:dinner|supper|breakfast|meal|meals|kitchen|cooking|dining table)\b/i, ending: 'turn the details of an ordinary day into something to keep', endingZh: '让普通一天里的细节成为值得留下的记忆' },
];
const GENERIC = new Set(['reflection', 'curiosity', 'everyday', 'warmth']);
const STOP = new Set('a an the i me my mine we us our ours you your they their it its is are was were be been being am do does did have has had of and or but for from to in on at with as by this that these those today yesterday very just then than so something anything every day moment moments memory memories thought thoughts feel felt really one two would could should can into about 我 我们 你 你们 他 她 它 的 了 是 在 和 与 就 很 也 有 又 都 这 那 一个 今天 昨天 时候 觉得 感觉 事情 记忆'.split(' '));

export function suggestAssociations(thought) {
  const line = text(thought);
  const matches = THEMES.filter(theme => theme.cue.test(line)).map(theme => theme.label);
  return matches.length ? matches.slice(0, 8) : ['Reflection'];
}

function normalizeAssociations(value, thought) {
  const labels = Array.isArray(value) ? value : suggestAssociations(thought);
  return [...new Map(labels.filter(label => typeof label === 'string' && label.trim()).map(label => {
    const clean = text(label, 48); return [clean.toLocaleLowerCase(), clean];
  })).values()].slice(0, 12);
}

function groundPosition(value, fallback = [0, 0, 0]) {
  const coordinates = Array.isArray(value) ? value : value && typeof value === 'object' ? [value.x, value.y, value.z] : fallback;
  let x = Number.isFinite(coordinates[0]) ? coordinates[0] : fallback[0];
  let z = Number.isFinite(coordinates[2]) ? coordinates[2] : fallback[2];
  const radius = Math.hypot(x, z);
  if (radius > POSITION_RADIUS) { x *= POSITION_RADIUS / radius; z *= POSITION_RADIUS / radius; }
  return [x, 0, z];
}

function titleFor(thought) {
  const first = thought.split(/[\n。！？.!?]/u)[0].trim() || thought;
  return first.length > 52 ? first.slice(0, 49).trimEnd() + '…' : first;
}

function normalizeAuthor(value, fallback = { id: 'local-gardener', name: 'Local gardener' }) {
  const author = value && typeof value === 'object' ? value : fallback;
  return { id: text(author.id, 128) || fallback.id, name: text(author.name ?? author.nickname, 80) || fallback.name };
}

function parameterValues(input, id) {
  const values = { ...(input.appearance ?? {}), ...(input.parameters ?? {}) };
  for (const key of ['height', 'scale', 'openness', 'tilt', 'tiltAzimuth', 'yaw', 'transparency', 'seed']) if (input[key] !== undefined) values[key] = input[key];
  return {
    height: number(values.height, 1.7, .8, 2.7),
    scale: number(values.scale ?? values.size, 1, .55, 1.6),
    openness: number(values.openness ?? input.bloom, .65, 0, 1),
    // Keep a legacy signed tilt intact; the renderer maps its sign to a bearing.
    tilt: number(values.tilt, 0, -Math.PI / 3, Math.PI / 3),
    tiltAzimuth: yawAngle(values.tiltAzimuth),
    yaw: yawAngle(values.yaw),
    transparency: number(values.transparency, .96, .35, 1),
    seed: Number.isFinite(values.seed) ? Math.trunc(values.seed) : seedFromId(id),
  };
}

const MAX_ORIGINALS = 128;
const MAX_LINEAGE = 256;
const canonicalForm = value => ({ flared: 'waterlily', tall: 'tulip', cup: 'tulip' }[value] || (FORMS.some(item => item.id === value) ? value : 'waterlily'));
function normalizedFusion(value) {
  if (!value || value.version !== 2 || !Array.isArray(value.baseForms) || value.baseForms.length !== 2) return null;
  if (!value.baseForms.every(form => KNOWN_FORMS.has(form))) return null;
  const colors = Array.isArray(value.palette) ? [...new Set(value.palette.map(hex).filter(Boolean))].sort().slice(0, MAX_ORIGINALS) : [];
  return { version: 2, baseForms: value.baseForms.map(canonicalForm).sort(),
    sourceCount: Math.trunc(number(value.sourceCount, 2, 2, MAX_ORIGINALS)),
    depth: Math.trunc(number(value.depth, 1, 1, MAX_ORIGINALS)), palette: colors,
    foundationId: text(value.foundationId, 512) || value.baseForms.map(canonicalForm).sort().join('|') };
}
function sourceSnapshot(record) {
  const snapshot = { id: record.id, title: record.title, thought: record.thought, author: normalizeAuthor(record.author),
    nickname: record.author?.name ?? record.nickname ?? 'Local gardener', associations: [...(record.associations ?? [])], form: record.form, color: record.color,
    tint: record.tint, secondaryColor: record.secondaryColor, secondForm: record.secondForm,
    parameters: clone(record.parameters ?? {}), position: [...(record.position ?? [0, 0, 0])], createdAt: record.createdAt,
    updatedAt: record.updatedAt, sourceIds: [...(record.sourceIds ?? [])] };
  if (record.fusion) snapshot.fusion = clone(record.fusion);
  return snapshot;
}
function normalizedSnapshots(values, limit, options, excludeId) {
  if (!Array.isArray(values) || values.length > limit) return null;
  const snapshots = new Map();
  for (const value of values) {
    const record = normalizeMemory({ ...value, sources: [], originals: undefined, lineage: undefined }, { ...options, flatSnapshot: true });
    if (!record || record.id === excludeId) return null;
    if (!snapshots.has(record.id)) snapshots.set(record.id, sourceSnapshot(record));
  }
  return [...snapshots.values()];
}

// Flat, immutable ancestry avoids recursively embedding an ever larger binary
// tree. Frozen source snapshots take precedence over subsequently edited records.
function ancestry(record, lookup) {
  const external = typeof lookup === 'function' ? lookup : Array.isArray(lookup)
    ? id => lookup.find(item => item?.id === id) : lookup instanceof Map ? id => lookup.get(id) : () => null;
  const known = new Map(), history = new Map(), leaves = new Map(), depths = new Map(), visiting = new Set(), visited = new Set();
  let invalid = false;
  function indexMetadata(value) {
    for (const list of [value?.lineage, value?.originals, value?.sources]) {
      if (!Array.isArray(list)) continue;
      if (list.length > MAX_LINEAGE) { invalid = true; continue; }
      for (const entry of list) if (entry?.id && !known.has(entry.id)) known.set(entry.id, entry);
    }
  }
  indexMetadata(record);
  function visit(value, root = false) {
    if (!value?.id || !value.thought) { invalid = true; return; }
    if (visiting.has(value.id)) { invalid = true; return; }
    if (visited.has(value.id)) return depths.get(value.id) ?? 0;
    if (visited.size + visiting.size >= MAX_LINEAGE + 1) { invalid = true; return; }
    visiting.add(value.id);
    indexMetadata(value);
    // Older snapshots omit child arrays but still retain the source IDs. The
    // matching saved record supplies its immutable source metadata, not its text.
    indexMetadata(external(value.id));
    const ids = Array.isArray(value.sourceIds) ? [...new Set(value.sourceIds)].slice(0, 2) : [];
    let depth = 0;
    if (ids.length) {
      for (const id of ids) depth = Math.max(depth, 1 + (visit(known.get(id) ?? external(id)) ?? 0));
    } else leaves.set(value.id, sourceSnapshot(value));
    visiting.delete(value.id); visited.add(value.id);depths.set(value.id, depth);
    if (!root) history.set(value.id, sourceSnapshot(value));
    return depth;
  }
  visit(record, true);
  if (leaves.size > MAX_ORIGINALS || history.size > MAX_LINEAGE) invalid = true;
  return { originals: [...leaves.values()].sort((a, b) => a.id.localeCompare(b.id)),
    lineage: [...history.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)), depth: depths.get(record?.id) ?? 0, invalid };
}
export function originalMemorySources(record, lookup) { return clone(ancestry(record, lookup).originals); }
export function memoryHistory(record, lookup) { return clone(ancestry(record, lookup).lineage); }
function fusionLineage(first, second, lookup) {
  const a = ancestry(first, lookup), b = ancestry(second, lookup);
  if (a.invalid || b.invalid) throw new RangeError('The original sources could not be fully read. Choose another memory.');
  const aIds = new Set(a.originals.map(item => item.id)), bIds = new Set(b.originals.map(item => item.id));
  if (![...aIds].some(id => !bIds.has(id)) || ![...bIds].some(id => !aIds.has(id))) {
    const error = new RangeError('These memories already contain the same original moments. Choose a memory with a new experience.');
    error.code = 'NO_NEW_ORIGINALS'; throw error;
  }
  const originals = new Map(), lineage = new Map();
  // Frozen ancestry is selected deterministically even when two old combinations
  // share a source that was edited between their creation dates.
  for (const [record, data] of [[first, a], [second, b]].sort(([x], [y]) => Date.parse(x.createdAt) - Date.parse(y.createdAt) || x.id.localeCompare(y.id))) {
    for (const entry of data.originals) if (!originals.has(entry.id)) originals.set(entry.id, entry);
    for (const entry of data.lineage) if (!lineage.has(entry.id)) lineage.set(entry.id, entry);
    lineage.set(record.id, sourceSnapshot(record));
  }
  if (originals.size > MAX_ORIGINALS || lineage.size > MAX_LINEAGE) throw new RangeError('This connection has reached its history limit. Start another memory to keep every original intact.');
  return { originals: [...originals.values()].sort((x, y) => x.id.localeCompare(y.id)),
    lineage: [...lineage.values()].sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt) || x.id.localeCompare(y.id)), a, b };
}
function foundationFor(record, data) {
  if (record.fusion) return normalizedFusion(record.fusion);
  if (!record.sourceIds.length) return null;
  const nodes = new Map([...data.lineage, record].map(item => [item.id, item]));
  const foundations = [...nodes.values()].filter(item => item.sourceIds.length === 2 && item.sourceIds.every(id => nodes.has(id) && nodes.get(id).sourceIds.length === 0));
  const base = foundations.sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt) || [...x.sourceIds].sort().join('|').localeCompare([...y.sourceIds].sort().join('|')))[0] ?? record;
  return { version: 2, baseForms: [canonicalForm(base.form), canonicalForm(base.secondForm ?? base.form)].sort(),
    palette: data.originals.map(item => item.tint).sort(), sourceCount: data.originals.length,
    depth: 1, foundationId: [...base.sourceIds].sort().join('|') || base.id };
}

export function normalizeMemory(input, options = {}) {
  if (!input || typeof input !== 'object') return null;
  const thought = text(input.thought ?? input.originalThought ?? input.text);
  const id = text(input.id ?? options.id, 128);
  if (!thought || !id) return null;
  const now = options.now ?? new Date().toISOString();
  if (input.createdAt !== undefined && !validDate(input.createdAt)) return null;
  const createdAt = validDate(input.createdAt) ? new Date(input.createdAt).toISOString() : now;
  const updatedAt = validDate(input.updatedAt) ? new Date(Math.max(Date.parse(input.updatedAt), Date.parse(createdAt))).toISOString() : createdAt;
  const form = KNOWN_FORMS.has(input.form ?? input.appearance?.form) ? input.form ?? input.appearance.form : 'waterlily';
  const colorId = input.color ?? input.appearance?.color;
  const color = COLORS.some(entry => entry.id === colorId) ? colorId : colorId === 'ice-blue' ? 'blue' : 'peach';
  const author = normalizeAuthor(input.author ?? { id: options.author?.id, name: input.nickname }, options.author);
  const record = { version: 1, id, title: text(input.title, 100) || titleFor(thought), thought, author,
    nickname: author.name, associations: normalizeAssociations(input.associations, thought), form, color,
    tint: hex(input.tint) ?? palette(color).tint, secondaryColor: hex(input.secondaryColor),
    secondForm: KNOWN_FORMS.has(input.secondForm) ? input.secondForm : null,
    parameters: parameterValues(input, id), position: groundPosition(input.position), createdAt, updatedAt,
    sourceIds: Array.isArray(input.sourceIds) ? [...new Set(input.sourceIds.map(id => text(id, 128)).filter(Boolean))].slice(0, 2) : [],
    sources: [], isDemo: input.isDemo === true };
  // A short AI theme can intentionally equal a very short original sentence.
  // Keep its origin so reading does not mistake it for the legacy truncation.
  if (input.titleSource === 'openai') record.titleSource = 'openai';
  if (Array.isArray(input.sources)) {
    record.sources = input.sources.slice(0, 2).map(source => normalizeMemory({ ...source, sources: [], originals: undefined, lineage: undefined }, { now, author, flatSnapshot: true })).filter(Boolean).map(sourceSnapshot);
    if (record.sources.length) record.sourceIds = record.sources.map(source => source.id);
  }
  const profile = normalizedFusion(input.fusion);
  if (profile) record.fusion = profile;
  if (!options.flatSnapshot) {
    for (const [key, limit] of [['originals', MAX_ORIGINALS], ['lineage', MAX_LINEAGE]]) {
      if (input[key] === undefined) continue;
      const entries = normalizedSnapshots(input[key], limit, { now, author }, id);
      if (!entries || key === 'originals' && entries.some(entry => entry.sourceIds.length)) return null;
      record[key] = entries;
    }
    if (record.fusion && record.originals?.length) record.fusion.sourceCount = record.originals.length;
  }
  if (input.legacy && typeof input.legacy === 'object') record.legacy = clone(input.legacy);
  return record;
}

function tokensFor(line) {
  let pieces;
  if (typeof Intl?.Segmenter === 'function') pieces = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(line)].filter(part => part.isWordLike).map(part => part.segment);
  else pieces = line.match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(pieces.map(word => word.normalize('NFKC').toLocaleLowerCase()).filter(word => word.length > 1 && !STOP.has(word)));
}

function relationship(first, second) {
  const a = text(first?.thought ?? first), b = text(second?.thought ?? second);
  const sharedThemes = THEMES.filter(theme => theme.cue.test(a) && theme.cue.test(b));
  const labelsA = new Map(normalizeAssociations(first?.associations, a).map(label => [label.toLocaleLowerCase(), label]));
  const labelsB = new Set(normalizeAssociations(second?.associations, b).map(label => label.toLocaleLowerCase()));
  const sharedLabels = [...labelsA].filter(([key]) => labelsB.has(key) && !GENERIC.has(key)).map(([,label]) => label);
  const wordsA = tokensFor(a), wordsB = tokensFor(b);
  const sharedWords = [...wordsA].filter(word => wordsB.has(word));
  const chinese = hasHan(a + b);
  const keywords = [...new Set([...sharedThemes.map(theme => chinese ? theme.zh : theme.label), ...sharedLabels, ...sharedWords])].slice(0, 6);
  const labelScore = sharedLabels.length / Math.max(1, labelsA.size + labelsB.size - sharedLabels.length);
  const wordScore = sharedWords.length / Math.max(1, wordsA.size + wordsB.size - sharedWords.length);
  const score = clamp(sharedThemes.length * .22 + labelScore * .45 + wordScore * .45, 0, 1);
  const reason = sharedThemes.length
    ? chinese ? '两段记忆都触及' + sharedThemes.slice(0, 2).map(theme => theme.zh).join('与') + '。'
      : 'Both memories touch on ' + sharedThemes.slice(0, 2).map(theme => theme.label.toLowerCase()).join(' and ') + '.'
    : sharedWords.length ? chinese ? '两段记忆里出现了相近的具体细节。' : 'These memories share concrete details.'
      : chinese ? '可以把两段经历并置，寻找属于自己的联系。' : 'Place these moments together and explore your own connection.';
  return { a, b, chinese, sharedThemes, keywords, score, reason };
}

export function rankConnections(source, memories, limit = 4) {
  if (!source || !Array.isArray(memories)) return [];
  const lookup = new Map(memories.filter(record => record?.id).map(record => [record.id, record]));
  const own = new Set(originalMemorySources(source, lookup).map(item => item.id));
  return memories.filter(record => {
    if (!record || record.id === source.id) return false;
    const other = new Set(originalMemorySources(record, lookup).map(item => item.id));
    return [...own].some(id => !other.has(id)) && [...other].some(id => !own.has(id));
  }).map(record => {
    const relation = relationship(source, record);
    return { record: clone(record), score: relation.score, keywords: relation.keywords, reason: relation.reason, method: 'local-rules' };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || Date.parse(b.record.createdAt) - Date.parse(a.record.createdAt) || a.record.id.localeCompare(b.record.id)).slice(0, Math.max(0, limit));
}

// A transparent, editable local draft. Quotes preserve source statements rather
// than treating a similarity score as evidence for an invented event or feeling.
export function draftConnection(first, second) {
  const relation = relationship(first, second);
  const { a, b, chinese, sharedThemes, keywords, reason } = relation;
  const qa = chinese ? '「' + a + '」' : '“' + a + '”';
  const qb = chinese ? '「' + b + '」' : '“' + b + '”';
  const uncertain = /[?？]|不|没有|未曾|也许|可能|如果|\b(?:not|no|never|maybe|might|if|wish|without)\b|n[’']t\b/i;
  const alone = /独处|一个人|\balone\b|\bby myself\b/i;
  const call = /电话|通话|来电|\b(?:call|called|phone)\b/i;
  let draft;
  if (uncertain.test(a) || uncertain.test(b)) {
    draft = chinese ? '把' + qa + '与' + qb + '放在一起，也许能看见两段经历如何彼此回应，同时保留各自的疑问与感受。'
      : 'Holding ' + qa + ' beside ' + qb + ' leaves room to explore how these experiences answer one another, without losing the uncertainty in either.';
  } else if ((alone.test(a) && call.test(b)) || (alone.test(b) && call.test(a))) {
    draft = chinese ? '独处与一通电话让这两段记忆相遇：' + qa + '与' + qb + '，一起留下一个人生活、也与他人保持联系的片刻。'
      : 'Solitude and a phone call connect these moments: ' + qa + ' and ' + qb + ' hold space for being on your own while staying connected to someone else.';
  } else if (sharedThemes.length) {
    const theme = sharedThemes[0];
    draft = chinese ? qa + '与' + qb + '在这里相遇，' + theme.endingZh + '。'
      : 'Together, ' + qa + ' and ' + qb + ' ' + theme.ending + '.';
  } else {
    draft = chinese ? '把' + qa + '带进' + qb + '的记忆里，让两个原本分开的片刻在这里彼此照见。'
      : 'Carrying ' + qa + ' into the memory of ' + qb + ' lets two separate moments illuminate one another.';
  }
  return { text: draft, keywords, reason, method: 'local-rules' };
}

function randomId() {
  return globalThis.crypto?.randomUUID?.() ?? 'memory-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

function read(storage, key) {
  try {
    const raw = storage?.getItem(key) ?? null;
    if (raw === null) return { exists: false, payload: null, raw: null };
    try { return { exists: true, payload: JSON.parse(raw), raw }; }
    catch { return { exists: true, payload: null, raw, error: 'invalid-json' }; }
  } catch { return { exists: false, payload: null, raw: null, error: 'unavailable' }; }
}

function latestRecords(...lists) {
  const merged = new Map();
  for (const list of lists) for (const value of list ?? []) {
    const record = normalizeMemory(value);
    if (!record) continue;
    const current = merged.get(record.id);
    if (!current || Date.parse(record.updatedAt) >= Date.parse(current.updatedAt)) merged.set(record.id, record);
  }
  return [...merged.values()];
}

function legacyPosition(value, index) {
  if (Array.isArray(value)) return groundPosition(value);
  if (value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)) {
    // The old 2.5D app stores normalized screen X/Y plus a depth layer. Preserve
    // those originals in legacy metadata and give the copy a grounded 3D pose.
    return groundPosition([(value.x - .52) * 7, 0, (value.y - .53) * 7 + value.z * .055]);
  }
  const angle = index * 2.399963; return [Math.cos(angle) * 2, 0, Math.sin(angle) * 2];
}

function legacyMemories(storage, now) {
  const imported = [], keys = [], owners = [];
  let uncertainEmpty = false;
  for (const key of LEGACY_KEYS) {
    const saved = read(storage, key);
    if (saved.error) uncertainEmpty = true;
    if (!saved.exists || !saved.payload || saved.payload.version !== 1) continue;
    keys.push(key);
    const stored = saved.payload;
    if (stored.author?.id && stored.author?.name) owners.push(normalizeAuthor(stored.author));
    let values = Array.isArray(stored.flowers) ? clone(stored.flowers) : [];
    if (key.includes(':shared:')) {
      const byId = new Map(values.map(value => [value.id, value]));
      for (const operation of Array.isArray(stored.outbox) ? stored.outbox : []) {
        if (operation?.kind === 'create' && operation.record?.id && !byId.has(operation.record.id)) byId.set(operation.record.id, clone(operation.record));
        const value = byId.get(operation?.id);
        if (value && operation.kind === 'position') value.position = clone(operation.position);
        if (value?.appearance && Number.isFinite(operation?.openness)) value.appearance.openness = Math.max(value.appearance.openness, operation.openness);
      }
      // The new garden is personal: shared caches may also contain classmates'
      // records, which remain in the old app rather than becoming your memories.
      values = [...byId.values()].filter(value => value.author?.id === stored.author?.id);
    }
    values.forEach((value, index) => {
      if (!value?.id || !value?.thought || !value?.author?.id || !validDate(value.createdAt)) return;
      const record = normalizeMemory({ ...value,
        position: legacyPosition(value.position, index),
        parameters: { ...value.appearance, height: 1.45 + (seedFromId(value.id) % 50) / 100,
          scale: number(value.appearance?.size, 1, .55, 1.6), seed: seedFromId(value.id) },
        legacy: { key, id: value.id, appearance: clone(value.appearance ?? {}), position: clone(value.position), growth: clone(value.growth ?? []) } }, { now });
      if (record) imported.push(record);
    });
  }
  return { records: latestRecords(imported), keys, author: owners[0], uncertainEmpty };
}

function demoMemories(storage, now) {
  const positions = read(storage, STUDY_KEY).payload?.positions;
  const base = [
    { id: 'stillness', title: 'A quiet morning', thought: 'A slow morning, with nowhere to rush.', form: 'waterlily', color: 'lilac', associations: ['Stillness', 'Light'], parameters: { height: 1.72, scale: 1.02, openness: .73, seed: 2 }, position: [-2.2, 0, .1] },
    { id: 'belonging', title: 'A familiar voice', thought: 'A conversation that made the distance feel smaller.', form: 'tulip', color: 'blue', associations: ['Connection', 'Care'], parameters: { height: 1.98, scale: .88, openness: .58, seed: 3 }, position: [.2, 0, -1.6] },
    { id: 'warmth', title: 'The way home', thought: 'The light was beautiful on the walk home.', form: 'sunflower', color: 'peach', associations: ['Light', 'Connection'], parameters: { height: 1.42, scale: 1.02, openness: .83, seed: 4 }, position: [2.1, 0, .7] },
  ];
  return base.map((value, index) => {
    const saved = Array.isArray(positions) && positions.find(entry => entry?.id === value.id)?.position;
    if (Array.isArray(saved) && saved.length === 3 && saved.every(Number.isFinite) && saved[1] === 0 && Math.hypot(saved[0], saved[2]) <= POSITION_RADIUS) value.position = saved;
    return normalizeMemory({ ...value, author: { id: 'memory-garden-demo', name: 'Memory Garden' }, isDemo: true,
      createdAt: new Date(Date.parse(now) - (2 - index) * 86400000).toISOString() }, { now });
  });
}

export function createMemoryStore(storage, options = {}) {
  if (storage === undefined) {
    try { storage = globalThis.localStorage; } catch { storage = null; }
  }
  const clock = options.now ?? (() => new Date().toISOString());
  const now = () => { const value = clock(); return validDate(value) ? new Date(value).toISOString() : new Date().toISOString(); };
  const listeners = new Set();
  const storageKey = options.scope ? MEMORY_STORAGE_KEY + ':' + encodeURIComponent(String(options.scope)) : MEMORY_STORAGE_KEY;
  let state = { mode: 'local', persisted: true, available: Boolean(storage?.getItem && storage?.setItem), message: '', count: 0, imported: 0 };
  let author, memories = [], migration, corruptOriginal = null;
  const initial = read(storage, storageKey);
  const initialTime = now();
  const validPayload = initial.payload?.version === 1 && Array.isArray(initial.payload.memories);
  if (validPayload) {
    memories = latestRecords(initial.payload.memories);
    author = normalizeAuthor(initial.payload.author);
    migration = clone(initial.payload.migration ?? { complete: true, keys: [] });
  } else {
    const old = options.migrateLegacy === false || options.scope
      ? { records: [], keys: [], uncertainEmpty: false } : legacyMemories(storage, initialTime);
    memories = old.records;
    author = old.author ?? (options.author ? normalizeAuthor(options.author) : { id: randomId(), name: 'Local gardener' });
    migration = { complete: true, keys: old.keys, importedAt: initialTime };
    state.imported = memories.length;
    if (!memories.length && options.seedDemo !== false && !initial.exists && !initial.error && !old.uncertainEmpty && state.available) memories = demoMemories(storage, initialTime);
    if (initial.exists) corruptOriginal = initial.raw;
  }
  if (initial.error === 'unavailable' || !state.available) state = { ...state, persisted: false, available: false, message: 'Browser storage is unavailable. New memories will stay open for this visit; export a JSON copy before closing.' };
  if (corruptOriginal !== null) state = { ...state, persisted: false, message: 'The saved garden could not be read. Its original data will be preserved before any new save.' };

  function list() { return clone(memories); }
  function get(id) { return clone(memories.find(record => record.id === id) ?? null); }
  function snapshot(reason = 'initial') { return { memories: list(), status: { ...state, count: memories.length }, reason }; }
  function notify(reason = 'local') { for (const listener of listeners) { try { listener(snapshot(reason)); } catch { /* A UI listener cannot interrupt saving. */ } } }
  function payload() { return { version: 1, author: clone(author), memories: list(), migration: clone(migration) }; }
  function refresh() {
    const current = read(storage, storageKey);
    if (current.payload?.version === 1 && Array.isArray(current.payload.memories)) {
      memories = latestRecords(memories, current.payload.memories);
      if (current.payload.author?.id === author.id) author = normalizeAuthor(current.payload.author, author);
    }
  }
  function persist(reason = 'local') {
    try {
      if (!state.available) throw new Error('unavailable');
      if (corruptOriginal !== null) {
        // Keep the unreadable original intact under a separate recovery key.
        storage.setItem(storageKey + ':recovery:' + initialTime, corruptOriginal);
        corruptOriginal = null;
      }
      storage.setItem(storageKey, JSON.stringify(payload()));
      state = { ...state, persisted: true, message: '', count: memories.length };
    } catch {
      state = { ...state, persisted: false, count: memories.length,
        message: 'This change is available for this visit, but browser storage could not save it. Export a JSON copy before refreshing or closing.' };
    }
    notify(reason);
    return state.persisted;
  }
  function nextTime(previous) {
    const value = now();
    return new Date(Math.max(Date.parse(value), validDate(previous) ? Date.parse(previous) + 1 : 0)).toISOString();
  }
  function create(input) {
    refresh();
    const id = input?.id === undefined ? randomId() : text(input.id, 128);
    if (!id) throw new TypeError('A memory needs a valid ID.');
    if (memories.some(record => record.id === id)) throw new RangeError('This memory ID already exists.');
    const timestamp = now();
    const record = normalizeMemory({ ...input, id, author: input?.author ?? author, createdAt: input?.createdAt ?? timestamp,
      updatedAt: timestamp, isDemo: false, sourceIds: [], sources: [], originals: undefined, lineage: undefined, fusion: undefined }, { now: timestamp, author });
    if (!record) throw new TypeError('Write a memory before planting.');
    memories.push(record); persist(); return clone(record);
  }
  function update(id, patch) {
    refresh();
    const index = memories.findIndex(record => record.id === id);
    if (index < 0) throw new RangeError('This memory could not be found.');
    const current = memories[index];
    const allowed = {};
    for (const key of ['title', 'titleSource', 'thought', 'associations', 'form', 'color', 'tint', 'secondaryColor', 'secondForm', 'position', 'height', 'scale', 'openness', 'tilt', 'tiltAzimuth', 'yaw', 'transparency', 'seed', 'bloom']) if (patch?.[key] !== undefined) allowed[key] = clone(patch[key]);
    if (patch?.title !== undefined && patch.title !== current.title && patch.titleSource === undefined) allowed.titleSource = null;
    allowed.parameters = { ...current.parameters, ...(patch?.parameters ?? {}) };
    const record = normalizeMemory({ ...current, ...allowed, updatedAt: nextTime(current.updatedAt) }, { author });
    if (!record) throw new TypeError('A memory must keep some text.');
    // Author, creation time, original-source IDs and snapshots are immutable.
    record.author = clone(current.author); record.nickname = current.nickname; record.createdAt = current.createdAt;
    record.sourceIds = clone(current.sourceIds); record.sources = clone(current.sources); record.isDemo = current.isDemo;
    for (const key of ['originals', 'lineage', 'fusion']) if (current[key] !== undefined) record[key] = clone(current[key]);
    memories[index] = record; persist(); return clone(record);
  }
  function planFusion(firstId, secondId, input = {}) {
    refresh();
    if (firstId === secondId) throw new RangeError('Choose two different memories.');
    const first = memories.find(record => record.id === firstId), second = memories.find(record => record.id === secondId);
    if (!first || !second) throw new RangeError('Both original memories must still be available.');
    const id = input.id === undefined ? randomId() : text(input.id, 128);
    if (!id || memories.some(record => record.id === id)) throw new RangeError('This memory ID already exists or is invalid.');
    const history = fusionLineage(first, second, memories);
    const foundationTime = ([record, profile]) => {
      const original = history.lineage.find(item => item.sourceIds.length === 2 && [...item.sourceIds].sort().join('|') === profile.foundationId);
      return Date.parse(original?.createdAt ?? record.createdAt);
    };
    const foundations = [[first, foundationFor(first, history.a)], [second, foundationFor(second, history.b)]]
      .filter(([, profile]) => profile).sort((a, b) => foundationTime(a) - foundationTime(b) || a[1].foundationId.localeCompare(b[1].foundationId) || a[0].id.localeCompare(b[0].id));
    const canonical = [first, second].sort((a, b) => a.id.localeCompare(b.id));
    const anchor = foundations[0]?.[0] ?? canonical[0];
    const inherited = foundations[0]?.[1];
    const timestamp = now(), draft = draftConnection(first, second);
    const profile = { version: 2,
      baseForms: inherited?.baseForms ?? canonical.map(record => canonicalForm(record.form)).sort(),
      sourceCount: history.originals.length, depth: Math.max(history.a.depth, history.b.depth) + 1,
      palette: [...new Set(history.originals.map(record => record.tint).filter(hex))].sort(),
      foundationId: inherited?.foundationId ?? canonical.map(record => record.id).join('|') };
    const average = key => history.originals.reduce((sum, record) => sum + record.parameters[key], 0) / history.originals.length;
    const defaultParameters = { height: inherited ? anchor.parameters.height : average('height'),
      scale: inherited ? anchor.parameters.scale : average('scale') * 1.04,
      openness: 1, tilt: anchor.parameters.tilt, tiltAzimuth: anchor.parameters.tiltAzimuth,
      yaw: anchor.parameters.yaw, transparency: average('transparency'), seed: seedFromId(id) };
    const record = normalizeMemory({ ...input, id, thought: input.thought ?? draft.text, author: input.author ?? author,
      associations: input.associations ?? [...new Set([...first.associations, ...second.associations])],
      form: input.form ?? anchor.form, color: input.color ?? anchor.color, tint: input.tint ?? anchor.tint,
      secondaryColor: input.secondaryColor ?? (anchor.id === first.id ? second.tint : first.tint),
      secondForm: input.secondForm ?? (inherited ? anchor.secondForm ?? anchor.form : canonical[1].form),
      parameters: { ...defaultParameters, ...(input.parameters ?? {}) },
      position: input.position ?? [(first.position[0] + second.position[0]) / 2, 0, (first.position[2] + second.position[2]) / 2],
      createdAt: timestamp, updatedAt: timestamp, sourceIds: [first.id, second.id], sources: [sourceSnapshot(first), sourceSnapshot(second)],
      originals: history.originals, lineage: history.lineage, fusion: profile, isDemo: false }, { now: timestamp, author });
    if (!record) throw new TypeError('Write the new memory before saving the fusion.');
    return clone(record);
  }
  function createFusion(firstId, secondId, input = {}) {
    const record = planFusion(firstId, secondId, input);
    memories.push(record); persist(); return clone(record);
  }
  function importJSON(value) {
    let document;
    try { document = typeof value === 'string' ? JSON.parse(value) : clone(value); }
    catch { throw new TypeError('Choose a valid Memory Garden JSON file.'); }
    const values = Array.isArray(document) ? document : document?.memories ?? document?.records ?? document?.flowers;
    if (!Array.isArray(values)) throw new TypeError('This JSON file does not contain memories.');
    const imported = values.map((value, index) => {
      const oldFormat = value?.appearance && !value.parameters && value.position && !Array.isArray(value.position);
      const candidate = oldFormat ? { ...value, position: legacyPosition(value.position, index),
        parameters: { ...value.appearance, seed: seedFromId(value.id) },
        legacy: { key: 'json-import', id: value.id, appearance: clone(value.appearance),
          position: clone(value.position), growth: clone(value.growth ?? []) } } : value;
      return normalizeMemory(candidate, { now: now(), author });
    }).filter(Boolean);
    if (imported.length !== values.length) throw new TypeError('Some memories in this file are invalid. No changes were imported.');
    refresh();
    let count = 0;
    const ids = new Set(memories.map(record => record.id));
    for (const record of imported) {
      // Imports are additive. An older backup cannot replace an edited memory.
      if (ids.has(record.id)) continue;
      ids.add(record.id); memories.push(record); count++;
    }
    persist(); return { imported: count, total: memories.length, persisted: state.persisted };
  }
  function replaceRecords(values, { reason = 'remote' } = {}) {
    if (!Array.isArray(values)) throw new TypeError('A memory list is required.');
    const normalized = values.map(value => normalizeMemory(value, { now: now(), author }));
    if (normalized.some(value => !value) || new Set(normalized.map(value => value.id)).size !== values.length)
      throw new TypeError('The memory list contains invalid or duplicate records.');
    memories = normalized;
    persist(reason);
    return list();
  }
  const api = { list, get, create, update, planFusion, createFusion, importJSON, replaceRecords,
    exportJSON: () => JSON.stringify({ ...payload(), exportedAt: now() }, null, 2),
    getNickname: () => author.name === 'Local gardener' ? '' : author.name,
    getAuthor: () => clone(author),
    setNickname(name) {
      const nickname = text(name, 80);
      if (!nickname) throw new TypeError('Enter a nickname.');
      refresh(); author = { ...author, name: nickname }; persist(); return clone(author);
    },
    subscribe(listener) { if (typeof listener !== 'function') throw new TypeError('A listener is required.'); listeners.add(listener); listener(snapshot()); return () => listeners.delete(listener); },
    get status() { return { ...state, count: memories.length }; },
  };
  // Persist a first migration/demo seed only once. Never replace an unreadable
  // new-store value until an explicit mutation can preserve its recovery copy.
  if (!validPayload && corruptOriginal === null && !initial.error && state.available) persist();
  return api;
}
