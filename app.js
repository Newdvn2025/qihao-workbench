import {listVisualHistory,saveVisualHistory,saveVisualTask,removeVisualTask} from './visual-history.js';
import {store} from './core.js';
import {renderWorkbench,updateWorkbenchStatus} from './ui.js';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy=v=>JSON.parse(JSON.stringify(v));
const steps = [
  {title:'定赛道',shortTitle:'定赛道',subtitle:'从已有想法和对话里挖掘方向，选出适合自己的赛道。'},
  {title:'写定位与主页简介',shortTitle:'写简介',subtitle:'从赛道和关键词里挑想做的内容，生成三套主页文案。'},
  {title:'头像与主页封面',shortTitle:'做主页',subtitle:'选好两张图，在主页里看一下效果。'},
  {title:'批量生成选题',shortTitle:'出选题',subtitle:'用已有方向出题，每次生成 5 个，挑合适的存进选题库。'}
];
const externalDirectionPrompt = `我在找适合自己长期做的小红书赛道。结合你能看到的对话历史，帮我梳理我平时在关注什么、做过什么、哪些事值得我继续做。如果旧对话看不到，先告诉我，不用硬凑。

1. 把相近的问题归在一起，找出 3 到 5 个我经常提到或追问过的主题。每组引用一两句我的原话，区分是不同场景反复遇到，还是一次聊得比较深入。
2. 说清每组问题背后，我想做成什么、卡在哪一步。分清哪些我只是感兴趣，哪些试过但还没解决，哪些已经做出了结果。根据具体经历，说说我可能擅长什么、愿意长期研究什么。看不出来的地方，问我一句再判断。
3. 根据上面的经历，给我 2 到 3 个可以考虑的赛道。每个说清楚：这个账号可以长期讲哪类问题，我有哪些亲身经历能讲，有哪些事可以接着做。先给我候选，有人需要的证据不足就标出来。`;
const formats = ['图文','实拍视频','口播'];
function route(hash){
 const match=/^step-([0-3])$/.exec(hash);
 if(match)return Number(match[1]);
 if(/^[0-5]$/.test(hash))return [0,0,1,1,1,3][Number(hash)];
 if(hash==='reports'||hash==='benchmarks')return resumeStep(store.get());
 return ['library','content','visual-prompt'].includes(hash)?hash:hash.startsWith('editor/')?'editor':null;
}
const initialRoute=location.hash.slice(1);
let page=route(initialRoute)??0,busy=false,error='',saveFailed=false,available=null,editing=initialRoute.startsWith('editor/')?decodeURIComponent(initialRoute.slice(7)):'',consent=false,unsavedState=null,batchProgress='',activeAI='',raceView='intro',raceIntroForced=false,identityStep='',interviewHelp=null,visualStep='avatar',topicStep='',editorStep='',carouselStep='article';
function stepComplete(s,index){
 return [store.isComplete(s,1),store.isComplete(s,4),!!(s.homeImages?.avatar&&s.homeImages?.cover),s.topics.length>0][index];
}
function resumeStep(s){return !stepComplete(s,0)?0:!stepComplete(s,1)?1:!stepComplete(s,2)?2:3;}
function confirmStage(s,stage){
 s.confirmed[stage]=store.snapshot(s,stage);
 s.lastStage=Math.min(stage+1,5);
}
const labels={directions:'候选方向',advantages:'你的隐形优势',evidence:'事实依据',insight:'可以怎样理解',missing:'可以补充的资料',foundation:'起步基础',driver:'分享动力',strengthPattern:'优势组合',delivery:'表达方式',limit:'起步边界',name:'名称',why:'为什么适合',reader:'读者与场景',value:'读者收获',angle:'内容切口',transfer:'能力迁移',source:'素材来源',pillars:'长期栏目',firstTest:'第一篇尝试',gap:'待补足的地方',basis:'依据类型',summary:'整体建议',insights:'发现',title:'标题',meaning:'可能意味着什么',action:'怎样验证',comparisons:'方向比较',opportunity:'机会',friction:'阻力',experiment:'低成本尝试',priority:'尝试顺序',recommend:'建议优先考虑',main:'主方向',secondary:'次方向',reason:'推荐理由',readers:'读者',problems:'可以分享的问题',text:'内容',search:'搜索词假设',provide:'建议小样',gains:'读者收获',offers:'帮助方式',analysis:'需求分析',fit:'资源与读者的连接',assumption:'需求假设',question:'关键问题',secondaryIdeas:'补充选题',identity:'个人标签',memory:'记忆点',audiences:'面对的人群',topics:'长期主题',values:'关注价值',reasons:'真实依据',sentences:'一句话定位',columns:'长期栏目',example:'第一篇举例',purpose:'栏目用途',include:'围绕什么做',exclude:'暂时不做什么',gaps:'待确认的问题',names:'昵称建议',structure:'昵称结构',bios:'简介建议',style:'风格',ip:'个人主页',visual:'画面建议',titles:'选题',type:'内容类型',requiresExperience:'需要真实实践素材',problem:'读者问题',materials:'素材准备',effort:'制作难度',hook:'开场',sections:'制作段落',heading:'段落',body:'文案',prompt:'图片提示词',duration:'时长',caption:'发布配文',checks:'发布前检查',format:'形式',blocks:'填写提示'};
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),3300);}
function update(fn,rerender=false){
 const next=copy(unsavedState||store.get());
 try{fn(next);store.validateState(next);}catch(e){error=e.message;toast(e.message);return false;}
 next.revision=(Number(next.revision)||0)+1;
 try{store.save(next);unsavedState=null;saveFailed=false;error='';if(rerender)render();else updateSave();return true;}
 catch(e){unsavedState=next;saveFailed=true;error=e.message;updateSave();toast('保存失败，请检查浏览器存储空间后重试。');return false;}
}
function workbenchStatus(s){
 return {failed:saveFailed,saved:!!(Number(s.revision)||s.updatedAt),complete:steps.map((_,index)=>stepComplete(s,index))};
}
function updateSave(){
 const s=store.get();
 updateWorkbenchStatus(workbenchStatus(s),pageSteps(s));
 if(saveFailed)return;
 const identityStatus=$('#identity-versions-status');
 if(identityStatus)identityStatus.hidden=!identityVersionsStale(s);
 const ready=$('[data-action="ready"]'),topic=currentTopic();if(ready&&topic)ready.textContent=topic.status==='ready'&&draftFresh(s,topic)?'✓ 已完成这一篇':'标记检查完成';
 if(topic)document.querySelectorAll('[data-check]').forEach(el=>el.checked=(topic.checked||[]).includes(Number(el.dataset.check)));


}
function getPath(s,path){return path.split('.').reduce((o,k)=>o?.[k],s);}
function setPath(s,path,value){const parts=path.split('.');let obj=s;for(const key of parts.slice(0,-1))obj=obj[key];obj[parts.at(-1)]=value;}
const chromeActions=['cancel','navigate','plans','race-view','close','identity-intro','identity-start','visual-stage','topic-sources','topic-candidates','dismiss-error'];
function btn(text,action,extra='',kind='secondary'){return `<button class="${kind}${['generate','interview-help','consent','search-race-cases'].includes(action)?' ai-action':''}" data-action="${action}" ${extra} ${busy&&!chromeActions.includes(action)?'disabled':''}>${esc(text)}</button>`;}
function filePicker(attrs,label){return `<label class="file-picker"><input type="file" ${attrs} ${busy&&!/\bdisabled\b/.test(attrs)?'disabled':''}><span class="file-picker-btn">${esc(label)}</span></label>`;}
function field(path,title,placeholder='',single=false,help=false){const value=getPath(store.get(),path)||'';return `<label class="field"><span class="field-title"><span>${esc(title)}</span><small data-filled="${esc(path)}">${value?'✓ 已填写':'按真实情况填写'}</small></span>${single?`<input data-path="${esc(path)}" value="${esc(value)}" maxlength="500" placeholder="${esc(placeholder)}" ${busy?'disabled':''}>`:`<textarea data-path="${esc(path)}" maxlength="5000" placeholder="${esc(placeholder)}" ${busy?'disabled':''}>${esc(value)}</textarea>`}</label>${help?`<button class="help" data-action="help" data-path="${esc(path)}" data-title="${esc(title)}" ${busy?'disabled':''}>✧ 这一项怎么填</button>`:''}`;}
function reportBody(data){if(data==null||data==='')return '';if(Array.isArray(data))return data.map(v=>`<div class="report-content">${reportBody(v)}</div>`).join('');if(typeof data==='object')return Object.entries(data).filter(([,v])=>v!==''&&(!Array.isArray(v)||v.length)).map(([k,v])=>`<h4>${esc(labels[k]||'补充说明')}</h4>${typeof v==='object'?reportBody(v):`<p>${esc(typeof v==='boolean'?(v?'需要':'不需要'):v)}</p>`}`).join('');return `<p>${esc(data)}</p>`;}
function report(task,title='查看完整 AI 建议'){const s=store.get(),r=s.reports[task];if(!r)return '';const fresh=r.context===JSON.stringify(workbenchContext(s,task));return `<div class="report">${!fresh?'<div class="notice">资料已有修改，这份建议基于之前的内容。可以重新生成。</div>':''}<details open><summary>${esc(title)}</summary><div class="report-content">${reportBody(r.result)}</div></details></div>`;}
function aiButton(task,text,extra=''){return btn('✧ '+text,'generate',`data-task="${task}" ${extra}`,'primary');}
function candidateDirections(s){return s.directions.filter(d=>!['synthesis','pool-primary'].includes(d.source));}
function directionsById(s,ids){return [...new Set(ids)].map(id=>candidateDirections(s).find(d=>d.id===id)).filter(Boolean);}
function selectedDirections(s){return directionsById(s,s.selectedDirectionIds??[s.directionId,s.secondaryDirectionId]).slice(0,3);}
function candidateInput(d){return {id:d.id,name:d.name,why:d.why||'',reader:d.reader||'',problem:d.problem||'',gap:d.gap||'',pillars:d.pillars||[],source:d.source||''};}
function compareInput(s){
 const directions=directionsById(s,s.raceCompareIds||[]).map(d=>{
  const notes=s.raceDirectionNotes?.[d.id]||{};
  const examples=(s.raceCaseResults?.[d.id]?.result.cases||[]).slice(0,4).map(({title,approach,url,platform})=>({title,approach,url,platform}));
  return {...candidateInput(d),personalIdeas:{preferred:!!notes.preferred,text:String(notes.text||'').trim()},examples};
 });
 return {directions,profile:s.profile,ideas:s.ownDirectionIdeas||'',interview:interviewTranscript(s)};
}
function confirmedRace(s){return store.isComplete(s,1)?store.direction(s):null;}
function keywordChips(keywords){
 return `<div class="chips">${keywords.map(word=>btn(word,'copy-search-keyword',`data-value="${esc(word)}" title="复制搜索词"`,'chip')).join('')}</div>`;
}
function savedKeywords(s){
 if(s.racePoolOutput?.length&&confirmedRace(s))return handoffDirections(s);
 return (s.searchKeywords||[]).map(entry=>({...entry,name:s.directions.find(d=>d.id===entry.id)?.name})).filter(entry=>entry.name);
}
function racePrimary(s,entry){
 const previous=s.directions.find(d=>['pool-primary','synthesis'].includes(d.source));
 const primary={id:previous?.id||store.uid(),source:'pool-primary',candidateId:entry.id,name:entry.name,why:entry.focus,reader:entry.reader,problem:entry.problem,pillars:entry.pillars,scores:{}};
 s.directions=previous?s.directions.map(d=>d.id===previous.id?primary:d):[...s.directions,primary];
 s.directionId=primary.id;
 s.secondaryDirectionId='';
 if(!s.needs.readers.length)s.needs.readers=[entry.reader];
 if(!s.needs.problems.length)s.needs.problems=[entry.problem];
 confirmStage(s,0);
 confirmStage(s,1);
}
function handoffDirections(s){
 const entries=s.racePoolOutput||[];
 return s.raceHandoffIds===undefined?entries:entries.filter(entry=>s.raceHandoffIds.includes(entry.id));
}
const identityReports=['full_needs','full_position','full_homepage'];
function activateIdentity(s,entry){
 const current=store.direction(s);
 if(current?.candidateId===entry.id)return;
 const drafts={...(s.racePositionDrafts||{})},sharedHomepage=!!s.homepageWriting;
 if(current?.candidateId){
  const homepageDraft=sharedHomepage?{}:{position:s.position,homepage:s.homepage,completed:[2,3,4].map(stage=>store.isComplete(s,stage))};
  drafts[current.candidateId]={...drafts[current.candidateId],...homepageDraft,needs:s.needs,benchmarkAccounts:s.benchmarkAccounts||[],
   reports:Object.fromEntries(identityReports.filter(key=>s.reports[key]).map(key=>[key,s.reports[key]]))};
 }
 const saved=drafts[entry.id],empty=store.empty();
 s.racePositionDrafts=drafts;
 s.needs=saved?.needs||empty.needs;
 if(!sharedHomepage){
  s.position=saved?.position||empty.position;
  s.homepage=saved?.homepage||empty.homepage;
 }
 s.benchmarkAccounts=saved?.benchmarkAccounts||[];
 for(const key of identityReports)delete s.reports[key];
 Object.assign(s.reports,saved?.reports||{});
 for(const stage of [2,3,4])delete s.confirmed[stage];
 racePrimary(s,entry);
 if(!sharedHomepage)saved?.completed.forEach((done,i)=>{if(done)confirmStage(s,i+2);});
}
function raceNav(label,view,kind='secondary'){return btn(label,'race-view',`data-view="${view}"`,kind);}
function raceHeading(title,description=''){
 return `<h2 id="race-view-title" tabindex="-1">${esc(title)}</h2>${description?`<p>${esc(description)}</p>`:''}`;
}
function raceIntro(s){
 return `<section class="panel race-intro">${raceHeading('定赛道怎么做','两种分析方式任选其一，也可以都试。做完再汇总方向、选出主赛道。')}
 <div class="race-methods"><div><h3>站内 AI 访谈</h3><p>说说你想做什么，AI 每次只追问一个问题，最后整理成几个候选方向。</p>${raceNav('开始站内访谈','interview','primary')}</div>
 <div><h3>用常用 AI 分析</h3><p>复制提示词，到元宝、豆包等工具里分析，再把回复带回来。</p>${raceNav('用我常用的 AI','external','primary')}</div></div>
 <ol class="race-flow-steps"><li><strong>汇总方向，勾选对比</strong><span>看经历、需求、能否持续写和首篇怎么做</span></li><li><strong>选出最多 3 个方向</strong><span>放进方向候选池</span></li><li><strong>生成赛道和搜索词</strong><span>带到下一步写昵称、定位和简介</span></li></ol>
 <div class="actions">${candidateDirections(s).length?raceNav('查看已有方向','candidates'):''}${s.racePoolIds?.length?raceNav('查看方向候选池','pool'):''}${confirmedRace(s)?btn('继续写定位与简介','next','','primary'):''}</div></section>`;
}
function raceMethods(s){
 return `<div class="panel">${raceHeading('选择分析方法','先选一条开始。做完后可以回来试另一条。')}
 <div class="race-methods"><div><h3>我已有想法，想让 AI 访谈梳理</h3><p>说说想做什么，AI 每次追问一个问题，最后整理成候选方向。</p>${raceNav('开始站内访谈','interview','primary')}</div>
 <div><h3>让常用 AI 帮我分析</h3><p>需要一个你平时常用的 AI，例如元宝或豆包。用以前聊过的对话分析，再把回复带回来。</p>${raceNav('用我常用的 AI','external','primary')}</div></div>
 <div class="actions">${raceNav('返回操作指引','intro')}${candidateDirections(s).length?raceNav('查看已有方向','candidates'):''}${s.racePoolIds?.length?raceNav('查看方向候选池','pool'):''}</div></div>`;
}
const interviewQuestions=[
 {id:'experience',title:'做过的事',question:'你做过什么？有什么体会？',hint:'想想工作、照顾家庭、在校或创业的经历。挑 1 到 3 件印象深的事，写下你做了什么、有什么体会。',placeholder:'例如：我照顾孩子时做过一周备餐，发现把同类食材一起处理能省下很多时间。'},
 {id:'skills',title:'用得上的技能',question:'你有哪些用得上的技能？',hint:'做饭、剪辑、收纳、拍照、写作、做表格都可以。想想哪件事你做起来比较顺手。',placeholder:'例如：我会用剪映给视频加字幕，也常帮家人整理照片。'},
 {id:'interests',title:'平时的兴趣',question:'你平时对哪些主题感兴趣？',hint:'可以多选。小众爱好也可以写在下面，越具体越容易找到切口。',placeholder:'例如：修旧相机、阳台种香草、收集地方方言。'},
 {id:'research',title:'研究过的事',question:'你曾经认真研究过什么？',hint:'想想你反复查过、试过几次，或者比较过不同方法的一件事。',placeholder:'例如：我试过几种阳台种植方法，记过光照和浇水的区别。'},
 {id:'learning',title:'最近在学',question:'你最近正在学什么？',hint:'刚开始也可以。写下已经做到了哪一步，或者现在卡在哪里。',placeholder:'例如：我最近在学拍食物，正在练习只用窗边自然光。'},
 {id:'asked',title:'别人常问',question:'别人常向你请教什么？',hint:'想想同事、家人或朋友找你帮过的忙。如果记得，可以写下对方问过的原话。',placeholder:'例如：朋友经常问我，手机拍的一堆照片怎么快速整理。'},
 {id:'helped',title:'你怎么帮',question:'你曾经怎样帮别人解决一个具体问题？',hint:'可以接着上一题挑一次来写，也可以换一件你记得的小事。先说对方卡在哪里，再写你实际做了什么。',placeholder:'例如：朋友不知道怎么整理手机照片。我先示范按年份建相册，再发给他一份命名清单。'},
 {id:'story',title:'一件真实小事',question:'能不能写下一件你亲身做过的小事？',hint:'按「当时想做什么 → 卡在哪里 → 试了什么 → 有什么结果或反馈」写。记不清的细节可以留空。',placeholder:'例如：当时我想……\n最卡的是……\n我试了……\n最后发现……'},
 {id:'intent',title:'愿意长期做的事',question:'回看刚才写的内容，你最愿意长期做哪一件事？',hint:'想想哪件事即使前几篇没人看，你也愿意继续试、继续讲。可以顺手写下你已经想讲的几个小问题。',placeholder:'例如：我想继续分享阳台种植，先讲选盆、浇水和常见病虫害。'}
];
const interviewTopics=['美食探店','穿搭美妆','居家收纳','母婴育儿','萌宠动物','户外旅行','运动健康','数码 AI','职场商业','知识阅读','情感心理','手作摄影','影视综艺','游戏二次元'];
const interviewHelpLabels=['这题想了解什么','可以从哪里回想','怎么组织','可参考的句式','假设例子'];
function interviewIndex(s){
 const index=s.raceInterviewIndex;
 return Number.isInteger(index)?Math.max(0,Math.min(index,interviewQuestions.length-1)):0;
}
function interviewAnswer(s,item){
 const draft=String(s.raceInterviewDrafts?.[item.id]||'').trim();
 if(item.id!=='interests')return draft;
 const topics=(s.raceInterviewTopics||[]).join('、');
 return [topics&&'勾选的主题：'+topics,draft&&'其他兴趣：'+draft].filter(Boolean).join('\n');
}
function interviewTranscript(s,limit=interviewQuestions.length){
 const previous=[...(s.raceInterview||[])];
 const legacyDraft=String(s.raceInterviewAnswer||'').trim();
 if(legacyDraft)previous.push({question:s.raceInterviewQuestion||'之前访谈中记录的想法',answer:legacyDraft});
 return previous.concat(interviewQuestions.slice(0,limit).map(item=>({question:item.question,answer:interviewAnswer(s,item)})).filter(item=>item.answer));
}
function previousInterviewAnswers(s,index){
 const earlier=interviewQuestions.slice(0,index);
 const legacy=interviewTranscript(s,0);
 if(!earlier.length&&!legacy.length)return '';
 return `<details class="interview-history"><summary>查看或修改前面的回答</summary><ol>
 ${earlier.map((item,i)=>`<li><div class="interview-history-heading"><strong>第 ${i+1} 题 · ${esc(item.question)}</strong>${btn('修改','edit-interview-answer',`data-index="${i}" aria-label="修改第 ${i+1} 题：${esc(item.title)}"`)}</div><p>${esc(interviewAnswer(s,item)||'还未填写')}</p></li>`).join('')}
 ${legacy.map(item=>`<li><strong>${esc(item.question)}</strong><p>${esc(item.answer)}</p></li>`).join('')}</ol></details>`;
}
function interviewPage(s){
 const index=interviewIndex(s),item=interviewQuestions[index],question=item.question;
 const last=index===interviewQuestions.length-1,returnIndex=s.raceInterviewReturnIndex;
 const previousExample=item.id==='helped'?String(s.raceInterviewDrafts?.asked||'').trim():'';
 const editingEarlier=Number.isInteger(returnIndex)&&returnIndex>index&&returnIndex<interviewQuestions.length;
 const help=interviewHelp?.token===store.planToken()&&interviewHelp.question===question?interviewHelp.blocks:null;
 const topics=s.raceInterviewTopics||[];
 return `<div class="panel">${raceHeading('站内 AI 访谈','先回想真实经历，再从里面挑一个愿意长期做的方向。每次只回答一个问题。')}
 <div class="interview-meter"><p class="interview-progress">第 ${index+1} / ${interviewQuestions.length} 题 · ${esc(item.title)}</p><progress value="${index+1}" max="${interviewQuestions.length}" aria-label="访谈进度"></progress></div>
 ${previousInterviewAnswers(s,index)}
 <div class="interview-question"><h3 id="race-interview-question" tabindex="-1">${esc(question)}</h3>${btn('✧ 我可以怎么回答','interview-help','aria-controls="race-interview-help" aria-expanded="'+!!help+'"')}</div>
 <p id="race-interview-hint" class="interview-hint">${esc(item.hint)}</p>
 ${previousExample?`<div id="race-previous-example" class="interview-reference"><strong>上一题你写了</strong><p>${esc(previousExample)}</p></div>`:''}
 <div id="race-interview-help" ${help?'':'hidden'}>${help?`<dl class="interview-help" aria-live="polite">${help.map((text,i)=>`<dt>${interviewHelpLabels[i]}</dt><dd>${esc(text)}</dd>`).join('')}</dl>`:''}</div>
 ${item.id==='interests'?`<div class="chips interview-topic-chips" role="group" aria-label="兴趣主题">${interviewTopics.map(topic=>btn(topic,'interview-topic',`data-value="${esc(topic)}" aria-pressed="${topics.includes(topic)}"`,topics.includes(topic)?'chip selected':'chip')).join('')}</div><label class="interview-other-label" for="race-interview-answer">其他兴趣（选填）</label>`:''}
 <textarea id="race-interview-answer" data-interview-answer="${esc(item.id)}" maxlength="2400" ${item.id!=='interests'?'aria-labelledby="race-interview-question"':''} aria-describedby="race-interview-hint${previousExample?' race-previous-example':''}" placeholder="${esc(item.placeholder)}" ${busy?'disabled':''}>${esc(s.raceInterviewDrafts?.[item.id]||'')}</textarea>
 ${s.ownDirectionSummary?`<p class="hint" role="status">${esc(s.ownDirectionSummary)}</p>`:''}
 <div class="actions interview-actions">${index?btn('上一题','interview-step','data-delta="-1"'):raceNav('返回这一步说明','intro')}
 ${editingEarlier?btn('保存并返回第 '+(returnIndex+1)+' 题','return-interview','','primary'):last?aiButton('web_own_directions','完成访谈，整理方向',interviewAnswer(s,item)?'':'disabled title="请先填写这一题的答案"'):btn('下一题','interview-step',`data-delta="1"${interviewAnswer(s,item)?'':' disabled title="请先填写这一题的答案"'}`,'primary')}</div></div>`;
}
function externalRacePage(s){
 const directions=directionsById(s,s.externalDirectionResultIds||[]);
 return `<div class="panel">${raceHeading('用常用 AI 帮我分析')}
 <ol class="external-flow">
 <li><span class="external-flow-marker" aria-hidden="true">1</span><div>
  <h3>复制提示词，发给常用 AI</h3>
  <p>打开元宝、豆包或你平时常用的 AI，优先在以前聊过的对话里粘贴并发送。</p>
  <div class="actions">${btn('复制赛道提示词','copy-direction-prompt')}</div>
  <details class="prompt-preview"><summary>查看完整提示词</summary><p>${esc(externalDirectionPrompt)}</p></details>
 </div></li>
 <li><span class="external-flow-marker" aria-hidden="true">2</span><div>
  <h3><label for="external-direction-reply">把 AI 的回复粘贴进来</label></h3>
  <p>等常用 AI 回复完，复制它的分析和赛道建议，贴到下面。</p>
  <textarea id="external-direction-reply" data-path="externalDirectionReply" maxlength="12000" placeholder="在这里粘贴常用 AI 的回复。" ${busy?'disabled':''}>${esc(s.externalDirectionReply||'')}</textarea>
 </div></li>
 <li><span class="external-flow-marker" aria-hidden="true">3</span><div>
  <h3>提取候选方向</h3>
  <p>工作台会把回复里的方向整理成清单。</p>
  <div class="actions">${aiButton('web_directions',s.externalDirectionSummary?'重新提取候选方向':'提取候选方向',s.externalDirectionReply?.trim()?'':'disabled title="先粘贴你常用 AI 给出的回复"')}</div>
  ${s.externalDirectionSummary?`<section id="external-extraction-result" class="external-extraction-result" tabindex="-1">
   <h4>提取结果</h4><p>${esc(s.externalDirectionSummary)}</p>
   ${directions.length?`<ul>${directions.map(d=>`<li><strong>${esc(d.name)}</strong>${d.why?`<p>${esc(d.why)}</p>`:''}</li>`).join('')}</ul>
   <div class="actions">${raceNav('去勾选方向','candidates','primary')}</div>`:''}
  </section>`:''}
 </div></li>
 </ol>
 <div class="actions">${raceNav('返回这一步说明','intro')}${candidateDirections(s).length&&!directions.length?raceNav('查看已有方向','candidates'):''}</div></div>`;
}
function candidatePage(s){
 const candidates=candidateDirections(s),marked=(s.raceCompareIds||[]).filter(id=>candidates.some(d=>d.id===id));
 const hasExternal=candidates.some(d=>d.source==='external-ai'),hasInterview=candidates.some(d=>d.source==='own-ai');
 return `<div class="panel">${raceHeading('候选方向清单','勾选你想进一步比较的方向。完成一条分析线后，也可以换另一种方法挖掘更多方向。')}
 <div class="actions race-more">${raceNav(hasExternal?'补充常用 AI 的分析':'试试常用 AI，再挖掘方向','external')}${raceNav(hasInterview?'继续站内访谈':'试试站内访谈，再挖掘方向','interview')}${btn('手动添加方向','add-direction')}</div>
 <div class="race-candidate-list">${candidates.map(d=>{
  const source={'external-ai':'常用 AI','own-ai':'站内访谈','manual':'手动添加'}[d.source];
  const pillars=(d.pillars||[]).map(item=>typeof item==='string'?item:item.name).filter(Boolean);
  return `<article class="direction"><div class="race-candidate-heading"><label class="race-option"><input type="checkbox" data-race-choice="compare" value="${esc(d.id)}" ${marked.includes(d.id)?'checked':''} ${busy?'disabled':''}><strong>${esc(d.name)}</strong></label>${btn('删除','delete-direction',`data-id="${esc(d.id)}" aria-label="删除方向：${esc(d.name)}"`,'danger')}</div>
  <dl><dt>主要讲什么</dt><dd>${esc(d.why||d.firstTest||'待补充')}</dd><dt>可以持续写</dt><dd>${esc(pillars.join('、')||'待梳理')}</dd><dt>待核实</dt><dd>${esc(d.gap||'可以通过搜索对标进一步了解需求')}</dd>${source?`<dt>来源</dt><dd>${source}</dd>`:''}</dl></article>`;
 }).join('')||'<p class="empty">先完成一种分析，或手动添加方向。</p>'}</div>
 <div class="actions">${raceNav('返回这一步说明','intro')}${marked.length?aiButton('web_compare_directions',marked.length===1?'分析这个方向':`比较已勾选的 ${marked.length} 个方向`):''}</div></div>`;
}
const assessmentDimensions=[
 ['fit','意愿与适配'],['experience','真实经历与素材'],['demand','读者场景与需求证据'],['differentiation','可尝试的差异切口'],
 ['sustain','能否持续写'],['effort','投入与关键能力'],['firstPost','首篇怎么起步'],['risk','待验证的假设'],['nextTest','低成本测试与观察信号']
];
function raceComparisonPage(s){
 const shortlist=directionsById(s,s.raceCompareIds||[]),report=s.directionComparison;
 const sameDirections=report?.result.groups.map(row=>row.id).join()===shortlist.map(d=>d.id).join();
 const fresh=report?.context===JSON.stringify(compareInput(s)),picked=(s.selectedDirectionIds||[]).filter(id=>shortlist.some(d=>d.id===id));
 return `<div class="panel">${raceHeading('方向评估报告','先看比较结果。你可以标记特别想做的方向，写下自己的点子，再更新报告。')}
 ${sameDirections?`<p>${esc(report.result.summary)}</p>`:''}
 ${shortlist.map(d=>{
  const row=sameDirections&&report.result.groups.find(item=>item.id===d.id),notes=s.raceDirectionNotes?.[d.id]||{};
  return `<section class="assessment-card"><h3>${esc(d.name)}</h3>
   ${row?`<dl class="assessment-grid">${assessmentDimensions.filter(([key])=>row[key]).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(row[key])}</dd></div>`).join('')}</dl>`:''}
   <label class="race-option"><input type="checkbox" data-race-preferred="${esc(d.id)}" ${notes.preferred?'checked':''} ${busy?'disabled':''}>这是我特别想做的方向</label>
   <label class="field"><span>我对这个方向的想法（选填）</span><textarea data-race-idea="${esc(d.id)}" maxlength="2000" placeholder="例如：我想先给谁写，准备怎么做，有哪件事可以拿来试。" ${busy?'disabled':''}>${esc(notes.text||'')}</textarea></label>
   ${raceCases(s,d)}
  </section>`;
 }).join('')}
 <div class="actions">${aiButton('web_compare_directions',sameDirections?'结合我的想法，更新评估报告':'生成评估报告')}</div>
 <p class="hint" id="race-assessment-pending" ${fresh?'hidden':''}>有新资料时，更新报告后再加入候选池。</p>
 <h3>选入候选池</h3><p class="hint">已选 ${picked.length} / 3 个${picked.length===3?'。建议最多选 3 个，方便集中做内容和找对标。':''}</p>
 <div class="race-final-options">${shortlist.map(d=>`<label class="race-option"><input type="checkbox" data-race-choice="final" value="${esc(d.id)}" ${picked.includes(d.id)?'checked':''} ${busy?'disabled':''}><strong>${esc(d.name)}</strong></label>`).join('')}</div>
 <div class="actions">${raceNav('返回方向清单','candidates')}${btn('加入方向候选池','confirm-race-pool',fresh&&picked.length?'':'disabled title="'+(fresh?'请先选出 1 至 3 个方向':'请先更新方向评估报告')+'"','primary')}</div></div>`;
}
function abilitySuggestions(entry){
 const items=entry.abilities||[];
 if(!items.length)return '';
 return `<div class="ability-suggestions"><h4>还可以补哪些能力</h4><ul>${items.map(item=>`<li><div><strong>${esc(item.name)}</strong><span>${esc(item.status)}</span></div><p>${esc(item.basis)}</p><p><strong>可以先试</strong> ${esc(item.practice)}</p></li>`).join('')}</ul></div>`;
}
function safeCaseUrl(value){
 try{
  const url=new URL(value),host=url.hostname;
  if(url.protocol==='https:'&&!url.username&&!url.password&&host)return url.href;
 }catch{}
 return '';
}
function raceCases(s,entry){
 const report=s.raceCaseResults?.[entry.id];
 const data=report?.result;
 return `<div class="race-cases"><h4>别人怎么做</h4><p class="hint">优先找小红书原文，也列出站外的具体做法并标明来源。目标 12 条，显示实际找到的结果。</p>
 <div class="actions">${btn(data?'重新搜索案例':'✧ 联网找案例','search-race-cases',`data-id="${esc(entry.id)}"`,'secondary')}</div>
 ${data?`<p class="hint">${data.cases.length?`找到 ${data.cases.length} 条有来源的案例。`:'本次没找到有具体做法、来源可核对的案例。可以换关键词去小红书搜。'}</p>
 ${data.cases.length?`<ol class="case-list">${data.cases.filter(item=>safeCaseUrl(item.url)).map(item=>`<li><a href="${esc(safeCaseUrl(item.url))}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a><p>${esc(item.platform||'公开参考')}${item.account?' · '+esc(item.account):''} · ${esc(item.approach)}</p></li>`).join('')}</ol>`:''}
 ${data.references?.length?`<details><summary>检索到的其他参考来源（${data.references.length}）</summary><ul class="case-list">${data.references.filter(item=>safeCaseUrl(item.url)).map(item=>`<li><a href="${esc(safeCaseUrl(item.url))}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a></li>`).join('')}</ul></details>`:''}`:''}</div>`;
}
function racePoolPage(s){
 const pool=directionsById(s,s.racePoolIds||[]),output=s.racePoolOutput||[],selected=handoffDirections(s).map(entry=>entry.id);
 return `<div class="panel">${raceHeading('方向候选池','AI 会按方向整理赛道、搜索词，以及值得补充或确认的能力。')}
 <ul class="race-pool-list">${pool.map(d=>`<li>${esc(d.name)}</li>`).join('')}</ul>
 <div class="actions">${raceNav('返回调整候选方向','compare')}${aiButton('web_race_pool',output.length?'重新生成赛道和搜索词':'生成赛道和搜索词')}</div>
 ${output.map(entry=>`<section class="benchmark-track"><h3>${esc(entry.name)}</h3><p>${esc(entry.focus)}</p><p class="hint">${esc(entry.reader)} · ${esc(entry.problem)}</p><p>可持续写：${esc(entry.pillars.join('、'))}</p>${keywordChips(entry.keywords)}
 ${abilitySuggestions(entry)}${raceCases(s,entry)}<label class="race-option"><input type="checkbox" data-handoff-race="${esc(entry.id)}" ${selected.includes(entry.id)?'checked':''} ${busy?'disabled':''}>带这个赛道去写定位和简介</label></section>`).join('')}
 ${output.length?`<div class="actions">${btn('带已选赛道去写定位与简介','next',selected.length?'':'disabled title="请至少勾选一个要带去写定位的赛道"','primary')}</div>`:''}</div>`;
}
function racePage(){return `<div class="race-flow-view">${raceStage(store.get())}</div>`;}
function preferredRaceView(s){
 if(s.racePoolOutput?.length||s.racePoolIds?.length)return 'pool';
 if(candidateDirections(s).length)return 'candidates';
 if(s.directionComparison?.result)return 'compare';
 return 'intro';
}
function raceStage(s){
 if(raceView==='intro'&&!raceIntroForced){
  const preferred=preferredRaceView(s);
  if(preferred!=='intro')raceView=preferred;
 }
 switch(raceView){
 case 'methods':return raceMethods(s);
 case 'interview':return interviewPage(s);
 case 'external':return externalRacePage(s);
 case 'candidates':return candidatePage(s);
 case 'compare':return raceComparisonPage(s);
 case 'pool':return racePoolPage(s);
 default:return raceIntro(s);
 }
}
function showRace(view){
 raceView=view;
 raceIntroForced=view==='intro';
 error='';
 render();
 window.scrollTo({top:0});
 $('#race-view-title')?.focus({preventScroll:true});
}
const benchmarkSearches=new Map();
let benchmarkAvailable=null,benchmarkDemo=false,benchmarkMode='articles',benchmarkLibraryMode='articles',benchmarkSearchOpen=false;
function benchmarkSearchState(s=store.get()){
 const key=store.planToken()+'|'+(store.direction(s)?.candidateId||s.directionId||'default')+'|'+benchmarkMode;
 if(!benchmarkSearches.has(key))benchmarkSearches.set(key,{mode:benchmarkMode,draft:{keyword:'',sort:'general',type:'all',period:'all'},query:null,notes:[],users:[],loading:'',error:'',searched:false,nextPageToken:''});
 return benchmarkSearches.get(key);
}
function benchmarkAuthors(notes){
 const authors=new Map();
 for(const item of notes){
  const author=item.author;
  if(!authors.has(author.id))authors.set(author.id,{...author,notes:[]});
  authors.get(author.id).notes.push(item);
 }
 return [...authors.values()];
}
function benchmarkSearchAuthors(state){
 return state.mode==='users'?state.users.map(user=>({...user,notes:[]})):benchmarkAuthors(state.notes);
}
function benchmarkTabs(action,mode){
 return `<div class="chips benchmark-tabs" role="group" aria-label="${action==='benchmark-mode'?'搜索类型':'收藏类型'}">
 ${[['articles','对标文章'],['users','对标用户']].map(([value,label])=>btn(label,action,`data-value="${value}" aria-pressed="${mode===value}"`,mode===value?'chip selected':'chip')).join('')}</div>`;
}
function benchmarkUrl(value){
 try{
  const url=new URL(value);
  if(url.protocol==='https:'&&!url.username&&!url.password&&/(^|\.)(xiaohongshu\.com|xhslink\.com)$/.test(url.hostname))return value;
 }catch{}
 return '';
}
function benchmarkProfileUrl(profile){
 return benchmarkUrl(profile.url)||(!profile.demo&&/^[a-f0-9]{24}$/i.test(profile.id||'')?'https://www.xiaohongshu.com/user/profile/'+profile.id:'');
}
function benchmarkLink(value,label){
 const url=benchmarkUrl(value);
 return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:'';
}
const benchmarkIcons={
 heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1 7.8 7.7 7.8-7.7 1-1a5.5 5.5 0 0 0 0-7.8Z',
 bookmark:'M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z',
 message:'M21 11.5a8.4 8.4 0 0 1-8.5 8.5 9.3 9.3 0 0 1-4.1-.9L3 21l1.9-5.4a9.3 9.3 0 0 1-.9-4.1A8.4 8.4 0 0 1 12.5 3h.5a8.4 8.4 0 0 1 8 8Z',
 note:'M6 3h8l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm8 0v5h4M8 12h7m-7 4h5',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
 userPlus:'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2m1-13v6m-3-3h6',
 arrow:'M7 17 17 7M7 7h10v10',
 photo:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm-1 12 5-5 4 4 3-3 6 6M8 8h.01',
 video:'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm5 4 6 4-6 4Z'
};
function benchmarkIcon(name){
 return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${benchmarkIcons[name]}"/></svg>`;
}
function benchmarkAction(icon,label,{text='',url='',action='',attrs='',active=false}={}){
 const contents=benchmarkIcon(icon)+(text?`<span>${esc(text)}</span>`:'')+(url&&text?benchmarkIcon('arrow'):'');
 const common=`class="benchmark-action${text?' with-text':''}${active?' is-saved':''}" aria-label="${esc(label)}" title="${esc(label)}"`;
 return url?`<a ${common} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${contents}</a>`:
  `<button type="button" ${common} data-action="${action}" ${attrs} ${busy?'disabled':''}>${contents}</button>`;
}
function benchmarkType(item){
 const video=item.type==='video';
 return `<span class="benchmark-type ${video?'is-video':'is-image'}">${benchmarkIcon(video?'video':'photo')}${video?'视频':'图文'}</span>`;
}
const benchmarkCompact=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3});
function benchmarkCompactCount(value){
 return Number.isFinite(value)?value>=1000?benchmarkCompact.format(value):String(Math.trunc(value)):'—';
}
function benchmarkMetrics(item){
 return `<div class="benchmark-metrics">${[['heart','赞',item.likes],['bookmark','收藏',item.collects],['message','评论',item.comments]].map(([icon,label,value])=>`<span title="${label} ${benchmarkCount(value)}" aria-label="${label} ${benchmarkCount(value)}">${benchmarkIcon(icon)}${benchmarkCompactCount(value)}</span>`).join('')}</div>`;
}
function benchmarkDemoTag(record){
 return record.demo?'<span class="benchmark-demo-tag">模拟</span>':'';
}
function benchmarkNote(item,actions=''){
 return `<article class="benchmark-note"><strong>${esc(item.title||'未填写标题')}</strong>
 <div class="benchmark-note-meta">${benchmarkType(item)}${benchmarkDemoTag(item)}${item.pinned?'<small>置顶</small>':''}${item.commercial?'<small>商业内容</small>':''}${benchmarkMetrics(item)}</div>
 ${item.content||item.summary?`<p class="benchmark-note-body">${esc(item.content||item.summary)}</p>`:''}
 <div class="actions">${benchmarkLink(item.url,'打开原笔记')}${actions}</div></article>`;
}
function benchmarkOption(value,label,selected){
 return `<option value="${value}" ${value===selected?'selected':''}>${label}</option>`;
}
const benchmarkDateFormat=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Shanghai'});
function benchmarkDate(value){
 if(!Number.isFinite(value)||value<=0)return '—';
 const date=new Date(value<1e12?value*1000:value);
 return Number.isFinite(date.getTime())?benchmarkDateFormat.format(date):'—';
}
function benchmarkCount(value){return Number.isFinite(value)?value.toLocaleString('zh-CN'):'—';}
function benchmarkResults(s,state){
 const users=state.mode==='users',items=users?state.users:state.notes;
 if(!state.searched)return '';
 if(!items.length)return `<p class="empty">这页没有匹配${users?'用户':'笔记'}，可以换个搜索词。</p>`;
 const saved=new Map((s.benchmarkAccounts||[]).map(account=>[account.userId,account]));
 const headers=users?['用户','主页简介','操作']:['笔记','作者','互动','发布时间','操作'];
 return `<div class="benchmark-result-heading"><h3>${users?'用户搜索结果':'笔记搜索结果'}</h3><span>${items.length} ${users?'位用户':'篇笔记'}</span></div><p class="hint">「${esc(state.query?.keyword)}」</p>
 <div class="benchmark-results"><table class="benchmark-table ${users?'benchmark-users':'benchmark-articles'}"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>
 ${items.map(item=>{
  const profile=users?item:item.author,account=saved.get(profile.id);
  const userSaved=!!account&&!account.referenceOnly,articleSaved=!users&&!!account?.notes?.some(note=>note.id===item.id);
  const authorCell=`<strong>${esc(profile.name||'未标注作者')}</strong>${users?benchmarkDemoTag(profile):''}${profile.redId?`<small>${esc(profile.redId)}</small>`:''}`;
  const profileAction=benchmarkAction('user','查看作者主页',{text:users?'主页':'作者',url:benchmarkProfileUrl(profile),action:'benchmark-profile',attrs:`data-id="${esc(profile.id)}"`});
  const noteAction=users?'':benchmarkAction('note','查看正文',{text:'正文',url:benchmarkUrl(item.url),action:'benchmark-detail',attrs:`data-id="${esc(item.id)}"`});
  const saveUser=benchmarkAction('userPlus',userSaved?'编辑已收藏用户':'收藏用户',{action:'benchmark-save-user',attrs:`data-id="${esc(profile.id)}"`,active:userSaved});
  const saveNote=users?'':benchmarkAction('bookmark',articleSaved?'已收藏文章':'收藏文章',{action:'benchmark-save',attrs:`data-id="${esc(profile.id)}" data-note="${esc(item.id)}"`,active:articleSaved});
  return `<tr>${users?`<td data-label="用户">${authorCell}</td><td data-label="主页简介"><span class="benchmark-bio-preview">${esc(profile.bio||'—')}</span></td>`:
   `<td data-label="笔记"><div class="benchmark-row-title"><strong>${esc(item.title||'未填写标题')}</strong></div><div class="benchmark-row-meta">${benchmarkType(item)}${benchmarkDemoTag(item)}${item.commercial?'<small>商业内容</small>':''}</div></td>
   <td data-label="作者">${authorCell}</td><td data-label="互动">${benchmarkMetrics(item)}</td><td data-label="发布时间"><time>${esc(benchmarkDate(item.published))}</time></td>`}
   <td data-label="操作"><div class="actions benchmark-row-actions">${noteAction}${profileAction}${saveNote}${saveUser}</div></td></tr>`;
 }).join('')}</tbody></table></div>`;
}
function benchmarkSearchPage(s){
 const state=benchmarkSearchState(s),active=store.direction(s),draft=state.draft;
 const entry=savedKeywords(s).find(item=>item.id===(active?.candidateId||active?.id));
 const users=state.mode==='users',keywords=users?[]:entry?.keywords||[];
 const disabled=benchmarkAvailable!==true||!!state.loading;
 return `<div class="panel benchmark-search"><div class="section-title"><h2>搜小红书对标</h2>${btn('收起搜索','toggle-benchmark-search')}</div>${benchmarkTabs('benchmark-mode',state.mode)}<p>${users?'输入昵称或小红书号，点「搜索用户」。':'选好关键词和筛选条件，再点「搜索小红书笔记」。'}</p>
 ${keywords.length?`<div class="chips" aria-label="本赛道搜索词">${keywords.map(keyword=>btn(keyword,'benchmark-keyword',`data-value="${esc(keyword)}" aria-pressed="${draft.keyword===keyword}"`,draft.keyword===keyword?'chip selected':'chip')).join('')}</div>`:''}
 ${benchmarkAvailable===false?'<p class="notice">站内搜索还没接通。你可以先整理已经收藏的对标。</p>':''}
 ${benchmarkDemo?`<div class="benchmark-demo-notice"><strong>演示模式</strong><p>以下是模拟的小红书数据。可以先选一个示例词，再点搜索体验流程。</p>
 <div class="chips" aria-label="演示搜索词">${(users?['便当练习簿','数字人口播实验室','一平米收纳']:['一周备餐','数字人口播','小户型收纳']).map(keyword=>btn(keyword,'benchmark-keyword',`data-value="${esc(keyword)}" aria-pressed="${draft.keyword===keyword}"`,draft.keyword===keyword?'chip selected':'chip')).join('')}</div></div>`:''}
 <form id="benchmark-search-form" class="benchmark-search-form">
 <label class="field"><span>${users?'昵称或小红书号':'关键词'}</span><input name="keyword" maxlength="100" value="${esc(draft.keyword)}" placeholder="${users?'例如：小红书创作服务平台':'例如：上班族一周备餐'}" required></label>
 ${users?'':`<div class="benchmark-filters"><label class="field"><span>排序</span><select name="sort">${[['general','综合'],['time_descending','最新'],['like_count_descending','点赞优先'],['collect_count_descending','收藏优先'],['comment_count_descending','评论优先']].map(([v,l])=>benchmarkOption(v,l,draft.sort)).join('')}</select></label>
 <label class="field"><span>形式</span><select name="type">${[['all','全部'],['image','图文'],['video','视频']].map(([v,l])=>benchmarkOption(v,l,draft.type)).join('')}</select></label>
 <label class="field"><span>时间</span><select name="period">${[['all','不限'],['day','一天内'],['week','一周内'],['half_year','半年内']].map(([v,l])=>benchmarkOption(v,l,draft.period)).join('')}</select></label></div>`}
 <div class="actions"><button class="primary" type="submit" ${disabled?'disabled':''}>${users?'搜索用户':'搜索小红书笔记'}</button></div></form>
 ${state.loading?`<p class="notice benchmark-loading" role="status">${esc(state.loading)}</p>`:''}${state.error?`<p class="notice error" role="alert">${esc(state.error)}</p>`:''}
 ${benchmarkResults(s,state)}
 ${state.nextPageToken?btn('加载下一页','benchmark-more',disabled?'disabled':''):''}</div>`;
}
function benchmarkLibraryRecords(s){
 const active=store.direction(s)?.candidateId;
 const names=new Map((s.racePoolOutput||[]).map(item=>[item.id,item.name]));
 const records=(s.benchmarkAccounts||[]).map(account=>({account,race:names.get(active)||store.direction(s)?.name||'',track:''}));
 for(const [track,draft] of Object.entries(s.racePositionDrafts||{})){
  if(track!==active)for(const account of draft.benchmarkAccounts||[])records.push({account,race:names.get(track)||'',track});
 }
 return records.filter(({account})=>account.name||account.bio||account.position||account.takeaway||account.notes?.length);
}
function benchmarkLibraryPage(){
 const s=store.get(),records=benchmarkLibraryRecords(s);
 const articles=records.flatMap(({account,race,track})=>(account.notes||[]).map(item=>({account,race,track,item})));
 const users=records.filter(({account})=>!account.referenceOnly);
 if(benchmarkLibraryMode==='articles'&&!articles.length&&users.length)benchmarkLibraryMode='users';
 const isArticles=benchmarkLibraryMode==='articles';
 return `<div class="panel"><div class="section-title"><h2>已收录的对标</h2><div class="actions">
 ${isArticles?'':btn('＋ 添加账号','add-benchmark')}
 ${benchmarkSearchOpen?'':btn('搜小红书对标','toggle-benchmark-search')}</div></div>
 ${benchmarkTabs('benchmark-library-mode',benchmarkLibraryMode)}
 ${isArticles?(articles.map(({account,race,track,item})=>`<section><p class="hint">${esc([account.name,race].filter(Boolean).join(' · '))}</p>
 ${benchmarkNote(item,btn('移出这篇','benchmark-library-remove-note',`data-id="${esc(account.id)}" data-note="${esc(item.id)}" data-track="${esc(track)}"`))}</section>`).join('')||`<div class="empty-state"><p>还没有对标文章。搜索后点「保存这篇作参考」，就会出现在这里。</p>${benchmarkSearchOpen?'':btn('搜小红书对标','toggle-benchmark-search','','primary')}</div>`):
 (users.length?`<div class="benchmark-results"><table class="benchmark-table identity-benchmarks" aria-label="已收藏的对标账号"><thead><tr><th scope="col">账号昵称</th><th scope="col">主页简介原文</th><th scope="col">主页链接</th><th scope="col">操作</th></tr></thead><tbody>
 ${users.map(({account,race,track})=>{
  const attrs=`data-id="${esc(account.id)}" data-track="${esc(track)}"`;
  return `<tr><td data-label="账号昵称"><strong>${esc(account.name||'待填写')}</strong>${benchmarkDemoTag(account)}${race?`<small>${esc(race)}</small>`:''}</td>
  <td data-label="主页简介"><span class="identity-benchmark-bio">${esc(account.bio||'—')}</span></td><td data-label="主页链接"><span class="identity-benchmark-link">${benchmarkLink(account.url,'打开主页')||'—'}</span></td>
  <td data-label="操作"><div class="actions benchmark-row-actions">${btn('编辑','edit-benchmark',attrs)}${btn('移除','benchmark-library-remove',attrs)}</div></td></tr>`;
 }).join('')}</tbody></table></div>`:`<div class="empty-state"><p>还没有对标用户。可以收藏搜索结果或手动添加账号。</p><div class="actions">${btn('＋ 添加账号','add-benchmark','','primary')}${benchmarkSearchOpen?'':btn('搜小红书对标','toggle-benchmark-search')}</div></div>`)}</div>
 ${benchmarkSearchOpen?benchmarkSearchPage(s):''}`;
}
async function checkBenchmarkService(){
 try{
  const response=await fetch('/api/qihao/benchmarks');
  const data=response.ok?await response.json():{};
  benchmarkAvailable=!!data.available;
  benchmarkDemo=data.mode==='demo';
 }catch{benchmarkAvailable=false;}
 if(page==='benchmarks'&&benchmarkSearchOpen&&!busy&&!unsavedState)render();
}
async function benchmarkRequest(action,input){
 const response=await fetch('/api/qihao/benchmarks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,...input})});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw new Error(data?.error||'小红书数据暂时不可用');
 return data;
}
async function runBenchmark(label,work){
 const state=benchmarkSearchState();
 if(state.loading||benchmarkAvailable!==true)return;
 state.loading=label;state.error='';render();
 try{await work(state);}
 catch(error){state.error=error.message;}
 finally{state.loading='';if(page==='benchmarks'&&benchmarkSearchOpen&&!busy&&benchmarkSearchState()===state)render();}
}
async function searchBenchmarks(state,append=false){
 const {keyword,sort,type,period}=state.query;
 const {nextPageToken}=state;
 const users=state.mode==='users',kind=users?'users':'notes';
 const result=await benchmarkRequest(users?'users':'search',{keyword,...(!users?{sort,type,period}:{}),pageToken:append?nextPageToken:''});
 const seen=new Map((append?state[kind]:[]).map(item=>[item.id,item]));
 for(const item of result[kind])seen.set(item.id,item);
 state[kind]=[...seen.values()];
 state.nextPageToken=result.nextPageToken;
 state.searched=true;
}
function saveBenchmark(state,id,noteId,fields){
 const profile=benchmarkSearchAuthors(state).find(item=>item.id===id);
 if(!profile)throw new Error('找不到这个搜索结果');
 const item=noteId&&state.notes.find(note=>note.id===noteId);
 if(noteId&&!item)throw new Error('找不到这篇笔记');
 const saved=update(s=>{
  const accounts=s.benchmarkAccounts||[],old=accounts.find(account=>account.userId===id);
  const notes=new Map((old?.notes||[]).map(note=>[note.id,note]));
  if(item)notes.set(item.id,item);
  const record={...old,id:old?.id||store.uid(),userId:id,name:fields?.name||old?.name||profile.name||'',redId:old?.redId||profile.redId||'',
   url:old?.url||benchmarkProfileUrl(profile),bio:fields?.bio??old?.bio??profile.bio??'',demo:profile.demo===true||old?.demo===true,
   referenceOnly:fields?false:old?old.referenceOnly===true:true,notes:[...notes.values()]};
  s.benchmarkAccounts=old?accounts.map(account=>account.id===old.id?record:account):[...accounts,record];
 },true);
 if(saved)toast(item?'已收藏文章':'已收藏用户');
 return saved;
}
function removeBenchmarkUser(accounts=[],id){
 return accounts.flatMap(account=>account.id!==id?[account]:account.notes?.length?[{...account,referenceOnly:true}]:[]);
}
function showBenchmarkUserSave(s,id){
 const profile=benchmarkSearchAuthors(benchmarkSearchState()).find(item=>item.id===id);
 if(!profile)return;
 const saved=(s.benchmarkAccounts||[]).find(account=>account.userId===id),url=benchmarkProfileUrl(profile);
 modal('收藏对标用户',`<form id="benchmark-save-user-form" data-id="${esc(id)}">
 <label class="field"><span>账号昵称</span><input name="name" value="${esc(saved?.name||profile.name||'')}" maxlength="120" required></label>
 <label class="field"><span>主页简介原文</span><textarea name="bio" maxlength="5000" placeholder="从作者主页复制简介原文。">${esc(saved?.bio||profile.bio||'')}</textarea></label>
 <div class="actions">${benchmarkLink(url,'打开作者主页')}<button class="primary" type="submit">保存到对标库</button></div></form>`);
}
function editBenchmarkUser(account,track=''){
 modal(account?'编辑对标账号':'添加对标账号',`<form id="benchmark-edit-user-form" data-id="${esc(account?.id||'')}" data-track="${esc(track)}">
 <label class="field"><span>账号昵称</span><input name="name" value="${esc(account?.name)}" maxlength="120" required></label>
 <label class="field"><span>主页简介原文</span><textarea name="bio" maxlength="5000" placeholder="粘贴账号的主页简介。">${esc(account?.bio)}</textarea></label>
 <label class="field"><span>小红书主页链接（选填）</span><input type="url" name="url" value="${esc(benchmarkUrl(account?.url))}" maxlength="2000" placeholder="https://www.xiaohongshu.com/user/profile/…"></label>
 <div class="actions"><button class="primary" type="submit">保存对标账号</button></div></form>`);
}
function identityDirections(s){
 const entries=handoffDirections(s);
 if(entries.length||s.racePoolOutput?.length)return entries;
 const direction=store.direction(s);
 if(!direction)return [];
 const id=direction.candidateId||direction.id;
 const keywords=savedKeywords(s).find(item=>item.id===id)?.keywords||[];
 return [{...direction,id,keywords}];
}
function identityWriting(s){
 return s.homepageWriting||s.identityWriting?.[store.direction(s)?.candidateId||s.directionId||'default']||{};
}
function saveIdentityWriting(s,changes){
 s.homepageWriting={...identityWriting(s),...changes};
}
function selectedIdentityDirections(s,draft=identityDraftView(s)){
 const {directionIds=[],keywordsByDirection={}}=draft;
 return identityDirections(s).flatMap(entry=>{
  const selected=directionIds.includes(entry.id);
  const keywords=(entry.keywords||[]).filter(word=>keywordsByDirection[entry.id]?.includes(word));
  return selected||keywords.length?[{...entry,selected,keywords}]:[];
 });
}
const identityStyles=[
 ['专业清晰','突出专长和具体价值'],
 ['可爱亲切','像朋友一样好记、好聊'],
 ['文艺有画面','用具体意象或日常场景'],
 ['幽默接地气','用顺口的梗或真实反差'],
 ['极简有质感','短句、少修饰、留点空间']
];
function selectedIdentityStyles(s){
 const picks=identityWriting(s).styles||[];
 return identityStyles.map(([name])=>name).filter(name=>picks.includes(name)).slice(0,3);
}
function identityRequirements(s){
 const {requirements,ideas='',reference=''}=identityWriting(s);
 return requirements??[ideas.trim(),reference.trim()&&'参考文案：\n'+reference.trim()].filter(Boolean).join('\n\n');
}
function identityMaterials(s){
 const directions=selectedIdentityDirections(s).map(entry=>({...candidateInput(entry),why:entry.focus||entry.why||'',selected:entry.selected,keywords:entry.keywords}));
 const {nameSeed='',personalTags=''}=identityWriting(s);
 return {directions,styles:selectedIdentityStyles(s),nameSeed:nameSeed.trim(),personalTags:personalTags.trim(),requirements:identityRequirements(s).trim()};
}
function identityVersionsStale(s){
 const {materials}=identityWriting(s);
 return !!materials&&materials!==JSON.stringify(identityMaterials(s));
}
function identityChoices(s){
 const draft=identityDraftView(s),entries=identityDirections(s),picked=selectedIdentityDirections(s,draft);
 const total=picked.reduce((n,entry)=>n+entry.keywords.length,0);
 return `<section class="panel identity-races"><div class="section-title"><h2 id="identity-form-title" tabindex="-1">从赛道里选想做的内容</h2>${btn('查看操作指引','identity-intro')}</div>
 <p>赛道和关键词都可多选。勾选的内容会存到你的方向库。</p>
 ${entries.map(entry=>`<fieldset class="identity-track"><legend>${esc(entry.name)}</legend><div class="identity-options">
 <label class="identity-option is-track"><input type="checkbox" data-identity-track value="${esc(entry.id)}" ${draft.directionIds?.includes(entry.id)?'checked':''} ${busy?'disabled':''}><span>选这个赛道</span></label>
 ${(entry.keywords||[]).map(word=>`<label class="identity-option"><input type="checkbox" data-identity-keyword="${esc(entry.id)}" value="${esc(word)}" ${draft.keywordsByDirection?.[entry.id]?.includes(word)?'checked':''} ${busy?'disabled':''}><span>${esc(word)}</span></label>`).join('')}</div></fieldset>`).join('')||`<div class="empty-state"><p>还没有可勾选的赛道。</p>${btn('回到定赛道','navigate','data-page="0"','primary')}</div>`}
 ${entries.length?`<div class="identity-selected"><h3>我的方向库 <span>已选 ${picked.filter(entry=>entry.selected).length} 个赛道 · ${total} 个关键词</span></h3>
 ${picked.length?`<ul>${picked.map(entry=>`<li><strong>${esc(entry.name)}</strong>${entry.keywords.length?`<span>${entry.keywords.map(esc).join('、')}</span>`:''}</li>`).join('')}</ul>`:'<p class="hint">你选的赛道和关键词会显示在这里。</p>'}</div>`:''}
 <div class="actions">${btn('下一步：写主页文案','flow-step','data-id="write"','primary')}</div></section>`;
}
function showIdentityHandbook(){
 modal('小红书简介怎么写',`<article class="identity-handbook">
 <p>把简介当成一张社交名片。让第一次点进主页的人用三秒看懂你分享什么，关注后能得到什么。</p>
 <h3>用 3–4 行写清楚</h3>
 <ol><li><strong>身份标签</strong>　挑一个真实、有辨识度的身份、经历或视角。</li>
 <li><strong>内容价值</strong>　写清楚你分享什么，或者能帮读者解决哪个问题。</li>
 <li><strong>关注收获</strong>　说清楚以后能看到什么。有合适的置顶笔记，也可以指向它。</li>
 <li><strong>个性短句（选填）</strong>　用一句态度或口头禅让人记住你。</li></ol>
 <p>整段控制在 68 个字符以内，每行最多 22 个字符。用换行分层，可少量用 emoji 或「｜」分隔。</p>
 <h3>写完用三个问题自查</h3>
 <ul><li>读者能说出关注后会看到什么吗？用具体内容代替「分享日常」。</li><li>身份标签有辨识度吗？试着把「打工人」写成真实的职业、场景或经历。</li><li>换一个人，这句话还成立吗？如果成立，把人群、场景或做法写得更具体。</li></ul>
 <details><summary>看五种简介写法</summary>
 <p class="hint">以下是参考案例，借用表达结构时请换成自己的真实资料。</p>
 <dl>
 <dt>克制筛选型 · 一碗清补凉</dt><dd>INFJ｜深圳打工6年｜外企营销人</dd>
 <dt>身份＋价值型</dt><dd>30+沪漂在职设计师｜生活方式｜职场｜探店｜女性成长</dd>
 <dt>反差故事型</dt><dd>每天穿JK制服上班的律所实习生</dd>
 <dt>数据背书型</dt><dd>实测100+产品，帮你少花冤枉钱</dd>
 <dt>真实松弛型</dt><dd>30+新手妈妈｜互联网大厂运营｜利他也悦己，希望我的内容对你有用</dd>
 </dl></details>
 <details><summary>看四个赛道模板</summary>
 <dl>
 <dt>美妆护肤</dt><dd>🧴【你的真实肤质或经验】<br>拆解成分｜实测平价好物<br>帮【哪类人】少踩护肤坑</dd>
 <dt>穿搭</dt><dd>👗【你的身高或身形】穿搭<br>平价显瘦｜日常通勤<br>【哪类人】可以直接照着搭</dd>
 <dt>职场 / 学习</dt><dd>📝【你实际经历过的阶段】<br>拆解【具体技能或难题】<br>跟着练【可以做成的事】</dd>
 <dt>生活 / plog</dt><dd>🍜【你的日常场景】做饭<br>快手三餐｜省事菜谱<br>让【哪类人】下班也能吃上饭</dd>
 </dl></details>
 <h3>发布前再读一遍</h3>
 <p>身份、年限、数据和更新频率都写你能确认或做到的。少堆标签，少用官方腔，避免放站外联系方式。可以翻看同赛道几个账号的主页，再把自己的简介和置顶笔记放在一起读。</p>
 </article>`);
}
function showNicknameGuide(){
 modal('小红书昵称怎么取',`<article class="identity-handbook">
 <p>给昵称留一个记忆点，再让人看得出你做什么。赛道可以写进昵称，也可以让简介补足。</p>
 <h3>三个好用的公式</h3>
 <ul><li><strong>领域＋昵称</strong>　超级个体双双</li><li><strong>昵称＋赛道</strong>　小艺爱画画</li><li><strong>动词＋领域</strong>　给生活化个妆</li></ul>
 <details><summary>看六种取名方法</summary><dl>
 <dt>自选真实特征</dt><dd>从本人愿意公开的特点出发，例如「方脸小魏」。</dd>
 <dt>谐音或玩梗</dt><dd>把熟悉的读音变成好记的词，例如「纯娜丽莎」。</dd>
 <dt>借熟悉的表达做替换</dt><dd>换一个字做出新名字，例如「小鱼海棠」。</dd>
 <dt>明确定位</dt><dd>让人一眼看出地域或内容，例如「狗狗在上海」。</dd>
 <dt>明确身份或角色</dt><dd>把擅长的事写进名字，例如「点点看房」。</dd>
 <dt>用亲昵称呼</dt><dd>用名字或家人间的称呼拉近距离，例如「康康和爷爷」。</dd>
 </dl></details>
 <h3>定稿前检查</h3><p>优先 2–5 个字，最长 7 个字。选常用字，避免纯英文、emoji 和特殊符号。留一点以后调整内容的空间，定稿前去小红书搜一下，看看是否容易和已有账号混淆。</p>
 </article>`);
}
function identityProfilePreview(s){
 const avatar=safeImage(s.homeImages?.avatar),cover=safeImage(s.homeImages?.cover);
 return `<div class="identity-profile-preview">
 ${cover?`<img class="identity-profile-cover" src="${esc(cover)}" alt="主页封面">`:''}
 <div class="identity-profile-content">
 <div class="identity-profile-header">
 ${avatar?`<img class="identity-profile-avatar" src="${esc(avatar)}" alt="账号头像">`:`<div class="identity-profile-avatar identity-default-avatar" aria-label="默认头像" role="img">${benchmarkIcon('user')}</div>`}
 <label class="identity-profile-name"><span>账号昵称</span><input data-path="homepage.name" maxlength="500" value="${esc(s.homepage.name)}" placeholder="你的昵称" ${busy?'disabled':''}></label>
 ${btn('复制昵称','copy-home-name',s.homepage.name.trim()?'':'disabled title="请先填写账号昵称"','identity-profile-copy')}
 </div>
 <div class="identity-profile-bio">
 <label><span>主页简介</span><textarea data-path="homepage.bio" maxlength="5000" placeholder="你的简介会显示在这里" ${busy?'disabled':''}>${esc(s.homepage.bio)}</textarea></label>
 ${btn('复制简介','copy-home-bio',s.homepage.bio.trim()?'':'disabled title="请先填写主页简介"','identity-profile-copy')}
 </div></div></div>`;
}
function identityWritingPage(s){
 const draft=identityWriting(s),versions=draft.versions||[],styles=selectedIdentityStyles(s);
 return `<section class="panel identity-writing" aria-labelledby="identity-writing-title">
 <div class="section-title"><h2 id="identity-writing-title">基于我的方向库写主页文案</h2>${btn('简介怎么写','identity-handbook')}</div>
 <fieldset class="identity-track identity-style-options"><legend>你想要什么风格？</legend>
 <div class="identity-style-heading"><p class="hint">可以不选。选了以后，昵称和简介会用同一种风格。</p><span id="identity-style-count" role="status">已选 ${styles.length} / 3</span></div>
 <div class="identity-options">${identityStyles.map(([name,description])=>`<label class="identity-option identity-style-option">
 <input type="checkbox" value="${esc(name)}" data-identity-style ${styles.includes(name)?'checked':''} ${busy?'disabled':''}>
 <span><strong>${esc(name)}</strong><small>${esc(description)}</small></span></label>`).join('')}</div></fieldset>
 <div class="identity-name-questions">
 <label class="field"><span>昵称里有想用的字吗？（选填）</span><input data-identity-detail="nameSeed" maxlength="60" value="${esc(draft.nameSeed)}" placeholder="例如：名字里的「禾」、外号「小鱼」" ${busy?'disabled':''}></label>
 <label class="field"><span>有想写进主页的个人标签吗？（选填）</span><input data-identity-detail="personalTags" maxlength="300" value="${esc(draft.personalTags)}" placeholder="例如：深圳上班族、合租小厨房、158 小个子" ${busy?'disabled':''}></label>
 </div>
 <div class="actions identity-nickname-help">${btn('昵称怎么取','identity-nickname-guide')}</div>
 <label class="field"><span>补充我的需求（选填）</span><textarea data-identity-requirements maxlength="10100" placeholder="说说你想怎么写、想突出什么。也可以粘贴喜欢的简介，告诉 AI 想参考哪一点。" ${busy?'disabled':''}>${esc(identityRequirements(s))}</textarea></label>
 <div class="actions">${aiButton('web_identity_draft',versions.length?'重新生成三套主页文案':'生成三套主页文案')}</div>
 ${versions.length?`<div class="identity-result" id="identity-versions" tabindex="-1"><h3>选一套作为你的主页文案</h3>
 <p id="identity-versions-status" class="hint" ${identityVersionsStale(s)?'':'hidden'}>这三套文案基于之前的资料或写法，可以重新生成。</p>
 <div class="identity-versions">${versions.map((item,index)=>`<article class="identity-version ${draft.adopted===index?'is-adopted':''}"><span class="hint">${esc([item.style,item.angle].filter(Boolean).join(' · '))}</span><h4>${esc(item.name)}</h4>${item.namingMethod?`<small class="identity-naming-method">${esc(item.namingMethod)}</small>`:''}<p>${esc(item.position)}</p><div class="identity-version-bio">${esc(item.bioLines.join('\n'))}</div>
 ${btn(draft.adopted===index?'已采用':'采用这套','adopt-identity',`data-index="${index}" aria-label="采用 ${esc(item.name)}" ${draft.adopted===index?'disabled':''}`)}</article>`).join('')}</div></div>`:''}
 <div class="actions">${btn('手动填写主页文案','flow-step','data-id="confirm"')}</div>
 </section>`;
}
function identityConfirmation(s){
 return `<section class="panel identity-result" id="identity-result" tabindex="-1"><h2>我的主页文案</h2>
 ${identityProfilePreview(s)}
 <div class="identity-position">${field('position.sentence','一句话定位','写给谁，帮他们解决什么问题',true)}</div>
 </section>`;
}
function identityGuideBody(){
 return `<p>用上一步选出的方向，写一套能放进小红书主页的文案。</p>
 <ol class="identity-flow" aria-label="写定位与主页简介的操作流程">
 <li class="identity-flow-node">
 <strong>勾选赛道和关键词</strong><span>从上一步带来的内容里多选，加入方向库。</span>
 </li>
 <li class="identity-flow-branches">
 <p class="identity-flow-optional">以下两项可选，也可以一起做</p>
 <ul><li class="identity-flow-node"><strong>选择写作风格</strong><span>最多选 3 种，昵称和简介用同一种风格。</span></li>
 <li class="identity-flow-node"><strong>补充你的资料</strong><span>可写想用的字、个人标签，或粘贴喜欢的文案。</span></li></ul>
 </li>
 <li class="identity-flow-node">
 <strong>让 AI 生成 3 套文案</strong><span>比较每套的昵称、定位和简介。</span>
 </li>
 <li class="identity-flow-node identity-flow-finish">
 <strong>采用一套，预览并修改</strong><span>在主页预览里编辑，分别复制昵称和简介。</span>
 </li></ol>
 <div class="identity-flow-output"><strong>完成后得到</strong><ul><li>账号昵称</li><li>一句话定位</li><li>主页简介</li></ul></div>`;
}
function identityIntro(s){
 const continuing=identityHasProgress(s);
 return `<section class="panel identity-intro" aria-labelledby="identity-intro-title">
 <h2 id="identity-intro-title" tabindex="-1">这一步怎么做</h2>
 ${identityGuideBody()}
 <div class="actions">${btn(continuing?'继续写文案':'开始写文案','identity-start','','primary')}</div>
 </section>`;
}
function identityHasProgress(s){
 const draft=identityWriting(s);
 return !!(draft.directionIds!==undefined||draft.versions?.length||s.homepage.name?.trim()||s.homepage.bio?.trim()||s.position.sentence?.trim());
}
function identityDraftView(s){
 const draft=identityWriting(s),entries=identityDirections(s);
 if(draft.directionIds!==undefined)return draft;
 return {...draft,directionIds:entries.map(entry=>entry.id),keywordsByDirection:Object.fromEntries(entries.map(entry=>[entry.id,[...(entry.keywords||[])]]))};
}
function identityPage(){
 const s=store.get();
 return {intro:identityIntro,directions:identityChoices,write:identityWritingPage,confirm:identityConfirmation}[identityStep](s);
}
function refreshIdentityChrome(){
 if(page!==1||identityStep!=='confirm')return;
 const s=store.get(),ok=!!(s.homepage.name?.trim()&&s.position.sentence?.trim()&&s.homepage.bio?.trim());
 const next=$('.footer-actions [data-action="next"]');
 if(next){next.disabled=!ok;next.title=ok?'':'请先填写账号昵称、一句话定位和主页简介';}
 const hint=$('.footer-hint');
 if(hint)hint.hidden=ok;
 const nameBtn=$('[data-action="copy-home-name"]');
 if(nameBtn)nameBtn.disabled=!s.homepage.name.trim();
 const bioBtn=$('[data-action="copy-home-bio"]');
 if(bioBtn)bioBtn.disabled=!s.homepage.bio.trim();
}
function showIdentity(step){
 identityStep=step;
 refreshStage();
}
function refreshStage(){
 error='';
 render();
 window.scrollTo({top:0});
 $('#workspace')?.focus({preventScroll:true});
}
const launchCardStyles={
 sakura:['樱雾幻境','樱花与粉紫雾光，半透明玻璃圆角边框，真人立体形象'],
 digital:['数字造物','深蓝科技工作室，冰蓝发光边框，Q 版形象抱着笔记本'],
 cream:['奶油次元','奶油米白，柔和阴影，圆润的立体主页卡与 Q 版形象'],
 golden:['暖光手札','午后金色自然光、暖白纸面与木色桌面，真人形象'],
 peach:['蜜桃琉璃','蜜桃粉半透琉璃，柔和粉橙霓虹，Q 版形象'],
 amber:['琥珀视界','深琥珀玻璃、金色轮廓光与温暖室内背景，真人立体形象']
};
function launchCardFields(s){
 const draft=s.launchCard||{};
 return {
  name:draft.name??s.homepage.name,
  title:draft.title??s.position.sentence,
  body:draft.body??s.homepage.bio,
  style:Object.hasOwn(launchCardStyles,draft.style)?draft.style:'cream',
  account:draft.account??'',stats:draft.stats??'',extra:draft.extra??''
 };
}
function launchCardPrompt(card){
 return [
  '制作一张立体小红书主页名片：左上是圆形头像和昵称，左侧展示定位与简介；右侧从头像提炼真人或 Q 版立体形象，靠在卡片边缘，不能遮住文字。以主页封面为背景配色参考，整张卡片完整入镜。',
  '选定风格：'+launchCardStyles[card.style].join(' · '),
  '仅展示给定的账号资料。未填的账号号、互动数据、标签和笔记缩略图直接省略，不编造。',
  card.extra.trim()&&'额外设计要求：'+card.extra.trim()
 ].filter(Boolean).join('\n');
}
function launchCardPromptText(card){
 return [launchCardPrompt(card),'昵称：'+(card.name||'【请填昵称】'),'定位：'+(card.title||'【请填定位】'),'简介：\n'+(card.body||'【请填简介】'),card.account&&'小红书号：'+card.account,card.stats&&'主页数据：'+card.stats].filter(Boolean).join('\n\n');
}
function launchCardPage(s){
 if(!safeImage(s.homeImages?.avatar)||!safeImage(s.homeImages?.cover))return '';
 const card=launchCardFields(s),result=s.launchCard?.result;
 return `<section class="panel launch-card">
 <h2>生成小红书主页名片</h2><p>用已上传的头像和封面做成一张 3:4 立体主页名片。昵称、定位和简介已带入，可以直接修改。</p>
 <fieldset class="identity-track"><legend>选一种主页风格</legend><div class="identity-options">
 ${Object.entries(launchCardStyles).map(([id,[label]])=>`<label class="identity-option"><input type="radio" name="launch-card-style" value="${id}" ${card.style===id?'checked':''} ${busy?'disabled':''}>${label}</label>`).join('')}
 </div></fieldset>
 <div class="launch-card-fields">
 ${[['name','昵称','写下要显示的账号昵称',60],['title','一句话定位','写下账号主要分享什么',120],['body','主页简介','写下要印在图上的简介',300],['account','小红书号（选填）','例如：你的真实小红书号',60],['stats','主页数据（选填）','例如：关注 69｜粉丝 898｜获赞与收藏 1.9 万',120],['extra','额外设计要求（选填）','例如：人物更小一点，简介留足空间',300]].map(([key,label,placeholder,max])=>`<label class="field"><span>${label}</span>${key==='body'||key==='extra'?`<textarea data-launch-card="${key}" maxlength="${max}" placeholder="${placeholder}" ${busy?'disabled':''}>${esc(card[key])}</textarea>`:`<input data-launch-card="${key}" value="${esc(card[key])}" maxlength="${max}" placeholder="${placeholder}" ${busy?'disabled':''}>`}</label>`).join('')}
 </div>
 <details class="launch-card-prompt"><summary>查看完整提示词</summary><pre id="launch-card-prompt">${esc(launchCardPromptText(card))}</pre></details>
 <div class="actions">${aiButton('web_launch_card',result?'重新生成名片':'生成主页名片')}</div>
 ${result&&/^https:\/\//i.test(result)?`<div id="launch-card-result" tabindex="-1"><h3>你的第一张小红书卡片</h3><a href="${esc(result)}" target="_blank" rel="noopener noreferrer"><img src="${esc(result)}" alt="第一张小红书卡片" loading="lazy"></a><a class="link" href="${esc(result)}" target="_blank" rel="noopener noreferrer">打开原图保存 ↗</a></div>`:''}
 </section>`;
}
const profileIpStyles={
 minecraft:['我的世界风格','方块角色'],
 photo:['写实写真风格','专业棚拍肖像'],
 cyberpunk:['赛博朋克风格','霓虹科幻人像'],
 lowpoly:['低多边形风格','几何切面'],
 anime:['日系动漫风格','赛璐璐动画'],
 doodle:['手绘涂鸦风格','马克笔线条'],
 pixel:['复古像素风格','八位像素角色'],
 editorial:['极简编辑插画风格','低饱和商业插画'],
 toy:['3D 潮玩盲盒风格','哑光潮玩']
};
const profileIpStyleOrder=Object.keys(profileIpStyles);
function profileIp(s){return s.profileIp||{};}
function profileIpPanel(s){
 const ip=profileIp(s),styleName=profileIpStyles[ip.style]?.[0]||'';
 const gridUrl=safeCaseUrl(ip.grid?.url),avatarUrl=safeCaseUrl(ip.avatar?.url);
 const savedAvatar=safeImage(ip.assets?.avatar||s.homeImages?.avatar);
 const unconfirmedAvatar=avatarUrl&&ip.assets?.sourceUrl!==avatarUrl;
 return `<section class="panel profile-ip"><h2>从形象照制作头像</h2>
 <p>先上传一张真人形象照。AI 会生成 9 种风格的九宫格，你点选一种后，再用这张原图生成最终头像。</p>
 <div class="field"><span>真人形象照</span>${filePicker('accept="image/jpeg,image/png,image/webp" data-ip-source',ip.source?'更换照片':'上传形象照')}</div>
 ${ip.source?`<img class="ip-source" src="${esc(safeImage(ip.source))}" alt="已上传的形象照">`:''}
 ${ip.source&&!gridUrl?`<div class="actions">${btn('✧ 生成九宫格风格','generate','data-task="web_ip_artwork" data-kind="grid"','primary')}</div>`:''}
 ${gridUrl?`<div class="ip-grid-block"><div class="section-title"><h3>选择一种风格</h3></div>
 <p>九宫格按固定顺序排列。点选一格后，再生成最终头像。</p>
 <div class="ip-grid"><img src="${esc(gridUrl)}" data-ip-preview referrerpolicy="no-referrer" alt="九种风格头像预览">
 <div class="ip-grid-overlay" role="listbox" aria-label="选择头像风格">${profileIpStyleOrder.map((key,i)=>{
  const [name]=profileIpStyles[key],selected=ip.style===key;
  return `<button type="button" role="option" aria-label="${esc(name)}" aria-selected="${selected}" data-action="pick-ip-style" data-id="${key}" ${busy?'disabled':''} ${selected?'class="is-selected"':''}><span>${String(i+1).padStart(2,'0')} ${esc(name)}</span></button>`;
 }).join('')}</div></div>
 ${styleName?`<label class="field"><span>我的额外要求（选填）</span><textarea data-ip-extra maxlength="2000" placeholder="没有可留空。例如：背景再干净一点，保留眼镜反光。" ${busy?'disabled':''}>${esc(ip.extra||'')}</textarea></label>`:''}
 <div class="actions">${btn('重新生成九宫格','generate','data-task="web_ip_artwork" data-kind="grid"')}${btn(styleName?`✧ 用「${styleName}」生成头像`:'✧ 生成最终头像','generate',`data-task="web_ip_artwork" data-kind="avatar" ${styleName?'':'disabled'}`,'primary')}</div></div>`:''}
 ${avatarUrl?`<div class="profile-ip-result"><h3>头像草稿${ip.avatar.style&&profileIpStyles[ip.avatar.style]?` · ${esc(profileIpStyles[ip.avatar.style][0])}`:''}</h3>
 <img src="${esc(avatarUrl)}" data-ip-preview referrerpolicy="no-referrer" alt="生成的 IP 头像">
 ${visualAssetsMarkup({url:ip.avatar.url,style:ip.avatar.style,styleName:profileIpStyles[ip.avatar.style]?.[0]||styleName,styleDNA:ip.avatar.styleDNA,finalPrompt:ip.avatar.finalPrompt})}
 ${unconfirmedAvatar?`<div class="actions">${btn('确认头像，去设计封面','adopt-ip-image','data-id="avatar"','primary')}</div>`:''}</div>`:''}
 ${ip.assets?.avatar?visualAssetsMarkup(ip.assets,'saved'):''}
 ${savedAvatar&&!unconfirmedAvatar?`<div class="actions">${btn('继续设计封面','visual-stage','data-id="cover"')}</div>`:''}
 </section>`;
}
function bannerFields(s){
 const d=s.homeCoverDesign||{};
 const keywords=selectedIdentityDirections(s).flatMap(item=>[...(item.selected?[item.name]:[]),...item.keywords]);
 return {name:d.bannerName??s.homepage.name??'',position:d.bannerPosition??s.position.sentence??'',
  keywords:d.bannerKeywords??([...new Set(keywords)].join('、')||store.direction(s)?.name||''),
  extra:d.bannerExtra??d.scene??'',styleDNA:d.bannerDNA??profileIp(s).assets?.styleDNA??''};
}
function homeCoverPanel(s){
 const fields=bannerFields(s),d=s.homeCoverDesign||{},directions=d.directions||[];
 const labels=[['concept','核心概念'],['hierarchy','信息层级'],['avatar','头像用法'],['typography','文字排版'],['background','背景与图形'],['reason','适配理由']];
 return `<section class="panel"><h2>设计主页封面</h2><p>沿用已确认头像的视觉风格，先整理三个方向，再生成一张对照图。</p>
 <div class="launch-card-fields">${[['name','昵称 / ID',120],['position','一句话定位',500],['keywords','内容关键词',600],['extra','其他要求（选填）',500]].map(([key,label,max])=>`<label class="field"><span>${label}</span><input data-banner-field="${key}" maxlength="${max}" value="${esc(fields[key])}" ${busy?'disabled':''}></label>`).join('')}</div>
 <details><summary>查看 Style DNA${fields.styleDNA?' · 已带入':''}</summary><label class="field"><span>视觉风格</span><textarea data-banner-field="styleDNA" maxlength="8000" ${busy?'disabled':''}>${esc(fields.styleDNA)}</textarea></label></details>
 <div class="actions">${btn(directions.length?'✧ 重新生成三个方向':'✧ 生成三个封面方向','generate',`data-task="web_banner_plan" ${safeImage(s.homeImages?.avatar)?'':'disabled'}`,'primary')}</div></section>
 ${directions.length?`<section class="panel" id="banner-directions" tabindex="-1"><h2>三个封面方向</h2><div class="banner-direction-grid">${directions.map((item,index)=>`<article><h3>${index+1}. ${esc(item.type)}</h3><dl>${labels.map(([key,label])=>`<dt>${label}</dt><dd>${esc(item[key])}</dd>`).join('')}</dl></article>`).join('')}</div>
 <div class="actions">${aiButton('web_banner_board',d.board?'重新生成对照图':'生成一张三方案对照图')}</div>
 ${d.board?`<div id="banner-board" tabindex="-1"><h3>封面对照图</h3><a href="${esc(d.board)}" target="_blank" rel="noopener noreferrer"><img src="${esc(d.board)}" alt="三套主页封面，从上到下排列"></a><div class="actions">${directions.map((_,index)=>btn('采用方案 '+(index+1),'adopt-banner',`data-id="${index}"`)).join('')}</div></div>`:''}</section>`:''}
 ${s.homeImages?.cover?`<div class="actions">${btn('下一步：生成主页名片','visual-stage','data-id="card"')}</div>`:''}`;
}
async function adoptBanner(index){
 const s=store.get(),d=s.homeCoverDesign,token=store.planToken(),board=d?.board;
 if(!board||!Number.isInteger(index)||index<0||index>2)return;
 const key=JSON.stringify(bannerFields(s));
 if(d.directionKey!==key)throw new Error('请根据当前资料重新生成对照图');
 const response=await fetch(board,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('对照图链接已失效，请重新生成');
 const bitmap=await createImageBitmap(await response.blob());
 try{
  const height=Math.floor(bitmap.height/3);
  if(Math.abs(bitmap.width/height-4/3)>0.06)throw new Error('对照图尺寸不符合三等分，请重新生成');
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=900;
  canvas.getContext('2d').drawImage(bitmap,0,index*height,bitmap.width,height,0,0,1200,900);
  const current=store.get();
  if(store.planToken()===token&&current.homeCoverDesign?.board===board&&JSON.stringify(bannerFields(current))===key){
   if(update(state=>{state.homeImages={...state.homeImages,cover:canvas.toDataURL('image/jpeg',.88)};},true))toast('已更新主页封面');
  }
 }finally{bitmap.close();}
}
function ipArtworkInput(s,kind){
 const ip=profileIp(s),image=safeImage(ip.source);
 if(!image)throw new Error('请先上传一张真人形象照');
 if(kind==='grid')return {image,kind};
 if(kind!=='avatar'||!Object.hasOwn(profileIpStyles,ip.style))throw new Error('请先在九宫格里选一种风格');
 return {image,kind,style:ip.style,extra:String(ip.extra||'').slice(0,2000)};
}
async function generatedHomeImage(url,limit){
 const response=await fetch(url,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('图片链接可能已过期，请重新生成');
 return prepareHomeImage(await response.blob(),limit);
}
async function adoptIpImage(kind){
 const s=store.get(),candidate=profileIp(s)[kind],token=store.planToken();
 if(kind!=='avatar'||!candidate)return;
 const image=await generatedHomeImage(candidate.url,400);
 if(store.planToken()!==token||profileIp(store.get())[kind]?.url!==candidate.url)return;
 if(update(state=>{
  const style=candidate.style||state.profileIp.style;
  state.homeImages={...state.homeImages,avatar:image};
  if(state.homeCoverDesign){delete state.homeCoverDesign.bannerDNA;Object.assign(state.homeCoverDesign,{directions:[],board:'',directionKey:''});}
  state.profileIp={...state.profileIp,assets:{
   avatar:image,
   sourceUrl:candidate.url,
   style,
   styleName:(profileIpStyles[style]||[])[0]||'',
   styleDNA:candidate.styleDNA||'',
   finalPrompt:candidate.finalPrompt||'',
   extra:candidate.extra||state.profileIp.extra||''
  }};
 },true)){visualStep='cover';render();toast('已同时保存最终头像、Style DNA 和最终 Prompt');}
}
function visualAssetsMarkup(assets,mode=''){
 if(!assets)return '';
 const styleName=assets.styleName||(profileIpStyles[assets.style]||[])[0]||'已选风格';
 const avatar=safeImage(assets.avatar)||safeCaseUrl(assets.url);
 const confirmed=mode==='saved';
 return `<section class="visual-assets ${confirmed?'is-saved':''}">
 <h3>${confirmed?'已保存的视觉资产':'确认后将同时保存这三样'}</h3>
 <p>${confirmed?'最终头像、Style DNA 和最终 Prompt 已留下，后面做主页封面会沿用这一套视觉语言。':'不要只保存头像。确认后，这会成为你个人视觉体系的第一批资产。'}</p>
 <ol class="visual-asset-list">
 <li><h4>① 最终头像</h4>${avatar?`<img src="${esc(avatar)}" alt="最终头像">`:'<p class="hint">生成并确认后出现在这里。</p>'}</li>
 <li><h4>② Style DNA</h4><p class="hint">${esc(styleName)}</p>${assets.styleDNA?`<details><summary>查看 Style DNA</summary><pre>${esc(assets.styleDNA)}</pre></details>${btn('复制 Style DNA','copy-visual-asset',`data-id="styleDNA" data-source="${confirmed?'saved':'draft'}"`)}`:'<p class="hint">生成最终头像后会出现在这里。</p>'}</li>
 <li><h4>③ 最终 Prompt</h4>${assets.finalPrompt?`<details><summary>查看最终 Prompt</summary><pre>${esc(assets.finalPrompt)}</pre></details>${btn('复制最终 Prompt','copy-visual-asset',`data-id="finalPrompt" data-source="${confirmed?'saved':'draft'}"`)}`:'<p class="hint">生成最终头像后会出现在这里。</p>'}</li>
 </ol>
 </section>`;
}
function visualPage(){
 const s=store.get(),images=s.homeImages||{};
 if(visualStep==='card'&&!(images.avatar&&images.cover))visualStep=images.cover&&!images.avatar?'cover':'avatar';
 const upload=(key,label)=>{const has=!!images[key];return `<label class="inline-home-upload home-upload-${key}">
 <input type="file" accept="image/png,image/jpeg,image/webp" data-home-image="${key}" aria-label="${has?'更换':'上传'}${label}" ${busy?'disabled':''}>
 ${has?`<img class="home-${key}" src="${esc(safeImage(images[key]))}" alt="${label}">`:`<span class="home-${key} ${key==='cover'?'cover-placeholder':'avatar-placeholder'}">${key==='cover'?'上传主页封面':esc((s.homepage.name||'你').slice(0,1))}</span>`}
 <span class="home-upload-label">${has?'更换':'上传'}${label}</span></label>`;};
 return `<div class="panel"><h2>主页预览</h2><div class="homepage-preview visual-home">${upload('cover','主页封面')}<div class="visual-profile">${upload('avatar','头像')}<strong>${esc(s.homepage.name||'你的昵称')}</strong><p>${esc(s.homepage.bio)}</p></div></div>
 </div>`
 +(visualStep==='avatar'?profileIpPanel(s):visualStep==='cover'?homeCoverPanel(s):launchCardPage(s));
}
function safeImage(value){return typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)?value:'';}
async function prepareHomeImage(file,limit){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw new Error('请选择 20 MB 以内的 JPG、PNG 或 WebP 图片');
 const bitmap=await createImageBitmap(file);
 try{
  const ratio=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
  canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',0.78);
 }finally{bitmap.close();}
}
const visualCategories=[
 ['avatar','个人头像','头肩构图、光线与小尺寸辨识度'],
 ['typography','字体与文字','字形、排版与文字质感'],
 ['character','IP / Q 版角色','头身比例、表情、造型与材质'],
 ['illustration','插画与手绘','媒介、笔触、用色与构图'],
 ['brand','品牌视觉','色彩、字体与系列视觉规则']
];
const initialVisualDraft={category:'avatar',image:'',name:'',result:null,loading:false,revision:0};
const visualDraft={...initialVisualDraft};
let visualConsent=false,imageConsent=false,carouselImageConsent=false,launchCardConsent=false,ipConsent=false;
const initialImageDraft={tab:'prompt',mode:'style',preset:'',ratio:'3:4',count:1,content:'',result:null};
const imageDraft={...initialImageDraft};
const imagePresets=[
 ['douyin','抖音','9:16'],['xhs','小红书','3:4'],['x','X','5:2'],['youtube','YouTube','16:9']
];
const imageRatios=['4:3','3:4','9:16','16:9','5:2'];
function imageGenerationFields(disabled){
 const {mode,preset,ratio,count,content}=imageDraft;
 return `<fieldset class="identity-track"><legend>怎么参考这张图？</legend><div class="identity-options">
 ${[['style','模仿照片风格','参考配色、光线和质感，做一张新图'],['layout','按参考图排版','保留版式，换成你的标题、正文或主题']].map(([id,label,detail])=>`<label class="identity-option identity-style-option"><input type="radio" name="image-mode" value="${id}" ${mode===id?'checked':''} ${disabled?'disabled':''}><span><strong>${label}</strong><small>${detail}</small></span></label>`).join('')}</div></fieldset>
 <fieldset class="identity-track"><legend>自媒体封面预设</legend><div class="chips">
 ${[['','自定义',''],...imagePresets].map(([id,label,size])=>btn(label+(size?' · '+size:''),'image-preset',`data-id="${id}" aria-pressed="${preset===id}" ${disabled?'disabled':''}`,preset===id?'chip selected':'chip')).join('')}</div></fieldset>
 <label class="field"><span>${mode==='layout'?'要排版的内容（必填）':'新主题或生图要求（选填）'}</span><textarea data-image-content maxlength="2500" ${disabled?'disabled':''} placeholder="${mode==='layout'?'粘贴标题、正文和必须保留的文字':'例如：沿用这张图的暖光和胶片质感，拍一张窗边的咖啡'}">${esc(content)}</textarea></label>
 <fieldset class="identity-track"><legend>画面比例</legend><div class="identity-options">
 ${imageRatios.map(value=>{
  const [w,h]=value.split(':').map(Number);
  return `<label class="identity-option image-ratio"><input type="radio" name="image-ratio" value="${value}" ${ratio===value?'checked':''} ${disabled?'disabled':''}>
  <i aria-hidden="true" style="width:${25*Math.min(1,w/h)}px;height:${25*Math.min(1,h/w)}px"></i><span>${value}<small>${w>h?'横屏':'竖屏'}</small></span></label>`;
 }).join('')}</div></fieldset>
 <label class="field image-count"><span>生成张数</span><select name="image-count" ${disabled?'disabled':''}>${Array.from({length:9},(_,i)=>`<option value="${i+1}" ${count===i+1?'selected':''}>${i+1} 张</option>`).join('')}</select></label>
 <div class="actions">${btn('✧ 生成图片','generate',`data-task="web_reference_image" ${!visualDraft.image||disabled?'disabled':''}`,'primary')}</div>`;
}
function imageGenerationResults(){
 const result=imageDraft.result;
 if(!result)return '';
 return `<section class="panel" id="reference-image-results" tabindex="-1"><h2>生成结果</h2>
 <p>已生成 ${result.images.length} / ${result.count} 张 · ${esc(result.ratio)}。图片链接会过期，请及时保存。</p>
 <div class="reference-image-grid">${result.images.map((url,index)=>`<figure><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(url)}" alt="生成图片 ${index+1}" loading="lazy" referrerpolicy="no-referrer"></a><figcaption><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开原图 ${index+1} ↗</a></figcaption></figure>`).join('')}</div></section>`;
}

const initialCarousel={article:'',plannedArticle:'',style:'custom',image:'',name:'',loading:false,pages:[],approved:false,feedback:'',preview:'',finals:[],finalKey:''};
const carousel=copy(initialCarousel);
const visualTypes={prompt:'反推提示词',image:'参考图生图',carousel:'文章转图文'};
const visualHistoryLabels={banner:'主页封面对照图',launch:'起号首图',prompt:'反推提示词',reference:'参考图生图',preview:'图文宫格预览',final:'图文成品'};
let historyItems=[],historyObjectUrls=[],visualTask=null,historyLoaded=false,historyLoadFailed=false,taskSaveTimer;
function saveVisualRecord(record){
 const id=store.uid();
 saveVisualHistory({id,time:Date.now(),taskId:visualTask?.id,...record}).catch(()=>toast('本机历史保存失败，请先复制或保存结果。'));
}
function currentVisualTask(){
 const kind=imageDraft.tab;
 const state=kind==='carousel'?{...carousel,loading:false}:{visual:{...visualDraft,loading:false},image:{...imageDraft}};
 const title=kind==='carousel'?(carousel.pages[0]?.title||carousel.article.trim().split('\n')[0]):visualDraft.name;
 const status=kind==='carousel'?(carousel.finals.some(Boolean)?'已有成品':carousel.preview?'已有预览':carousel.approved?'方案已确认':carousel.pages.length?'已拆分文案':'草稿'):(kind==='image'?imageDraft.result:visualDraft.result)?'已有结果':'草稿';
 return copy({...visualTask,type:'task',kind,state,title:title?.slice(0,70)||visualTypes[kind],status,time:Date.now()});
}
async function persistVisualTask(){
 clearTimeout(taskSaveTimer);
 if(!visualTask)return;
 try{await saveVisualTask(currentVisualTask());}
 catch{toast('任务未能保存到本机。');}
}
function queueVisualTaskSave(){
 clearTimeout(taskSaveTimer);
 taskSaveTimer=setTimeout(()=>persistVisualTask(),350);
}
async function loadVisualTasks(){
 try{historyItems=await listVisualHistory();historyLoadFailed=false;}
 catch{historyLoadFailed=true;}
 historyLoaded=true;
 if(page==='visual-prompt'&&!visualTask&&!busy)render();
}
async function returnToVisualTasks(){
 await persistVisualTask();
 visualTask=null;
 error='';
 render();
 await loadVisualTasks();
}
function openVisualTask(record){
 Object.assign(visualDraft,initialVisualDraft,record.state?.visual);
 Object.assign(imageDraft,initialImageDraft,record.state?.image,{tab:record.kind});
 Object.assign(carousel,copy(initialCarousel),record.kind==='carousel'?copy(record.state||{}):{});
 carouselStep=carousel.approved&&carousel.article.trim()===carousel.plannedArticle?'output':carousel.pages.length?'layout':'article';
 visualTask={id:record.id};
 error='';
 close();
 render();
 window.scrollTo({top:0});
 $('#visual-task-title')?.focus({preventScroll:true});
}
function historyUrl(record,index,original){
 const blob=record.copies?.[index];
 if(!blob)return original;
 const url=URL.createObjectURL(blob);
 historyObjectUrls.push(url);
 return url;
}
function gallery(images){
 return `<div class="reference-image-grid">${images.map(({url,label})=>`<figure><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(url)}" alt="${esc(label)}" loading="lazy" referrerpolicy="no-referrer"></a><figcaption><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a></figcaption></figure>`).join('')}</div>`;
}
function visualResultDetails(record){
 const images=(record.images||[]).map((original,index)=>({url:historyUrl(record,index,original),label:record.indices?`第 ${record.indices[index]+1} 页`:`图片 ${index+1}`}));
 const reference=record.reference?historyUrl(record,images.length,record.reference):'';
 return `<details><summary>${esc(visualHistoryLabels[record.type])} · ${esc(record.title)} <small>${esc(new Date(record.time).toLocaleString('zh-CN'))}</small></summary>
 ${reference?`<img class="history-reference" src="${esc(reference)}" alt="参考图">`:''}
 ${record.prompt?`<label class="field"><span>风格提示词</span><textarea readonly>${esc(record.prompt)}</textarea></label>${btn('复制提示词','copy-history-prompt',`data-id="${esc(record.id)}"`)}`:''}
 ${images.length?gallery(images):''}
 ${images.some((_,i)=>!record.copies?.[i])?'<p class="hint">部分图片使用原始链接，链接可能已过期。</p>':''}
 </details>`;
}
async function showVisualResults(id){
 historyItems=await listVisualHistory();
 const records=historyItems.filter(item=>item.type!=='task'&&(item.taskId===id||item.id===id));
 if(page!=='visual-prompt')return;
 modal('任务结果',`<div class="visual-history-list">${records.map(visualResultDetails).join('')||'<p>这个任务还没有生成结果。</p>'}</div>`);
}
function visualTaskData(){
 const tasks=historyItems.filter(item=>item.type==='task'||!item.taskId).map(item=>({
  id:item.id,title:item.title||'未命名任务',kind:item.type==='task'?visualTypes[item.kind]:visualHistoryLabels[item.type],
  status:item.status||'已有结果',time:Number(item.time)||0,editable:item.type==='task'
 }));
 return {loading:!historyLoaded,failed:historyLoadFailed,tasks};
}
function visualTaskHeader(){
 return `<div class="section-title visual-task-header"><h2 id="visual-task-title" tabindex="-1">${visualTypes[imageDraft.tab]}</h2><div class="actions">
 ${btn('查看任务结果','visual-task-results',`data-id="${esc(visualTask.id)}"`)}${btn('← 返回任务列表','visual-task-list')}</div></div>`;
}
function carouselPage(){
 const {article,image,name,loading,pages,approved,feedback,preview,finals}=carousel;
 const disabled=busy||loading?'disabled':'';
 return `<header class="visual-workflow-heading">${visualTaskHeader()}</header>
 ${carouselStep==='article'?`<section class="panel visual-prompt-page"><h3>文章文案</h3>
<p>粘贴文章，AI 会按内容自动分成 1–9 页。先确认文字和版式，再出图。</p>
 <label class="field"><span>文章文案</span><textarea data-carousel-field="article" maxlength="12000" ${disabled} placeholder="粘贴文章标题和正文">${esc(article)}</textarea></label>
 ${aiButton('web_carousel_plan',pages.length?'重新拆分文案':'拆分文案和排版')}</section>`:''}
 ${carouselStep==='layout'&&pages.length?`<section class="panel" id="carousel-plan" tabindex="-1"><h2>逐页文案与排版 · ${pages.length} 页</h2>
 <p id="carousel-plan-stale" class="hint" ${article.trim()===carousel.plannedArticle?'hidden':''}>文章有改动。请重新拆分后再生成图片。</p>
 <div class="carousel-page-grid">${pages.map((part,i)=>`<article class="topic-card"><h3>第 ${i+1} 页</h3>
 ${[['title','标题',26],['body','正文',140],['layout','版式与配图',200]].map(([key,label,max])=>`<label class="field"><span>${label}</span><textarea data-carousel-page="${i}" data-key="${key}" maxlength="${max}" ${disabled}>${esc(part[key])}</textarea></label>`).join('')}</article>`).join('')}</div>
 <div class="actions">${btn(approved?'已确认方案':'确认方案','carousel-confirm',approved?'disabled':disabled,'primary')}</div></section>`:''}
 ${carouselStep==='output'&&approved?`<section class="panel" id="carousel-output" tabindex="-1"><h2>按参考图生成</h2>
 <div class="visual-prompt-upload"><label class="field"><span>${image?'更换排版参考图':'上传排版参考图'}</span><input data-carousel-image type="file" accept="image/jpeg,image/png,image/webp" ${disabled}></label>
 ${image?`<img src="${esc(image)}" alt="排版参考图"><p>${esc(name)}</p>`:''}${loading?'<p role="status">正在读取图片…</p>':''}</div>
 ${preview?`<a href="${esc(preview)}" target="_blank" rel="noopener noreferrer"><img class="carousel-preview" src="${esc(preview)}" alt="整套图文宫格预览"></a>`:'<p>先查看整套排版的宫格预览。</p>'}
 <label class="field"><span>想怎么调整？（选填）</span><textarea data-carousel-field="feedback" maxlength="1000" ${disabled} placeholder="例如：标题放大，正文再疏一点，所有页改用蓝色强调。">${esc(feedback)}</textarea></label>
 <div class="actions">${btn(preview?'再生成一张预览':'生成宫格预览','carousel-preview',image?disabled:'disabled',preview?'secondary':'primary')}${preview?btn(finals.some(Boolean)?'生成或补齐成品':'生成成品','carousel-final',disabled,'primary'):''}</div>
 ${finals.some(Boolean)?`<h3>已生成 ${finals.filter(Boolean).length} / ${pages.length} 张</h3>${gallery(finals.flatMap((url,i)=>url?[{url,label:`打开第 ${i+1} 页`}]:[]))}`:''}</section>`:''}`;
}
function visualPromptPage(){
 if(imageDraft.tab==='carousel')return carouselPage();
 const {category,image,name,result,loading}=visualDraft,disabled=busy||loading,creating=imageDraft.tab==='image';
 return `<section class="panel visual-prompt-page">
 ${visualTaskHeader()}
 <h2>选择参考图</h2>
 <div class="visual-prompt-upload">
 ${image?`<img src="${esc(image)}" alt="已选参考图"><p>${esc(name)}</p>`:'<p>选择一张 JPG、PNG 或 WebP，也可以在这一页按 Command+V 或 Ctrl+V 粘贴图片。</p>'}
 <div class="actions">${filePicker(`accept="image/jpeg,image/png,image/webp" data-visual-prompt-image ${disabled?'disabled':''}`,image?'更换图片':'上传图片')}
 ${image?btn('移除图片','remove-visual-prompt-image',loading?'disabled':''):''}</div>
 ${loading?'<p role="status">正在读取图片…</p>':''}</div>
 ${creating?imageGenerationFields(disabled):`<fieldset class="identity-track"><legend>你想反推哪一类设计？</legend>
 <div class="identity-options">${visualCategories.map(([id,label,detail])=>`<label class="identity-option identity-style-option">
 <input type="radio" name="visual-category" value="${id}" ${id===category?'checked':''} ${disabled?'disabled':''}>
 <span><strong>${label}</strong><small>${detail}</small></span></label>`).join('')}</div></fieldset>
 <div class="actions">${btn('✧ 反推风格提示词','generate',`data-task="web_visual_prompt" ${!image||disabled?'disabled':''} ${!image?'title="请先上传一张参考图"':''}`,'primary')}</div>${!image?'<p class="hint">请先上传一张参考图，再反推风格提示词。</p>':''}`}
 </section>
 ${creating?imageGenerationResults():result?`<section class="panel visual-prompt-result" id="visual-prompt-result" tabindex="-1">
 <div class="section-title"><h2>可复用的风格提示词</h2>${btn('复制提示词','copy-visual-prompt')}</div>
 <p>把「【主体或内容】」替换成你想做的东西，再把整段发给你常用的生图 AI。</p>
 <label class="field"><span>风格提示词</span><textarea readonly>${esc(result.prompt)}</textarea></label>
 <details><summary>查看参考图的视觉拆解</summary><p>${esc(result.summary)}</p><dl>${result.observations.map(({aspect,detail})=>`<dt>${esc(aspect)}</dt><dd>${esc(detail)}</dd>`).join('')}</dl></details>
 </section>`:''}`;
}
async function loadVisualPromptImage(file){
 if(!file||busy||page!=='visual-prompt'||!visualTask)return;
 const taskId=visualTask.id,revision=++visualDraft.revision;
 visualDraft.loading=true;
 render();
 try{
  let data=await prepareHomeImage(file,1600);
  if(data.length>1_550_000)data=await prepareHomeImage(file,1080);
  if(data.length>1_550_000)throw new Error('图片过大，请先缩小图片');
  if(visualTask?.id===taskId&&revision===visualDraft.revision){Object.assign(visualDraft,{image:data,name:file.name||'剪贴板图片',result:null});imageDraft.result=null;}
 }catch(e){
  if(visualTask?.id===taskId&&revision===visualDraft.revision)toast(e.message||'无法读取这张图片');
 }finally{
  if(visualTask?.id===taskId&&revision===visualDraft.revision){visualDraft.loading=false;if(page==='visual-prompt')render();queueVisualTaskSave();}
 }
}
function contentSources(s){
 const direction=store.direction(s);
 const selected=selectedIdentityDirections(s);
 const chosenIds=new Set((selected.length?selected:handoffDirections(s)).map(entry=>entry.id));
 const priorTopics=[...(s.directionComparison?.result?.groups||[]).filter(entry=>chosenIds.has(entry.id)).map(entry=>entry.firstPost),...s.topics.map(item=>item.title)];
 return [...new Set([...(s.position.topics||[]),...(s.needs.problems||[]),...selected.flatMap(entry=>[...(entry.selected?[entry.name]:[]),...entry.keywords]),...((direction?.pillars||[]).map(v=>typeof v==='string'?v:v?.name)),...priorTopics,...String(s.contentIdeas||'').split(/\r?\n/)].map(v=>String(v||'').trim()).filter(Boolean))];
}
function showTopicSources(){
 const s=store.get(),sources=contentSources(s);
 modal('选择出题方向',`<form id="topic-source-form"><div class="source-options">${sources.map(source=>`<label class="check"><input type="checkbox" name="source" value="${esc(source)}" ${!(s.excludedNoteSources||[]).includes(source)?'checked':''}>${esc(source)}</label>`).join('')||'<p>可根据账号定位生成，或补充一个方向。</p>'}</div>
 <details><summary>补充方向（选填）</summary><label class="field"><span>每行一个方向</span><textarea name="ideas" maxlength="5000">${esc(s.contentIdeas)}</textarea></label></details>
 <div class="actions"><button type="submit" class="primary">确认方向</button></div></form>`);
}
function creationPage(){
 const s=store.get(),all=s.noteCandidates||[],sources=contentSources(s);
 const batchIds=s.latestTopicBatch;
 const candidates=batchIds&&!s.showOlderTopicCandidates?all.filter(item=>batchIds.includes(item.id)):all;
 const reviewing=topicStep==='candidates';
 return `<section class="panel"><div class="section-title"><h2>${reviewing?'挑选本批选题':'选择出题方向'}</h2>${btn('打开选题库（'+s.topics.length+'）','navigate','data-page="library"')}</div>
 ${reviewing?`<p>每批 5 个。看中就加入选题库，可以用同一方向继续生成下一批。写稿请到选题库，点「开始创作」。</p>
 ${candidates.length?`<div class="topic-candidate-table"><table><thead><tr><th scope="col">候选选题</th><th scope="col">读者关心什么</th><th scope="col">操作</th></tr></thead>
 <tbody>${candidates.map(item=>`<tr><td><strong>${esc(item.title)}</strong>${item.angle?`<small>${esc(item.angle)}</small>`:''}${item.draft?'<small>已有草稿，入库时一并保留</small>':''}</td><td>${esc(item.problem||'—')}</td><td><div class="actions">
 ${btn('加入选题库','save-candidate',`data-id="${esc(item.id)}"`,'primary')}${btn('移除','discard-candidate',`data-id="${esc(item.id)}"`)}</div></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">当前没有待挑选的选题。</p>'}
 ${batchIds&&all.some(item=>!batchIds.includes(item.id))?btn(s.showOlderTopicCandidates?'只看最新一批':'查看之前未处理的选题','toggle-topic-candidates'):''}
 <div class="actions">${btn('更换出题方向','flow-step','data-id="sources"')}${aiButton('full_topics','再生成 5 个选题')}${btn('自己加选题','add-candidate')}</div>`:
 `<p>勾选之前定下的方向、关键词或已有选题。AI 会围绕这些内容找具体的读者问题。</p>
 <p class="hint">${sources.length?`已选 ${sources.filter(item=>!(s.excludedNoteSources||[]).includes(item)).length} 个方向`:'可基于已确认的定位出题'}</p>
 <div class="actions">${btn('选择方向','topic-sources')}${aiButton('full_topics','生成 5 个候选选题')}${all.length?btn('查看已有候选','topic-candidates'):''}</div>`}</section>`;
}
function lockedPage(){
 const s=store.get(),targetPage=typeof page==='number'?page:resumeStep(s);
 const missing=[];
 if(!stepComplete(s,0))missing.push({page:0,name:'定赛道',detail:'生成赛道和搜索词，并至少勾选一个带到下一步。'});
 if(targetPage>=2&&!stepComplete(s,1))missing.push({page:1,name:'写定位与主页简介',detail:'填写或采用一套账号昵称、一句话定位和主页简介。'});
 const first=missing[0]||{page:resumeStep(s),name:steps[resumeStep(s)].title,detail:''};
 const hints={1:'完成定赛道后，就可以进入这一步。',2:'完成后，这一步会帮你做出头像和主页封面。',3:'完成后，这一步会按你的定位批量生成选题。'};
 return `<div class="panel locked-page"><h2>还差 ${missing.length||1} 步才能进入${esc(steps[targetPage]?.title||'这一步')}</h2>
 <ul class="locked-list">${(missing.length?missing:[{...first}]).map(item=>`<li>先完成「${esc(item.name)}」${item.detail?'：'+esc(item.detail):''}</li>`).join('')}</ul>
 <p class="hint">${esc(hints[targetPage]||'先完成前面的步骤，再进入这一步。')} 已有选题和草稿都会保留。</p>
 ${btn('回到'+first.name,'navigate',`data-page="${first.page}"`,'primary')}</div>`;
}
function libraryData(s,content){
 const items=s.topics.map(topic=>({
  id:topic.id,title:topic.title,format:topic.format,hasDraft:topicHasDraft(topic),canVisualize:!!articleBody(topic),published:!!topic.publishedAt
 }));
 return {content,items:content?items.filter(topic=>topic.hasDraft):items,archived:s.archivedTopics||[],busy};
}
const aiTaskStatus={
 full_ideas:'正在整理回答思路',web_directions:'正在从回复里提取方向',web_own_directions:'正在从访谈里找候选方向',
 web_compare_directions:'正在评估已选方向',web_race_pool:'正在整理赛道、搜索词和能力建议',
 web_identity_draft:'正在整理方向，起草三套主页文案',web_visual_prompt:'正在看参考图，提取可复用的设计特征',web_reference_image:'正在按参考图生成图片',web_carousel_plan:'正在按文章内容拆分图文',web_launch_card:'正在生成第一张小红书卡片',web_banner_plan:'正在设计三个主页封面方向',web_banner_board:'正在生成三方案对照图',web_ip_features:'正在提取照片里的辨识特征',web_ip_artwork:'正在生成个人 IP 头像',web_carousel_image:'正在生成图文',
 web_race_examples:'正在联网查找公开案例',full_needs:'正在梳理读者和需求',full_position:'正在起草账号定位',full_homepage:'正在起草主页简介',
 full_topics:'正在生成候选选题',full_creation:'正在写笔记草稿',web_note:'正在写文章'
};
const workspaceTitles={library:'选题库',content:'内容创作',editor:'内容创作','visual-prompt':'视觉输出'};
const workspaceSubtitles={library:'从选题开始创作。写成的草稿会自动进入内容创作。',content:'编辑草稿，记录发布状态，或把内容送去制作图文。',editor:'从选题写出文章，确认后送去制作图文。','visual-prompt':'管理视觉创作任务和生成结果。'};
function pageSteps(s){
 const build=(label,active,items)=>({label,active,items:items.map(([id,label,done,disabled])=>({id,label,done:!!done,disabled:!!disabled}))});
 if(page===0){
  const directions=candidateDirections(s),selected=directionsById(s,s.raceCompareIds||[]);
  const pool=directionsById(s,s.racePoolIds||[]);
  return build('定赛道步骤',['interview','external'].includes(raceView)?'methods':raceView,[
   ['intro','操作指引'],['methods','分析方向',directions.length],['candidates','候选方向',selected.length],
   ['compare','方向评估',s.directionComparison?.result,!selected.length],
   ['pool','确认赛道',s.racePoolOutput?.length,!pool.length]
  ]);
 }
 if(page===1&&stepComplete(s,0))return build('主页文案步骤',identityStep,[
  ['intro','操作指引'],['directions','选方向',identityWriting(s).versions?.length],
  ['write','写主页文案',identityWriting(s).versions?.length],['confirm','确认主页',stepComplete(s,1)]
 ]);
 if(page===2&&stepComplete(s,1)){
  const {avatar,cover}=s.homeImages||{};
  return build('主页设计步骤',visualStep,[['avatar','头像',avatar],['cover','封面',cover],['card','主页名片',s.launchCard?.result,!avatar||!cover]]);
 }
 if(page===3&&stepComplete(s,1))return build('出题步骤',topicStep,[['sources','选方向'],['candidates','挑选题'],['library','选题库',s.topics.length]]);
 if(page==='editor'&&currentTopic())return build('文章创作步骤',editorStep,[
  ['brief','确认选题',currentTopic().draft],['draft','编辑草稿',articleBody(currentTopic()),!currentTopic().draft],
  ['output','确认文章',false,!articleBody(currentTopic())]
 ]);
 if(page==='visual-prompt'&&visualTask&&imageDraft.tab==='carousel')return build('文章转图文步骤',carouselStep,[
  ['article','文章文案',carousel.pages.length],['layout','确认排版',carousel.approved,!carousel.pages.length],
  ['output','生成图片',carousel.finals.some(Boolean),!carousel.approved||carousel.article.trim()!==carousel.plannedArticle]
 ]);
}
function selectPageStep(id){
 const steps=pageSteps(store.get());
 if(!steps?.items.some(step=>step.id===id&&!step.disabled))return;
 if(page===0){showRace(id);return;}
 if(page===1)identityStep=id;
 if(page===2)visualStep=id;
 if(page===3){
  if(id==='library'){navigate('library');return;}
  topicStep=id;
 }
 if(page==='editor')editorStep=id;
 if(page==='visual-prompt')carouselStep=id;
 refreshStage();
}
function render(){
 const s=store.get(),numeric=typeof page==='number',step=numeric?steps[page]:null;
 const locked=numeric&&((page===1&&!stepComplete(s,0))||(page>=2&&!stepComplete(s,1)));
 if(page===1&&!locked&&!identityStep)identityStep=identityHasProgress(s)?'directions':'intro';
 if(page===3&&!topicStep)topicStep=s.noteCandidates?.length?'candidates':'sources';
 if(page==='editor'&&!editorStep)editorStep=currentTopic()?.draft?'draft':'brief';
 const hasFooter=page===1&&!locked&&identityStep==='confirm';
 const canConfirm=!!(s.homepage.name?.trim()&&s.position.sentence?.trim()&&s.homepage.bio?.trim());
 const footer=hasFooter?`<div class="footer-actions">${btn('上一步','navigate','data-page="0"')}${btn('确认定位与简介','next',canConfirm?'':'disabled title="请先填写账号昵称、一句话定位和主页简介"','primary')}</div>${canConfirm?'':'<p class="hint footer-hint">请先填写账号昵称、一句话定位和主页简介。也可以先采用一套生成文案。</p>'}`:'';
 const library=page==='library'||page==='content'?libraryData(s,page==='content'):undefined;
 const visualTasks=page==='visual-prompt'&&!visualTask?visualTaskData():undefined;
 const html=library||visualTasks?undefined:(locked?lockedPage():numeric?[racePage,identityPage,visualPage,creationPage][page]():page==='visual-prompt'?visualPromptPage():editorPage())+footer;
 document.body.dataset.view=numeric?'workflow':page;
 renderWorkbench($('#app'),{
  page,title:step?.title||workspaceTitles[page],subtitle:step?.subtitle||workspaceSubtitles[page],
  planName:store.planInfo(s).name,steps,resume:resumeStep(s),status:workbenchStatus(s),aiOffline:available===false,
  processing:busy?{
   label:batchProgress||aiTaskStatus[activeAI]||'正在整理资料',
   saved:!['web_visual_prompt','web_reference_image','web_carousel_plan','web_carousel_image'].includes(activeAI)
  }:undefined,
  error,hasFooter,html,library,visualTasks,process:locked?undefined:pageSteps(s)
 });
}
function resetPlanViews(){
 raceView='intro';raceIntroForced=false;identityStep='';visualStep='avatar';topicStep='';
}
function navigate(value){if(unsavedState)throw new Error('刚才的修改未保存，请先检查存储空间并重试填写');if(visualTask){persistVisualTask();visualTask=null;}page=/^[0-3]$/.test(String(value))?Number(value):value;error='';editing=page==='editor'?editing:'';location.hash=page==='editor'?'editor/'+encodeURIComponent(editing):typeof page==='number'?'step-'+page:page;render();window.scrollTo({top:0});$('#workspace')?.focus({preventScroll:true});if(page==='visual-prompt')loadVisualTasks();}
function modal(title,html){const el=$('#modal');el.innerHTML=`<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button data-action="close" aria-label="关闭">×</button></div>${html}`;if(!el.open)el.showModal();}
function close(){if(busy)return;$('#modal').close();}
function textDialog(title,action,extra='',placeholder='',initial='',fieldLabel=title){
 modal(title,`<form data-dialog="${action}" ${extra} novalidate><label class="field"><span class="field-title">${esc(fieldLabel)}</span><textarea name="value" maxlength="500" placeholder="${esc(placeholder)}" autofocus>${esc(initial)}</textarea><p class="field-error" hidden>请填写后再保存</p></label><button class="primary" type="submit"${initial.trim()?'':' disabled'}>保存</button></form>`);
 const form=$('#modal [data-dialog]'),area=form?.querySelector('[name=value]'),submit=form?.querySelector('[type=submit]'),err=form?.querySelector('.field-error');
 area?.addEventListener('input',()=>{const ok=!!area.value.trim();if(submit)submit.disabled=!ok;if(err&&ok)err.hidden=true;});
}
function currentTopic(){return store.get().topics.find(t=>t.id===editing);}
function normalizeTopicDraft(draft,topic){
 if(!draft)return null;
 if(typeof draft==='string'){
  const text=draft.trim();
  return {title:topic?.title||'',format:topic?.format||'图文',hook:text,sections:[{heading:'第 1 段',body:'',visual:'',prompt:'',duration:''}],caption:'',materials:[],checks:[]};
 }
 const sections=Array.isArray(draft.sections)?draft.sections.map((sec,i)=>({heading:sec?.heading||('第 '+(i+1)+' 段'),body:sec?.body||'',visual:sec?.visual||'',prompt:sec?.prompt||'',duration:sec?.duration||''})):[{heading:'第 1 段',body:'',visual:'',prompt:'',duration:''}];
 return {...draft,title:draft.title||topic?.title||'',format:draft.format||topic?.format||'图文',hook:draft.hook||'',sections,caption:draft.caption||'',materials:draft.materials||[],checks:draft.checks||[]};
}
function topicHasDraft(t){
 const d=normalizeTopicDraft(t?.draft,t);
 if(!d)return false;
 if(String(d.hook||'').trim()||String(d.caption||'').trim())return true;
 return d.sections.some(sec=>String(sec.body||'').trim()||String(sec.visual||'').trim()||String(sec.prompt||'').trim()||(String(sec.heading||'').trim()&&!/^第\s*\d+\s*段$/.test(String(sec.heading).trim())));
}
function articleParts(topic){
 const draft=normalizeTopicDraft(topic?.draft,topic);
 if(!draft)return [];
 const title=String(topic.title||draft.title||'').trim();
 const sections=draft.sections.filter(part=>String(part.body||'').trim());
 const hook=String(draft.hook||'').trim();
 if(!hook&&!sections.length)return [];
 return [['h3',title],['p',hook],...sections.flatMap(part=>[
  ['h4',/^第\s*\d+\s*段$/.test(part.heading)?'':part.heading],['p',part.body]
 ])].map(([tag,text])=>[tag,String(text).trim()]).filter(([,text])=>text);
}
function articleBody(topic){return articleParts(topic).map(([,text])=>text).join('\n\n');}
function draftFresh(s,t){
 return t.draftContext===JSON.stringify(noteContext(s,t))||store.draftFresh(s,t);
}
function editorPage(){
 const s=store.get(),topic=currentTopic();
 if(!topic)return `<section class="panel"><h2>找不到这个选题</h2>${btn('返回选题库','navigate','data-page="library"')}</section>`;
 const id=esc(topic.id),draft=normalizeTopicDraft(topic.draft,topic),format=topicFormat(topic);
 const back=btn('返回'+(topicHasDraft(topic)?'内容创作':'选题库'),'navigate',`data-page="${topicHasDraft(topic)?'content':'library'}"`);
 if(editorStep==='brief'||!draft){
  return `<section class="panel note-editor"><div class="section-title"><h2>确认选题与素材</h2>${back}</div>
  ${field(`topics.${s.topics.indexOf(topic)}.title`,'选题标题','这篇文章要回答什么？',true)}
  <label class="field"><span class="field-title">内容形式</span><select data-topic-format="${id}" ${busy?'disabled':''}>${formats.map(value=>`<option ${value===format?'selected':''}>${value}</option>`).join('')}</select></label>
  <label class="field"><span class="field-title">补充真实素材（选填）</span><textarea data-topic-materials="${id}" maxlength="5000" placeholder="可以贴上笔记、一次真实尝试，或想讲清的几个要点。" ${busy?'disabled':''}>${esc(topic.actualMaterials)}</textarea></label>
  ${topic.materials?`<p class="hint">可准备的素材：${esc(topic.materials)}</p>`:''}
  <div class="actions">${aiButton('web_note',draft?'重新生成草稿':'生成这篇草稿')}${btn(draft?'继续编辑草稿':'手动开始写草稿',draft?'flow-step':'manual-draft',draft?'data-id="draft"':'')}</div>
  ${draft?'<p class="hint">重新生成后，可以恢复上一版。</p>':''}</section>`;
 }
 if(editorStep==='output'){
  return `<section class="panel note-editor"><div class="section-title"><h2>确认文章</h2>${back}</div>
  <article class="note-article-preview">${articleParts(topic).map(([tag,text])=>`<${tag}>${esc(text)}</${tag}>`).join('')}</article>
  <div class="actions">${btn('返回编辑','flow-step','data-id="draft"')}${btn('复制文章','copy-article')}${btn('下载文稿','download-draft')}</div>
  <div class="article-next">${btn('制作图文卡片','topic-to-visual',`data-id="${id}"`,'primary')}</div></section>
  <section class="panel"><details><summary>发布前检查</summary>
  ${checks(topic).map((item,i)=>`<label class="check"><input type="checkbox" data-check="${i}" ${(topic.checked||[]).includes(i)?'checked':''} ${busy?'disabled':''}><span>${esc(item)}</span></label>`).join('')}
  ${btn(topic.status==='ready'&&draftFresh(s,topic)?'已完成检查':'标记检查完成','ready','','primary')}</details></section>`;
 }
 return `<section class="panel note-editor"><div class="section-title"><h2>编辑文章草稿</h2>${back}</div>
 ${topic.draftContext&&!draftFresh(s,topic)?'<p class="notice">选题或素材有变化，请核对上次生成的内容。</p>':''}
 <label class="field"><span class="field-title">开场</span><textarea data-draft-path="hook" ${busy?'disabled':''}>${esc(draft.hook)}</textarea></label>
 ${draft.sections.map((part,index)=>`<section class="editor-section"><h3>第 ${index+1} 段</h3>
 ${[['heading','小标题'],['body','正文'],...(format==='图文'?
 [...(part.visual?[['visual','已有画面建议']]:[]),...(part.prompt?[['prompt','已有图片提示词']]:[])]:
 [['visual','画面与动作'],['duration','建议时长']])].map(([key,label])=>`<label class="field compact"><span class="field-title">${label}</span>
 ${key==='heading'?`<input data-draft-path="sections.${index}.${key}" maxlength="200" value="${esc(part[key])}" ${busy?'disabled':''}>`:`<textarea data-draft-path="sections.${index}.${key}" maxlength="5000" ${busy?'disabled':''}>${esc(part[key])}</textarea>`}</label>`).join('')}</section>`).join('')}
 <label class="field"><span class="field-title">发布配文（选填）</span><textarea data-draft-path="caption" ${busy?'disabled':''}>${esc(draft.caption)}</textarea></label>
 <div class="actions">${btn('添加一个段落','manual-draft')}${topic.previousDraft?btn('恢复上一版草稿','restore-draft'):''}${btn('预览文章','flow-step',`data-id="output" data-preview-article ${articleBody(topic)?'':'disabled'}`,'primary')}</div></section>`;
}
function checks(t){return [...new Set(['内容中的经历、身份和结果都是真实的','已补齐或删去所有“待补充”占位内容','使用的图片、截图和素材已核对',...(normalizeTopicDraft(t.draft,t)?.checks||[])])];}
function draftText(t){const d=normalizeTopicDraft(t.draft,t);return articleBody(t)+(d?.caption?'\n\n发布配文\n\n'+d.caption:'')+'\n';}
function topicFormat(topic){
 return [topic?.format,topic?.draft?.format].find(value=>formats.includes(value))||'图文';
}
function noteContext(s,topic){
 const direction=store.direction(s);
 return {
  position:s.position.sentence||'',audiences:s.position.audiences||[],readers:s.needs.readers||[],
  direction:direction?.name||'',bio:s.homepage.bio||'',
  topic:{title:topic.title.trim(),format:topicFormat(topic),materials:topic.actualMaterials||'',suggestedMaterials:topic.materials||'',angle:topic.angle||'',problem:topic.problem||''}
 };
}
function download(name,text,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
async function clipboard(text){try{await navigator.clipboard.writeText(text);toast('已复制');}catch{modal('复制内容',`<p class="hint">请选择下面的文字后复制。</p><textarea style="width:100%;min-height:220px">${esc(text)}</textarea>`);}}
function workbenchContext(s,task,topic){
 if(task==='full_direction')return store.context({...s,exploreIds:selectedDirections(s).map(d=>d.id)},task);
 const input=store.context(s,task,topic);
 if(['full_position','full_homepage'].includes(task)){
  const benchmarkAccounts=(s.benchmarkAccounts||[]).filter(account=>!account.referenceOnly).map(({name,position,bio,takeaway,demo})=>({name,position,bio,takeaway,...(demo?{demo:true}:{})})).filter(item=>[item.name,item.position,item.bio,item.takeaway].some(value=>value?.trim()));
  if(benchmarkAccounts.length)input.benchmarkAccounts=benchmarkAccounts;
 }
 return input;
}
function prepareAI(task){
 const s=store.get();
 if(task==='web_banner_plan'||task==='web_banner_board'){
  const image=safeImage(s.homeImages?.avatar),fields=bannerFields(s);
  if(!image)throw new Error('请先确认或上传头像');
  if(task==='web_banner_board'){
   if(s.homeCoverDesign?.directionKey!==JSON.stringify(fields))throw new Error('请根据当前资料重新生成三个方向');
   return {image,...fields,directions:s.homeCoverDesign.directions};
  }
  return {image,...fields};
 }
 if(task==='web_ip_features'){
  const image=safeImage(profileIp(s).source);
  if(!image)throw new Error('请先上传参考照片');
  return {image};
 }
 if(task==='web_launch_card'){
  const avatar=safeImage(s.homeImages?.avatar),cover=safeImage(s.homeImages?.cover);
  if(!avatar||!cover)throw new Error('请先上传头像和主页封面');
  if(avatar.length+cover.length>1_550_000)throw new Error('头像和封面合计太大，请缩小后重新上传');
  const fields=launchCardFields(s);
  const card=Object.fromEntries(['name','title','body','account','stats'].map(key=>[key,fields[key].trim()]));
  if(['name','title','body'].some(key=>!card[key]||card[key].length>300))throw new Error('请确认卡片昵称、标题和正文，单项最多 300 字');
  return {avatar,cover,card,prompt:launchCardPrompt(fields)};
 }
 if(task==='web_carousel_plan'){
  const article=carousel.article.trim();
  if(!article)throw new Error('请先粘贴文章文案');
  return {article};
 }
 if(task==='web_reference_image'){
  if(!visualDraft.image||visualDraft.loading)throw new Error('请先选择一张参考图');
  const {mode,preset,ratio,count,content}=imageDraft;
  if(mode==='layout'&&!content.trim())throw new Error('请填写要排版的内容');
  return {image:visualDraft.image,mode,preset,ratio,count,content};
 }
 if(task==='web_visual_prompt'){
  if(!visualDraft.image||visualDraft.loading)throw new Error('请先选择一张参考图');
  return {image:visualDraft.image,category:visualDraft.category};
 }
 if(task==='web_identity_draft'){
  const input=identityMaterials(s);
  if(!input.directions.length)throw new Error('先勾选想做的赛道或关键词');
  const legacyAnswers=(identityWriting(s).questions||[]).filter(item=>item.answer?.trim()).map(({question,answer})=>({question,answer:answer.trim()}));
  const interview=interviewTranscript(s).filter(item=>typeof item?.answer==='string'&&item.answer.trim()).slice(-12).map(({question,answer})=>({question:String(question||'').slice(0,160),answer:answer.slice(0,350)}));
  return {...input,legacyAnswers,interview};
 }
 if(task==='web_directions'){
  const externalReply=String(s.externalDirectionReply||'').trim();
  if(!externalReply)throw new Error('先粘贴你常用 AI 给出的回复');
  return {externalReply};
 }
 if(task==='web_own_directions'){
  const interview=interviewTranscript(s),ideas=String(s.ownDirectionIdeas||'').trim();
  if(!interview.length&&!ideas)throw new Error('先写下一点自己的经历、兴趣或想法，再让 AI 整理');
  return {interview,ideas,profile:s.profile};
 }
 if(task==='web_compare_directions'){
  const input=compareInput(s);
  if(!input.directions.length)throw new Error('先勾选想评估的方向');
  return input;
 }
 if(task==='web_race_pool'){
  const directions=directionsById(s,s.racePoolIds||[]).map(direction=>{
   const row=s.directionComparison?.result.groups.find(item=>item.id===direction.id);
   return {...candidateInput(direction),personalIdeas:s.raceDirectionNotes?.[direction.id]||{},assessment:row?{fit:row.fit,risk:row.risk,nextTest:row.nextTest}:undefined};
  });
  if(!directions.length)throw new Error('请先把方向加入候选池');
  return {directions,profile:s.profile,interview:interviewTranscript(s)};
 }
 if(['full_needs','full_position','full_homepage'].includes(task)&&!store.direction(s))throw new Error('请先确定赛道');
 if(task==='full_topics'){
  if(!store.isComplete(s,4))throw new Error('请先确认定位与简介');
  const candidates=s.noteCandidates||[];
  if(candidates.length>45)throw new Error('请先处理一些候选选题');
  const sources=contentSources(s);
  const selectedContent=sources.filter(item=>!(s.excludedNoteSources||[]).includes(item));
  if(sources.length&&!selectedContent.length)throw new Error('请至少勾选一项内容');
  return {...store.context(s,task),selectedContent,excludeTitles:[...s.topics,...candidates,...(s.archivedTopics||[])].map(t=>t.title)};
 }
 if(task==='web_note'){
  const topic=currentTopic();
  if(!topic?.title.trim())throw new Error('请先填写选题标题');
  return noteContext(s,topic);
 }
 return workbenchContext(s,task,['full_creation','web_note'].includes(task)?currentTopic():undefined);
}
async function requestGeneration(task,input,signal){
 const response=await fetch('/api/qihao/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({task,input}),signal});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.result)throw new Error(available===false||data?.available===false?'AI 服务还没接通。可以先手动填写，稍后再生成。':(data?.error||'AI 没有返回完整内容，请重试'));
 return data.result;
}
async function generate(task,custom){
 if(busy)return;
 try{
  const input=custom||prepareAI(task);
  if(['web_ip_features','web_ip_artwork','web_banner_plan','web_banner_board'].includes(task)&&!ipConsent){
   generate.pending={task,custom};
   modal('制作个人 IP',`<p>这一步会把参考图片和对应的设计要求发送给阿里云百炼。</p><div class="actions">${btn('同意并继续','ip-consent','','primary')}${btn('稍后再说','close')}</div>`);
   return;
  }
  if(task==='web_launch_card'&&!launchCardConsent){
   modal('生成第一张小红书卡片',`<p>头像、主页封面和已确认的文案会发送给阿里云百炼，生成一张卡片。</p><div class="actions">${btn('同意并生成','launch-card-consent','','primary')}${btn('稍后再说','close')}</div>`);
   return;
  }
  if(task==='web_reference_image'&&!imageConsent){
   modal('使用参考图生成图片',`<p>参考图和填写的内容会发送给阿里云百炼。本次请求生成 ${input.count} 张图片。</p><div class="actions">${btn('同意并生成','image-consent','','primary')}${btn('稍后再说','close')}</div>`);
   return;
  }
  if(task==='web_visual_prompt'&&!visualConsent){
   modal('使用 AI 分析参考图',`<p>点击开始分析后，这张图片会发送给阿里云百炼，用于生成风格提示词。</p><div class="actions">${btn('同意并分析','visual-consent','','primary')}${btn('稍后再说','close')}</div>`);
   return;
  }
  if(!['web_visual_prompt','web_reference_image','web_launch_card','web_ip_features','web_ip_artwork','web_banner_plan','web_banner_board'].includes(task)&&!consent){modal('使用 AI 整理你的资料',`<div class="ai-consent-card"><div class="ai-consent-mark" aria-hidden="true">✧</div><div><strong>${esc((aiTaskStatus[task]||'整理你的资料').replace(/^正在/,''))}</strong>${task==='web_race_examples'?'<p>这次联网搜索会把赛道名和搜索词发送给 AI 服务。</p>':'<p>这次需要用到的填写内容会发送给工作台接入的 AI 服务，用于生成这一步的建议。</p><p>你可以用概括描述代替不想分享的细节。</p>'}</div></div><div class="actions ai-consent-actions">${btn('同意并生成','consent',`data-task="${task}"`,'primary')}${btn('稍后再说','close')}</div>`);generate.pending={task,custom};return;}
  if($('#modal').open)$('#modal').close();
  const token=store.planToken(),context=['web_visual_prompt','web_reference_image','web_carousel_plan','web_launch_card','web_ip_features','web_ip_artwork','web_banner_plan','web_banner_board'].includes(task)?'':JSON.stringify(input),topicId=editing;
  if(task==='web_ip_artwork')aiTaskStatus.web_ip_artwork=input.kind==='grid'?'正在生成九宫格风格头像':input.kind==='cover'?'正在绘制主页封面':'正在按所选风格生成最终头像';
  busy=true;activeAI=task;error='';render();generate.controller=new AbortController();$('.ai-processing [data-action=cancel]')?.focus();
  if(task==='web_reference_image'){
   const signal=generate.controller.signal;
   const output={count:input.count,ratio:input.ratio,images:[]};
   imageDraft.result=output;
   let failure='';
   try{
    for(let requested=0;requested<input.count;requested+=6){
     const end=Math.min(input.count,requested+6);
     $('.ai-loading-copy strong').textContent=`正在生成第 ${requested+1}–${end} 张图片`;
     const batch=await requestGeneration(task,{...input,count:end-requested},signal);
     output.images=[...new Set([...output.images,...batch.images])];
    }
   }catch(e){failure=signal.aborted?'已取消生成。已返回的图片会保留。':e.message;}
   if(!output.images.length)imageDraft.result=null;
   else saveVisualRecord({type:'reference',title:visualDraft.name||'参考图',images:output.images,reference:input.image});
   await persistVisualTask();
   busy=false;error=failure;render();
   $('#reference-image-results')?.focus();
   return;
  }
  const timeout=setTimeout(()=>generate.controller?.abort(),120000);
  let result;
  try{result=await requestGeneration(task,input,generate.controller.signal);}finally{clearTimeout(timeout);}
  if(store.planToken()!==token)throw new Error('计划已变化，本次结果没有覆盖当前内容。');
  if(task==='web_banner_plan'||task==='web_banner_board'){
   busy=false;
   if(update(s=>{
    const {image,directions,...fields}=input;
    const directionKey=JSON.stringify(fields);
    if(s.homeImages?.avatar!==image||directionKey!==JSON.stringify(bannerFields(s)))throw new Error('头像或封面资料已变更，请重试');
    const changes=task==='web_banner_plan'?{directions:result.directions,directionKey,board:''}:{board:result.images[0]};
    s.homeCoverDesign={...s.homeCoverDesign,...changes};
   },true)){
    $(task==='web_banner_plan'?'#banner-directions':'#banner-board')?.focus();
    if(task==='web_banner_board')saveVisualRecord({type:'banner',title:input.name||'主页封面',images:result.images});
   }
   return;
  }
  if(task==='web_ip_features'||task==='web_ip_artwork'){
   if(task==='web_ip_artwork'&&!safeCaseUrl(result.images?.[0]))throw new Error('没有收到可显示的头像图片，请重试生成。');
   busy=false;
   const saved=update(s=>{
    const changes=task==='web_ip_features'?{features:result.features}:input.kind==='grid'?{grid:{url:result.images[0]}}:{[input.kind]:{url:result.images[0],style:input.style,styleDNA:result.styleDNA||'',finalPrompt:result.finalPrompt||'',extra:input.extra||''}};
    s.profileIp={...s.profileIp,...changes};
   },true);
   if(!saved)render();
   return;
  }
  if(task==='web_launch_card'){
   saveVisualRecord({type:'launch',title:input.card.title,images:result.images});
   busy=false;
   update(state=>{state.launchCard={...state.launchCard,result:result.images[0]};},true);
   $('#launch-card-result')?.focus();
   return;
  }
  if(task==='web_carousel_plan'){
   carousel.pages=result.pages;carousel.plannedArticle=input.article;resetCarouselOutput();await persistVisualTask();busy=false;carouselStep='layout';refreshStage();$('#carousel-plan')?.focus({preventScroll:true});
   return;
  }
  if(task==='web_visual_prompt'){
   visualDraft.result=result;
   saveVisualRecord({type:'prompt',title:visualDraft.name||'参考图',reference:input.image,prompt:result.prompt});
   await persistVisualTask();
   busy=false;
   render();
   $('#visual-prompt-result')?.scrollIntoView({block:'nearest'});
   $('#visual-prompt-result')?.focus({preventScroll:true});
   return;
  }
  if(task==='full_ideas'){
   busy=false;
   if(page===0&&raceView==='interview'){
    interviewHelp={token,question:input.question,blocks:result.blocks};
    render();
    $('#race-interview-help')?.scrollIntoView({block:'nearest'});
   }else{
    render();
    modal('这一项怎么填',`<div class="report-content">${reportBody(result.blocks)}</div>`);
   }
   return;
  }
  const ok=update(s=>{
   if(['full_creation','web_note'].includes(task)){const t=s.topics.find(t=>t.id===topicId);if(!t)throw new Error('选题已变化');if(t.draft)t.previousDraft=copy(t.draft);t.draft=result;t.format=result.format;t.writingOnly=task==='web_note';t.draftContext=context;t.status='draft';t.checked=[];}
   else if(task==='full_topics'){
    const candidates=s.noteCandidates||[];
    const titles=new Set([...s.topics,...candidates,...(s.archivedTopics||[])].map(t=>t.title.trim()));
    const batch=[];
    for(const item of result.titles){
     const title=item.title.trim();
     if(!title||titles.has(title))throw new Error('AI 返回了重复选题，请重试。');
     titles.add(title);
     const id=store.uid();batch.push(id);candidates.push({...item,title,id});
    }
    s.noteCandidates=candidates;s.latestTopicBatch=batch;s.showOlderTopicCandidates=false;
   }
   else if(task==='web_identity_draft'){
    saveIdentityWriting(s,{versions:result.versions,adopted:null,materials:JSON.stringify(identityMaterials(s))});
   }
   else if(task==='web_compare_directions'){
    s.directionComparison={result,context};
   }
   else if(task==='web_race_examples'){
    if(candidateDirections(s).some(item=>item.id===input.id))s.raceCaseResults={...(s.raceCaseResults||{}),[input.id]:{result}};
   }
   else if(task==='web_race_pool'){
    s.racePoolOutput=result.groups;
    const selected=result.groups.find(item=>item.id===store.direction(s)?.candidateId)||result.groups[0];
    if(store.direction(s)?.candidateId&&store.direction(s).candidateId!==selected.id)activateIdentity(s,selected);else racePrimary(s,selected);
   }
   else if(['web_directions','web_own_directions'].includes(task)){
    const fromExternal=task==='web_directions';
    s[fromExternal?'externalDirectionSummary':'ownDirectionSummary']=result.summary;
    const idsByName=new Map(candidateDirections(s).map(d=>[d.name.trim(),d.id]));
    const resultIds=[];
    for(const item of result.directions){
     const id=idsByName.get(item.name)||store.uid();
     if(!idsByName.has(item.name)){
      idsByName.set(item.name,id);
      s.directions.push({...item,id,scores:{},source:fromExternal?'external-ai':'own-ai'});
     }
     resultIds.push(id);
    }
    if(fromExternal)s.externalDirectionResultIds=resultIds;
   }
   else s.reports[task]={result,context,createdAt:Date.now()};
  });
  busy=false;
  if(ok&&task==='full_topics')topicStep='candidates';
  if(ok&&task==='web_note'){editorStep='draft';refreshStage();toast('文章草稿已保存');return;}
  if(ok&&task==='web_own_directions'&&result.directions.length){showRace('candidates');return;}
  if(ok&&task==='web_compare_directions'){showRace('compare');return;}
  render();
  if(ok&&task==='web_directions'){
   const resultPanel=$('#external-extraction-result');
   resultPanel?.scrollIntoView({block:'nearest'});
   resultPanel?.focus({preventScroll:true});
  }
  if(ok&&task==='web_identity_draft'){
   const section=$('#identity-versions');
   section?.scrollIntoView({block:'nearest'});
   section?.focus({preventScroll:true});
  }
  if(ok&&task==='full_topics'){window.scrollTo({top:0});toast('已生成 5 个候选选题');}
 }catch(e){busy=false;error=e.name==='AbortError'?'生成已取消或超时。填写与已有草稿已保留。':e.message;if(error)toast(error);render();}finally{generate.controller=null;batchProgress='';activeAI='';}
}
function resetCarouselOutput(){
 Object.assign(carousel,{approved:false,preview:'',finals:[],finalKey:''});
}
function checkCarouselPlan(){
 if(carousel.article.trim()!==carousel.plannedArticle)throw new Error('文章有改动，请重新拆分文案');
 if(carousel.loading)throw new Error('请等参考图读取完成');
 if(!carousel.pages.length||carousel.pages.some(part=>['title','body','layout'].some(key=>!part[key]?.trim())))throw new Error('请补齐各页标题、正文和版式');
}
async function generateCarouselImages(kind){
 checkCarouselPlan();
 const {style,image,pages,feedback,preview}=carousel;
 if(!carousel.approved)throw new Error('请先确认逐页文案与排版');
 if(!image)throw new Error('请先上传排版参考图');
 if(kind==='page'&&!preview)throw new Error('请先生成一张宫格预览');
 if(!carouselImageConsent){
  modal('使用 AI 生成图文',`<p>确认的文案、调整要求和自定义参考图会发送给阿里云百炼。${kind==='preview'?'本次生成 1 张宫格预览。':'本次按页生成成品。'}</p><div class="actions">${btn('同意并生成','carousel-consent',`data-id="${kind}"`,'primary')}${btn('稍后再说','close')}</div>`);
  return;
 }
 const controller=new AbortController();
 generate.controller=controller;
 const input={style,image:style==='custom'?image:'',pages,feedback,kind};
 busy=true;activeAI='web_carousel_image';error='';render();
 $('.ai-processing [data-action=cancel]')?.focus();
 try{
  if(kind==='preview'){
   const result=await requestGeneration('web_carousel_image',input,controller.signal);
   carousel.preview=result.images[0];carousel.approved=true;
   saveVisualRecord({type:'preview',title:pages[0].title,images:[carousel.preview],reference:input.image});
  }else{
   const key=JSON.stringify([style,feedback,pages,preview]);
   if(carousel.finalKey!==key||carousel.finals.filter(Boolean).length===pages.length)carousel.finals=[];
   carousel.finalKey=key;
   const images=[],indices=[];
   try{
    for(let page=0;page<pages.length;page++){
     if(carousel.finals[page])continue;
     $('.ai-loading-copy strong').textContent=`正在生成第 ${page+1} / ${pages.length} 页`;
     const result=await requestGeneration('web_carousel_image',{...input,page,preview},controller.signal);
     carousel.finals[page]=result.images[0];images.push(result.images[0]);indices.push(page);
    }
   }finally{if(images.length)saveVisualRecord({type:'final',title:pages[0].title,images,indices,reference:input.image});}
  }
 }catch(e){error=controller.signal.aborted?'已取消生成，已返回的结果会保留。':e.message;}
 finally{await persistVisualTask();busy=false;activeAI='';generate.controller=null;render();($('#carousel-output')||$('#carousel-plan'))?.focus();}
}
async function action(name,el){const s=store.get(),id=el?.dataset.id;
 if(busy&&!chromeActions.includes(name))return;
 if(unsavedState&&name!=='close')throw new Error('刚才的修改未保存，请先检查存储空间并重试填写');
 switch(name){
 case 'navigate':navigate(el.dataset.page);break;
 case 'flow-step':selectPageStep(id);break;
 case 'start-race':showRace('methods');break;
 case 'identity-start':showIdentity('directions');break;
 case 'identity-intro':modal('这一步怎么做',identityGuideBody());break;
 case 'race-view':
  if(['intro','methods','interview','external','candidates','compare','pool'].includes(el.dataset.view))showRace(el.dataset.view);
  break;
 case 'edit-interview-answer':{
  const target=Number(el.dataset.index),current=interviewIndex(s);
  if(!Number.isInteger(target)||target<0||target>=current)break;
  interviewHelp=null;
  if(update(state=>{
   state.raceInterviewReturnIndex=Math.max(state.raceInterviewReturnIndex??current,current);
   state.raceInterviewIndex=target;
  },true))$('#race-interview-question')?.focus();
  break;
 }
 case 'return-interview':{
  const target=s.raceInterviewReturnIndex;
  if(!Number.isInteger(target)||target<=interviewIndex(s)||target>=interviewQuestions.length)break;
  interviewHelp=null;
  if(update(state=>{state.raceInterviewIndex=target;delete state.raceInterviewReturnIndex;},true))$('#race-interview-question')?.focus();
  break;
 }
 case 'interview-step':{
  const target=interviewIndex(s)+Number(el.dataset.delta);
  if(target<0||target>=interviewQuestions.length)break;
  if(target>interviewIndex(s)&&!interviewAnswer(s,interviewQuestions[interviewIndex(s)]))throw new Error('请先填写这一题的答案');
  if(update(state=>{state.raceInterviewIndex=target;if(target===state.raceInterviewReturnIndex)delete state.raceInterviewReturnIndex;},true))$('#race-interview-question')?.focus();
  break;
 }
 case 'interview-topic':{
  const topic=el.dataset.value;
  if(!interviewTopics.includes(topic))break;
  if(update(state=>{
   const topics=state.raceInterviewTopics||[];
   state.raceInterviewTopics=topics.includes(topic)?topics.filter(value=>value!==topic):[...topics,topic];
   delete state.ownDirectionSummary;
  },true))[...document.querySelectorAll('[data-action="interview-topic"]')].find(item=>item.dataset.value===topic)?.focus({preventScroll:true});
  break;
 }
 case 'interview-help':{
  const index=interviewIndex(s),item=interviewQuestions[index],question=item.question;
  if(interviewHelp?.token===store.planToken()&&interviewHelp.question===question){interviewHelp=null;render();break;}
  await generate('full_ideas',{question,current:interviewAnswer(s,item),profile:s.profile,context:{interview:interviewTranscript(s,index),hint:item.hint}});
  break;
 }
 case 'copy-direction-prompt':await clipboard(externalDirectionPrompt);break;
 case 'next':
  if(page===0&&!confirmedRace(s))throw new Error('请先为候选池生成赛道和搜索词');
  if(page===0&&s.racePoolOutput?.length){
   const selected=handoffDirections(s);
   if(!selected.length)throw new Error('至少勾选一个要带去写定位的赛道');
   if(!selected.some(entry=>entry.id===store.direction(s)?.candidateId)&&!update(state=>activateIdentity(state,selected[0])))break;
  }
  if(page===1&&(!s.homepage.name.trim()||!s.position.sentence.trim()||!s.homepage.bio.trim()))throw new Error('请采用一套文案，或填写账号昵称、定位和简介');
  if(page<2&&!update(state=>{
   for(const stage of page===0?[0,1]:[2,3,4])confirmStage(state,stage);
  }))break;
  navigate(page+1);break;
 case 'visual-stage':selectPageStep(id);break;
 case 'remove-image':
  if(['avatar','cover'].includes(id))update(state=>{delete state.homeImages[id];},true);
  break;
 case 'topic-sources':showTopicSources();break;
 case 'topic-candidates':selectPageStep('candidates');break;
 case 'toggle-topic-candidates':update(s=>{s.showOlderTopicCandidates=!s.showOlderTopicCandidates;},true);break;
 case 'refresh-sources':render();toast('可选内容已按当前方向更新');break;
 case 'add-candidate':
  if((s.noteCandidates||[]).length>=50)throw new Error('请先处理一些候选选题');
  textDialog('添加候选选题','candidate','','一次只写一个读者会问的问题','','选题标题');
  break;
 case 'discard-candidate':update(state=>{state.noteCandidates=state.noteCandidates.filter(t=>t.id!==id);},true);break;
 case 'save-candidate':
  if(update(state=>{
   if(state.topics.length>=store.TOPIC_LIMIT)throw new Error('笔记库已满，请先整理');
   const candidate=state.noteCandidates.find(t=>t.id===id);
   if(!candidate)throw new Error('这个候选选题已处理');
   const {selected,generationError,...topic}=candidate;
   state.topics.push({...topic,format:topicFormat(topic),status:topic.draft?'draft':'idea',createdAt:Date.now(),checked:[],writingOnly:true});
   state.noteCandidates=state.noteCandidates.filter(t=>t.id!==id);
  },true))toast('已加入选题库');
  break;
 case 'toggle':update(s=>{const values=getPath(s,el.dataset.path);setPath(s,el.dataset.path,values.includes(el.dataset.value)?values.filter(x=>x!==el.dataset.value):[...values,el.dataset.value]);},true);break;
 case 'choose':update(s=>setPath(s,el.dataset.path,el.dataset.value),true);break;
 case 'add-choice':textDialog(el.dataset.title,'choice',`data-path="${esc(el.dataset.path)}"`);break;
 case 'add-direction':textDialog('添加一个想尝试的方向','direction','','例如：记录第一次学做面包的过程');break;
 case 'delete-direction':{
  if(!candidateDirections(s).some(d=>d.id===id))break;
  if(update(state=>{
   const previous=store.direction(state);
   const removedPrimary=previous?.id===id||previous?.candidateId===id;
   const completed=Array.from({length:5},(_,stage)=>store.isComplete(state,stage));
   state.directions=state.directions.filter(d=>d.id!==id&&(!removedPrimary||d.id!==previous.id));
   for(const key of ['raceCompareIds','selectedDirectionIds','racePoolIds','raceHandoffIds','externalDirectionResultIds','exploreIds']){
    if(state[key])state[key]=state[key].filter(value=>value!==id);
   }
   if(state.raceDirectionNotes)delete state.raceDirectionNotes[id];
   if(state.raceCaseResults)delete state.raceCaseResults[id];
   if(state.racePositionDrafts)delete state.racePositionDrafts[id];
   if(state.racePoolOutput)state.racePoolOutput=state.racePoolOutput.filter(entry=>entry.id!==id);
   if(state.searchKeywords)state.searchKeywords=state.searchKeywords.filter(entry=>entry.id!==id&&(!removedPrimary||entry.id!==previous.id));
   if(state.secondaryDirectionId===id)state.secondaryDirectionId='';
   if(removedPrimary){
    const replacement=state.racePoolOutput?.[0];
    if(replacement)racePrimary(state,replacement);
    else{state.directionId='';delete state.confirmed[1];}
   }else{
    completed.forEach((done,stage)=>{if(done)confirmStage(state,stage);});
   }
  },true))toast('已删除这个方向');
  break;
 }
 case 'confirm-race-pool':{
  const shortlist=directionsById(s,s.raceCompareIds||[]);
  if(s.directionComparison?.context!==JSON.stringify(compareInput(s)))throw new Error('请先更新方向评估报告');
  const ids=selectedDirections(s).filter(d=>shortlist.some(item=>item.id===d.id)).map(d=>d.id);
  if(!ids.length)throw new Error('请选出 1 至 3 个方向');
  if(update(state=>{
   if(JSON.stringify(ids)!==JSON.stringify(state.racePoolIds)){
    delete state.racePoolOutput;delete state.raceHandoffIds;
    delete state.confirmed[1];
   }
   state.racePoolIds=ids;
  }))showRace('pool');
  break;
 }
 case 'search-race-cases':{
  const entry=(raceView==='pool'?s.racePoolOutput||[]:candidateDirections(s)).find(item=>item.id===id);
  if(entry)await generate('web_race_examples',{id,name:entry.name,keywords:entry.keywords||[]});
  break;
 }
 case 'identity-handbook':showIdentityHandbook();break;
 case 'identity-nickname-guide':showNicknameGuide();break;
 case 'adopt-identity':{
  const index=Number(el.dataset.index),item=identityWriting(s).versions?.[index];
  if(item&&update(state=>{
   state.homepage.name=item.name.trim();
   state.homepage.bio=item.bioLines.map(line=>line.trim()).join('\n');
   state.position.sentence=item.position.trim();
   saveIdentityWriting(state,{adopted:index});
  })){showIdentity('confirm');}
  break;
 }
 case 'copy-search-keyword':await clipboard(el.dataset.value);break;
 case 'toggle-benchmark-search':
  benchmarkSearchOpen=!benchmarkSearchOpen;
  render();
  if(benchmarkSearchOpen){
   $('.benchmark-search')?.scrollIntoView({block:'nearest'});
   if(benchmarkAvailable!==true)await checkBenchmarkService();
  }
  break;
 case 'benchmark-mode':
  if(['articles','users'].includes(el.dataset.value)){benchmarkMode=el.dataset.value;render();}
  break;
 case 'benchmark-library-mode':
  if(['articles','users'].includes(el.dataset.value)){benchmarkLibraryMode=el.dataset.value;render();}
  break;
 case 'benchmark-keyword':{
  const state=benchmarkSearchState(),form=$('#benchmark-search-form');
  if(!form)break;
  form.elements.keyword.value=state.draft.keyword=el.dataset.value;
  for(const chip of document.querySelectorAll('[data-action=benchmark-keyword]')){
   const selected=chip.dataset.value===state.draft.keyword;
   chip.classList.toggle('selected',selected);
   chip.setAttribute('aria-pressed',String(selected));
  }
  break;
 }
 case 'benchmark-more':await runBenchmark('正在加载下一页',state=>searchBenchmarks(state,true));break;
 case 'benchmark-profile':{
  const profile=benchmarkSearchAuthors(benchmarkSearchState()).find(item=>item.id===id);
  if(profile)modal(profile.name||'作者主页',`<div class="benchmark-preview">${benchmarkDemoTag(profile)}${profile.bio?`<p class="benchmark-note-body">${esc(profile.bio)}</p>`:'<p class="hint">搜索结果暂未提供主页简介。</p>'}
   <div class="actions">${benchmarkAction('userPlus','收藏用户',{action:'benchmark-save-user',attrs:`data-id="${esc(id)}"`})}</div></div>`);
  break;
 }
 case 'benchmark-detail':{
  const note=benchmarkSearchState().notes.find(item=>item.id===id);
  if(note)modal(note.content?'笔记正文':'笔记预览',benchmarkNote(note));
  break;
 }
 case 'benchmark-save-user':showBenchmarkUserSave(s,id);break;
 case 'benchmark-save':saveBenchmark(benchmarkSearchState(),id,el.dataset.note);break;
 case 'benchmark-library-remove-note':
  if(update(state=>{
   const target=el.dataset.track?state.racePositionDrafts?.[el.dataset.track]:state;
   const account=(target?.benchmarkAccounts||[]).find(item=>item.id===id);
   if(account){
    account.notes=(account.notes||[]).filter(note=>note.id!==el.dataset.note);
    if(account.referenceOnly&&!account.notes.length)target.benchmarkAccounts=target.benchmarkAccounts.filter(item=>item.id!==id);
   }
  },true))toast('已移出这篇对标文章');
  break;
 case 'benchmark-library-remove':
  if(update(state=>{
   const target=el.dataset.track?state.racePositionDrafts?.[el.dataset.track]:state;
   if(target)target.benchmarkAccounts=removeBenchmarkUser(target.benchmarkAccounts,id);
  },true))toast('已移出对标库');
  break;
 case 'add-benchmark':editBenchmarkUser();break;
 case 'edit-benchmark':{
  const record=benchmarkLibraryRecords(s).find(item=>item.account.id===id&&item.track===(el.dataset.track||''));
  if(record)editBenchmarkUser(record.account,record.track);
  break;
 }
 case 'new-visual-task':
  modal('新建任务',`<div class="visual-task-picker">${Object.entries(visualTypes).map(([kind,label])=>btn(label,'create-visual-task',`data-id="${kind}"`)).join('')}</div>`);
  break;
 case 'create-visual-task':
  if(Object.hasOwn(visualTypes,id)){openVisualTask({id:store.uid(),kind:id});await persistVisualTask();}
  break;
 case 'open-visual-task':{
  const task=historyItems.find(item=>item.id===id&&item.type==='task');
  if(task)openVisualTask(task);
  break;
 }
 case 'visual-task-list':await returnToVisualTasks();break;
 case 'visual-task-results':await showVisualResults(id);break;
 case 'confirm-remove-visual-task':
  modal('删除这条本机记录？',`<p>任务和它的生成记录会一起删除。</p><div class="actions">${btn('删除','delete-visual-task',`data-id="${esc(id)}"`,'primary')}${btn('取消','close')}</div>`);
  break;
 case 'delete-visual-task':await removeVisualTask(id);close();await loadVisualTasks();break;
 case 'copy-history-prompt':{
  const item=historyItems.find(record=>record.id===id);
  if(item?.prompt)await clipboard(item.prompt);
  break;
 }
 case 'carousel-confirm':
  checkCarouselPlan();
  carousel.approved=true;
  await persistVisualTask();
  carouselStep='output';refreshStage();
  break;
 case 'carousel-preview':await generateCarouselImages('preview');break;
 case 'carousel-final':await generateCarouselImages('page');break;
 case 'carousel-consent':carouselImageConsent=true;close();await generateCarouselImages(id);break;
 case 'image-preset':{
  const preset=imagePresets.find(([key])=>key===id);
  imageDraft.preset=id;
  if(preset)imageDraft.ratio=preset[2];
  queueVisualTaskSave();render();break;
 }
 case 'launch-card-consent':launchCardConsent=true;close();await generate('web_launch_card');break;
 case 'image-consent':imageConsent=true;close();await generate('web_reference_image');break;
 case 'remove-visual-prompt-image':
  Object.assign(visualDraft,{image:'',name:'',result:null});imageDraft.result=null;
  queueVisualTaskSave();render();break;
 case 'copy-visual-prompt':if(visualDraft.result)await clipboard(visualDraft.result.prompt);break;
 case 'visual-consent':visualConsent=true;close();await generate('web_visual_prompt');break;
 case 'adopt-banner':await adoptBanner(Number(id));break;
 case 'adopt-ip-image':await adoptIpImage(id);break;
 case 'copy-visual-asset':{
  const ip=profileIp(s),assets=el.dataset.source==='saved'?ip.assets||{}:ip.avatar||ip.assets||{};
  const text=id==='styleDNA'?assets.styleDNA:id==='finalPrompt'?assets.finalPrompt:'';
  if(!text)throw new Error('还没有可复制的内容');
  await clipboard(text);
  break;
 }
 case 'pick-ip-style':if(Object.hasOwn(profileIpStyles,id))update(s=>{s.profileIp={...s.profileIp,style:id};},true);break;
 case 'ip-consent':ipConsent=true;close();await generate(generate.pending.task,generate.pending.custom);break;
 case 'generate':await generate(el.dataset.task,el.dataset.task==='web_ip_artwork'?ipArtworkInput(s,el.dataset.kind):undefined);break;
 case 'consent':consent=true;close();await generate(generate.pending.task,generate.pending.custom);break;
 case 'help':await generate('full_ideas',{question:el.dataset.title,current:getPath(s,el.dataset.path)||'',profile:s.profile,context:{mainDirection:store.direction(s)}});break;
 case 'cancel':generate.controller?.abort();break;
 case 'close':close();break;
 case 'plans':modal('我的起号计划',`${store.plans().map(p=>`<div class="plan-row"><span>${esc(p.name)}${p.active?' · 当前':''}<br><small class="count">${p.stats.topics} 篇笔记</small></span>${p.active?btn('改名','rename-plan',`data-id="${p.id}"`):btn('切换','switch-plan',`data-id="${p.id}"`)}</div>`).join('')}<div class="actions" style="margin-top:20px">${btn('＋ 新建计划','new-plan','','primary')}</div>`);break;
 case 'new-plan':textDialog('给新计划起个名字','new-plan');break;
 case 'rename-plan':textDialog('修改计划名称','rename-plan',`data-id="${id}"`,'',store.plans().find(item=>item.id===id)?.name||'','计划名称');break;
 case 'switch-plan':store.switchPlan(id);resetPlanViews();close();navigate(resumeStep(store.get()));break;
 case 'copy-home-name':
 case 'copy-home-bio':{
  const copyName=name==='copy-home-name';
  const text=s.homepage[copyName?'name':'bio'].trim();
  if(!text)throw new Error(copyName?'请先填写昵称':'请先填写简介');
  await clipboard(text);
  break;
 }
 case 'add-topic':if(s.topics.length>=store.TOPIC_LIMIT)throw new Error('选题库已满，请先整理');textDialog('写一个自己的选题','topic','','一次只讲清楚一个具体的问题。','','选题标题');break;
 case 'toggle-topic-published':
  update(s=>{const topic=s.topics.find(t=>t.id===id);if(!topicHasDraft(topic))return;if(topic.publishedAt)delete topic.publishedAt;else topic.publishedAt=Date.now();},true);
  break;
 case 'topic-to-visual':{
  const topic=s.topics.find(t=>t.id===id),article=articleBody(topic);
  if(!article)throw new Error('请先写好文章正文');
  if(article.length>12000)throw new Error('内容超过 12000 字，请先精简再制作图文');
  const task={id:store.uid(),type:'task',kind:'carousel',state:{article},title:topic.title.slice(0,70),status:'草稿',time:Date.now()};
  const originPage=page,originPlan=store.planToken(),originTopic=editing;
  el.disabled=true;
  try{
   await saveVisualTask(task);
   if(page===originPage&&editing===originTopic&&store.planToken()===originPlan&&!busy){
    navigate('visual-prompt');
    openVisualTask(task);
   }
  }catch{throw new Error('图文任务未能保存，请检查浏览器存储空间后再试');}
  finally{el.disabled=false;}
  break;
 }
 case 'edit-topic':
  editing=id;editorStep='';
  update(s=>{const t=s.topics.find(item=>item.id===id);if(t){t.format=topicFormat(t);if(t.draft)t.draft=normalizeTopicDraft(t.draft,t);}},false);
  navigate('editor');
  break;
 case 'archive':{
  const topic=s.topics.find(item=>item.id===id);
  if(!topic)break;
  modal('移入回收站',`<p>「${esc(topic.title)}」会移到回收站，之后可以恢复。</p><div class="actions">${btn('移入回收站','confirm-archive',`data-id="${esc(id)}"`,'primary')}${btn('取消','close')}</div>`);
  break;
 }
 case 'confirm-archive':
  close();
  update(s=>{const t=s.topics.find(item=>item.id===id);if(!t)return;s.archivedTopics=[...(s.archivedTopics||[]),t].slice(-100);s.topics=s.topics.filter(item=>item.id!==id);},true);
  break;
 case 'dismiss-error':
  error='';
  render();
  break;
 case 'unarchive':update(s=>{if(s.topics.length>=store.TOPIC_LIMIT)throw new Error('选题库已满');const t=s.archivedTopics.find(t=>t.id===id);s.topics.push(t);s.archivedTopics=s.archivedTopics.filter(t=>t.id!==id);},true);break;
 case 'manual-draft':
  if(update(state=>{
   const t=state.topics.find(item=>item.id===editing);
   if(!t?.title.trim())throw new Error('请先填写选题标题');
   t.format=topicFormat(t);
   t.draft=normalizeTopicDraft(t.draft,t)||{title:t.title,format:t.format,hook:'',sections:[],caption:'',materials:[],checks:[]};
   t.draft.sections.push({heading:'第 '+(t.draft.sections.length+1)+' 段',body:'',visual:'',prompt:'',duration:''});
   t.checked=[];t.status='draft';
  })){editorStep='draft';refreshStage();}
  break;
 case 'restore-draft':update(s=>{const t=s.topics.find(t=>t.id===editing);[t.draft,t.previousDraft]=[t.previousDraft,t.draft];t.draft=normalizeTopicDraft(t.draft,t);t.checked=[];t.status='draft';},true);break;
 case 'ready':{const t=currentTopic();if(!articleBody(t))throw new Error('先写好文章正文');if(checks(t).some((_,i)=>!(t.checked||[]).includes(i)))throw new Error('请先逐项勾选发布前检查');update(s=>{const t=s.topics.find(t=>t.id===editing);t.draft.title=t.title;t.draft.format=t.format;t.draftContext=JSON.stringify(noteContext(s,t));t.status='ready';},true);toast('这一篇已检查完成。');break;}
 case 'copy-article':await clipboard(articleBody(currentTopic()));break;
 case 'download-draft':download('起号工作台-草稿.md',draftText(currentTopic()),'text/markdown;charset=utf-8');break;
 }
}
document.addEventListener('keydown',event=>{
 if(!busy||!$('.ai-processing'))return;
 if(event.key==='Escape'){event.preventDefault();generate.controller?.abort();}
 if(event.key==='Tab'){event.preventDefault();$('.ai-processing [data-action=cancel]')?.focus();}
});
document.addEventListener('error',event=>{
 const image=event.target;
 if(!(image instanceof HTMLImageElement)||!image.hasAttribute('data-ip-preview'))return;
 const notice=document.createElement('p');
 notice.className='notice error';
 notice.setAttribute('role','alert');
 notice.textContent='生成图片加载失败，链接可能已过期。请重新生成。';
 const container=image.parentElement;
 container.querySelector('.ip-grid-overlay')?.remove();
 image.replaceWith(notice);
},true);
document.addEventListener('click',async event=>{const el=event.target.closest('[data-action]');if(!el)return;event.preventDefault();try{await action(el.dataset.action,el);}catch(e){error=e.message;toast(e.message);if(!$('#modal').open)render();}});
document.addEventListener('submit',event=>{
 const form=event.target;
 if(form.id!=='topic-source-form')return;
 event.preventDefault();
 if(busy)return;
 const data=new FormData(form),chosen=new Set(data.getAll('source')),old=new Set(contentSources(store.get()));
 if(update(s=>{
  s.contentIdeas=String(data.get('ideas')||'');
  s.excludedNoteSources=contentSources(s).filter(source=>old.has(source)&&!chosen.has(source));
 },true)){close();toast('已保存出题方向');}
});
document.addEventListener('submit',async event=>{
 if(event.target.id==='benchmark-edit-user-form'){
  event.preventDefault();
  if(busy||unsavedState)return;
  const {id,track}=event.target.dataset,form=new FormData(event.target);
  const name=String(form.get('name')||'').trim(),bio=String(form.get('bio')||'').trim(),url=String(form.get('url')||'').trim();
  if(!name){toast('请填写账号昵称');return;}
  if(url&&!benchmarkUrl(url)){toast('请填写小红书的 HTTPS 主页链接');return;}
  if(update(s=>{
   const target=track?s.racePositionDrafts?.[track]:s;
   const accounts=target?.benchmarkAccounts||[],account=accounts.find(item=>item.id===id&&!item.referenceOnly);
   if(id&&!account)throw new Error('这个对标账号已移除');
   if(account)Object.assign(account,{name,bio,url});
   else target.benchmarkAccounts=[...accounts,{id:store.uid(),name,bio,url}];
  },true)){close();toast('已保存对标账号');}
  return;
 }
 if(event.target.id==='benchmark-save-user-form'){
  event.preventDefault();
  const form=new FormData(event.target),name=String(form.get('name')||'').trim();
  if(!name)return;
  if(saveBenchmark(benchmarkSearchState(),event.target.dataset.id,null,{name,bio:String(form.get('bio')||'')}))close();
  return;
 }
 if(event.target.id!=='benchmark-search-form')return;
 event.preventDefault();
 const form=new FormData(event.target);
 const keyword=String(form.get('keyword')||'').trim();
 if(!keyword)return;
 await runBenchmark(benchmarkMode==='users'?'正在搜索小红书用户':'正在搜索小红书笔记',async state=>{
  state.draft={keyword,sort:form.get('sort')||'general',type:form.get('type')||'all',period:form.get('period')||'all'};
  state.query={...state.draft};
  state.notes=[];state.users=[];state.nextPageToken='';state.searched=false;
  await searchBenchmarks(state);
 });
});
document.addEventListener('submit',event=>{const form=event.target.closest('[data-dialog]');if(!form)return;event.preventDefault();if(busy)return;const value=new FormData(form).get('value').trim();if(!value){const err=form.querySelector('.field-error');if(err)err.hidden=false;form.querySelector('[name=value]')?.focus();toast('请填写后再保存');return;}try{switch(form.dataset.dialog){case 'choice':if(!update(s=>{const items=getPath(s,form.dataset.path);if(!items.includes(value))items.push(value);}))return;break;case 'direction':if(!update(s=>s.directions.push({id:store.uid(),name:value,scores:{},source:'manual'})))return;break;case 'new-plan':store.newPlan(value);resetPlanViews();page=0;break;case 'rename-plan':store.renamePlan(form.dataset.id,value);break;case 'candidate':if(!update(s=>{
  const candidates=s.noteCandidates||[];
  if([...s.topics,...candidates].some(item=>item.title===value))throw new Error('已有同名选题');
  const id=store.uid();s.noteCandidates=[...candidates,{id,title:value}];if(s.latestTopicBatch)s.latestTopicBatch.push(id);
 }))return;break;
 case 'topic':if(!update(s=>{if(s.topics.length>=store.TOPIC_LIMIT)throw new Error('选题库已满');const id=store.uid();s.topics.push({id,title:value,format:'图文',status:'idea',createdAt:Date.now()});editing=id;}))return;page='editor';editorStep='brief';break;}close();navigate(page);}catch(e){toast(e.message);}});
function updateBenchmarkDraft(el){
 if(el.form?.id!=='benchmark-search-form'||!['keyword','sort','type','period'].includes(el.name))return false;
 const state=benchmarkSearchState();
 state.draft[el.name]=el.value;
 if(el.name==='keyword')for(const chip of document.querySelectorAll('[data-action=benchmark-keyword]')){
  const selected=chip.dataset.value===el.value;
  chip.classList.toggle('selected',selected);
  chip.setAttribute('aria-pressed',String(selected));
 }
 return true;
}
function handleInput(event){const el=event.target;if(busy||updateBenchmarkDraft(el))return;
 if(el.dataset.bannerField){
  const key={name:'bannerName',position:'bannerPosition',keywords:'bannerKeywords',extra:'bannerExtra',styleDNA:'bannerDNA'}[el.dataset.bannerField];
  if(key)update(s=>{s.homeCoverDesign={...s.homeCoverDesign,[key]:el.value};});
  return;
 }
 if(el.hasAttribute('data-ip-extra')){
  update(s=>{s.profileIp={...s.profileIp,extra:el.value.slice(0,2000)};});
  return;
 }
 const launchField=el.dataset.launchCard;
 if(['name','title','body','account','stats','extra'].includes(launchField)){
  if(update(s=>{s.launchCard={...s.launchCard,[launchField]:el.value};})){
   const s=store.get(),card=launchCardFields(s);
   $('#launch-card-prompt').textContent=launchCardPromptText(card);
  }
  return;
 }
 if(el.dataset.carouselField==='article'){
  carousel.article=el.value;queueVisualTaskSave();
  updateWorkbenchStatus(workbenchStatus(store.get()),pageSteps(store.get()));
  return;
 }
 if(el.dataset.carouselField==='feedback'){carousel.feedback=el.value;queueVisualTaskSave();return;}
 if(el.hasAttribute('data-carousel-page')){
  const part=carousel.pages[Number(el.dataset.carouselPage)];
  if(part&&['title','body','layout'].includes(el.dataset.key))part[el.dataset.key]=el.value;
  resetCarouselOutput();
  updateWorkbenchStatus(workbenchStatus(store.get()),pageSteps(store.get()));
  const confirm=$('[data-action="carousel-confirm"]');
  if(confirm){confirm.textContent='确认方案';confirm.disabled=false;}
  queueVisualTaskSave();
  return;
 }
 if(el.hasAttribute('data-image-content')){imageDraft.content=el.value;queueVisualTaskSave();return;}
 const identityDetail=el.dataset.identityDetail;
 if(el.hasAttribute('data-identity-requirements')||['nameSeed','personalTags'].includes(identityDetail)){
  update(s=>saveIdentityWriting(s,{[identityDetail||'requirements']:el.value}));
  return;
 }
 if(el.dataset.path){const path=el.dataset.path;update(s=>{setPath(s,path,el.value);if(path==='externalDirectionReply'){delete s.externalDirectionSummary;delete s.externalDirectionResultIds;}
 if(path.startsWith('topics.')){const t=s.topics[Number(path.split('.')[1])];t.status=topicHasDraft(t)?'draft':'idea';t.checked=[];}});const marker=document.querySelector(`[data-filled="${path}"]`);if(marker)marker.textContent=el.value?'✓ 已填写':'按真实情况填写';refreshIdentityChrome();if(path==='externalDirectionReply'){const extract=$('[data-task="web_directions"]');if(extract){extract.disabled=!el.value.trim();extract.title=el.value.trim()?'':'先粘贴你常用 AI 给出的回复';}}}
 if(el.dataset.path==='externalDirectionReply'){
  const resultPanel=$('#external-extraction-result');if(resultPanel)resultPanel.hidden=true;
 }
 if(el.dataset.raceIdea){
  const id=el.dataset.raceIdea;
  update(s=>{s.raceDirectionNotes={...(s.raceDirectionNotes||{}),[id]:{...s.raceDirectionNotes?.[id],text:el.value}};});
  const pending=$('#race-assessment-pending');if(pending)pending.hidden=false;
 }
 if(el.dataset.interviewAnswer){
  update(s=>{
   s.raceInterviewDrafts={...(s.raceInterviewDrafts||{}),[el.dataset.interviewAnswer]:el.value};
   delete s.ownDirectionSummary;
  });
  const next=$('.interview-actions [data-delta="1"], .interview-actions [data-task="web_own_directions"]');
  if(next){
   const s=store.get(),item=interviewQuestions[interviewIndex(s)],ok=!!interviewAnswer(s,item);
   next.disabled=!ok;next.title=ok?'':'请先填写这一题的答案';
  }
 }
 if(el.dataset.topicMaterials){update(s=>{const t=s.topics.find(t=>t.id===el.dataset.topicMaterials);t.actualMaterials=el.value;t.status=topicHasDraft(t)?'draft':'idea';t.checked=[];});}
 if(el.dataset.draftPath){update(s=>{const t=s.topics.find(t=>t.id===editing);if(t?.draft){t.draft=normalizeTopicDraft(t.draft,t);setPath(t.draft,el.dataset.draftPath,el.value);t.checked=[];t.status=topicHasDraft(t)?'draft':'idea';}});const preview=$('[data-preview-article]');if(preview)preview.disabled=!articleBody(currentTopic());}
}
document.addEventListener('input',handleInput);
const syncKeyboardState=()=>document.body.classList.toggle('editing-field',!!document.activeElement?.matches('textarea,input:not([type=checkbox]):not([type=file]):not([type=search])'));
document.addEventListener('focusin',syncKeyboardState);
document.addEventListener('focusout',()=>requestAnimationFrame(syncKeyboardState));

document.addEventListener('change',async event=>{
 if(busy)return;
 const el=event.target;
 if(updateBenchmarkDraft(el))return;
 if(el.hasAttribute('data-carousel-image')){
  const file=el.files[0];
  if(!file)return;
  const taskId=visualTask?.id;
  carousel.loading=true;render();
  try{
   let image=await prepareHomeImage(file,1400);
   if(image.length>1_500_000)image=await prepareHomeImage(file,1024);
   if(image.length>1_500_000)throw new Error('图片过大，请先缩小图片');
   if(visualTask?.id!==taskId)return;
   Object.assign(carousel,{image,name:file.name,preview:'',finals:[],finalKey:''});queueVisualTaskSave();
  }catch(e){toast(e.message);}
  finally{if(visualTask?.id===taskId){carousel.loading=false;if(page==='visual-prompt')render();}}
  return;
 }
 if(el.name==='image-mode'){imageDraft.mode=el.value;queueVisualTaskSave();render();return;}
 if(el.name==='image-ratio'){imageDraft.ratio=el.value;queueVisualTaskSave();return;}
 if(el.name==='image-count'){imageDraft.count=Number(el.value);queueVisualTaskSave();return;}
 if(el.hasAttribute('data-visual-prompt-image')){
  await loadVisualPromptImage(el.files[0]);
  return;
 }
 if(el.name==='visual-category'){
  if(visualDraft.category!==el.value){visualDraft.category=el.value;visualDraft.result=null;$('.visual-prompt-result')?.remove();queueVisualTaskSave();}
  return;
 }
 if(el.hasAttribute('data-identity-style')){
  const styles=selectedIdentityStyles(store.get()).filter(style=>style!==el.value);
  if(el.checked)styles.push(el.value);
  if(styles.length>3){
   el.checked=false;
   toast('最多选 3 种风格。可以先取消一项。');
   return;
  }
  if(update(s=>saveIdentityWriting(s,{styles})))$('#identity-style-count').textContent=`已选 ${styles.length} / 3`;
  else el.checked=!el.checked;
  return;
 }
 if(el.matches('[data-identity-track], [data-identity-keyword]')){
  const isTrack=el.hasAttribute('data-identity-track'),id=isTrack?el.value:el.dataset.identityKeyword;
  const value=el.value,checked=el.checked;
  const changed=update(s=>{
   const draft=identityWriting(s);
   if(isTrack){
    const ids=(draft.directionIds||[]).filter(item=>item!==id);
    saveIdentityWriting(s,{directionIds:checked?[...ids,id]:ids});
   }else{
    const current=draft.keywordsByDirection||{},words=(current[id]||[]).filter(word=>word!==value);
    saveIdentityWriting(s,{keywordsByDirection:{...current,[id]:checked?[...words,value]:words}});
   }
  },true);
  if(!changed)el.checked=!checked;
  else [...document.querySelectorAll(isTrack?'[data-identity-track]':'[data-identity-keyword]')].find(input=>input.value===value&&(isTrack||input.dataset.identityKeyword===id))?.focus({preventScroll:true});
  return;
 }
 if(el.dataset.raceChoice){
  const choice=el.dataset.raceChoice;
  const stateKey=choice==='compare'?'raceCompareIds':'selectedDirectionIds';
  const ok=update(state=>{
   const allowed=choice==='compare'?candidateDirections(state):directionsById(state,state.raceCompareIds||[]);
   const ids=(state[stateKey]||[]).filter(id=>allowed.some(d=>d.id===id)&&id!==el.value);
   if(el.checked&&allowed.some(d=>d.id===el.value))ids.push(el.value);
   if(choice==='final'&&ids.length>3)throw new Error('最多选择 3 个方向');
   state[stateKey]=ids;
  },true);
  if(!ok)el.checked=!el.checked;
  else [...document.querySelectorAll('[data-race-choice]')].find(input=>input.dataset.raceChoice===choice&&input.value===el.value)?.focus({preventScroll:true});
  return;
 }
 if(el.dataset.handoffRace){
  const id=el.dataset.handoffRace;
  update(state=>{
   const ids=handoffDirections(state).map(entry=>entry.id).filter(value=>value!==id);
   state.raceHandoffIds=el.checked?[...ids,id]:ids;
  });
  return;
 }
 if(el.dataset.racePreferred){
  const id=el.dataset.racePreferred;
  update(s=>{s.raceDirectionNotes={...(s.raceDirectionNotes||{}),[id]:{...s.raceDirectionNotes?.[id],preferred:el.checked}};});
  const pending=$('#race-assessment-pending');if(pending)pending.hidden=false;
  return;
 }
 if(el.name==='launch-card-style'&&Object.hasOwn(launchCardStyles,el.value)){
  if(update(s=>{s.launchCard={...s.launchCard,style:el.value};}))$('#launch-card-prompt').textContent=launchCardPromptText(launchCardFields(store.get()));
  return;
 }
 if(el.name==='profile-ip-style'&&Object.hasOwn(profileIpStyles,el.value)){
  update(s=>{s.profileIp={...s.profileIp,style:el.value};});
  return;
 }
 if(el.hasAttribute('data-ip-source')){
  const file=el.files[0],token=store.planToken();
  if(!file)return;
  try{
   const source=await prepareHomeImage(file,900);
   if(store.planToken()!==token||busy)return;
   update(s=>{s.profileIp={source};},true);
   await generate('web_ip_artwork',ipArtworkInput(store.get(),'grid'));
  }catch(e){toast(e.message||'图片无法读取');}
  return;
 }
 const imageKey=el.dataset.homeImage;
 if(imageKey){
  const file=el.files[0],token=store.planToken();
  if(!file)return;
  try{
   if(imageKey==='cover'&&file.size>5*1024*1024)throw new Error('请选择 5 MB 以内的主页封面');
   const data=await prepareHomeImage(file,imageKey==='avatar'?400:1200);
   if(store.planToken()===token&&!busy){
    if(imageKey==='avatar'&&visualStep==='avatar')visualStep='cover';
    update(s=>{s.homeImages={...(s.homeImages||{}),[imageKey]:data};if(imageKey==='avatar'){if(s.profileIp)delete s.profileIp.assets;if(s.homeCoverDesign){delete s.homeCoverDesign.bannerDNA;Object.assign(s.homeCoverDesign,{directions:[],board:'',directionKey:''});}}},true);
   }
  }catch(error){toast(error.message||'图片无法读取');}
  finally{el.value='';}
  return;
 }
 if(el.dataset.noteSource!==undefined){
  update(s=>{
   const list=new Set(s.excludedNoteSources||[]);
   if(el.checked)list.delete(el.value);else list.add(el.value);
   s.excludedNoteSources=[...list];
  });
  return;
 }

});
document.addEventListener('change',event=>{if(busy)return;const el=event.target;if(el.tagName==='SELECT'&&el.dataset.path)handleInput(event);if(el.dataset.topicFormat){update(s=>{const t=s.topics.find(t=>t.id===el.dataset.topicFormat);if(t.format!==el.value){t.format=el.value;t.checked=[];t.status=t.draft?'draft':'idea';}},true);}if(el.dataset.check!==undefined){update(s=>{const t=s.topics.find(t=>t.id===editing),i=Number(el.dataset.check);t.checked=el.checked?[...new Set([...(t.checked||[]),i])]:(t.checked||[]).filter(x=>x!==i);});}
});
document.addEventListener('paste',event=>{
 if(page!=='visual-prompt'||!visualTask||imageDraft.tab==='carousel'||busy||$('#modal').open)return;
 const file=[...(event.clipboardData?.files||[])].find(item=>item.type.startsWith('image/'));
 if(!file)return;
 event.preventDefault();
 loadVisualPromptImage(file);
});
$('#skip-to-workspace').addEventListener('click',event=>{event.preventDefault();$('#workspace')?.focus();});
$('#modal').addEventListener('close',()=>{historyObjectUrls.forEach(URL.revokeObjectURL);historyObjectUrls=[];});
$('#modal').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
window.addEventListener('storage',event=>{if(event.key===store.KEY){if(busy)generate.controller?.abort();location.reload();}});
window.addEventListener('hashchange',()=>{
 if(busy||unsavedState)return;
 const hash=location.hash.slice(1),target=route(hash)??0;
 const topic=target==='editor'?decodeURIComponent(hash.slice(7)):'';
 if(target!==page||topic!==editing){if(visualTask){persistVisualTask();visualTask=null;}page=target;editing=topic;editorStep='';error='';render();if(page==='visual-prompt')loadVisualTasks();}
});
window.addEventListener('beforeunload',event=>{if(unsavedState){event.preventDefault();event.returnValue='';}});
try{render();if(page==='visual-prompt')loadVisualTasks();fetch('/api/qihao/generate').then(async r=>{available=r.ok?!!(await r.json()).available:false;if(!busy&&!unsavedState)render();}).catch(()=>{available=false;if(!busy&&!unsavedState)render();});}catch(e){$('#app').innerHTML=`<main class="workspace"><h1>暂时无法读取本机记录</h1><p>${esc(e.message)}</p><p>已有记录没有被清除，请先保留本机数据。</p></main>`;}
