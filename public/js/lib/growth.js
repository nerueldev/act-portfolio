// 실행 기록(완료 과제·메모)을 프로필별로 탭 저장소(sessionStorage)에 보관하고, 상담 요청용 요약(growthLog)을 만듭니다.
// 서버(backend/http/validate.js)는 growthLog를 최대 10개·2400자로 검사합니다. toChatPayload의 한도와 맞춰야 합니다.
export const STORAGE_KEY = 'act-growth-v2';
let memory = null;

export function profileKeyOf(state){
  return [state.nick, state.job, state.major, state.grade].map(value =>
    String(value || '').trim().replace(/%/g, '%25').replace(/\|/g, '%7C')
  ).join('|');
}

export function loadAll(){
  try {
    const data = JSON.parse(memory ?? sessionStorage.getItem(STORAGE_KEY));
    if(data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch (_) {}
  return {};
}

export function saveAll(data){
  const json = JSON.stringify(data);
  try {
    sessionStorage.setItem(STORAGE_KEY, json);
    memory = null;
  } catch (_) { memory = json; }
}

export function getProfileLog(key, data = loadAll()){
  const log = data[key] || {};
  const valid = (items, field, date) => Array.isArray(items) ? items.filter(item =>
    item && typeof item[field] === 'string' && item[field].trim() &&
    typeof item[date] === 'string' && Number.isFinite(Date.parse(item[date]))
  ) : [];
  return { tasks: valid(log.tasks, 'title', 'doneAt'), notes: valid(log.notes, 'text', 'date') };
}

function update(key, change){
  const data = loadAll();
  const log = getProfileLog(key, data);
  change(log);
  data[key] = log;
  saveAll(data);
  return log;
}

export function toggleTask(key, { title, type, reason }){
  return update(key, ({ tasks }) => {
    const index = tasks.findIndex(task => task.title === title && task.type === type);
    if(index >= 0) tasks.splice(index, 1);
    else tasks.unshift({ title, type, reason, doneAt: new Date().toISOString() });
  });
}

export function addNote(key, text){
  return update(key, ({ notes }) => {
    text = text.trim().slice(0, 200);
    if(text) notes.unshift({ text, date: new Date().toISOString() });
    notes.splice(10);
  });
}

export function removeNote(key, index){
  return update(key, ({ notes }) => {
    if(Number.isInteger(index) && index >= 0) notes.splice(index, 1);
  });
}

export function clearProfile(key){
  const data = loadAll();
  delete data[key];
  saveAll(data);
}

export function clearAll(){
  // Only an explicit reset removes the old shared beta log. Never import it.
  try { localStorage.removeItem('act-growth-v1'); } catch (_) {}
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    memory = null;
  } catch (_) { memory = '{}'; }
}

export function toChatPayload({ tasks = [], notes = [] } = {}){
  const entries = [
    ...tasks.slice(0, 6).map(t => ({ kind:'task', title:t.title, date:t.doneAt })),
    ...notes.slice(0, 4).map(n => ({ kind:'note', title:n.text, date:n.date }))
  ].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
  const payload = [];
  for(const item of entries){
    item.title = item.title.slice(0, 240);
    if(JSON.stringify([...payload, item]).length > 2400) break;
    payload.push(item);
  }
  return payload;
}

