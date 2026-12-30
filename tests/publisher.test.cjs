const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto,createHash}=require('node:crypto');
const source=fs.readFileSync(__dirname+'/../publisher.js','utf8');
function harness(fetch){const ctx=vm.createContext({fetch,crypto:webcrypto,TextDecoder,Uint8Array,atob,AbortSignal});vm.runInContext(source,ctx);return ctx;}
const ctx=harness();const merge=ctx.mergePublishedContent;
const order=(id,extra={})=>({id,title:id,category:'趣味单合集',details:[],...extra});
const content=(orders,settings={})=>({schemaVersion:1,orders,settings});
const plain=v=>JSON.parse(JSON.stringify(v));
test('属性顺序与缺省图片字段不同不会误判冲突',()=>{
 const base=content([order('一单')]);
 const remote={settings:{contactImage:'',heroImageTwo:'',heroImageOne:''},orders:[{details:[],active:true,category:'趣味单合集',title:'一单',id:'一单',coverImage:'',image:''}],schemaVersion:1};
 const result=merge(base,content([order('一单'),order('新增')]),remote);
 assert.deepEqual(plain(result.orders.map(o=>o.id)),['一单','新增']);
});
test('本机新增第19单与官网18单的其他修改可以合并',()=>{
 const base=content(Array.from({length:18},(_,i)=>order('单'+i,{summary:'原简介'})));
 const local=structuredClone(base);local.orders.unshift(order('第19单',{image:'assets/uploads/detail.jpg'}));
 const remote=structuredClone(base);remote.orders[0].summary='官网新简介';
 const result=merge(base,local,remote);
 assert.equal(result.orders.length,19);assert.equal(result.orders.find(o=>o.id==='单0').summary,'官网新简介');
 assert.equal(result.orders.find(o=>o.id==='第19单').image,'assets/uploads/detail.jpg');
});
test('同一单子的不同字段可合并',()=>{
 const base=content([order('单',{price:100,summary:'简介'})]);
 const local=content([order('单',{price:200,summary:'简介'})]);
 const remote=content([order('单',{price:100,summary:'新简介'})]);
 const result=merge(base,local,remote).orders[0];assert.equal(result.price,200);assert.equal(result.summary,'新简介');
});
test('同一字段被两边不同修改时阻止写入并指出单子',()=>{
 const base=content([order('单',{price:100})]);
 assert.throws(()=>merge(base,content([order('单',{price:200})]),content([order('单',{price:300})])),e=>e.code==='CONTENT_CONFLICT'&&e.message.includes('单（价格）'));
});
test('删除与另一边编辑冲突，不能静默删掉内容',()=>{
 const base=content([order('单',{price:100})]);
 assert.throws(()=>merge(base,content([]),content([order('单',{price:200})])),e=>e.code==='CONTENT_CONFLICT');
 assert.equal(merge(base,content([]),base).orders.length,0);
});
test('保留官网独立新增单子和本机下架修改',()=>{
 const base=content([order('单')]);const local=content([order('单',{active:false})]);
 const remote=content([order('官网新单'),order('单')]);const result=merge(base,local,remote);
 assert.equal(result.orders.length,2);assert.equal(result.orders.find(o=>o.id==='单').active,false);
});
test('首页与客服不同图片可以合并，输入内容不被修改',()=>{
 const base=content([order('单')],{contactImage:'a'});const local=content([order('单')],{contactImage:'a',heroImageOne:'b'});const remote=content([order('单')],{contactImage:'c'});
 const before=JSON.stringify(local);const result=merge(base,local,remote);
 assert.equal(result.settings.contactImage,'c');assert.equal(result.settings.heroImageOne,'b');assert.equal(JSON.stringify(local),before);
});
test('重开后台后使用保存的旧基准仍能安全合并',()=>{
 const old=content([order('单',{price:100,summary:'旧'})]);
 const draft=JSON.parse(JSON.stringify({baseline:old,orders:[order('单',{price:200,summary:'旧'})]}));
 const now=content([order('单',{price:100,summary:'官网新'})]);
 assert.equal(merge(draft.baseline,content(draft.orders),now).orders[0].summary,'官网新');
});
test('重复ID被拒绝',()=>{assert.throws(()=>merge(content([]),content([order('a'),order('a')]),content([])),/重复/)});
function apiHarness(remote,{race=false}={}){
 const writes=[];const data=Buffer.from(JSON.stringify(remote)).toString('base64');let blob=0;
 const c=harness(async(url,opts)=>{
  const path=String(url).split('/zhuzhugameclub/')[1];const method=opts.method;const body=opts.body&&JSON.parse(opts.body);
  if(method!=='GET')writes.push({path,method,body});
  let result={};let status=200;
  if(path==='git/ref/heads/main')result={object:{sha:'head'}};
  else if(path==='git/commits/head')result={tree:{sha:'tree'}};
  else if(path.startsWith('contents/'))result={content:data};
  else if(path==='git/blobs')result={sha:'blob'+(++blob)};
  else if(path==='git/trees')result={sha:'nextTree'};
  else if(path==='git/commits')result={sha:'nextCommit'};
  else if(path==='git/refs/heads/main'&&race){status=422;result={message:'Update is not a fast forward'}};
  return {ok:status===200,status,json:async()=>result};
 });return {c,writes};
}
test('完整发布：图片单独上传、合并后一次提交，成功后才返回',async()=>{
 const base=content([order('已有单',{summary:'原简介'})]);const remote=content([order('已有单',{summary:'最新官网简介'})]);
 const image='data:image/png;base64,'+Buffer.from('fake image fixture').toString('base64');
 const {c,writes}=apiHarness(remote);const status=[];
 const result=await c.publishContent({token:'fixture',orders:[order('新单',{image,coverImage:image}),...base.orders],settings:{},baseline:base,status:t=>status.push(t)});
 assert.equal(result.orders.length,2);assert.equal(result.orders.find(o=>o.id==='已有单').summary,'最新官网简介');
 assert.match(result.orders[0].image,/^assets\/uploads\/[a-f0-9]+\.png$/);
 assert.equal(writes.filter(x=>x.path==='git/blobs').length,1);
 const tree=writes.find(x=>x.path==='git/trees').body;const json=tree.tree.find(x=>x.path==='data/content.json').content;assert.ok(!json.includes('data:image/'));
 assert.equal(writes.at(-1).body.force,false);assert.ok(status.some(t=>t.includes('合并')));
});
test('真正冲突时零写入；发布中有人更新时不会强制覆盖',async()=>{
 const base=content([order('单',{price:100})]);const h=apiHarness(content([order('单',{price:300})]));
 await assert.rejects(h.c.publishContent({token:'fixture',orders:[order('单',{price:200})],settings:{},baseline:base,status:()=>{}}),e=>e.code==='CONTENT_CONFLICT');assert.equal(h.writes.length,0);
 const race=apiHarness(base,{race:true});await assert.rejects(race.c.publishContent({token:'fixture',orders:[order('单',{price:200})],settings:{},baseline:base,status:()=>{}}),/422/);assert.equal(race.writes.at(-1).body.force,false);
});

const inlineImage=text=>'data:image/png;base64,'+Buffer.from(text).toString('base64');
const imagePath=text=>'assets/uploads/'+createHash('sha256').update(text).digest('hex')+'.png';
test('恢复121单草稿：同一首页图片的内嵌版本与官网文件可合并',async()=>{
 const base=content(Array.from({length:119},(_,i)=>order('原单'+i)),{heroImageOne:'assets/uploads/old-one.png',heroImageTwo:'assets/uploads/old-two.png'});
 const remote=content(base.orders,{heroImageOne:imagePath('main photo'),heroImageTwo:imagePath('second photo')});
 const local=content([order('小猪拱白菜'),order('板板的爱陪'),...base.orders],{heroImageOne:inlineImage('main photo'),heroImageTwo:inlineImage('second photo')});
 const before=JSON.stringify(local),{c,writes}=apiHarness(remote);
 const result=await c.publishContent({token:'fixture',orders:local.orders,settings:local.settings,baseline:base,status:()=>{}});
 assert.equal(result.orders.length,121);assert.equal(result.settings.heroImageOne,remote.settings.heroImageOne);assert.equal(result.settings.heroImageTwo,remote.settings.heroImageTwo);
 assert.equal(writes.filter(x=>x.path==='git/blobs').length,0);assert.equal(JSON.stringify(local),before);
});
test('草稿图片与旧基准相同，保留官网较新的图片且不上传旧图',async()=>{
 const base=content([order('单')],{heroImageOne:inlineImage('old photo')});
 const remote=content([order('单')],{heroImageOne:imagePath('new photo')});
 const {c,writes}=apiHarness(remote);
 const result=await c.publishContent({token:'fixture',orders:base.orders,settings:base.settings,baseline:base,status:()=>{}});
 assert.equal(result.settings.heroImageOne,remote.settings.heroImageOne);assert.equal(writes.filter(x=>x.path==='git/blobs').length,0);
});
test('两边确实换成不同首页图片时仍阻止发布且零写入',async()=>{
 const base=content([order('单')],{heroImageOne:imagePath('original')});
 const remote=content([order('单')],{heroImageOne:imagePath('remote new')});
 const {c,writes}=apiHarness(remote);
 await assert.rejects(c.publishContent({token:'fixture',orders:base.orders,settings:{heroImageOne:inlineImage('local new')},baseline:base,status:()=>{}}),e=>e.code==='CONTENT_CONFLICT'&&e.conflicts[0].field==='heroImageOne');
 assert.equal(writes.length,0);
});

test('国内上传：图片去重并保存国内URL，不写入GitHub图片Blob',async()=>{
 const base=content([order('已有单')]);const {c,writes}=apiHarness(base);const image=inlineImage('domestic image');const uploads=[];
 const url='https://zhuzhuclub.com/club-images/'+createHash('sha256').update('domestic image').digest('hex')+'.png';
 const result=await c.publishContent({token:'fixture',orders:[order('新单',{image,coverImage:image}),...base.orders],settings:{},baseline:base,status:()=>{},uploadImage:async value=>{uploads.push(value);return url}});
 assert.equal(uploads.length,1);assert.equal(result.orders[0].image,url);assert.equal(result.orders[0].coverImage,url);assert.equal(writes.filter(w=>w.path==='git/blobs').length,0);
});
test('国内上传失败不发布GitHub数据，不修改传入草稿',async()=>{
 const base=content([order('已有单')]);const {c,writes}=apiHarness(base);const orders=[order('新单',{image:inlineImage('new')})];const before=JSON.stringify(orders);
 await assert.rejects(c.publishContent({token:'fixture',orders,settings:{},baseline:base,status:()=>{},uploadImage:async()=>{throw Error('上传失败')}}),/上传失败/);
 assert.equal(writes.length,0);assert.equal(JSON.stringify(orders),before);
});
test('旧趣味单按标题迁移，保留明确选择的分类与其他分类',()=>{
  const input=content([
    order('小小巨人 机密'),order('聋子与哑巴（机密）'),order('普通标题',{summary:'机密'}),
    order('机密版',{category:'绝密趣味单'}),order('未标明难度',{category:'机密趣味单'}),
    order('机密挑战',{category:'航天趣味单'})
  ]);
  const result=ctx.normalizePublishedContent(input);
  assert.deepEqual(plain(result.orders.map(o=>o.category)),['机密趣味单','机密趣味单','绝密趣味单','绝密趣味单','机密趣味单','航天趣味单']);
});
test('旧草稿与拆分类别后的官网合并时不回退分类',()=>{
  const base=content([order('机密海贼王'),order('猜数字')]);
  const draft=structuredClone(base);
  draft.orders[1].summary='新简介';
  const latest=ctx.normalizePublishedContent(base);
  latest.orders[1].category='机密趣味单';
  const result=merge(base,draft,latest);
  assert.deepEqual(plain(result.orders.map(o=>o.category)),['机密趣味单','机密趣味单']);
  assert.equal(result.orders[1].summary,'新简介');
});
