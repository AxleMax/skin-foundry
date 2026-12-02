import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBaseURL, buildPrompt, requestImage } from '../web/api.js';
const config={base:'https://images.example.test/v1',key:'test-only-not-a-real-key',model:'test-image-model',mode:'edit',responseFormat:'auto'};
const imageResponse=()=>new Response(JSON.stringify({data:[{b64_json:btoa('test image bytes')}]}),{headers:{'Content-Type':'application/json'}});

test('normalizes base paths without guessing provider version',()=>{
  assert.equal(normalizeBaseURL(' https://example.test/v1/images/generations/ '),'https://example.test/v1');
  assert.equal(normalizeBaseURL('https://example.test/custom/'),'https://example.test/custom');
  assert.equal(normalizeBaseURL('http://localhost:8000/v1'),'http://localhost:8000/v1');
  for(const bad of ['garbage','http://example.test/v1','https://user:pass@example.test/v1','https://example.test/v1?key=secret','https://example.test/#key']) assert.throws(()=>normalizeBaseURL(bad));
});
test('prompt includes canonical face order, branch context and model',()=>{
  const prompt=buildPrompt({description:'green jacket',model:'alex',history:['silver hair'],editing:true,hasReference:true});
  assert.match(prompt,/FRONT, BACK, LEFT SIDE, RIGHT SIDE, TOP, BOTTOM/); assert.match(prompt,/silver hair/); assert.match(prompt,/3-pixel-wide/); assert.match(prompt,/green jacket/); assert.match(prompt,/uploaded character appearance reference/);
});
test('generation request uses standard JSON without unsupported default parameters',async t=>{
  let called;
  t.mock.method(globalThis,'fetch',async(url,options)=>{called={url,options};return imageResponse();});
  const blob=await requestImage({config,prompt:'test',signal:new AbortController().signal});
  assert.equal(called.url,'https://images.example.test/v1/images/generations');
  assert.deepEqual(JSON.parse(called.options.body),{model:config.model,prompt:'test',n:1,size:'1024x1024'});
  assert.equal(called.options.headers.Authorization,`Bearer ${config.key}`);
  assert.equal(called.options.credentials,'omit'); assert.equal(called.options.redirect,'error'); assert.equal(blob.type,'image/png');
});
test('edits use multipart image for one source and image[] for multiple',async t=>{
  const bodies=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'https://images.example.test/v1/images/edits');assert.equal(options.headers['Content-Type'],undefined);bodies.push(options.body);return imageResponse();});
  const image=new Blob(['image'],{type:'image/png'});
  await requestImage({config,prompt:'edit',images:[image]}); await requestImage({config,prompt:'edit',images:[image,image]});
  assert.equal(bodies[0].get('image').name,'source-1.png'); assert.equal(bodies[1].getAll('image[]').length,2);
});
test('generation-only mode refuses to silently discard reference images',async()=>{
  await assert.rejects(requestImage({config:{...config,mode:'generate'},prompt:'test',images:[new Blob(['x'])]}),/images\/edits/);
});
test('provider errors are classified without leaking error payloads or keys',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({error:{message:config.key}}),{status:401}));
  await assert.rejects(requestImage({config,prompt:'test'}),error=>error.message.includes('HTTP 401')&&!error.message.includes(config.key));
});
test('image URL fetch never forwards authorization',async t=>{
  let calls=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls++;
    if(calls===1)return new Response(JSON.stringify({data:[{url:'https://cdn.example.test/result.png'}]}));
    assert.equal(options.headers,undefined);assert.equal(options.credentials,'omit');return new Response(new Blob(['png'],{type:'image/png'}));
  });
  await requestImage({config,prompt:'test'});assert.equal(calls,2);
});
test('unsupported or unsafe responses and missing credentials fail explicitly',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({data:[{url:'http://example.test/result.png'}]})));
  await assert.rejects(requestImage({config,prompt:'test'}),/HTTPS/);
  await assert.rejects(requestImage({config:{...config,key:''},prompt:'test'}),/API Key/);
});
test('explicit base64 option is opt-in and cancellation is propagated',async t=>{
  t.mock.method(globalThis,'fetch',async(_url,options)=>{assert.equal(JSON.parse(options.body).response_format,'b64_json');options.signal.throwIfAborted();return imageResponse();});
  const controller=new AbortController();controller.abort();
  await assert.rejects(requestImage({config:{...config,responseFormat:'b64_json'},prompt:'test',signal:controller.signal}),{name:'AbortError'});
});
